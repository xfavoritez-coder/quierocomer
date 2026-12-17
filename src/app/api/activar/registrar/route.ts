import { NextRequest, NextResponse, after } from "next/server";
import { huellaDe, registrarAceptacion } from "@/lib/legal/aceptacion";
import { capiPruebaLanding } from "@/lib/fbCapi";
import { revisarAvisosDueno } from "@/lib/avisosDueno";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { sendAdminEmail } from "@/lib/email/sendAdminEmail";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { buildAutoLoginUrl } from "@/lib/email/autoLoginUrl";
import { rateLimit, getClientIp } from "@/lib/rateLimit";
import { ORIGEN_LANDING, claveAlAzar, crearCartaEjemplo, correoCredencialesHtml } from "@/lib/registro/pruebaLanding";
import { iniciarPruebaCompleta } from "@/lib/pruebas";

/**
 * POST /api/activar/registrar
 * Body: { localName, ownerName, email, whatsapp }
 *
 * Crea un restaurant (sin platos de ejemplo) + owner + Lead para activación desde la landing.
 * Retorna auto-login URL para redirigir a /bienvenida.
 * Con `origen: "landing"` (formulario de quierocomer.com): contraseña al azar, carta de ejemplo y un solo correo con
 * usuario, contraseña y el botón de entrar (ver src/lib/registro/pruebaLanding.ts).
 * Si el correo ya tiene cuenta NO se toca su contraseña (antes se sobrescribía: cualquiera podía tomar una cuenta ajena).
 */

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.cl";

function confirmEmailHtml({
  ownerName,
  restaurantName,
  confirmUrl,
  isFree,
}: {
  ownerName: string;
  restaurantName: string;
  confirmUrl: string;
  isFree?: boolean;
}): string {
  const firstName = ownerName.split(" ")[0];
  return `<html><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="background-color:#fbf6ec;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;margin:0;padding:0;-webkit-text-size-adjust:100%">
<table cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:430px;margin:0 auto;padding:24px 16px 32px">
<tr><td>

<!-- Logo -->
<table cellpadding="0" cellspacing="0" border="0" width="100%">
<tr><td style="text-align:center;padding-bottom:16px">
  <a href="${BASE_URL}" style="text-decoration:none;"><table cellpadding="0" cellspacing="0" border="0" align="center"><tr>
    <td style="vertical-align:middle;padding-right:3px;"><img src="https://quierocomer.cl/logo.png" alt="" width="24" height="24" style="width:24px;height:24px;display:block;" /></td>
    <td style="vertical-align:middle;"><span style="font-family:Georgia,serif;font-size:16px;color:#e8930a;">QuieroComer</span></td>
  </tr></table></a>
</td></tr>
</table>

<!-- Main card -->
<table cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#fffaf1;border-radius:28px;border:1px solid #ead7b7;box-shadow:0 24px 70px rgba(70,45,10,0.10)">
<tr><td style="padding:28px 22px 28px">

<!-- Title -->
<table cellpadding="0" cellspacing="0" border="0" width="100%">
<tr><td style="text-align:center;padding-bottom:12px">
<div style="font-size:36px;margin-bottom:12px">✉️</div>
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.2;letter-spacing:-0.02em;margin:0;color:#111111">
  Confirma tu cuenta<br/>para <span style="color:#e8930a">${restaurantName}</span>
</h1>
</td></tr>
</table>

<!-- Lead text -->
<table cellpadding="0" cellspacing="0" border="0" width="100%">
<tr><td style="text-align:center;padding-bottom:24px;padding-top:12px">
<p style="font-size:15px;color:#7a6547;line-height:1.6;margin:0">
  ${firstName}, haz clic en el botón para confirmar tu correo y ${isFree ? 'activar tu <strong style="color:#111">carta QR gratis</strong>' : 'activar tus <strong style="color:#111">7 días Premium gratis</strong>'}.
</p>
</td></tr>
</table>

<!-- CTA -->
<table cellpadding="0" cellspacing="0" border="0" width="100%">
<tr><td style="text-align:center;padding-bottom:24px">
  <a href="${confirmUrl}" style="display:block;background:#f7a400;color:#ffffff;font-size:16px;font-weight:800;padding:18px 0;border-radius:17px;text-decoration:none;text-align:center;max-width:340px;margin:0 auto;box-shadow:0 14px 26px rgba(242,154,0,0.28)">
    Confirmar mi cuenta →
  </a>
</td></tr>
</table>

<!-- Note -->
<table cellpadding="0" cellspacing="0" border="0" width="100%">
<tr><td style="text-align:center">
<p style="font-size:12px;color:#b8a888;margin:0;line-height:1.5">
  Si no creaste esta cuenta, puedes ignorar este correo.<br/>El enlace expira en 7 días.
</p>
</td></tr>
</table>

</td></tr>
</table>

<!-- Footer -->
<table cellpadding="0" cellspacing="0" border="0" width="100%">
<tr><td style="text-align:center;padding-top:20px">
  <p style="color:#b8a888;font-size:11px;margin:0">QuieroComer.cl · ${new Date().getFullYear()} · Hecho en Chile</p>
</td></tr>
</table>

</td></tr>
</table>
</body></html>`;
}

export async function POST(req: NextRequest) {
  let body: { localName?: string; ownerName?: string; email?: string; whatsapp?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Body inválido" }, { status: 400 }); }

  const { localName: rawLocalName, ownerName: rawOwnerName, email, whatsapp, tier } = body as any;
  const esLanding = (body as { origen?: string }).origen === ORIGEN_LANDING;
  const rl = rateLimit(`registrar:${getClientIp(req)}`, { limit: 8, windowMs: 60 * 60 * 1000 });
  if (!rl.success) return NextResponse.json({ error: "Demasiados intentos. Prueba de nuevo en un rato." }, { status: 429 });
  if (!rawLocalName?.trim() || !email?.trim() || !email.includes("@")) {
    return NextResponse.json({ error: "Completa nombre del local y email" }, { status: 400 });
  }

  // Validate WhatsApp (optional field — only validate if provided)
  if (whatsapp?.trim()) {
    const digits = whatsapp.replace(/\D/g, "");
    if (!/^9\d{8}$/.test(digits)) {
      return NextResponse.json({ error: "Número de WhatsApp inválido. Ingresa 9 dígitos comenzando con 9 (ej: 912345678)" }, { status: 400 });
    }
  }

  // Title Case: "horus vegan" → "Horus Vegan"
  const toTitleCase = (s: string) => s.trim().replace(/\w\S*/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
  const localName = toTitleCase(rawLocalName);
  const ownerName = rawOwnerName?.trim() ? toTitleCase(rawOwnerName) : localName;

  // Capture IP and location from Vercel geo headers
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  const rawCity = req.headers.get("x-vercel-ip-city");
  const rawRegion = req.headers.get("x-vercel-ip-country-region");
  const city = rawCity ? decodeURIComponent(rawCity) : (rawRegion || null);

  try {
    // Generar slug
    let slug = localName.toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!slug) slug = "mi-local";
    const existing = await prisma.restaurant.findUnique({ where: { slug } });
    if (existing) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;

    const qrToken = crypto.randomUUID().replace(/-/g, "").slice(0, 12);

    // Siempre al azar (antes, fuera de la landing, era «nombredellocal2026»: fácil de adivinar).
    const generatedPassword = claveAlAzar();
    const passwordHash = await bcrypt.hash(generatedPassword, 10);

    // Crear o encontrar owner
    const yaExiste = await prisma.restaurantOwner.findFirst({ where: { email: { equals: email.trim(), mode: "insensitive" } }, select: { id: true } });
    if (yaExiste) {
      return NextResponse.json({ error: "Ese correo ya tiene una cuenta en QuieroComer. Entra a tu panel o recupera tu contraseña.", existe: true }, { status: 409 });
    }
    const owner = await prisma.restaurantOwner.create({
      data: {
        name: ownerName.trim(),
        email: email.trim().toLowerCase(),
        passwordHash,
        role: "OWNER",
        whatsapp: whatsapp?.trim() || undefined,
      },
    });

    // Crear restaurant en estado NONE — el trial se activa cuando confirme el email
    const restaurant = await prisma.restaurant.create({
      data: {
        name: localName.trim(),
        slug,
        cartaTheme: "PREMIUM",
        cartaColorMode: "DARK",
        defaultView: "impact",
        enabledLangs: ["es", "en", "pt"],
        isActive: true,
        isDemo: true,
        weeklyEmailEnabled: true,
        qrToken,
        qrActivatedAt: new Date(),
        plan: "FREE",
        subscriptionStatus: "NONE",
        loyaltyStatus: "NONE",
        ownerId: owner.id,
        allPhotosReferential: false,
      },
    });
    // El formulario dice «Al continuar aceptas los términos y la política de privacidad»: queda el respaldo. La
    // aceptación explícita (casilla) la hace el dueño al entrar a su panel por primera vez.
    // Solo lo marca el formulario que muestra ese texto (ModalPrueba manda aceptaTerminos: true).
    if ((body as { aceptaTerminos?: unknown }).aceptaTerminos === true) await registrarAceptacion({ restaurantId: restaurant.id, ownerId: owner.id, email: owner.email, origen: "registro", ...huellaDe(req) });
    if (esLanding) await crearCartaEjemplo(restaurant.id).catch((e) => console.error("[registrar] carta de ejemplo:", e));
    // Prueba gratis de 7 días con todos los módulos desde que se crea la cuenta (dueño, dic 2026), sin esperar a
    // que confirme el correo. Los demás orígenes (Sube tu carta, /planes) la reciben al activar su local.
    if (esLanding) await iniciarPruebaCompleta(restaurant.id, { origen: "landing" }).catch((e) => console.error("[registrar] prueba completa:", e));

    // Limpiar ISR cache para que la página del nuevo local esté disponible de inmediato
    revalidatePath(`/${slug}`);

    // Crear Lead (sin activar hasta confirmar email)
    const lead = await prisma.lead.create({
      data: {
        localName: localName.trim(),
        ownerName: ownerName.trim(),
        email: email.trim().toLowerCase(),
        whatsapp: whatsapp?.trim() || null,
        cartaType: "LINK",
        cartaUrl: tier === "free" ? "__free__" : null,
        cartaStatus: "DELIVERED",
        activated: false,
        completedAt: new Date(),
        generatedSlug: restaurant.slug,
        convertedToOwnerId: owner.id,
        captureSource: esLanding ? ORIGEN_LANDING : undefined,
        ip: ip || undefined,
        city: city || undefined,
      },
    });
    // La página del local (/<slug> y /qr/<slug>) se cachea 1 hora: si alguien entró a esa URL antes de que existiera,
    // quedaba guardado el 404. Se invalida al crear el local.
    try { revalidatePath(`/${restaurant.slug}`); revalidatePath(`/qr/${restaurant.slug}`); } catch {}

    // Generar URL de confirmación (auto-login)
    const confirmUrl = buildAutoLoginUrl(BASE_URL, owner.id);

    if (esLanding) {
      const base = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
      const enviado = await sendAdminEmail({
        to: email.trim().toLowerCase(),
        subject: `Tu panel de ${localName} está listo — QuieroComer`,
        html: correoCredencialesHtml({ ownerName, localName, email: email.trim().toLowerCase(), clave: generatedPassword, entrarUrl: buildAutoLoginUrl(base, owner.id), base }),
        purpose: "email_confirmation",
      }).then(() => true).catch((err: unknown) => { console.error("[registrar] correo de la landing:", err); return false; });
      // Meta (Conversions API): «registro completado» desde el servidor, después de responder (no demora el formulario).
      const evento = `landing_${lead.id}`;
      const cookieHeader = req.headers.get("cookie"), userAgent = req.headers.get("user-agent"), sourceUrl = req.headers.get("referer");
      // Correo al dueño de QuieroComer al tiro (el cron de cada 10 min lo salta: cada aviso tiene su candado).
      after(() => revisarAvisosDueno().catch((e) => console.error("[registrar] aviso al dueño:", e)));
      after(() => capiPruebaLanding({ eventId: evento, email: email.trim().toLowerCase(), phone: whatsapp, sourceUrl, cookieHeader, clientIp: ip, userAgent }));
      // Experimento de la portada (/admin/experimento): el registro suma a la variante que vio este visitante.
      const ck = req.headers.get("cookie");
      if (ck?.includes("qc_lp=")) after(() => import("@/lib/experimento/landing").then((x) => x.anotarRegistro(ck, restaurant.id)).catch(() => {}));
      return NextResponse.json({ ok: true, slug: restaurant.slug, email: email.trim().toLowerCase(), ownerName, localName, enviado, evento });
    }

    // Enviar email de confirmación (sin credenciales — las credenciales van después de confirmar)
    sendAdminEmail({
      to: email.trim().toLowerCase(),
      subject: `Confirma tu cuenta para ${localName} — QuieroComer`,
      html: confirmEmailHtml({ ownerName, restaurantName: localName, confirmUrl, isFree: tier === "free" }),
      purpose: "email_confirmation",
    }).catch((err: unknown) => {
      console.error("[registrar] Error sending confirmation email:", err);
    });

    // Experimento de la portada (/admin/experimento): registro desde el sitio anterior (variante d).
    const ck = req.headers.get("cookie");
    if (ck?.includes("qc_lp=")) after(() => import("@/lib/experimento/landing").then((x) => x.anotarRegistro(ck, restaurant.id)).catch(() => {}));

    return NextResponse.json({
      ok: true,
      slug: restaurant.slug,
      email: email.trim().toLowerCase(),
      ownerName,
      localName,
    });
  } catch (err: any) {
    console.error("[activar/registrar] error:", err);
    return NextResponse.json({ error: err?.message || "Error interno al crear el local" }, { status: 500 });
  }
}

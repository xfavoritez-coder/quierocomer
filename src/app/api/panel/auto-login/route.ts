import { ORIGEN_LANDING, activarPruebaLanding, claveAlAzar } from "@/lib/registro/pruebaLanding";
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { ponerSesionPanel, ponerSesionAdmin } from "@/lib/sesion";
import { prisma } from "@/lib/prisma";
import { sendAdminEmail } from "@/lib/email/sendAdminEmail";
import { buildAutoLoginUrl } from "@/lib/email/autoLoginUrl";
import { sendWhatsApp, buildLoyaltyTrialMessage } from "@/lib/whatsapp";
import crypto from "crypto";
import bcrypt from "bcryptjs";

const COOKIE_MAX_AGE = 60 * 60 * 24 * 40; // 40 days
const IS_PROD = process.env.NODE_ENV === "production";
// Seguridad (dic 2026): sin AUTO_LOGIN_SECRET ya no se usa una clave escrita en el código (cualquiera podía
// fabricar links); se deriva de DATABASE_URL, que es secreta y solo vive en el servidor.
const SECRET = process.env.AUTO_LOGIN_SECRET || crypto.createHash("sha256").update(`qc-auto-login|${process.env.DATABASE_URL || crypto.randomUUID()}`).digest("hex");
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.cl";

/**
 * Auto-login via signed token from email links.
 * GET /api/panel/auto-login?oid=<ownerId>&sig=<signature>&t=<timestamp>
 *
 * Token is valid for 7 days.
 * Clicking this link:
 *   1. Marks email as verified.
 *   2. If this is a new account (subscriptionStatus NONE), activates the 7-day trial,
 *      sends credentials email + WhatsApp, and redirects to /bienvenida with welcome data.
 *   3. Otherwise redirects to /panel as usual.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const oid = searchParams.get("oid");
  const sig = searchParams.get("sig");
  const t = searchParams.get("t");

  if (!oid || !sig || !t) {
    return NextResponse.redirect(new URL("/panel/login", req.url));
  }

  // Verify HMAC signature
  const expected = crypto
    .createHmac("sha256", SECRET)
    .update(`${oid}:${t}`)
    .digest("hex")
    .slice(0, 16);

  if (sig !== expected) {
    return NextResponse.redirect(new URL("/panel/login?error=invalid_link", req.url));
  }

  // Check expiry (7 days)
  const ts = parseInt(t, 10);
  if (isNaN(ts) || Date.now() - ts > 7 * 24 * 60 * 60 * 1000) {
    return NextResponse.redirect(new URL("/panel/login?error=expired", req.url));
  }

  const owner = await prisma.restaurantOwner.findUnique({
    where: { id: oid },
    select: { id: true, role: true, status: true, name: true, email: true, whatsapp: true, emailVerificado: true },
  });

  if (!owner || owner.status !== "ACTIVE") {
    return NextResponse.redirect(new URL("/panel/login", req.url));
  }

  const redirect = searchParams.get("redirect");
  const hasExplicitRedirect = redirect && redirect.startsWith("/panel");
  const isFirstConfirmation = !owner.emailVerificado && !hasExplicitRedirect;

  // Mark email as verified
  await prisma.restaurantOwner.update({
    where: { id: oid },
    data: { lastLoginAt: new Date(), emailVerificado: true, emailVerificadoAt: new Date() },
  });

  // ── First-time confirmation: activate trial + show welcome screen ───────────
  // Skip if there's an explicit redirect (e.g. payment link from expiry email)
  let welcomeCookie: string | null = null;
  let esLanding = false;

  // Registro desde la landing (formulario «Prueba 7 días gratis»): el correo ya trajo usuario y contraseña, así que
  // aquí solo se activa la prueba (7 días, todo encendido) y se entra directo al panel con el diseño nuevo.
  {
    const lead = await prisma.lead.findFirst({ where: { convertedToOwnerId: oid }, select: { captureSource: true }, orderBy: { createdAt: "desc" } });
    esLanding = lead?.captureSource === ORIGEN_LANDING && !hasExplicitRedirect;
    if (esLanding && isFirstConfirmation) {
      await activarPruebaLanding(oid);
      await prisma.lead.updateMany({ where: { convertedToOwnerId: oid, activated: false }, data: { activated: true, activatedAt: new Date(), emailClickedAt: new Date() } });
    }
    if (esLanding) {
      // Entra directo al panel: cuenta como ingreso. lastLoginAt va DESPUÉS de activatedAt (el funnel de /admin
      // solo cuenta ingresos posteriores a la activación) y se marca la visita al panel del lead.
      await prisma.restaurantOwner.update({ where: { id: oid }, data: { lastLoginAt: new Date() } });
      await prisma.lead.updateMany({ where: { convertedToOwnerId: oid, panelVisitedAt: null }, data: { panelVisitedAt: new Date() } });
      // La página pública ya puede mostrarse activada (sin la barra de demo): se invalida su caché.
      try { const rs = await prisma.restaurant.findMany({ where: { ownerId: oid }, select: { slug: true } }); rs.forEach((x) => { if (x.slug) { revalidatePath(`/${x.slug}`); revalidatePath(`/qr/${x.slug}`); } }); } catch {}
    }
  }

  if (isFirstConfirmation && !esLanding) {
    // Get owner's first restaurant (any status — handles both old and new flow)
    const restaurant = await prisma.restaurant.findFirst({
      where: { ownerId: oid },
      select: { id: true, name: true, slug: true, subscriptionStatus: true },
      orderBy: { createdAt: "asc" },
    });

    if (restaurant) {
      // Check if this is a free-only signup (no trial)
      const lead = await prisma.lead.findFirst({
        where: { convertedToOwnerId: oid },
        select: { cartaUrl: true },
        orderBy: { createdAt: "desc" },
      });
      const isFreeOnly = lead?.cartaUrl === "__free__";

      // Activate trial only if not already active and not a free-only signup
      if (restaurant.subscriptionStatus === "NONE") {
        if (isFreeOnly) {
          // Free plan: just mark as non-demo, keep FREE/NONE
          await prisma.restaurant.updateMany({
            where: { ownerId: oid, subscriptionStatus: "NONE" },
            data: { isDemo: false },
          });
        } else {
          // Prueba de 7 días, igual que en todas partes (antes aquí quedaba en 14).
          const trialEnd = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
          await prisma.restaurant.updateMany({
            where: { ownerId: oid, subscriptionStatus: "NONE" },
            data: {
              plan: "PREMIUM",
              subscriptionStatus: "TRIALING",
              trialEndsAt: trialEnd,
              loyaltyStatus: "TRIALING",
              loyaltyTrialEndsAt: trialEnd,
              isDemo: false,
            },
          });
        }
        await prisma.lead.updateMany({
          where: { convertedToOwnerId: oid, activated: false },
          data: { activated: true, activatedAt: new Date() },
        });
      }

      // Generate / regenerate password so we can show it on /bienvenida and email it
      // Clave al azar (antes «nombredellocal2026», fácil de adivinar). Es la primera confirmación del correo.
      const newPassword = claveAlAzar();
      const passwordHash = await bcrypt.hash(newPassword, 10);
      await prisma.restaurantOwner.update({ where: { id: oid }, data: { passwordHash } });

      // Create PanelShortLink for WhatsApp deep-link
      const shortLink = await prisma.panelShortLink.create({ data: { ownerId: oid } });

      // Send credentials email
      const newAutoLoginUrl = buildAutoLoginUrl(BASE_URL, oid);
      sendAdminEmail({
        to: owner.email,
        subject: `🔑 Credenciales de acceso para ${restaurant.name}`,
        html: credentialsEmailHtml({
          ownerName: owner.name,
          restaurantName: restaurant.name,
          email: owner.email,
          password: newPassword,
          autoLoginUrl: newAutoLoginUrl,
          isFree: isFreeOnly,
        }),
        purpose: "activation_welcome",
      }).catch((err) => console.error("[auto-login] credentials email error:", err));

      // Send WhatsApp
      if (owner.whatsapp) {
        const waMsg = buildLoyaltyTrialMessage({
          ownerName: owner.name,
          restaurantName: restaurant.name,
          email: owner.email,
        });
        sendWhatsApp({ to: owner.whatsapp, ...waMsg })
          .catch((err) => console.error("[auto-login] whatsapp error:", err));
      }

      // Welcome cookie (path "/" so redirect always picks it up)
      welcomeCookie = JSON.stringify({
        localName: restaurant.name,
        ownerName: owner.name,
        email: owner.email,
        password: newPassword,
        slug: restaurant.slug,
        isFree: isFreeOnly,
      });
    }
  }

  const token = crypto.randomUUID();
  const base = { path: "/", maxAge: COOKIE_MAX_AGE, sameSite: "lax" as const, secure: IS_PROD };

  // Si viene un redirect explícito (ej. desde email de expiración), respetarlo siempre
  const destination = hasExplicitRedirect
    ? redirect
    : welcomeCookie ? "/bienvenida" : "/panel";

  const response = NextResponse.redirect(new URL(esLanding ? "/panel" : destination!, req.url));
  if (esLanding) response.cookies.set("qc_ui", "v2", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", secure: IS_PROD });
  void token;
  await ponerSesionPanel(response, { id: oid, role: owner.role, maxAge: COOKIE_MAX_AGE, secure: IS_PROD });
  response.cookies.set("panel_ev", "1", { ...base, httpOnly: true });
  response.cookies.set("panel_logged", "1", { ...base, httpOnly: false });

  if (welcomeCookie) {
    // path "/" ensures the cookie is sent on the redirect to /bienvenida
    response.cookies.set("qc_wb", encodeURIComponent(welcomeCookie), {
      path: "/",
      maxAge: 300,
      httpOnly: false,
      sameSite: "lax",
      secure: IS_PROD,
    });
  }

  return response;
}

// ── Credentials email (sent after email confirmation) ─────────────────────────
function credentialsEmailHtml({
  ownerName,
  restaurantName,
  email,
  password,
  autoLoginUrl,
  isFree,
}: {
  ownerName: string;
  restaurantName: string;
  email: string;
  password: string;
  autoLoginUrl: string;
  isFree?: boolean;
}): string {
  const firstName = ownerName.split(" ")[0];
  const panelUrl = "https://quierocomer.com/panel";
  return `<html><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="background-color:#fbf6ec;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;margin:0;padding:0;-webkit-text-size-adjust:100%">
<table cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:430px;margin:0 auto;padding:24px 16px 32px">
<tr><td>
<table cellpadding="0" cellspacing="0" border="0" width="100%">
<tr><td style="text-align:center;padding-bottom:16px">
  <a href="https://quierocomer.com" style="text-decoration:none;"><table cellpadding="0" cellspacing="0" border="0" align="center"><tr>
    <td style="vertical-align:middle;padding-right:3px;"><img src="https://quierocomer.cl/logo.png" alt="" width="24" height="24" style="display:block;" /></td>
    <td style="vertical-align:middle;"><span style="font-family:Georgia,serif;font-size:16px;color:#e8930a;">QuieroComer</span></td>
  </tr></table></a>
</td></tr>
</table>
<table cellpadding="0" cellspacing="0" border="0" width="100%" style="background-color:#fffaf1;border-radius:28px;border:1px solid #ead7b7;box-shadow:0 24px 70px rgba(70,45,10,0.10)">
<tr><td style="padding:28px 22px 24px">
<table cellpadding="0" cellspacing="0" border="0" width="100%">
<tr><td style="text-align:center;padding-bottom:10px">
<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:1.15;letter-spacing:-0.02em;margin:0;color:#111111">
  ${restaurantName}<br/>ya está activo 🎉
</h1>
</td></tr>
</table>
<table cellpadding="0" cellspacing="0" border="0" width="100%">
<tr><td style="text-align:center;padding-bottom:20px">
<p style="font-size:15px;color:#7a6547;line-height:1.55;margin:0">
  ${firstName}, ${isFree ? "tu carta QR ya está <strong style=\"color:#111\">activa y lista</strong> para compartir con tus clientes" : "tu cuenta está activa con <strong style=\"color:#111\">7 días Premium gratis</strong>"}.
</p>
</td></tr>
</table>
<table cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f0ebe0;border:1px solid #ead7b7;border-radius:22px;margin-bottom:22px">
<tr><td style="padding:22px 20px">
  <table cellpadding="0" cellspacing="0" border="0" width="100%">
    <tr><td style="text-align:center;padding-bottom:16px">
      <p style="font-size:12px;letter-spacing:0.1em;text-transform:uppercase;font-weight:800;color:#92400e;margin:0">Tus datos de acceso</p>
    </td></tr>
  </table>
  <table cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#fffaf1;border:1px solid #ead7b7;border-radius:12px;margin-bottom:8px">
  <tr><td style="padding:12px 14px">
    <p style="font-size:10px;text-transform:uppercase;letter-spacing:0.1em;font-weight:700;color:#92400e;margin:0 0 4px">Email</p>
    <p style="font-size:14px;color:#111;font-weight:700;margin:0;word-break:break-word">${email}</p>
  </td></tr>
  </table>
  <table cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#fffaf1;border:1px solid #ead7b7;border-radius:12px;margin-bottom:12px">
  <tr><td style="padding:12px 14px">
    <p style="font-size:10px;text-transform:uppercase;letter-spacing:0.1em;font-weight:700;color:#92400e;margin:0 0 4px">Contraseña</p>
    <p style="font-size:14px;color:#111;font-weight:700;margin:0;font-family:monospace,sans-serif;letter-spacing:0.5px">${password}</p>
  </td></tr>
  </table>
  <p style="color:#8a724f;font-size:11px;margin:0;line-height:1.45;text-align:center">Te recomendamos cambiar la contraseña en tu primer ingreso.</p>
</td></tr>
</table>
<table cellpadding="0" cellspacing="0" border="0" width="100%">
<tr><td style="text-align:center;padding-bottom:22px">
  <a href="${autoLoginUrl}" style="display:block;background:#f7a400;color:#ffffff;font-size:16px;font-weight:800;padding:18px 0;border-radius:17px;text-decoration:none;text-align:center;max-width:340px;margin:0 auto;box-shadow:0 14px 26px rgba(242,154,0,0.28)">
    Entrar a mi panel →
  </a>
</td></tr>
</table>
<table cellpadding="0" cellspacing="0" border="0" width="100%">
<tr><td style="text-align:center">
  <a href="${panelUrl}" style="font-size:12px;color:#b8a888;">${panelUrl}</a>
</td></tr>
</table>
</td></tr>
</table>
<table cellpadding="0" cellspacing="0" border="0" width="100%">
<tr><td style="text-align:center;padding-top:20px">
  <p style="color:#b8a888;font-size:11px;margin:0">QuieroComer.cl · ${new Date().getFullYear()} · Hecho en Chile</p>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`;
}

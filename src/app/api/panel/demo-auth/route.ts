import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ponerSesionPanel, verificaLinkPanel } from "@/lib/sesion";
import { revalidatePath } from "next/cache";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { isSuperAdmin } from "@/lib/adminAuth";

const COOKIE_MAX_AGE = 60 * 60 * 4; // 4 hours for demo sessions
const IS_PROD = process.env.NODE_ENV === "production";

/**
 * GET /api/panel/demo-auth?slug=xxx[&k=firma][&ot=token]
 *
 * Seguridad (dic 2026): antes bastaba el slug (público) para entrar como el dueño real de CUALQUIER local.
 * Ahora:
 *  - Local demo sin dueño (isDemo, ownerId null): sesión demo limitada a ESE local (panel_demo_slug firmado).
 *  - Local con dueño: solo entra sin contraseña si el link trae una firma válida (`k`, generada por
 *    firmaLinkPanel para los correos, vence en 30 días) o el token de primera entrada del dueño (`ot`).
 *    Si no: con sesión propia del local pasa directo; si no, va a /panel/login.
 */
export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get("slug");
  if (!slug) return NextResponse.redirect(new URL("/panel/login", req.url));

  const restaurant = await prisma.restaurant.findFirst({
    where: { slug },
    select: { id: true, ownerId: true, isDemo: true, ownerViewToken: true },
  });
  if (!restaurant) return NextResponse.redirect(new URL("/panel/login", req.url));

  const to = req.nextUrl.searchParams.get("to");
  const nextPage = req.nextUrl.searchParams.get("next");
  const seguro = nextPage && /^[a-z0-9\-/?=&]+$/i.test(nextPage) && !nextPage.includes("//") ? nextPage : null;
  const redirectTo = to === "pos" ? "/pos" : seguro ? `/panel/${seguro}` : "/panel";

  let ownerId = "demo";
  let ownerRole = "OWNER";
  let demoSlug: string | undefined = slug;
  let maxAge = COOKIE_MAX_AGE;

  if (restaurant.ownerId) {
    const k = req.nextUrl.searchParams.get("k");
    const ot = req.nextUrl.searchParams.get("ot");
    // Superadmin (sesión verificada por el proxy) entra a cualquier local, como antes desde Actividad/Funnel.
    const okLink = isSuperAdmin(req) || await verificaLinkPanel(slug, k);
    const okOt = !!ot && !!restaurant.ownerViewToken && ot === restaurant.ownerViewToken;
    if (!okLink && !okOt && await assertOwnership(req, restaurant.id)) return NextResponse.redirect(new URL(redirectTo, req.url));
    if (!okLink && !okOt) return NextResponse.redirect(new URL(`/panel/login?next=${encodeURIComponent(redirectTo)}`, req.url));
    if (okOt) {
      prisma.restaurant.updateMany({
        where: { slug, ownerViewToken: ot, ownerViewTokenUsedAt: null },
        data: { ownerViewTokenUsedAt: new Date() },
      }).catch(() => {});
    }
    const owner = await prisma.restaurantOwner.findUnique({ where: { id: restaurant.ownerId }, select: { id: true, role: true, status: true } });
    if (!owner || owner.status === "SUSPENDED") return NextResponse.redirect(new URL("/panel/login", req.url));
    // Un link de correo nunca da superadmin.
    ownerId = owner.id; ownerRole = owner.role === "SUPERADMIN" ? "OWNER" : owner.role; demoSlug = undefined; maxAge = 60 * 60 * 24 * 40;
  } else if (!restaurant.isDemo) {
    return NextResponse.redirect(new URL("/panel/login", req.url));
  }

  // Track panel visit in Lead funnel + invalidar cache ISR del QR
  prisma.lead.updateMany({
    where: { generatedSlug: slug, panelVisitedAt: null },
    data: { panelVisitedAt: new Date() },
  }).then(() => { revalidatePath(`/qr/${slug}`); revalidatePath(`/${slug}`); }).catch(() => {});

  const response = NextResponse.redirect(new URL(redirectTo, req.url));
  await ponerSesionPanel(response, { id: ownerId, role: ownerRole, maxAge, secure: IS_PROD, demoSlug });
  response.cookies.set("panel_demo", restaurant.isDemo ? "1" : "0", { path: "/", maxAge, sameSite: "lax", secure: IS_PROD, httpOnly: false });
  response.cookies.set("panel_logged", "1", { path: "/", maxAge, sameSite: "lax", secure: IS_PROD, httpOnly: false });
  return response;
}

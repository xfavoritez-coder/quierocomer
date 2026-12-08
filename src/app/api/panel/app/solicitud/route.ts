import { NextRequest, NextResponse } from "next/server";
import { isSuperAdmin } from "@/lib/adminAuth";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { prisma } from "@/lib/prisma";
import { registrarSolicitudApp, solicitudApp } from "@/lib/billing/solicitudApp";
import { calcular, seleccionDe } from "@/lib/precios/catalogo";

export const dynamic = "force-dynamic";

/** GET ?restaurantId= → si pagó la app y la estamos creando: desde cuándo y a qué teléfono lo contactamos. */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!isSuperAdmin(req) && !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  try {
    const s = await solicitudApp(restaurantId);
    if (!s) return NextResponse.json({ solicitud: null });
    const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { phone: true, whatsapp: true, appEnabled: true } });
    if (r?.appEnabled) return NextResponse.json({ solicitud: null });
    return NextResponse.json({ solicitud: { at: s.at, telefono: r?.phone || r?.whatsapp || null } });
  } catch { return NextResponse.json({ solicitud: null }); }
}

/**
 * POST { restaurantId } → «Quiero mi app» cuando la app ya viene en su plan (p. ej. Tienda ilimitada) o ya la pagó:
 * deja registrada la solicitud y nos avisa por correo (una sola vez). No cobra nada: el cobro va siempre por
 * /api/billing/plan/pagar. Exige el plan al día (o bonificado).
 */
export async function POST(req: NextRequest) {
  let body: { restaurantId?: string } = {};
  try { body = await req.json(); } catch { /* vacío */ }
  const restaurantId = body.restaurantId || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const [r, subs] = await Promise.all([
    prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { subscriptionStatus: true, currentPeriodEnd: true, billingExempt: true, appEnabled: true } }),
    prisma.billingSubscription.findMany({ where: { restaurantId, status: { in: ["ACTIVE", "TRIALING"] } }, select: { itemId: true } }),
  ]);
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  if (r.appEnabled) return NextResponse.json({ ok: true, yaLaTiene: true });
  const sel = seleccionDe(subs);
  const tiene = sel.modulos.includes("app") || calcular(sel).incluidos.has("app");
  if (!tiene) return NextResponse.json({ error: "La app no está en tu plan todavía." }, { status: 409 });
  const alDia = r.billingExempt || (r.subscriptionStatus === "ACTIVE" && !!r.currentPeriodEnd && r.currentPeriodEnd > new Date());
  if (!alDia) return NextResponse.json({ error: "Tu plan tiene que estar al día para empezar tu app." }, { status: 409 });
  await registrarSolicitudApp(restaurantId, [{ itemId: "app", itemType: "addon", categoryId: null, priceOverride: null }]);
  const s = await solicitudApp(restaurantId);
  return NextResponse.json({ ok: true, solicitud: s });
}

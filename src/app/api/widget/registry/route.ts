import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordWidgetInstall } from "@/lib/ecommerce/widgetRegistry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/widget/registry   body: { slug, device, platform, userId?, active? }
 *
 * Eventos EXPLÍCITOS del widget (app Hand Roll):
 *  - Android confirma que el usuario agregó el widget (requestPinAppWidget) → active:true.
 *  - Android detecta que se quitó el widget (onDeleted, sin instancias) → active:false.
 *
 * El registro continuo (cada refresco) ya lo hacen /api/widget/offers y /mine; este
 * endpoint es para los eventos puntuales de alta/baja. Identidad opcional (userId).
 */
export async function POST(req: NextRequest) {
  let body: { slug?: string; device?: string; platform?: string; userId?: string; active?: boolean } = {};
  try { body = await req.json(); } catch { /* vacío */ }
  const slug = (body.slug || "hand-roll").trim();
  const device = (body.device || "").trim();
  const platform = (body.platform || "").trim();
  if (!device || !platform) return NextResponse.json({ ok: false }, { status: 400 });

  const rest = await prisma.restaurant.findFirst({
    where: { OR: [{ slug }, { ecommerceStoreConfig: { path: ["customDomain"], equals: slug } }] },
    select: { id: true },
  });
  if (!rest) return NextResponse.json({ ok: false }, { status: 404 });

  let name: string | null = null;
  let email: string | null = null;
  const uid = (body.userId || "").trim();
  if (uid) {
    const u = await prisma.qRUser.findUnique({ where: { id: uid }, select: { name: true, email: true } });
    name = u?.name ?? null;
    email = u?.email ?? null;
  }

  await recordWidgetInstall({
    restaurantId: rest.id,
    deviceId: device,
    platform,
    qrUserId: uid || null,
    customerName: name,
    customerEmail: email,
    active: body.active !== false,
  });

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}

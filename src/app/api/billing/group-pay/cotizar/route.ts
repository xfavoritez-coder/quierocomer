import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { totalConItems, validarItems } from "@/lib/billing/grupo-items";

/**
 * POST /api/billing/group-pay/cotizar { restaurantId, itemIds } → { mensualNeto, mensual }
 * Cuánto sería el mes de una sucursal con otro plan/módulos (para el carrito de «Todas las sucursales»).
 * Solo calcula: no guarda nada.
 */
export async function POST(req: NextRequest) {
  const panelId = req.cookies.get("panel_id")?.value;
  const body = await req.json().catch(() => null) as { restaurantId?: string; itemIds?: unknown } | null;
  if (!panelId || !body?.restaurantId) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const owner = await prisma.restaurantOwner.findUnique({ where: { id: panelId }, select: { restaurants: { where: { id: body.restaurantId }, select: { id: true }, take: 1 } } });
  if (!owner?.restaurants[0]) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const items = await validarItems(body.restaurantId, body.itemIds);
  if (!items) return NextResponse.json({ error: "Selección no válida" }, { status: 400 });
  const t = await totalConItems(body.restaurantId, items);
  return NextResponse.json({ mensualNeto: t.totalNet, mensual: t.totalGross });
}

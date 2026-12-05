import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Productos y modificadores del local que NO tienen código Toteat (toteatProductId).
 * Los productos sin código BLOQUEAN el envío a Toteat; los modificadores con precio
 * sin código perderían su itemización. Se muestra en Config → Integración Toteat.
 */
async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return !!r && r.ownerId === panelId;
}

export async function GET(req: NextRequest) {
  const restaurantId = (req.nextUrl.searchParams.get("restaurantId") || "").trim();
  if (!restaurantId) return NextResponse.json({ ok: false, error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 403 });

  // Productos activos sin código.
  const dishes = await prisma.dish.findMany({
    where: { restaurantId, deletedAt: null, isActive: true, toteatProductId: null },
    select: { name: true, price: true },
    orderBy: { name: "asc" },
  });

  // Modificadores sin código (vía group → template → restaurant), deduplicados por
  // nombre+precio (un mismo modificador se repite en varias plantillas).
  const opts = await prisma.modifierTemplateOption.findMany({
    where: { toteatProductId: null, group: { template: { restaurantId } } },
    select: { name: true, priceAdjustment: true },
  });
  const seen = new Map<string, { name: string; price: number }>();
  for (const o of opts) {
    const key = `${o.name}__${o.priceAdjustment}`;
    if (!seen.has(key)) seen.set(key, { name: o.name, price: o.priceAdjustment });
  }
  const uniq = [...seen.values()];
  const modifiersPaid = uniq.filter((u) => u.price > 0).sort((a, b) => a.name.localeCompare(b.name));
  const modifiersFree = uniq.filter((u) => u.price <= 0).map((u) => ({ name: u.name })).sort((a, b) => a.name.localeCompare(b.name));

  return NextResponse.json({
    ok: true,
    products: dishes.map((d) => ({ name: d.name, price: d.price })),
    modifiersPaid,
    modifiersFree,
  });
}

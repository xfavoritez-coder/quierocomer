import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { deriveHourly } from "@/lib/ecommerce/tiemposLog";
import { toChileDateStr, chileDayEnd } from "@/lib/promoDates";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/**
 * GET /api/panel/ecommerce/tiempos-historial?restaurantId=…&day=YYYY-MM-DD
 * Serie "por hora" (escalón) de los tiempos Delivery/Retiro/Motoristas del día pedido.
 * Lee UNA fila (el JSON ecommerceStoreConfig con su waitTimeLog) → sin polling, muy barato.
 */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId");
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ecommerceStoreConfig: true } });
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const dayParam = req.nextUrl.searchParams.get("day");
  const day = dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) ? dayParam : toChileDateStr(new Date());

  const cfg = parseStoreConfig(r.ecommerceStoreConfig);

  // Cambios registrados hasta el fin del día pedido (los últimos ~300 bastan: incluye el
  // vigente antes del día para el arrastre + todos los del día). Historial permanente.
  const dayEnd = chileDayEnd(day)?.getTime() ?? Date.now();
  const rows = await prisma.waitTimeChange.findMany({
    where: { restaurantId, changedAt: { lte: new Date(dayEnd) } },
    orderBy: { changedAt: "desc" },
    take: 300,
    select: { changedAt: true, deliveryMin: true, pickupMin: true, driverMin: true },
  });
  const log = rows.reverse().map((x) => ({
    t: x.changedAt.getTime(),
    d: x.deliveryMin != null ? String(x.deliveryMin) : "",
    r: x.pickupMin != null ? String(x.pickupMin) : "",
    m: x.driverMin != null ? String(x.driverMin) : "",
  }));
  const series = deriveHourly(log, day, { d: cfg.waitTimeDelivery, r: cfg.waitTimePickup, m: cfg.waitTimeDriver });

  return NextResponse.json(series);
}

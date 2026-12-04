import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { deriveHourly } from "@/lib/ecommerce/tiemposLog";
import { toChileDateStr } from "@/lib/promoDates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = req.cookies.get("panel_id")?.value;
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

  const raw = (r.ecommerceStoreConfig && typeof r.ecommerceStoreConfig === "object" && !Array.isArray(r.ecommerceStoreConfig))
    ? (r.ecommerceStoreConfig as Record<string, unknown>) : {};
  const cfg = parseStoreConfig(raw);
  const series = deriveHourly(raw.waitTimeLog, day, { d: cfg.waitTimeDelivery, r: cfg.waitTimePickup, m: cfg.waitTimeDriver });

  return NextResponse.json(series);
}

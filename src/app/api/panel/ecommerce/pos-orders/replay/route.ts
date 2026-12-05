import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { parseDeliveryConfig } from "@/lib/ecommerce/delivery";
import { chileDayStart, chileDayEnd, toChileDateStr } from "@/lib/promoDates";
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
 * GET /api/panel/ecommerce/pos-orders/replay?restaurantId=&driverId=&day=YYYY-MM-DD
 * Datos para REPLAY del día de un repartidor PROPIO: sus pedidos con marcas de tiempo
 * (creado/listo/despachado/entregado) + tiempo prometido, su recorrido GPS (pings) y el local.
 */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  const driverId = req.nextUrl.searchParams.get("driverId") || "";
  if (!restaurantId || !driverId) return NextResponse.json({ error: "Falta restaurantId o driverId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const dayParam = req.nextUrl.searchParams.get("day");
  const day = dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) ? dayParam : toChileDateStr(new Date());
  const desde = chileDayStart(day) ?? new Date();
  const hasta = chileDayEnd(day) ?? new Date();

  const [restaurant, driver, orders, pings] = await Promise.all([
    prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { name: true, address: true, lat: true, lng: true, ecommerceDeliveryConfig: true } }),
    prisma.driver.findUnique({ where: { id: driverId }, select: { displayName: true, photoUrl: true } }),
    prisma.posOrder.findMany({
      where: { restaurantId, assignedDriverId: driverId, posStatus: { not: "canceled" }, createdAt: { gte: desde, lte: hasta } },
      select: {
        id: true, customerName: true, addressLine: true, customerLat: true, customerLng: true,
        totalAmount: true, paidAmount: true, promisedMinutes: true, isDelivery: true,
        createdAt: true, opsReadyForDeliveryAt: true, opsDispatchedAt: true, opsDeliveredAt: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.posDriverLocation.findMany({
      where: { driverId, createdAt: { gte: desde, lte: hasta } },
      select: { lat: true, lng: true, createdAt: true },
      orderBy: { createdAt: "asc" },
      take: 20000,
    }),
  ]);

  // Submuestreo uniforme (~2000 puntos) para no truncar el final ni cargar de más: conserva
  // todo el lapso del día. (Antes un take bajo truncaba y el repartidor quedaba congelado.)
  const MAX_PINGS = 2000;
  const step = Math.max(1, Math.ceil(pings.length / MAX_PINGS));
  const sampled = pings.filter((_, i) => i % step === 0 || i === pings.length - 1);

  const dcfg = parseDeliveryConfig(restaurant?.ecommerceDeliveryConfig);
  const localLat = dcfg.origin?.lat ?? restaurant?.lat ?? null;
  const localLng = dcfg.origin?.lng ?? restaurant?.lng ?? null;

  return NextResponse.json({
    day,
    driver: { name: driver?.displayName || "Repartidor", photo: driver?.photoUrl || null },
    local: localLat != null && localLng != null ? { name: restaurant?.name || "Local", lat: localLat, lng: localLng } : null,
    orders: orders.map((o) => ({
      id: o.id,
      customerName: o.customerName || "Cliente",
      addressLine: o.addressLine || "",
      lat: o.customerLat ?? null,
      lng: o.customerLng ?? null,
      total: o.totalAmount,
      paid: o.totalAmount > 0 && o.paidAmount >= o.totalAmount,
      promisedMinutes: o.promisedMinutes ?? null,
      createdAt: o.createdAt.getTime(),
      readyAt: o.opsReadyForDeliveryAt ? o.opsReadyForDeliveryAt.getTime() : null,
      dispatchedAt: o.opsDispatchedAt ? o.opsDispatchedAt.getTime() : null,
      deliveredAt: o.opsDeliveredAt ? o.opsDeliveredAt.getTime() : null,
    })),
    pings: sampled.map((p) => ({ lat: p.lat, lng: p.lng, t: p.createdAt.getTime() })),
  });
}

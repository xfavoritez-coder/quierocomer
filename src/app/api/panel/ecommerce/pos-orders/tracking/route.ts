import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { geocodePosOrders } from "@/lib/ecommerce/geocode";
import { parseDeliveryConfig } from "@/lib/ecommerce/delivery";
import { pyaRefreshAndPersist } from "@/lib/ecommerce/pedidosya";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) {
    return teamMemberCanAccess(panelId.slice(3), restaurantId);
  }
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/** GET /api/panel/ecommerce/pos-orders/tracking?restaurantId=X
 *  Repartos activos (en reparto) con ubicación del repartidor para el mapa en vivo. */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const origin = req.nextUrl.origin;

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { name: true, address: true, lat: true, lng: true, ecommerceConfig: true, ecommerceDeliveryConfig: true },
  });

  // Ubicación del local: la configurada en Ecommerce → Delivery (origin);
  // como respaldo, el lat/lng del restaurante.
  const deliveryCfg = parseDeliveryConfig(restaurant?.ecommerceDeliveryConfig);
  const localLat = deliveryCfg.origin?.lat ?? restaurant?.lat ?? null;
  const localLng = deliveryCfg.origin?.lng ?? restaurant?.lng ?? null;
  const localAddress = deliveryCfg.originAddress ?? restaurant?.address ?? null;

  // Pedidos de DELIVERY activos (no entregados ni cancelados) para posicionarlos en
  // el mapa: en preparación, listos y en reparto. Los RETIROS NO aplican a esta pantalla
  // (es seguimiento de reparto): se excluyen con isDelivery=true.
  const orders = await prisma.posOrder.findMany({
    where: { restaurantId, isDelivery: true, opsStage: { not: "delivered" }, posStatus: { not: "canceled" } },
    orderBy: [{ opsDispatchedAt: "desc" }, { updatedAt: "desc" }],
    include: { assignedDriver: { select: { displayName: true, photoUrl: true } } },
  });

  // Repartidores PedidosYa: PedidosYa NO empuja ubicación por webhook → la
  // consultamos a su API (throttle 12s) para pintar al repartidor en el mapa en
  // vivo, igual que Uber. Actualiza order.courier en memoria + lo persiste.
  const restForPya = { ecommerceConfig: restaurant?.ecommerceConfig, name: restaurant?.name, address: restaurant?.address, phone: null, whatsapp: null };
  await Promise.all(
    orders.filter((o) => o.pyaShippingId && o.opsStage !== "delivered").map(async (o) => {
      try {
        const c = await pyaRefreshAndPersist({ id: o.id, pyaShippingId: o.pyaShippingId, courier: o.courier, restaurant: restForPya }, { minAgeMs: 12000 });
        if (c) (o as unknown as { courier: unknown }).courier = c;
      } catch { /* la próxima vuelta reintenta */ }
    }),
  );

  // Un pedido con dirección pero sin monto de delivery se toma como retiro
  // (no lleva casa del cliente en el mapa).
  const isDeliveryOrder = (o: { isDelivery: boolean; deliveryFee: number }) => o.isDelivery && o.deliveryFee > 0;

  // Geocodifica (y persiste) las direcciones delivery que aún no tengan coords,
  // para que la casa del cliente aparezca en el mapa.
  const toGeo = orders.filter((o) => isDeliveryOrder(o) && o.addressLine && (o.customerLat == null || o.customerLng == null));
  const geo = toGeo.length
    ? await geocodePosOrders(restaurant, toGeo.map((o) => ({ id: o.id, addressLine: o.addressLine || "", customerLat: o.customerLat, customerLng: o.customerLng })), 8)
    : new Map<string, { lat: number; lng: number }>();

  const items = orders.map((o) => {
    const courier = o.courier as { status?: string; trackingUrl?: string; source?: string; name?: string; courierName?: string; location?: { lat?: number; lng?: number } | null } | null;
    const courierName = o.uberDeliveryId ? "Uber Direct" : o.pyaShippingId ? "PedidosYa" : courier?.source === "ubereats" ? "Uber Eats" : null;
    // Ubicación en vivo del repartidor EXTERNO (Uber Eats/Direct/PedidosYa), que
    // llega por el webhook del courier y vive en PosOrder.courier.location. Los
    // repartidores PROPIOS reportan por GPS en lastLat/lastLng. Usamos la del
    // courier cuando no hay ping interno → el externo también se pinta en el mapa.
    const courierLat = typeof courier?.location?.lat === "number" ? courier.location.lat : null;
    const courierLng = typeof courier?.location?.lng === "number" ? courier.location.lng : null;
    return {
      id: o.id,
      orderReference: o.orderReference,
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      addressLine: o.addressLine,
      totalAmount: o.totalAmount,
      opsStage: o.opsStage,
      isDelivery: isDeliveryOrder(o),
      promisedMinutes: o.promisedMinutes ?? null,
      createdAt: o.createdAt ? o.createdAt.toISOString() : null,
      paid: o.totalAmount > 0 && o.paidAmount >= o.totalAmount,
      destLat: o.customerLat ?? geo.get(o.id)?.lat ?? null,
      destLng: o.customerLng ?? geo.get(o.id)?.lng ?? null,
      driverId: o.assignedDriverId ?? null,
      driverName: o.assignedDriver?.displayName || courier?.courierName || courier?.name || o.assignedTo || null,
      driverPhoto: o.assignedDriver?.photoUrl || null,
      driverLat: o.lastLat ?? courierLat,
      driverLng: o.lastLng ?? courierLng,
      lastPingAt: o.trackingLastPingAt ? o.trackingLastPingAt.toISOString() : null,
      dispatchedAt: o.opsDispatchedAt ? o.opsDispatchedAt.toISOString() : null,
      trackingUrl: o.trackingToken ? `${origin}/track/${o.trackingToken}` : null,
      courierName,
      courierStatus: courier?.status || null,
      courierTrackingUrl: courier?.trackingUrl || null,
    };
  });

  const local = restaurant && localLat != null && localLng != null
    ? { name: restaurant.name, address: localAddress, lat: localLat, lng: localLng }
    : null;

  return NextResponse.json({ orders: items, local });
}

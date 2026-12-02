import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { deliveryHandrollVendor, fetchDhTracking, mapDhStatus, dhCourier, dhCourierRecord, dhStatusLabelEs } from "@/lib/ecommerce/deliverySync";
import { pyaRefreshAndPersist } from "@/lib/ecommerce/pedidosya";
import { syncOnlineOrderFromPos, STAGE_TO_STATUS } from "@/lib/ecommerce/syncOnlineFromPos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACTIVE = new Set(["PENDING", "ACCEPTED", "PREPARING", "READY", "IN_DELIVERY"]);

/**
 * GET /api/ecommerce/order-tracking/[orderId]
 * Estado + ubicación en vivo del repartidor desde deliveryhandroll (solo locales
 * habilitados). La página de seguimiento le hace polling. Sincroniza el estado a la BD.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;

  const order = await prisma.onlineOrder.findUnique({
    where: { id: orderId },
    select: {
      id: true, orderNumber: true, toteatOrderId: true, status: true, statusHistory: true,
      orderType: true, deliveryLat: true, deliveryLng: true, courier: true, restaurantId: true,
      customerPhone: true, createdAt: true,
      restaurant: { select: { ecommerceConfig: true } },
    },
  });
  if (!order) return NextResponse.json({ ok: false, error: "No encontrado" }, { status: 404 });

  const vendor = deliveryHandrollVendor(order.restaurant.ecommerceConfig);
  const customer = order.deliveryLat != null && order.deliveryLng != null ? { lat: order.deliveryLat, lng: order.deliveryLng } : null;

  // ── Fuente NATIVA de QuieroComer (prioridad sobre deliveryhandroll) ──────────
  // El PosOrder espejo (externalId "oo-<id>") tiene la ubicación del repartidor
  // PROPIO (GPS lastLat/lng) o del courier EXTERNO nativo (Uber Direct/PedidosYa:
  // courier.location), igual que /api/track. PedidosYa no empuja ubicación → se
  // refresca por polling (throttle 15s) en cada consulta del cliente.
  if (order.orderType === "DELIVERY" && ACTIVE.has(order.status)) {
    const pos = await prisma.posOrder.findFirst({
      where: { externalId: `oo-${order.id}` },
      select: { id: true, opsStage: true, posStatus: true, customerLat: true, customerLng: true, lastLat: true, lastLng: true, assignedTo: true, courier: true, pyaShippingId: true, uberDeliveryId: true, restaurant: { select: { ecommerceConfig: true, name: true, address: true, phone: true, whatsapp: true } } },
    });
    if (pos) {
      let pc = (pos.courier && typeof pos.courier === "object" && !Array.isArray(pos.courier)) ? (pos.courier as Record<string, any>) : null;
      if (pos.pyaShippingId && pos.opsStage !== "delivered") {
        const refreshed = await pyaRefreshAndPersist(pos, { minAgeMs: 15000 }).catch(() => null);
        if (refreshed) pc = refreshed as Record<string, any>;
      }
      let dLat: number | null = pos.lastLat ?? pc?.location?.lat ?? null;
      let dLng: number | null = pos.lastLng ?? pc?.location?.lng ?? null;
      if (dLat != null && dLng != null && Math.abs(dLat) < 0.5 && Math.abs(dLng) < 0.5) { dLat = null; dLng = null; }
      const nativeExternal = !!(pos.pyaShippingId || pos.uberDeliveryId || pc?.deliveryId || pc?.source === "ubereats");
      // Usamos la fuente nativa si hay ubicación (propia o externa) o un courier
      // externo nativo asignado. Si no, caemos a deliveryhandroll (abajo).
      if (dLat != null || nativeExternal) {
        // SELF-HEAL: el PosOrder es la fuente de verdad. Si va más avanzado que el
        // OnlineOrder (webhook perdido), sincronizamos el estado aquí mismo
        // (out_for_delivery→IN_DELIVERY, delivered→DONE) para no quedar pegado.
        let status = order.status;
        const mapped = pos.posStatus === "canceled" ? "CANCELLED" : STAGE_TO_STATUS[pos.opsStage];
        if (mapped && mapped !== order.status) {
          await syncOnlineOrderFromPos({ restaurantId: order.restaurantId, externalId: `oo-${order.id}`, opsStage: pos.opsStage, posStatus: pos.posStatus }).catch(() => {});
          status = mapped;
        }
        const provider = pos.pyaShippingId ? "pedidosya" : (pos.uberDeliveryId || pc?.deliveryId || pc?.source === "ubereats") ? "uber" : null;
        // Casa del cliente para el mapa: coords del OnlineOrder o, si no las tiene
        // (pedidos del POS sin geocodificar), las del PosOrder (igual que /api/track)
        // → así el mapa muestra repartidor Y destino y encuadra ambos.
        const destLat = order.deliveryLat ?? pos.customerLat ?? pc?.dropoffLat ?? null;
        const destLng = order.deliveryLng ?? pos.customerLng ?? pc?.dropoffLng ?? null;
        const custOut = destLat != null && destLng != null ? { lat: destLat, lng: destLng } : customer;
        return NextResponse.json({
          ok: true, enabled: true, status,
          courier: { lat: dLat, lng: dLng, name: pc?.courierName || pos.assignedTo || null, label: null, vehicle: pc?.courierVehicle ?? null, provider, pin: pc?.pin ?? pc?.dropoffPin ?? null },
          customer: custOut, live: true,
        });
      }
    }
  }

  // Sin integración, o pedido que no es delivery, o ya terminado → nada que sincronizar.
  if (!vendor || order.orderType !== "DELIVERY" || !ACTIVE.has(order.status)) {
    return NextResponse.json({ ok: true, enabled: !!vendor, status: order.status, courier: null, customer, live: false });
  }

  const track = await fetchDhTracking({ vendorName: vendor, orderNumber: order.orderNumber, toteatOrderId: order.toteatOrderId, expected: { phone: order.customerPhone, createdAt: order.createdAt } });
  const newStatus = mapDhStatus(track);
  const courier = dhCourier(track);
  const custFromDh = track && track.customer_lat != null && track.customer_lng != null ? { lat: Number(track.customer_lat), lng: Number(track.customer_lng) } : null;

  // Persistir cambio de estado + ubicación del repartidor (best-effort).
  let status = order.status;
  if (newStatus && newStatus !== order.status && order.status !== "CANCELLED") {
    status = newStatus;
    const hist = Array.isArray(order.statusHistory) ? (order.statusHistory as { status: string; ts: string }[]) : [];
    const last = hist[hist.length - 1]?.status;
    const nextHist = last === newStatus ? hist : [...hist, { status: newStatus, ts: new Date().toISOString() }];
    await prisma.onlineOrder.update({ where: { id: order.id }, data: { status: newStatus, statusHistory: nextHist } }).catch(() => {});
  }
  if (courier && (courier.lat != null || courier.name)) {
    const prev = (order.courier && typeof order.courier === "object" ? order.courier : {}) as Record<string, unknown>;
    await prisma.onlineOrder.update({
      where: { id: order.id },
      data: { courier: dhCourierRecord(track, courier, prev) as Prisma.InputJsonObject },
    }).catch(() => {});
  }

  return NextResponse.json({
    ok: true,
    enabled: true,
    status,
    courier: courier ? { lat: courier.lat, lng: courier.lng, name: courier.name, label: dhStatusLabelEs(track?.public_status_code) || courier.label, vehicle: courier.vehicle, provider: courier.provider, pin: courier.pin } : null,
    customer: custFromDh || customer,
    live: true,
  });
}

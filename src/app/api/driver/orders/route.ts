import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authDriver } from "@/lib/driver/auth";
import { chileTodayYmd, chileDayRangeUtc, serializeOrder, dashboardStats } from "@/lib/driver/serialize";
import { geocodePosOrders } from "@/lib/ecommerce/geocode";
import { parseDeliveryConfig } from "@/lib/ecommerce/delivery";
import { parseCentroPedidosConfig, posFeatures } from "@/lib/ecommerce/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/driver/orders?date=YYYY-MM-DD → dashboard (available/mine/done). */
export async function GET(req: NextRequest) {
  const driver = await authDriver(req);
  if (!driver) return NextResponse.json({ ok: false, error: "Sesión inválida." }, { status: 401 });

  const date = (req.nextUrl.searchParams.get("date") || "").trim() || chileTodayYmd();
  const { start, end } = chileDayRangeUtc(date);
  const range = { gte: start, lte: end };
  const origin = req.nextUrl.origin;
  const rid = driver.restaurantId;
  const inc = { resends: true } as const;

  const [available, mine, done] = await Promise.all([
    prisma.posOrder.findMany({
      // Un pedido con dirección pero sin monto de delivery se toma como retiro:
      // no debe ofrecerse a los repartidores.
      where: { restaurantId: rid, isDelivery: true, deliveryFee: { gt: 0 }, opsStage: "ready", posStatus: { not: "canceled" }, assignedDriverId: null, uberDeliveryId: null, pyaShippingId: null, createdAt: range },
      include: inc, orderBy: [{ opsReadyForDeliveryAt: "asc" }, { createdAt: "asc" }],
    }),
    prisma.posOrder.findMany({
      where: { restaurantId: rid, assignedDriverId: driver.id, opsStage: "out_for_delivery", posStatus: { not: "canceled" }, createdAt: range },
      include: inc, orderBy: [{ opsDispatchedAt: "desc" }, { updatedAt: "desc" }],
    }),
    prisma.posOrder.findMany({
      where: { restaurantId: rid, assignedDriverId: driver.id, opsStage: "delivered", posStatus: { not: "canceled" }, createdAt: range },
      include: inc, orderBy: { opsDeliveredAt: "desc" }, take: 50,
    }),
  ]);

  // Geocoding lazy (con presupuesto) de los pedidos visibles sin coordenadas.
  const toGeo = [...available, ...mine];
  if (toGeo.some((o) => o.customerLat == null && o.addressLine)) {
    const rest = await prisma.restaurant.findUnique({ where: { id: rid }, select: { ecommerceConfig: true } });
    const coords = await geocodePosOrders(rest, toGeo.map((o) => ({ id: o.id, addressLine: o.addressLine, customerLat: o.customerLat, customerLng: o.customerLng })), 6);
    for (const o of toGeo) { const c = coords.get(o.id); if (c) { o.customerLat = c.lat; o.customerLng = c.lng; } }
  }

  // Método/estado de pago: del OnlineOrder ligado (pedidos QC: externalId "oo-<id>").
  const ooIds = [...available, ...mine, ...done]
    .map((o) => (o.externalId?.startsWith("oo-") ? o.externalId.slice(3) : null))
    .filter((v): v is string => !!v);
  const payMap = new Map<
    string,
    { paymentMethod: string | null; paymentStatus: string | null; webpayPaymentType: string | null }
  >();
  if (ooIds.length) {
    const oos = await prisma.onlineOrder.findMany({
      where: { id: { in: ooIds } },
      select: { id: true, paymentMethod: true, paymentStatus: true, webpayPaymentType: true },
    });
    for (const oo of oos)
      payMap.set(oo.id, {
        paymentMethod: oo.paymentMethod,
        paymentStatus: oo.paymentStatus,
        webpayPaymentType: oo.webpayPaymentType,
      });
  }
  const payOf = (o: { externalId: string }) =>
    o.externalId?.startsWith("oo-") ? payMap.get(o.externalId.slice(3)) : undefined;

  // Datos del local: header/mini-mapa + toggles de pago.
  const restInfo = await prisma.restaurant.findUnique({
    where: { id: rid },
    select: { name: true, logoUrl: true, lat: true, lng: true, ecommerceDeliveryConfig: true, centroPedidosConfig: true },
  });
  const centro = parseCentroPedidosConfig(restInfo?.centroPedidosConfig);
  // Mostrar estado de pago SOLO si hay fuente de verdad: cobros en el POS, o
  // envío a Toteat (que reporta el pago de vuelta). Si ambos OFF → sin badge en la app.
  const showPayment = posFeatures(centro).charges || centro?.posSendToToteat === true;

  const availableJson = available.map((o) => serializeOrder(o, origin, payOf(o), showPayment));
  const mineJson = mine.map((o) => serializeOrder(o, origin, payOf(o), showPayment));
  const doneJson = done.map((o) => serializeOrder(o, origin, payOf(o), showPayment));
  const deliveryCfg = parseDeliveryConfig(restInfo?.ecommerceDeliveryConfig);
  const localLat = deliveryCfg.origin?.lat ?? restInfo?.lat ?? null;
  const localLng = deliveryCfg.origin?.lng ?? restInfo?.lng ?? null;

  return NextResponse.json({
    ok: true,
    date,
    driver: driver.displayName,
    driver_photo: driver.photoUrl || "",
    vehicle_type: driver.vehicleType || "",
    vehicle_color: driver.vehicleColor || "",
    restaurant_name: restInfo?.name || "",
    restaurant_logo: restInfo?.logoUrl || "",
    restaurant_lat: localLat,
    restaurant_lng: localLng,
    dashboard: dashboardStats(mineJson, doneJson),
    available: availableJson,
    mine: mineJson,
    done: doneJson,
  });
}

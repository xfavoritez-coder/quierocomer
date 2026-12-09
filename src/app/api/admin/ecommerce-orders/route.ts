import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth, isSuperAdmin } from "@/lib/adminAuth";
import { chileDayRangeUtc } from "@/lib/driver/serialize";

// Pedidos de ecommerce (storefront propio de cada local) a nivel plataforma, vista por
// día en hora de Chile, + gráfico por hora de la cantidad de PAGOS FALLIDOS en general.
// Solo superadmin: es una vista global de todos los locales.

// Categorías de PAYMENT_LOG que representan un pago fallido (NO reembolsos ni otros logs).
// Ver src/app/api/ecommerce/webpay/return y payment/fail: abandoned / user_aborted /
// timeout / rejected_by_bank / commit_error. Se agregan sinónimos defensivos.
const FAIL_CATEGORIES = new Set([
  "abandoned", "user_aborted", "aborted", "timeout", "rejected_by_bank",
  "rejected", "commit_error", "error", "failed",
]);

// Hora 0–23 en America/Santiago para una fecha UTC dada.
function chileHour(d: Date): number {
  const s = new Intl.DateTimeFormat("en-US", { hour: "2-digit", hour12: false, timeZone: "America/Santiago" }).format(d);
  const h = parseInt(s, 10);
  return Number.isFinite(h) ? (h % 24) : 0;
}

// Fecha de hoy (YYYY-MM-DD) en Chile.
function todayChileYmd(): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/Santiago" }).format(new Date());
}

export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const date = searchParams.get("date") || todayChileYmd();
  const restaurantId = searchParams.get("restaurantId") || null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "Bad date" }, { status: 400 });

  const { start, end } = chileDayRangeUtc(date);

  const where: { source: string; createdAt: { gte: Date; lte: Date }; restaurantId?: string; restaurant?: { isInternal: boolean } } = {
    source: "ecommerce",
    createdAt: { gte: start, lte: end },
  };
  // Locales internos/de muestra operados por QC (isInternal, p.ej. "Fuego demo") no
  // entran en el reporte global. Si se filtra un local específico se respeta aunque
  // sea interno (lo eligió el usuario a propósito).
  if (restaurantId) where.restaurantId = restaurantId;
  else where.restaurant = { isInternal: false };

  const rows = await prisma.onlineOrder.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: {
      id: true, restaurantId: true, orderNumber: true,
      customerName: true, customerPhone: true, customerEmail: true,
      orderType: true, deliveryAddress: true,
      paymentMethod: true, paymentStatus: true, status: true,
      total: true, items: true, notes: true, createdAt: true, statusHistory: true,
      restaurant: { select: { name: true, slug: true } },
    },
  });

  // Gráfico por hora: cantidad de INTENTOS de pago fallidos, bucket por hora Chile del
  // ts del PAYMENT_LOG (captura reintentos, no solo el estado final del pedido).
  const hourly = new Array(24).fill(0) as number[];
  const hourlyByRestaurant = new Map<string, number>();
  let failedAttempts = 0;
  for (const o of rows) {
    const hist = Array.isArray(o.statusHistory) ? (o.statusHistory as unknown as Record<string, unknown>[]) : [];
    for (const e of hist) {
      if (!e || e.status !== "PAYMENT_LOG") continue;
      if (e.type === "REFUND_LOG") continue; // reembolsos no son fallos de pago
      const cat = String(e.category || "").toLowerCase();
      if (!FAIL_CATEGORIES.has(cat)) continue;
      const ts = e.ts ? new Date(e.ts as string) : null;
      if (!ts || isNaN(ts.getTime()) || ts < start || ts > end) continue;
      hourly[chileHour(ts)]++;
      failedAttempts++;
      hourlyByRestaurant.set(o.restaurant?.name || "—", (hourlyByRestaurant.get(o.restaurant?.name || "—") || 0) + 1);
    }
  }

  // Resumen del día.
  const totalOrders = rows.length;
  const paidOrders = rows.filter(o => o.paymentStatus === "paid").length;
  const failedOrders = rows.filter(o => o.paymentStatus === "failed").length;
  const pendingOrders = totalOrders - paidOrders - failedOrders;
  const revenue = rows.reduce((s, o) => s + (o.paymentStatus === "paid" ? (o.total || 0) : 0), 0);

  // Desglose de los PENDIENTES por método de pago. La mayoría son efectivo/transferencia
  // (métodos offline que nunca se marcan "pagado" automáticamente, no hay riesgo); los
  // pendientes de método online sí son pagos sin confirmar que vale la pena mirar.
  const ONLINE_METHODS = new Set(["webpay", "flow", "mercadopago", "mercado pago", "tuu"]);
  const pendingByMethod: { method: string; count: number; online: boolean }[] = [];
  const pendMap = new Map<string, number>();
  for (const o of rows) {
    if (o.paymentStatus === "paid" || o.paymentStatus === "failed") continue;
    const m = (o.paymentMethod || "—").toLowerCase();
    pendMap.set(m, (pendMap.get(m) || 0) + 1);
  }
  for (const [method, count] of pendMap.entries()) {
    pendingByMethod.push({ method, count, online: ONLINE_METHODS.has(method) });
  }
  pendingByMethod.sort((a, b) => b.count - a.count);

  // Top locales por pagos fallidos (para contexto del gráfico "en general").
  const topFailRestaurants = Array.from(hourlyByRestaurant.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const orders = rows.map(o => ({
    id: o.id, restaurantId: o.restaurantId, orderNumber: o.orderNumber,
    restaurant: o.restaurant,
    customerName: o.customerName, customerPhone: o.customerPhone, customerEmail: o.customerEmail,
    orderType: o.orderType, deliveryAddress: o.deliveryAddress,
    paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus, status: o.status,
    total: o.total, items: o.items, notes: o.notes, createdAt: o.createdAt,
  }));

  return NextResponse.json({
    date,
    hourly,
    stats: { totalOrders, paidOrders, failedOrders, pendingOrders, failedAttempts, revenue },
    pendingByMethod,
    topFailRestaurants,
    orders,
  });
}

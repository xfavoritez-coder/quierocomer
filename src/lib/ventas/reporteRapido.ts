import { prisma } from "@/lib/prisma";
import { chileDayRangeUtc } from "@/lib/driver/serialize";

// Reporte ligero de ventas (Inicio y notificaciones). Movido desde /api/panel/inicio/ventas.

/** Monto de una línea (mismos campos que lee el reporte de ventas). */
function montoLinea(ln: Record<string, unknown>, qty: number): number {
  const n = (k: string) => Number(ln[k]);
  for (const k of ["amountAfterTax", "netPrice"]) if (n(k) > 0) return n(k);
  for (const k of ["unitPriceAfterTax", "unitTotal", "unit_price", "unitPrice", "price"]) if (n(k) > 0) return n(k) * qty;
  for (const k of ["amount", "total"]) if (n(k) > 0) return n(k);
  return 0;
}

type Canal = { name: string; sales: number; orders: number };
type Producto = { name: string; qty: number; revenue: number };
type Hora = { hour: number; sales: number; orders: number };
export type Rep = { productSales: number; ordersCount: number; tipsTotal: number; discountTotal: number; hourly: Hora[]; channels: Canal[]; products: Producto[]; dineInStats?: { totalOrders: number } };

function chileHour(d: Date): number {
  const h = parseInt(new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hour: "2-digit", hour12: false }).format(d), 10);
  return h === 24 ? 0 : h;
}
function chileMinute(d: Date): number {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  return (parseInt(p.find((x) => x.type === "hour")?.value || "0", 10) % 24) * 60 + parseInt(p.find((x) => x.type === "minute")?.value || "0", 10);
}

const CANAL: Record<string, string> = { "dine-in": "Mesa", dinein: "Mesa", pickup: "Retiro", delivery: "Delivery", quick: "Venta rapida", QUICK: "Venta rapida" };
const ONLINE_PAY = ["webpay", "flow", "mercadopago"];

/** Reporte ligero de un rango de fechas para el Inicio. No hace atribución multimarca (eso es del reporte completo). */
export async function reporteRapido(restaurantId: string, fromYmd: string, toYmd: string, untilMinute: number | null): Promise<Rep> {
  const start = chileDayRangeUtc(fromYmd).start;
  const end = chileDayRangeUtc(toYmd).end;
  const passMinute = (d: Date) => untilMinute === null || chileMinute(d) <= untilMinute;

  const [posOrders, onlineOrders] = await Promise.all([
    prisma.posOrder.findMany({
      where: { restaurantId, posStatus: { not: "canceled" }, provider: { not: "legacy" }, createdAt: { gte: start, lte: end } },
      select: { totalAmount: true, tipAmount: true, discountAmount: true, deliveryFee: true, createdAt: true, saleType: true, items: true, externalId: true },
    }),
    prisma.onlineOrder.findMany({
      where: { restaurantId, status: { not: "CANCELLED" }, source: { in: ["ecommerce", "toteat-import"] }, createdAt: { gte: start, lte: end }, OR: [{ paymentStatus: "paid" }, { paymentMethod: { notIn: ONLINE_PAY } }] },
      select: { id: true, total: true, discount: true, deliveryFee: true, createdAt: true, source: true, orderType: true, items: true },
    }),
  ]);

  const mirroredIds = new Set(posOrders.filter((o) => o.externalId?.startsWith("oo-")).map((o) => o.externalId!.slice(3)));
  const unmirroredOnline = onlineOrders.filter((o) => !mirroredIds.has(o.id));

  let productSales = 0, ordersCount = 0, tipsTotal = 0, discountTotal = 0, dineIn = 0;
  const hourly = new Map<number, { sales: number; orders: number }>();
  const channels = new Map<string, { sales: number; orders: number }>();
  const products = new Map<string, { qty: number; revenue: number }>();

  for (const o of posOrders) {
    if (!passMinute(o.createdAt)) continue;
    const sale = Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - (o.tipAmount || 0));
    productSales += sale;
    tipsTotal += o.tipAmount || 0;
    discountTotal += o.discountAmount || 0;
    ordersCount++;
    const h = chileHour(o.createdAt);
    const hv = hourly.get(h) || { sales: 0, orders: 0 };
    hv.sales += sale; hv.orders++; hourly.set(h, hv);
    const cn = CANAL[o.saleType || ""] || "Mesa";
    const cv = channels.get(cn) || { sales: 0, orders: 0 };
    cv.sales += sale; cv.orders++; channels.set(cn, cv);
    if (o.saleType === "dine-in" || o.saleType === "dinein") dineIn++;
    const items = Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : [];
    for (const it of items) {
      const name = String(it.name || "").trim();
      const qty = Number(it.quantity ?? it.qty) || 1;
      if (name) { const p = products.get(name) || { qty: 0, revenue: 0 }; p.qty += qty; p.revenue += montoLinea(it, qty); products.set(name, p); }
    }
  }

  for (const o of unmirroredOnline) {
    if (!passMinute(o.createdAt)) continue;
    const sale = Math.max(0, (o.total || 0) - (o.deliveryFee ?? 0));
    productSales += sale;
    discountTotal += o.discount || 0;
    ordersCount++;
    const h = chileHour(o.createdAt);
    const hv = hourly.get(h) || { sales: 0, orders: 0 };
    hv.sales += sale; hv.orders++; hourly.set(h, hv);
    const cn = o.orderType === "pickup" ? "Retiro" : o.source === "toteat-import" ? "Apps de delivery" : "Web";
    const cv = channels.get(cn) || { sales: 0, orders: 0 };
    cv.sales += sale; cv.orders++; channels.set(cn, cv);
    const items = Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : [];
    for (const it of items) {
      const name = String(it.name || it.productName || "").trim();
      const qty = Number(it.quantity ?? it.qty) || 1;
      if (name) { const p = products.get(name) || { qty: 0, revenue: 0 }; p.qty += qty; p.revenue += montoLinea(it, qty); products.set(name, p); }
    }
  }

  return {
    productSales, ordersCount, tipsTotal, discountTotal,
    hourly: [...hourly.entries()].map(([hour, v]) => ({ hour, ...v })).sort((a, b) => a.hour - b.hour),
    channels: [...channels.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.sales - a.sales),
    products: [...products.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.qty - a.qty).slice(0, 30),
    dineInStats: { totalOrders: dineIn },
  };
}


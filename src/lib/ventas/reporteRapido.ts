import { prisma } from "@/lib/prisma";
import { chileDayRangeUtc } from "@/lib/driver/serialize";
import { canalDeVenta, canalOnlineSolo, type Canal as CanalK } from "@/app/api/panel/reportes-v2/ventas";
import { propinaRestable } from "@/lib/ventas/propina";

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
type Dia = { day: string; sales: number; orders: number };
export type Rep = { productSales: number; ordersCount: number; tipsTotal: number; discountTotal: number; discountsBy: { name: string; monto: number; n: number }[]; hourly: Hora[];
  /** Ventas por día (fecha de Chile, YYYY-MM-DD): el gráfico de Inicio en «Esta semana» y «Este mes». */
  daily: Dia[]; channels: Canal[]; products: Producto[];
  /** Lo más vendido de cada canal (mismas claves que channels). */
  productsBy?: Record<string, Producto[]>; dineInStats?: { totalOrders: number } };

function chileHour(d: Date): number {
  const h = parseInt(new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hour: "2-digit", hour12: false }).format(d), 10);
  return h === 24 ? 0 : h;
}
const ymdCL = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
function chileMinute(d: Date): number {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  return (parseInt(p.find((x) => x.type === "hour")?.value || "0", 10) % 24) * 60 + parseInt(p.find((x) => x.type === "minute")?.value || "0", 10);
}

const TIENDA = "Tienda online";
/** Nombre del producto en una línea (el POS lo guarda en productName; la tienda en name/dishName). */
const nombreLinea = (it: Record<string, unknown>) => String(it.name || it.productName || it.dishName || "").trim();
const ONLINE_PAY = ["webpay", "flow", "mercadopago"];

/** Reporte ligero de un rango de fechas para el Inicio. No hace atribución multimarca (eso es del reporte completo). */
export async function reporteRapido(restaurantId: string, fromYmd: string, toYmd: string, untilMinute: number | null): Promise<Rep> {
  const start = chileDayRangeUtc(fromYmd).start;
  const end = chileDayRangeUtc(toYmd).end;
  // «A esta altura»: el corte por la hora actual va solo en el ÚLTIMO día del rango (dic 2026: antes cortaba todos
  // los días, y la semana o el mes pasado se comparaban solo hasta esta hora de cada día).
  const passMinute = (d: Date) => untilMinute === null || ymdCL(d) < toYmd || chileMinute(d) <= untilMinute;

  const [posTodos, onlineOrders] = await Promise.all([
    prisma.posOrder.findMany({
      where: { restaurantId, posStatus: { not: "canceled" }, provider: { not: "legacy" }, createdAt: { gte: start, lte: end } },
      select: { totalAmount: true, tipAmount: true, discountAmount: true, deliveryFee: true, createdAt: true, saleType: true, items: true, externalId: true, rawPayload: true, provider: true, isDelivery: true, tableLabel: true, vendorName: true },
    }),
    prisma.onlineOrder.findMany({
      where: { restaurantId, status: { not: "CANCELLED" }, source: { in: ["ecommerce", "toteat-import"] }, createdAt: { gte: start, lte: end }, OR: [{ paymentStatus: "paid" }, { paymentMethod: { notIn: ONLINE_PAY } }] },
      select: { id: true, total: true, discount: true, couponCode: true, deliveryFee: true, createdAt: true, source: true, orderType: true, items: true, channel: true, fromApp: true },
    }),
  ]);

  // POS multimarca (dueño, dic 2026): un pedido RUTEADO desde otra marca (rawPayload.brandOrigin; ej. la tienda de Kojo
  // Recoleta que se prepara en el POS de Horus) es venta del local de origen, que ya lo cuenta por su OnlineOrder.
  // Igual que el reporte del POS y Reportes: aquí no se cuenta, para no sumarlo dos veces.
  const posOrders = posTodos.filter((o) => {
    const rp = o.rawPayload && typeof o.rawPayload === "object" && !Array.isArray(o.rawPayload) ? (o.rawPayload as Record<string, unknown>) : null;
    return !rp?.brandOrigin;
  });
  const mirroredIds = new Set(posOrders.filter((o) => o.externalId?.startsWith("oo-")).map((o) => o.externalId!.slice(3)));
  // Canal de cada venta con la MISMA regla que Reportes (dueño, dic 2026: en Horus todo salía «Tienda online», porque los
  // pedidos tomados en el POS —mesa, retiro, delivery, venta rápida— también quedan como pedido online espejado «oo-»).
  // Lo que distingue un pedido del POS de uno de la tienda es el canal del pedido original («manual» = hecho en el POS).
  const onlinePor = new Map<string, { channel: string | null; fromApp: boolean | null; couponCode: string | null }>(onlineOrders.map((o) => [o.id, o]));
  const faltan = [...mirroredIds].filter((id) => !onlinePor.has(id));
  if (faltan.length) for (const o of await prisma.onlineOrder.findMany({ where: { id: { in: faltan } }, select: { id: true, channel: true, fromApp: true, couponCode: true } })) onlinePor.set(o.id, o);
  const nombre = (k: CanalK, delivery: boolean, quick: boolean): string =>
    k === "mesa" ? "Mesa" : k === "tienda" ? TIENDA : k === "app" ? "App" : k === "apps" ? "Apps de delivery"
      : delivery ? "Delivery" : quick ? "Venta rápida" : "Retiro";
  const unmirroredOnline = onlineOrders.filter((o) => !mirroredIds.has(o.id));

  let productSales = 0, ordersCount = 0, tipsTotal = 0, discountTotal = 0, dineIn = 0;
  const hourly = new Map<number, { sales: number; orders: number }>();
  const daily = new Map<string, { sales: number; orders: number }>();
  const porDia = (d: Date, sale: number) => { const k = ymdCL(d); const v = daily.get(k) || { sales: 0, orders: 0 }; v.sales += sale; v.orders++; daily.set(k, v); };
  // Descuentos por dónde se dieron (Inicio, dueño dic 2026): cupones de la tienda online, mesa, retiro, delivery…
  const descuentos = new Map<string, { monto: number; n: number }>();
  const desc = (cn: string, monto: number, cupon?: string | null) => {
    if (!(monto > 0)) return;
    const k = cn === TIENDA && cupon ? "Cupones tienda online" : cn;
    const d = descuentos.get(k) || { monto: 0, n: 0 }; d.monto += monto; d.n++; descuentos.set(k, d);
  };
  const channels = new Map<string, { sales: number; orders: number }>();
  const products = new Map<string, { qty: number; revenue: number }>();
  const porCanal = new Map<string, Map<string, { qty: number; revenue: number }>>();
  const sumar = (canal: string, items: Record<string, unknown>[]) => {
    const pc = porCanal.get(canal) || new Map<string, { qty: number; revenue: number }>(); porCanal.set(canal, pc);
    for (const it of items) {
      const name = nombreLinea(it);
      if (!name) continue;
      const qty = Number(it.quantity ?? it.qty) || 1, rev = montoLinea(it, qty);
      for (const m of [products, pc]) { const p = m.get(name) || { qty: 0, revenue: 0 }; p.qty += qty; p.revenue += rev; m.set(name, p); }
    }
  };

  for (const o of posOrders) {
    if (!passMinute(o.createdAt)) continue;
    const sale = Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - propinaRestable(o));
    productSales += sale;
    tipsTotal += o.tipAmount || 0;
    discountTotal += o.discountAmount || 0;
    ordersCount++;
    const h = chileHour(o.createdAt);
    const hv = hourly.get(h) || { sales: 0, orders: 0 };
    hv.sales += sale; hv.orders++; hourly.set(h, hv);
    porDia(o.createdAt, sale);
    const orig = o.externalId?.startsWith("oo-") ? onlinePor.get(o.externalId.slice(3)) : undefined;
    const cn = nombre(canalDeVenta(o, orig || null), o.isDelivery || o.saleType === "delivery", o.saleType === "quick" || o.saleType === "QUICK");
    const cv = channels.get(cn) || { sales: 0, orders: 0 };
    cv.sales += sale; cv.orders++; channels.set(cn, cv);
    if (cn === "Mesa") dineIn++;
    desc(cn, o.discountAmount || 0, orig?.couponCode);
    sumar(cn, Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : []);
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
    porDia(o.createdAt, sale);
    const cn = o.source === "toteat-import" ? "Apps de delivery" : nombre(canalOnlineSolo(o), /DELIVERY/i.test(o.orderType || ""), false);
    const cv = channels.get(cn) || { sales: 0, orders: 0 };
    cv.sales += sale; cv.orders++; channels.set(cn, cv);
    desc(cn, o.discount || 0, o.couponCode);
    sumar(cn, Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : []);
  }

  return {
    productSales, ordersCount, tipsTotal, discountTotal,
    discountsBy: [...descuentos.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.monto - a.monto),
    hourly: [...hourly.entries()].map(([hour, v]) => ({ hour, ...v })).sort((a, b) => a.hour - b.hour),
    daily: [...daily.entries()].map(([day, v]) => ({ day, ...v })).sort((a, b) => a.day.localeCompare(b.day)),
    channels: [...channels.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.sales - a.sales),
    products: [...products.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.qty - a.qty).slice(0, 30),
    productsBy: Object.fromEntries([...porCanal.entries()].map(([k, m]) => [k, [...m.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.qty - a.qty).slice(0, 30)])),
    dineInStats: { totalOrders: dineIn },
  };
}


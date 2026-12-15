import { prisma } from "@/lib/prisma";
import { nombreVenta } from "@/lib/ventas/aliasProductos";
import { chileDayRangeUtc } from "@/lib/driver/serialize";
import { canalDeVenta, canalOnlineSolo, type Canal as CanalK } from "@/app/api/panel/reportes-v2/ventas";
import { propinaRestable } from "@/lib/ventas/propina";
import { parseCentroPedidosConfig } from "@/lib/ecommerce/config";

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
  productsBy?: Record<string, Producto[]>; dineInStats?: { totalOrders: number };
  /** Solo con conHoras: venta de cada día (YYYY-MM-DD) por hora de Chile (24 casillas). La usa la proyección de Inicio. */
  dayHours?: Record<string, number[]> };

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
const nombreLinea = (it: Record<string, unknown>) => nombreVenta(String(it.name || it.productName || it.dishName || ""));
const ONLINE_PAY = ["webpay", "flow", "mercadopago"];

// Carta compartida (dueño, dic 2026: «Horus muestra datos diferentes» en Inicio y Reportes). Mismo cálculo que el reporte
// del POS y Reportes: el ingreso de un ítem y la carta a la que pertenece (item.menuRestaurantId).
const itemOwner = (it: Record<string, unknown>): string | null =>
  typeof it?.menuRestaurantId === "string" && it.menuRestaurantId ? (it.menuRestaurantId as string) : null;
const itemRev = (it: Record<string, unknown>): number =>
  it?.courtesy ? 0 : (Number(it?.unit_price ?? it?.unitTotal ?? 0) || 0) * (Number(it?.quantity) || 1);
const enMesa = (o: { isDelivery: boolean | null; tableLabel: string | null; saleType: string | null }) =>
  !o.isDelivery && (!!(o.tableLabel && o.tableLabel.trim()) || o.saleType === "dine-in");

/** Reporte ligero de un rango de fechas para el Inicio. Aplica la misma atribución de carta compartida que Reportes. */
export async function reporteRapido(restaurantId: string, fromYmd: string, toYmd: string, untilMinute: number | null, conHoras = false): Promise<Rep> {
  const start = chileDayRangeUtc(fromYmd).start;
  const end = chileDayRangeUtc(toYmd).end;
  // «A esta altura»: el corte por la hora actual va solo en el ÚLTIMO día del rango (dic 2026: antes cortaba todos
  // los días, y la semana o el mes pasado se comparaban solo hasta esta hora de cada día).
  const passMinute = (d: Date) => untilMinute === null || ymdCL(d) < toYmd || chileMinute(d) <= untilMinute;

  const [posTodos, onlineOrders, restRow] = await Promise.all([
    prisma.posOrder.findMany({
      where: { restaurantId, posStatus: { not: "canceled" }, provider: { not: "legacy" }, createdAt: { gte: start, lte: end } },
      select: { totalAmount: true, paidAmount: true, tipAmount: true, discountAmount: true, deliveryFee: true, createdAt: true, saleType: true, items: true, externalId: true, rawPayload: true, provider: true, isDelivery: true, tableLabel: true, vendorName: true },
    }),
    prisma.onlineOrder.findMany({
      where: { restaurantId, status: { not: "CANCELLED" }, source: { in: ["ecommerce", "toteat-import"] }, createdAt: { gte: start, lte: end }, OR: [{ paymentStatus: "paid" }, { paymentMethod: { notIn: ONLINE_PAY } }] },
      select: { id: true, total: true, discount: true, couponCode: true, deliveryFee: true, createdAt: true, source: true, orderType: true, items: true, channel: true, fromApp: true },
    }),
    prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true, centroPedidosConfig: true } }),
  ]);

  // POS multimarca (dueño, dic 2026): un pedido RUTEADO desde otra marca (rawPayload.brandOrigin; ej. la tienda de Kojo
  // Recoleta que se prepara en el POS de Horus) es venta del local de origen, que ya lo cuenta por su OnlineOrder.
  // Igual que el reporte del POS y Reportes: aquí no se cuenta, para no sumarlo dos veces.
  let posOrders = posTodos.filter((o) => {
    const rp = o.rawPayload && typeof o.rawPayload === "object" && !Array.isArray(o.rawPayload) ? (o.rawPayload as Record<string, unknown>) : null;
    return !rp?.brandOrigin;
  });
  const mirroredIds = new Set(posOrders.filter((o) => o.externalId?.startsWith("oo-")).map((o) => o.externalId!.slice(3)));
  // Carta compartida, igual que Reportes y el reporte del POS (la mesa queda entera en el local donde está):
  //  (a) si este local vende la carta de otra marca con atribución al dueño, se le quitan esos ítems;
  //  (b) si este local es el dueño de una carta que otros venden así, se le suman sus ítems vendidos allá.
  if (parseCentroPedidosConfig(restRow?.centroPedidosConfig).crossMenuAttributeToOwner === true) {
    posOrders = posOrders.flatMap((o) => {
      if (enMesa(o)) return [o];
      const items = Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : [];
      const foreign = items.filter((it) => { const ow = itemOwner(it); return ow && ow !== restaurantId; });
      if (!foreign.length) return [o];
      const own = items.filter((it) => { const ow = itemOwner(it); return !ow || ow === restaurantId; });
      if (!own.length) return [];
      const foreignRev = foreign.reduce((s, it) => s + itemRev(it), 0);
      const ownRev = own.reduce((s, it) => s + itemRev(it), 0);
      const allRev = ownRev + foreignRev, tip = o.tipAmount || 0;
      return [{ ...o, totalAmount: Math.max(0, (o.totalAmount || 0) - foreignRev), tipAmount: allRev > 0 ? Math.round((tip * ownRev) / allRev) : tip, items: own as unknown as typeof o.items }];
    });
  }
  if (restRow?.ownerId) {
    const siblings = await prisma.restaurant.findMany({ where: { ownerId: restRow.ownerId, id: { not: restaurantId } }, select: { id: true, centroPedidosConfig: true } });
    const feederIds = siblings.filter((x) => { const c = parseCentroPedidosConfig(x.centroPedidosConfig); return c.sellsMenuFromRestaurantId === restaurantId && c.crossMenuAttributeToOwner === true; }).map((x) => x.id);
    if (feederIds.length) {
      const feeders = await prisma.posOrder.findMany({
        where: { restaurantId: { in: feederIds }, posStatus: { not: "canceled" }, provider: { not: "legacy" }, createdAt: { gte: start, lte: end } },
        select: { totalAmount: true, paidAmount: true, tipAmount: true, discountAmount: true, deliveryFee: true, createdAt: true, saleType: true, items: true, externalId: true, rawPayload: true, provider: true, isDelivery: true, tableLabel: true, vendorName: true },
      });
      for (const fo of feeders) {
        const rp = fo.rawPayload && typeof fo.rawPayload === "object" && !Array.isArray(fo.rawPayload) ? (fo.rawPayload as Record<string, unknown>) : null;
        if (rp?.brandOrigin || enMesa(fo)) continue;
        const items = Array.isArray(fo.items) ? (fo.items as Record<string, unknown>[]) : [];
        const mine = items.filter((it) => itemOwner(it) === restaurantId);
        if (!mine.length) continue;
        const mineRev = mine.reduce((s, it) => s + itemRev(it), 0);
        const allRev = items.reduce((s, it) => s + itemRev(it), 0);
        const tip = fo.tipAmount || 0;
        posOrders.push({ ...fo, externalId: "", totalAmount: mineRev, paidAmount: mineRev, deliveryFee: 0, discountAmount: 0, tipAmount: allRev > 0 ? Math.round((tip * mineRev) / allRev) : 0, items: mine as unknown as typeof fo.items });
      }
    }
  }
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
  const dayHours: Record<string, number[]> | null = conHoras ? {} : null;
  const porDia = (d: Date, sale: number) => {
    const k = ymdCL(d); const v = daily.get(k) || { sales: 0, orders: 0 }; v.sales += sale; v.orders++; daily.set(k, v);
    if (dayHours) (dayHours[k] ||= new Array(24).fill(0))[chileHour(d)] += sale;
  };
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
    ...(dayHours ? { dayHours } : {}),
  };
}


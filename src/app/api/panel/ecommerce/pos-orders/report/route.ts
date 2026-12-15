import { NextRequest, NextResponse } from "next/server";
import { nombreVenta } from "@/lib/ventas/aliasProductos";
import { canalDeVenta, canalOnlineSolo, type Canal } from "@/app/api/panel/reportes-v2/ventas";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { isSuperAdmin } from "@/lib/adminAuth";
import { chileTodayYmd, chileDayRangeUtc } from "@/lib/driver/serialize";
import { parseCentroPedidosConfig } from "@/lib/ecommerce/config";
import { propinaRestable } from "@/lib/ventas/propina";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Filtro de "venta" para OnlineOrder (native ecommerce, sin espejo al POS):
// no cancelado, y pagado online O método offline (efectivo/transferencia).
const ONLINE_PAY_METHODS = ["webpay", "flow", "mercadopago"];

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  if (isSuperAdmin(req)) return true;
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) {
    return teamMemberCanAccess(panelId.slice(3), restaurantId);
  }
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/** Hora local (0–23) de Chile para una fecha. */
// Nombres de canal que espera el Inicio (y los reportes antiguos).
const NOMBRE_CANAL: Record<Canal, string> = { mesa: "Mesa", tienda: "Web", app: "App", rapida: "Venta rapida", retiro: "Retiro", ws: "WhatsApp", apps: "Apps de delivery" };

function chileMinute(d: Date): number {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const h = parseInt(p.find((x) => x.type === "hour")?.value || "0", 10) % 24, m = parseInt(p.find((x) => x.type === "minute")?.value || "0", 10);
  return h * 60 + m;
}
function chileHour(d: Date): number {
  const h = new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hour: "2-digit", hour12: false }).format(d);
  const n = parseInt(h, 10);
  return n === 24 ? 0 : n;
}

/** Fecha local de Chile en formato YYYY-MM-DD. */
function chileYmd(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** GET /api/panel/ecommerce/pos-orders/report?restaurantId=X&from=YYYY-MM-DD&to=YYYY-MM-DD
 *  Reporte de ventas: venta de productos (con IVA, sin delivery ni propinas),
 *  monto de delivery y venta por hora. Excluye cancelados. */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const today = chileTodayYmd();
  const fromYmd = req.nextUrl.searchParams.get("from") || today;
  const toYmd = req.nextUrl.searchParams.get("to") || fromYmd;
  const start = chileDayRangeUtc(fromYmd).start;
  const end = chileDayRangeUtc(toYmd).end;
  // untilHour: si se pasa, solo se acumulan órdenes hasta esa hora Chile (inclusive).
  // Usado para comparación justa: "hoy hasta las 14h vs semana pasada hasta las 14h".
  const _untilHourRaw = req.nextUrl.searchParams.get("untilHour");
  const untilHour: number | null = _untilHourRaw !== null ? parseInt(_untilHourRaw, 10) : null;
  // untilMinute (minutos desde medianoche, hora Chile): corte exacto «hasta las 16:04»; tiene prioridad sobre untilHour.
  const _untilMinRaw = req.nextUrl.searchParams.get("untilMinute");
  const untilMinute: number | null = _untilMinRaw !== null && /^\d{1,4}$/.test(_untilMinRaw) ? parseInt(_untilMinRaw, 10) : null;
  const passHour = (d: Date) => untilMinute !== null ? chileMinute(d) <= untilMinute : untilHour === null || chileHour(d) <= untilHour;

  const ordersRaw = await prisma.posOrder.findMany({
    where: { restaurantId, posStatus: { not: "canceled" }, provider: { not: "legacy" }, createdAt: { gte: start, lte: end } },
    select: { id: true, externalId: true, provider: true, totalAmount: true, paidAmount: true, deliveryFee: true, tipAmount: true, discountAmount: true, createdAt: true, vendorName: true, items: true, isDelivery: true, saleType: true, tableLabel: true, opsReadyForDeliveryAt: true, opsDispatchedAt: true, opsDeliveredAt: true, orderReference: true, customerName: true, customerPhone: true, addressLine: true, delifastVentaId: true, rawPayload: true },
  });
  // POS multimarca: los pedidos RUTEADOS desde otra marca (rawPayload.brandOrigin) se
  // preparan acá pero la VENTA es del local de origen (su reporte ya la cuenta vía
  // OnlineOrder). Se excluyen del reporte de este local para no contarlas doble.
  let orders = ordersRaw.filter((o) => {
    const rp = o.rawPayload && typeof o.rawPayload === "object" && !Array.isArray(o.rawPayload) ? (o.rawPayload as Record<string, unknown>) : null;
    return !rp?.brandOrigin;
  });

  // OnlineOrder ya espejados a un PosOrder (externalId "oo-<id>"). Se captura ACÁ,
  // ANTES de la atribución cruzada: si un pedido 100% de otra marca se descarta abajo
  // del reporte de este local, su OnlineOrder sigue estando "espejado" y NO debe volver
  // a entrar como pedido online no espejado (si no, reaparecería como "Pendiente").
  const mirroredOnlineIds = new Set<string>();
  for (const o of orders) {
    if (o.externalId && o.externalId.startsWith("oo-")) mirroredOnlineIds.add(o.externalId.slice(3));
  }

  // ── POS carta compartida: atribución de ventas POR ÍTEM ──────────────────────
  // Un pedido tomado acá puede llevar productos de la carta de OTRO local del dueño
  // (item.menuRestaurantId). Según el toggle del local que toma (crossMenuAttributeToOwner):
  //  (a) este local, con toggle ON → NO cuenta los ítems de otra carta (son del dueño).
  //  (b) este local es el DUEÑO de una carta que otros venden con toggle ON → SUMA los
  //      ítems de su carta vendidos en esos locales.
  {
    const itemRev = (it: Record<string, unknown>) => (it?.courtesy ? 0 : (Number(it?.unit_price ?? it?.unitTotal ?? 0) || 0) * (Number(it?.quantity) || 1));
    const itemOwner = (it: Record<string, unknown>) => (typeof it?.menuRestaurantId === "string" && (it.menuRestaurantId as string)) ? (it.menuRestaurantId as string) : null;
    const restRow = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true, centroPedidosConfig: true } });
    const selfToOwner = parseCentroPedidosConfig(restRow?.centroPedidosConfig).crossMenuAttributeToOwner === true;
    // Mesa (dueño, dic 2026): la mesa queda COMPLETA en el local donde está, aunque pida de las dos cartas. El reparto por
    // carta se aplica solo a los pedidos que no son de mesa.
    const enMesa = (o: { isDelivery: boolean; tableLabel: string | null; saleType: string | null }) => !o.isDelivery && (!!(o.tableLabel && o.tableLabel.trim()) || o.saleType === "dine-in");
    // (a) quitar de este reporte los ítems de otra carta.
    if (selfToOwner) {
      orders = orders.flatMap((o) => {
        if (enMesa(o)) return [o];
        const items = Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : [];
        const foreign = items.filter((it) => { const ow = itemOwner(it); return ow && ow !== restaurantId; });
        if (!foreign.length) return [o];
        const own = items.filter((it) => { const ow = itemOwner(it); return !ow || ow === restaurantId; });
        // Pedido 100% de otra marca (p.ej. una mesa solo con platos de Horus vendida
        // en Kojo): su venta se atribuye al dueño de esa carta y aparece en el reporte
        // de ESA marca (lógica (b)). NO debe figurar en este reporte ni inflar el conteo
        // de mesas / ticket promedio con un pedido en $0.
        if (own.length === 0) return [];
        // Pedido MIXTO: nos quedamos con la porción propia, y la propina se reparte
        // proporcional a la venta de ESTE local (el resto va a la otra marca en (b)).
        const foreignRev = foreign.reduce((s, it) => s + itemRev(it), 0);
        const ownRev = own.reduce((s, it) => s + itemRev(it), 0);
        const allRev = ownRev + foreignRev;
        const tip = o.tipAmount || 0;
        const ownTip = allRev > 0 ? Math.round((tip * ownRev) / allRev) : tip;
        return [{ ...o, totalAmount: Math.max(0, (o.totalAmount || 0) - foreignRev), tipAmount: ownTip, items: own as unknown as typeof o.items }];
      });
    }
    // (b) sumar los ítems de la carta de ESTE local vendidos en otros locales (con toggle ON).
    if (restRow?.ownerId) {
      const siblings = await prisma.restaurant.findMany({ where: { ownerId: restRow.ownerId, id: { not: restaurantId } }, select: { id: true, centroPedidosConfig: true } });
      const feederIds = siblings.filter((s) => { const c = parseCentroPedidosConfig(s.centroPedidosConfig); return c.sellsMenuFromRestaurantId === restaurantId && c.crossMenuAttributeToOwner === true; }).map((s) => s.id);
      if (feederIds.length) {
        const feeders = await prisma.posOrder.findMany({
          where: { restaurantId: { in: feederIds }, posStatus: { not: "canceled" }, provider: { not: "legacy" }, createdAt: { gte: start, lte: end } },
          select: { id: true, externalId: true, provider: true, totalAmount: true, paidAmount: true, deliveryFee: true, tipAmount: true, discountAmount: true, createdAt: true, vendorName: true, items: true, isDelivery: true, saleType: true, tableLabel: true, opsReadyForDeliveryAt: true, opsDispatchedAt: true, opsDeliveredAt: true, orderReference: true, customerName: true, customerPhone: true, addressLine: true, delifastVentaId: true, rawPayload: true },
        });
        for (const fo of feeders) {
          if (enMesa(fo)) continue;
          const items = Array.isArray(fo.items) ? (fo.items as Record<string, unknown>[]) : [];
          const mine = items.filter((it) => itemOwner(it) === restaurantId);
          if (!mine.length) continue;
          // Propina proporcional a la venta de ESTA marca dentro del pedido: si es 100%
          // suyo le toca completa; si es mixto, solo su parte (el resto queda en el local
          // feeder vía (a)). Así nunca se cuenta dos veces ni se pierde.
          const mineRev = mine.reduce((s, it) => s + itemRev(it), 0);
          const allRev = items.reduce((s, it) => s + itemRev(it), 0);
          const tip = fo.tipAmount || 0;
          const mineTip = allRev > 0 ? Math.round((tip * mineRev) / allRev) : 0;
          orders.push({ ...fo, externalId: "", totalAmount: mineRev, paidAmount: mineRev, deliveryFee: 0, tipAmount: mineTip, discountAmount: 0, items: mine as unknown as typeof fo.items });
        }
      }
    }
  }

  // OnlineOrder (ecommerce nativo) que NO están espejados al POS. Para locales SIN
  // Centro de pedidos/POS (ej. Hand Roll) todas sus ventas viven aquí; el espejo usa
  // externalId "oo-<id>", así que excluimos los ya espejados para no duplicar.
  // (mirroredOnlineIds se arma arriba, ANTES de la atribución cruzada.)
  const onlineOrders = await prisma.onlineOrder.findMany({
    where: {
      restaurantId, source: { in: ["ecommerce", "toteat-import"] }, createdAt: { gte: start, lte: end },
      status: { not: "CANCELLED" },
      OR: [{ paymentStatus: "paid" }, { paymentMethod: { notIn: ONLINE_PAY_METHODS } }],
    },
    select: { id: true, total: true, deliveryFee: true, discount: true, createdAt: true, items: true, orderType: true, fromApp: true, channel: true, statusHistory: true, customerName: true, customerPhone: true, deliveryAddress: true, orderNumber: true, courier: true, paymentMethod: true },
  });
  const unmirroredOnline = onlineOrders.filter((o) => !mirroredOnlineIds.has(o.id));
  // Pedidos online que vinieron desde la app propia del local (ej. Hand Roll): canal «App», también si están espejados en el POS.
  const onlineInfo = new Map(onlineOrders.map((o) => [o.id, { channel: o.channel, fromApp: o.fromApp }]));
  // Mapa de items de OnlineOrder para recuperar precios en PosOrders espejados
  // que fueron creados antes de que centroMirror propagara el unit_price.
  const onlineItemsFallback = new Map<string, unknown[]>();
  for (const o of onlineOrders) {
    if (Array.isArray(o.items)) onlineItemsFallback.set(o.id, o.items as unknown[]);
  }

  let productSales = 0; // total con IVA, sin delivery ni propinas
  let deliveryTotal = 0;
  let tipsTotal = 0;
  let discountTotal = 0;
  let grossTotal = 0; // lo que pagó el cliente (referencia)
  let ordersWithTip = 0;
  let filteredCount = 0; // contador cuando untilHour está activo
  const hourly = Array.from({ length: 24 }, (_, h) => ({ hour: h, sales: 0, orders: 0 }));
  const dowMap = new Map<number, { sum: number; count: number }>();
  const channelMap = new Map<string, { name: string; sales: number; orders: number }>();
  const pmMap = new Map<string, { method: string; label: string; count: number; amount: number }>();
  const PM_LABELS: Record<string, string> = {
    efectivo: "Efectivo", debito: "Débito", credito: "Crédito", tarjeta: "Tarjeta",
    transferencia: "Transferencia", webpay: "Webpay", mercadopago: "MercadoPago",
    flow: "Flow", kushki: "Kushki", mixto: "Mixto",
  };
  const productMap = new Map<string, { name: string; qty: number; revenue: number }>();
  const typeMap: Record<"delivery" | "pickup" | "dine-in", { sales: number; orders: number }> = {
    delivery: { sales: 0, orders: 0 }, pickup: { sales: 0, orders: 0 }, "dine-in": { sales: 0, orders: 0 },
  };
  const originDayMap = new Map<string, { ymd: string; origin: string; sales: number; orders: number }>();

  const isDeliveryLine = (name: string, code: string) => {
    const n = name.toLowerCase();
    return n.includes("delivery") || n.includes("reparto") || n.includes("envio") || n.includes("envío") || code.toUpperCase() === "TOTEATDVYCOST";
  };

  for (const o of orders) {
    if (!passHour(o.createdAt)) continue;
    filteredCount++;
    const net = Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - propinaRestable(o));
    productSales += net;
    deliveryTotal += o.deliveryFee || 0;
    tipsTotal += o.tipAmount || 0;
    discountTotal += o.discountAmount || 0;
    grossTotal += o.totalAmount || 0;
    if ((o.tipAmount || 0) > 0) ordersWithTip++;
    const h = chileHour(o.createdAt);
    hourly[h].sales += net;
    hourly[h].orders += 1;
    const dowKey = new Date(chileYmd(o.createdAt) + "T12:00:00Z").getUTCDay();
    const dowEntry = dowMap.get(dowKey) || { sum: 0, count: 0 };
    dowEntry.sum += net; dowEntry.count++; dowMap.set(dowKey, dowEntry);

    // Método de pago: cobrado en el POS (posPayment.method) o pagado online desde la
    // web (webPayment.method, p.ej. webpay/flow/mercadopago). Antes solo se miraba
    // posPayment → los pedidos web pagados online no aparecían en "Métodos de pago".
    const rp = typeof o.rawPayload === "object" && o.rawPayload ? (o.rawPayload as Record<string, any>) : {};
    const pp = rp?.posPayment;
    const ppParts: Array<{ method?: string; amount?: number }> = Array.isArray(pp?.parts)
      ? pp.parts.filter((p: any) => (Number(p?.amount) || 0) > 0) : [];
    const addPm = (methodRaw: string, amount: number) => {
      const method = (methodRaw || "").toLowerCase().trim();
      if (!method) return;
      const label = PM_LABELS[method] || method.charAt(0).toUpperCase() + method.slice(1);
      const pm = pmMap.get(method) || { method, label, count: 0, amount: 0 };
      pm.count += 1; pm.amount += amount; pmMap.set(method, pm);
    };
    // Agrupar las partes del cobro POR MÉTODO (un mismo medio puede venir en varias
    // partes, p.ej. 3 pagos con débito). Así, en vez de una categoría "Mixto" aparte,
    // el monto (net) se reparte en cada medio REAL, proporcional a lo pagado con cada
    // uno, y cada medio se cuenta UNA vez por pedido (si el pedido usó 2 medios distintos
    // suma a los dos → el total de "pedidos" puede superar los pedidos reales).
    const byMethod = new Map<string, number>();
    for (const p of ppParts) {
      const m = String(p.method || "").toLowerCase().trim();
      if (m) byMethod.set(m, (byMethod.get(m) || 0) + (Number(p.amount) || 0));
    }
    const methodEntries = [...byMethod.entries()];
    if (methodEntries.length) {
      const partsTotal = methodEntries.reduce((s, [, a]) => s + a, 0) || 1;
      let acc = 0;
      methodEntries.forEach(([m, a], idx) => {
        const portion = idx === methodEntries.length - 1 ? net - acc : Math.round((net * a) / partsTotal);
        acc += portion;
        addPm(m, portion);
      });
    } else {
      // Sin partes (pago online web, o pedido viejo): método único.
      addPm((pp?.method || rp?.webPayment?.method || "") as string, net);
    }

    // Venta por CANAL = por dónde entró la venta (no cómo se entrega): mesa, tienda online, apps de delivery,
    // venta rápida y retiro. Delivery es una forma de entrega: un delivery de la tienda online cuenta como
    // tienda online; uno de Uber Eats/PedidosYa como apps; uno tomado en el POS como venta rápida.
    const ooCh = (o.externalId || "").startsWith("oo-") ? (o.externalId || "").slice(3) : null;
    const name = NOMBRE_CANAL[canalDeVenta(o, ooCh ? onlineInfo.get(ooCh) : null)];
    const ch = channelMap.get(name) || { name, sales: 0, orders: 0 };
    ch.sales += net;
    ch.orders += 1;
    channelMap.set(name, ch);

    // Por origen por día
    const originDay = chileYmd(o.createdAt);
    const odKey = `${originDay}:${name}`;
    const od = originDayMap.get(odKey) || { ymd: originDay, origin: name, sales: 0, orders: 0 };
    od.sales += net; od.orders += 1;
    originDayMap.set(odKey, od);

    // Tipo de pedido: delivery / mesa (dine-in) / retiro (pickup).
    const type: "delivery" | "pickup" | "dine-in" = o.isDelivery
      ? "delivery"
      : ((o.tableLabel && o.tableLabel.trim()) || o.saleType === "dine-in") ? "dine-in" : "pickup";
    typeMap[type].sales += net;
    typeMap[type].orders += 1;

    // Ranking de productos vendidos.
    // Para PosOrders espejados desde ecommerce (externalId "oo-*") que no tienen
    // precio en sus ítems (creados antes del fix de centroMirror), usar los ítems
    // de la OnlineOrder original como fuente de precio.
    const ooId = o.externalId?.startsWith("oo-") ? o.externalId.slice(3) : null;
    const fallbackItems = ooId ? (onlineItemsFallback.get(ooId) ?? []) : [];
    const fallbackPriceMap = new Map<string, number>();
    for (const fi of fallbackItems) {
      if (!fi || typeof fi !== "object") continue;
      const fln = fi as Record<string, any>;
      const fname = String(fln.name ?? fln.dishName ?? "").trim();
      const fprice = Number(fln.unit_price ?? fln.unitTotal ?? fln.price ?? 0);
      if (fname && fprice > 0) fallbackPriceMap.set(fname, fprice);
    }

    const items = Array.isArray(o.items) ? (o.items as unknown[]) : [];
    for (const raw of items) {
      if (!raw || typeof raw !== "object") continue;
      const ln = raw as Record<string, any>;
      // Excluir modificadores/extras: en Toteat vienen como líneas con
      // isExtra=true y referenceLine apuntando al producto padre.
      if (ln.isExtra === true || ln.referenceLine != null) continue;
      const pname = nombreVenta(String(ln.productName ?? ln.name ?? ln.dishName ?? ln.title ?? ""));
      if (!pname) continue;
      const code = String(ln.productCode ?? "");
      if (isDeliveryLine(pname, code)) continue;
      let qty = Number(ln.quantity ?? ln.qty ?? 1);
      if (!(qty > 0)) qty = 1;
      let rev = 0;
      if (ln.amountAfterTax != null && Number(ln.amountAfterTax) > 0) rev = Number(ln.amountAfterTax);
      else if (ln.netPrice != null && Number(ln.netPrice) > 0) rev = Number(ln.netPrice);
      else if (ln.unitPriceAfterTax != null && Number(ln.unitPriceAfterTax) > 0) rev = Number(ln.unitPriceAfterTax) * qty;
      else if (ln.unitTotal != null && Number(ln.unitTotal) > 0) rev = Number(ln.unitTotal) * qty;
      else if (ln.unit_price != null && Number(ln.unit_price) > 0) rev = Number(ln.unit_price) * qty;
      else if (ln.unitPrice != null && Number(ln.unitPrice) > 0) rev = Number(ln.unitPrice) * qty;
      else if (ln.price != null && Number(ln.price) > 0) rev = Number(ln.price) * qty;
      else if (ln.amount != null && Number(ln.amount) > 0) rev = Number(ln.amount);
      else if (ln.total != null && Number(ln.total) > 0) rev = Number(ln.total);
      // Fallback: buscar precio en la OnlineOrder original (pedidos espejados sin precio)
      else if (fallbackPriceMap.has(pname)) rev = fallbackPriceMap.get(pname)! * qty;
      const p = productMap.get(pname) || { name: pname, qty: 0, revenue: 0 };
      p.qty += qty;
      p.revenue += Number.isFinite(rev) ? rev : 0;
      productMap.set(pname, p);
    }
  }

  // ── Agregación de OnlineOrder no-espejados (locales sin Centro/POS) ──
  // total = subtotal + deliveryFee - discount (checkout) → neto = total - deliveryFee.
  for (const o of unmirroredOnline) {
    if (!passHour(o.createdAt)) continue;
    filteredCount++;
    const fee = o.deliveryFee || 0;
    const net = Math.max(0, (o.total || 0) - fee);
    productSales += net;
    deliveryTotal += fee;
    discountTotal += o.discount || 0;
    grossTotal += o.total || 0;
    const h = chileHour(o.createdAt);
    hourly[h].sales += net;
    hourly[h].orders += 1;

    // Método de pago del pedido online (webpay/flow/mercadopago/efectivo/transferencia).
    const onlMethod = (o.paymentMethod || "").toLowerCase().trim();
    if (onlMethod) {
      const label = PM_LABELS[onlMethod] || onlMethod.charAt(0).toUpperCase() + onlMethod.slice(1);
      const pm = pmMap.get(onlMethod) || { method: onlMethod, label, count: 0, amount: 0 };
      pm.count += 1; pm.amount += net; pmMap.set(onlMethod, pm);
    }

    // Canal: los «manual» se tomaron en el local (retiro/venta rápida/mesa); el resto, App o Web.
    const chName = NOMBRE_CANAL[canalOnlineSolo(o)];
    const ch = channelMap.get(chName) || { name: chName, sales: 0, orders: 0 };
    ch.sales += net;
    ch.orders += 1;
    channelMap.set(chName, ch);

    // Tipo: delivery / retiro (OnlineOrder no tiene mesas).
    const type: "delivery" | "pickup" = o.orderType === "DELIVERY" ? "delivery" : "pickup";
    typeMap[type].sales += net;
    typeMap[type].orders += 1;

    const items = Array.isArray(o.items) ? (o.items as unknown[]) : [];
    for (const raw of items) {
      if (!raw || typeof raw !== "object") continue;
      const ln = raw as Record<string, any>;
      const pname = nombreVenta(String(ln.name ?? ln.dishName ?? ln.productName ?? ln.title ?? ""));
      if (!pname) continue;
      let qty = Number(ln.quantity ?? ln.qty ?? 1);
      if (!(qty > 0)) qty = 1;
      const unit = Number(ln.unitTotal ?? ln.unit_price ?? ln.unitPrice ?? ln.price ?? 0) || 0;
      const p = productMap.get(pname) || { name: pname, qty: 0, revenue: 0 };
      p.qty += qty;
      p.revenue += unit * qty;
      productMap.set(pname, p);
    }
  }

  // ── Producto histórico desde VentaProductoMes (Toteat) ──────────────────
  // Toteat cubre TODOS los canales (POS físico + ecommerce + Uber).
  // Estrategia: para meses donde existen datos de Toteat, Toteat es la fuente
  // de verdad para productos (reemplaza lo acumulado desde PosOrders en ese mes).
  // Para meses sin datos Toteat, se quedan los productos de PosOrders.
  {
    const allMonths: string[] = []
    const [fy, fm] = fromYmd.split("-").map(Number)
    const [ty, tm] = toYmd.split("-").map(Number)
    let cy = fy, cm = fm
    while (cy < ty || (cy === ty && cm <= tm)) {
      allMonths.push(`${cy}-${String(cm).padStart(2, "0")}`)
      cm++; if (cm > 12) { cm = 1; cy++ }
    }

    const historicalProducts = await prisma.ventaProductoMes.findMany({
      where: { restaurantId, yearMonth: { in: allMonths } },
      select: { yearMonth: true, productCode: true, productName: true, qty: true, revenue: true },
    })

    if (historicalProducts.length > 0) {
      // Meses cubiertos por Toteat → quitar de productMap lo que vino de PosOrders en esos meses
      const toteatMonths = new Set(historicalProducts.map(h => h.yearMonth))

      // Reconstruir productMap: quitar productos de meses con datos Toteat
      const posOrdersByMonth = new Map<string, { name: string; qty: number; revenue: number }[]>()
      for (const o of orders) {
        const ym = chileYmd(o.createdAt).slice(0, 7)
        if (!toteatMonths.has(ym)) continue
        // Este mes está cubierto por Toteat — no tocar productMap para él
      }
      // Rebuild productMap only from PosOrders in NON-toteat months
      productMap.clear()
      for (const o of orders) {
        const ym = chileYmd(o.createdAt).slice(0, 7)
        if (toteatMonths.has(ym)) continue // mes cubierto por Toteat, se omite
        const ooId = o.externalId?.startsWith("oo-") ? o.externalId.slice(3) : null
        const fallbackItems = ooId ? (onlineItemsFallback.get(ooId) ?? []) : []
        const fallbackPriceMap = new Map<string, number>()
        for (const fi of fallbackItems) {
          if (!fi || typeof fi !== "object") continue
          const fln = fi as Record<string, any>
          const fname = String(fln.name ?? fln.dishName ?? "").trim()
          const fprice = Number(fln.unit_price ?? fln.unitTotal ?? fln.price ?? 0)
          if (fname && fprice > 0) fallbackPriceMap.set(fname, fprice)
        }
        const items = Array.isArray(o.items) ? (o.items as unknown[]) : []
        for (const raw of items) {
          if (!raw || typeof raw !== "object") continue
          const ln = raw as Record<string, any>
          if (ln.isExtra === true || ln.referenceLine != null) continue
          const pname = nombreVenta(String(ln.productName ?? ln.name ?? ln.dishName ?? ln.title ?? ""))
          if (!pname) continue
          const code = String(ln.productCode ?? "")
          if (isDeliveryLine(pname, code)) continue
          let qty = Number(ln.quantity ?? ln.qty ?? 1); if (!(qty > 0)) qty = 1
          let rev = 0
          if (ln.amountAfterTax != null && Number(ln.amountAfterTax) > 0) rev = Number(ln.amountAfterTax)
          else if (ln.netPrice != null && Number(ln.netPrice) > 0) rev = Number(ln.netPrice)
          else if (ln.unitPriceAfterTax != null && Number(ln.unitPriceAfterTax) > 0) rev = Number(ln.unitPriceAfterTax) * qty
          else if (ln.unitTotal != null && Number(ln.unitTotal) > 0) rev = Number(ln.unitTotal) * qty
          else if (ln.unit_price != null && Number(ln.unit_price) > 0) rev = Number(ln.unit_price) * qty
          else if (ln.unitPrice != null && Number(ln.unitPrice) > 0) rev = Number(ln.unitPrice) * qty
          else if (ln.price != null && Number(ln.price) > 0) rev = Number(ln.price) * qty
          else if (ln.amount != null && Number(ln.amount) > 0) rev = Number(ln.amount)
          else if (ln.total != null && Number(ln.total) > 0) rev = Number(ln.total)
          else if (fallbackPriceMap.has(pname)) rev = fallbackPriceMap.get(pname)! * qty
          const p = productMap.get(pname) || { name: pname, qty: 0, revenue: 0 }
          p.qty += qty; p.revenue += Number.isFinite(rev) ? rev : 0
          productMap.set(pname, p)
        }
      }
      // También unmirroredOnline en meses sin Toteat
      for (const o of unmirroredOnline) {
        const ym = chileYmd(o.createdAt).slice(0, 7)
        if (toteatMonths.has(ym)) continue
        const items = Array.isArray(o.items) ? (o.items as unknown[]) : []
        for (const raw of items) {
          if (!raw || typeof raw !== "object") continue
          const ln = raw as Record<string, any>
          const pname = nombreVenta(String(ln.name ?? ln.dishName ?? ln.productName ?? ln.title ?? ""))
          if (!pname) continue
          let qty = Number(ln.quantity ?? ln.qty ?? 1); if (!(qty > 0)) qty = 1
          const unit = Number(ln.unitTotal ?? ln.unit_price ?? ln.unitPrice ?? ln.price ?? 0) || 0
          const p = productMap.get(pname) || { name: pname, qty: 0, revenue: 0 }
          p.qty += qty; p.revenue += unit * qty
          productMap.set(pname, p)
        }
      }

      // Ahora agregar los datos de Toteat
      for (const hp of historicalProducts) {
        if (hp.productCode === "TOTEATDVYCOST") continue
        const p = productMap.get(hp.productName) || { name: hp.productName, qty: 0, revenue: 0 }
        p.qty += hp.qty
        p.revenue += hp.revenue
        productMap.set(hp.productName, p)
      }
    }
  }

  const channels = [...channelMap.values()].sort((a, b) => b.sales - a.sales);
  const products = [...productMap.values()].sort((a, b) => b.qty - a.qty);
  const paymentMethods = [...pmMap.values()].sort((a, b) => b.count - a.count);

  // Cancelaciones en el período (POS + e-commerce)
  const [cancelledPos, cancelledOnline] = await Promise.all([
    prisma.posOrder.findMany({
      where: { restaurantId, posStatus: "canceled", createdAt: { gte: start, lte: end } },
      select: { rawPayload: true },
    }),
    prisma.onlineOrder.findMany({
      where: { restaurantId, status: "CANCELLED", createdAt: { gte: start, lte: end } },
      select: { id: true },
    }),
  ]);
  const cancelledCount = cancelledPos.length + cancelledOnline.length;
  const totalWithCancelled = orders.length + unmirroredOnline.length + cancelledCount;
  const cancelReasonMap = new Map<string, number>();
  for (const o of cancelledPos) {
    const rp2 = typeof o.rawPayload === "object" && o.rawPayload ? (o.rawPayload as Record<string, any>) : {};
    const reason = rp2?.posCancel?.reason || "Sin motivo";
    cancelReasonMap.set(reason, (cancelReasonMap.get(reason) || 0) + 1);
  }
  const cancellations = {
    count: cancelledCount,
    rate: totalWithCancelled > 0 ? Math.round((cancelledCount / totalWithCancelled) * 100) : 0,
    reasons: [...cancelReasonMap.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count).slice(0, 5),
  };

  // Propinas detallado
  const totalOrdersCount = orders.length + unmirroredOnline.length;
  const tipsStats = {
    total: tipsTotal,
    avgPerOrder: totalOrdersCount > 0 ? Math.round(tipsTotal / totalOrdersCount) : 0,
    pctWithTip: totalOrdersCount > 0 ? Math.round((ordersWithTip / totalOrdersCount) * 100) : 0,
  };

  // ── Tiempos de entrega (todos los pedidos delivery, completados o en curso) ─
  interface DeliveryTimeRow {
    orderId: string; ref: string; name: string; phone: string; addressLine: string;
    totalAmount: number; paidAmount: number; deliveryFee: number; tipAmount: number;
    vendorName: string;
    createdAt: string; readyAt: string | null; dispatchedAt: string | null; deliveredAt: string | null;
    prepMin: number | null; transitMin: number | null; totalMin: number | null;
    items: unknown; delifastVentaId: string | null;
  }
  const deliveryTimeRows: DeliveryTimeRow[] = [];
  for (const o of orders) {
    if (!o.isDelivery) continue;
    const created = o.createdAt.getTime();
    let totalMin: number | null = null;
    let transitMin: number | null = null;
    if (o.opsDeliveredAt && o.opsDeliveredAt.getTime() > created) {
      const delivered = o.opsDeliveredAt.getTime();
      totalMin = Math.round((delivered - created) / 60000);
      if (o.opsDispatchedAt) transitMin = Math.round((delivered - o.opsDispatchedAt.getTime()) / 60000);
    }
    const prepMin = o.opsDispatchedAt ? Math.round((o.opsDispatchedAt.getTime() - created) / 60000) : null;
    deliveryTimeRows.push({
      orderId: o.id,
      ref: o.orderReference || "",
      name: o.customerName || "",
      phone: o.customerPhone || "",
      addressLine: o.addressLine || "",
      totalAmount: o.totalAmount || 0,
      paidAmount: o.paidAmount || 0,
      deliveryFee: o.deliveryFee || 0,
      tipAmount: o.tipAmount || 0,
      vendorName: o.vendorName || "",
      createdAt: o.createdAt.toISOString(),
      readyAt: o.opsReadyForDeliveryAt?.toISOString() ?? null,
      dispatchedAt: o.opsDispatchedAt?.toISOString() ?? null,
      deliveredAt: o.opsDeliveredAt?.toISOString() ?? null,
      prepMin, transitMin, totalMin,
      items: o.items,
      delifastVentaId: o.delifastVentaId ?? null,
    });
  }
  // Tiempos de entrega para OnlineOrder no-espejados (deliveryhandroll/Uber): se
  // derivan de statusHistory — IN_DELIVERY = despacho (en reparto), DONE = entregado.
  const shTs = (sh: unknown, status: string): number | null => {
    if (!Array.isArray(sh)) return null;
    for (const e of sh) {
      if (e && typeof e === "object" && (e as any).status === status && (e as any).ts) {
        const t = new Date((e as any).ts).getTime();
        if (Number.isFinite(t)) return t;
      }
    }
    return null;
  };
  for (const o of unmirroredOnline) {
    if (o.orderType !== "DELIVERY") continue;
    const created = o.createdAt.getTime();
    const dispatchedMs = shTs(o.statusHistory, "IN_DELIVERY");
    const deliveredMs = shTs(o.statusHistory, "DONE");
    const readyMs = shTs(o.statusHistory, "READY");
    let totalMin: number | null = null;
    let transitMin: number | null = null;
    if (deliveredMs && deliveredMs > created) {
      totalMin = Math.round((deliveredMs - created) / 60000);
      if (dispatchedMs) transitMin = Math.round((deliveredMs - dispatchedMs) / 60000);
    }
    const prepMin = dispatchedMs ? Math.round((dispatchedMs - created) / 60000) : null;
    const courierName = (o.courier && typeof o.courier === "object"
      ? String((o.courier as any).courierName ?? (o.courier as any).name ?? "")
      : "").trim();
    deliveryTimeRows.push({
      orderId: o.id,
      ref: o.orderNumber != null ? String(o.orderNumber) : "",
      name: o.customerName || "",
      phone: o.customerPhone || "",
      addressLine: o.deliveryAddress || "",
      totalAmount: o.total || 0,
      paidAmount: o.total || 0,
      deliveryFee: o.deliveryFee || 0,
      tipAmount: 0,
      vendorName: courierName || (o.fromApp ? "App" : "Web"),
      createdAt: o.createdAt.toISOString(),
      readyAt: readyMs ? new Date(readyMs).toISOString() : null,
      dispatchedAt: dispatchedMs ? new Date(dispatchedMs).toISOString() : null,
      deliveredAt: deliveredMs ? new Date(deliveredMs).toISOString() : null,
      prepMin, transitMin, totalMin,
      items: o.items,
      delifastVentaId: null,
    });
  }

  // Ordenar: completados primero (por totalMin asc), luego en curso al final
  deliveryTimeRows.sort((a, b) => {
    if (a.totalMin == null && b.totalMin == null) return 0;
    if (a.totalMin == null) return 1;
    if (b.totalMin == null) return -1;
    return a.totalMin - b.totalMin;
  });
  const dtCount = deliveryTimeRows.length;
  // Promedios y % solo sobre pedidos ya entregados (con totalMin)
  const completed = deliveryTimeRows.filter(r => r.totalMin != null);
  const cCount = completed.length;
  const avgTotal = cCount > 0 ? Math.round(completed.reduce((s, r) => s + r.totalMin!, 0) / cCount) : null;
  const avgPrep = cCount > 0 && completed.some(r => r.prepMin != null)
    ? Math.round(completed.filter(r => r.prepMin != null).reduce((s, r) => s + r.prepMin!, 0) / completed.filter(r => r.prepMin != null).length)
    : null;
  const avgTransit = cCount > 0 && completed.some(r => r.transitMin != null)
    ? Math.round(completed.filter(r => r.transitMin != null).reduce((s, r) => s + r.transitMin!, 0) / completed.filter(r => r.transitMin != null).length)
    : null;
  const pctUnder30 = cCount > 0 ? Math.round((completed.filter(r => r.totalMin! <= 30).length / cCount) * 100) : null;
  const pctUnder45 = cCount > 0 ? Math.round((completed.filter(r => r.totalMin! <= 45).length / cCount) * 100) : null;
  const pctUnder60 = cCount > 0 ? Math.round((completed.filter(r => r.totalMin! <= 60).length / cCount) * 100) : null;
  const deliveryTimes = {
    count: dtCount,
    avgTotal, avgPrep, avgTransit,
    pctUnder30, pctUnder45, pctUnder60,
    orders: deliveryTimeRows,
  };

  const byType = [
    { type: "delivery", label: "Delivery", sales: typeMap.delivery.sales, orders: typeMap.delivery.orders },
    { type: "pickup", label: "Retiro", sales: typeMap.pickup.sales, orders: typeMap.pickup.orders },
    { type: "dine-in", label: "Mesa", sales: typeMap["dine-in"].sales, orders: typeMap["dine-in"].orders },
  ];

  // Venta por día del MES en curso (independiente del rango from/to del reporte).
  const monthYm = today.slice(0, 7); // YYYY-MM
  const todayDay = parseInt(today.slice(8, 10), 10);
  const monthStart = chileDayRangeUtc(`${monthYm}-01`).start;
  const monthEnd = chileDayRangeUtc(today).end;
  const monthOrders = await prisma.posOrder.findMany({
    where: { restaurantId, posStatus: { not: "canceled" }, provider: { not: "legacy" }, createdAt: { gte: monthStart, lte: monthEnd } },
    select: { externalId: true, totalAmount: true, deliveryFee: true, tipAmount: true, paidAmount: true, rawPayload: true, createdAt: true },
  });
  // Set de OnlineOrder ya espejados DENTRO del mes (para no duplicar en el gráfico mensual).
  const mirroredMonthIds = new Set<string>();
  for (const o of monthOrders) {
    if (o.externalId && o.externalId.startsWith("oo-")) mirroredMonthIds.add(o.externalId.slice(3));
  }
  const dayMap = new Map<number, { sales: number; orders: number }>();
  for (const o of monthOrders) {
    const net = Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - propinaRestable(o));
    const day = parseInt(chileYmd(o.createdAt).slice(8, 10), 10);
    const e = dayMap.get(day) || { sales: 0, orders: 0 };
    e.sales += net;
    e.orders += 1;
    dayMap.set(day, e);
  }
  // OnlineOrder no-espejados del mes en curso (mismo criterio de "venta").
  const monthOnline = await prisma.onlineOrder.findMany({
    where: {
      restaurantId, source: { in: ["ecommerce", "toteat-import"] }, createdAt: { gte: monthStart, lte: monthEnd },
      status: { not: "CANCELLED" },
      OR: [{ paymentStatus: "paid" }, { paymentMethod: { notIn: ONLINE_PAY_METHODS } }],
    },
    select: { id: true, total: true, deliveryFee: true, createdAt: true },
  });
  for (const o of monthOnline) {
    if (mirroredMonthIds.has(o.id)) continue;
    const net = Math.max(0, (o.total || 0) - (o.deliveryFee || 0));
    const day = parseInt(chileYmd(o.createdAt).slice(8, 10), 10);
    const e = dayMap.get(day) || { sales: 0, orders: 0 };
    e.sales += net;
    e.orders += 1;
    dayMap.set(day, e);
  }
  const monthlyDays = Array.from({ length: todayDay }, (_, i) => {
    const e = dayMap.get(i + 1);
    return { day: i + 1, sales: e?.sales || 0, orders: e?.orders || 0 };
  });

  const dowStats = Array.from({ length: 7 }, (_, dow) => {
    const a = dowMap.get(dow);
    return { dow, avg: a ? Math.round(a.sum / a.count) : 0, count: a?.count ?? 0 };
  });

  // Venta agrupada por día dentro del rango from/to.
  const rangeDayMap = new Map<string, { sales: number; orders: number }>();
  for (const o of orders) {
    if (!passHour(o.createdAt)) continue;
    const ymd = chileYmd(o.createdAt);
    const net = Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - propinaRestable(o));
    const e = rangeDayMap.get(ymd) || { sales: 0, orders: 0 };
    e.sales += net; e.orders += 1;
    rangeDayMap.set(ymd, e);
  }
  for (const o of unmirroredOnline) {
    if (!passHour(o.createdAt)) continue;
    const ymd = chileYmd(o.createdAt);
    const net = Math.max(0, (o.total || 0) - (o.deliveryFee || 0));
    const e = rangeDayMap.get(ymd) || { sales: 0, orders: 0 };
    e.sales += net; e.orders += 1;
    rangeDayMap.set(ymd, e);
  }
  const byDay = Array.from(rangeDayMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([ymd, v]) => ({ ymd, sales: v.sales, orders: v.orders }));

  // Venta agrupada por mes y por año dentro del rango from/to.
  const rangeMonthMap = new Map<string, { sales: number; orders: number }>();
  for (const o of orders) {
    const ym = chileYmd(o.createdAt).slice(0, 7);
    const net = Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - propinaRestable(o));
    const e = rangeMonthMap.get(ym) || { sales: 0, orders: 0 };
    e.sales += net; e.orders += 1;
    rangeMonthMap.set(ym, e);
  }
  for (const o of unmirroredOnline) {
    const ym = chileYmd(o.createdAt).slice(0, 7);
    const net = Math.max(0, (o.total || 0) - (o.deliveryFee || 0));
    const e = rangeMonthMap.get(ym) || { sales: 0, orders: 0 };
    e.sales += net; e.orders += 1;
    rangeMonthMap.set(ym, e);
  }
  const byMonth = Array.from(rangeMonthMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([ym, v]) => ({ ym, sales: v.sales, orders: v.orders }));
  const byYear = (() => {
    const yrMap = new Map<string, { sales: number; orders: number }>();
    for (const { ym, sales, orders } of byMonth) {
      const yr = ym.slice(0, 4);
      const e = yrMap.get(yr) || { sales: 0, orders: 0 };
      e.sales += sales; e.orders += orders;
      yrMap.set(yr, e);
    }
    return Array.from(yrMap.entries()).sort().map(([yr, v]) => ({ yr, sales: v.sales, orders: v.orders }));
  })();

  // ── Mesa (dine-in) stats ──────────────────────────
  const dineInOrders = orders.filter(o => {
    const type = o.isDelivery ? "delivery" : ((o.tableLabel && o.tableLabel.trim()) || o.saleType === "dine-in") ? "dine-in" : "pickup";
    return type === "dine-in";
  });
  const tableCountMap = new Map<string, { orders: number; sales: number }>();
  const dineInHourMap = new Map<number, { orders: number; sales: number }>();
  for (const o of dineInOrders) {
    const net = Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - propinaRestable(o));
    const tbl = (o.tableLabel || "Sin mesa").trim();
    const te = tableCountMap.get(tbl) || { orders: 0, sales: 0 };
    te.orders += 1; te.sales += net; tableCountMap.set(tbl, te);
    const h = new Date(new Date(o.createdAt).toLocaleString("en-US", { timeZone: "America/Santiago" })).getHours();
    const he = dineInHourMap.get(h) || { orders: 0, sales: 0 };
    he.orders += 1; he.sales += net; dineInHourMap.set(h, he);
  }
  // ── Venta por sector (zona de mesas: Salón, Terraza…) ──
  // El identificador de mesa en el POS es label || number; lo mapeamos a su sector.
  const [posTables, posSectors] = await Promise.all([
    prisma.posTable.findMany({ where: { restaurantId }, select: { number: true, label: true, sectorId: true } }),
    prisma.posSector.findMany({ where: { restaurantId }, select: { id: true, name: true } }),
  ]);
  const sectorNameById = new Map(posSectors.map(s => [s.id, s.name]));
  const labelToSectorName = new Map<string, string>();
  for (const t of posTables) {
    const key = (t.label || String(t.number)).trim();
    const sn = t.sectorId ? sectorNameById.get(t.sectorId) : null;
    if (sn) labelToSectorName.set(key, sn);
  }
  const sectorMap = new Map<string, { orders: number; sales: number }>();
  for (const o of dineInOrders) {
    const net = Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - propinaRestable(o));
    const tbl = (o.tableLabel || "").trim();
    const sn = labelToSectorName.get(tbl) || "Sin sector";
    const e = sectorMap.get(sn) || { orders: 0, sales: 0 };
    e.orders += 1; e.sales += net; sectorMap.set(sn, e);
  }
  const sectorTotalSales = Array.from(sectorMap.values()).reduce((s, v) => s + v.sales, 0);
  const bySector = Array.from(sectorMap.entries())
    .map(([sector, v]) => ({ sector, orders: v.orders, sales: v.sales, pct: sectorTotalSales > 0 ? Math.round((v.sales / sectorTotalSales) * 1000) / 10 : 0 }))
    .sort((a, b) => b.sales - a.sales);

  const dineInStats = {
    totalOrders: dineInOrders.length,
    totalSales: typeMap["dine-in"].sales,
    avgTicket: dineInOrders.length > 0 ? Math.round(typeMap["dine-in"].sales / dineInOrders.length) : 0,
    bySector,
    tables: Array.from(tableCountMap.entries())
      .map(([table, v]) => ({ table, orders: v.orders, sales: v.sales }))
      .sort((a, b) => b.orders - a.orders),
    hourly: Array.from({ length: 24 }, (_, h) => {
      const e = dineInHourMap.get(h);
      return { hour: h, orders: e?.orders ?? 0, sales: e?.sales ?? 0 };
    }),
    // Historial detallado de cada mesa
    history: dineInOrders.map(o => {
      const rp = (o.rawPayload && typeof o.rawPayload === "object" && !Array.isArray(o.rawPayload)) ? o.rawPayload as Record<string, any> : {};
      const mesa = rp.mesa || {};
      const payment = rp.posPayment || null;
      const items = Array.isArray(o.items) ? (o.items as any[]).map((it: any) => ({
        name: it.productName || it.name || "Item",
        qty: it.quantity || 1,
        price: it.unit_price || 0,
        addedAt: it.addedAt || null,
      })) : [];
      const net = Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - propinaRestable(o));
      return {
        id: o.id,
        table: (o.tableLabel || "").trim(),
        total: o.totalAmount || 0,
        productSales: net,
        tip: o.tipAmount || 0,
        paid: (o.paidAmount || 0) >= (o.totalAmount || 0) && (o.totalAmount || 0) > 0,
        covers: mesa.covers || null,
        garzon: mesa.garzon || null,
        openedAt: o.createdAt.toISOString(),
        closedAt: payment?.at || null,
        paymentMethod: payment?.method || null,
        customerName: o.customerName || null,
        items,
        orderRef: o.orderReference || null,
      };
    }).sort((a, b) => a.openedAt.localeCompare(b.openedAt)),
  };

  return NextResponse.json({
    from: fromYmd,
    to: toYmd,
    today,
    ordersCount: untilHour !== null || untilMinute !== null ? filteredCount : orders.length + unmirroredOnline.length,
    productSales,
    deliveryTotal,
    tipsTotal,
    discountTotal,
    grossTotal,
    hourly,
    dowStats,
    channels,
    products,
    byType,
    monthly: { month: monthYm, days: monthlyDays },
    byDay,
    byMonth,
    byYear,
    deliveryTimes,
    dineInStats,
    byOriginDay: Array.from(originDayMap.values()).sort((a, b) => a.ymd.localeCompare(b.ymd) || a.origin.localeCompare(b.origin)),
    paymentMethods,
    cancellations,
    tipsStats,
  });
}

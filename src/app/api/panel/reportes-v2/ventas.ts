// Reportes v2: lectura de ventas normalizadas (SOLO LECTURA).
// Mismo criterio de «venta» que /api/panel/ecommerce/pos-orders/report:
//  - PosOrder no cancelado, distinto de «legacy», sin los ruteados desde otra marca (rawPayload.brandOrigin).
//  - OnlineOrder de la tienda (ecommerce / toteat-import) no espejado al POS, no cancelado, pagado o con pago offline.
//  - Venta neta = total − delivery − propina.
// A cada venta se le asigna un canal (por dónde ENTRÓ, no cómo se entrega): Mesa, Tienda online, App, Venta rápida
// (incluye deliveries tomados en el POS), Retiro,
// WhatsApp (pedidos tomados a mano por el tomador de pedidos) o Apps (Uber Eats / PedidosYa).
import { prisma } from "@/lib/prisma";
import { nombreVenta } from "@/lib/ventas/aliasProductos";
import { chileDayRangeUtc } from "@/lib/driver/serialize";
import { parseCentroPedidosConfig } from "@/lib/ecommerce/config";
import { propinaRestable } from "@/lib/ventas/propina";

// ── Carta compartida (multimarca): atribución POR ÍTEM, igual que el reporte del POS ──
// Un pedido tomado en un local puede llevar productos de la carta de OTRO local del mismo
// dueño (item.menuRestaurantId). Si el local que toma tiene el toggle crossMenuAttributeToOwner:
//  (a) a ESTE local se le QUITAN los ítems de otra carta (son del dueño de esa carta).
//  (b) al local DUEÑO de la carta se le SUMAN sus ítems vendidos en esos locales.
// Así el reporte de cada marca cuenta solo lo suyo (ej. Kojo Recoleta vende la carta de Horus Vegan).
const itemOwner = (it: Record<string, unknown>): string | null =>
  typeof it?.menuRestaurantId === "string" && it.menuRestaurantId ? (it.menuRestaurantId as string) : null;
// Ingreso bruto del ítem con el MISMO cálculo que el reporte del POS (para repartir entre marcas).
const itemRevRaw = (it: Record<string, unknown>): number =>
  it?.courtesy ? 0 : (Number(it?.unit_price ?? it?.unitTotal ?? 0) || 0) * (Number(it?.quantity) || 1);

export type Canal = "mesa" | "tienda" | "app" | "rapida" | "retiro" | "ws" | "apps";
export const CANALES: [Canal, string][] = [
  ["mesa", "Mesa"], ["tienda", "Tienda online"], ["app", "App"], ["rapida", "Venta rápida"], ["retiro", "Retiro"],
  ["ws", "WhatsApp"], ["apps", "Uber Eats y PedidosYa"],
];

/** Opción elegida en una línea: `v` = valor (ej. "Salmón"), `g` = grupo del modificador
 *  (ej. "Envolturas Special"). El mismo valor en grupos distintos NO es lo mismo. */
export type Opcion = { v: string; g: string };
export type Item = { name: string; qty: number; rev: number; opciones: Opcion[] };
export type Venta = {
  id: string; t: number; ymd: string; hora: number; canal: Canal; neto: number; propina: number; descuento: number;
  pago: string; pagos: { metodo: string; monto: number }[]; items: Item[]; email: string; phone: string; nombre: string;
  mesa: { label: string; covers: number | null; garzon: string | null; minutos: number | null } | null;
  delivery: { prep: number | null; transit: number | null; total: number | null } | null;
};

/** Canal = por dónde ENTRÓ la venta (no cómo se entrega). Ojo: lo tomado en el POS (mesas, retiros, ventas
 *  rápidas) también se guarda como OnlineOrder con channel "manual" espejado al POS («oo-<id>»), así que primero
 *  manda lo que dice el pedido (apps, mesa) y solo lo que de verdad entró por la web/app es «tienda»/«app». */
export function canalDeVenta(
  o: { provider?: string | null; externalId?: string | null; isDelivery: boolean; tableLabel?: string | null; saleType?: string | null; vendorName?: string | null },
  online?: { channel?: string | null; fromApp?: boolean | null } | null,
): Canal {
  const prov = (o.provider || "").toLowerCase();
  if (prov === "ubereats" || prov === "pya" || prov === "pedidosya") return "apps";
  if (!o.isDelivery && ((o.tableLabel && o.tableLabel.trim()) || o.saleType === "dine-in")) return "mesa";
  // Pedido por WhatsApp que llegó al POS (espejo «QC-<local>-WhatsApp»).
  if (/-whatsapp$/i.test((o.vendorName || "").trim())) return "ws";
  const espejado = (o.externalId || "").startsWith("oo-") || prov === "ecommerce";
  const enLinea = online ? online.channel !== "manual" : /-web$/i.test((o.vendorName || "").trim());
  if (espejado && enLinea) return online?.fromApp ? "app" : "tienda";
  if (o.isDelivery || o.saleType === "quick" || o.saleType === "QUICK") return "rapida";
  return "retiro";
}
/** Pedido online que NO pasó por el POS. */
export function canalOnlineSolo(o: { channel?: string | null; fromApp?: boolean | null; orderType?: string | null }): Canal {
  if (o.channel === "manual") return /DINE/i.test(o.orderType || "") ? "mesa" : /DELIVERY/i.test(o.orderType || "") ? "rapida" : "retiro";
  return o.fromApp ? "app" : "tienda";
}

const ONLINE_PAY = ["webpay", "flow", "mercadopago", "kushki", "tuu"];
const PAGO: Record<string, string> = {
  efectivo: "Efectivo", cash: "Efectivo", debito: "Débito", "débito": "Débito", debit: "Débito", credito: "Crédito", "crédito": "Crédito", credit: "Crédito",
  tarjeta: "Tarjeta", transferencia: "Transferencia", transfer: "Transferencia", mixto: "Mixto",
};
// payment_type_code de Transbank: VD débito, VP prepago, VN crédito, VC/SI/S2/NC crédito en cuotas.
const WEBPAY_TIPO: Record<string, string> = { VD: "Débito", VP: "Prepago", VN: "Crédito", VC: "Crédito en cuotas", SI: "Crédito en cuotas", S2: "Crédito en cuotas", NC: "Crédito en cuotas" };
const PASARELA: Record<string, string> = { webpay: "Webpay", flow: "Flow", mercadopago: "MercadoPago", kushki: "Kushki", tuu: "TUU" };
const pagoDe = (raw: string, webpayTipo?: string | null): string => {
  const m = raw.toLowerCase().trim();
  if (!m) return "Sin registrar";
  // Pago online: con Webpay se sabe si fue débito o crédito; en las otras pasarelas, el nombre de la pasarela.
  if (ONLINE_PAY.includes(m)) return m === "webpay" && webpayTipo && WEBPAY_TIPO[webpayTipo.toUpperCase()] ? `${WEBPAY_TIPO[webpayTipo.toUpperCase()]} (online)` : `${PASARELA[m]} (online)`;
  return PAGO[m] || m.charAt(0).toUpperCase() + m.slice(1);
};

/** Desglose del cobro por medio de pago (para el export «detalle»: una columna por método).
 *  Usa las partes del cobro en el POS (posPayment.parts = [{method, amount}]), agrupadas por
 *  método. Si no hay partes (pago online o pedido viejo), cae a un solo medio con el total. */
function desglosePagos(rp: Record<string, any>, pagoLabel: string, fallbackMonto: number): { metodo: string; monto: number }[] {
  const parts = Array.isArray(rp?.posPayment?.parts) ? rp.posPayment.parts : [];
  const byM = new Map<string, number>();
  for (const p of parts) {
    const amt = Math.round(Number(p?.amount) || 0);
    if (amt <= 0) continue;
    const label = pagoDe(String(p?.method || ""));
    byM.set(label, (byM.get(label) || 0) + amt);
  }
  if (byM.size) return [...byM.entries()].map(([metodo, monto]) => ({ metodo, monto }));
  return fallbackMonto > 0 ? [{ metodo: pagoLabel, monto: Math.round(fallbackMonto) }] : [];
}

const fmtYmd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" });
const fmtH = new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hour: "2-digit", hour12: false });
export const chileYmd = (d: Date) => fmtYmd.format(d);
const chileHour = (d: Date) => { const n = parseInt(fmtH.format(d), 10); return n === 24 ? 0 : n; };

const isDeliveryLine = (name: string, code: string) => {
  const n = name.toLowerCase();
  return n.includes("delivery") || n.includes("reparto") || n.includes("envio") || n.includes("envío") || code.toUpperCase() === "TOTEATDVYCOST";
};

/** Líneas de un pedido (sin extras ni líneas de delivery), con el mismo cálculo de precio que el reporte del POS. */
/** Opciones/modificadores elegidos en una línea, con su grupo (ej. {v:"Salmón", g:"Envolturas Special"}).
 *  Soporta tres formas: strings (sin grupo; PosOrder espejado/legacy), objetos
 *  {value,group_name,...} (carta del POS y ecommerce/checkout) y {optionName} (selectedOptions). */
function opcionesDe(ln: Record<string, unknown>): Opcion[] {
  const src = Array.isArray(ln.options) && ln.options.length ? ln.options
    : Array.isArray(ln.selectedOptions) ? ln.selectedOptions
    : Array.isArray(ln.modifiers) ? ln.modifiers : [];
  const out: Opcion[] = [];
  for (const o of src) {
    if (typeof o === "string") { const s = o.trim(); if (s) out.push({ v: s, g: "" }); }
    else if (o && typeof o === "object") {
      const r = o as Record<string, unknown>;
      const v = String(r.value ?? r.optionName ?? r.name ?? r.label ?? "").trim();
      const g = String(r.group_name ?? r.groupName ?? r.grupo ?? "").trim();
      if (v) out.push({ v, g });
    }
  }
  return out;
}

export function lineas(items: unknown): Item[] {
  if (!Array.isArray(items)) return [];
  const out: Item[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const ln = raw as Record<string, unknown>;
    if (ln.isExtra === true || ln.referenceLine != null || ln.courtesy === true) continue;
    const name = nombreVenta(String(ln.productName ?? ln.name ?? ln.dishName ?? ln.title ?? ""));
    if (!name || isDeliveryLine(name, String(ln.productCode ?? ""))) continue;
    let qty = Number(ln.quantity ?? ln.qty ?? 1); if (!(qty > 0)) qty = 1;
    const n = (k: string) => Number(ln[k] ?? 0) || 0;
    const rev = n("amountAfterTax") || n("netPrice") || (n("unitPriceAfterTax") || n("unitTotal") || n("unit_price") || n("unitPrice") || n("price")) * qty || n("amount") || n("total");
    out.push({ name, qty, rev: Number.isFinite(rev) ? rev : 0, opciones: opcionesDe(ln) });
  }
  return out;
}

export async function cargarVentas(restaurantId: string, fromYmd: string, toYmd: string): Promise<Venta[]> {
  const start = chileDayRangeUtc(fromYmd).start;
  const end = chileDayRangeUtc(toYmd).end;
  const [pos, online] = await Promise.all([
    prisma.posOrder.findMany({
      where: { restaurantId, posStatus: { not: "canceled" }, provider: { not: "legacy" }, createdAt: { gte: start, lte: end } },
      select: {
        id: true, externalId: true, provider: true, totalAmount: true, paidAmount: true, deliveryFee: true, tipAmount: true, discountAmount: true, createdAt: true,
        vendorName: true, items: true, isDelivery: true, saleType: true, tableLabel: true, customerEmail: true, customerPhone: true, customerName: true,
        opsDispatchedAt: true, opsDeliveredAt: true, rawPayload: true,
      },
    }),
    prisma.onlineOrder.findMany({
      where: {
        restaurantId, source: { in: ["ecommerce", "toteat-import"] }, createdAt: { gte: start, lte: end }, status: { not: "CANCELLED" },
        OR: [{ paymentStatus: "paid" }, { paymentMethod: { notIn: ["webpay", "flow", "mercadopago"] } }],
      },
      select: { id: true, total: true, deliveryFee: true, discount: true, createdAt: true, items: true, paymentMethod: true, webpayPaymentType: true, orderType: true, channel: true, fromApp: true, customerEmail: true, customerPhone: true, customerName: true },
    }),
  ]);

  // Pedidos online espejados al POS: el canal sale del pedido original (tienda o tomador de pedidos).
  const espejo = new Set(pos.filter((o) => o.externalId?.startsWith("oo-")).map((o) => o.externalId.slice(3)));
  const faltan = [...espejo].filter((id) => !online.some((o) => o.id === id));
  const canalOnline = new Map<string, { channel: string; fromApp: boolean }>(online.map((o) => [o.id, { channel: o.channel, fromApp: !!o.fromApp }]));
  const tipoWebpay = new Map<string, string | null>(online.map((o) => [o.id, o.webpayPaymentType]));
  if (faltan.length) {
    for (const o of await prisma.onlineOrder.findMany({ where: { id: { in: faltan } }, select: { id: true, channel: true, fromApp: true, webpayPaymentType: true } })) { canalOnline.set(o.id, { channel: o.channel, fromApp: !!o.fromApp }); tipoWebpay.set(o.id, o.webpayPaymentType); }
  }

  // Config de carta compartida de ESTE local (para la atribución por ítem).
  const restRow = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true, centroPedidosConfig: true } });
  const selfToOwner = parseCentroPedidosConfig(restRow?.centroPedidosConfig).crossMenuAttributeToOwner === true;

  const out: Venta[] = [];
  for (const o of pos) {
    const rp = o.rawPayload && typeof o.rawPayload === "object" && !Array.isArray(o.rawPayload) ? (o.rawPayload as Record<string, any>) : {};
    if (rp.brandOrigin) continue;

    // (a) Si este local vende carta de otra marca con atribución al dueño: quitar esos ítems.
    let items = o.items;
    let totalAmount = o.totalAmount || 0;
    let tip = o.tipAmount || 0;
    // Mesa (dueño, dic 2026): la mesa queda COMPLETA en el local donde está, aunque haya pedido de las dos cartas.
    const enMesa = !o.isDelivery && ((o.tableLabel && o.tableLabel.trim()) || o.saleType === "dine-in");
    if (selfToOwner && !enMesa) {
      const raw = Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : [];
      const foreign = raw.filter((it) => { const ow = itemOwner(it); return ow && ow !== restaurantId; });
      if (foreign.length) {
        const own = raw.filter((it) => { const ow = itemOwner(it); return !ow || ow === restaurantId; });
        if (own.length === 0) continue; // pedido 100% de otra marca → no es venta de este local
        const foreignRev = foreign.reduce((s, it) => s + itemRevRaw(it), 0);
        const ownRev = own.reduce((s, it) => s + itemRevRaw(it), 0);
        const allRev = ownRev + foreignRev;
        tip = allRev > 0 ? Math.round((tip * ownRev) / allRev) : tip; // propina proporcional a lo propio
        totalAmount = Math.max(0, totalAmount - foreignRev);
        items = own as unknown as typeof o.items;
      }
    }

    const ooId = o.externalId?.startsWith("oo-") ? o.externalId.slice(3) : null;
    const mesa = !o.isDelivery && ((o.tableLabel && o.tableLabel.trim()) || o.saleType === "dine-in");
    const canal: Canal = canalDeVenta(o, ooId ? canalOnline.get(ooId) : null);
    const created = o.createdAt.getTime();
    const cerrada = rp.posPayment?.at ? new Date(rp.posPayment.at).getTime() : NaN;
    const covers = Number(rp.mesa?.covers);
    out.push({
      id: o.id, t: created, ymd: chileYmd(o.createdAt), hora: chileHour(o.createdAt), canal,
      // La propina se resta solo si venía dentro del total (dic 2026: igual que Inicio y el reporte del POS; si se cobró
      // aparte, restarla bajaba la venta real).
      neto: Math.max(0, totalAmount - (o.deliveryFee || 0) - propinaRestable({ totalAmount, tipAmount: tip, paidAmount: o.paidAmount, rawPayload: o.rawPayload })), propina: tip, descuento: o.discountAmount || 0,
      pago: canal === "apps" ? "En la app de delivery" : pagoDe(String(rp.posPayment?.method || rp.webPayment?.method || ""), ooId ? tipoWebpay.get(ooId) : null),
      pagos: desglosePagos(rp, canal === "apps" ? "En la app de delivery" : pagoDe(String(rp.posPayment?.method || rp.webPayment?.method || ""), ooId ? tipoWebpay.get(ooId) : null), o.paidAmount || totalAmount || 0),
      items: lineas(items), email: (o.customerEmail || "").trim().toLowerCase(), phone: o.customerPhone || "", nombre: (o.customerName || "").trim(),
      mesa: mesa ? {
        label: (o.tableLabel || "Sin mesa").trim(), covers: covers > 0 ? covers : null, garzon: typeof rp.mesa?.garzon === "string" ? rp.mesa.garzon : rp.mesa?.garzon?.name || null,
        minutos: Number.isFinite(cerrada) && cerrada > created ? Math.round((cerrada - created) / 60000) : null,
      } : null,
      delivery: o.isDelivery ? {
        prep: o.opsDispatchedAt ? Math.round((o.opsDispatchedAt.getTime() - created) / 60000) : null,
        transit: o.opsDeliveredAt && o.opsDispatchedAt ? Math.round((o.opsDeliveredAt.getTime() - o.opsDispatchedAt.getTime()) / 60000) : null,
        total: o.opsDeliveredAt && o.opsDeliveredAt.getTime() > created ? Math.round((o.opsDeliveredAt.getTime() - created) / 60000) : null,
      } : null,
    });
  }
  for (const o of online) {
    if (espejo.has(o.id)) continue;
    out.push({
      id: o.id, t: o.createdAt.getTime(), ymd: chileYmd(o.createdAt), hora: chileHour(o.createdAt), canal: canalOnlineSolo(o),
      neto: Math.max(0, (o.total || 0) - (o.deliveryFee || 0)), propina: 0, descuento: o.discount || 0, pago: pagoDe(o.paymentMethod || "", o.webpayPaymentType),
      pagos: [{ metodo: pagoDe(o.paymentMethod || "", o.webpayPaymentType), monto: Math.max(0, Math.round(o.total || 0)) }],
      items: lineas(o.items), email: (o.customerEmail || "").trim().toLowerCase(), phone: o.customerPhone || "", nombre: (o.customerName || "").trim(), mesa: null,
      delivery: null,
    });
  }

  // (b) Si ESTE local es dueño de una carta que otros locales venden con atribución al dueño:
  //     sumar los ítems de su carta vendidos en esos locales (entradas sintéticas).
  if (restRow?.ownerId) {
    const siblings = await prisma.restaurant.findMany({ where: { ownerId: restRow.ownerId, id: { not: restaurantId } }, select: { id: true, centroPedidosConfig: true } });
    const feederIds = siblings.filter((s) => {
      const c = parseCentroPedidosConfig(s.centroPedidosConfig);
      return c.sellsMenuFromRestaurantId === restaurantId && c.crossMenuAttributeToOwner === true;
    }).map((s) => s.id);
    if (feederIds.length) {
      const feeders = await prisma.posOrder.findMany({
        where: { restaurantId: { in: feederIds }, posStatus: { not: "canceled" }, provider: { not: "legacy" }, createdAt: { gte: start, lte: end } },
        select: {
          id: true, createdAt: true, totalAmount: true, deliveryFee: true, tipAmount: true, items: true, isDelivery: true, saleType: true,
          tableLabel: true, provider: true, vendorName: true, customerEmail: true, customerPhone: true, customerName: true, opsDispatchedAt: true, opsDeliveredAt: true, rawPayload: true,
        },
      });
      for (const fo of feeders) {
        const rp = fo.rawPayload && typeof fo.rawPayload === "object" && !Array.isArray(fo.rawPayload) ? (fo.rawPayload as Record<string, any>) : {};
        if (rp.brandOrigin) continue; // un pedido ruteado no es venta de carta compartida
        if (!fo.isDelivery && ((fo.tableLabel && fo.tableLabel.trim()) || fo.saleType === "dine-in")) continue; // la mesa queda entera en su local
        const raw = Array.isArray(fo.items) ? (fo.items as Record<string, unknown>[]) : [];
        const mine = raw.filter((it) => itemOwner(it) === restaurantId);
        if (!mine.length) continue;
        const mineRev = mine.reduce((s, it) => s + itemRevRaw(it), 0);
        const allRev = raw.reduce((s, it) => s + itemRevRaw(it), 0);
        const tip = fo.tipAmount || 0;
        const mineTip = allRev > 0 ? Math.round((tip * mineRev) / allRev) : 0; // solo su parte de la propina
        const created = fo.createdAt.getTime();
        const mesa = !fo.isDelivery && ((fo.tableLabel && fo.tableLabel.trim()) || fo.saleType === "dine-in");
        const canal: Canal = canalDeVenta(fo);
        const cerrada = rp.posPayment?.at ? new Date(rp.posPayment.at).getTime() : NaN;
        const covers = Number(rp.mesa?.covers);
        out.push({
          id: `xm-${fo.id}`, t: created, ymd: chileYmd(fo.createdAt), hora: chileHour(fo.createdAt), canal,
          neto: Math.max(0, mineRev - mineTip), propina: mineTip, descuento: 0,
          pago: canal === "apps" ? "En la app de delivery" : pagoDe(String(rp.posPayment?.method || rp.webPayment?.method || "")),
          pagos: [{ metodo: canal === "apps" ? "En la app de delivery" : pagoDe(String(rp.posPayment?.method || rp.webPayment?.method || "")), monto: Math.max(0, Math.round(mineRev)) }],
          items: lineas(mine), email: (fo.customerEmail || "").trim().toLowerCase(), phone: fo.customerPhone || "", nombre: (fo.customerName || "").trim(),
          mesa: mesa ? {
            label: (fo.tableLabel || "Sin mesa").trim(), covers: covers > 0 ? covers : null,
            garzon: typeof rp.mesa?.garzon === "string" ? rp.mesa.garzon : rp.mesa?.garzon?.name || null,
            minutos: Number.isFinite(cerrada) && cerrada > created ? Math.round((cerrada - created) / 60000) : null,
          } : null,
          delivery: fo.isDelivery ? {
            prep: fo.opsDispatchedAt ? Math.round((fo.opsDispatchedAt.getTime() - created) / 60000) : null,
            transit: fo.opsDeliveredAt && fo.opsDispatchedAt ? Math.round((fo.opsDeliveredAt.getTime() - fo.opsDispatchedAt.getTime()) / 60000) : null,
            total: fo.opsDeliveredAt && fo.opsDeliveredAt.getTime() > created ? Math.round((fo.opsDeliveredAt.getTime() - created) / 60000) : null,
          } : null,
        });
      }
    }
  }
  return out;
}

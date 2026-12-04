// Reportes v2: lectura de ventas normalizadas (SOLO LECTURA).
// Mismo criterio de «venta» que /api/panel/ecommerce/pos-orders/report:
//  - PosOrder no cancelado, distinto de «legacy», sin los ruteados desde otra marca (rawPayload.brandOrigin).
//  - OnlineOrder de la tienda (ecommerce / toteat-import) no espejado al POS, no cancelado, pagado o con pago offline.
//  - Venta neta = total − delivery − propina.
// A cada venta se le asigna un canal: Mesa, Tienda online, Retiro (incluye venta rápida), Delivery propio,
// WhatsApp (pedidos tomados a mano por el tomador de pedidos) o Apps (Uber Eats / PedidosYa).
import { prisma } from "@/lib/prisma";
import { chileDayRangeUtc } from "@/lib/driver/serialize";

export type Canal = "mesa" | "tienda" | "retiro" | "delivery" | "ws" | "apps";
export const CANALES: [Canal, string][] = [
  ["mesa", "Mesa (POS)"], ["tienda", "Tienda online"], ["retiro", "Retiro"], ["delivery", "Delivery propio"],
  ["ws", "WhatsApp"], ["apps", "Uber Eats y PedidosYa"],
];

export type Item = { name: string; qty: number; rev: number };
export type Venta = {
  id: string; t: number; ymd: string; hora: number; canal: Canal; neto: number; propina: number; descuento: number;
  pago: string; items: Item[]; email: string; phone: string; nombre: string;
  mesa: { label: string; covers: number | null; garzon: string | null; minutos: number | null } | null;
  delivery: { prep: number | null; transit: number | null; total: number | null } | null;
};

const ONLINE_PAY = ["webpay", "flow", "mercadopago", "kushki", "tuu"];
const PAGO: Record<string, string> = {
  efectivo: "Efectivo", cash: "Efectivo", debito: "Débito", "débito": "Débito", debit: "Débito", credito: "Crédito", "crédito": "Crédito", credit: "Crédito",
  tarjeta: "Tarjeta", transferencia: "Transferencia", transfer: "Transferencia", mixto: "Mixto",
};
const pagoDe = (raw: string): string => {
  const m = raw.toLowerCase().trim();
  if (!m) return "Sin registrar";
  if (ONLINE_PAY.includes(m)) return "Pago online";
  return PAGO[m] || m.charAt(0).toUpperCase() + m.slice(1);
};

const fmtYmd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" });
const fmtH = new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hour: "2-digit", hour12: false });
export const chileYmd = (d: Date) => fmtYmd.format(d);
const chileHour = (d: Date) => { const n = parseInt(fmtH.format(d), 10); return n === 24 ? 0 : n; };

const isDeliveryLine = (name: string, code: string) => {
  const n = name.toLowerCase();
  return n.includes("delivery") || n.includes("reparto") || n.includes("envio") || n.includes("envío") || code.toUpperCase() === "TOTEATDVYCOST";
};

/** Líneas de un pedido (sin extras ni líneas de delivery), con el mismo cálculo de precio que el reporte del POS. */
export function lineas(items: unknown): Item[] {
  if (!Array.isArray(items)) return [];
  const out: Item[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const ln = raw as Record<string, unknown>;
    if (ln.isExtra === true || ln.referenceLine != null || ln.courtesy === true) continue;
    const name = String(ln.productName ?? ln.name ?? ln.dishName ?? ln.title ?? "").trim();
    if (!name || isDeliveryLine(name, String(ln.productCode ?? ""))) continue;
    let qty = Number(ln.quantity ?? ln.qty ?? 1); if (!(qty > 0)) qty = 1;
    const n = (k: string) => Number(ln[k] ?? 0) || 0;
    const rev = n("amountAfterTax") || n("netPrice") || (n("unitPriceAfterTax") || n("unitTotal") || n("unit_price") || n("unitPrice") || n("price")) * qty || n("amount") || n("total");
    out.push({ name, qty, rev: Number.isFinite(rev) ? rev : 0 });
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
        id: true, externalId: true, provider: true, totalAmount: true, deliveryFee: true, tipAmount: true, discountAmount: true, createdAt: true,
        vendorName: true, items: true, isDelivery: true, saleType: true, tableLabel: true, customerEmail: true, customerPhone: true, customerName: true,
        opsDispatchedAt: true, opsDeliveredAt: true, rawPayload: true,
      },
    }),
    prisma.onlineOrder.findMany({
      where: {
        restaurantId, source: { in: ["ecommerce", "toteat-import"] }, createdAt: { gte: start, lte: end }, status: { not: "CANCELLED" },
        OR: [{ paymentStatus: "paid" }, { paymentMethod: { notIn: ["webpay", "flow", "mercadopago"] } }],
      },
      select: { id: true, total: true, deliveryFee: true, discount: true, createdAt: true, items: true, paymentMethod: true, orderType: true, channel: true, customerEmail: true, customerPhone: true, customerName: true },
    }),
  ]);

  // Pedidos online espejados al POS: el canal sale del pedido original (tienda o tomador de pedidos).
  const espejo = new Set(pos.filter((o) => o.externalId?.startsWith("oo-")).map((o) => o.externalId.slice(3)));
  const faltan = [...espejo].filter((id) => !online.some((o) => o.id === id));
  const canalOnline = new Map<string, string>(online.map((o) => [o.id, o.channel]));
  if (faltan.length) {
    for (const o of await prisma.onlineOrder.findMany({ where: { id: { in: faltan } }, select: { id: true, channel: true } })) canalOnline.set(o.id, o.channel);
  }

  const out: Venta[] = [];
  for (const o of pos) {
    const rp = o.rawPayload && typeof o.rawPayload === "object" && !Array.isArray(o.rawPayload) ? (o.rawPayload as Record<string, any>) : {};
    if (rp.brandOrigin) continue;
    const ooId = o.externalId?.startsWith("oo-") ? o.externalId.slice(3) : null;
    const mesa = !o.isDelivery && ((o.tableLabel && o.tableLabel.trim()) || o.saleType === "dine-in");
    const canal: Canal = o.provider === "ubereats" || o.provider === "pya" || o.provider === "pedidosya" ? "apps"
      : ooId || o.provider === "ecommerce" ? (canalOnline.get(ooId || "") === "manual" ? "ws" : "tienda")
      : mesa ? "mesa" : o.isDelivery ? "delivery" : "retiro";
    const created = o.createdAt.getTime();
    const cerrada = rp.posPayment?.at ? new Date(rp.posPayment.at).getTime() : NaN;
    const covers = Number(rp.mesa?.covers);
    out.push({
      id: o.id, t: created, ymd: chileYmd(o.createdAt), hora: chileHour(o.createdAt), canal,
      neto: Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - (o.tipAmount || 0)), propina: o.tipAmount || 0, descuento: o.discountAmount || 0,
      pago: canal === "apps" ? "En la app de delivery" : pagoDe(String(rp.posPayment?.method || rp.webPayment?.method || "")),
      items: lineas(o.items), email: (o.customerEmail || "").trim().toLowerCase(), phone: o.customerPhone || "", nombre: (o.customerName || "").trim(),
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
      id: o.id, t: o.createdAt.getTime(), ymd: chileYmd(o.createdAt), hora: chileHour(o.createdAt), canal: o.channel === "manual" ? "ws" : "tienda",
      neto: Math.max(0, (o.total || 0) - (o.deliveryFee || 0)), propina: 0, descuento: o.discount || 0, pago: pagoDe(o.paymentMethod || ""),
      items: lineas(o.items), email: (o.customerEmail || "").trim().toLowerCase(), phone: o.customerPhone || "", nombre: (o.customerName || "").trim(), mesa: null,
      delivery: null,
    });
  }
  return out;
}

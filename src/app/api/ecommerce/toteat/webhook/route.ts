import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { extractOrders, mapToteatOrder } from "@/lib/ecommerce/posOrders";
import { notifyNewPosOrder } from "@/lib/ecommerce/notifyPosOrder";
import { parseEcommerceConfig, parseCentroPedidosConfig } from "@/lib/ecommerce/config";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { parseWaitMinutes } from "@/lib/ecommerce/scheduling";
import { mirrorOnlineOrderToCentro } from "@/lib/ecommerce/centroMirror";
import { programarDescuentoVenta, programarDescuentoVentaPorExternalId } from "@/lib/bodega/descontarVenta";
import { sendWhatsappTemplate, localNameFromVendor } from "@/lib/ecommerce/twilio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET → sonda de salud (Toteat/valida la URL con GET). */
export async function GET() {
  return new NextResponse("Webhook de pedidos activo (usa POST)\n", { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

function mask(t: string): string {
  if (!t) return "(vacío)";
  if (t.length <= 8) return t[0] + "***" + t[t.length - 1];
  return t.slice(0, 4) + "…" + t.slice(-4) + ` (${t.length})`;
}

/** Marca de origen a partir del vendorName que QuieroComer pone en Toteat:
 *  "QC-<nombre del local>" (+ sufijo "-Web"/"-App"). Ej: "QC-Haruna-Web" → "Haruna". */
function brandFromVendor(v: string | null | undefined): string | null {
  if (!v || !v.startsWith("QC-")) return null;
  const s = v.slice(3).replace(/-(Web|App)$/i, "").trim();
  return s || null;
}

/** Registra el intento (best-effort, nunca rompe la respuesta). */
async function log(row: {
  restaurantId: string | null; ok: boolean; reason: string; processed?: number;
  tokenPreview: string; tokenVia: string; headerKeys: string; method: string; ip: string; bodyPreview: string;
}) {
  try {
    await prisma.posWebhookLog.create({ data: { processed: 0, ...row } });
  } catch { /* noop */ }
}

/**
 * POST /api/ecommerce/toteat/webhook
 * Recibe los pedidos de Toteat de UN local, identificado por su token:
 *   - Header `x-webhook-token: <token>`  (preferido), o
 *   - Query `?token=<token>`             (fallback si Toteat no permite headers).
 * Registra cada intento en PosWebhookLog para diagnóstico.
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  const headerKeys = Array.from(req.headers.keys()).join(", ");
  const ip = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "";
  const bodyPreview = raw.slice(0, 600);

  // Toteat puede enviar el secreto de varias formas según el mecanismo:
  //  - Webhook oficial (/v3/webhooks-configuration): `Authorization: SECRET` y `x-api-key: SECRET`.
  //  - Post Hook con "Custom Headers": el header que definas (ej. `x-webhook-token`).
  //  - Fallback nuestro: `?token=` en la URL.
  // Aceptamos todas y resolvemos el local por cualquiera que calce (token es @unique).
  const stripPrefix = (v: string) => v.replace(/^(Bearer|Basic)\s+/i, "").trim();
  const sources: [string, string | null][] = [
    ["x-api-key", req.headers.get("x-api-key")],
    ["authorization", req.headers.get("authorization")],
    ["x-webhook-token", req.headers.get("x-webhook-token")],
    ["query", req.nextUrl.searchParams.get("token")],
  ];
  const candidates: { via: string; val: string }[] = [];
  for (const [via, raw] of sources) {
    if (!raw) continue;
    const t = raw.trim();
    if (t) candidates.push({ via, val: t });
    const b = stripPrefix(t);
    if (b && b !== t) candidates.push({ via, val: b });
  }
  const tokenVia = candidates[0]?.via ?? "none";
  const base = { tokenPreview: candidates.length ? mask(candidates[0].val) : "(vacío)", tokenVia, headerKeys, method: "POST", ip, bodyPreview };

  if (!candidates.length) {
    await log({ restaurantId: null, ok: false, reason: "sin_token", ...base });
    return NextResponse.json({ error: "Missing token" }, { status: 401 });
  }

  const restaurant = await prisma.restaurant.findFirst({ where: { toteatWebhookSecret: { in: candidates.map((c) => c.val) } }, select: { id: true, name: true, ownerId: true, centroPedidosConfig: true, ecommerceStoreConfig: true } });
  if (!restaurant) {
    await log({ restaurantId: null, ok: false, reason: "token_no_reconocido", ...base });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const restaurantId = restaurant.id;
  // Diccionario ID de mesa Toteat → nombre visible (autoadministrable en Config → Integración Toteat).
  const tableMap = parseCentroPedidosConfig(restaurant.centroPedidosConfig).toteatTableMap || null;
  const storeCfgTT = parseStoreConfig(restaurant.ecommerceStoreConfig);

  let payload: unknown;
  try { payload = JSON.parse(raw || "null"); } catch {
    await log({ restaurantId, ok: false, reason: "json_invalido", ...base });
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const orders = extractOrders(payload);
  if (!orders.length) {
    await log({ restaurantId, ok: true, reason: "sin_pedidos_en_payload", ...base });
    return NextResponse.json({ ok: true, processed: 0 });
  }

  let processed = 0;
  const nuevos: { id: string; externalId: string; customerName: string; customerPhone: string; orderReference: string; vendorName: string; trackingToken: string; total: number; isDelivery: boolean }[] = [];

  // Marcas HERMANAS (mismo dueño) cuyos pedidos ESTE local prepara (fulfillmentRestaurantId
  // === este local). Sirve para la CUENTA TOTEAT COMPARTIDA: p.ej. Haruna comparte el Toteat
  // de Hand Roll; sus pedidos QC-Haruna llegan por este webhook (token de Hand Roll) pero el
  // OnlineOrder vive bajo Haruna. Se carga perezosamente (solo si hace falta) y una sola vez.
  let siblingsCache: { id: string; name: string }[] | null = null;
  const getSiblings = async () => {
    if (siblingsCache) return siblingsCache;
    const rows = restaurant.ownerId
      ? await prisma.restaurant.findMany({ where: { ownerId: restaurant.ownerId, id: { not: restaurantId } }, select: { id: true, name: true, ecommerceStoreConfig: true } })
      : [];
    siblingsCache = rows
      .filter((s) => parseStoreConfig(s.ecommerceStoreConfig).fulfillmentRestaurantId === restaurantId)
      .map((s) => ({ id: s.id, name: (s.name || "").trim() }));
    return siblingsCache;
  };

  for (const ord of orders) {
    const m = mapToteatOrder(ord, { tableMap });
    if (!m) continue;

    // MATCH-AND-MERGE: si este pedido de Toteat NACIÓ en QuieroComer, NO se duplica:
    // se trae el PAGO real de Toteat al pedido nativo del POS, conservando lo operativo
    // (repartidor, etapa, tracking). Emparejamos por (1) toteatOrderId, o (2) fallback
    // por orderReference == orderNumber, porque al enviar mandamos orderReference=orderNumber
    // y la respuesta de creación de Toteat no siempre devuelve el id para guardar toteatOrderId.
    const isQcOrigin = (m.vendorName || "").startsWith("QC-");
    const originSelect = { id: true, total: true, status: true, paymentStatus: true, createdAt: true, scheduledReleasedAt: true } as const;
    let origin: { id: string; total: number | null; status: string; paymentStatus: string; createdAt: Date; scheduledReleasedAt: Date | null } | null = null;
    if (m.externalId) {
      origin = await prisma.onlineOrder.findFirst({ where: { restaurantId, toteatOrderId: m.externalId }, select: originSelect });
    }
    if (!origin && isQcOrigin && m.orderReference && /^\d+$/.test(m.orderReference)) {
      const orderNum = Number(m.orderReference);
      // Por defecto el pedido es de ESTE local. Pero si la marca del vendorName
      // ("QC-<marca>") NO es este local sino una marca hermana que este local prepara
      // (cuenta Toteat compartida), buscamos el OnlineOrder bajo ESA hermana. Esto además
      // evita confundir, p.ej., el #82 de Haruna con un #82 propio de Hand Roll.
      const brand = brandFromVendor(m.vendorName);
      let lookupRestId = restaurantId;
      if (brand && brand !== (restaurant.name || "").trim()) {
        const sib = (await getSiblings()).find((s) => s.name === brand);
        if (sib) lookupRestId = sib.id;
      }
      origin = await prisma.onlineOrder.findFirst({ where: { restaurantId: lookupRestId, orderNumber: orderNum }, select: originSelect });
    }
    if (origin) {
      // Backfill del id de Toteat para emparejar directo en los próximos webhooks.
      if (m.externalId) await prisma.onlineOrder.updateMany({ where: { id: origin.id, toteatOrderId: null }, data: { toteatOrderId: m.externalId } }).catch(() => {});
      // El PosOrder nativo "oo-<id>" puede NO existir: en modo POS/Toteat el mirror no
      // espeja (deja el pedido "a Toteat"), pero acá SÍ queremos verlo en el board.
      // Lo creamos con force (idempotente: si ya existe, no hace nada). Sin esto el
      // updateMany de abajo tocaba 0 filas y el pedido ecommerce nunca entraba al POS.
      // GUARDA: solo si el pedido es RECIENTE (≤6h desde creación o liberación
      // programada) y NO está terminado — así Toteat no puede re-inyectar pedidos
      // viejos ya resueltos al re-enviar su webhook (Webhook Global reenvía por
      // cualquier actividad). Si el PosOrder ya existe, el updateMany de abajo igual
      // sincroniza el pago aunque acá no se cree.
      const refTime = (origin.scheduledReleasedAt ?? origin.createdAt).getTime();
      const fresh = Date.now() - refTime < 6 * 60 * 60 * 1000;
      const terminal = origin.status === "DONE" || origin.status === "CANCELLED";
      if (fresh && !terminal) {
        await mirrorOnlineOrderToCentro(origin.id, "web", { force: true }).catch(() => {});
      }
      // Sincroniza el PAGO siempre; y si Toteat ANULÓ el pedido, lo marca cancelado
      // (sale del board). El resto del estado operativo (etapa, repartidor) NO se toca:
      // lo maneja QuieroComer / la app del repartidor.
      const canceled = m.posStatus === "canceled";
      const paid = !canceled && (m.paidAmount ?? 0) > 0 && (m.paidAmount ?? 0) >= (m.totalAmount ?? origin.total ?? 0);
      // PAGO: Toteat NO conoce el pago online (QuieroComer le envía el pedido sin la
      // info de pago → en Toteat figura con paidAmount=0). Por eso NUNCA degradamos un
      // pedido ya "paid" (pagado por Webpay/Flow/MP/TUU): solo UPGRADE unpaid→paid si el
      // local lo cobró en Toteat (pago contra entrega). Antes, un reenvío del Webhook
      // Global (p.ej. al ANULAR en Toteat un pedido pagado online) marcaba el pedido como
      // "unpaid", ocultando un cobro real que requiere reembolso.
      const nextPaymentStatus = origin.paymentStatus === "paid" ? "paid" : (paid ? "paid" : origin.paymentStatus);
      // MESA pagada por completo (en Toteat) → se cierra y sale del board (misma regla
      // que el cobro del POS QC). Solo mesas: retiro/delivery los cierra el local al entregar.
      const closeMesa = m.saleType === "dine-in" && paid;
      await prisma.posOrder.updateMany({
        where: { restaurantId, externalId: `oo-${origin.id}` },
        data: { paidAmount: m.paidAmount ?? 0, tipAmount: m.tipAmount ?? 0, changeAmount: m.changeAmount ?? 0, rawPayload: ord as any, ...(canceled ? { posStatus: "canceled" } : {}), ...(closeMesa ? { opsStage: "delivered", opsDeliveredAt: new Date() } : {}) },
      }).catch(() => {});
      await prisma.onlineOrder.updateMany({ where: { id: origin.id }, data: { paymentStatus: nextPaymentStatus, ...(canceled ? { status: "CANCELLED" } : closeMesa ? { status: "DONE" } : {}) } }).catch(() => {});
      // Bodega: si Toteat lo anuló, devuelve los insumos (idempotente; nunca bloquea).
      if (canceled) programarDescuentoVentaPorExternalId(`oo-${origin.id}`, restaurantId);
      processed++;
      continue; // ni duplicar ni notificar como nuevo
    }
    // Guard: QC-origin que no logramos emparejar → no crear duplicado (el nativo ya existe).
    if (isQcOrigin) { processed++; continue; }

    // MESA pagada por completo → se cierra (opsStage delivered) y sale del board.
    const nativePaid = m.posStatus !== "canceled" && (m.paidAmount ?? 0) > 0 && (m.paidAmount ?? 0) >= (m.totalAmount ?? 0);
    const closeNativeMesa = m.saleType === "dine-in" && nativePaid;
    const data = {
      posStatus: m.posStatus, saleType: m.saleType, isDelivery: m.isDelivery, tableLabel: m.tableLabel,
      customerName: m.customerName, customerPhone: m.customerPhone, addressLine: m.addressLine,
      totalAmount: m.totalAmount, paidAmount: m.paidAmount, tipAmount: m.tipAmount, changeAmount: m.changeAmount,
      deliveryFee: m.deliveryFee, discountAmount: m.discountAmount, currency: m.currency,
      vendorName: m.vendorName, orderReference: m.orderReference,
      items: m.items ?? undefined, rawPayload: ord as any, completedAt: m.completedAt,
      ...(closeNativeMesa ? { opsStage: "delivered", opsDeliveredAt: new Date() } : {}),
    };

    // Upsert atómico: evita la race condition donde dos webhooks simultáneos del
    // mismo pedido pasan el findUnique antes de que ninguno haya creado el registro.
    const trackingToken = crypto.randomBytes(20).toString("hex");
    // Tiempo prometido (solo delivery/retiro): config vigente al entrar el pedido. Solo al CREAR.
    const promisedTT = m.saleType === "dine-in" ? -1 : parseWaitMinutes(m.isDelivery ? storeCfgTT.waitTimeDelivery : storeCfgTT.waitTimePickup, -1);
    const upserted = await prisma.posOrder.upsert({
      where: { restaurantId_externalId: { restaurantId, externalId: m.externalId } },
      create: { restaurantId, externalId: m.externalId, provider: "toteat", trackingToken, ...(promisedTT > 0 ? { promisedMinutes: promisedTT } : {}), ...data },
      update: data,
      select: { id: true, trackingToken: true },
    });
    // Bodega: concilia el descuento por receta (nuevo, ítems cambiados o anulado). Idempotente.
    programarDescuentoVenta(upserted.id);
    // Si el trackingToken del resultado coincide con el que generamos, fue una creación.
    if (upserted.trackingToken === trackingToken) {
      nuevos.push({ id: upserted.id, externalId: m.externalId, customerName: m.customerName, customerPhone: m.customerPhone, orderReference: m.orderReference || m.externalId, vendorName: m.vendorName || "", trackingToken, total: m.totalAmount, isDelivery: m.isDelivery });
    }
    processed++;
  }

  for (const n of nuevos) {
    void notifyNewPosOrder({ restaurantId, id: n.id, customerName: n.customerName, total: n.total, isDelivery: n.isDelivery }).catch(() => {});
  }

  // WhatsApp al cliente (Twilio) por cada pedido NUEVO, si el local lo tiene activo.
  if (nuevos.length) {
    void (async () => {
      try {
        const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { name: true, ecommerceConfig: true } });
        const twilio = parseEcommerceConfig(r?.ecommerceConfig).twilio;
        const enabled = !!(twilio?.enabled && twilio.accountSid && twilio.authToken && (twilio.from || twilio.messagingServiceSid) && twilio.contentSid);
        if (!enabled) return;
        const fallbackName = (r?.name || "").trim() || "el local";
        for (const n of nuevos) {
          if (!n.customerPhone?.trim()) continue;
          if (n.externalId.startsWith("TEST-")) continue; // no avisar en pedidos de prueba
          // El local que ve el cliente es la MARCA del pedido (una cuenta Toteat
          // puede recibir pedidos de varias marcas). Nunca el nombre del local técnico.
          const localName = localNameFromVendor(n.vendorName, fallbackName);
          await sendWhatsappTemplate(twilio!, n.customerPhone, {
            "1": n.orderReference || "",
            "2": localName,
            "3": n.customerName || "Cliente",
            "4": n.trackingToken, // sufijo del botón: https://quierocomer.com/track/{{4}}
          }).catch(() => ({ ok: false }));
        }
      } catch { /* noop */ }
    })();
  }

  try {
    await prisma.posWebhookLog.create({ data: { restaurantId, ok: true, reason: "ok", processed, ...base } });
  } catch { /* noop */ }

  return NextResponse.json({ ok: true, processed, created: nuevos.length });
}

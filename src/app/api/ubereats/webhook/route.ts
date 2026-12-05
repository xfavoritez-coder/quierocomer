// ═══════════════════════════════════════════════════════════
//  Webhook de Uber Eats (Orders API). Recibe los pedidos de Uber
//  Eats y los crea en el POS (Centro de pedidos), sin pasar por
//  Toteat.
//
//  Flujo: verifica firma HMAC → resuelve el local por storeId →
//  getOrder → crea PosOrder → (auto)acepta en Uber. Cancelaciones
//  marcan el PosOrder como anulado. Estado de reparto (en reparto /
//  entregado + repartidor/ETA): se mapea del detalle del pedido en
//  CADA evento (applyUberDeliveryState) → avanza opsStage + push al
//  cliente. Requiere delivery_status_webhooks ON en Uber (prod).
//
//  ⚠️ Requiere: env UBEREATS_CLIENT_ID / UBEREATS_CLIENT_SECRET (app
//  partner aprobada) y, por local, ecommerceConfig.ubereats.storeId.
//  La forma exacta del payload se confirma con el sandbox del partner.
// ═══════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { parseEcommerceConfig, parseCentroPedidosConfig } from "@/lib/ecommerce/config";
import { getUberOrder, acceptUberOrder, uberAppConfigured } from "@/lib/ubereats/client";
import { programarDescuentoVentaPorExternalId } from "@/lib/bodega/descontarVenta";
import { createPosOrderFromUberOrder, applyUberDeliveryState, uberPrepMinutes } from "@/lib/ubereats/ingest";
import { syncStoreMenu } from "@/lib/ubereats/menu";
import { getPlatformSetting, setPlatformSetting } from "@/lib/platformSettings";

// Captura de depuración: guarda el cuerpo crudo de los últimos webhooks de Uber en un
// PlatformSetting (ring buffer) para inspeccionar qué manda Uber (ej. al rechazar desde
// el Manager). Solo corre si el flag "ubereats_webhook_debug" === "1". Nunca rompe el webhook.
const WEBHOOK_LOG_MAX = 40;
async function captureUberWebhook(body: unknown): Promise<void> {
  try {
    if ((await getPlatformSetting("ubereats_webhook_debug")) !== "1") return;
    let arr: unknown[] = [];
    try { arr = JSON.parse((await getPlatformSetting("ubereats_webhook_log")) || "[]"); } catch { arr = []; }
    if (!Array.isArray(arr)) arr = [];
    arr.push({ at: new Date().toISOString(), body });
    if (arr.length > WEBHOOK_LOG_MAX) arr = arr.slice(-WEBHOOK_LOG_MAX);
    await setPlatformSetting("ubereats_webhook_log", JSON.stringify(arr));
  } catch { /* nunca afecta al webhook */ }
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function verifySignature(rawBody: string, signature: string | null): boolean {
  // Clave de firma del webhook configurada en el dashboard de Uber (Basic HMAC).
  // Dedicada (no el client secret de OAuth); fallback al client secret por compat.
  const secret = process.env.UBEREATS_WEBHOOK_SIGNING_KEY || process.env.UBEREATS_CLIENT_SECRET || "";
  if (!secret || !signature) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature.trim().toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

type J = Record<string, unknown>;
const obj = (v: unknown): J => (v && typeof v === "object" && !Array.isArray(v) ? (v as J) : {});
const str = (v: unknown): string => (v == null ? "" : String(v)).trim();

// Resuelve el restaurantId cuya config de Uber Eats tiene ese storeId.
async function restaurantForStore(storeId: string): Promise<string | null> {
  if (!storeId) return null;
  try {
    const r = await prisma.restaurant.findFirst({
      where: { ecommerceConfig: { path: ["ubereats", "storeId"], equals: storeId } },
      select: { id: true, ecommerceConfig: true },
    });
    if (r && parseEcommerceConfig(r.ecommerceConfig).ubereats?.enabled) return r.id;
  } catch { /* el filtro JSON puede no estar soportado en todas las versiones */ }
  return null;
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  const sig = req.headers.get("x-uber-signature");
  if (!verifySignature(raw, sig)) {
    return NextResponse.json({ error: "firma inválida" }, { status: 401 });
  }
  if (!uberAppConfigured()) return NextResponse.json({ ok: true, ignored: "app no configurada" }, { status: 200 });

  let body: J;
  try { body = JSON.parse(raw) as J; } catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  await captureUberWebhook(body);

  const eventType = str(body.event_type || body.type);
  const meta = obj(body.meta);

  // Uber pide reenviar el menú (store.menu_refresh_request): lo reconstruimos y
  // lo volvemos a subir. El id de la tienda viene en el evento (no hay orderId).
  if (/menu[._]refresh/i.test(eventType)) {
    const storeId = str(obj(body.store).id || meta.resource_id || body.store_id || obj(body.resource).store_id);
    const restaurantId = storeId ? await restaurantForStore(storeId) : null;
    if (restaurantId) await syncStoreMenu(restaurantId).catch((e) => console.error("[ubereats] menu refresh:", (e as Error).message));
    return NextResponse.json({ ok: true, menuRefresh: true, storeId, synced: !!restaurantId }, { status: 200 });
  }

  // Uber resolvió un fulfillment issue (ítem agotado/sustitución). Reconocemos el
  // evento (el POS ya refleja el pedido; el ajuste de ítems se hace vía updateUberOrderCart).
  if (/fulfillment[._]issue/i.test(eventType)) {
    return NextResponse.json({ ok: true, fulfillmentResolved: true, eventType }, { status: 200 });
  }

  // El id del pedido viene en order.id (y como fallback en meta.resource_id).
  const orderId = str(obj(body.order).id || meta.resource_id || body.resource_id || obj(body.resource).id);
  if (!orderId) return NextResponse.json({ ok: true, ignored: true, reason: "sin orderId" }, { status: 200 });

  try {
    if (/cancel|failure/i.test(eventType)) {
      // Cancelación → anular el PosOrder si existe (en cualquier local).
      await prisma.posOrder.updateMany({ where: { externalId: `ue-${orderId}` }, data: { posStatus: "canceled" } });
      programarDescuentoVentaPorExternalId(`ue-${orderId}`); // bodega: devuelve los insumos
      return NextResponse.json({ ok: true, canceled: true, orderId }, { status: 200 });
    }

    // El webhook no trae el store id; se obtiene del detalle del pedido (getOrder
    // usa el token de la app, no depende de la tienda). De ahí se resuelve el local.
    // Si getOrder falla (transitorio), se propaga al catch → 5xx → Uber reintenta.
    const order = await getUberOrder(orderId);
    const st = obj(order.store);
    const storeId = str(st.id || st.store_id || st.merchant_store_id || order.store_id);
    const restaurantId = await restaurantForStore(storeId);
    // Tienda sin local mapeado: NO es un error nuestro → 200 (no reintentar).
    if (!restaurantId) return NextResponse.json({ ok: true, ignored: true, reason: "tienda sin local", storeId, orderId }, { status: 200 });

    // Inyección IDEMPOTENTE: crea el PosOrder solo si es nuevo (dedup por externalId).
    // En un reintento, devuelve el existente sin duplicar.
    const result = await createPosOrderFromUberOrder(restaurantId, order);

    // Auto-aceptar en Uber, de forma IDEMPOTENTE según current_state: si el pedido ya
    // está aceptado (p. ej. en un reintento tras aceptar OK pero fallar la respuesta),
    // no se re-acepta. Si la aceptación falla, se propaga → 5xx → Uber reintenta.
    const rr = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { centroPedidosConfig: true } });
    // Auto-aceptar configurable desde el POS (Centro de pedidos → Pedidos). Default: true.
    const autoAccept = parseCentroPedidosConfig(rr?.centroPedidosConfig).uberEatsAutoAccept !== false;
    const state = str(order.current_state).toUpperCase();
    // No re-aceptar si el pedido ya avanzó (aceptado/cancelado/denegado/entregado…).
    // Un evento de ESTADO DE REPARTO llega con el pedido ya aceptado → solo avanza stage.
    const FINAL = ["ACCEPTED", "CANCELLED", "DENIED", "DELIVERED", "FINISHED", "COMPLETED", "SUCCEEDED", "FAILED"];
    const alreadyFinal = FINAL.includes(state);
    if (autoAccept && !alreadyFinal) {
      await acceptUberOrder(orderId, await uberPrepMinutes(restaurantId));
    } else if (!autoAccept && result?.isNew && !alreadyFinal) {
      // Auto-aceptar apagado: el pedido queda "por aceptar" → el POS muestra Aceptar/Rechazar.
      // MERGE para no perder rawPayload.orderNotes (instrucciones del pedido) que puso el ingest.
      const cur = await prisma.posOrder.findUnique({ where: { id: result.posOrderId }, select: { rawPayload: true } });
      const prev = (cur?.rawPayload && typeof cur.rawPayload === "object" && !Array.isArray(cur.rawPayload)) ? { ...(cur.rawPayload as Record<string, unknown>) } : {};
      prev.uberPendingAccept = true;
      await prisma.posOrder.update({ where: { id: result.posOrderId }, data: { rawPayload: prev as object } }).catch(() => {});
    }

    // Estado de reparto (PROD): mapea current_state + deliveries[] → opsStage del POS
    // y avanza (en reparto / entregado) + guarda repartidor/ETA + sync/push al cliente.
    // Hoy los delivery_status_webhooks están off en pos_data (se activan en producción);
    // esto queda listo para funcionar solo al habilitarlos. No-op si no hay nada que avanzar.
    const delivery = await applyUberDeliveryState(restaurantId, order).catch((e) => {
      console.error("[ubereats] delivery-state:", (e as Error).message); return null;
    });

    return NextResponse.json({ ok: true, posOrderId: result?.posOrderId, isNew: result?.isNew, accepted: !alreadyFinal, deliveryStage: delivery?.opsStage }, { status: 200 });
  } catch (e) {
    // Fallo de procesamiento (getOrder/BD/accept): devolvemos 5xx para que Uber
    // REINTENTE (meta de inyección 99.9%). La creación es idempotente (externalId
    // único) → el reintento no duplica el pedido.
    console.error("[ubereats/webhook] processing_failed", JSON.stringify({ orderId, eventType, message: (e as Error)?.message }));
    return NextResponse.json({ ok: false, error: "processing_failed", orderId }, { status: 503 });
  }
}

// Verificación de dominio de Uber (algunas apps hacen GET al registrar el webhook).
export async function GET() {
  return NextResponse.json({ ok: true, service: "ubereats-webhook" });
}

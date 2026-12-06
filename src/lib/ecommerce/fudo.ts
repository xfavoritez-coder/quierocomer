// ═══════════════════════════════════════════════════════════
//  Fudo POS — envío de pedidos del Ecommerce (Integrations API).
//  Doc: https://dev.fu.do/integrations-api  ·  base prod: integrations.fu.do/fudo
//
//  Diferencias clave con Toteat (src/lib/ecommerce/toteat.ts):
//   • Auth OAuth: POST /auth con {clientId, clientSecret} → token Bearer que
//     dura 24 h (se cachea en memoria y se renueva). Además, cada request lleva
//     un header `Fudo-Integrator-Token` de partner (mismo para la plataforma).
//   • Los productos se referencian por su `id` NUMÉRICO de Fudo (de GET /products),
//     no por un código de texto. Los modificadores van como `subitems`
//     (productId + productGroupId).
//   • Solo admite `type`: "delivery" | "pickup" (no dine-in/mostrador).
//   • El feedback de estado llega por WEBHOOK firmado (HMAC-SHA256 con el
//     clientSecret) — ver verifyFudoSignature + /api/pos/fudo/webhook.
//
//  Este archivo es el ESQUELETO del cliente: auth + envío + catálogo + firma.
//  Pendiente de producción: token de partner real (soporte@fu.do) y el mapeo
//  Dish→product.id en la carta (análogo al toteat_code). Ver TODOs.
// ═══════════════════════════════════════════════════════════
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { FUDO_DEFAULT_API_URL, type FudoPosCreds } from "@/lib/ecommerce/config";
import type { PosOrder } from "@/lib/ecommerce/toteat";
import { syncOnlineOrderFromPos, STAGE_TO_STATUS } from "@/lib/ecommerce/syncOnlineFromPos";

// ── Tipos de ítem (propios de Fudo) ──────────────────────────────────────────

/** Línea de pedido para Fudo. `fudo_id` = id numérico del producto en Fudo
 *  (el "código producto POS externo" interpretado como número). Los modificadores
 *  viajan dentro de `comment` (Fudo los soporta como subitems productId+productGroupId,
 *  que aún no mapeamos). */
export interface FudoOrderItem {
  product_name: string; // informativo (Fudo usa el id); útil para errores/logs
  fudo_id?: number | null;
  quantity: number;
  unit_price: number;
  comment?: string | null;
}

export interface FudoResult {
  ok: boolean;
  fudo_id: string | null;
  message: string;
  raw?: unknown;
}

// ── Token cache (24 h) ───────────────────────────────────────────────────────
// Fudo emite un token que expira en 24 h. Cacheamos por clientId y renovamos con
// un margen de seguridad. En serverless el cache vive por instancia (best-effort):
// si se pierde, simplemente se pide un token nuevo. Las credenciales no expiran.
interface CachedToken { token: string; exp: number }
const tokenCache = new Map<string, CachedToken>();
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const TOKEN_MARGIN_MS = 5 * 60 * 1000; // renovar 5 min antes de expirar

function apiBase(creds: FudoPosCreds): string {
  return (creds.apiUrl || FUDO_DEFAULT_API_URL).replace(/\/$/, "");
}

/** Token de integrador (partner). Por local si está, si no el env global. */
function integratorToken(creds: FudoPosCreds): string {
  return (creds.integratorToken || process.env.FUDO_INTEGRATOR_TOKEN || "").trim();
}

/** Obtiene (o reusa del cache) el token Bearer de Fudo para estas credenciales. */
export async function getFudoToken(creds: FudoPosCreds): Promise<{ ok: boolean; token?: string; message?: string }> {
  const clientId = (creds.clientId || "").trim();
  const clientSecret = (creds.clientSecret || "").trim();
  if (!clientId || !clientSecret) return { ok: false, message: "Fudo no configurado (falta clientId/clientSecret)" };

  const cached = tokenCache.get(clientId);
  if (cached && cached.exp - TOKEN_MARGIN_MS > Date.now()) return { ok: true, token: cached.token };

  try {
    const res = await fetch(`${apiBase(creds)}/auth`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ clientId, clientSecret }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({} as Record<string, unknown>));
    const token = (data as { token?: string }).token;
    if (!res.ok || !token) {
      const msg = (data as { errors?: string }).errors || `HTTP ${res.status}`;
      return { ok: false, message: `Auth Fudo falló: ${msg}` };
    }
    tokenCache.set(clientId, { token, exp: Date.now() + TOKEN_TTL_MS });
    return { ok: true, token };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Error auth Fudo" };
  }
}

/** Headers de autenticación para los requests a Fudo (ambos tokens obligatorios). */
function authHeaders(token: string, creds: FudoPosCreds): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Accept: "application/json",
    "Fudo-External-App-Authorization": `Bearer ${token}`,
    "Fudo-Integrator-Token": integratorToken(creds),
  };
}

// ── Envío de pedido ──────────────────────────────────────────────────────────

/** Envía un pedido al POS Fudo. Devuelve el id del pedido en Fudo si tuvo éxito.
 *  La validación de que cada ítem tenga `fudo_id` se hace ANTES (dispatchOrderToPos),
 *  igual que con el toteat_code. */
export async function sendOrderToFudo(order: PosOrder, items: FudoOrderItem[], creds: FudoPosCreds): Promise<FudoResult> {
  if (!integratorToken(creds)) {
    return { ok: false, fudo_id: null, message: "Fudo sin token de integrador (Fudo-Integrator-Token / env FUDO_INTEGRATOR_TOKEN)" };
  }

  const auth = await getFudoToken(creds);
  if (!auth.ok || !auth.token) return { ok: false, fudo_id: null, message: auth.message || "Sin token Fudo" };

  const isDelivery = order.orderType === "DELIVERY";

  // Ítems → formato Fudo. unit_price ya incluye el valor de los modificadores
  // (se eligen junto al producto); el precio de la línea es ese unit_price.
  const fudoItems = items.map((it) => ({
    quantity: Math.max(1, it.quantity),
    price: Math.max(0, it.unit_price),
    product: { id: it.fudo_id as number },
    ...(it.comment?.trim() ? { comment: it.comment.trim().slice(0, 254) } : {}),
  }));

  // Cliente (name es obligatorio en Fudo; 1..90 chars).
  const customer: Record<string, unknown> = {
    name: (order.customerName || "Cliente").trim().slice(0, 90) || "Cliente",
  };
  if (order.customerPhone) customer.phone = order.customerPhone.replace(/\s+/g, "").slice(0, 90);

  const orderBody: Record<string, unknown> = {
    customer,
    externalId: order.externalRef || order.orderNumber, // id único global → correlación en el webhook
    items: fudoItems,
    type: isDelivery ? "delivery" : "pickup",
    typeOptions: isDelivery
      ? { ...(order.deliveryAddress ? { address: order.deliveryAddress } : {}) }
      : {},
  };

  // Comentario (origen + estado de pago), tope 254.
  const isPaid = order.paymentStatus === "paid" || ["flow", "webpay"].includes(order.paymentMethod);
  const origin = order.vendorName?.trim() || "QuieroComer";
  const commentParts = [origin, `Pedido ${order.orderNumber}`, isPaid ? "PAGADO" : "POR PAGAR"];
  if (order.notes) commentParts.push(order.notes);
  orderBody.comment = commentParts.join(" | ").slice(0, 254);

  // Descuento (cupón): Fudo acepta amount o percentage; usamos amount.
  if (order.discount > 0) orderBody.discounts = [{ amount: order.discount }];

  // Costo de despacho.
  if (isDelivery && order.deliveryFee > 0) orderBody.shippingCost = order.deliveryFee;

  // Pago: solo si el local mapeó el id del medio de pago en Fudo.
  if (typeof creds.paymentMethodId === "number") {
    orderBody.payment = { paymentMethod: { id: creds.paymentMethodId }, total: order.total };
  }

  try {
    const res = await fetch(`${apiBase(creds)}/orders`, {
      method: "POST",
      headers: authHeaders(auth.token, creds),
      body: JSON.stringify({ order: orderBody }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({} as Record<string, unknown>));

    if (res.ok) {
      const id = (data as { order?: { id?: number | string } }).order?.id;
      return { ok: true, fudo_id: id != null ? String(id) : null, message: "OK", raw: data };
    }
    // 400 → {errors:[{dataPointer, details}]}; 422 → {errors:{order:{...}}}.
    const errs = (data as { errors?: unknown }).errors;
    const msg = Array.isArray(errs) ? JSON.stringify(errs) : typeof errs === "object" ? JSON.stringify(errs) : `HTTP ${res.status}`;
    return { ok: false, fudo_id: null, message: msg.slice(0, 300), raw: data };
  } catch (err) {
    return { ok: false, fudo_id: null, message: err instanceof Error ? err.message : "Error Fudo" };
  }
}

// ── Catálogo (para mapear Dish→product.id y validar) ─────────────────────────

export interface FudoProduct {
  id: number;
  name: string;
  price: number;
  active: boolean;
  productCategoryId: number | null;
  productGroups?: Array<{ id: number; minQuantity: number; maxQuantity: number; productGroupProducts: Array<{ productId: number; name: string; price: number; maxQuantity: number }> }>;
}

/** GET /products — catálogo de Fudo (para construir/validar el mapeo de la carta). */
export async function fetchFudoProducts(creds: FudoPosCreds): Promise<{ ok: boolean; products: FudoProduct[]; message?: string }> {
  const auth = await getFudoToken(creds);
  if (!auth.ok || !auth.token) return { ok: false, products: [], message: auth.message };
  try {
    const res = await fetch(`${apiBase(creds)}/products`, { headers: authHeaders(auth.token, creds), signal: AbortSignal.timeout(15000) });
    const data = await res.json().catch(() => ({} as Record<string, unknown>));
    if (!res.ok) return { ok: false, products: [], message: `HTTP ${res.status}` };
    return { ok: true, products: ((data as { products?: FudoProduct[] }).products) ?? [] };
  } catch (err) {
    return { ok: false, products: [], message: err instanceof Error ? err.message : "Error Fudo" };
  }
}

/** GET /product-categories — categorías de Fudo. */
export async function fetchFudoProductCategories(creds: FudoPosCreds): Promise<{ ok: boolean; categories: Array<{ id: number; name: string; productCategoryId: number }>; message?: string }> {
  const auth = await getFudoToken(creds);
  if (!auth.ok || !auth.token) return { ok: false, categories: [], message: auth.message };
  try {
    const res = await fetch(`${apiBase(creds)}/product-categories`, { headers: authHeaders(auth.token, creds), signal: AbortSignal.timeout(15000) });
    const data = await res.json().catch(() => ({} as Record<string, unknown>));
    if (!res.ok) return { ok: false, categories: [], message: `HTTP ${res.status}` };
    return { ok: true, categories: ((data as { productCategories?: Array<{ id: number; name: string; productCategoryId: number }> }).productCategories) ?? [] };
  } catch (err) {
    return { ok: false, categories: [], message: err instanceof Error ? err.message : "Error Fudo" };
  }
}

// ── Webhooks ─────────────────────────────────────────────────────────────────

/** Eventos de webhook que Fudo puede notificar (solo para pedidos inyectados por API). */
export type FudoWebhookEvent =
  | "ORDER-REJECTED"
  | "ORDER-CONFIRMED"
  | "ORDER-READY-TO-DELIVER"
  | "ORDER-DELIVERY-SENT"
  | "ORDER-CLOSED";

/** Verifica la firma `fudo-signature` de un webhook: HMAC-SHA256 (hex) del body
 *  CRUDO (antes de parsear) firmado con el clientSecret. Comparación timing-safe. */
export function verifyFudoSignature(rawBody: string, signature: string | null | undefined, clientSecret: string): boolean {
  if (!signature || !clientSecret) return false;
  const expected = crypto.createHmac("sha256", clientSecret).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ── Aplicar el estado del webhook al pedido ──────────────────────────────────

/** Evento de Fudo → etapa operativa (opsStage) del pedido. ORDER-REJECTED se trata
 *  aparte (cancela). ORDER-CONFIRMED = aceptado/en preparación. */
const FUDO_EVENT_TO_STAGE: Record<string, string> = {
  "ORDER-CONFIRMED": "preparing",
  "ORDER-READY-TO-DELIVER": "ready",
  "ORDER-DELIVERY-SENT": "out_for_delivery",
  "ORDER-CLOSED": "delivered",
};
// Rango de las etapas para avanzar solo hacia adelante (webhooks fuera de orden no retroceden).
const STAGE_RANK: Record<string, number> = { preparing: 0, ready: 1, out_for_delivery: 2, delivered: 3 };
// Rango equivalente del status del OnlineOrder (STAGE_TO_STATUS invertido).
const STATUS_RANK: Record<string, number> = { PREPARING: 0, READY: 1, IN_DELIVERY: 2, DONE: 3 };

/** Aplica un evento de webhook de Fudo al pedido (OnlineOrder): avanza el estado que
 *  ve el cliente + push, o lo cancela (ORDER-REJECTED). Reusa syncOnlineOrderFromPos
 *  (mapea etapa→status, actualiza historial y manda el push). Best-effort, monotónico.
 *
 *  NO reembolsa: si Fudo rechaza un pedido ya pagado online, se marca CANCELLED y el
 *  local resuelve el reembolso a mano (igual criterio que el resto del flujo de rechazo). */
export async function applyFudoWebhookEvent(
  onlineOrderId: string,
  restaurantId: string,
  event: string,
): Promise<{ changed: boolean; status?: string }> {
  const cur = await prisma.onlineOrder.findUnique({ where: { id: onlineOrderId }, select: { status: true } });
  if (!cur) return { changed: false };
  // Estado terminal: no tocar.
  if (cur.status === "CANCELLED" || cur.status === "DONE") return { changed: false };

  if (event === "ORDER-REJECTED") {
    await syncOnlineOrderFromPos({
      restaurantId,
      externalId: `oo-${onlineOrderId}`,
      opsStage: "",
      posStatus: "canceled",
      rawPayload: { posCancel: { reason: "Rechazado en el POS (Fudo)" } },
    });
    return { changed: true, status: "CANCELLED" };
  }

  const stage = FUDO_EVENT_TO_STAGE[event];
  if (!stage) return { changed: false };

  // Monotónico: solo avanzar (no retroceder por un webhook fuera de orden).
  const curRank = STATUS_RANK[cur.status] ?? -1;
  if ((STAGE_RANK[stage] ?? -1) <= curRank) return { changed: false };

  await syncOnlineOrderFromPos({ restaurantId, externalId: `oo-${onlineOrderId}`, opsStage: stage, posStatus: null });
  return { changed: true, status: STAGE_TO_STATUS[stage] };
}

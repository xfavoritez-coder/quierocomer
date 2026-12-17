// ═══════════════════════════════════════════════════════════
//  Uber Direct — courier bajo demanda para el Ecommerce.
//  Credenciales por restaurante desde ecommerceConfig.uberDirect.
//  Flujo: OAuth (client_credentials) → crear entrega → webhooks de estado.
// ═══════════════════════════════════════════════════════════
import { randomUUID } from "crypto";
import { parseEcommerceConfig } from "@/lib/ecommerce/config";

const LOGIN_URL = "https://login.uber.com/oauth/v2/token";
const API_BASE = "https://api.uber.com/v1";

// Uber exige REUSAR el token OAuth, no pedir uno por request (si no, dispara
// alertas de "API abuse" y pueden restringir la cuenta). Caché en memoria del
// proceso por clientId; en Vercel dura lo que viva la lambda caliente.
const tokenCache = new Map<string, { token: string; exp: number }>();

export interface UberCreds {
  customerId?: string;
  clientId?: string;
  clientSecret?: string;
  signingKey?: string;
}

export function uberSettingsFor(restaurant: { ecommerceConfig?: unknown } | null): UberCreds {
  const u = parseEcommerceConfig(restaurant?.ecommerceConfig).uberDirect || {};
  return { customerId: u.customerId, clientId: u.clientId, clientSecret: u.clientSecret, signingKey: u.signingKey };
}

export function uberConfigured(creds: UberCreds): boolean {
  return !!(creds.customerId && creds.clientId && creds.clientSecret);
}

/** OAuth client_credentials → access token (cacheado y reusado hasta ~expirar). */
export async function uberToken(creds: UberCreds): Promise<string | null> {
  if (!creds.clientId || !creds.clientSecret) return null;
  const now = Date.now();
  const cached = tokenCache.get(creds.clientId);
  if (cached && cached.exp > now + 60_000) return cached.token; // margen de 60s antes de expirar
  try {
    const res = await fetch(LOGIN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        grant_type: "client_credentials",
        scope: "eats.deliveries",
      }).toString(),
    });
    const data = await res.json().catch(() => ({} as Record<string, unknown>));
    const token = (data as { access_token?: string }).access_token || null;
    if (token) {
      const ttl = typeof (data as { expires_in?: number }).expires_in === "number" ? (data as { expires_in: number }).expires_in : 2592000;
      tokenCache.set(creds.clientId, { token, exp: now + ttl * 1000 });
    }
    return token;
  } catch {
    return null;
  }
}

// ── Estado del courier normalizado a nuestro pedido ──────────
export type UberStatus = "pending" | "pickup" | "pickup_complete" | "dropoff" | "delivered" | "canceled" | "returned" | string;

export interface CourierInfo {
  deliveryId: string;
  status: UberStatus;
  trackingUrl: string | null;
  fee: number | null; // CLP
  eta: string | null; // ISO dropoff_eta (llega a casa del cliente)
  pickupEta: string | null; // ISO pickup_eta (llega al local)
  courierName: string | null;
  courierPhone: string | null;
  courierVehicle: string | null;
  courierImg: string | null;
  location: { lat: number; lng: number } | null;
  // Coordenadas que Uber geocodifica de las direcciones: sirven para el mapa del
  // seguimiento del cliente cuando el PosOrder no tiene lat/lng propios.
  dropoffLat: number | null; // destino (casa del cliente)
  dropoffLng: number | null;
  pickupLat: number | null; // local (origen del despacho)
  pickupLng: number | null;
  dropoffPin: string | null; // código que el cliente da al repartidor (respaldo)
  pickupPin: string | null; // código para entregar el pedido al repartidor en el local
  proofPhotoUrl: string | null; // data URI cuando entregó
  updatedAt: string;
}

/** Normaliza un teléfono a E.164 chileno (Uber lo exige). */
export function uberPhone(phone: string): string {
  const p = (phone || "").trim();
  if (!p) return "";
  if (p[0] === "+") return p;
  const digits = p.replace(/\D+/g, "");
  if (!digits) return "";
  if (digits.startsWith("56")) return "+" + digits;
  return "+56" + digits.replace(/^0+/, "");
}

/** Dirección estructurada (string JSON) que espera Uber Direct. */
export function uberAddress(street: string, city: string): string {
  return JSON.stringify({
    street_address: [street],
    city: city || "Santiago",
    state: "Región Metropolitana",
    zip_code: "",
    country: "CL",
  });
}

function firstStr(...vals: unknown[]): string | null {
  for (const v of vals) { if (typeof v === "string" && v.trim()) return v; }
  return null;
}

/** Extrae la info relevante del objeto delivery de Uber. */
export function parseDelivery(d: Record<string, unknown>, prev?: Partial<CourierInfo>): CourierInfo {
  const courier = (d.courier as Record<string, unknown>) || {};
  const loc = (courier.location as { lat?: number; lng?: number }) || {};
  const pickup = (d.pickup as Record<string, any>) || {};
  const dropoff = (d.dropoff as Record<string, any>) || {};
  const dropLoc = (dropoff.location as { lat?: number; lng?: number }) || {};
  const pickLoc = (pickup.location as { lat?: number; lng?: number }) || {};
  // El PIN del cliente (dropoff pincode) puede venir en varias rutas según el evento.
  const dropoffPin = firstStr(
    (d as any).verification_requirements?.pincode?.value,
    (d as any).dropoff_verification?.pincode?.value,
    dropoff?.verification?.pincode?.value,
    dropoff?.verification_requirements?.pincode?.value,
  );
  const pickupPin = firstStr(
    (d as any).pickup_verification?.pincode?.value,
    pickup?.verification?.pincode?.value,
    pickup?.verification_requirements?.pincode?.value,
  );
  return {
    deliveryId: String(d.id ?? prev?.deliveryId ?? ""),
    status: (d.status as string) ?? prev?.status ?? "pending",
    trackingUrl: (d.tracking_url as string) ?? prev?.trackingUrl ?? null,
    fee: typeof d.fee === "number" ? Math.round((d.fee as number) / 100) : prev?.fee ?? null, // Uber envía en centavos
    eta: (d.dropoff_eta as string) ?? prev?.eta ?? null,
    pickupEta: (d.pickup_eta as string) ?? prev?.pickupEta ?? null,
    courierName: (courier.name as string) ?? (courier.first_name as string) ?? prev?.courierName ?? null,
    courierPhone: (courier.phone_number as string) ?? ((courier.public_phone_info as any)?.formatted_phone_number as string) ?? prev?.courierPhone ?? null,
    courierVehicle: (courier.vehicle_type as string) ?? prev?.courierVehicle ?? null,
    courierImg: (courier.img_href as string) ?? (courier.image_url as string) ?? prev?.courierImg ?? null,
    location: (loc.lat != null && loc.lng != null) ? { lat: loc.lat, lng: loc.lng } : prev?.location ?? null,
    dropoffLat: typeof dropLoc.lat === "number" ? dropLoc.lat : prev?.dropoffLat ?? null,
    dropoffLng: typeof dropLoc.lng === "number" ? dropLoc.lng : prev?.dropoffLng ?? null,
    pickupLat: typeof pickLoc.lat === "number" ? pickLoc.lat : prev?.pickupLat ?? null,
    pickupLng: typeof pickLoc.lng === "number" ? pickLoc.lng : prev?.pickupLng ?? null,
    dropoffPin: dropoffPin ?? prev?.dropoffPin ?? null,
    pickupPin: pickupPin ?? prev?.pickupPin ?? null,
    proofPhotoUrl: prev?.proofPhotoUrl ?? null,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Mapea el estado de Uber a un status de pedido nuestro.
 * - pickup_complete / dropoff → IN_DELIVERY (repartidor en camino al cliente)
 * - delivered → DONE
 * Los demás (pending/pickup) no cambian el status del pedido.
 */
export function uberStatusToOrder(status: UberStatus): "IN_DELIVERY" | "DONE" | null {
  if (status === "delivered") return "DONE";
  if (status === "pickup_complete" || status === "dropoff") return "IN_DELIVERY";
  return null;
}

export interface CreateDeliveryParams {
  pickupName: string;
  pickupAddress: string;
  pickupPhone: string;
  pickupLat?: number | null;
  pickupLng?: number | null;
  pickupCity?: string | null;
  dropoffName: string;
  dropoffAddress: string;
  dropoffPhone: string;
  dropoffLat?: number | null;
  dropoffLng?: number | null;
  dropoffCity?: string | null;
  dropoffNotes?: string | null;
  pickupNotes?: string | null; // instrucciones para el courier al retirar (nº local, piso, etc.)
  // price = precio UNITARIO del ítem en CLP (para reembolsos parciales). La suma de
  // price×quantity debe cuadrar con manifestTotalValue. size = tamaño t-shirt de Uber.
  manifestItems: { name: string; quantity: number; price?: number; size?: "small" | "medium" | "large" | "xlarge" }[];
  manifestTotalValue: number; // CLP (valor total del pedido, para reembolso completo)
  externalId: string; // id interno del pedido (no visible al courier)
  manifestReference?: string; // nº de pedido VISIBLE al courier/local (default: externalId)
  externalStoreId?: string; // id del local → Uber mapea la tienda (siempre el mismo por local)
  deliverableAction?: "deliverable_action_meet_at_door" | "deliverable_action_leave_at_door";
  undeliverableAction?: "return" | "leave_at_door" | "discard"; // qué hacer si no se puede entregar
  idempotencyKey?: string; // estable por intento de entrega (reusar en reintentos 5XX)
  pickupVerifyPicture?: boolean; // exigir foto al retirar en el local
  quoteId?: string | null; // fija el precio cotizado (del delivery_quote), opcional
}

export interface CreateDeliveryResult {
  ok: boolean;
  delivery?: CourierInfo;
  error?: string;
  raw?: unknown;
}

/**
 * Arma los manifest_items con precio UNITARIO, pero solo si la suma (precio×cant.)
 * cuadra con el valor total del pedido. Si no cuadra (p. ej. el total incluye el
 * despacho, o el ítem guarda el total de línea), manda los ítems SIN precio para no
 * provocar descuadres de reembolso. `unit` es el precio por unidad en CLP.
 */
export function buildManifestItems(
  raw: { name: string; quantity: number; unit?: number | null }[],
  totalValue: number,
): { name: string; quantity: number; price?: number }[] {
  const sum = raw.reduce((s, it) => s + (it.unit && it.unit > 0 ? Math.round(it.unit) * Math.max(1, it.quantity) : NaN), 0);
  const reconciles = Number.isFinite(sum) && Math.abs(sum - Math.round(totalValue)) <= raw.length; // tolerancia de redondeo
  return raw.map((it) => ({
    name: it.name,
    quantity: Math.max(1, it.quantity),
    ...(reconciles && it.unit && it.unit > 0 ? { price: Math.round(it.unit) } : {}),
  }));
}

/** Crea una entrega en Uber Direct. */
export async function uberCreateDelivery(creds: UberCreds, params: CreateDeliveryParams): Promise<CreateDeliveryResult> {
  if (!uberConfigured(creds)) return { ok: false, error: "Uber Direct no configurado" };
  const token = await uberToken(creds);
  if (!token) return { ok: false, error: "No se pudo autenticar con Uber" };

  const pickupCity = params.pickupCity || "Santiago";
  const dropoffCity = params.dropoffCity || pickupCity;
  const body: Record<string, unknown> = {
    pickup_name: params.pickupName,
    pickup_address: uberAddress(params.pickupAddress, pickupCity), // dirección estructurada (JSON)
    pickup_phone_number: uberPhone(params.pickupPhone),
    dropoff_name: params.dropoffName,
    dropoff_address: uberAddress(params.dropoffAddress, dropoffCity),
    dropoff_phone_number: uberPhone(params.dropoffPhone),
    manifest_items: params.manifestItems.map((it) => ({
      name: it.name.slice(0, 60),
      quantity: it.quantity,
      size: it.size || "small",
      // CLP no tiene decimales → precio en pesos, no ×100. Solo si es un unitario válido (>0).
      ...(typeof it.price === "number" && it.price > 0 ? { price: Math.round(it.price) } : {}),
    })),
    // CLP no tiene decimales → se envía el monto en su unidad mínima (peso), no ×100.
    manifest_total_value: Math.max(1, Math.round(params.manifestTotalValue)),
    external_id: params.externalId,
    manifest_reference: (params.manifestReference || params.externalId).slice(0, 40), // visible al courier
    idempotency_key: params.idempotencyKey || randomUUID(), // evita entregas duplicadas en reintentos
    deliverable_action: params.deliverableAction || "deliverable_action_meet_at_door",
    undeliverable_action: params.undeliverableAction || "return", // por defecto: devolver al local
    pickup_ready_dt: new Date().toISOString(),
    ...(params.quoteId ? { quote_id: params.quoteId } : {}),
    // Verificación en la entrega: PIN de 4 dígitos (respaldo del cliente) + foto.
    dropoff_verification: { pincode: { enabled: true }, picture: true },
    ...(params.pickupVerifyPicture ? { pickup_verification: { picture: true } } : {}),
    ...(params.externalStoreId ? { external_store_id: params.externalStoreId } : {}),
    ...(params.pickupLat != null && params.pickupLng != null ? { pickup_latitude: params.pickupLat, pickup_longitude: params.pickupLng } : {}),
    ...(params.pickupNotes ? { pickup_notes: params.pickupNotes.slice(0, 280) } : {}),
    ...(params.dropoffNotes ? { dropoff_notes: params.dropoffNotes.slice(0, 280) } : {}),
    ...(params.dropoffLat != null && params.dropoffLng != null ? { dropoff_latitude: params.dropoffLat, dropoff_longitude: params.dropoffLng } : {}),
  };

  try {
    const res = await fetch(`${API_BASE}/customers/${creds.customerId}/deliveries`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({} as Record<string, unknown>));
    if (!res.ok || !(data as { id?: string }).id) {
      const msg = (data as { message?: string; code?: string }).message || (data as { code?: string }).code || `HTTP ${res.status}`;
      return { ok: false, error: msg, raw: data };
    }
    return { ok: true, delivery: parseDelivery(data as Record<string, unknown>), raw: data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Error Uber" };
  }
}

export interface QuoteParams {
  pickupAddress: string; pickupCity?: string | null; pickupLat?: number | null; pickupLng?: number | null;
  dropoffAddress: string; dropoffCity?: string | null; dropoffLat?: number | null; dropoffLng?: number | null;
}
export interface QuoteResult { ok: boolean; fee?: number; durationMin?: number | null; quoteId?: string | null; error?: string; raw?: unknown }

/** Traduce el error de cotización de Uber a un mensaje claro para el cliente. */
export function uberQuoteErrorEs(raw?: string | null): string {
  const m = (raw || "").toLowerCase();
  if (m.includes("deliverable area") || m.includes("undeliverable") || m.includes("not in a deliver") || m.includes("out of range") || m.includes("too far")) return "No llegamos a esa dirección";
  if (m.includes("address") && (m.includes("invalid") || m.includes("not found") || m.includes("could not") || m.includes("resolve"))) return "No pudimos validar esa dirección, revísala";
  return "No pudimos cotizar el despacho a esa dirección";
}

/**
 * Cotiza una entrega en Uber Direct (sin crearla). Devuelve el costo actual que
 * cobraría Uber (en CLP). Útil para calcular el despacho al vuelo en el checkout.
 */
export async function uberCreateQuote(creds: UberCreds, params: QuoteParams): Promise<QuoteResult> {
  if (!uberConfigured(creds)) return { ok: false, error: "Uber Direct no configurado" };
  const token = await uberToken(creds);
  if (!token) return { ok: false, error: "No se pudo autenticar con Uber" };

  const pickupCity = params.pickupCity || "Santiago";
  const dropoffCity = params.dropoffCity || pickupCity;
  const body: Record<string, unknown> = {
    pickup_address: uberAddress(params.pickupAddress, pickupCity),
    dropoff_address: uberAddress(params.dropoffAddress, dropoffCity),
    ...(params.pickupLat != null && params.pickupLng != null ? { pickup_latitude: params.pickupLat, pickup_longitude: params.pickupLng } : {}),
    ...(params.dropoffLat != null && params.dropoffLng != null ? { dropoff_latitude: params.dropoffLat, dropoff_longitude: params.dropoffLng } : {}),
  };

  try {
    const res = await fetch(`${API_BASE}/customers/${creds.customerId}/delivery_quotes`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({} as Record<string, unknown>));
    const fee = (data as { fee?: number }).fee;
    if (!res.ok || typeof fee !== "number") {
      const msg = (data as { message?: string; code?: string }).message || (data as { code?: string }).code || `HTTP ${res.status}`;
      return { ok: false, error: msg, raw: data };
    }
    // CLP: Uber envía el fee ×100 (como centavos), igual que en las entregas.
    const durRaw = (data as { duration?: number }).duration;
    const quoteId = (data as { id?: string }).id ?? null;
    return { ok: true, fee: Math.round(fee / 100), durationMin: typeof durRaw === "number" ? durRaw : null, quoteId, raw: data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Error Uber" };
  }
}

/** Consulta una entrega. */
export async function uberGetDelivery(creds: UberCreds, deliveryId: string): Promise<CreateDeliveryResult> {
  const token = await uberToken(creds);
  if (!token) return { ok: false, error: "No se pudo autenticar con Uber" };
  try {
    const res = await fetch(`${API_BASE}/customers/${creds.customerId}/deliveries/${deliveryId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json().catch(() => ({} as Record<string, unknown>));
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}`, raw: data };
    return { ok: true, delivery: parseDelivery(data as Record<string, unknown>), raw: data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Error Uber" };
  }
}

/** Cancela una entrega. `reason` es opcional (si se envía, Uber lo registra para análisis). */
export async function uberCancelDelivery(creds: UberCreds, deliveryId: string, reason?: string): Promise<{ ok: boolean; error?: string }> {
  const token = await uberToken(creds);
  if (!token) return { ok: false, error: "No se pudo autenticar con Uber" };
  try {
    const res = await fetch(`${API_BASE}/customers/${creds.customerId}/deliveries/${deliveryId}/cancel`, {
      method: "POST",
      headers: reason ? { "Content-Type": "application/json", Authorization: `Bearer ${token}` } : { Authorization: `Bearer ${token}` },
      ...(reason ? { body: JSON.stringify({ cancellation_reason: reason }) } : {}),
    });
    return { ok: res.ok, error: res.ok ? undefined : `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Error Uber" };
  }
}

/** Foto de prueba de entrega (base64 → data URI). Best-effort. */
/**
 * Foto CRUDA de la entrega (solo la imagen, sin la tarjeta "Proof of Delivery").
 * Se lee de `dropoff.verification.picture.image_url` del GET de la entrega y se
 * descarga a un data URI para que quede persistente (la URL de Uber expira).
 */
export async function uberDeliveryPhoto(creds: UberCreds, deliveryId: string): Promise<string | null> {
  const token = await uberToken(creds);
  if (!token) return null;
  try {
    const res = await fetch(`${API_BASE}/customers/${creds.customerId}/deliveries/${deliveryId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({} as Record<string, unknown>));
    const dropoff = (data.dropoff as Record<string, any>) || {};
    const pic = dropoff?.verification?.picture;
    const url = firstStr(pic?.image_url, pic?.url, typeof pic === "string" ? pic : null);
    if (!url) return null;
    const img = await fetch(url);
    if (!img.ok) return null;
    const buf = Buffer.from(await img.arrayBuffer());
    const ct = img.headers.get("content-type") || "image/jpeg";
    return `data:${ct};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function uberProofOfDelivery(creds: UberCreds, deliveryId: string): Promise<string | null> {
  const token = await uberToken(creds);
  if (!token) return null;
  try {
    const res = await fetch(`${API_BASE}/customers/${creds.customerId}/deliveries/${deliveryId}/proof-of-delivery`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ waypoint: "dropoff", type: "picture" }),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => ({} as Record<string, unknown>));
    const b64 = (data as { document?: string }).document;
    return b64 ? `data:image/jpeg;base64,${b64}` : null;
  } catch {
    return null;
  }
}

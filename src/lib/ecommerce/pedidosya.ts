// ═══════════════════════════════════════════════════════════
//  Cliente de PedidosYa Courier (envíos por API). Portado del
//  PHP de deliveryhandroll (pya_*.php). Auth = token crudo en el
//  header Authorization (NO bearer). Base courier-api.pedidosya.com.
// ═══════════════════════════════════════════════════════════

import { prisma } from "@/lib/prisma";

export interface PyaCreds {
  apiToken: string;
  base: string;
  isTest: boolean;
  webhookSecret: string;
  store: { name: string; phone: string; address: string; city?: string; lat?: number | null; lng?: number | null };
}

const DEFAULT_BASE = "https://courier-api.pedidosya.com";

/** Lee las credenciales de PedidosYa del ecommerceConfig del local. */
export function pyaSettingsFor(restaurant: { ecommerceConfig?: unknown; name?: string | null; address?: string | null; phone?: string | null; whatsapp?: string | null } | null): PyaCreds {
  const cfg = (restaurant?.ecommerceConfig && typeof restaurant.ecommerceConfig === "object" ? (restaurant.ecommerceConfig as any) : {}) || {};
  const p = cfg.pedidosya || {};
  const s = p.store || {};
  return {
    apiToken: (p.apiToken || "").toString(),
    base: (p.base || DEFAULT_BASE).toString().replace(/\/$/, ""),
    isTest: p.isTest === true,
    webhookSecret: (p.webhookSecret || "").toString(),
    store: {
      name: (s.name || restaurant?.name || "").toString(),
      phone: (s.phone || restaurant?.phone || restaurant?.whatsapp || "").toString(),
      address: (s.address || restaurant?.address || "").toString(),
      city: s.city ? String(s.city) : undefined,
      lat: s.lat != null ? Number(s.lat) : null,
      lng: s.lng != null ? Number(s.lng) : null,
    },
  };
}

export function pyaConfigured(creds: PyaCreds): boolean {
  return !!creds.apiToken && !!creds.store.address && !!creds.store.phone;
}

export interface PyaCourier {
  provider: "pya";
  deliveryId: string; // shippingId
  status: string;
  trackingUrl: string | null;
  confirmationCode: string | null;
  fee: number | null;
  courierName: string | null;
  courierPhone: string | null;
  courierPhoto?: string | null;
  courierVehicle?: string | null;
  pickupEta?: string | null;  // ETA al local (retiro)
  dropoffEta?: string | null; // ETA al cliente
  pin?: string | null;        // PIN de 4 dígitos que el cliente da al repartidor
  proofPhotoUrl?: string | null; // foto de prueba de entrega (data URI), tras entregar
  location: { lat: number; lng: number } | null;
  updatedAt: string;
}

function pyaVehicleLabel(t: string): string {
  const m: Record<string, string> = { bike: "Bici", bicycle: "Bici", motorbike: "Moto", motorcycle: "Moto", motorcycle_scooter: "Moto", scooter: "Scooter", car: "Auto", walking: "A pie", walk: "A pie" };
  const k = t.toLowerCase();
  return m[k] || (t.charAt(0).toUpperCase() + t.slice(1));
}

/**
 * Refresca en vivo el repartidor de un envío PedidosYa consultando su API
 * (polling; PedidosYa NO empuja ubicación por webhook). Trae nombre/teléfono/foto
 * (GET /v3/shippings/{id}), ubicación + vehículo + ETAs (/tracking) y el PIN de
 * entrega (/proofOfDelivery/pin, 404 si aún no está). Portado de courier_status.php
 * y pya_pin.php del app viejo. Devuelve el courier mergeado sobre `prev`.
 */
export async function pyaRefreshCourier(creds: PyaCreds, shippingId: string, prev?: Partial<PyaCourier>): Promise<Partial<PyaCourier>> {
  const H = { Authorization: creds.apiToken, Accept: "application/json" } as Record<string, string>;
  const get = async (path: string): Promise<any> => {
    try {
      const res = await fetch(`${creds.base}/v3/shippings/${encodeURIComponent(shippingId)}${path}`, { headers: H, signal: AbortSignal.timeout(8000) });
      const j = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, body: j };
    } catch { return { ok: false, status: 0, body: {} }; }
  };
  const out: Partial<PyaCourier> = { ...prev, provider: "pya", deliveryId: shippingId, updatedAt: new Date().toISOString() };

  // 1) Detalle del envío → courier (nombre/teléfono/foto), estado, tracking url, fee.
  const ship = await get("");
  if (ship.ok) {
    const s = ship.body || {};
    const c = (s.courier || s.driver || {}) as any;
    const nm = `${c.name || ""} ${c.lastName || c.last_name || ""}`.trim();
    if (nm) out.courierName = nm;
    if (c.phone || c.phoneNumber) out.courierPhone = String(c.phone || c.phoneNumber);
    if (c.photo || c.image || c.picture) out.courierPhoto = String(c.photo || c.image || c.picture);
    if (s.status) out.status = String(s.status);
    if (s.shareLocationUrl || s.trackingUrl) out.trackingUrl = s.shareLocationUrl || s.trackingUrl;
    const fee = pyaExtractFee(s); if (fee != null) out.fee = fee;
  }

  // 2) Tracking → ubicación en vivo, nombre/vehículo, ETAs. Al completarse PedidosYa
  //    devuelve lat/lng=0 y "Order Completed" (placeholders) → no los pisamos.
  const trk = await get("/tracking");
  if (trk.ok) {
    const t = trk.body || {};
    const pos = t.courier || t.location || t;
    const la = Number(pos?.latitude ?? pos?.lat);
    const ln = Number(pos?.longitude ?? pos?.lng);
    if (Number.isFinite(la) && Number.isFinite(ln) && !(la === 0 && ln === 0)) out.location = { lat: la, lng: ln };
    const dn = String(t.deliveryName || "").trim();
    if (dn && dn.toLowerCase() !== "order completed") out.courierName = dn;
    const dt = String(t.deliveryTransport || "").trim();
    if (dt && dt.toLowerCase() !== "order completed") out.courierVehicle = pyaVehicleLabel(dt);
    out.pickupEta = t.estimatedPickUpTime ?? t.pickupEta ?? t.estimatedPickupTime ?? t.pickup?.eta ?? out.pickupEta ?? null;
    out.dropoffEta = t.estimatedDropOffTime ?? t.dropoffEta ?? t.estimatedDeliveryTime ?? t.dropoff?.eta ?? out.dropoffEta ?? null;
  }

  // 3) PIN de entrega (404 = aún no disponible: repartidor no asignado / no en camino).
  const pinRes = await get("/proofOfDelivery/pin");
  if (pinRes.ok && pinRes.body?.pin) out.pin = String(pinRes.body.pin).trim();

  // 4) Foto de PRUEBA DE ENTREGA (POD): solo tras entregar, y puede tardar un poco.
  //    GET /v3/shippings/{id}/proofOfDelivery → base64 (JPG) o {proofOfDelivery:...}.
  //    Se guarda como data URI una sola vez. Portado de pya_ensure_pod del app viejo.
  const delivered = /^(completed|delivered)$/i.test(String(out.status || ""));
  if (delivered && !out.proofPhotoUrl) {
    try {
      const res = await fetch(`${creds.base}/v3/shippings/${encodeURIComponent(shippingId)}/proofOfDelivery`, { headers: H, signal: AbortSignal.timeout(12000) });
      if (res.ok) {
        const txt = await res.text();
        let b64 = "";
        try { const j: any = JSON.parse(txt); b64 = String(j.proofOfDelivery ?? j.image ?? j.content ?? j.pod ?? ""); }
        catch { b64 = txt.replace(/^["'\s]+|["'\s]+$/g, ""); }
        const i = b64.indexOf("base64,");
        if (i >= 0) b64 = b64.slice(i + 7);
        if (b64 && b64.length > 200) out.proofPhotoUrl = `data:image/jpeg;base64,${b64}`;
      }
    } catch { /* la próxima consulta reintenta (la foto puede tardar tras COMPLETED) */ }
  }

  return out;
}

function waypoint(type: "PICK_UP" | "DROP_OFF", name: string, phone: string, address: string, city?: string, lat?: number | null, lng?: number | null, notes?: string) {
  // La API v3 espera `name` y `phone` DIRECTO en el waypoint (no bajo `contact`),
  // igual que el app viejo que funcionaba. Anidarlos en contact daba el error
  // "Validation errors for waypoint: Prop 'phone'/'name' must be set".
  const wp: any = { type, name, phone, addressStreet: address };
  if (city) wp.city = city;
  if (lat != null && lng != null) { wp.latitude = lat; wp.longitude = lng; }
  if (notes) wp.notes = notes;
  return wp;
}

export interface PyaCreateParams {
  referenceId: string;
  totalValue: number;
  description: string;
  dropoffName: string; dropoffPhone: string; dropoffAddress: string; dropoffCity?: string; dropoffLat?: number | null; dropoffLng?: number | null; dropoffNotes?: string;
}

/** Extrae el costo del envío (CLP) de la respuesta de PedidosYa. El valor real
 *  viene en route.pricing.total (v3); portado de pya_extract_fee del app viejo. */
function pyaExtractFee(resp: any): number | null {
  if (!resp || typeof resp !== "object") return null;
  const cands: unknown[] = [
    resp.route?.pricing?.total,
    resp.route?.pricing?.subTotal,
    resp.pricing?.total,
    resp.price?.total,
    resp.totalPrice,
    resp.deliveryPrice,
    resp.shippingPrice,
    resp.price,
    resp.cost,
    resp.amount,
    resp.fee,
  ];
  const offers = resp.deliveryOffers ?? resp.offers;
  if (Array.isArray(offers) && offers[0] && typeof offers[0] === "object") {
    cands.push(offers[0].pricing?.total, offers[0].price);
  }
  for (const v of cands) {
    const n = Number(v);
    if (v != null && Number.isFinite(n)) return Math.round(n);
  }
  return null;
}

/** POST /v3/shippings → crea el envío. */
export async function pyaCreateShipping(creds: PyaCreds, params: PyaCreateParams): Promise<{ ok: boolean; courier?: PyaCourier; error?: string }> {
  if (!pyaConfigured(creds)) return { ok: false, error: "PedidosYa no está configurado para este local" };
  const body = {
    referenceId: params.referenceId,
    isTest: creds.isTest,
    items: [{ value: Math.max(1, Math.round(params.totalValue || 0)), quantity: 1, weight: 0.5, volume: 1000, description: params.description.slice(0, 120) || "Pedido", type: "STANDARD" }],
    waypoints: [
      waypoint("PICK_UP", creds.store.name, creds.store.phone, creds.store.address, creds.store.city, creds.store.lat, creds.store.lng),
      // DROP_OFF: la API exige name/phone/city. Si el pedido no trae nombre/teléfono
      // del cliente, caemos a valores seguros (igual que el app viejo: name→"Cliente").
      waypoint("DROP_OFF", params.dropoffName || "Cliente", params.dropoffPhone || creds.store.phone, params.dropoffAddress || "", params.dropoffCity || creds.store.city, params.dropoffLat, params.dropoffLng, params.dropoffNotes),
    ],
  };
  try {
    const res = await fetch(`${creds.base}/v3/shippings`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: creds.apiToken },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: (data as any)?.message || `PedidosYa respondió ${res.status}` };
    const d = data as any;
    const id = String(d.id ?? d.shippingId ?? "");
    if (!id) return { ok: false, error: "PedidosYa no devolvió un id de envío" };
    return {
      ok: true,
      courier: {
        provider: "pya", deliveryId: id, status: String(d.status ?? "CONFIRMED"),
        trackingUrl: d.shareLocationUrl ?? d.trackingUrl ?? null, confirmationCode: d.confirmationCode ?? null,
        fee: pyaExtractFee(d), courierName: null, courierPhone: null, location: null, updatedAt: new Date().toISOString(),
      },
    };
  } catch (e: any) {
    return { ok: false, error: e?.message || "Error de conexión con PedidosYa" };
  }
}

/** POST /v3/shippings/{id}/cancel */
export async function pyaCancelShipping(creds: PyaCreds, shippingId: string, reason = "Cancelado por el local"): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${creds.base}/v3/shippings/${encodeURIComponent(shippingId)}/cancel`, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: creds.apiToken }, body: JSON.stringify({ reasonText: reason }),
    });
    if (res.ok || res.status === 404) return { ok: true };
    const data = await res.json().catch(() => ({}));
    return { ok: false, error: (data as any)?.message || `PedidosYa respondió ${res.status}` };
  } catch (e: any) {
    return { ok: false, error: e?.message || "Error de conexión" };
  }
}

/** Estado PedidosYa → etapa operativa del PosOrder. */
export function pyaStatusToOps(status: string): "out_for_delivery" | "delivered" | "canceled" | null {
  const s = (status || "").toUpperCase();
  if (s === "PICKED_UP" || s === "NEAR_DROPOFF") return "out_for_delivery";
  if (s === "COMPLETED" || s === "DELIVERED") return "delivered";
  if (s === "CANCELLED" || s === "CANCELED" || s === "EXPIRED") return "canceled";
  return null; // CONFIRMED | IN_PROGRESS | NEAR_PICKUP → sin cambio de etapa
}

/** Refresca el courier de un envío PedidosYa (polling) y lo PERSISTE en el
 *  PosOrder. `minAgeMs` evita reconsultar si el courier se refrescó hace poco
 *  (el mapa y el detalle pollean en paralelo). Devuelve el courier mergeado. */
export async function pyaRefreshAndPersist(
  order: { id: string; pyaShippingId: string | null; courier?: unknown; restaurant?: { ecommerceConfig?: unknown; name?: string | null; address?: string | null; phone?: string | null; whatsapp?: string | null } | null },
  opts?: { minAgeMs?: number },
): Promise<Partial<PyaCourier> | null> {
  if (!order.pyaShippingId) return null;
  const prev = (order.courier && typeof order.courier === "object" && !Array.isArray(order.courier)) ? (order.courier as Partial<PyaCourier>) : {};
  const minAge = opts?.minAgeMs ?? 0;
  if (minAge > 0 && prev.updatedAt) {
    const age = Date.now() - Date.parse(prev.updatedAt);
    if (Number.isFinite(age) && age >= 0 && age < minAge) return prev;
  }
  const creds = pyaSettingsFor(order.restaurant || null);
  if (!creds.apiToken) return prev;
  const merged = await pyaRefreshCourier(creds, order.pyaShippingId, prev);
  await prisma.posOrder.update({ where: { id: order.id }, data: { courier: merged as object } }).catch(() => { /* la próxima lectura reintenta */ });
  return merged;
}

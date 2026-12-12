"use client";
// Cuenta del cliente en la tienda (dueño, dic 2026): una sola consulta compartida por el saludo de arriba de la carta
// y el menú «Mi cuenta». Solo se pide si el cliente inició sesión (cookie qr_user_id), así que a quien entra sin
// cuenta no le cuesta nada; y se pide después de mostrar la carta.
import type { StoreProduct } from "@/lib/ecommerce/storefront-data";
import type { CartItem, CartItemOption } from "@/lib/ecommerce/cart-store";

export type ItemPedido = { name?: string; dishName?: string; product_id?: string; quantity: number; options?: CartItemOption[] };
export type UltimoPedido = { id: string; orderNumber: number | null; total: number; createdAt: string; orderType: string; items: ItemPedido[] };
export type CuponCliente = { codigo: string; pct: number; vence: string | null; origen: string };
export type DireccionCliente = { address: string; lat?: number | null; lng?: number | null; label?: string | null };
export type RegaloCumple = { codigo: string | null; tipo: "saludo" | "pct" | "regalo"; pct: number; texto: string; vence: string; usado: boolean };
export type CuentaLite = { user: { nombre: string | null; name: string | null; email: string; telefono?: string | null } | null; ultimo: UltimoPedido | null; cumple?: { esHoy: boolean; regalo: RegaloCumple | null } | null };
export type Cuenta = CuentaLite & {
  user: (CuentaLite["user"] & { birthDate: string | null; desde: string; telefono: string | null }) | null;
  pedidos: number; favoritos: number; cupones: CuponCliente[]; direcciones: DireccionCliente[]; correos?: boolean;
};

export const conSesion = () => { try { return /(?:^|;\s*)qr_user_id=/.test(document.cookie); } catch { return false; } };

// Copia en el navegador de la última respuesta (dueño, dic 2026: el saludo y las recomendaciones salían segundos
// después de la carta). Se muestra al tiro desde aquí y la consulta al servidor solo la refresca por detrás, sin
// frenar la página. Va amarrada al cliente con sesión (cookie qr_user_id): si cambia de cuenta o cierra sesión, no se usa.
const uidSesion = () => { try { return document.cookie.match(/(?:^|;\s*)qr_user_id=([^;]*)/)?.[1] || ""; } catch { return ""; } };
const CLAVE_GUARDADO = "qc-cuenta:";
export function guardado<T>(tipo: string, restaurantId: string): T | null {
  const u = uidSesion();
  if (!u) return null;
  try {
    const j = JSON.parse(localStorage.getItem(`${CLAVE_GUARDADO}${tipo}:${restaurantId}`) || "null");
    if (j && j.u === u && Date.now() - j.t < 30 * 864e5) return j.d as T;
  } catch {}
  return null;
}
function guardar(tipo: string, restaurantId: string, d: unknown) {
  const u = uidSesion();
  if (!u || !d) return;
  try { localStorage.setItem(`${CLAVE_GUARDADO}${tipo}:${restaurantId}`, JSON.stringify({ u, t: Date.now(), d })); } catch {}
}

const cacheLite = new Map<string, Promise<CuentaLite | null>>();
/** Saludo + último pedido (se comparte entre componentes de la misma página). */
export function cuentaLite(restaurantId: string): Promise<CuentaLite | null> {
  if (!conSesion()) return Promise.resolve(null);
  let p = cacheLite.get(restaurantId);
  if (!p) {
    p = fetch(`/api/ecommerce/mi-cuenta?restaurantId=${encodeURIComponent(restaurantId)}&lite=1`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((d) => { if (d?.user) guardar("lite", restaurantId, d); return d; });
    cacheLite.set(restaurantId, p);
  }
  return p;
}
export const olvidarCuenta = () => {
  cacheLite.clear(); cacheReco.clear();
  try { for (const k of Object.keys(localStorage)) if (k.startsWith(CLAVE_GUARDADO)) localStorage.removeItem(k); } catch {}
};

export function cuentaCompleta(restaurantId: string): Promise<Cuenta | null> {
  return fetch(`/api/ecommerce/mi-cuenta?restaurantId=${encodeURIComponent(restaurantId)}`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null)).catch(() => null);
}

/** Direcciones guardadas del cliente (para elegirlas al pedir delivery). Sin sesión no consulta nada. */
export function misDirecciones(restaurantId: string): Promise<DireccionCliente[]> {
  if (!conSesion()) return Promise.resolve([]);
  return fetch(`/api/ecommerce/mi-cuenta?restaurantId=${encodeURIComponent(restaurantId)}&dirs=1`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null)).then((j) => (Array.isArray(j?.direcciones) ? j.direcciones : [])).catch(() => []);
}

/** «Av. Italia 1234, Ñuñoa · Dpto/casa: 402» → { calle: "Av. Italia 1234, Ñuñoa", detalle: "402" } */
export function separarDireccion(s: string): { calle: string; detalle: string } {
  const i = s.indexOf(" · Dpto/casa: ");
  return i < 0 ? { calle: s.trim(), detalle: "" } : { calle: s.slice(0, i).trim(), detalle: s.slice(i + 14).trim() };
}

/**
 * «Repetir»: vuelve a poner un pedido en el carrito con los precios ACTUALES de la carta. Lo que ya no existe o
 * está agotado se omite. Devuelve cuántos productos se agregaron y cuántos no.
 */
export function reordenar(items: ItemPedido[], products: StoreProduct[], addItem: (i: CartItem) => void): { agregados: number; omitidos: number } {
  const byId = new Map(products.map((p) => [p.id, p]));
  let agregados = 0, omitidos = 0;
  for (const it of Array.isArray(items) ? items : []) {
    const prod = it.product_id ? byId.get(it.product_id) : undefined;
    if (!prod || prod.is_sold_out) { omitidos++; continue; }
    const options: CartItemOption[] = [];
    for (const op of (it.options ?? []) as CartItemOption[]) {
      const group = prod.option_groups.find((g) => g.id === op.group_id);
      const val = group?.values.find((v) => v.id === op.value_id);
      if (group && val) options.push({ group_id: group.id, group_name: group.name, value_id: val.id, value: val.name, price_delta: val.price_delta, toteat_modifier_code: val.toteat_modifier_code });
    }
    const base = prod.price;
    const unit = base + options.reduce((s, op) => s + (op.price_delta ?? 0), 0);
    addItem({ product_id: prod.id, name: prod.name, unit_price: unit, base_price: base, quantity: it.quantity || 1, image_url: prod.image_url, toteat_code: prod.toteat_code, options });
    agregados++;
  }
  return { agregados, omitidos };
}

/** «Furai roll, Gyozas y 2 más» */
export function resumenItems(items: ItemPedido[], max = 2): string {
  const ns = (Array.isArray(items) ? items : []).map((i) => (i.name || i.dishName || "").trim()).filter(Boolean);
  if (!ns.length) return "";
  return ns.length <= max ? ns.join(", ") : `${ns.slice(0, max).join(", ")} y ${ns.length - max} más`;
}

/** «hace 12 días» */
export function haceCuanto(iso: string): string {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  if (d <= 0) return "hoy";
  if (d === 1) return "ayer";
  if (d < 30) return `hace ${d} días`;
  const m = Math.round(d / 30);
  return m <= 1 ? "hace un mes" : `hace ${m} meses`;
}

// ── Etapa 2: recomendaciones y «Viste hace poco» ────────────────────────
export type Reco = { masPedidos: { id: string; nombre: string }[]; pedidos: string[]; gemelo: { ids: string[]; n: number } | null; populares: string[] };
export type ParaTi = { reco: Reco | null; favoritos: string[]; vistos: string[] };
const cacheReco = new Map<string, Promise<ParaTi | null>>();
/** Recomendaciones + favoritos + «Viste hace poco» guardado en la cuenta (una vez por visita y local, con sesión). */
export function paraTi(restaurantId: string): Promise<ParaTi | null> {
  if (!conSesion()) return Promise.resolve(null);
  let p = cacheReco.get(restaurantId);
  if (!p) {
    p = fetch(`/api/ecommerce/mi-cuenta?restaurantId=${encodeURIComponent(restaurantId)}&reco=1`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => (j ? { reco: j.reco ?? null, favoritos: Array.isArray(j.favoritos) ? j.favoritos : [], vistos: Array.isArray(j.vistos) ? j.vistos : [] } : null))
      .catch(() => null)
      .then((d) => { if (d) guardar("reco", restaurantId, d); return d; });
    cacheReco.set(restaurantId, p);
  }
  return p;
}
export const recomendaciones = (restaurantId: string): Promise<Reco | null> => paraTi(restaurantId).then((x) => x?.reco ?? null);

/** Guarda «Viste hace poco» de este local en la cuenta (solo con sesión; si falla, queda en el navegador igual). */
export function guardarVistosEnCuenta(restaurantId: string, ids: string[]) {
  if (!conSesion()) return;
  fetch("/api/ecommerce/mi-cuenta", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, vistos: ids.slice(0, 30) }), keepalive: true }).catch(() => {});
}

export type MasPedidos = { periodo: "hoy" | "semana" | null; ids: string[] };
const cacheMas = new Map<string, Promise<MasPedidos | null>>();
/** «Lo más pedido hoy» (público, cacheado en la CDN). */
export function masPedidos(restaurantId: string): Promise<MasPedidos | null> {
  let p = cacheMas.get(restaurantId);
  if (!p) {
    p = fetch(`/api/ecommerce/mas-pedidos?restaurantId=${encodeURIComponent(restaurantId)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    cacheMas.set(restaurantId, p);
  }
  return p;
}

// Platos que el cliente abrió, en este navegador (con o sin sesión). Una sola lista para todas las tiendas: cada
// tienda muestra solo los que están en su carta. Máximo 30, el más reciente primero.
const VISTOS = "qc-vistos";
export function anotarVisto(productId: string) {
  try {
    const xs: string[] = JSON.parse(localStorage.getItem(VISTOS) || "[]");
    localStorage.setItem(VISTOS, JSON.stringify([productId, ...xs.filter((x) => x !== productId)].slice(0, 30)));
  } catch {}
}
export function leerVistos(): string[] {
  try { const xs = JSON.parse(localStorage.getItem(VISTOS) || "[]"); return Array.isArray(xs) ? xs.filter((x) => typeof x === "string") : []; } catch { return []; }
}
export function borrarVistos(ids: string[]) {
  try { const quitar = new Set(ids); localStorage.setItem(VISTOS, JSON.stringify(leerVistos().filter((x) => !quitar.has(x)))); } catch {}
}
/** Junta lo del navegador (primero, es lo más reciente) con lo guardado en la cuenta, sin repetir. Máx. 30. */
export function juntarVistos(local: string[], cuenta: string[]): string[] {
  return [...new Set([...local, ...cuenta])].slice(0, 30);
}

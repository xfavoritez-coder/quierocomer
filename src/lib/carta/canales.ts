// Canales de venta de un producto (004 · Mi carta «Se ve en»).
// El Menú digital se guarda en Dish.ecommerceOnly (como siempre). El resto en ProductoCanal.
// Precio por canal: ProductoCanal.precio (vacío = precio base). Uber Eats sigue en Dish.uberEatsPrice.
// Las lecturas NUNCA rompen: si la tabla aún no existe (migración 04 sin correr), no ocultan nada ni cambian precios.
import { prisma } from "@/lib/prisma";

// «app» = la app móvil de la tienda (Restaurant.appEnabled). Su precio propio vive en Dish.appPrice y «Solo en la app»
// en Dish.appOnly (como siempre); ProductoCanal(canal "app") solo guarda si se ve en la app. Regla en visibleEnApp().
export const CANALES = ["menu", "tienda", "app", "whatsapp", "pos", "uber", "pedidosya"] as const;
export type Canal = (typeof CANALES)[number];
export const CANAL_LABEL: Record<Canal, string> = { menu: "Menú", tienda: "Tienda", app: "App", whatsapp: "WhatsApp", pos: "POS", uber: "Uber", pedidosya: "PedidosYa" };

/** ¿Se ve el producto en la App? (para lo que ya pasó los filtros de siempre: activo, no borrado, categoría visible y
 *  sin «Ocultar de pedidos online» = hideFromOrdering; en la app los «Solo en la app» = appOnly sí pasan).
 *  1. Si hay fila ProductoCanal «app», manda ella (visible true/false). La escribe Mi carta al tocar el chip App o
 *     al marcar «Solo en la app».
 *  2. Si no hay fila: lo de siempre, se ve si no está oculto en la tienda (fila «tienda» visible=false).
 *  Sin filas «app» el resultado es EXACTAMENTE el de antes de que existiera el canal App. */
export function visibleEnApp(filaApp: boolean | undefined, tiendaOculta: boolean): boolean {
  return filaApp !== undefined ? filaApp : !tiendaOculta;
}

/** Filas que deciden la App en el storefront: productos ocultos en la tienda y la fila «app» de cada producto.
 *  Nunca rompe: si la tabla no existe devuelve vacío (= todo como siempre). */
export async function filasApp(restaurantId: string): Promise<{ tiendaOcultos: Set<string>; app: Map<string, boolean> }> {
  try {
    const rows = await prisma.productoCanal.findMany({ where: { canal: { in: ["tienda", "app"] }, dish: { restaurantId } }, select: { dishId: true, canal: true, visible: true } });
    const tiendaOcultos = new Set<string>();
    const app = new Map<string, boolean>();
    for (const r of rows) {
      if (r.canal === "tienda" && !r.visible) tiendaOcultos.add(r.dishId);
      if (r.canal === "app") app.set(r.dishId, r.visible);
    }
    return { tiendaOcultos, app };
  } catch {
    return { tiendaOcultos: new Set(), app: new Map() };
  }
}

/** Ids de productos del local ocultos en ese canal (por ProductoCanal). */
export async function ocultosEnCanal(restaurantId: string, canal: Exclude<Canal, "menu">): Promise<Set<string>> {
  try {
    const rows = await prisma.productoCanal.findMany({ where: { canal, visible: false, dish: { restaurantId } }, select: { dishId: true } });
    return new Set(rows.map((r) => r.dishId));
  } catch {
    return new Set();
  }
}

/** Canales cuyo precio propio vive en ProductoCanal.precio. Uber Eats NO: usa Dish.uberEatsPrice (como siempre). */
export const CANALES_PRECIO = ["menu", "tienda", "whatsapp", "pos", "pedidosya"] as const;
export type CanalPrecio = (typeof CANALES_PRECIO)[number];

/** Precio propio de cada producto del local en ese canal (solo filas con precio). Vacío = todos usan el precio base.
 *  Nunca rompe: si la tabla no existe o la consulta falla, devuelve un Map vacío (= comportamiento de siempre). */
export async function preciosEnCanal(restaurantId: string, canal: CanalPrecio): Promise<Map<string, number>> {
  try {
    const rows = await prisma.productoCanal.findMany({ where: { canal, precio: { not: null }, dish: { restaurantId } }, select: { dishId: true, precio: true } });
    const m = new Map<string, number>();
    for (const r of rows) if (r.precio != null && Number.isFinite(r.precio) && r.precio > 0) m.set(r.dishId, r.precio);
    return m;
  } catch {
    return new Map();
  }
}

/** Precio regular de un producto en un canal: el propio del canal si hay, si no el precio base. */
export function precioRegular(dishId: string, precioBase: number, precios: Map<string, number> | Record<string, number> | null | undefined): number {
  if (!precios) return precioBase;
  const p = precios instanceof Map ? precios.get(dishId) : precios[dishId];
  return p != null && p > 0 ? p : precioBase;
}

/** Aplica el precio propio del canal a una lista de platos (carta QR, WhatsApp, carta imprimible).
 *  - price pasa a ser el precio del canal (los happy hours que se calculan sobre price quedan sobre él).
 *  - discountPrice (precio fijo de oferta) solo se mantiene si es menor que el precio del canal: gana el menor.
 *  Platos sin precio de canal quedan EXACTAMENTE iguales (mismo objeto). Sin precios → devuelve la misma lista. */
export function conPrecioCanal<T extends { id: string; price: number; discountPrice?: number | null }>(
  dishes: T[],
  precios: Map<string, number> | Record<string, number> | null | undefined,
): T[] {
  if (!precios || (precios instanceof Map ? precios.size === 0 : Object.keys(precios).length === 0)) return dishes;
  return dishes.map((d) => {
    const p = precios instanceof Map ? precios.get(d.id) : precios[d.id];
    if (p == null || !(p > 0)) return d;
    const dp = d.discountPrice;
    return { ...d, price: p, discountPrice: dp != null && dp > 0 && dp < p ? dp : null };
  });
}

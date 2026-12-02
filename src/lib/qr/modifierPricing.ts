/**
 * Presentación de precios de modificadores en la Carta QR (SOLO visual).
 *
 * Centraliza la lógica para que todos los temas (lista/feed/impact/premium/basic
 * vía DishDetail, y desktop vía CartaDesktop) se comporten igual sin duplicar
 * cálculos. No toca lógica comercial: no afecta ecommerce, pedidos online,
 * WhatsApp, carrito, checkout, POS ni integraciones.
 *
 * Toggle por grupo: ModifierTemplateGroup.showOptionFinalPrice (default false).
 * - OFF (actual): se muestra solo el recargo "+$X" de las opciones con costo extra.
 * - ON: se oculta el precio base del producto y cada opción muestra su precio
 *   FINAL = precio base del producto + recargo de la opción (sin prefijo "+",
 *   incluso cuando el recargo es 0).
 */

/** Formato monetario de la Carta QR (CLP, es-CL). Único punto de formateo. */
export const cartaMoney = (n: number): string => `$${Math.round(n).toLocaleString("es-CL")}`;

type AnyGroup = { showOptionFinalPrice?: boolean | null };

/** Grupos de modificadores (de todos los templates) de un plato, tolerante a la forma. */
function dishGroups(dish: unknown): AnyGroup[] {
  const templates = ((dish as { modifierTemplates?: unknown[] })?.modifierTemplates as
    | { groups?: AnyGroup[] | null }[]
    | undefined) || [];
  return templates.flatMap((t) => t?.groups || []);
}

/**
 * ¿La ficha del producto debe ocultar su precio base?
 * Sí cuando existe al menos un grupo con el toggle activado.
 */
export function dishHidesBasePrice(dish: unknown): boolean {
  return dishGroups(dish).some((g) => g?.showOptionFinalPrice === true);
}

/**
 * Precio base de referencia del producto para el cálculo del precio final:
 * lo que la carta considera "el precio del producto" (oferta si la hay).
 */
export function dishBasePrice(dish: unknown): number {
  const d = (dish as { price?: number; discountPrice?: number | null }) || {};
  return Number(d.discountPrice ?? d.price ?? 0);
}

/**
 * Etiqueta de precio a mostrar junto a una opción de modificador.
 * @param group           el grupo de la opción (para leer el toggle)
 * @param priceAdjustment recargo de la opción (ModifierTemplateOption.priceAdjustment)
 * @param basePrice       precio base del producto (dishBasePrice)
 * @returns { show, text } — show=false ⇒ no renderizar nada para esa opción.
 */
export function optionPriceLabel(
  group: AnyGroup,
  priceAdjustment: number,
  basePrice: number
): { show: boolean; text: string } {
  const adj = Number(priceAdjustment) || 0;
  if (group?.showOptionFinalPrice === true) {
    // Precio final, siempre visible, sin "+".
    return { show: true, text: cartaMoney(basePrice + adj) };
  }
  // Comportamiento actual: solo recargo, oculto si es 0.
  if (adj === 0) return { show: false, text: "" };
  return { show: true, text: `${adj > 0 ? "+" : "-"}${cartaMoney(Math.abs(adj))}` };
}

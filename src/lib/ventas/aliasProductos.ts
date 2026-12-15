/**
 * Nombres viejos de productos que ya se renombraron (dueño, dic 2026): el pedido guarda el nombre que tenía el producto
 * al venderse, así que una venta antigua con el nombre viejo saldría como otro producto en los reportes. Aquí se dice
 * a qué nombre de hoy corresponde, para que los reportes los sumen juntos. No se toca ningún pedido guardado.
 *
 * Solo nombres exactos y únicos (no se confunden con productos de otros locales).
 */
const ALIAS: Record<string, string> = {
  // Kojo Sushi: la oferta del martes se llamaba distinto en La Florida y Providencia; hoy es una sola en las 3 sucursales.
  "Martes de Suprema (40 piezas)": "🔥 Martes de Suprema",
  // Kojo Sushi Recoleta: el mismo plato estuvo un tiempo escrito con minúscula.
  "Champi furai": "Champi Furai",
};

/** El nombre con que se agrupa una venta en los reportes: sin espacios de más y con el nombre de hoy si se renombró. */
export function nombreVenta(nombre: string): string {
  const n = nombre.trim();
  return ALIAS[n] ?? n;
}

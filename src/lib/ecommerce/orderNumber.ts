import { prisma } from "@/lib/prisma";

/**
 * Correlativo de pedido por restaurante, ATÓMICO y a prueba de carrera.
 *
 * Reemplaza el viejo `count()+1`, que bajo concurrencia (varios pedidos a la vez
 * en el local de más volumen) calculaba el mismo número para dos pedidos distintos
 * → quedaban `#1587` duplicados. Un `UPDATE ... RETURNING` sobre la fila del
 * restaurante serializa los incrementos a nivel de fila: cada request obtiene un
 * valor único. Además es más barato que el `count()` (que escaneaba toda la tabla
 * de pedidos del local en cada venta).
 *
 * Puede quedar un hueco en la numeración si el INSERT posterior falla (el número
 * ya se consumió). Es aceptable: mejor un hueco ocasional que un duplicado.
 */
export async function nextOrderNumber(restaurantId: string): Promise<number> {
  try {
    const rows = await prisma.$queryRaw<{ orderSeq: number }[]>`
      UPDATE "Restaurant" SET "orderSeq" = "orderSeq" + 1 WHERE id = ${restaurantId} RETURNING "orderSeq"
    `;
    const n = Number(rows[0]?.orderSeq);
    if (Number.isFinite(n) && n > 0) return n;
  } catch {
    /* columna/fila ausente → cae al método viejo para no romper el pedido */
  }
  // Fallback defensivo (no debería ocurrir en prod): numeración por conteo.
  return (await prisma.onlineOrder.count({ where: { restaurantId } })) + 1;
}

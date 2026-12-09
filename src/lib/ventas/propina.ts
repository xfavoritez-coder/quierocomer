/**
 * Propina y venta (dueño, dic 2026: «recién tenía $2.120.000 de venta, actualicé y bajó a $2.115.315»).
 *
 * Hay dos formas en que un pedido del POS guarda la propina:
 *  - DENTRO del total (pedidos creados en el POS, la mayoría): totalAmount ya la incluye → la venta es total − propina.
 *  - FUERA del total (cobro en caja de pedidos de la tienda/QR, como Kojo y Horus, y Toteat): totalAmount es solo lo
 *    consumido y la propina se cobra aparte (lo pagado = total + propina). Restarla ahí descontaba la propina de la
 *    venta real: al cobrar una mesa con $4.710 de propina, la venta del día bajaba $4.710.
 * Se distingue por lo que se pagó: si lo cobrado cubre el total MÁS la propina, la propina estaba fuera.
 */
type ConPropina = { totalAmount?: number | null; tipAmount?: number | null; paidAmount?: number | null; rawPayload?: unknown };

/** Lo que hay que restarle al total para no contar la propina como venta (0 si la propina no está dentro del total). */
export function propinaRestable(o: ConPropina): number {
  const tip = o.tipAmount || 0;
  if (tip <= 0) return 0;
  const total = o.totalAmount || 0;
  const rp = o.rawPayload && typeof o.rawPayload === "object" ? (o.rawPayload as { posPayment?: { parts?: { amount?: number }[] } }) : null;
  const partes = Array.isArray(rp?.posPayment?.parts) ? rp!.posPayment!.parts!.reduce((s, p) => s + (Number(p?.amount) || 0), 0) : null;
  const pagado = partes != null && partes > 0 ? partes : (o.paidAmount || 0);
  return pagado >= total + tip / 2 ? 0 : tip;
}

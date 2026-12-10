// Inventario › Nota de crédito (dic 2026).
// Lo que se devuelve al proveedor con una nota de crédito SALE del stock: se registra como un retiro
// FIFO (igual que una merma) con motivo «devolucion», atado a la línea de la nota. Así editar o
// borrar la línea (o la nota completa) devuelve exactamente lo que se sacó, con la misma lógica
// de revertir que ya usan los movimientos.
import { aplicarEfecto, revertirEfecto } from "@/lib/bodega/movimientos";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tx = any;

export async function devolverLinea(tx: Tx, o: { bodegaId: string; restaurantId: string; insumoId: string; cantidad: number; compraLineaId: string; fecha: Date; nota?: string | null }) {
  const eff = await aplicarEfecto(tx, { insumoId: o.insumoId, tipo: "retiro", cantidad: o.cantidad, fecha: o.fecha });
  await tx.movimientoInsumo.create({
    data: { insumoId: o.insumoId, bodegaId: o.bodegaId, restaurantId: o.restaurantId, tipo: "retiro", motivo: "devolucion", nota: o.nota || "Nota de crédito",
      cantidad: eff.cantidadAplicada, costoUnitario: eff.costoUnitario, costoTotal: eff.costoTotal, fecha: o.fecha, detalle: { ...eff.detalle, compraLineaId: o.compraLineaId } },
  });
}

/** Revierte la devolución de una o varias líneas (vuelve el stock a los lotes de los que salió). */
export async function revertirDevoluciones(tx: Tx, compraLineaIds: string[]) {
  for (const id of compraLineaIds) {
    const movs = await tx.movimientoInsumo.findMany({ where: { motivo: "devolucion", detalle: { path: ["compraLineaId"], equals: id } } });
    for (const m of movs) {
      await revertirEfecto(tx, { insumoId: m.insumoId, tipo: m.tipo, cantidad: m.cantidad, costoUnitario: m.costoUnitario, detalle: m.detalle });
      await tx.movimientoInsumo.delete({ where: { id: m.id } });
    }
  }
}

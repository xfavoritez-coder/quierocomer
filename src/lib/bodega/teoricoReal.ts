// Teórico vs real (dic 2026): entre dos conteos físicos, cuánto salió de verdad de la bodega contra lo que
// debió usarse según las ventas y las recetas. Solo lee datos (no cambia stock).
//
// Por insumo contado en los dos conteos (sin las preparaciones, que el teórico abre en sus ingredientes):
//   Uso real   = contado al inicio + compras del período − devoluciones al proveedor − contado al final
//   Teórico    = ventas del período × recetas (consumoTeorico, todas las sucursales de la bodega)
//   Diferencia = uso real − mermas registradas − teórico   (positivo = se usó más de lo que explican ventas y mermas)
import { prisma } from "@/lib/prisma";
import { cargarContexto, consumoTeorico } from "@/lib/bodega/consumo";

export type FilaTR = {
  insumoId: string; nombre: string; unidad: string;
  inicio: number; compras: number; final: number; real: number; mermas: number; teorico: number;
  dif: number; valor: number; sinPrecio: boolean;
};
export type TeoricoReal = {
  desde: string; hasta: string; dias: number;
  filas: FilaTR[];
  total: { real: number; teorico: number; mermas: number; dif: number };
  sinVentas: boolean;
};

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export async function teoricoVsReal(restaurantId: string, conteoId: string): Promise<TeoricoReal | null> {
  const b = await prisma.conteo.findFirst({ where: { id: conteoId, restaurantId }, select: { fecha: true, lineas: { select: { insumoId: true, cantidad: true } } } });
  if (!b) return null;
  const a = await prisma.conteo.findFirst({
    where: { restaurantId, fecha: { lt: b.fecha } }, orderBy: { fecha: "desc" },
    select: { fecha: true, lineas: { select: { insumoId: true, cantidad: true } } },
  });
  if (!a) return null;
  const rest = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { bodegaId: true } });
  if (!rest?.bodegaId) return null;
  const bodegaId = rest.bodegaId;

  const ctx = await cargarContexto(bodegaId);
  const ini = new Map(a.lineas.map((l) => [l.insumoId, l.cantidad]));
  const ids = b.lineas.map((l) => l.insumoId).filter((id) => ini.has(id) && !ctx.insumoInfo.get(id)?.esPrep);
  if (!ids.length) return null;

  const ventana = { gt: a.fecha, lte: b.fecha };
  const [teo, lotes, movs] = await Promise.all([
    consumoTeorico(ctx, a.fecha, b.fecha, null),
    prisma.insumoLote.groupBy({ by: ["insumoId"], where: { insumoId: { in: ids }, compraLineaId: { not: null }, fecha: ventana }, _sum: { cantidadInicial: true } }),
    prisma.movimientoInsumo.groupBy({ by: ["insumoId", "motivo"], where: { bodegaId, insumoId: { in: ids }, tipo: "retiro", motivo: { in: ["merma", "devolucion"] }, fecha: ventana }, _sum: { cantidad: true } }),
  ]);
  const compras = new Map(lotes.map((l) => [l.insumoId, l._sum.cantidadInicial || 0]));
  const merma = new Map<string, number>(), devol = new Map<string, number>();
  for (const m of movs) (m.motivo === "merma" ? merma : devol).set(m.insumoId, m._sum.cantidad || 0);

  const fin = new Map(b.lineas.map((l) => [l.insumoId, l.cantidad]));
  const filas: FilaTR[] = ids.map((id) => {
    const info = ctx.insumoInfo.get(id)!;
    const inicio = ini.get(id) || 0, final = fin.get(id) || 0;
    const c = (compras.get(id) || 0) - (devol.get(id) || 0);
    const real = inicio + c - final;
    const mermas = merma.get(id) || 0;
    const teorico = teo.porInsumo.get(id)?.cantidad || 0;
    const dif = real - mermas - teorico;
    return { insumoId: id, nombre: info.nombre, unidad: info.unidadBase, inicio: r3(inicio), compras: r3(c), final: r3(final), real: r3(real),
      mermas: r3(mermas), teorico: r3(teorico), dif: r3(dif), valor: Math.round(dif * info.costo), sinPrecio: info.sinPrecio };
  }).filter((f) => Math.abs(f.real) > 1e-6 || Math.abs(f.teorico) > 1e-6 || Math.abs(f.mermas) > 1e-6)
    .sort((x, y) => y.valor - x.valor || y.dif - x.dif);

  const costo = (id: string) => ctx.insumoInfo.get(id)?.costo || 0;
  const total = filas.reduce((t, f) => ({
    real: t.real + f.real * costo(f.insumoId), teorico: t.teorico + f.teorico * costo(f.insumoId),
    mermas: t.mermas + f.mermas * costo(f.insumoId), dif: t.dif + Math.max(0, f.valor), // solo lo que falta (los sobrantes no lo compensan)
  }), { real: 0, teorico: 0, mermas: 0, dif: 0 });
  return {
    desde: a.fecha.toISOString(), hasta: b.fecha.toISOString(),
    dias: Math.max(1, Math.round((b.fecha.getTime() - a.fecha.getTime()) / 864e5)),
    filas, total: { real: Math.round(total.real), teorico: Math.round(total.teorico), mermas: Math.round(total.mermas), dif: Math.round(total.dif) },
    sinVentas: teo.pedidos === 0,
  };
}

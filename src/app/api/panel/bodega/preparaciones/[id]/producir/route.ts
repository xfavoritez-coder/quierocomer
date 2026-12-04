import { NextRequest, NextResponse } from "next/server";
import { runInTx } from "@/lib/prisma";
import { aplicarEfecto } from "@/lib/bodega/movimientos";
import { quienEs } from "@/lib/bodega/quien";
import { ErrorRecetas, bodegaDelLocal, errorRecetas } from "@/lib/bodega/recetasApi";
import { IVA, convertir } from "@/lib/bodega/recetas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/panel/bodega/preparaciones/[id]/producir → { restaurantId, tandas }
 * Igual que los movimientos de la bodega (aplicarEfecto + MovimientoInsumo):
 *  - cada ingrediente sale FIFO como retiro con motivo "produccion";
 *  - la preparación entra como ingreso con motivo "produccion" (un lote nuevo),
 *    al costo de lo que se consumió (con IVA, como los demás lotes).
 * Si un ingrediente no alcanza, sale lo que hay y lo que falta se costea a su último precio.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const restaurantId = (body?.restaurantId || "").toString();
  const g = await bodegaDelLocal(req, restaurantId);
  if ("res" in g) return g.res;
  const tandas = Number(body?.tandas);
  if (!Number.isFinite(tandas) || tandas <= 0 || tandas > 1000) return NextResponse.json({ error: "Cantidad de tandas inválida" }, { status: 400 });
  const registradoPor = await quienEs(req);

  try {
    const out = await runInTx(async (tx) => {
      const p = await tx.preparacion.findUnique({
        where: { id },
        select: {
          bodegaId: true, insumoId: true, rinde: true,
          insumo: { select: { nombre: true, unidadBase: true } },
          lineas: { select: { insumoId: true, cantidad: true, unidad: true, insumo: { select: { nombre: true, unidadBase: true, ultimoPrecio: true } } } },
        },
      });
      if (!p || p.bodegaId !== g.bodegaId) throw new ErrorRecetas("Preparación no encontrada", 404);
      if (!p.lineas.length) throw new ErrorRecetas("La preparación no tiene ingredientes");
      const fecha = new Date();
      const nota = `Producción · ${p.insumo.nombre} ×${tandas}`;
      let costo = 0;
      const faltantes: string[] = [];
      for (const l of p.lineas) {
        const q = convertir(l.cantidad * tandas, l.unidad, l.insumo.unidadBase);
        if (q == null) throw new ErrorRecetas(`La unidad de ${l.insumo.nombre} no calza con su stock`);
        if (q <= 0) continue;
        const eff = await aplicarEfecto(tx, { insumoId: l.insumoId, tipo: "retiro", cantidad: q, fecha });
        const falta = q - eff.cantidadAplicada;
        costo += eff.costoTotal + (falta > 1e-9 ? falta * (l.insumo.ultimoPrecio || 0) * IVA : 0);
        if (falta > 1e-9) faltantes.push(l.insumo.nombre);
        await tx.movimientoInsumo.create({
          data: {
            insumoId: l.insumoId, bodegaId: g.bodegaId, restaurantId, tipo: "retiro", motivo: "produccion", registradoPor, nota, fecha,
            cantidad: eff.cantidadAplicada, costoUnitario: eff.costoUnitario, costoTotal: eff.costoTotal,
            detalle: { ...eff.detalle, preparacionId: id, tandas, pedido: q },
          },
        });
      }
      const sale = p.rinde * tandas;
      const precioConIva = sale > 0 ? costo / sale : 0;
      const eff = await aplicarEfecto(tx, { insumoId: p.insumoId, tipo: "ingreso", cantidad: sale, precioConIva, fecha });
      await tx.movimientoInsumo.create({
        data: {
          insumoId: p.insumoId, bodegaId: g.bodegaId, restaurantId, tipo: "ingreso", motivo: "produccion", registradoPor, nota, fecha,
          cantidad: eff.cantidadAplicada, costoUnitario: eff.costoUnitario, costoTotal: eff.costoTotal,
          detalle: { ...eff.detalle, preparacionId: id, tandas },
        },
      });
      const ins = await tx.insumo.findUnique({ where: { id: p.insumoId }, select: { stockActual: true, unidadBase: true } });
      return { stockActual: ins?.stockActual ?? 0, producido: sale, faltantes };
    }, { timeout: 20000 });
    return NextResponse.json({ ok: true, ...out });
  } catch (e) {
    return errorRecetas(e, "panel/bodega/preparaciones/producir POST", "No se pudo producir");
  }
}

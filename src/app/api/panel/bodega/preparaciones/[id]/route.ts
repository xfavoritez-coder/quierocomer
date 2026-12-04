import { NextRequest, NextResponse } from "next/server";
import { prisma, runInTx } from "@/lib/prisma";
import { bodegaDelLocal, errorRecetas } from "@/lib/bodega/recetasApi";
import { guardarPreparacion, leerPreparacion, recalcularCostos } from "@/lib/bodega/preparaciones";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PUT /api/panel/bodega/preparaciones/[id] → { restaurantId, nombre, rinde, unidad, lineas } */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const g = await bodegaDelLocal(req, (body?.restaurantId || "").toString());
  if ("res" in g) return g.res;
  const d = leerPreparacion(body);
  if ("error" in d) return NextResponse.json({ error: d.error }, { status: 400 });
  try {
    await runInTx((tx) => guardarPreparacion(tx, g.bodegaId, id, d));
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    return errorRecetas(e, "panel/bodega/preparaciones PUT", "No se pudo guardar la preparación");
  }
}

/**
 * DELETE /api/panel/bodega/preparaciones/[id]?restaurantId=X
 * Borra la receta de la preparación y desactiva su insumo (el historial de stock queda).
 * No deja borrar si un plato u otra preparación la usa.
 */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const g = await bodegaDelLocal(req, req.nextUrl.searchParams.get("restaurantId") || "");
  if ("res" in g) return g.res;
  try {
    const p = await prisma.preparacion.findUnique({ where: { id }, select: { bodegaId: true, insumoId: true } });
    if (!p || p.bodegaId !== g.bodegaId) return NextResponse.json({ error: "Preparación no encontrada" }, { status: 404 });
    const [lineas, talCual, mods] = await Promise.all([
      prisma.recetaLinea.findMany({ where: { insumoId: p.insumoId, NOT: { preparacionId: id } }, take: 3, select: { receta: { select: { dish: { select: { name: true } } } }, preparacion: { select: { insumo: { select: { nombre: true } } } } } }),
      prisma.receta.count({ where: { insumoId: p.insumoId } }),
      prisma.recetaModificador.count({ where: { insumoId: p.insumoId } }),
    ]);
    if (lineas.length || talCual || mods) {
      const nombres = lineas.map((l) => l.receta?.dish.name || l.preparacion?.insumo.nombre).filter(Boolean);
      return NextResponse.json({ error: `Se usa en ${nombres.length ? nombres.join(", ") : "otra receta"}. Quítala de esas recetas primero.` }, { status: 409 });
    }
    await runInTx(async (tx) => {
      await tx.preparacion.delete({ where: { id } });
      await tx.insumo.update({ where: { id: p.insumoId }, data: { activo: false } });
      await recalcularCostos(tx, g.bodegaId);
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorRecetas(e, "panel/bodega/preparaciones DELETE", "No se pudo eliminar la preparación");
  }
}

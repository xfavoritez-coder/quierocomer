import { NextRequest, NextResponse } from "next/server";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { prisma, runInTx } from "@/lib/prisma";
import { recomputeStock, precioDeCompra } from "@/lib/bodega/movimientos";
import { devolverLinea, revertirDevoluciones } from "@/lib/bodega/notaCredito";
import { recalcularCostos } from "@/lib/bodega/preparaciones";
import { aUnidadBase } from "@/lib/bodega/recetas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) {
    return teamMemberCanAccess(panelId.slice(3), restaurantId);
  }
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

const INSUMO_SELECT = {
  id: true, nombre: true, categoria: true, unidadBase: true,
  ultimoPrecio: true, rendimiento: true, precioConRendimiento: true, familia: true,
  stockActual: true, fotoUrl: true, esCritico: true,
} as const;

/** Verifica auth y devuelve la línea (con su compra/lote) o un error. */
async function loadLinea(req: NextRequest, id: string, lineaId: string, restaurantId: string) {
  if (!restaurantId || !(await assertOwnership(req, restaurantId))) return { error: "No autorizado", status: 403 as const };
  const rest = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { bodegaId: true } });
  const linea = await prisma.compraLinea.findUnique({
    where: { id: lineaId },
    select: { id: true, compraId: true, insumoId: true, cantidad: true, unidad: true, compra: { select: { bodegaId: true, documentoTipo: true, fecha: true, restaurantId: true } }, insumo: { select: { unidadBase: true, contenidoPorUnidad: true, unidadContenido: true } } },
  });
  if (!linea || linea.compraId !== id) return { error: "Línea no encontrada", status: 404 as const };
  if (!rest?.bodegaId || linea.compra.bodegaId !== rest.bodegaId) return { error: "No autorizado", status: 403 as const };
  const lote = await prisma.insumoLote.findFirst({ where: { compraLineaId: lineaId } });
  return { linea, lote };
}

/** PATCH /api/panel/bodega/compras/[id]/lineas/[lineaId] — edita cantidad/precio de una línea. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; lineaId: string }> }) {
  const { id, lineaId } = await params;
  const body = await req.json().catch(() => null);
  const restaurantId = (body?.restaurantId || "").toString();
  const auth = await loadLinea(req, id, lineaId, restaurantId);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { linea, lote } = auth;

  const cantidad = Number(body?.cantidad);
  const precioUnitNeto = Number(body?.precioUnitNeto);
  const precioUnitConIva = body?.precioUnitConIva === "" || body?.precioUnitConIva == null ? Math.round(precioUnitNeto * 1.19) : Number(body.precioUnitConIva);
  if (!Number.isFinite(cantidad) || cantidad <= 0) return NextResponse.json({ error: "Cantidad inválida" }, { status: 400 });
  if (!Number.isFinite(precioUnitNeto) || precioUnitNeto < 0) return NextResponse.json({ error: "Precio inválido" }, { status: 400 });

  // Solo se puede editar si el lote no fue consumido (para no descuadrar el FIFO).
  if (lote && lote.cantidadRestante !== lote.cantidadInicial) {
    return NextResponse.json({ error: "No se puede editar: ya se consumió parte de este lote. Bórralo y créalo de nuevo." }, { status: 409 });
  }

  // Totales de la línea en pesos enteros (CLP). El precio unitario que escribió el usuario se guarda tal cual;
  // al comprar por presentación (p. ej. $2,98/g × 900 g) el total salía con decimales.
  const precioNeto = Math.round(precioUnitNeto * cantidad);
  const precioTotal = Math.round(precioUnitConIva * cantidad);
  const iva = precioTotal - precioNeto;
  const LSEL = { id: true, cantidad: true, unidad: true, precioNeto: true, iva: true, precioTotal: true, precioUnitario: true, insumo: { select: { id: true, nombre: true } } } as const;

  // La línea conserva su unidad (p. ej. "kg"); el lote y el stock van en unidad base.
  const unidadIngreso = (linea.unidad || linea.insumo?.unidadBase || "").toUpperCase();
  const insBase = { unidadBase: linea.insumo?.unidadBase || unidadIngreso, contenidoPorUnidad: linea.insumo?.contenidoPorUnidad, unidadContenido: linea.insumo?.unidadContenido };
  const cantidadBase = aUnidadBase(cantidad, unidadIngreso, insBase);
  if (cantidadBase == null || !(cantidadBase > 0)) return NextResponse.json({ error: "La unidad no es compatible con este insumo" }, { status: 400 });
  const ratio = cantidad / cantidadBase;
  const precioUnitarioBase = precioUnitNeto * ratio;
  const precioConIvaBase = precioUnitConIva * ratio;

  // Nota de crédito: se devuelve lo que se había sacado y se vuelve a sacar la cantidad nueva.
  if (linea.compra.documentoTipo === "nota_credito") {
    const ins = await runInTx(async (tx) => {
      await revertirDevoluciones(tx, [lineaId]);
      await tx.compraLinea.update({ where: { id: lineaId }, data: { cantidad: -cantidad, precioNeto: -precioNeto, iva: -iva, precioTotal: -precioTotal, precioUnitario: precioUnitNeto } });
      if (linea.insumoId) await devolverLinea(tx, { bodegaId: linea.compra.bodegaId!, restaurantId: linea.compra.restaurantId || restaurantId, insumoId: linea.insumoId, cantidad: cantidadBase, compraLineaId: lineaId, fecha: linea.compra.fecha });
      return linea.insumoId ? tx.insumo.findUnique({ where: { id: linea.insumoId }, select: INSUMO_SELECT }) : null;
    });
    const lineaAct = await prisma.compraLinea.findUnique({ where: { id: lineaId }, select: LSEL });
    return NextResponse.json({ linea: lineaAct, insumo: ins });
  }

  const insumo = await runInTx(async (tx) => {
    await tx.compraLinea.update({ where: { id: lineaId }, data: { cantidad, precioNeto, iva, precioTotal, precioUnitario: precioUnitNeto } });
    if (lote) await tx.insumoLote.update({ where: { id: lote.id }, data: { cantidadInicial: cantidadBase, cantidadRestante: cantidadBase, precioUnitario: precioConIvaBase } });
    const ins = await recomputeStock(tx, linea.insumoId!, await precioDeCompra(tx, linea.insumoId!, precioUnitarioBase));
    if (linea.compra.bodegaId) await recalcularCostos(tx, linea.compra.bodegaId); // preparaciones que lo usan
    return ins;
  });

  const lineaAct = await prisma.compraLinea.findUnique({ where: { id: lineaId }, select: { id: true, cantidad: true, unidad: true, precioNeto: true, iva: true, precioTotal: true, precioUnitario: true, insumo: { select: { id: true, nombre: true } } } });
  return NextResponse.json({ linea: lineaAct, insumo });
}

/** DELETE /api/panel/bodega/compras/[id]/lineas/[lineaId]?restaurantId=X — elimina la línea y revierte el stock. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string; lineaId: string }> }) {
  const { id, lineaId } = await params;
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  const auth = await loadLinea(req, id, lineaId, restaurantId);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const { linea, lote } = auth;

  const insumo = await runInTx(async (tx) => {
    // Borra el lote y recalcula stock = Σ lotes (lo ya consumido no vuelve).
    if (lote) await tx.insumoLote.delete({ where: { id: lote.id } });
    // Nota de crédito: lo devuelto vuelve al stock.
    if (linea.compra.documentoTipo === "nota_credito") await revertirDevoluciones(tx, [lineaId]);
    await tx.compraLinea.delete({ where: { id: lineaId } });
    return linea.insumoId ? recomputeStock(tx, linea.insumoId) : null;
  });

  return NextResponse.json({ ok: true, insumo });
}

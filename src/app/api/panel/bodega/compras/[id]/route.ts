import { NextRequest, NextResponse } from "next/server";
import { prisma, runInTx } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { recomputeStock } from "@/lib/bodega/movimientos";
import { revertirDevoluciones } from "@/lib/bodega/notaCredito";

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

const TIPOS = ["factura", "boleta", "nota_credito", "nota_entrega"];
const METODOS = ["transferencia", "efectivo", "debito", "webpay"];
const ESTADOS_PAGO = ["por_pagar", "pagada"];

const SELECT = {
  id: true, fecha: true, fechaSolicitud: true, proveedorId: true, proveedorNombre: true,
  documentoTipo: true, documentoFolio: true, totalDeclarado: true, metodoPago: true, estadoPago: true,
  comentarios: true, fotoUrl: true, fotoPagoUrl: true, _count: { select: { lineas: true } },
} as const;

/** GET /api/panel/bodega/compras/[id]?restaurantId=X — cabecera de la factura. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const rest = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { bodegaId: true } });
  const compra = await prisma.compra.findUnique({ where: { id }, select: { ...SELECT, bodegaId: true } });
  if (!compra || !rest?.bodegaId || compra.bodegaId !== rest.bodegaId) return NextResponse.json({ error: "Compra no encontrada" }, { status: 404 });
  return NextResponse.json({ compra });
}

/** PATCH /api/panel/bodega/compras/[id] — edita la cabecera de la factura. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const restaurantId = (body?.restaurantId || "").toString();
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const rest = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { bodegaId: true } });
  const compra = await prisma.compra.findUnique({ where: { id }, select: { bodegaId: true, documentoTipo: true, totalDeclarado: true, _count: { select: { lineas: true } } } });
  if (!compra || !rest?.bodegaId || compra.bodegaId !== rest.bodegaId) return NextResponse.json({ error: "Compra no encontrada" }, { status: 404 });

  const data: Record<string, any> = {};

  if (body.proveedorId !== undefined) {
    const prov = await prisma.proveedor.findUnique({ where: { id: String(body.proveedorId) }, select: { id: true, bodegaId: true, nombre: true } });
    if (!prov || prov.bodegaId !== rest.bodegaId) return NextResponse.json({ error: "Proveedor inválido" }, { status: 400 });
    data.proveedorId = prov.id; data.proveedorNombre = prov.nombre;
  }
  if (body.fechaEntrega !== undefined) {
    const f = body.fechaEntrega ? new Date(body.fechaEntrega) : null;
    if (!f || isNaN(f.getTime())) return NextResponse.json({ error: "Fecha de entrega inválida" }, { status: 400 });
    data.fecha = f;
  }
  if (body.fechaSolicitud !== undefined) {
    const f = body.fechaSolicitud ? new Date(body.fechaSolicitud) : null;
    data.fechaSolicitud = f && !isNaN(f.getTime()) ? f : null;
  }
  if (body.totalDeclarado !== undefined) {
    const t = body.totalDeclarado === "" || body.totalDeclarado == null ? NaN : Number(body.totalDeclarado);
    if (!Number.isFinite(t) || t < 0) return NextResponse.json({ error: "Total inválido" }, { status: 400 });
    data.totalDeclarado = t;
  }
  if (body.documentoTipo !== undefined) {
    if (!TIPOS.includes(String(body.documentoTipo))) return NextResponse.json({ error: "Tipo de documento inválido" }, { status: 400 });
    // Una nota de crédito resta stock y una compra lo suma: con insumos ya agregados no se cambia de una a otra.
    const eraNC = compra.documentoTipo === "nota_credito", esNC = body.documentoTipo === "nota_credito";
    if (eraNC !== esNC && compra._count.lineas > 0) return NextResponse.json({ error: eraNC ? "Esta nota de crédito ya tiene insumos. Quítalos antes de cambiar el tipo." : "Esta compra ya tiene insumos. Para una nota de crédito registra un documento nuevo." }, { status: 409 });
    data.documentoTipo = body.documentoTipo;
  }
  // Nota de crédito: el total se guarda en negativo para que reste en lo comprado y en lo por pagar.
  const tipoFinal = data.documentoTipo ?? compra.documentoTipo;
  const totalBase = data.totalDeclarado !== undefined ? data.totalDeclarado : compra.totalDeclarado;
  if (totalBase != null && (data.totalDeclarado !== undefined || data.documentoTipo !== undefined)) {
    data.totalDeclarado = tipoFinal === "nota_credito" ? -Math.abs(totalBase) : Math.abs(totalBase);
  }
  if (body.documentoFolio !== undefined) {
    const f = String(body.documentoFolio).trim();
    if (!f) return NextResponse.json({ error: "El número de documento es obligatorio" }, { status: 400 });
    data.documentoFolio = f;
  }
  if (body.metodoPago !== undefined) {
    if (!METODOS.includes(String(body.metodoPago))) return NextResponse.json({ error: "Método de pago inválido" }, { status: 400 });
    data.metodoPago = body.metodoPago;
  }
  if (body.estadoPago !== undefined) {
    if (!ESTADOS_PAGO.includes(String(body.estadoPago))) return NextResponse.json({ error: "Estado de pago inválido" }, { status: 400 });
    data.estadoPago = body.estadoPago;
  }
  if (body.comentarios !== undefined) data.comentarios = typeof body.comentarios === "string" && body.comentarios.trim() ? body.comentarios.trim() : null;
  if (body.fotoUrl !== undefined) data.fotoUrl = typeof body.fotoUrl === "string" && body.fotoUrl.trim() ? body.fotoUrl.trim() : null;
  if (body.fotoPagoUrl !== undefined) data.fotoPagoUrl = typeof body.fotoPagoUrl === "string" && body.fotoPagoUrl.trim() ? body.fotoPagoUrl.trim() : null;

  const updated = await prisma.compra.update({ where: { id }, data, select: SELECT });
  return NextResponse.json({ compra: updated });
}

/** DELETE /api/panel/bodega/compras/[id]?restaurantId=X — elimina la factura completa.
 *  Revierte el stock de todas sus líneas (borra sus lotes y recalcula stock = Σ lotes;
 *  lo ya consumido no vuelve), luego borra líneas y la compra. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const rest = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { bodegaId: true } });
  const compra = await prisma.compra.findUnique({ where: { id }, select: { bodegaId: true } });
  if (!compra || !rest?.bodegaId || compra.bodegaId !== rest.bodegaId) return NextResponse.json({ error: "Compra no encontrada" }, { status: 404 });

  const lineas = await prisma.compraLinea.findMany({ where: { compraId: id }, select: { id: true, insumoId: true } });
  const insumoIds = Array.from(new Set(lineas.map((l) => l.insumoId).filter((x): x is string => !!x)));

  await runInTx(async (tx) => {
    await tx.insumoLote.deleteMany({ where: { compraLineaId: { in: lineas.map((l) => l.id) } } });
    await revertirDevoluciones(tx, lineas.map((l) => l.id)); // nota de crédito: lo devuelto vuelve al stock
    await tx.compraLinea.deleteMany({ where: { compraId: id } });
    await tx.compra.delete({ where: { id } });
    for (const insumoId of insumoIds) await recomputeStock(tx, insumoId);
  });

  return NextResponse.json({ ok: true });
}

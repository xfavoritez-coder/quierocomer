import { NextRequest, NextResponse } from "next/server";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { prisma, runInTx } from "@/lib/prisma";
import { recomputeStock, precioDeCompra } from "@/lib/bodega/movimientos";
import { recalcularCostos } from "@/lib/bodega/preparaciones";
import { devolverLinea } from "@/lib/bodega/notaCredito";
import { aprenderAlias } from "@/lib/bodega/leerDocumento";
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

/** GET /api/panel/bodega/compras/[id]/lineas?restaurantId=X → líneas de la compra. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const rest = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { bodegaId: true } });
  const compra = await prisma.compra.findUnique({ where: { id }, select: { bodegaId: true } });
  if (!compra || !rest?.bodegaId || compra.bodegaId !== rest.bodegaId) return NextResponse.json({ error: "Compra no encontrada" }, { status: 404 });

  const lineas = await prisma.compraLinea.findMany({
    where: { compraId: id },
    select: { id: true, cantidad: true, unidad: true, precioNeto: true, iva: true, precioTotal: true, precioUnitario: true, insumo: { select: { id: true, nombre: true } } },
  });
  return NextResponse.json({ lineas });
}

/** POST /api/panel/bodega/compras/[id]/lineas → agrega un insumo a la compra.
 *  Suma el stock del insumo y actualiza su último precio. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const restaurantId = (body?.restaurantId || "").toString();
  const insumoId = (body?.insumoId || "").toString();
  const cantidad = Number(body?.cantidad);
  // Precios UNITARIOS: el total de la línea es cantidad × precio unitario.
  const precioUnitNeto = Number(body?.precioUnitNeto);
  const precioUnitConIva = body?.precioUnitConIva === "" || body?.precioUnitConIva == null ? Math.round(precioUnitNeto * 1.19) : Number(body.precioUnitConIva);

  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (!Number.isFinite(cantidad) || cantidad <= 0) return NextResponse.json({ error: "Cantidad inválida" }, { status: 400 });
  if (!Number.isFinite(precioUnitNeto) || precioUnitNeto < 0) return NextResponse.json({ error: "Precio inválido" }, { status: 400 });
  if (!Number.isFinite(precioUnitConIva) || precioUnitConIva < 0) return NextResponse.json({ error: "Precio inválido" }, { status: 400 });
  // Totales de la línea en pesos enteros (CLP). El precio unitario que escribió el usuario se guarda tal cual;
  // al comprar por presentación (p. ej. $2,98/g × 900 g) el total salía con decimales.
  const precioNeto = Math.round(precioUnitNeto * cantidad);
  const precioTotal = Math.round(precioUnitConIva * cantidad);
  const iva = precioTotal - precioNeto;

  const rest = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { bodegaId: true } });
  const compra = await prisma.compra.findUnique({ where: { id }, select: { bodegaId: true, fecha: true, documentoTipo: true, proveedorId: true } });
  if (!compra || !rest?.bodegaId || compra.bodegaId !== rest.bodegaId) return NextResponse.json({ error: "Compra no encontrada" }, { status: 404 });
  const insumo = await prisma.insumo.findUnique({ where: { id: insumoId }, select: { bodegaId: true, nombre: true, unidadBase: true, contenidoPorUnidad: true, unidadContenido: true } });
  if (!insumo) return NextResponse.json({ error: "Insumo no encontrado" }, { status: 404 });
  if (!rest?.bodegaId || insumo.bodegaId !== rest.bodegaId) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  // Presentación: la cantidad puede venir en una unidad de contenido (g/ml); se
  // convierte a la unidad base del insumo para el lote y el stock. La línea
  // conserva lo que se escribió (p. ej. "2 kg"); los precios de la línea son por
  // esa unidad y el lote/último precio quedan por unidad base.
  const unidadIngreso = typeof body?.unidad === "string" && body.unidad.trim() ? body.unidad.trim().toUpperCase() : insumo.unidadBase;
  const cantidadBase = aUnidadBase(cantidad, unidadIngreso, insumo);
  if (cantidadBase == null || !(cantidadBase > 0)) return NextResponse.json({ error: "La unidad no es compatible con este insumo" }, { status: 400 });
  const ratio = cantidad / cantidadBase; // unidades-ingreso por unidad base
  const precioUnitarioBase = precioUnitNeto * ratio; // costo neto por unidad base
  const precioConIvaBase = precioUnitConIva * ratio; // costo con IVA por unidad base
  // Texto tal como venía en la foto del documento: se guarda en la línea y enseña el alias.
  const textoFoto = typeof body?.textoFoto === "string" ? body.textoFoto.trim().slice(0, 200) : "";
  // Equivalencia confirmada para una unidad del documento sin conversión estándar (caja, paquete…): se recuerda en el alias.
  const cantidadDoc = Number(body?.cantidadDoc);
  const unidadDoc = typeof body?.unidadDoc === "string" ? body.unidadDoc.trim().toLowerCase().slice(0, 20) : "";
  const conv = textoFoto && unidadDoc && Number.isFinite(cantidadDoc) && cantidadDoc > 0 ? { factor: cantidadBase / cantidadDoc, unidadDoc } : null;
  const LSEL = { id: true, cantidad: true, unidad: true, precioNeto: true, iva: true, precioTotal: true, precioUnitario: true, insumo: { select: { id: true, nombre: true } } } as const;

  // Nota de crédito: lo devuelto sale del stock (retiro FIFO, en unidad base) y la línea queda
  // en negativo. No cambia el último precio del insumo.
  if (compra.documentoTipo === "nota_credito") {
    const r = await runInTx(async (tx) => {
      const linea = await tx.compraLinea.create({
        data: { compraId: id, insumoId, textoOriginal: textoFoto || insumo.nombre, cantidad: -cantidad, unidad: unidadIngreso as any,
          precioNeto: -precioNeto, iva: -iva, precioTotal: -precioTotal, precioUnitario: precioUnitNeto },
        select: LSEL,
      });
      await devolverLinea(tx, { bodegaId: rest.bodegaId!, restaurantId, insumoId, cantidad: cantidadBase, compraLineaId: linea.id, fecha: compra.fecha });
      const ins = await tx.insumo.findUnique({ where: { id: insumoId }, select: INSUMO_SELECT });
      return { linea, insumo: ins };
    });
    if (textoFoto) await aprenderAlias(rest.bodegaId, compra.proveedorId, textoFoto, insumoId, conv);
    return NextResponse.json(r);
  }

  const { linea, insumo: insumoActualizado } = await runInTx(async (tx) => {
    const linea = await tx.compraLinea.create({
      data: {
        compraId: id, insumoId, textoOriginal: textoFoto || insumo.nombre,
        cantidad, unidad: unidadIngreso, precioNeto, iva, precioTotal, precioUnitario: precioUnitNeto,
      },
      select: { id: true, cantidad: true, unidad: true, precioNeto: true, iva: true, precioTotal: true, precioUnitario: true, insumo: { select: { id: true, nombre: true } } },
    });
    // Lote FIFO en unidad base, con el precio CON IVA por unidad base
    await tx.insumoLote.create({
      data: { insumoId, compraLineaId: linea.id, fecha: compra.fecha, precioUnitario: precioConIvaBase, cantidadInicial: cantidadBase, cantidadRestante: cantidadBase },
    });
    const insumo2 = await recomputeStock(tx, insumoId, await precioDeCompra(tx, insumoId, precioUnitarioBase));
    await recalcularCostos(tx, rest.bodegaId!); // preparaciones que lo usan
    return { linea, insumo: insumo2 };
  });
  if (textoFoto) await aprenderAlias(rest.bodegaId, compra.proveedorId, textoFoto, insumoId, conv);

  return NextResponse.json({ linea, insumo: insumoActualizado });
}

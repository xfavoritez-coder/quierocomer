import { NextRequest, NextResponse } from "next/server";
import { prisma, runInTx } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { ensureOwnBodega } from "@/lib/bodega/provision";
import { aplicarEfecto } from "@/lib/bodega/movimientos";
import { quienEs } from "@/lib/bodega/quien";
import { CATEGORIAS, UNIDADES } from "@/lib/bodega/labels";
import { formatNombreInsumo } from "@/lib/bodega/nombreFormato";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Verifica que la sesión del panel sea dueña (o team member) del restaurante. */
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

/** Presentación (contenido por unidad). Devuelve los campos a guardar, o un error.
 *  Si no viene nada en el body: {} (no toca). Si viene vacío/0: limpia (null). */
export function presentacionData(body: any): { data: Record<string, any> } | { error: string } {
  if (body?.contenidoPorUnidad === undefined && body?.unidadContenido === undefined) return { data: {} };
  const cont = Number(body?.contenidoPorUnidad);
  const uc = typeof body?.unidadContenido === "string" ? body.unidadContenido.trim().toUpperCase() : "";
  if (!(cont > 0) || !uc) return { data: { contenidoPorUnidad: null, unidadContenido: null } };
  if (!UNIDADES.includes(uc)) return { error: "Unidad de contenido inválida" };
  return { data: { contenidoPorUnidad: cont, unidadContenido: uc } };
}

/** GET /api/panel/bodega/insumos?restaurantId=X → insumos activos de la bodega del local. */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId");
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { bodegaEnabled: true } });
  if (!r?.bodegaEnabled) return NextResponse.json({ error: "Bodega no habilitada" }, { status: 404 });

  const bodegaId = await ensureOwnBodega(restaurantId);
  // estado=inactivos → muestra los desactivados; por defecto solo activos.
  const activo = req.nextUrl.searchParams.get("estado") === "inactivos" ? false : true;
  const insumos = await prisma.insumo.findMany({
    where: { bodegaId, activo },
    orderBy: [{ categoria: "asc" }, { nombre: "asc" }],
    select: {
      id: true, nombre: true, categoria: true, unidadBase: true,
      ultimoPrecio: true, rendimiento: true, precioConRendimiento: true, familia: true,
      stockActual: true, fotoUrl: true, esCritico: true, activo: true,
      contenidoPorUnidad: true, unidadContenido: true,
    },
  });

  // Valor y precio CON IVA a partir de los lotes FIFO (promedio ponderado del stock).
  const ids = insumos.map((i) => i.id);
  const lotes = ids.length
    ? await prisma.insumoLote.findMany({
        where: { insumoId: { in: ids }, cantidadRestante: { gt: 0 } },
        orderBy: { fecha: "asc" },
        select: { id: true, insumoId: true, fecha: true, cantidadInicial: true, cantidadRestante: true, precioUnitario: true },
      })
    : [];
  const agg = new Map<string, { valor: number; qty: number }>();
  const lotesByInsumo = new Map<string, typeof lotes>();
  for (const l of lotes) {
    const a = agg.get(l.insumoId) || { valor: 0, qty: 0 };
    a.valor += l.cantidadRestante * l.precioUnitario;
    a.qty += l.cantidadRestante;
    agg.set(l.insumoId, a);
    const arr = lotesByInsumo.get(l.insumoId) || [];
    arr.push(l);
    lotesByInsumo.set(l.insumoId, arr);
  }
  const enriched = insumos.map((i) => {
    const a = agg.get(i.id);
    const valorStock = a?.valor ?? 0;
    // Precio con IVA: promedio ponderado de los lotes; si no hay stock/lotes,
    // usa el último precio conocido (neto→con IVA) para no dejar el precio en blanco.
    const precioConIva = i.stockActual > 0 && valorStock > 0
      ? valorStock / i.stockActual
      : (i.ultimoPrecio != null ? i.ultimoPrecio * 1.19 : null);
    // Lotes FIFO ya cargados (sin cambiar el insumoId → lo omitimos del payload por fila).
    const lotesRow = (lotesByInsumo.get(i.id) || []).map(({ insumoId, ...rest }) => rest);
    return { ...i, valorStock, precioConIva, lotes: lotesRow };
  });

  return NextResponse.json({ bodegaId, insumos: enriched });
}

/** POST /api/panel/bodega/insumos → crea un insumo en la bodega del local. */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const restaurantId = (body?.restaurantId || "").toString();
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { bodegaEnabled: true } });
  if (!r?.bodegaEnabled) return NextResponse.json({ error: "Bodega no habilitada" }, { status: 404 });

  const nombre = (body?.nombre || "").toString().trim();
  const categoria = (body?.categoria || "").toString();
  const unidadBase = UNIDADES.includes((body?.unidadBase || "").toString()) ? (body.unidadBase as string) : "UN";
  if (!nombre) return NextResponse.json({ error: "El nombre es obligatorio" }, { status: 400 });
  if (!CATEGORIAS.includes(categoria)) return NextResponse.json({ error: "Categoría inválida" }, { status: 400 });

  const precio = body?.ultimoPrecio === null || body?.ultimoPrecio === undefined || body?.ultimoPrecio === "" ? NaN : Number(body.ultimoPrecio);
  const rendimiento = body?.rendimiento === null || body?.rendimiento === undefined || body?.rendimiento === "" ? NaN : Number(body.rendimiento);
  if (!Number.isFinite(precio) || precio < 0) return NextResponse.json({ error: "El precio es obligatorio" }, { status: 400 });
  // Rendimiento en porcentaje (90 = 90%). Precio con rendimiento = precio / (rendimiento/100).
  if (!Number.isFinite(rendimiento) || rendimiento <= 0) return NextResponse.json({ error: "El rendimiento es obligatorio" }, { status: 400 });
  const precioConRendimiento = precio / (rendimiento / 100);

  const familia = typeof body?.familia === "string" && body.familia.trim() ? body.familia.trim().slice(0, 80) : null;
  const stock = Number(body?.stockInicial) || 0;
  const fotoUrl = typeof body?.fotoUrl === "string" && body.fotoUrl.trim() ? body.fotoUrl.trim() : null;

  const stockInicial = Number.isFinite(stock) && stock > 0 ? stock : 0;
  const INSUMO_SELECT = {
    id: true, nombre: true, categoria: true, unidadBase: true,
    ultimoPrecio: true, rendimiento: true, precioConRendimiento: true, familia: true,
    stockActual: true, fotoUrl: true, esCritico: true,
    contenidoPorUnidad: true, unidadContenido: true,
  } as const;

  const pres = presentacionData(body);
  if ("error" in pres) return NextResponse.json({ error: pres.error }, { status: 400 });

  const bodegaId = await ensureOwnBodega(restaurantId);
  const fmtRow = await prisma.bodega.findUnique({ where: { id: bodegaId }, select: { nombreFormato: true } });
  const nombreFmt = formatNombreInsumo(nombre, fmtRow?.nombreFormato);
  try {
    const insumo = await runInTx(async (tx) => {
      const creado = await tx.insumo.create({
        data: {
          bodegaId,
          nombre: nombreFmt,
          categoria: categoria as any,
          unidadBase: unidadBase as any,
          ultimoPrecio: precio,
          rendimiento,
          precioConRendimiento,
          familia,
          // El stock real sale de los lotes (Σ cantidadRestante): parte en 0 y, si hay
          // stock inicial, lo respalda el lote de abajo (si no, el próximo recomputeStock lo dejaría en 0).
          stockActual: 0,
          fotoUrl,
          esCritico: body?.esCritico === true,
          ...pres.data,
        },
        select: INSUMO_SELECT,
      });
      if (stockInicial > 0) {
        // Lote FIFO al último precio conocido CON IVA, para que valorStock/precio promedio cuadren.
        const eff = await aplicarEfecto(tx, { insumoId: creado.id, tipo: "ingreso", cantidad: stockInicial, precioConIva: precio * 1.19, fecha: new Date() });
        await tx.movimientoInsumo.create({
          data: {
            insumoId: creado.id, bodegaId, restaurantId, tipo: "ingreso", nota: "Stock inicial",
            registradoPor: await quienEs(req), cantidad: eff.cantidadAplicada, costoUnitario: eff.costoUnitario, costoTotal: eff.costoTotal, detalle: eff.detalle,
          },
        });
        return tx.insumo.findUnique({ where: { id: creado.id }, select: INSUMO_SELECT });
      }
      return creado;
    });
    return NextResponse.json({ insumo });
  } catch (e: any) {
    if (e?.code === "P2002") return NextResponse.json({ error: "Ya existe un insumo con ese nombre en la bodega" }, { status: 409 });
    console.error("[panel/bodega/insumos POST]", e);
    return NextResponse.json({ error: "Error al crear el insumo" }, { status: 500 });
  }
}

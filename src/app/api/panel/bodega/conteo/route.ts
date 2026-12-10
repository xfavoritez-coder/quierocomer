import { NextRequest, NextResponse } from "next/server";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { prisma, runInTx } from "@/lib/prisma";
import { ensureOwnBodega } from "@/lib/bodega/provision";
import { aplicarEfecto } from "@/lib/bodega/movimientos";
import { quienEs } from "@/lib/bodega/quien";
import { teoricoVsReal } from "@/lib/bodega/teoricoReal";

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
  stockActual: true, fotoUrl: true, esCritico: true, activo: true,
} as const;

const EPS = 1e-6;

/** POST /api/panel/bodega/conteo — conteo físico global.
 *  Body: { restaurantId, items: [{ insumoId, stockReal }] }
 *  Por cada insumo con diferencia genera un movimiento de ajuste (ingreso o
 *  retiro FIFO con motivo "ajuste", nota "Conteo físico"). */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const restaurantId = (body?.restaurantId || "").toString();
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const items = Array.isArray(body?.items) ? body.items : null;
  if (!items || items.length === 0) return NextResponse.json({ error: "No hay insumos para contar" }, { status: 400 });

  const bodegaId = await ensureOwnBodega(restaurantId);
  // Insumos válidos de la bodega (con su stock del sistema y último precio).
  const insumos = await prisma.insumo.findMany({ where: { bodegaId, activo: true }, select: { id: true, stockActual: true, ultimoPrecio: true, unidadBase: true } });
  const map = new Map(insumos.map((i) => [i.id, i]));

  let ajustes = 0, valorMerma = 0, valorSobrante = 0;
  const errores: { insumoId: string; error: string }[] = [];
  const insumosUpd: any[] = [];
  // Historial (004 · Inventario v61): una línea por insumo contado.
  const lineas: { insumoId: string; cantidad: number; unidad: any; stockSistema: number; valorizado: number }[] = [];

  for (const raw of items) {
    const insumoId = String(raw?.insumoId || "");
    const stockReal = Number(raw?.stockReal);
    const info = map.get(insumoId);
    if (!info) continue; // insumo que no pertenece a la bodega → ignorar
    if (!Number.isFinite(stockReal) || stockReal < 0) continue; // sin conteo → no ajusta
    const diff = stockReal - info.stockActual;
    const linea = { insumoId, cantidad: stockReal, unidad: info.unidadBase, stockSistema: info.stockActual, valorizado: 0 };
    lineas.push(linea);
    if (Math.abs(diff) < EPS) continue; // sin diferencia

    const tipo: "ingreso" | "retiro" = diff > 0 ? "ingreso" : "retiro";
    const cantidad = Math.abs(diff);

    // Precio para valorizar un sobrante (ingreso): último lote → último precio → 0.
    let precio: number | undefined;
    if (tipo === "ingreso") {
      const last = await prisma.insumoLote.findFirst({ where: { insumoId }, orderBy: { createdAt: "desc" }, select: { precioUnitario: true } });
      precio = last?.precioUnitario ?? (info.ultimoPrecio != null ? info.ultimoPrecio * 1.19 : 0);
    }

    try {
      const out = await runInTx(async (tx) => {
        const eff = await aplicarEfecto(tx, { insumoId, tipo, cantidad, precioConIva: precio, fecha: new Date() });
        await tx.movimientoInsumo.create({
          data: {
            insumoId, bodegaId, restaurantId, tipo,
            motivo: "ajuste",
            cantidad: eff.cantidadAplicada,
            costoUnitario: eff.costoUnitario,
            costoTotal: eff.costoTotal,
            nota: "Conteo físico",
            detalle: eff.detalle,
          },
        });
        const insumo = await tx.insumo.findUnique({ where: { id: insumoId }, select: INSUMO_SELECT });
        return { insumo, eff };
      });
      ajustes += 1;
      if (tipo === "retiro") valorMerma += out.eff.costoTotal;
      else valorSobrante += out.eff.costoTotal;
      linea.valorizado = tipo === "retiro" ? -out.eff.costoTotal : out.eff.costoTotal;
      insumosUpd.push(out.insumo);
    } catch (e: any) {
      errores.push({ insumoId, error: e?.message || "Error al ajustar" });
    }
  }

  // Guarda el conteo en el historial. Si falla, el ajuste de stock ya quedó hecho.
  let conteoId: string | null = null;
  if (lineas.length) {
    try {
      const TIPOS = ["SEMANAL", "APERTURA", "CIERRE_MES"];
      const conteo = await prisma.conteo.create({
        data: {
          restaurantId, fecha: new Date(), estado: "CONFIRMADA" as any,
          tipo: (TIPOS.includes(body?.tipo) ? body.tipo : "SEMANAL") as any,
          contadoPor: await quienEs(req),
          diferencia: valorSobrante - valorMerma,
          lineas: { create: lineas },
        },
        select: { id: true },
      });
      conteoId = conteo.id;
    } catch (e) {
      console.error("[panel/bodega/conteo historial]", e);
    }
  }

  return NextResponse.json({ ajustes, errores, insumos: insumosUpd, conteoId, resumen: { ajustes, valorMerma, valorSobrante } });
}

/** GET /api/panel/bodega/conteo?restaurantId=X[&id=Y]
 *  Sin id: últimos 20 conteos. Con id: el detalle con sus líneas. */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  const id = req.nextUrl.searchParams.get("id");
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  // Teórico vs real contra el conteo anterior (se pide aparte, al abrir el detalle, para no frenar la lista).
  if (id && req.nextUrl.searchParams.get("teorico") === "1") {
    return NextResponse.json({ teoricoReal: await teoricoVsReal(restaurantId, id) });
  }
  if (id) {
    const c = await prisma.conteo.findFirst({
      where: { id, restaurantId },
      select: { id: true, fecha: true, tipo: true, contadoPor: true, diferencia: true, fotoUrl: true,
        lineas: { select: { cantidad: true, stockSistema: true, valorizado: true, unidad: true, insumo: { select: { id: true, nombre: true } } } } },
    });
    if (!c) return NextResponse.json({ error: "Conteo no encontrado" }, { status: 404 });
    return NextResponse.json({ conteo: c });
  }
  const conteos = await prisma.conteo.findMany({
    where: { restaurantId }, orderBy: { fecha: "desc" }, take: 20,
    select: { id: true, fecha: true, tipo: true, contadoPor: true, diferencia: true, _count: { select: { lineas: true } },
      lineas: { where: { NOT: { valorizado: 0 } }, select: { id: true } } },
  });
  return NextResponse.json({
    conteos: conteos.map(({ lineas, ...c }) => ({ ...c, conDiferencia: lineas.length })),
  });
}

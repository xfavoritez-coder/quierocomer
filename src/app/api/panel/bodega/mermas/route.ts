import { NextRequest, NextResponse } from "next/server";
import { prisma, runInTx } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { ensureOwnBodega } from "@/lib/bodega/provision";
import { aplicarEfecto } from "@/lib/bodega/movimientos";
import { quienEs } from "@/lib/bodega/quien";
import { MERMA_KEYS } from "@/lib/bodega/mermas";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 004 · Inventario v61 · Mermas. Una merma es un retiro (MovimientoInsumo tipo "retiro",
// motivo "merma") con su motivo en `mermaMotivo`. Así también cuentan las que se
// registran desde Stock con «Retiro o merma».

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/** GET /api/panel/bodega/mermas?restaurantId=X[&mes=YYYY-MM] → mermas del mes y lo comprado en el mes. */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const bodegaId = await ensureOwnBodega(restaurantId);
  const mes = req.nextUrl.searchParams.get("mes");
  const now = new Date();
  const [y, m] = mes && /^\d{4}-\d{2}$/.test(mes) ? mes.split("-").map(Number) : [now.getFullYear(), now.getMonth() + 1];
  const desde = new Date(y, m - 1, 1), hasta = new Date(y, m, 1);

  const [mermas, compras] = await Promise.all([
    prisma.movimientoInsumo.findMany({
      where: { bodegaId, tipo: "retiro", motivo: "merma", fecha: { gte: desde, lt: hasta } },
      orderBy: { fecha: "desc" }, take: 500,
      select: { id: true, fecha: true, cantidad: true, costoTotal: true, nota: true, mermaMotivo: true, registradoPor: true,
        insumo: { select: { id: true, nombre: true, unidadBase: true } } },
    }),
    prisma.compra.aggregate({ where: { bodegaId, fecha: { gte: desde, lt: hasta } }, _sum: { totalDeclarado: true } }),
  ]);
  return NextResponse.json({ mermas, compradoMes: compras._sum.totalDeclarado || 0, mes: `${y}-${String(m).padStart(2, "0")}` });
}

/** POST /api/panel/bodega/mermas → { restaurantId, insumoId, cantidad, mermaMotivo, nota? } */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const restaurantId = (body?.restaurantId || "").toString();
  if (!restaurantId || !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const insumoId = (body?.insumoId || "").toString();
  const cantidad = Number(body?.cantidad);
  const mermaMotivo = MERMA_KEYS.includes(body?.mermaMotivo) ? body.mermaMotivo : null;
  if (!insumoId) return NextResponse.json({ error: "Elige qué se perdió" }, { status: 400 });
  if (!Number.isFinite(cantidad) || cantidad <= 0) return NextResponse.json({ error: "La cantidad tiene que ser mayor a 0" }, { status: 400 });
  if (!mermaMotivo) return NextResponse.json({ error: "Elige el motivo" }, { status: 400 });

  const bodegaId = await ensureOwnBodega(restaurantId);
  const insumo = await prisma.insumo.findUnique({ where: { id: insumoId }, select: { bodegaId: true } });
  if (!insumo || insumo.bodegaId !== bodegaId) return NextResponse.json({ error: "Insumo no encontrado" }, { status: 404 });
  const nota = typeof body?.nota === "string" && body.nota.trim() ? body.nota.trim().slice(0, 240) : null;
  const registradoPor = await quienEs(req);

  try {
    const mov = await runInTx(async (tx) => {
      const eff = await aplicarEfecto(tx, { insumoId, tipo: "retiro", cantidad, fecha: new Date() });
      return tx.movimientoInsumo.create({
        data: { insumoId, bodegaId, restaurantId, tipo: "retiro", motivo: "merma", mermaMotivo, registradoPor, nota,
          cantidad: eff.cantidadAplicada, costoUnitario: eff.costoUnitario, costoTotal: eff.costoTotal, detalle: eff.detalle },
        select: { id: true, costoTotal: true },
      });
    });
    return NextResponse.json({ ok: true, merma: mov });
  } catch (e: any) {
    console.error("[panel/bodega/mermas POST]", e);
    return NextResponse.json({ error: e?.message || "No se pudo registrar la merma" }, { status: 500 });
  }
}

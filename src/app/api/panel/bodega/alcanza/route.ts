import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bodegaDelLocal } from "@/lib/bodega/recetasApi";
import { MOTIVOS_CONSUMO, VENTANA_DIAS, calcularAlcanza, diaLocal, type Alcanza } from "@/lib/bodega/alcanza";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 004 · Inventario v55 · «Alcanza N días» de cada insumo y preparación de la bodega.
// Solo lee MovimientoInsumo (no depende de las tablas de Recetas): funciona sin la migración 07.
// Día abierto = día con al menos una salida por venta (descuento automático, ver
// src/lib/bodega/descontarVenta.ts). Si aún no hay ventas descontadas, se usan los días
// con cualquier consumo (producción o merma).

/** GET /api/panel/bodega/alcanza?restaurantId=X[&insumoId=Y] → { alcance: { [insumoId]: Alcanza } } */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  const g = await bodegaDelLocal(req, restaurantId);
  if ("res" in g) return g.res;
  const { bodegaId } = g;
  const solo = req.nextUrl.searchParams.get("insumoId");

  const desde = new Date(Date.now() - (VENTANA_DIAS + 2) * 864e5);
  const consumo = { tipo: "retiro", motivo: { in: [...MOTIVOS_CONSUMO] } };
  const [insumos, movs, primeros] = await Promise.all([
    prisma.insumo.findMany({ where: { bodegaId, activo: true, ...(solo ? { id: solo } : {}) }, select: { id: true, stockActual: true } }),
    prisma.movimientoInsumo.findMany({ where: { bodegaId, fecha: { gte: desde }, ...consumo }, select: { insumoId: true, motivo: true, cantidad: true, fecha: true } }),
    prisma.movimientoInsumo.groupBy({ by: ["insumoId"], where: { bodegaId, ...consumo }, _min: { fecha: true } }),
  ]);

  const usado = new Map<string, Map<string, number>>();
  const diasVenta = new Set<string>(), diasConsumo = new Set<string>();
  for (const m of movs) {
    const k = diaLocal(m.fecha);
    diasConsumo.add(k);
    if (m.motivo === "venta") diasVenta.add(k);
    const u = usado.get(m.insumoId) || new Map<string, number>();
    u.set(k, (u.get(k) || 0) + m.cantidad);
    usado.set(m.insumoId, u);
  }
  const diasAbiertos = diasVenta.size ? diasVenta : diasConsumo;
  const primer = new Map(primeros.map((p) => [p.insumoId, p._min.fecha]));

  const alcance: Record<string, Alcanza> = {};
  for (const i of insumos) {
    alcance[i.id] = calcularAlcanza({ stock: i.stockActual, usadoPorDia: usado.get(i.id) || new Map(), diasAbiertos, primerConsumo: primer.get(i.id) ?? null });
  }
  return NextResponse.json({ alcance, diasAbiertosPorVentas: diasVenta.size > 0 });
}

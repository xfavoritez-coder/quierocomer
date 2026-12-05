// Piezas comunes de las APIs de Recetas y Preparaciones (004 · Inventario v54/v55).
// Mismo control que las APIs de /api/panel/bodega/*: sesión dueña (o team member) del
// local, bodega habilitada y la bodega del local.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { ensureOwnBodega } from "@/lib/bodega/provision";
import { sesionPanel } from "@/lib/sesionServidor";

/** Verifica que la sesión del panel sea dueña (o team member) del restaurante. */
export async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/** Valida dueño + bodega habilitada. Devuelve el bodegaId o la respuesta de error. */
export async function bodegaDelLocal(req: NextRequest, restaurantId: string): Promise<{ bodegaId: string } | { res: NextResponse }> {
  if (!restaurantId) return { res: NextResponse.json({ error: "Falta restaurantId" }, { status: 400 }) };
  if (!(await assertOwnership(req, restaurantId))) return { res: NextResponse.json({ error: "No autorizado" }, { status: 403 }) };
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { bodegaEnabled: true } });
  if (!r?.bodegaEnabled) return { res: NextResponse.json({ error: "Bodega no habilitada" }, { status: 404 }) };
  return { bodegaId: await ensureOwnBodega(restaurantId) };
}

/** P2021 (tabla no existe) / P2022 (columna no existe): la migración 07 aún no corre. */
export function esFaltaMigracion(e: any): boolean {
  return e?.code === "P2021" || e?.code === "P2022";
}

/** Respuesta común de error: 409 «falta-migracion» si faltan las tablas; si no, 500. */
export function errorRecetas(e: any, donde: string, msg = "No se pudo guardar"): NextResponse {
  if (esFaltaMigracion(e)) return NextResponse.json({ error: "falta-migracion" }, { status: 409 });
  if (e instanceof ErrorRecetas) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error(`[${donde}]`, e);
  return NextResponse.json({ error: msg }, { status: 500 });
}

/** Error de validación con su status, para lanzar desde dentro de una transacción. */
export class ErrorRecetas extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export const UNIDADES_OK = ["KG", "GR", "LT", "ML", "UN", "DOCENA", "PAQUETE", "CAJA", "BANDEJA", "ATADO"];

export type LineaIn = { insumoId: string; cantidad: number; unidad: string; tipo: "ingrediente" | "envase" };

/** Limpia las líneas que manda la pantalla (cantidad > 0, unidad válida, sin repetidos por tipo). */
export function leerLineas(raw: any): LineaIn[] {
  if (!Array.isArray(raw)) return [];
  const out: LineaIn[] = [];
  const vistos = new Set<string>();
  for (const l of raw.slice(0, 200)) {
    const insumoId = typeof l?.insumoId === "string" ? l.insumoId : "";
    const cantidad = Number(l?.cantidad);
    const unidad = typeof l?.unidad === "string" && UNIDADES_OK.includes(l.unidad) ? l.unidad : "";
    const tipo = l?.tipo === "envase" ? "envase" : "ingrediente";
    if (!insumoId || !unidad || !Number.isFinite(cantidad) || cantidad <= 0) continue;
    const k = tipo + ":" + insumoId;
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push({ insumoId, cantidad, unidad, tipo });
  }
  return out;
}

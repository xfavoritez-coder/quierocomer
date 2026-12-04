// Movimientos de efectivo (retiros e ingresos) de una caja — NUEVO del 004 (Caja y turnos v49).
// La tabla "PosCashMovement" la crea prisma/migrations/app_unificada_06_caja.sql y NO está en
// schema.prisma todavía, por eso se lee con SQL directo. Si la migración aún no corre, todo
// devuelve `null` y el panel esconde «Retiro o ingreso de plata» (la caja sigue igual que hoy).
import { prisma } from "@/lib/prisma";

export type Movimiento = { id: string; tipo: "retiro" | "ingreso"; monto: number; motivo: string | null; por: string | null; at: string };

let existe: boolean | null = null;
let revisado = 0;

/** ¿Existe la tabla? Se cachea 5 minutos para no consultar en cada lectura. */
export async function tablaMovimientos(): Promise<boolean> {
  if (existe !== null && Date.now() - revisado < 5 * 60_000) return existe;
  try {
    const r = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT to_regclass('public."PosCashMovement"') IS NOT NULL AS ok`;
    existe = !!r[0]?.ok;
  } catch {
    existe = false;
  }
  revisado = Date.now();
  return existe;
}

/** Movimientos de una o varias cajas, del más antiguo al más nuevo. `null` si no existe la tabla. */
export async function movimientosDe(cajaIds: string[]): Promise<Record<string, Movimiento[]> | null> {
  if (!(await tablaMovimientos())) return null;
  const out: Record<string, Movimiento[]> = {};
  if (!cajaIds.length) return out;
  try {
    const rows = await prisma.$queryRaw<{ id: string; cashSessionId: string; tipo: string; monto: number; motivo: string | null; registradoPor: string | null; createdAt: Date }[]>`
      SELECT "id", "cashSessionId", "tipo", "monto", "motivo", "registradoPor", "createdAt"
      FROM "PosCashMovement" WHERE "cashSessionId" = ANY(${cajaIds}) ORDER BY "createdAt" ASC`;
    for (const r of rows) {
      (out[r.cashSessionId] ||= []).push({ id: r.id, tipo: r.tipo === "ingreso" ? "ingreso" : "retiro", monto: Number(r.monto) || 0, motivo: r.motivo, por: r.registradoPor, at: new Date(r.createdAt).toISOString() });
    }
    return out;
  } catch {
    return null;
  }
}

/** Suma con signo: ingresos suman, retiros restan. */
export const netoMovimientos = (m: Movimiento[] | undefined) => (m || []).reduce((s, x) => s + (x.tipo === "ingreso" ? x.monto : -x.monto), 0);

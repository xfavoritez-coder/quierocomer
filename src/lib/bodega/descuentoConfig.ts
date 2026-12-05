// 004 · Inventario › Interruptor «Descontar automáticamente de la bodega con cada venta».
// Vive en Bodega.descuentoVentaAuto (por bodega: si la comparten varios locales, vale para
// todos). Por defecto APAGADO. Se lee y escribe con SQL crudo para que, mientras no corra
// la migración app_unificada_09_descuento_venta.sql, nada se rompa: se lee como apagado.
// La columna NO está en schema.prisma a propósito (si estuviera, cualquier consulta de Bodega
// fallaría antes de migrar). Al encenderlo por primera vez se crea sola.
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/** ¿Falta la columna? (42703 undefined_column en Postgres / P2022 en Prisma). */
export function faltaColumnaDescuento(e: any): boolean {
  const msg = String(e?.message ?? "");
  return e?.code === "P2022" || e?.meta?.code === "42703" || /42703|descuentoVentaAuto.*does not exist|column .* does not exist/i.test(msg);
}

/** Bodegas (de las dadas) con el descuento automático ENCENDIDO. Si falla, ninguna. */
export async function bodegasConDescuento(bodegaIds: string[]): Promise<Set<string>> {
  const ids = [...new Set(bodegaIds.filter(Boolean))];
  if (!ids.length) return new Set();
  try {
    const rows = await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "Bodega" WHERE "descuentoVentaAuto" = true AND "id" IN (${Prisma.join(ids)})`;
    return new Set(rows.map((r) => r.id));
  } catch (e) {
    if (!faltaColumnaDescuento(e)) console.error("[bodega/descuentoConfig] lectura", String(e).slice(0, 300));
    return new Set();
  }
}

/** Estado del interruptor de una bodega. `disponible` = false si falta la migración. */
export async function leerDescuentoAuto(bodegaId: string): Promise<{ activo: boolean; disponible: boolean }> {
  try {
    const rows = await prisma.$queryRaw<{ v: boolean }[]>`SELECT "descuentoVentaAuto" AS v FROM "Bodega" WHERE "id" = ${bodegaId}`;
    return { activo: rows[0]?.v === true, disponible: true };
  } catch (e) {
    if (!faltaColumnaDescuento(e)) console.error("[bodega/descuentoConfig] lectura", String(e).slice(0, 300));
    // Si falta la columna, se crea sola al encenderlo (guardarDescuentoAuto).
    return { activo: false, disponible: true };
  }
}

/** Guarda el interruptor. Lanza si falla (p. ej. falta la migración). */
export async function guardarDescuentoAuto(bodegaId: string, activo: boolean): Promise<void> {
  try {
    await prisma.$executeRaw`UPDATE "Bodega" SET "descuentoVentaAuto" = ${activo} WHERE "id" = ${bodegaId}`;
  } catch (e) {
    if (!faltaColumnaDescuento(e)) throw e;
    // Primera vez: aplica la migración app_unificada_09 (aditiva, idempotente) y reintenta.
    await prisma.$executeRawUnsafe(`ALTER TABLE "Bodega" ADD COLUMN IF NOT EXISTS "descuentoVentaAuto" BOOLEAN NOT NULL DEFAULT false`);
    await prisma.$executeRaw`UPDATE "Bodega" SET "descuentoVentaAuto" = ${activo} WHERE "id" = ${bodegaId}`;
  }
}

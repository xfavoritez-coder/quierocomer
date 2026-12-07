// Preguntas de modificador donde se puede elegir la MISMA opción varias veces
// (ej. «Elige tus 6 donuts»: 4 Bavarian + 2 Boston; o doble aceituna en una pizza).
//
// La columna ModifierTemplateGroup."allowRepeat" NO está en schema.prisma a propósito: declarada ahí,
// cualquier consulta de modificadores (carta, tienda, POS) fallaría en producción antes de existir.
// Se crea sola (aditiva, idempotente) la primera vez que alguien activa la opción, y mientras no exista
// todo se comporta como antes (ninguna pregunta repetible).
//
// En el pedido, «4× Bavarian» viaja como 4 veces la misma opción: precio, checkout, POS y Toteat
// funcionan igual que con opciones distintas.
import { prisma } from "@/lib/prisma";

const COL = `ALTER TABLE "ModifierTemplateGroup" ADD COLUMN IF NOT EXISTS "allowRepeat" BOOLEAN NOT NULL DEFAULT false`;

export async function setRepetible(groupId: string, on: boolean): Promise<void> {
  try {
    await prisma.$executeRaw`UPDATE "ModifierTemplateGroup" SET "allowRepeat" = ${on} WHERE "id" = ${groupId}`;
  } catch {
    if (!on) return; // si la columna no existe, ya está «apagado»
    await prisma.$executeRawUnsafe(COL);
    await prisma.$executeRaw`UPDATE "ModifierTemplateGroup" SET "allowRepeat" = ${on} WHERE "id" = ${groupId}`;
  }
}

/** Ids (de entre los dados) de las preguntas repetibles. Si la columna no existe, ninguna. */
export async function gruposRepetibles(groupIds: string[]): Promise<Set<string>> {
  if (!groupIds.length) return new Set();
  try {
    const rows = await prisma.$queryRaw<{ id: string }[]>`SELECT "id" FROM "ModifierTemplateGroup" WHERE "allowRepeat" = true AND "id" = ANY(${groupIds}::text[])`;
    return new Set(rows.map((r) => r.id));
  } catch {
    return new Set();
  }
}

/** Marca allowRepeat en cada grupo (in place) y devuelve el mismo objeto. */
export async function conRepetibles<T extends { id: string }>(grupos: T[]): Promise<(T & { allowRepeat: boolean })[]> {
  const set = await gruposRepetibles(grupos.map((g) => g.id));
  return grupos.map((g) => Object.assign(g, { allowRepeat: set.has(g.id) }));
}

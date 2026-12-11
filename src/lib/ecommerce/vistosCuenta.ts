// «Viste hace poco» guardado en la cuenta del cliente (dueño, dic 2026): además del navegador (localStorage), la lista
// de platos que abrió se guarda por cliente y por local, así la ve en su celular y en su computador.
// Tabla propia creada al vuelo (CREATE TABLE IF NOT EXISTS), igual que Campañas: no toca schema.prisma.
import { prisma } from "@/lib/prisma";

let lista: Promise<unknown> | null = null;
function tabla() {
  if (!lista) {
    lista = prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "ClienteVisto" (
      "qrUserId" TEXT NOT NULL, "restaurantId" TEXT NOT NULL, "ids" JSONB NOT NULL DEFAULT '[]'::jsonb,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT now(), PRIMARY KEY ("qrUserId", "restaurantId"))`).catch((e) => { lista = null; throw e; });
  }
  return lista;
}

const limpiar = (v: unknown): string[] =>
  [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 64))].slice(0, 30);

export async function leerVistosCuenta(qrUserId: string, restaurantId: string): Promise<string[]> {
  try {
    await tabla();
    const rs = await prisma.$queryRaw<{ ids: unknown }[]>`SELECT "ids" FROM "ClienteVisto" WHERE "qrUserId" = ${qrUserId} AND "restaurantId" = ${restaurantId} LIMIT 1`;
    return limpiar(rs[0]?.ids);
  } catch { return []; }
}

export async function guardarVistosCuenta(qrUserId: string, restaurantId: string, ids: unknown): Promise<string[]> {
  const v = limpiar(ids);
  await tabla();
  await prisma.$executeRaw`INSERT INTO "ClienteVisto" ("qrUserId","restaurantId","ids","updatedAt") VALUES (${qrUserId}, ${restaurantId}, ${JSON.stringify(v)}::jsonb, now())
    ON CONFLICT ("qrUserId","restaurantId") DO UPDATE SET "ids" = EXCLUDED."ids", "updatedAt" = now()`;
  return v;
}

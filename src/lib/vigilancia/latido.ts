// «Latido» de los procesos automáticos: cada vez que un cron corre, deja anotado cuándo y qué hizo.
// El vigilante diario lo lee para saber si un proceso dejó de correr. Tabla que se crea sola (sin migración).
import { prisma } from "@/lib/prisma";

let lista = false;
async function asegurar() {
  if (lista) return;
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "CronLatido" ("nombre" TEXT PRIMARY KEY, "ultima" TIMESTAMPTZ NOT NULL DEFAULT now(), "detalle" JSONB)`);
  lista = true;
}

/** Anota que el proceso «nombre» corrió ahora. Nunca hace fallar a quien lo llama. */
export async function latido(nombre: string, detalle: unknown): Promise<void> {
  try {
    await asegurar();
    await prisma.$executeRawUnsafe(
      `INSERT INTO "CronLatido" ("nombre", "ultima", "detalle") VALUES ($1, now(), $2::jsonb)
       ON CONFLICT ("nombre") DO UPDATE SET "ultima" = now(), "detalle" = EXCLUDED."detalle"`,
      nombre, JSON.stringify(detalle ?? null),
    );
  } catch (e) { console.error("[latido]", nombre, e); }
}

/** Última vez que corrió «nombre» (null si nunca). */
export async function ultimoLatido(nombre: string): Promise<{ ultima: Date; detalle: unknown } | null> {
  try {
    await asegurar();
    const r = await prisma.$queryRawUnsafe<{ ultima: Date; detalle: unknown }[]>(`SELECT "ultima", "detalle" FROM "CronLatido" WHERE "nombre" = $1`, nombre);
    return r[0] ?? null;
  } catch { return null; }
}

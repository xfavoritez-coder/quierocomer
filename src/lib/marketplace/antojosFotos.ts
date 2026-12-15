// «¿Qué se te antoja?» del marketplace (/demo) con fotos que aprenden (dueño, dic 2026).
// Cada antojo (sushi, pizza…) tiene varias fotos candidatas (platos reales). Cada vez que la sección se ve se anota
// una «vista» por foto mostrada, y cada toque un «clic». La página elige la foto de cada antojo con muestreo de
// Thompson: la que logra más clics por vista se muestra más, pero las otras siguen apareciendo para seguir aprendiendo.
// En /admin/experimento se ve cada antojo con sus fotos, vistas, clics y la ganadora.
//
// Tabla (se crea sola, sin migración, como «Experimento»): un contador por antojo, plato y día (hora de Chile).
//   AntojoFoto (antojo, plato, dia, vistas, clics)
import { prisma } from "@/lib/prisma";

let lista = false;
async function asegurar() {
  if (lista) return;
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "AntojoFoto" ("antojo" TEXT NOT NULL, "plato" TEXT NOT NULL, "dia" DATE NOT NULL, "vistas" INTEGER NOT NULL DEFAULT 0, "clics" INTEGER NOT NULL DEFAULT 0, PRIMARY KEY ("antojo", "plato", "dia"))`);
  lista = true;
}

const OK = /^[a-z0-9_-]{1,40}$/i;
export type EventoAntojo = { a: string; p: string; t: "v" | "c" };

/** Suma vistas y clics. Nunca lanza error. */
export async function anotarAntojos(evs: EventoAntojo[]) {
  const suma = new Map<string, [string, string, number, number]>();
  for (const e of evs.slice(0, 60)) {
    if (!e || !OK.test(e.a) || !OK.test(e.p) || (e.t !== "v" && e.t !== "c")) continue;
    const k = e.a + "|" + e.p, x = suma.get(k) || [e.a, e.p, 0, 0];
    if (e.t === "v") x[2]++; else x[3]++;
    suma.set(k, x);
  }
  if (!suma.size) return;
  try {
    await asegurar();
    for (const [a, p, v, c] of suma.values()) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO "AntojoFoto" ("antojo", "plato", "dia", "vistas", "clics") VALUES ($1, $2, (now() AT TIME ZONE 'America/Santiago')::date, $3, $4)
         ON CONFLICT ("antojo", "plato", "dia") DO UPDATE SET "vistas" = "AntojoFoto"."vistas" + $3, "clics" = "AntojoFoto"."clics" + $4`, a, p, v, c);
    }
  } catch (e) { console.error("[antojos] anotar:", e); }
}

export type FilaAntojo = { antojo: string; plato: string; vistas: number; clics: number };
/** Vistas y clics por antojo y foto de los últimos `dias` días. */
export async function statsAntojos(dias = 60): Promise<FilaAntojo[]> {
  try {
    await asegurar();
    const r = await prisma.$queryRawUnsafe<{ antojo: string; plato: string; vistas: bigint | number; clics: bigint | number }[]>(
      `SELECT "antojo", "plato", SUM("vistas") AS "vistas", SUM("clics") AS "clics" FROM "AntojoFoto"
       WHERE "dia" >= (now() AT TIME ZONE 'America/Santiago')::date - $1::int GROUP BY "antojo", "plato"`, dias);
    return r.map((x) => ({ antojo: x.antojo, plato: x.plato, vistas: Number(x.vistas) || 0, clics: Number(x.clics) || 0 }));
  } catch (e) { console.error("[antojos] stats:", e); return []; }
}

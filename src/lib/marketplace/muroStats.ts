// «Sigue descubriendo» del marketplace (/demo) que aprende (dueño, dic 2026).
// Cada tarjeta del muro que se ve anota una «vista»; cada vez que se toca, un «clic». Además se anota cuando
// alguien abre un plato (desde cualquier parte) o lo agrega al carrito. Con eso la página sabe qué platos le
// gustan a la gente (clics por vista, con muestreo de Thompson para seguir probando platos nuevos) y qué platos
// se miran juntos («quienes vieron esto también vieron»).
// Sin datos personales: el visitante es un id al azar que el navegador guarda (el mismo de las valoraciones).
//
// Tablas (se crean solas, sin migración, como «AntojoFoto»):
//   PlatoInteres   (plato, dia, vistas, clics, abiertos, agregados)  un contador por plato y día (hora de Chile)
//   PlatoVisitante (v, plato, dia, peso)                               qué platos abrió o agregó cada visitante
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";

let lista = false;
async function asegurar() {
  if (lista) return;
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "PlatoInteres" ("plato" TEXT NOT NULL, "dia" DATE NOT NULL, "vistas" INTEGER NOT NULL DEFAULT 0, "clics" INTEGER NOT NULL DEFAULT 0, "abiertos" INTEGER NOT NULL DEFAULT 0, "agregados" INTEGER NOT NULL DEFAULT 0, PRIMARY KEY ("plato", "dia"))`);
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "PlatoVisitante" ("v" TEXT NOT NULL, "plato" TEXT NOT NULL, "dia" DATE NOT NULL, "peso" INTEGER NOT NULL DEFAULT 1, PRIMARY KEY ("v", "plato"))`);
  lista = true;
}

const OK = /^[a-z0-9_-]{1,40}$/i;
const VIS = /^[a-z0-9]{6,60}$/i;
// v: la tarjeta del muro se vio · c: se tocó en el muro · o: se abrió el plato (en cualquier parte) · a: se agregó al carrito
export type EventoMuro = { p: string; t: "v" | "c" | "o" | "a" };
const HOY = `(now() AT TIME ZONE 'America/Santiago')::date`;

/** Suma vistas, clics, aperturas y agregados. Nunca lanza error. */
export async function anotarMuro(v: unknown, evs: EventoMuro[]) {
  const suma = new Map<string, [number, number, number, number]>();
  for (const e of evs.slice(0, 80)) {
    if (!e || typeof e.p !== "string" || !OK.test(e.p)) continue;
    const i = ({ v: 0, c: 1, o: 2, a: 3 } as const)[e.t];
    if (typeof i !== "number") continue; // solo v, c, o o a (nada de «constructor» ni otras claves)
    const x = suma.get(e.p) || [0, 0, 0, 0];
    x[i] = Math.min(x[i] + 1, 20);
    suma.set(e.p, x);
  }
  if (!suma.size) return;
  const vis = typeof v === "string" && VIS.test(v) ? v : null;
  try {
    await asegurar();
    for (const [p, [vi, c, o, a]] of suma) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO "PlatoInteres" ("plato", "dia", "vistas", "clics", "abiertos", "agregados") VALUES ($1, ${HOY}, $2, $3, $4, $5)
         ON CONFLICT ("plato", "dia") DO UPDATE SET "vistas" = "PlatoInteres"."vistas" + $2, "clics" = "PlatoInteres"."clics" + $3,
           "abiertos" = "PlatoInteres"."abiertos" + $4, "agregados" = "PlatoInteres"."agregados" + $5`, p, vi, c, o, a);
      if (vis && (c || o || a)) {
        await prisma.$executeRawUnsafe(
          `INSERT INTO "PlatoVisitante" ("v", "plato", "dia", "peso") VALUES ($1, $2, ${HOY}, $3)
           ON CONFLICT ("v", "plato") DO UPDATE SET "dia" = ${HOY}, "peso" = GREATEST("PlatoVisitante"."peso", $3)`, vis, p, a ? 2 : 1);
      }
    }
  } catch (e) { console.error("[muro] anotar:", e); }
}

export type StatsMuro = {
  st: Record<string, [number, number, number, number]>; // plato → [vistas en el muro, clics en el muro, abiertos, agregados] (60 días)
  co: Record<string, string[]>; // plato → platos que abrieron o agregaron los mismos visitantes (los más fuertes primero)
};

/** Interés por plato y «quienes vieron esto también vieron», de los últimos 60 días. Cacheado 10 minutos. */
export const statsMuro = unstable_cache(async (): Promise<StatsMuro> => {
  const st: StatsMuro["st"] = {}, co: StatsMuro["co"] = {};
  try {
    await asegurar();
    const r = await prisma.$queryRawUnsafe<{ plato: string; v: bigint | number; c: bigint | number; o: bigint | number; a: bigint | number }[]>(
      `SELECT "plato", SUM("vistas") AS "v", SUM("clics") AS "c", SUM("abiertos") AS "o", SUM("agregados") AS "a" FROM "PlatoInteres"
       WHERE "dia" >= ${HOY} - 60 GROUP BY "plato"`);
    for (const x of r) st[x.plato] = [Number(x.v) || 0, Number(x.c) || 0, Number(x.o) || 0, Number(x.a) || 0];
    // Pares de platos que miró el mismo visitante (sus últimos 40), con al menos 2 visitantes en común.
    const pares = await prisma.$queryRawUnsafe<{ x: string; y: string; w: bigint | number }[]>(
      `WITH r AS (
         SELECT "v", "plato", "peso" FROM (
           SELECT "v", "plato", "peso", ROW_NUMBER() OVER (PARTITION BY "v" ORDER BY "dia" DESC) AS "n"
           FROM "PlatoVisitante" WHERE "dia" >= ${HOY} - 60) t
         WHERE "n" <= 40)
       SELECT a."plato" AS "x", b."plato" AS "y", SUM(a."peso" + b."peso") AS "w"
       FROM r a JOIN r b ON a."v" = b."v" AND a."plato" <> b."plato"
       GROUP BY a."plato", b."plato" HAVING COUNT(*) >= 2
       ORDER BY "w" DESC LIMIT 30000`);
    for (const x of pares) { const l = co[x.x] || (co[x.x] = []); if (l.length < 6) l.push(x.y); }
  } catch (e) { console.error("[muro] stats:", e); }
  return { st, co };
}, ["mk-muro-stats-v1"], { revalidate: 600 });

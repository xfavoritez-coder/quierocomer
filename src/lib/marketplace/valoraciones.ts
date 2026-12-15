// Valoración propia de QuieroComer (dueño, dic 2026): NO usa Google ni las reseñas del local.
// Solo cuenta lo que responden las personas que pidieron por QuieroComer (/demo): después del pedido
// se les pregunta «¿Cómo salió tu pedido?» (1 a 5 estrellas + comentario opcional).
// Tabla que se crea sola (sin migración), una fila por pedido (persona + local + hora del pedido).
import { prisma } from "@/lib/prisma";

let lista = false;
async function asegurar() {
  if (lista) return;
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "MkValoracion" ("local" TEXT NOT NULL, "persona" TEXT NOT NULL, "pedidoAt" BIGINT NOT NULL, "estrellas" INTEGER NOT NULL, "comentario" TEXT, "creado" TIMESTAMP NOT NULL DEFAULT now(), PRIMARY KEY ("local", "persona", "pedidoAt"))`);
  lista = true;
}

const ID = /^[a-z0-9_-]{6,60}$/i;
/** Guarda (o corrige) la valoración de un pedido. Devuelve false si los datos no sirven. */
export async function valorar(v: { l: unknown; g: unknown; t: unknown; e: unknown; c?: unknown }) {
  const e = Number(v.e), t = Number(v.t);
  if (typeof v.l !== "string" || !ID.test(v.l) || typeof v.g !== "string" || !ID.test(v.g)) return false;
  if (!Number.isInteger(e) || e < 1 || e > 5 || !Number.isFinite(t) || t < 1.6e12 || t > Date.now() + 864e5) return false;
  const c = typeof v.c === "string" ? v.c.trim().slice(0, 500) || null : null;
  try {
    await asegurar();
    await prisma.$executeRawUnsafe(
      `INSERT INTO "MkValoracion" ("local", "persona", "pedidoAt", "estrellas", "comentario") VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT ("local", "persona", "pedidoAt") DO UPDATE SET "estrellas" = $4, "comentario" = $5, "creado" = now()`,
      v.l, v.g, Math.round(t), e, c);
    return true;
  } catch (err) { console.error("[valoraciones] guardar:", err); return false; }
}

/** Promedio y cantidad por local. */
export async function notasLocales(): Promise<Record<string, [number, number]>> {
  try {
    await asegurar();
    const r = await prisma.$queryRawUnsafe<{ local: string; prom: number; n: bigint | number }[]>(
      `SELECT "local", AVG("estrellas")::float AS "prom", COUNT(*) AS "n" FROM "MkValoracion" GROUP BY "local"`);
    return Object.fromEntries(r.map((x) => [x.local, [Math.round(Number(x.prom) * 10) / 10, Number(x.n)]]));
  } catch (e) { console.error("[valoraciones] notas:", e); return {}; }
}

// Valoración propia de QuieroComer (dueño, dic 2026): NO usa Google ni las reseñas ni la encuesta del local.
// Solo cuenta lo que responden las personas que pidieron por QuieroComer (/demo): después del pedido
// se les pregunta «¿Cómo salió tu pedido?» (1 a 5 estrellas + comentario opcional), en la misma página
// y por correo. Quién ve qué (decidido por el dueño):
//   · Público (QuieroComer): solo las estrellas, desde 3 opiniones.
//   · El local (panel › Tienda online › Encuestas): su nota y los comentarios, sin poder borrar.
//   · Admin: todo.
// Tablas que se crean solas (sin migración):
//   MkValoracion — una fila por pedido (local + persona + hora del pedido).
//   MkPedido — pedidos de la tienda online que vinieron desde QuieroComer (para mandar la encuesta por correo).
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

/** Mínimo de opiniones para mostrar las estrellas al público. */
export const MINIMO_PUBLICO = 3;

/** Promedio y cantidad por local (solo los que ya tienen el mínimo para mostrarse al público). */
export async function notasLocales(): Promise<Record<string, [number, number]>> {
  try {
    await asegurar();
    const r = await prisma.$queryRawUnsafe<{ local: string; prom: number; n: bigint | number }[]>(
      `SELECT "local", AVG("estrellas")::float AS "prom", COUNT(*) AS "n" FROM "MkValoracion" GROUP BY "local" HAVING COUNT(*) >= ${MINIMO_PUBLICO}`);
    return Object.fromEntries(r.map((x) => [x.local, [Math.round(Number(x.prom) * 10) / 10, Number(x.n)]]));
  } catch (e) { console.error("[valoraciones] notas:", e); return {}; }
}

// ── Pedidos que vienen de QuieroComer ──────────────────────────────────────────
let listaP = false;
async function asegurarP() {
  if (listaP) return;
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "MkPedido" ("orderId" TEXT PRIMARY KEY, "local" TEXT NOT NULL, "token" TEXT NOT NULL UNIQUE, "creado" TIMESTAMP NOT NULL DEFAULT now(), "enviado" TIMESTAMP)`);
  listaP = true;
}

/** Marca un pedido como «vino desde QuieroComer». Solo si el pedido existe, es de uno de esos locales y es reciente (3 h). */
export async function marcarPedidoQC(orderId: unknown, locales: unknown): Promise<boolean> {
  if (typeof orderId !== "string" || !ID.test(orderId) || !Array.isArray(locales)) return false;
  const ls = locales.filter((x): x is string => typeof x === "string" && ID.test(x)).slice(0, 20);
  if (!ls.length) return false;
  try {
    const o = await prisma.onlineOrder.findUnique({ where: { id: orderId }, select: { restaurantId: true, createdAt: true } });
    if (!o || !ls.includes(o.restaurantId) || Date.now() - o.createdAt.getTime() > 3 * 3600e3) return false;
    await asegurarP();
    const token = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("");
    await prisma.$executeRawUnsafe(`INSERT INTO "MkPedido" ("orderId", "local", "token") VALUES ($1, $2, $3) ON CONFLICT ("orderId") DO NOTHING`, orderId, o.restaurantId, token);
    return true;
  } catch (e) { console.error("[valoraciones] marcar:", e); return false; }
}

/** Datos para la página del correo (/valorar/[token]). */
export async function pedidoPorToken(token: string) {
  if (!/^[a-f0-9]{36}$/.test(token)) return null;
  try {
    await asegurarP();
    const r = await prisma.$queryRawUnsafe<{ orderId: string; local: string; creado: Date }[]>(`SELECT "orderId", "local", "creado" FROM "MkPedido" WHERE "token" = $1`, token);
    if (!r[0]) return null;
    const [loc, val] = await Promise.all([
      prisma.restaurant.findUnique({ where: { id: r[0].local }, select: { name: true, logoUrl: true } }),
      (asegurar().then(() => prisma.$queryRawUnsafe<{ estrellas: number; comentario: string | null }[]>(`SELECT "estrellas", "comentario" FROM "MkValoracion" WHERE "local" = $1 AND "persona" = $2`, r[0].local, "p_" + r[0].orderId))),
    ]);
    return { ...r[0], nombre: loc?.name || "el local", logo: loc?.logoUrl || null, estrellas: val[0]?.estrellas || 0, comentario: val[0]?.comentario || "" };
  } catch (e) { console.error("[valoraciones] token:", e); return null; }
}

/** Guarda la valoración que llega desde el correo. */
export async function valorarPorToken(token: unknown, e: unknown, c?: unknown) {
  if (typeof token !== "string") return false;
  const p = await pedidoPorToken(token);
  if (!p) return false;
  return valorar({ l: p.local, g: "p_" + p.orderId, t: p.creado.getTime(), e, c });
}

/** Cron: correo «¿Cómo salió tu pedido?» 1 h después de entregado (hasta 7 días). Devuelve cuántos se enviaron. */
export async function enviarEncuestasQC(enviar: (a: { to: string; nombre: string | null; local: string; logo: string | null; link: string; restaurantId: string }) => Promise<boolean>) {
  await asegurarP();
  const pend = await prisma.$queryRawUnsafe<{ orderId: string; token: string }[]>(
    `SELECT "orderId", "token" FROM "MkPedido" WHERE "enviado" IS NULL AND "creado" > now() - interval '8 days' ORDER BY "creado" LIMIT 100`);
  if (!pend.length) return { revisados: 0, enviados: 0 };
  const orders = await prisma.onlineOrder.findMany({
    where: { id: { in: pend.map((p) => p.orderId) } },
    select: { id: true, status: true, customerEmail: true, customerName: true, statusHistory: true, updatedAt: true, restaurantId: true, restaurant: { select: { name: true, logoUrl: true } } },
  });
  let enviados = 0;
  for (const o of orders) {
    const p = pend.find((x) => x.orderId === o.id)!;
    // Cancelado o sin correo: no hay encuesta (se marca para no revisarlo de nuevo).
    if (o.status === "CANCELLED" || !o.customerEmail) {
      await prisma.$executeRawUnsafe(`UPDATE "MkPedido" SET "enviado" = now() WHERE "orderId" = $1 AND "enviado" IS NULL`, o.id);
      continue;
    }
    if (o.status !== "DONE") continue;
    let doneTs = o.updatedAt.getTime();
    try {
      const h = Array.isArray(o.statusHistory) ? (o.statusHistory as { status?: string; ts?: string }[]) : [];
      const d = h.filter((x) => x?.status === "DONE" && x?.ts).map((x) => new Date(x.ts as string).getTime()).filter(Number.isFinite);
      if (d.length) doneTs = Math.max(...d);
    } catch { /* se usa updatedAt */ }
    if (Date.now() - doneTs < 3600e3) continue;
    // Se marca antes de enviar: si otra ejecución ya lo tomó, no se manda dos veces.
    const n = await prisma.$executeRawUnsafe(`UPDATE "MkPedido" SET "enviado" = now() WHERE "orderId" = $1 AND "enviado" IS NULL`, o.id);
    if (!n) continue;
    const ok = await enviar({ to: o.customerEmail, nombre: o.customerName, local: o.restaurant.name, logo: o.restaurant.logoUrl, link: `https://quierocomer.com/valorar/${p.token}`, restaurantId: o.restaurantId });
    if (ok) enviados++;
  }
  return { revisados: orders.length, enviados };
}

export type OpinionQC = { local: string; nombreLocal?: string; estrellas: number; comentario: string | null; creado: string; correo: boolean };
/** Opiniones de uno o varios locales (panel del local) o de todos (admin). */
export async function opinionesQC(locales: string[] | null, limite = 200): Promise<{ promedio: number | null; total: number; lista: OpinionQC[]; porEstrella: number[] }> {
  try {
    await asegurar();
    const donde = locales ? `WHERE "local" = ANY($1::text[])` : "";
    const args = locales ? [locales] : [];
    const r = await prisma.$queryRawUnsafe<{ local: string; estrellas: number; comentario: string | null; creado: Date; persona: string }[]>(
      `SELECT "local", "estrellas", "comentario", "creado", "persona" FROM "MkValoracion" ${donde} ORDER BY "creado" DESC LIMIT ${Math.min(Math.max(limite, 1), 1000)}`, ...args);
    const agg = await prisma.$queryRawUnsafe<{ e: number; n: bigint | number }[]>(`SELECT "estrellas" AS "e", COUNT(*) AS "n" FROM "MkValoracion" ${donde} GROUP BY "estrellas"`, ...args);
    const porEstrella = [0, 0, 0, 0, 0];
    for (const a of agg) if (a.e >= 1 && a.e <= 5) porEstrella[a.e - 1] = Number(a.n);
    const total = porEstrella.reduce((a, b) => a + b, 0);
    const promedio = total ? Math.round((porEstrella.reduce((s, n, i) => s + n * (i + 1), 0) / total) * 10) / 10 : null;
    return { promedio, total, porEstrella, lista: r.map((x) => ({ local: x.local, estrellas: x.estrellas, comentario: x.comentario, creado: x.creado.toISOString(), correo: x.persona.startsWith("p_") })) };
  } catch (e) { console.error("[valoraciones] opiniones:", e); return { promedio: null, total: 0, lista: [], porEstrella: [0, 0, 0, 0, 0] }; }
}

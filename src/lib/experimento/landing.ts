// Experimento de la portada de quierocomer.com (dueño, dic 2026): tres landings completas compiten por registros
// de la prueba de 7 días.
//   a = la portada de siempre · b = «Creado por dueños de restaurante» · c = StoryBrand (SB7)
//   d = el sitio anterior (src/components/landing/LandingPage.tsx), donde el local sube su carta
// Registro = prueba de 7 días creada (a, b, c) o, en d, la carta subida con los datos de contacto (paso 2).
//
// Cómo reparte el tráfico («bandido multibrazo», muestreo de Thompson):
//   - Cada visitante nuevo de la portada recibe una variante y la conserva (cookie qc_lp, 60 días).
//   - Con los datos de cada variante (visitantes y registros) se calcula la probabilidad de que cada una sea la mejor.
//     Esa probabilidad es el % de visitantes nuevos que recibe: la que va ganando se muestra más.
//   - Ninguna baja de un 8% mientras no haya ganadora clara, para que siga aprendiendo.
//   - Con menos de MIN_VISITAS visitantes en alguna, se reparte parejo (aún no hay con qué decidir).
//
// Tablas (se crean solas, sin migración, como InsumoAlias):
//   Experimento        (id, activo, fijo)           fijo = variante que se muestra a todos (ganadora elegida en /admin)
//   ExperimentoVisita  (vid, experimento, variante, createdAt, clicAt, registroAt, restaurantId)
//                      una fila por visitante: visita, clic en «Prueba 7 días gratis» y registro.
import { prisma } from "@/lib/prisma";

export const EXP = "landing";
// Variantes pausadas (dueño, dic 2026): no reciben visitantes nuevos ni entran al cálculo de la mejor, pero su página
// se sigue viendo con su link (?lp=x o /lp/x). StoryBrand (c) y el sitio anterior (d) quedan fuera por defecto.
export const VARIANTES = ["a", "b", "c", "d"] as const;
export type Variante = (typeof VARIANTES)[number];
export const NOMBRES: Record<Variante, string> = { a: "Portada actual", b: "Por dueños de restaurante", c: "StoryBrand", d: "Sitio anterior (sube tu carta)" };
export const RUTA: Record<Variante, string> = { a: "/", b: "/lp/b", c: "/lp/c", d: "/lp/d" };
export const esVariante = (v: unknown): v is Variante => typeof v === "string" && (VARIANTES as readonly string[]).includes(v);

const MIN_VISITAS = 100;
const PISO = 0.08;

let lista = false;
export async function asegurarTablas() {
  if (lista) return;
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "Experimento" ("id" TEXT PRIMARY KEY, "activo" BOOLEAN NOT NULL DEFAULT false, "fijo" TEXT, "iniciadoAt" TIMESTAMP(3), "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT now())`);
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "ExperimentoVisita" ("vid" TEXT NOT NULL, "experimento" TEXT NOT NULL, "variante" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now(), "clicAt" TIMESTAMP(3), "registroAt" TIMESTAMP(3), "restaurantId" TEXT, PRIMARY KEY ("experimento", "vid"))`);
  await prisma.$executeRawUnsafe(`ALTER TABLE "Experimento" ADD COLUMN IF NOT EXISTS "pausadas" TEXT`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "ExperimentoVisita_exp_var" ON "ExperimentoVisita" ("experimento", "variante")`);
  lista = true;
}

export type Config = { activo: boolean; fijo: Variante | null; iniciadoAt: string | null; pausadas: Variante[] };
// D (sitio anterior) fuera por defecto (dueño, dic 2026): se usa solo en la campaña de Facebook con quierocomer.com/?lp=d.
const PAUSADAS_INICIAL: Variante[] = ["c", "d"];
export async function leerConfig(): Promise<Config> {
  await asegurarTablas();
  const r = await prisma.$queryRawUnsafe<{ activo: boolean; fijo: string | null; iniciadoAt: Date | null; pausadas: string | null }[]>(`SELECT "activo", "fijo", "iniciadoAt", "pausadas" FROM "Experimento" WHERE "id" = $1`, EXP);
  const c = r[0];
  const pausadas = c?.pausadas == null ? PAUSADAS_INICIAL : c.pausadas.split(",").filter(esVariante);
  return { activo: !!c?.activo, fijo: esVariante(c?.fijo) ? c!.fijo as Variante : null, iniciadoAt: c?.iniciadoAt?.toISOString() ?? null, pausadas };
}
export async function guardarConfig(c: { activo?: boolean; fijo?: Variante | null; pausadas?: Variante[] }) {
  const a = await leerConfig();
  const activo = c.activo ?? a.activo, fijo = c.fijo === undefined ? a.fijo : c.fijo;
  const pausadas = (c.pausadas ?? a.pausadas).filter(esVariante).join(",");
  const iniciado = activo && !a.iniciadoAt ? new Date() : a.iniciadoAt ? new Date(a.iniciadoAt) : null;
  await prisma.$executeRawUnsafe(
    `INSERT INTO "Experimento" ("id", "activo", "fijo", "iniciadoAt", "pausadas", "updatedAt") VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT ("id") DO UPDATE SET "activo" = $2, "fijo" = $3, "iniciadoAt" = $4, "pausadas" = $5, "updatedAt" = now()`, EXP, activo, fijo, iniciado, pausadas);
}

/** Visita (una por visitante), clic en la prueba gratis o registro. Nunca lanza error. */
export async function anotar(vid: string, variante: Variante, tipo: "visita" | "clic" | "registro", restaurantId?: string) {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(vid)) return;
  try {
    await asegurarTablas();
    if (tipo === "visita") {
      await prisma.$executeRawUnsafe(`INSERT INTO "ExperimentoVisita" ("vid", "experimento", "variante") VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, vid, EXP, variante);
      return;
    }
    // Clic o registro: si no se anotó la visita (bloqueador, sin JS), se crea igual.
    const col = tipo === "clic" ? `"clicAt"` : `"registroAt"`;
    await prisma.$executeRawUnsafe(
      `INSERT INTO "ExperimentoVisita" ("vid", "experimento", "variante", ${col}, "restaurantId") VALUES ($1, $2, $3, now(), $4)
       ON CONFLICT ("experimento", "vid") DO UPDATE SET ${col} = COALESCE("ExperimentoVisita".${col}, now()),
       "restaurantId" = COALESCE("ExperimentoVisita"."restaurantId", $4)`, vid, EXP, variante, restaurantId ?? null);
  } catch (e) { console.error("[experimento] anotar:", e); }
}

export type Stat = { variante: Variante; visitas: number; clics: number; registros: number };
export async function estadisticas(): Promise<Stat[]> {
  await asegurarTablas();
  const rs = await prisma.$queryRawUnsafe<{ variante: string; visitas: bigint; clics: bigint; registros: bigint }[]>(
    `SELECT "variante", count(*) AS visitas, count("clicAt") AS clics, count("registroAt") AS registros FROM "ExperimentoVisita" WHERE "experimento" = $1 GROUP BY "variante"`, EXP);
  return VARIANTES.map((v) => { const r = rs.find((x) => x.variante === v); return { variante: v, visitas: Number(r?.visitas ?? 0), clics: Number(r?.clics ?? 0), registros: Number(r?.registros ?? 0) }; });
}

/** Registros por día y variante (últimos 30 días), para el gráfico de /admin/experimento. */
export async function porDia() {
  await asegurarTablas();
  const rs = await prisma.$queryRawUnsafe<{ dia: string; variante: string; visitas: bigint; registros: bigint }[]>(
    `SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Santiago', 'YYYY-MM-DD') AS dia, "variante", count(*) AS visitas, count("registroAt") AS registros
     FROM "ExperimentoVisita" WHERE "experimento" = $1 AND "createdAt" > now() - interval '30 days' GROUP BY 1, 2 ORDER BY 1`, EXP);
  return rs.filter((r) => esVariante(r.variante)).map((r) => ({ dia: r.dia, variante: r.variante, visitas: Number(r.visitas), registros: Number(r.registros) }));
}

// ── Muestreo de Thompson ────────────────────────────────────────────────────
// Beta(1 + registros, 1 + visitas − registros) por variante; se sortea muchas veces y se cuenta cuántas gana cada una.
function normal() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function gamma(k: number): number { // Marsaglia y Tsang
  if (k < 1) return gamma(k + 1) * Math.pow(Math.random(), 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) { let x, v; do { x = normal(); v = 1 + c * x; } while (v <= 0); v = v * v * v; const u = Math.random();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; }
}
const beta = (a: number, b: number) => { const x = gamma(a); return x / (x + gamma(b)); };

/** Probabilidad de que cada variante sea la que más convierte (0..1). */
export function probMejor(st: Stat[], n = 20000): Record<Variante, number> {
  // Solo compiten las que vienen en st (las pausadas se sacan antes; quedan en 0).
  const gana: Record<string, number> = { a: 0, b: 0, c: 0, d: 0 };
  for (let i = 0; i < n; i++) {
    let mejor = "", max = -1;
    for (const s of st) { const x = beta(1 + s.registros, 1 + Math.max(0, s.visitas - s.registros)); if (x > max) { max = x; mejor = s.variante; } }
    gana[mejor]++;
  }
  return Object.fromEntries(VARIANTES.map((v) => [v, gana[v] / n])) as Record<Variante, number>;
}

/** % de visitantes nuevos que recibe cada variante. */
export function pesos(st: Stat[], prob: Record<Variante, number>, fijo: Variante | null): Record<Variante, number> {
  // st trae solo las variantes que compiten (sin las pausadas): las que no vienen reciben 0.
  const vs = st.map((s) => s.variante);
  const de = (f: (v: Variante) => number) => Object.fromEntries(VARIANTES.map((v) => [v, vs.includes(v) ? f(v) : 0])) as Record<Variante, number>;
  if (fijo) return Object.fromEntries(VARIANTES.map((v) => [v, +(v === fijo)])) as Record<Variante, number>;
  if (!vs.length) return de(() => 0);
  if (st.some((s) => s.visitas < MIN_VISITAS)) return de(() => 1 / vs.length);
  // Piso de 8% por variante para seguir aprendiendo; el resto según la probabilidad de ser la mejor.
  const libre = 1 - PISO * vs.length;
  return de((v) => PISO + libre * prob[v]);
}

/** Las variantes que compiten (no pausadas). */
export const compiten = (st: Stat[], c: Config) => st.filter((s) => !c.pausadas.includes(s.variante));

/** Ganadora clara: ≥ 95% de probabilidad de ser la mejor y al menos 20 registros en total. */
export function ganadora(st: Stat[], prob: Record<Variante, number>): Variante | null {
  const total = st.reduce((s, x) => s + x.registros, 0);
  if (total < 20) return null;
  const v = VARIANTES.find((x) => prob[x] >= 0.95);
  return v ?? null;
}

export const MINIMO_VISITAS = MIN_VISITAS;

/** Registro desde una API cualquiera: lee las cookies del experimento (qc_lp, qc_vid) del encabezado. */
export function anotarRegistro(cookieHeader: string | null, restaurantId?: string) {
  const c = (n: string) => cookieHeader?.match(new RegExp(`(?:^|;\\s*)${n}=([^;]+)`))?.[1];
  const v = c("qc_lp"), vid = c("qc_vid");
  if (esVariante(v) && vid) return anotar(vid, v, "registro", restaurantId);
  return Promise.resolve();
}

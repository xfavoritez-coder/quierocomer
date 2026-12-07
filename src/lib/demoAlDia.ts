// Mantiene al día la cuenta demo (correo «demo», clave «demo»).
//
// Los datos del local demo se generaron una sola vez (scripts/demo/generar-local-demo.mjs) con ~90 días hacia
// atrás desde el día en que se corrió el script. Para que «hoy», «ayer» y los últimos 7/30 días siempre tengan
// ventas, cada día se corren hacia adelante TODAS las fechas de esas filas (columnas timestamp y date) en los días
// que pasaron desde la última vez. Es un corrimiento en días enteros: la hora de cada pedido no cambia.
//
// Solo toca las filas listadas en scripts/demo/manifiesto.json (ids qcdemo_… creados por el script). Ninguna otra
// fila de la base se modifica. La fecha (Chile) del último corrimiento queda en PlatformSetting «demo_al_dia».
import { prisma } from "@/lib/prisma";
import { getPlatformSetting, setPlatformSetting } from "@/lib/platformSettings";
import manifiesto from "../../scripts/demo/manifiesto.json";

const CLAVE = "demo_al_dia";
const LOTE = 4000;

/** Fecha de hoy en Chile, «YYYY-MM-DD». */
function hoyChile(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 864e5);

type Resultado = { dias: number; desde: string; hasta: string; filas: number; tablas: Record<string, number> };

export async function ponerDemoAlDia(): Promise<Resultado> {
  const m = manifiesto as unknown as { creadoEn: string; tablas: Record<string, string[]> };
  const hoy = hoyChile();
  const desde = (await getPlatformSetting(CLAVE)) || hoyChile(new Date(m.creadoEn));
  const dias = diasEntre(desde, hoy);
  const res: Resultado = { dias, desde, hasta: hoy, filas: 0, tablas: {} };
  if (dias <= 0) return res;

  for (const [tabla, ids] of Object.entries(m.tablas)) {
    if (!ids?.length || ids[0].includes("|")) continue; // tablas de relación (sin fechas ni id propio)
    const cols = await prisma.$queryRaw<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ${tabla}
        AND data_type IN ('timestamp without time zone', 'timestamp with time zone', 'date')`;
    if (!cols.length) continue;
    const tieneId = await prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ${tabla} AND column_name = 'id'`;
    if (!tieneId[0]?.n) continue;
    const q = (s: string) => '"' + s.replace(/"/g, '""') + '"';
    const set = cols.map((c) => `${q(c.column_name)} = ${q(c.column_name)} + make_interval(days => ${dias})`).join(", ");
    let n = 0;
    for (let i = 0; i < ids.length; i += LOTE) {
      n += await prisma.$executeRawUnsafe(`UPDATE ${q(tabla)} SET ${set} WHERE "id"::text = ANY($1::text[])`, ids.slice(i, i + LOTE));
    }
    res.tablas[tabla] = n;
    res.filas += n;
  }
  await setPlatformSetting(CLAVE, hoy);
  return res;
}

// «Tu QR» por módulo (dueño, dic 2026): cada QR que se descarga desde el panel apunta a quierocomer.com/q/<m>/<slug>,
// que suma un escaneo y lleva al destino real (tienda, pedidos WhatsApp, loyalty o página de links). Así el dueño ve
// cuántas personas entraron por QR. Los QR ya impresos (links directos) no cambian ni se cuentan.
// Tabla propia creada al vuelo (CREATE TABLE IF NOT EXISTS), igual que Campañas: no toca schema.prisma.
import { prisma } from "@/lib/prisma";

export type ModuloQr = "t" | "m" | "w" | "f" | "p"; // tienda · marca · pedidos WhatsApp · fidelidad (loyalty) · página de links
export const MODULOS_QR: ModuloQr[] = ["t", "m", "w", "f", "p"];
export const slugValido = (s: string) => /^[a-z0-9][a-z0-9._-]{0,80}$/i.test(s);

let lista: Promise<unknown> | null = null;
function tabla() {
  if (!lista) {
    lista = prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "QrEscaneo" (
      "clave" TEXT NOT NULL, "mes" TEXT NOT NULL, "n" INTEGER NOT NULL DEFAULT 0,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT now(), PRIMARY KEY ("clave", "mes"))`).catch((e) => { lista = null; throw e; });
  }
  return lista;
}

/** Mes en hora de Chile: «2026-12». */
export function mesChile(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit" }).format(d).slice(0, 7);
}

export async function sumarEscaneo(clave: string): Promise<void> {
  try {
    await tabla();
    await prisma.$executeRaw`INSERT INTO "QrEscaneo" ("clave","mes","n","updatedAt") VALUES (${clave}, ${mesChile()}, 1, now())
      ON CONFLICT ("clave","mes") DO UPDATE SET "n" = "QrEscaneo"."n" + 1, "updatedAt" = now()`;
  } catch (e) { console.error("[qr] escaneo:", e); }
}

/** Escaneos del mes actual por clave («w:la-pica» → 12). Las que no tienen quedan en 0. */
export async function escaneosDelMes(claves: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = Object.fromEntries(claves.map((c) => [c, 0]));
  if (!claves.length) return out;
  try {
    await tabla();
    const rs = await prisma.$queryRaw<{ clave: string; n: number }[]>`SELECT "clave", "n" FROM "QrEscaneo" WHERE "mes" = ${mesChile()} AND "clave" = ANY(${claves})`;
    for (const r of rs) out[r.clave] = Number(r.n) || 0;
  } catch (e) { console.error("[qr] leer escaneos:", e); }
  return out;
}

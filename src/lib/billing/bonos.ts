// Bonificación por ítem (dueño, dic 2026): el superadmin bonifica a un local un plan o uno o varios módulos,
// para siempre o hasta una fecha. Lo bonificado vale $0 en el total del mes, el pago automático, el pago manual
// y «Todas las sucursales». Al vencer la fecha se vuelve a cobrar solo (no hay que hacer nada).
//
// Vive en una tabla aparte ("BillingBono", SQL crudo) para que los cambios de plan que hace el cliente
// (planNuevo.aplicarItems reescribe priceOverride) no la borren. La tabla se crea sola la primera vez que el
// superadmin bonifica algo; mientras no exista, las lecturas devuelven «sin bonos» y nada cambia.
//
// Cómo se descuenta (misma regla en el servidor y en la vitrina): después del combo y la promo, se resta la parte
// proporcional de lo bonificado: bono = round(lista bonificada × total neto / subtotal de lista). Así el descuento
// por combo guardado (billingDiscount) sigue correcto cuando la bonificación vence.
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type Bono = { itemId: string; hasta: string | null; nota: string | null };

function faltaTabla(e: unknown): boolean {
  const x = e as { code?: string; meta?: { code?: string }; message?: string };
  return x?.code === "P2010" || x?.meta?.code === "42P01" || /42P01|BillingBono.*does not exist|relation .* does not exist/i.test(String(x?.message ?? ""));
}

// Mientras la tabla no exista (nadie ha bonificado aún), no se vuelve a consultar por 10 minutos: así no se
// llena el log con el error de Postgres en cada cálculo de cobro. Al bonificar algo se crea y se limpia esto.
let sinTablaHasta = 0;

/** Bonos vigentes (sin fecha o con fecha futura) de varios locales. Si la tabla no existe, ninguno. */
export async function bonosVigentes(restaurantIds: string[]): Promise<Map<string, Bono[]>> {
  const ids = [...new Set(restaurantIds.filter(Boolean))];
  const out = new Map<string, Bono[]>();
  if (!ids.length || Date.now() < sinTablaHasta) return out;
  try {
    const existe = await prisma.$queryRaw<{ t: string | null }[]>`SELECT to_regclass('"BillingBono"')::text AS t`;
    if (!existe[0]?.t) { sinTablaHasta = Date.now() + 10 * 60e3; return out; }
    const rows = await prisma.$queryRaw<{ restaurantId: string; itemId: string; hasta: Date | null; nota: string | null }[]>`
      SELECT "restaurantId", "itemId", "hasta", "nota" FROM "BillingBono"
      WHERE "restaurantId" IN (${Prisma.join(ids)}) AND ("hasta" IS NULL OR "hasta" > NOW())`;
    for (const r of rows) {
      const l = out.get(r.restaurantId) || [];
      l.push({ itemId: r.itemId, hasta: r.hasta ? new Date(r.hasta).toISOString() : null, nota: r.nota });
      out.set(r.restaurantId, l);
    }
  } catch (e) {
    if (!faltaTabla(e)) console.error("[billing/bonos] lectura", String(e).slice(0, 300));
  }
  return out;
}

export async function bonosDe(restaurantId: string): Promise<Bono[]> {
  return (await bonosVigentes([restaurantId])).get(restaurantId) || [];
}

async function crearTabla() {
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "BillingBono" (
    "id" TEXT PRIMARY KEY,
    "restaurantId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "hasta" TIMESTAMP(3),
    "nota" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
    UNIQUE ("restaurantId", "itemId")
  )`);
}

/** Bonifica un ítem (itemId de BillingSubscription). `hasta` null = para siempre. Reemplaza si ya estaba. */
export async function ponerBono(restaurantId: string, itemId: string, hasta: Date | null, nota: string | null) {
  const id = "bono_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const escribir = () => prisma.$executeRaw`
    INSERT INTO "BillingBono" ("id", "restaurantId", "itemId", "hasta", "nota") VALUES (${id}, ${restaurantId}, ${itemId}, ${hasta}, ${nota})
    ON CONFLICT ("restaurantId", "itemId") DO UPDATE SET "hasta" = EXCLUDED."hasta", "nota" = EXCLUDED."nota", "createdAt" = NOW()`;
  sinTablaHasta = 0;
  await crearTabla(); // IF NOT EXISTS: solo crea la tabla la primera vez (es una acción del superadmin, no del cobro)
  await escribir();
}

export async function quitarBono(restaurantId: string, itemId: string) {
  try { await prisma.$executeRaw`DELETE FROM "BillingBono" WHERE "restaurantId" = ${restaurantId} AND "itemId" = ${itemId}`; }
  catch (e) { if (!faltaTabla(e)) throw e; }
}

/** Misma regla en la vitrina (catálogo) y en el servidor. */
export { montoBono } from "@/lib/precios/catalogo";

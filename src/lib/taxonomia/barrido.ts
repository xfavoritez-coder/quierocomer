// Etiquetado de platos con IA para los gustos de /demo (dic 2026). Solo servidor.
//
// Qué hace: cada 15 minutos (cron /api/cron/etiquetar-platos) revisa los platos de los clientes que pagan (todos) y de
// los locales aprobados para /demo (solo los que se muestran) —ver platosEnAlcance— y etiqueta
// con el clasificador de siempre (src/lib/taxonomy-classify.ts) los que no tienen etiqueta o cambiaron desde la última
// vez (nombre, descripción, categoría o cocina de la sección). Así no hay que tocar cada lugar donde se crea o edita
// un plato (panel, admin, importadores, CRM): el barrido los encuentra solo. Es el ÚNICO lugar que etiqueta platos con
// IA (dueño, dic 2026): leer una carta (pipeline de importación) ya no etiqueta. Prospectos y cartas gratis no se etiquetan.
//
// Dónde queda:
//  · Tabla propia «DishTaxonomia» (aditiva, se crea sola; SQL en prisma/migrations/taxonomia.sql): la huella del
//    texto clasificado, el resultado completo (tipo, cocina, momento, ingredientes, sabor, estilo, dieta) y los
//    intentos fallidos (tras 3 fallos con el mismo texto no se reintenta hasta que el plato cambie).
//  · Columnas tx* del plato (txDishType, txCuisine, txMealSlot, txIngredient, txEstilo), que ya usaban el feed y el
//    buscador y que solo escribe la IA. Se escriben con SQL directo para no mover «updatedAt» del plato.
//  · NO se toca la dieta del plato (dishDiet), ni flavorTags, ni isSpicy: los puede haber marcado el local a mano.
//    La dieta y el sabor de la IA quedan solo en DishTaxonomia.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { cargarMarketplace } from "@/lib/marketplace/demo";
import { CLIENTE_PAGO } from "@/lib/marketplace/aprobados";
import {
  classifyDishes, VALID_CUISINES, VALID_DISH_TYPES, VALID_ESTILOS, VALID_FLAVORS, VALID_INGREDIENTS, VALID_MEAL_SLOTS,
  type DishTaxonomy, type DishTaxonomyInput,
} from "@/lib/taxonomy-classify";

// Subir este número vuelve a etiquetar todo lo de /demo (por ejemplo, si se mejora el clasificador).
// "2" (dic 2026): momento más estricto (desayuno, once) y la sección de la carta como señal. Ver docs/taxonomia.md.
const VERSION = "2";
const LOTE = 30; // platos por llamada a la IA (igual que el resto del sistema)
const PARALELO = 2; // llamadas simultáneas (más da errores 529 en cartas grandes)
const MAX_INTENTOS = 3;

let listo: Promise<void> | null = null;
export function asegurarTabla(): Promise<void> {
  if (!listo) {
    listo = prisma
      .$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "DishTaxonomia" (
        "dishId" TEXT PRIMARY KEY,
        "hash" TEXT NOT NULL,
        "estado" TEXT NOT NULL DEFAULT 'ok',
        "intentos" INTEGER NOT NULL DEFAULT 0,
        "datos" JSONB,
        "error" TEXT,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`)
      .then(() => undefined)
      .catch((e) => { listo = null; throw e; });
  }
  return listo;
}

type PlatoBD = {
  id: string; name: string; description: string | null; restaurantId: string;
  category: { name: string; cuisineTag: string | null }; restaurant: { name: string };
};

const huella = (d: PlatoBD) =>
  crypto.createHash("sha1").update(JSON.stringify([VERSION, d.name.trim(), (d.description || "").trim(), d.category.name.trim(), d.category.cuisineTag || "", d.restaurant.name.trim()])).digest("hex");

// La IA a veces inventa valores fuera de la lista: solo se guardan los válidos.
const solo = (v: unknown, ok: readonly string[]) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && ok.includes(x)))] : []);
const limpiar = (t: DishTaxonomy) => ({
  tipo: solo(t.dishType, VALID_DISH_TYPES),
  cocina: solo(t.cuisine, VALID_CUISINES),
  momento: solo(t.mealSlot, VALID_MEAL_SLOTS),
  ingredientes: solo(t.mainIngredient, VALID_INGREDIENTS),
  sabor: solo(t.flavor, VALID_FLAVORS),
  estilo: solo(t.estilo, VALID_ESTILOS),
  dieta: t.diet === "VEGAN" || t.diet === "VEGETARIAN" || t.diet === "OMNIVORE" ? t.diet : null,
});
export type EtiquetasPlato = ReturnType<typeof limpiar>;

/** Platos dentro del alcance (dueño, dic 2026): TODOS los platos de los clientes que pagan (también los nuevos o
 *  editados) y, de los locales aprobados para /demo que no son clientes, solo los platos que muestra /demo. Nada más:
 *  ni prospectos, ni cartas subidas por «Agrega tu local» o vendedores. Ver src/lib/marketplace/aprobados.ts. */
async function platosEnAlcance(): Promise<PlatoBD[]> {
  const [pagan, mk] = await Promise.all([
    prisma.restaurant.findMany({ where: { isActive: true, isDemo: false, isInternal: false, ...CLIENTE_PAGO }, select: { id: true } }),
    cargarMarketplace(),
  ]);
  const clientes = pagan.map((r) => r.id);
  const esCliente = new Set(clientes);
  const deDemo = mk.platos.filter((d) => !esCliente.has(d.l)).map((d) => d.id);
  const ps = await prisma.dish.findMany({
    where: { deletedAt: null, isActive: true, OR: [{ restaurantId: { in: clientes } }, { id: { in: deDemo } }] },
    select: { id: true, name: true, description: true, restaurantId: true, category: { select: { name: true, cuisineTag: true } }, restaurant: { select: { name: true } } },
  });
  return ps.sort((a, b) => Number(esCliente.has(b.restaurantId)) - Number(esCliente.has(a.restaurantId)));
}

async function guardarOk(d: PlatoBD, h: string, e: EtiquetasPlato) {
  await prisma.$executeRaw`UPDATE "Dish" SET "txDishType" = ${e.tipo}::text[], "txCuisine" = ${e.cocina}::text[], "txMealSlot" = ${e.momento}::text[], "txIngredient" = ${e.ingredientes}::text[], "txEstilo" = ${e.estilo}::text[] WHERE "id" = ${d.id}`;
  await prisma.$executeRaw`INSERT INTO "DishTaxonomia" ("dishId", "hash", "estado", "intentos", "datos", "error", "updatedAt")
    VALUES (${d.id}, ${h}, 'ok', 0, ${JSON.stringify({ ...e, v: Number(VERSION) })}::jsonb, NULL, CURRENT_TIMESTAMP)
    ON CONFLICT ("dishId") DO UPDATE SET "hash" = EXCLUDED."hash", "estado" = 'ok', "intentos" = 0, "datos" = EXCLUDED."datos", "error" = NULL, "updatedAt" = CURRENT_TIMESTAMP`;
}

async function guardarError(d: PlatoBD, h: string, msg: string) {
  // Si el texto cambió, el contador parte de nuevo; si es el mismo, suma un intento. Los datos anteriores se conservan.
  await prisma.$executeRaw`INSERT INTO "DishTaxonomia" ("dishId", "hash", "estado", "intentos", "error", "updatedAt")
    VALUES (${d.id}, ${h}, 'error', 1, ${msg.slice(0, 500)}, CURRENT_TIMESTAMP)
    ON CONFLICT ("dishId") DO UPDATE SET "estado" = 'error', "error" = EXCLUDED."error", "updatedAt" = CURRENT_TIMESTAMP,
      "intentos" = CASE WHEN "DishTaxonomia"."hash" = EXCLUDED."hash" AND "DishTaxonomia"."estado" = 'error' THEN "DishTaxonomia"."intentos" + 1 ELSE 1 END,
      "hash" = EXCLUDED."hash"`;
}

export type ResumenBarrido = { enAlcance: number; pendientes: number; etiquetados: number; fallidos: number; quedan: number };

/**
 * Etiqueta hasta `max` platos pendientes sin pasarse de `hasta` (ms epoch). Seguro de correr de nuevo: lo ya
 * etiquetado con el mismo texto se salta.
 */
export async function barrerPlatos(hasta: number, max = 180): Promise<ResumenBarrido> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta ANTHROPIC_API_KEY");
  await asegurarTabla();
  const platos = await platosEnAlcance();
  const filas = platos.length
    ? await prisma.$queryRaw<{ dishId: string; hash: string; estado: string; intentos: number }[]>`SELECT "dishId", "hash", "estado", "intentos" FROM "DishTaxonomia" WHERE "dishId" = ANY(${platos.map((p) => p.id)}::text[])`
    : [];
  const previo = new Map(filas.map((f) => [f.dishId, f]));
  const pendientes: { d: PlatoBD; h: string }[] = [];
  for (const d of platos) {
    const h = huella(d), f = previo.get(d.id);
    if (f && f.hash === h && (f.estado === "ok" || f.intentos >= MAX_INTENTOS)) continue;
    pendientes.push({ d, h });
  }

  // Lotes de un mismo local (el clasificador usa el nombre del local, p. ej. para los locales veganos).
  const porLocal = new Map<string, { d: PlatoBD; h: string }[]>();
  for (const p of pendientes.slice(0, max)) porLocal.set(p.d.restaurantId, [...(porLocal.get(p.d.restaurantId) || []), p]);
  const lotes: { d: PlatoBD; h: string }[][] = [];
  for (const g of porLocal.values()) for (let i = 0; i < g.length; i += LOTE) lotes.push(g.slice(i, i + LOTE));

  let etiquetados = 0, fallidos = 0;
  const correr = async (lote: { d: PlatoBD; h: string }[]) => {
    const entrada: DishTaxonomyInput[] = lote.map(({ d }) => ({
      id: d.id,
      name: d.name,
      description: d.description,
      category: d.category.cuisineTag ? `${d.category.name} (sección de comida ${d.category.cuisineTag})` : d.category.name,
    }));
    try {
      const r = await classifyDishes(entrada, lote[0].d.restaurant.name);
      for (const { d, h } of lote) {
        const t = r[d.id];
        if (t && typeof t === "object") { await guardarOk(d, h, limpiar(t)); etiquetados++; }
        else { await guardarError(d, h, "La IA no devolvió este plato"); fallidos++; }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[etiquetar-platos]", msg.slice(0, 300));
      for (const { d, h } of lote) { await guardarError(d, h, msg).catch(() => {}); fallidos++; }
    }
  };
  // Cada tanda deja margen: una llamada con reintentos por saturación puede tardar ~90 s.
  for (let i = 0; i < lotes.length; i += PARALELO) {
    if (Date.now() > hasta - 100_000) break;
    await Promise.all(lotes.slice(i, i + PARALELO).map(correr));
  }
  return { enAlcance: platos.length, pendientes: pendientes.length, etiquetados, fallidos, quedan: Math.max(0, pendientes.length - etiquetados) };
}

/** Avance para el superadmin (/api/admin/etiquetado): cuántos van, cuántos faltan y los últimos etiquetados. */
export async function estadoBarrido() {
  await asegurarTabla();
  const platos = await platosEnAlcance();
  const ids = platos.map((p) => p.id);
  const filas = ids.length
    ? await prisma.$queryRaw<{ dishId: string; hash: string; estado: string; intentos: number; datos: EtiquetasPlato | null; error: string | null; updatedAt: Date }[]>`SELECT "dishId", "hash", "estado", "intentos", "datos", "error", "updatedAt" FROM "DishTaxonomia" WHERE "dishId" = ANY(${ids}::text[])`
    : [];
  const f = new Map(filas.map((x) => [x.dishId, x]));
  let listos = 0, conError = 0, sinReintentos = 0;
  for (const d of platos) {
    const r = f.get(d.id);
    if (!r || r.hash !== huella(d)) continue;
    if (r.estado === "ok") listos++;
    else { conError++; if (r.intentos >= MAX_INTENTOS) sinReintentos++; }
  }
  const nombre = new Map(platos.map((p) => [p.id, `${p.name} · ${p.restaurant.name}`]));
  const ultimos = filas.filter((x) => x.estado === "ok").sort((a, b) => +b.updatedAt - +a.updatedAt).slice(0, 40).map((x) => ({ plato: nombre.get(x.dishId), ...x.datos }));
  const errores = filas.filter((x) => x.estado === "error").slice(0, 10).map((x) => ({ plato: nombre.get(x.dishId), intentos: x.intentos, error: x.error }));
  return { enAlcance: platos.length, etiquetados: listos, faltan: platos.length - listos, conError, sinReintentos, ultimos, errores };
}

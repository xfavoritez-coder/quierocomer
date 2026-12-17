// «Suelen pedirlo con» en la ficha del producto de la tienda (dueño, dic 2026 · venta cruzada).
// Base: los pedidos reales de la tienda de TODAS las sucursales de la marca (180 días, máx. 3.000 pedidos). Como cada
// sucursal tiene sus propios productos, se comparan por nombre del plato y al final se traducen a los productos de la
// sucursal que se está mirando (lo que esa sucursal no tiene no se sugiere). Se calcula una vez por marca y queda en
// memoria 15 minutos; cada ficha solo lee de ese mapa, así que no le agrega peso a la tienda.
import { prisma } from "@/lib/prisma";
import { resolveBrandIds } from "@/lib/ecommerce/client-segmentation";

type Item = { product_id?: string; quantity?: number; name?: string; dishName?: string };
type Mapa = { pares: Map<string, Map<string, number>>; veces: Map<string, number>; nombrePorId: Map<string, string>; at: number };

const TTL = 15 * 60 * 1000;
const cache = new Map<string, Mapa>();
const enCurso = new Map<string, Promise<Mapa>>();

const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const itemsDe = (v: unknown): Item[] => (Array.isArray(v) ? (v as Item[]) : []);

async function calcular(ids: string[]): Promise<Mapa> {
  const [ords, platos] = await Promise.all([
    prisma.onlineOrder.findMany({
      where: { restaurantId: { in: ids }, source: "ecommerce", status: { not: "CANCELLED" }, createdAt: { gte: new Date(Date.now() - 180 * 864e5) } },
      select: { items: true }, orderBy: { createdAt: "desc" }, take: 3000,
    }),
    prisma.dish.findMany({ where: { restaurantId: { in: ids } }, select: { id: true, name: true } }),
  ]);
  const nombrePorId = new Map<string, string>(platos.map((d: { id: string; name: string }) => [d.id, d.name] as [string, string]));
  const pares = new Map<string, Map<string, number>>();
  const veces = new Map<string, number>(); // plato → en cuántos pedidos aparece
  for (const o of ords as { items: unknown }[]) {
    const ks = new Set<string>();
    for (const it of itemsDe(o.items)) {
      const n = (it.product_id && nombrePorId.get(it.product_id)) || it.name || it.dishName || "";
      const k = norm(n);
      if (k) ks.add(k);
    }
    for (const k of ks) veces.set(k, (veces.get(k) || 0) + 1);
    if (ks.size < 2 || ks.size > 12) continue; // pedidos de un solo plato no dicen nada; los gigantes (eventos) ensucian
    const arr = [...ks];
    for (let i = 0; i < arr.length; i++) for (let j = 0; j < arr.length; j++) {
      if (i === j) continue;
      let m = pares.get(arr[i]);
      if (!m) { m = new Map(); pares.set(arr[i], m); }
      m.set(arr[j], (m.get(arr[j]) || 0) + 1);
    }
  }
  return { pares, veces, nombrePorId, at: Date.now() };
}

async function mapaDe(ids: string[]): Promise<Mapa> {
  const key = [...ids].sort().join(",");
  const c = cache.get(key);
  if (c && Date.now() - c.at < TTL) return c;
  let p = enCurso.get(key);
  if (!p) {
    p = calcular(ids).then((m) => {
      cache.set(key, m);
      if (cache.size > 300) cache.delete(cache.keys().next().value as string);
      return m;
    }).finally(() => enCurso.delete(key));
    enCurso.set(key, p);
  }
  return p;
}

/** Productos de ESTA sucursal que más se piden junto con `productId` (máx. 8, de mejor a peor). */
export async function pedidosJuntoCon(restaurantId: string, productId: string): Promise<string[]> {
  const ids = await resolveBrandIds(restaurantId).catch(() => [restaurantId]);
  const [m, locales] = await Promise.all([
    mapaDe(ids),
    prisma.dish.findMany({ where: { restaurantId, deletedAt: null }, select: { id: true, name: true } }),
  ]);
  const local = new Map<string, string>(); // nombre → producto de esta sucursal
  let base: string | null = null;
  for (const d of locales as { id: string; name: string }[]) {
    const k = norm(d.name);
    if (k && !local.has(k)) local.set(k, d.id);
    if (d.id === productId) base = k;
  }
  if (!base) return [];
  const conteo = m.pares.get(base);
  if (!conteo) return [];
  // Se pide junto al menos 2 veces. Se descuenta un poco lo que va en casi todos los pedidos (salsas, palitos):
  // si no, saldría siempre lo mismo en todas las fichas.
  return [...conteo.entries()]
    .filter(([k, n]) => n >= 2 && k !== base && local.has(k))
    .map(([k, n]) => [k, n / Math.sqrt(m.veces.get(k) || 1)] as const)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => local.get(k)!)
    .filter((id) => id !== productId)
    .slice(0, 8);
}

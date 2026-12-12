// Recomendaciones de la tienda para el cliente con sesión (dueño, dic 2026 · cuenta del cliente, etapa 2):
//   · «Juan, mira esto»: algo que no ha pedido, parecido a lo que más pide (el cliente elige cuál con la carta).
//   · «Quienes piden como tú también piden» (el «gemelo»): clientes con pedidos parecidos y lo que ellos piden que él no.
//     Es anónimo: solo salen productos, nunca quién. Necesita al menos 3 clientes parecidos.
// Base: los últimos pedidos de la tienda de TODAS las sucursales de la marca (dueño, 12 dic 2026: en Kojo, Recoleta
// sola no juntaba suficientes clientes parecidos). Cada sucursal tiene sus propios productos, así que se comparan por
// nombre del plato y al final se traducen a los productos de la sucursal que se está mirando (lo que esa sucursal no
// tiene no se recomienda). 180 días, máx. 3.000 pedidos, en memoria por 15 minutos por marca.
import { prisma } from "@/lib/prisma";
import { resolveBrandIds } from "@/lib/ecommerce/client-segmentation";

type Pool = { porCliente: Map<string, Map<string, number>>; popular: string[]; nClientes: Map<string, number>; at: number };
const cache = new Map<string, Pool>();
const TTL = 15 * 60 * 1000;

type Item = { product_id?: string; quantity?: number; name?: string; dishName?: string };
const itemsDe = (v: unknown): Item[] => (Array.isArray(v) ? (v as Item[]) : []);
/** Nombre de plato comparable entre sucursales: sin tildes, mayúsculas ni espacios de más. */
const norm = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Clave de un ítem: el nombre del plato (de la carta si existe; si no, el que quedó en el pedido). */
function claveDe(it: Item, nombrePorId: Map<string, string>): string | null {
  const n = (it.product_id && nombrePorId.get(it.product_id)) || it.name || it.dishName || "";
  const k = norm(n);
  return k || (it.product_id ? `id:${it.product_id}` : null);
}

async function pool(ids: string[]): Promise<Pool & { nombrePorId: Map<string, string> }> {
  const key = [...ids].sort().join(",");
  const c = cache.get(key) as (Pool & { nombrePorId: Map<string, string> }) | undefined;
  if (c && Date.now() - c.at < TTL) return c;
  const [ords, platos] = await Promise.all([
    prisma.onlineOrder.findMany({
      where: { restaurantId: { in: ids }, source: "ecommerce", status: { not: "CANCELLED" }, createdAt: { gte: new Date(Date.now() - 180 * 864e5) }, customerEmail: { not: null } },
      select: { customerEmail: true, items: true }, orderBy: { createdAt: "desc" }, take: 3000,
    }),
    prisma.dish.findMany({ where: { restaurantId: { in: ids } }, select: { id: true, name: true } }),
  ]);
  const nombrePorId = new Map<string, string>(platos.map((d: { id: string; name: string }) => [d.id, d.name] as [string, string]));
  const porCliente = new Map<string, Map<string, number>>();
  const clientes = new Map<string, Set<string>>(); // plato → clientes distintos que lo pidieron
  for (const o of ords as { customerEmail: string | null; items: unknown }[]) {
    const e = (o.customerEmail || "").trim().toLowerCase();
    if (!e) continue;
    let m = porCliente.get(e);
    if (!m) { m = new Map(); porCliente.set(e, m); }
    for (const it of itemsDe(o.items)) {
      const k = claveDe(it, nombrePorId);
      if (!k) continue;
      m.set(k, (m.get(k) || 0) + (Number(it.quantity) || 1));
      let st = clientes.get(k);
      if (!st) { st = new Set(); clientes.set(k, st); }
      st.add(e);
    }
  }
  const popular = [...clientes.entries()].sort((a, b) => b[1].size - a[1].size).map(([k]) => k);
  const nClientes = new Map([...clientes.entries()].map(([k, st]) => [k, st.size]));
  const p = { porCliente, popular, nClientes, nombrePorId, at: Date.now() };
  cache.set(key, p);
  if (cache.size > 300) cache.delete(cache.keys().next().value as string);
  return p;
}

export type Recomendaciones = {
  masPedidos: { id: string; nombre: string }[]; // lo que más pide (para «Como sueles pedir X»; la tienda salta las salsas)
  pedidos: string[]; // productos que ya pidió (para no recomendárselos)
  gemelo: { ids: string[]; n: number } | null;
  populares: string[];
};

export async function recomendacionesPara(restaurantId: string, email: string): Promise<Recomendaciones> {
  const e = email.trim().toLowerCase();
  const ids = await resolveBrandIds(restaurantId).catch(() => [restaurantId]);
  const [p, propios, locales] = await Promise.all([
    pool(ids),
    // Sus pedidos de siempre en cualquier sucursal de la marca (también los de hace más de 180 días).
    prisma.onlineOrder.findMany({
      where: { restaurantId: { in: ids }, source: "ecommerce", status: { not: "CANCELLED" }, customerEmail: { equals: email, mode: "insensitive" } },
      select: { items: true }, orderBy: { createdAt: "desc" }, take: 40,
    }),
    // Los platos de ESTA sucursal: lo que se recomienda se traduce a ellos.
    prisma.dish.findMany({ where: { restaurantId, deletedAt: null }, select: { id: true, name: true } }),
  ]);
  const local = new Map<string, string>(); // clave → producto de esta sucursal
  for (const d of locales as { id: string; name: string }[]) { const k = norm(d.name); if (k && !local.has(k)) local.set(k, d.id); local.set(`id:${d.id}`, d.id); }
  const aLocal = (ks: string[]) => [...new Set(ks.map((k) => local.get(k)).filter((x): x is string => !!x))];

  const mios = new Map<string, number>();
  const nombres = new Map<string, string>();
  for (const o of propios as { items: unknown }[]) for (const it of itemsDe(o.items)) {
    const k = claveDe(it, p.nombrePorId);
    if (!k) continue;
    mios.set(k, (mios.get(k) || 0) + (Number(it.quantity) || 1));
    if (!nombres.has(k)) nombres.set(k, ((it.product_id && p.nombrePorId.get(it.product_id)) || it.name || it.dishName || "").trim());
  }
  const populares = aLocal(p.popular.filter((k: string) => !mios.has(k))).slice(0, 16);
  if (!mios.size) return { masPedidos: [], pedidos: [], gemelo: null, populares };

  const masPedidos = [...mios.entries()].sort((a, b) => b[1] - a[1])
    .map(([k]) => ({ id: local.get(k) || "", nombre: nombres.get(k) || "" })).filter((x) => x.id).slice(0, 5);
  // Parecido entre clientes: platos en común sobre la raíz del producto de cuántos pidió cada uno (coseno de conjuntos).
  const parecidos: { m: Map<string, number>; sim: number }[] = [];
  for (const [otro, m] of p.porCliente) {
    if (otro === e) continue;
    let comun = 0;
    for (const k of m.keys()) if (mios.has(k)) comun++;
    if (comun) parecidos.push({ m, sim: comun / Math.sqrt(m.size * mios.size) });
  }
  parecidos.sort((a, b) => b.sim - a.sim);
  const top30 = parecidos.slice(0, 30);
  let gemelo: Recomendaciones["gemelo"] = null;
  if (top30.length >= 3) {
    const score = new Map<string, number>();
    for (const { m, sim } of top30) for (const k of m.keys()) if (!mios.has(k)) score.set(k, (score.get(k) || 0) + sim);
    // Se descuenta lo que pide todo el mundo (salsas, bebidas): si no, saldría siempre lo mismo. Probado con pedidos
    // reales de Kojo: sin esto recomendaba Soya y Jengibre; con esto, rolls y promociones parecidas a las suyas.
    const ks = [...score.entries()].filter(([k]) => (p.nClientes.get(k) || 0) >= 3 && local.has(k))
      .map(([k, sc]) => [k, sc / Math.sqrt(p.nClientes.get(k) || 1)] as const)
      .sort((a, b) => b[1] - a[1]).map(([k]) => k);
    const gids = aLocal(ks).slice(0, 12);
    if (gids.length >= 2) gemelo = { ids: gids, n: top30.length };
  }
  return { masPedidos, pedidos: aLocal([...mios.keys()]), gemelo, populares };
}

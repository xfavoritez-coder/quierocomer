// Recomendaciones de la tienda para el cliente con sesión (dueño, dic 2026 · cuenta del cliente, etapa 2):
//   · «Juan, mira esto»: algo que no ha pedido, parecido a lo que más pide (el cliente elige cuál con la carta).
//   · «Quienes piden como tú también piden» (el «gemelo»): clientes con pedidos parecidos y lo que ellos piden que él no.
//     Es anónimo: solo salen productos, nunca quién. Necesita al menos 3 clientes parecidos.
// Base: los últimos pedidos de la tienda del local (180 días, máx. 2.000), en memoria por 15 minutos por local, así una
// visita normal no consulta nada pesado.
import { prisma } from "@/lib/prisma";

type Pool = { porCliente: Map<string, Map<string, number>>; popular: string[]; nClientes: Map<string, number>; at: number };
const cache = new Map<string, Pool>();
const TTL = 15 * 60 * 1000;

type Item = { product_id?: string; quantity?: number };
const itemsDe = (v: unknown): Item[] => (Array.isArray(v) ? (v as Item[]) : []);

async function pool(restaurantId: string): Promise<Pool> {
  const c = cache.get(restaurantId);
  if (c && Date.now() - c.at < TTL) return c;
  const ords = await prisma.onlineOrder.findMany({
    where: { restaurantId, source: "ecommerce", status: { not: "CANCELLED" }, createdAt: { gte: new Date(Date.now() - 180 * 864e5) }, customerEmail: { not: null } },
    select: { customerEmail: true, items: true }, orderBy: { createdAt: "desc" }, take: 2000,
  });
  const porCliente = new Map<string, Map<string, number>>();
  const clientes = new Map<string, Set<string>>(); // producto → clientes distintos que lo pidieron
  for (const o of ords) {
    const e = (o.customerEmail || "").trim().toLowerCase();
    if (!e) continue;
    let m = porCliente.get(e);
    if (!m) { m = new Map(); porCliente.set(e, m); }
    for (const it of itemsDe(o.items)) {
      if (!it.product_id) continue;
      m.set(it.product_id, (m.get(it.product_id) || 0) + (Number(it.quantity) || 1));
      let s = clientes.get(it.product_id);
      if (!s) { s = new Set(); clientes.set(it.product_id, s); }
      s.add(e);
    }
  }
  const popular = [...clientes.entries()].sort((a, b) => b[1].size - a[1].size).map(([id]) => id);
  const nClientes = new Map([...clientes.entries()].map(([id, s]) => [id, s.size]));
  const p = { porCliente, popular, nClientes, at: Date.now() };
  cache.set(restaurantId, p);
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
  const [p, propios] = await Promise.all([
    pool(restaurantId),
    // Sus pedidos de siempre (también los de hace más de 180 días).
    prisma.onlineOrder.findMany({
      where: { restaurantId, source: "ecommerce", status: { not: "CANCELLED" }, customerEmail: { equals: email, mode: "insensitive" } },
      select: { items: true }, orderBy: { createdAt: "desc" }, take: 40,
    }),
  ]);
  const mios = new Map<string, number>();
  const nombres = new Map<string, string>();
  for (const o of propios) for (const it of itemsDe(o.items) as (Item & { name?: string; dishName?: string })[]) {
    if (!it.product_id) continue;
    mios.set(it.product_id, (mios.get(it.product_id) || 0) + (Number(it.quantity) || 1));
    if (!nombres.has(it.product_id)) nombres.set(it.product_id, (it.name || it.dishName || "").trim());
  }
  const populares = p.popular.filter((id) => !mios.has(id)).slice(0, 16);
  if (!mios.size) return { masPedidos: [], pedidos: [], gemelo: null, populares };

  const masPedidos = [...mios.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id]) => ({ id, nombre: nombres.get(id) || "" }));
  // Parecido entre clientes: productos en común sobre la raíz del producto de cuántos pidió cada uno (coseno de conjuntos).
  const parecidos: { m: Map<string, number>; sim: number }[] = [];
  for (const [otro, m] of p.porCliente) {
    if (otro === e) continue;
    let comun = 0;
    for (const id of m.keys()) if (mios.has(id)) comun++;
    if (comun) parecidos.push({ m, sim: comun / Math.sqrt(m.size * mios.size) });
  }
  parecidos.sort((a, b) => b.sim - a.sim);
  const top30 = parecidos.slice(0, 30);
  let gemelo: Recomendaciones["gemelo"] = null;
  if (top30.length >= 3) {
    const score = new Map<string, number>();
    for (const { m, sim } of top30) for (const id of m.keys()) if (!mios.has(id)) score.set(id, (score.get(id) || 0) + sim);
    // Se descuenta lo que pide todo el mundo (salsas, bebidas): si no, saldría siempre lo mismo. Probado con pedidos
    // reales de Kojo: sin esto recomendaba Soya y Jengibre; con esto, rolls y promociones parecidas a las suyas.
    const ids = [...score.entries()].filter(([id]) => (p.nClientes.get(id) || 0) >= 3)
      .map(([id, s]) => [id, s / Math.sqrt(p.nClientes.get(id) || 1)] as const)
      .sort((a, b) => b[1] - a[1]).map(([id]) => id).slice(0, 12);
    if (ids.length >= 2) gemelo = { ids, n: top30.length };
  }
  return { masPedidos, pedidos: [...mios.keys()], gemelo, populares };
}

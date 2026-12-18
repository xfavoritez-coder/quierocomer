// ═══════════════════════════════════════════════════════════
//  Marketplace (demo en quierocomer.com/demo): datos reales.
//  - «Pide online»: locales con Tienda online (ecommerceEnabled). Su carta,
//    precios, agotados y abierto/cerrado salen de getEcommerceStorefront, lo
//    MISMO que usa la tienda (incluye cierres programados y tope de plan).
//  - «Solo carta»: locales con carta en QuieroComer pero sin Tienda online
//    (mismo criterio que el feed: con ficha de Google o destacados).
//  Todo se arma una vez y queda cacheado 60 s, así la página no le pega a la
//  BD en cada visita. Solo lectura: no modifica nada.
// ═══════════════════════════════════════════════════════════
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getEcommerceStorefront } from "@/lib/ecommerce/storefront-data";
import { notasLocales } from "./valoraciones";
import { statsAntojos } from "@/lib/marketplace/antojosFotos";
import { statsMuro } from "@/lib/marketplace/muroStats";
import { CLIENTE_PAGO, idsAprobados } from "@/lib/marketplace/aprobados";

export type MkFee =
  | { mode: "zones"; min: number; zonas: { n: string; fee: number }[] }
  | { mode: "distance"; o: { lat: number; lng: number }; b: number; k: number; m: number; inc: { lat: number; lng: number }[] }
  | null;

export interface MkLocal {
  id: string;
  slug: string;
  n: string; // nombre
  logo: string | null;
  cover: string | null;
  lat: number | null;
  lng: number | null;
  com: string | null; // comuna
  dir: string | null; // dirección
  r: number | null; // nota de Google (no se muestra: QuieroComer usa su propia valoración)
  qv?: [number, number]; // valoración QuieroComer: [promedio, cantidad] (encuesta después de pedir aquí)
  cli: boolean; // tiene Tienda online (se le puede pedir aquí)
  veg: boolean; // local 100% vegano
  open: boolean;
  estado: string | null; // texto cuando está cerrado («Abre a las 18:00», motivo del cierre…)
  prog?: boolean; // acepta pedidos programados (se puede pagar aunque esté cerrado)
  del: boolean; // despacho disponible ahora
  pick: boolean; // retiro disponible ahora
  tDel: string | null; // tiempo de despacho («30-45»)
  tPick: string | null;
  minDel: number;
  minPick: number;
  fee: MkFee;
  carta: string; // link a la carta (QR) del local
  cats: string[]; // categorías de su carta (en orden)
  tel?: string | null; // teléfono para «Llamar» (solo dígitos y +)
  web?: { u: string; pide: boolean; por: string | null } | null; // su web; pide = sirve para pedir online (Justo, Uber Eats…)
}

export interface MkPlato {
  id: string;
  l: string; // id del local
  n: string;
  ds: string;
  p: number; // precio vigente
  op: number | null; // precio tachado (oferta)
  im: string;
  dt: "VEGAN" | "VEGETARIAN" | "OMNIVORE";
  cat: string; // nombre de la categoría
  so: boolean; // agotado
  hero: boolean; // destacado por el local
  oq: 0 | 1 | 2; // modificadores: 0 sin opciones, 1 opcionales, 2 obligatorias (se cargan al abrir el plato)
  tc: string | null; // toteat_code (lo necesita el carrito de la tienda)
  pr: string | null; // promo_id
  hh: boolean; // precio de happy hour
  // Etiquetas para «Mis gustos» (dic 2026): tipo de plato, cocina, «picante», «dulce» y la dieta que vio la IA
  // («vegano», «vegetariano»), separadas por «|». Salen de DishTaxonomia (src/lib/taxonomia/barrido.ts) y de
  // Dish.isSpicy / Dish.isGlutenFree («sin gluten»). Solo viene si hay alguna.
  tg?: string;
  // Momentos del día según la taxonomía v2 (docs/taxonomia.md), en letras: d desayuno, a almuerzo, o once, c cena,
  // s snack (p. ej. "do"). Solo viene en platos etiquetados con la versión 2; sin él, /demo usa las palabras de antes.
  mo?: string;
}

export interface MkData {
  locales: MkLocal[];
  platos: MkPlato[];
  generado: string;
  // Key de navegador de Google Maps (la misma que el superadmin configura en las tiendas y que
  // ya viaja pública en cada tienda online). Nunca la key del servidor.
  mapsKey: string | null;
  // Pedidos reales de la tienda online (últimos 30 días, sin cancelados). Solo ids de platos y
  // conteos, nunca datos de clientes.
  pop: Record<string, number>; // plato → en cuántos pedidos aparece (2 o más)
  jun: Record<string, string[]>; // plato → platos que se piden en los mismos pedidos (2 o más veces)
  // «¿Qué se te antoja?»: vistas y clics de cada foto (últimos 60 días). Clave «antojo|plato» → [vistas, clics].
  fotos?: Record<string, [number, number]>;
  // «Sigue descubriendo» que aprende (últimos 60 días, sin datos personales):
  // plato → [vistas en el muro, clics en el muro, veces abierto, veces agregado]
  st?: Record<string, [number, number, number, number]>;
  // plato → platos que miraron o pidieron las mismas personas (pedidos juntos primero, después vistos juntos)
  co?: Record<string, string[]>;
}

const MAX_PLATOS_TIENDA = 120;
// /demo (dueño, dic 2026): 50 locales en total. Primero todos los clientes (con Tienda online, o con plan pagado y
// solo carta); el resto son locales que no son clientes, elegidos variados (una cocina distinta cada uno) para probar.
const MAX_LOCALES = 50;
const MAX_PLATOS_CLIENTE = 40; // clientes con solo carta: que se vea harto de su carta
const MAX_PLATOS_CARTA = 12; // locales que no son clientes

const okImg = (u: string | null | undefined): u is string => !!u && /^https:\/\//.test(u) && u.length < 400;
// Platos con fotos de muestra del sitio (public/lp): son de prueba, no la carta real del local.
const esEjemplo = (u: string | null | undefined) => !!u && /quierocomer\.com\/lp\//.test(u);
// Logo del local: primero el favicon de la tienda, si no el logo, si no null (el cliente muestra la inicial).
const logoDe = (cfg: unknown, logoUrl: string | null | undefined): string | null => {
  const f = (cfg as { faviconUrl?: unknown } | null)?.faviconUrl;
  const fav = typeof f === "string" ? f.trim() : "";
  if (okImg(fav)) return fav;
  const lg = (logoUrl || "").trim();
  return okImg(lg) ? lg : null;
};
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const corto = (s: string | null | undefined, n = 120) => {
  const t = (s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
};

function textoCerrado(os: { opensAt: string | null; closure: { reason?: string | null } | null; closedByClosure: boolean }): string {
  if (os.closedByClosure && os.closure?.reason) return corto(os.closure.reason, 60);
  if (os.opensAt) return `Abre hoy a las ${os.opensAt}`;
  return "Cerrado ahora";
}

async function enLotes<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += n) out.push(...(await Promise.all(items.slice(i, i + n).map(fn))));
  return out;
}

// «Lo más pedido» y «quienes pidieron esto también pidieron», con pedidos reales.
// Va en su propio caché de 15 minutos: no le pega a la BD cada vez que se refresca abierto/cerrado.
const pedidosReales = unstable_cache(async (ids: string[]): Promise<{ pop: Record<string, number>; jun: Record<string, string[]> }> => {
  const pop: Record<string, number> = {}, jun: Record<string, string[]> = {};
  if (!ids.length) return { pop, jun };
  const ords = await prisma.onlineOrder.findMany({
    where: { restaurantId: { in: ids }, source: "ecommerce", status: { not: "CANCELLED" }, createdAt: { gte: new Date(Date.now() - 30 * 864e5) } },
    select: { items: true }, orderBy: { createdAt: "desc" }, take: 4000,
  });
  const n = new Map<string, number>(), par = new Map<string, Map<string, number>>();
  for (const o of ords) {
    const set = [...new Set((Array.isArray(o.items) ? (o.items as { product_id?: unknown }[]) : []).map((i) => i?.product_id).filter((x): x is string => typeof x === "string" && !!x))];
    for (const id of set) n.set(id, (n.get(id) || 0) + 1);
    if (set.length < 2 || set.length > 12) continue;
    for (const a of set) {
      let m = par.get(a); if (!m) { m = new Map(); par.set(a, m); }
      for (const b of set) if (b !== a) m.set(b, (m.get(b) || 0) + 1);
    }
  }
  for (const [id, c] of n) if (c >= 2) pop[id] = c;
  for (const [a, m] of par) {
    const top = [...m.entries()].filter(([, c]) => c >= 2).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([b]) => b);
    if (top.length) jun[a] = top;
  }
  return { pop, jun };
}, ["mk-demo-pedidos-v1"], { revalidate: 900 });

// Plataformas donde el local recibe pedidos online (para «Pedir online · En Justo»).
const PLATAFORMAS: [RegExp, string][] = [
  [/getjusto\.com|justo\.cl|justo\.pe/i, "Justo"], [/mercat\.cl|mer-cat\.com/i, "Mercat"], [/rappi\.c/i, "Rappi"],
  [/ubereats\.com/i, "Uber Eats"], [/pedidosya\./i, "PedidosYa"], [/(^|\.)fu\.do/i, "Fudo"],
];
const PROVEEDOR_PIDE: Record<string, string> = { Justo: "Justo", Mercat: "Mercat", Rappi: "Rappi", UberEats: "Uber Eats" };
// Web del local (de /admin/proveedores): si es de una plataforma de pedidos o está marcada como link de pedidos, es «Pedir online».
function webDe(website: string | null, esPedido: boolean, proveedor: string | null): MkLocal["web"] {
  const w = (website || "").trim();
  if (!w) return null;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(w) ? w : `https://${w}`); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const por = PLATAFORMAS.find(([re]) => re.test(u.hostname))?.[1] ?? (esPedido && proveedor ? PROVEEDOR_PIDE[proveedor] ?? null : null);
  return { u: u.toString(), pide: esPedido || !!por, por };
}
const telDe = (t: string | null) => { const x = (t || "").replace(/[^\d+]/g, ""); return x.replace(/\D/g, "").length >= 8 ? x : null; };

async function construir(): Promise<MkData> {
  // ── Locales con Tienda online ──────────────────────────────
  // Solo clientes que pagan o locales aprobados (src/lib/marketplace/aprobados.ts): nadie aparece solo.
  const aprobados = await idsAprobados();
  const tiendas = await prisma.restaurant.findMany({
    where: { isActive: true, isDemo: false, isInternal: false, ecommerceEnabled: true, OR: [CLIENTE_PAGO, { id: { in: aprobados } }] },
    select: { slug: true, ecommerceStoreConfig: true, googleRating: true, dietType: true, phone: true },
  });
  const visibles = tiendas.filter((t) => !(t.ecommerceStoreConfig as { hiddenBranch?: boolean } | null)?.hiddenBranch);

  const locales: MkLocal[] = [];
  const platos: MkPlato[] = [];
  const keys = new Map<string, number>();

  const cargadas = await enLotes(visibles, 6, async (t) => {
    try { return { t, d: await getEcommerceStorefront(t.slug) }; } catch { return { t, d: null }; }
  });
  for (const { t, d } of cargadas) {
    if (!d) continue;
    const tn = d.tenant;
    if (tn.googleMapsKey) keys.set(tn.googleMapsKey, (keys.get(tn.googleMapsKey) || 0) + 1);
    const catName = new Map(d.categories.map((c) => [c.id, c.name]));
    const prods = d.products.filter((p) => okImg(p.image_url) && !esEjemplo(p.image_url) && p.price > 0);
    if (prods.length < 3) continue; // tiendas vacías o de prueba sin carta
    const dc = tn.deliveryConfig;
    let fee: MkFee = null;
    if (dc.mode === "distance" && dc.origin) fee = { mode: "distance", o: dc.origin, b: dc.basePrice, k: dc.pricePerKm, m: dc.roundingMult, inc: dc.polygonIncluded };
    else if (tn.deliveryZones.length) fee = { mode: "zones", min: Math.min(...tn.deliveryZones.map((z) => z.fee)), zonas: tn.deliveryZones.map((z) => ({ n: z.name, fee: z.fee })) };
    const os = tn.openStatus;
    locales.push({
      id: tn.id,
      slug: tn.slug,
      n: (tn.branchName && !norm(tn.name).includes(norm(tn.branchName)) ? `${tn.name.trim()} ${tn.branchName.trim()}` : tn.name).trim(),
      logo: logoDe({ faviconUrl: tn.faviconUrl }, tn.logoUrl),
      cover: tn.bannerUrl || prods[0]?.image_url || null,
      lat: dc.origin?.lat ?? tn.lat,
      lng: dc.origin?.lng ?? tn.lng,
      com: tn.commune,
      dir: tn.address,
      r: t.googleRating ?? null,
      cli: true,
      veg: t.dietType === "VEGAN",
      open: os.open,
      estado: os.open ? null : textoCerrado(os),
      prog: tn.scheduledOrdersEnabled === true,
      del: tn.deliveryEnabled,
      pick: tn.pickupEnabled,
      tDel: tn.waitTimeDelivery || tn.waitTime || null,
      tPick: tn.waitTimePickup || tn.waitTime || null,
      minDel: tn.minOrderDelivery || 0,
      minPick: tn.minOrderPickup || 0,
      fee,
      carta: `/qr/${tn.slug}?carta=1`,
      cats: d.categories.map((c) => c.name),
      tel: telDe(t.phone),
    });
    for (const p of prods.slice(0, MAX_PLATOS_TIENDA)) {
      platos.push({
        id: p.id,
        l: tn.id,
        n: p.name,
        ds: corto(p.description),
        p: p.price,
        op: p.original_price && p.original_price > p.price ? p.original_price : null,
        im: p.image_url as string,
        dt: p.diet || "OMNIVORE",
        cat: catName.get(p.category_id) || "",
        so: p.is_sold_out,
        hero: p.is_hero,
        oq: !p.option_groups?.length ? 0 : p.option_groups.some((g) => g.is_required || g.min_select > 0) ? 2 : 1,
        tc: p.toteat_code ?? null,
        pr: p.promo_id ?? null,
        hh: p.is_happy_hour === true,
      });
    }
  }

  // ── Locales «Solo carta» (sin Tienda online) ───────────────
  const platosSel = (take: number) => ({
    where: { isActive: true, deletedAt: null, hiddenFromFeed: false, appOnly: false, price: { gt: 0 }, photos: { isEmpty: false }, category: { isActive: true, dishType: { not: "drink" as const } } },
    select: { id: true, name: true, description: true, price: true, discountPrice: true, photos: true, dishDiet: true, txCuisine: true, txDishType: true, txMealSlot: true, category: { select: { name: true } } },
    orderBy: { position: "asc" as const },
    take,
  });
  const localSel = {
    id: true, slug: true, name: true, logoUrl: true, lat: true, lng: true, commune: true, address: true,
    googleRating: true, dietType: true, ecommerceStoreConfig: true, phone: true, website: true, websiteIsOrderUrl: true, cartaProvider: true,
  } as const;
  const base = { isActive: true, isDemo: false, isInternal: false, ecommerceEnabled: false, lat: { not: null }, lng: { not: null } };
  // Clientes con solo carta: los que pagan (sin los que están en prueba). Sin dirección en el mapa no pueden aparecer
  // (todo en /demo va por distancia): esos hay que completarlos en el panel.
  const esCliente = CLIENTE_PAGO;
  const [clientes, otros] = await Promise.all([
    prisma.restaurant.findMany({ where: { ...base, ...esCliente }, select: { ...localSel, dishes: platosSel(MAX_PLATOS_CLIENTE) }, orderBy: { googleRatingCount: "desc" } }),
    prisma.restaurant.findMany({
      // Los que no son clientes: solo los aprobados para /demo (dueño, dic 2026). Antes entraban solos por reseñas en
      // Google y el etiquetado con IA les gastaba créditos a locales que quizás nunca serían clientes.
      where: { ...base, NOT: esCliente, id: { in: aprobados } },
      select: { ...localSel, dishes: platosSel(MAX_PLATOS_CARTA) },
      orderBy: { googleRatingCount: "desc" },
      take: 300,
    }),
  ]);
  type Carta = (typeof otros)[number];
  const fotosDe = (r: Carta) => r.dishes.filter((x) => okImg(x.photos[0]) && !esEjemplo(x.photos[0]));
  const usadas = new Set<string>(locales.map((l) => norm(l.n).split(/\s+/).slice(0, 2).join(" ")));
  const agregar = (r: Carta, ds: Carta["dishes"]) => {
    usadas.add(norm(r.name).split(/\s+/).slice(0, 2).join(" "));
    locales.push({
      id: r.id, slug: r.slug, n: r.name.trim(), logo: logoDe(r.ecommerceStoreConfig, r.logoUrl), cover: ds[0].photos[0], lat: r.lat, lng: r.lng, com: r.commune, dir: r.address,
      r: r.googleRating ?? null, cli: false, veg: r.dietType === "VEGAN", open: true, estado: null,
      del: false, pick: false, tDel: null, tPick: null, minDel: 0, minPick: 0, fee: null,
      carta: `/qr/${r.slug}?carta=1`, cats: [...new Set(ds.map((x) => x.category.name))],
      tel: telDe(r.phone), web: webDe(r.website, r.websiteIsOrderUrl, r.cartaProvider),
    });
    for (const x of ds) {
      const oferta = x.discountPrice && x.discountPrice > 0 && x.discountPrice < x.price ? x.discountPrice : null;
      platos.push({
        id: x.id, l: r.id, n: x.name, ds: corto(x.description), p: oferta ?? x.price, op: oferta ? x.price : null, im: x.photos[0],
        dt: x.dishDiet, cat: x.category.name, so: false, hero: false, oq: 0, tc: null, pr: null, hh: false,
      });
    }
  };
  // 1) Todos los clientes con carta (con al menos 2 platos con foto; los con foto van primero).
  for (const r of clientes) {
    if ((r.ecommerceStoreConfig as { hiddenBranch?: boolean } | null)?.hiddenBranch) continue;
    const ds = fotosDe(r);
    if (ds.length >= 2) agregar(r, ds);
  }
  // 2) Hasta completar 50: locales que no son clientes, una cocina distinta por vuelta (desayuno, peruana, sushi…),
  //    los con más reseñas en Google primero y sin repetir marca.
  const tipoLocal = (ds: Carta["dishes"]) => {
    if (ds.filter((x) => x.txMealSlot.includes("desayuno")).length >= Math.max(2, ds.length * 0.3)) return "desayuno";
    const n = new Map<string, number>();
    // Bebidas, combos y extras no dicen qué cocina es el local.
    for (const x of ds) { const k = x.txCuisine[0] || x.txDishType.find((t) => !/^(bebida|alcohol|mocktail|jugo|combo|extra)$/.test(t)); if (k) n.set(k, (n.get(k) || 0) + 1); }
    return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "otro";
  };
  const grupos = new Map<string, { r: Carta; ds: Carta["dishes"] }[]>();
  for (const r of otros) {
    if ((r.ecommerceStoreConfig as { hiddenBranch?: boolean } | null)?.hiddenBranch) continue;
    const ds = fotosDe(r);
    if (ds.length < 3) continue;
    const k = tipoLocal(ds);
    grupos.set(k, [...(grupos.get(k) || []), { r, ds }]);
  }
  const filas = [...grupos.values()];
  for (let vuelta = 0; locales.length < MAX_LOCALES && filas.some((g) => g.length > vuelta); vuelta++) {
    for (const g of filas) {
      if (locales.length >= MAX_LOCALES) break;
      const x = g[vuelta];
      if (!x || usadas.has(norm(x.r.name).split(/\s+/).slice(0, 2).join(" "))) continue;
      agregar(x.r, x.ds);
    }
  }

  const mapsKey = [...keys.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  // Solo platos que están en la página (los demás no sirven y harían más pesada la página).
  const hay = new Set(platos.map((d) => d.id));
  const pr = await pedidosReales(locales.filter((l) => l.cli).map((l) => l.id).sort()).catch(() => ({ pop: {}, jun: {} } as { pop: Record<string, number>; jun: Record<string, string[]> }));
  const pop: Record<string, number> = {}, jun: Record<string, string[]> = {};
  for (const [id, c] of Object.entries(pr.pop)) if (hay.has(id)) pop[id] = c;
  // «Los que pidieron lo mismo» ya no se muestra en /demo: no se manda (página más liviana).
  const fotos: Record<string, [number, number]> = {};
  for (const f of await statsAntojos()) if (hay.has(f.plato)) fotos[f.antojo + "|" + f.plato] = [f.vistas, f.clics];
  // Muro: solo platos de la página y con algo de movimiento (la página no se pone pesada).
  const sm = await statsMuro().catch(() => ({ st: {}, co: {} } as Awaited<ReturnType<typeof statsMuro>>));
  const st: Record<string, [number, number, number, number]> = {};
  for (const [id, x] of Object.entries(sm.st)) if (hay.has(id) && x[0] + x[2] + x[3] >= 2) st[id] = x;
  const co: Record<string, string[]> = {};
  for (const id of new Set([...Object.keys(pr.jun), ...Object.keys(sm.co)])) {
    if (!hay.has(id)) continue;
    const l = [...new Set([...(pr.jun[id] || []), ...(sm.co[id] || [])])].filter((x) => hay.has(x)).slice(0, 6);
    if (l.length) co[id] = l;
  }
  const notas = await notasLocales();
  for (const l of locales) if (notas[l.id]) l.qv = notas[l.id];
  await etiquetar(platos);
  return { locales, platos, generado: new Date().toISOString(), mapsKey, pop, jun, fotos, st, co };
}

// «Mis gustos» (dic 2026): etiquetas de la IA de cada plato. Si la tabla todavía no existe (el barrido no ha
// partido) o falla, los platos quedan sin etiquetas y /demo sigue igual que antes.
async function etiquetar(platos: MkPlato[]): Promise<void> {
  const ids = platos.map((d) => d.id);
  if (!ids.length) return;
  const [filas, picantes, sinGluten] = await Promise.all([
    prisma.$queryRaw<{ dishId: string; datos: unknown }[]>`SELECT "dishId", "datos" FROM "DishTaxonomia" WHERE "estado" = 'ok' AND "dishId" = ANY(${ids}::text[])`.catch(() => []),
    prisma.dish.findMany({ where: { id: { in: ids }, isSpicy: true }, select: { id: true } }).catch(() => [] as { id: string }[]),
    // Sin gluten (dic 2026): lo marca el local en el plato (Dish.isGlutenFree).
    prisma.dish.findMany({ where: { id: { in: ids }, isGlutenFree: true }, select: { id: true } }).catch(() => [] as { id: string }[]),
  ]);
  const lista = (x: unknown) => (Array.isArray(x) ? x.filter((y): y is string => typeof y === "string") : []);
  const tg = new Map<string, Set<string>>();
  const LETRA: Record<string, string> = { desayuno: "d", almuerzo: "a", once: "o", cena: "c", snack: "s" };
  const mo = new Map<string, string>();
  const sumar = (id: string, w: string) => { const v = w.trim().toLowerCase(); if (!v || v.length > 30) return; const c = tg.get(id) || new Set<string>(); c.add(v); tg.set(id, c); };
  for (const f of filas) {
    const d = (f.datos && typeof f.datos === "object" ? f.datos : {}) as Record<string, unknown>;
    lista(d.tipo).slice(0, 3).forEach((w) => sumar(f.dishId, w));
    lista(d.cocina).slice(0, 2).forEach((w) => sumar(f.dishId, w));
    lista(d.sabor).filter((w) => w === "picante" || w === "dulce").forEach((w) => sumar(f.dishId, w));
    // El momento de la versión 1 era muy amplio (helados o pan de ajo como desayuno): solo se usa el de la 2 en adelante.
    if (typeof d.v === "number" && d.v >= 2) mo.set(f.dishId, [...new Set(lista(d.momento).map((w) => LETRA[w] || ""))].join("") || "-");
    if (d.dieta === "VEGAN") sumar(f.dishId, "vegano");
    else if (d.dieta === "VEGETARIAN") sumar(f.dishId, "vegetariano");
  }
  for (const x of picantes) sumar(x.id, "picante");
  for (const x of sinGluten) sumar(x.id, "sin gluten");
  for (const d of platos) { const c = tg.get(d.id); if (c?.size) d.tg = [...c].join("|"); const m = mo.get(d.id); if (m) d.mo = m; }
}

/** Datos del marketplace, cacheados 60 s (abierto/cerrado se refresca cada minuto). */
export const cargarMarketplace = unstable_cache(construir, ["mk-demo-v11"], { revalidate: 60, tags: ["mk-demo"] });

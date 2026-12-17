// Catálogo de precios QuieroComer (planes por producto + módulos adicionales). Fuente única para el sitio
// (quierocomer.com/precios) y para la vitrina de Mi suscripción. Precios netos mensuales (+ IVA).

export type ModuloId = "boletas" | "mesas" | "kds" | "inventario" | "finanzas" | "apps" | "repartidores" | "recuperacion" | "reservas" | "app" | "whatsapp" | "dominio";
/** `anual`: `p` se cobra una vez al año (no suma al mes). `unico`: pago único al contratarlo, además de `p`. */
export type Modulo = { id: ModuloId; n: string; p: number; w: string; anual?: boolean; unico?: number };
export type ProductoId = "pos" | "tienda" | "carta" | "loyalty";
export type PlanCat = { id: string; n: string; p: number; tag?: string; suave?: boolean; para: string; f: string[]; inc: ModuloId[]; ref: number; fb?: string[] };
export type Producto = { k: ProductoId; n: string; d: string; planes: PlanCat[] };

export const IVA = 0.19;
export const DCTO_ANUAL = 0.2;

export const MODULOS_CAT: Modulo[] = [
  { id: "boletas", n: "Boletas electrónicas", p: 8900, w: "Boletas y facturas ante el SII" },
  { id: "mesas", n: "Venta en mesas", p: 5900, w: "Salones, cuentas y propinas" },
  { id: "kds", n: "KDS cocina", p: 9900, w: "Los pedidos en pantalla para la cocina" },
  { id: "inventario", n: "Bodega e inventario", p: 9900, w: "Stock, carga de recetas, compras y mermas" },
  { id: "finanzas", n: "Finanzas y conciliación bancaria", p: 14900, w: "Flujo de caja y gastos" },
  { id: "apps", n: "Integración apps de delivery", p: 9900, w: "Uber Eats y PedidosYa en tu POS" },
  { id: "repartidores", n: "App repartidores propios", p: 14900, w: "Seguimiento en vivo y propinas" },
  { id: "recuperacion", n: "Campañas y recuperación", p: 14900, w: "Recuperación automática, campañas por correo y automáticas" },
  { id: "reservas", n: "Reservas", p: 14900, w: "Reservas online, agenda del garzón, confirmación de asistencia y reseñas" },
  { id: "app", n: "App propia con tu marca (iPhone y Android)", p: 14900, unico: 29900, w: "En App Store y Google Play" },
  { id: "whatsapp", n: "Pedidos por WhatsApp", p: 9900, w: "Pedidos desde tu carta digital" },
  { id: "dominio", n: "Dominio .cl propio", p: 10900, anual: true, w: "Tu tienda en turestaurante.cl, con registro y renovación incluidos" },
];
export const modulo = (id: string) => MODULOS_CAT.find((m) => m.id === id);
/** Descripción del módulo con su pago único, si tiene (p. ej. «… · Implementación única $29.900»). */
export const detalleModulo = (m: Modulo) => m.unico ? m.w + ". Implementación única $" + m.unico.toLocaleString("es-CL") : m.w;

/** Lo que se cobra una sola vez al contratar módulos nuevos: los anuales (gratis pagando el plan anual) y los
 *  pagos únicos (p. ej. implementación de la app). Los módulos que vienen incluidos en un plan no pagan nada.
 *  `yaTiene`: módulos que el local ya tenía (esos no se vuelven a cobrar). Misma regla en el panel y en el cobro. */
export function cobrosAlContratar(sel: Seleccion, incluidos: Set<string>, yaTiene: (id: string) => boolean, bonificados?: Set<string>) {
  const items: { id: string; n: string; monto: number; tipo: "anual" | "unico"; gratis?: boolean }[] = [];
  // Bonificado por QuieroComer: tampoco paga el cobro anual ni el pago único.
  sel.modulos.filter((id) => !incluidos.has(id) && !yaTiene(id) && !bonificados?.has(id)).forEach((id) => {
    const m = modulo(id); if (!m) return;
    if (m.anual) items.push({ id, n: m.n, monto: sel.anual ? 0 : m.p, tipo: "anual", gratis: sel.anual });
    if (m.unico) items.push({ id, n: m.n, monto: m.unico, tipo: "unico" });
  });
  return { items, total: items.reduce((a, i) => a + i.monto, 0) };
}

type PlanBase = Omit<PlanCat, "ref">;
const BASE: { k: ProductoId; n: string; d: string; planes: PlanBase[] }[] = [
  { k: "pos", n: "Punto de venta", d: "Vende en tu local: caja, comandas y cocina.", planes: [
    { id: "basico", n: "Básico", p: 19900, para: "Para empezar a vender en tu local.", f: ["Venta rápida, retiro y delivery", "Impresión de comandas", "Caja y arqueo", "Reportes y estadísticas avanzadas", "Usuarios ilimitados", "Carta QR digital gratis"], inc: [] },
    { id: "avanzado", n: "Avanzado", p: 34900, para: "Para locales con mesas y cocina.", f: ["Todo lo de Básico"], inc: ["boletas", "mesas", "kds", "inventario"] },
    { id: "premium", n: "Profesional", p: 49900, tag: "Todo incluido", suave: true, para: "Para locales con delivery o sucursales.", f: ["Todo lo de Avanzado", "Multisucursal"], inc: ["boletas", "mesas", "kds", "inventario", "finanzas", "apps", "repartidores"] },
  ] },
  { k: "tienda", n: "Tienda online", d: "Tu tienda propia, 0% comisión. El plan va por pedidos al mes.", planes: [
    { id: "tienda-pequeno", n: "Tienda 100", p: 19900, para: "Hasta 100 pedidos al mes.", f: ["Tienda con tu marca, 0% comisión", "Webpay, MercadoPago y Flow", "Panel de pedidos y comandas", "Cupones y encuestas", "Integración con Toteat"], inc: [] },
    { id: "tienda-crecer", n: "Tienda 500", p: 49900, para: "Hasta 500 pedidos al mes.", f: ["Todo lo de Tienda 100"], inc: ["repartidores"] },
    { id: "tienda-alto", n: "Tienda ilimitada", p: 89900, tag: "Todo incluido", suave: true, para: "Sin límite de pedidos.", f: ["Todo lo de Tienda 500"], inc: ["repartidores", "recuperacion", "app"] },
  ] },
  { k: "carta", n: "Carta digital", d: "La página de tu local en el celular de cada cliente.", planes: [
    { id: "carta-gratis", n: "Carta gratis", p: 0, para: "Tu carta QR, hoy mismo.", f: ["Carta QR digital", "1 diseño de carta", "Edita platos y precios"], inc: [] },
    { id: "carta-inteligente", n: "Carta inteligente", p: 25900, para: "Una carta que vende más.", f: ["Todos los diseños", "Destacados, ofertas y anuncios", "Multilenguaje", "Llamar al garzón", "Valoraciones y estadísticas"], inc: [] },
  ] },
  { k: "loyalty", n: "Loyalty", d: "Que tus clientes vuelvan por su próximo premio.", planes: [
    { id: "loyalty", n: "Loyalty", p: 19900, tag: "Un solo plan", suave: true, para: "Tarjeta de fidelización en el celular.", f: ["Apple Wallet y Google Wallet", "Sellos, puntos y niveles", "Saludo de cumpleaños automático", "Aviso al pasar cerca del local", "Mails personalizados"], inc: [] },
  ] },
];

/** Valor de referencia: precio base del producto (POS) o del propio plan, más los módulos que trae incluidos. */
/** Textos del plan: los fijos más «Implementación de la app gratis» si trae la app incluida (su pago único no se cobra). */
function textosPlan(fb: string[], inc: ModuloId[]): string[] {
  const app = modulo("app");
  return inc.includes("app") && app?.unico ? [...fb, `Implementación de la app gratis ($${app.unico.toLocaleString("es-CL")})`] : [...fb];
}
export const PRODUCTOS_CAT: Producto[] = BASE.map((pr) => ({
  ...pr,
  planes: pr.planes.map((pl) => ({ ...pl, fb: pl.f, f: textosPlan(pl.f, pl.inc), ref: pl.inc.length ? (pr.k === "pos" ? pr.planes[0].p : pl.p) + pl.inc.reduce((a, i) => a + (modulo(i)?.p || 0), 0) : 0 })),
}));
/** Módulos que trae cada plan según el código (lo que se usa si /admin/planes no dice otra cosa). */
export const INC_CODIGO: Record<string, ModuloId[]> = Object.fromEntries(BASE.flatMap((pr) => pr.planes.map((pl) => [pl.id, [...pl.inc]])));
export const producto = (k: ProductoId) => PRODUCTOS_CAT.find((p) => p.k === k)!;

/** Descuento por juntar productos pagados (con precio > 0): 2 → 10%, 3 → 15%, 4 → 20%. */
export const dctoCombo = (n: number) => (n >= 4 ? 20 : n === 3 ? 15 : n === 2 ? 10 : 0);
export const COMBOS: [n: number, pct: number][] = [[2, 10], [3, 15], [4, 20]];
/** Descuento multisucursal (dueño, dic 2026): se gana pagando JUNTAS varias sucursales en un mismo pago
 *  (Mi suscripción › Todas). Cubre todo lo del local. 2 → 10% · 3-4 → 15% · 5 o más → 20%. */
export const TRAMOS_MULTI: [desde: number, hasta: number | null, pct: number][] = [[2, 2, 10], [3, 4, 15], [5, null, 20]];
export const dctoMulti = (n: number) => TRAMOS_MULTI.find(([d, h]) => n >= d && (h == null || n <= h))?.[2] ?? 0;
export type TramoMulti = { desde: number; pct: number };
/** Tramos editados en /admin/planes: se reemplazan en el lugar (el «hasta» de cada uno es el «desde» del siguiente − 1). */
export function aplicarMulti(t: TramoMulti[] | null | undefined) {
  if (!Array.isArray(t)) return;
  const ok = t.map((x) => ({ desde: Math.round(Number(x?.desde)), pct: Math.round(Number(x?.pct)) }))
    .filter((x) => x.desde >= 2 && x.pct >= 0 && x.pct <= 90).sort((a, b) => a.desde - b.desde)
    .filter((x, i, a) => i === 0 || x.desde !== a[i - 1].desde);
  const nuevo = ok.map((x, i): [number, number | null, number] => [x.desde, ok[i + 1] ? ok[i + 1].desde - 1 : null, x.pct]);
  if (JSON.stringify(nuevo) === JSON.stringify(TRAMOS_MULTI)) return;
  TRAMOS_MULTI.splice(0, TRAMOS_MULTI.length, ...nuevo);
  versionPrecios++;
}

/** Pagos únicos o por uso (informativos). La implementación de la app sale del pago único de /admin/planes
 *  (antes estaba escrita fija en $29.900 aunque en /admin/planes no hubiera pago único). */
export function pagosUnicos(): [n: string, v: string][] {
  const app = modulo("app");
  return [
    ...(app?.unico ? [["Implementación de la app propia", `$${app.unico.toLocaleString("es-CL")} una vez`] as [string, string]] : []),
    ["Instalación de redes", "$1.000 el metro"],
  ];
}
/** Neto mensual mínimo por sucursal para el descuento multisucursal (editable en /admin/planes; igual que el servidor). */
let minimoMultiCat = 19900;
export const minimoMulti = () => minimoMultiCat;

export type Seleccion = { planes: Partial<Record<ProductoId, string | null>>; modulos: string[]; anual: boolean };
export type Cuenta = {
  lineas: { k: ProductoId; n: string; s: string; inc: string[]; p: number }[];
  mods: Modulo[]; sumP: number; sumE: number; n: number; pct: number; desc: number;
  mes: number; anu: number; total: number; yr: number; yrB: number; ahorro: number; ref: number; incluidos: Set<string>;
  /** Descuento especial del local (lo pone el superadmin con nombre), ya aplicado en `mes`. */
  promo: Promo | null;
  /** Parte bonificada por QuieroComer (planes o módulos que el superadmin dejó en $0), ya restada en `mes`. */
  bono: number;
  /** Ids del catálogo de lo bonificado que está en la selección. */
  bonificados: Set<string>;
};

/** Parte del total neto que se bonifica: proporcional a la lista bonificada, después de combo y promo.
 *  Misma regla en la vitrina y en el servidor (lib/billing/bonos.ts, calculateMonthlyTotal). */
export function montoBono(subtotalLista: number, totalNet: number, listaBonificada: number): number {
  if (subtotalLista <= 0 || totalNet <= 0 || listaBonificada <= 0) return 0;
  return Math.min(totalNet, Math.round((Math.min(listaBonificada, subtotalLista) * totalNet) / subtotalLista));
}

/** La cuenta de la vitrina, con los mismos números del sitio: combos, pago anual −20% y dominio gratis pagando anual. */
/** Descuento especial con nombre (p. ej. «Cliente inicial»): monto fijo neto al mes. */
/** `pct` > 0: porcentaje sobre lo que elija (después del combo); si no, `monto` fijo neto al mes. */
export type Promo = { nombre: string; monto: number; pct?: number };

/** `bonos`: ids (de pricing_config o del catálogo) bonificados por QuieroComer para este local. */
export function calcular(sel: Seleccion, promo?: Promo | null, bonos?: Iterable<string> | null): Cuenta {
  const bon = new Set<string>();
  for (const b of bonos || []) bon.add(idCatalogo(b));
  const bonificados = new Set<string>();
  let listaBon = 0;
  const incluidos = new Set<string>();
  const lineas: Cuenta["lineas"] = [];
  let sumP = 0, refT = 0, n = 0;
  PRODUCTOS_CAT.forEach((pr) => {
    const id = sel.planes[pr.k]; if (!id) return;
    const pl = pr.planes.find((x) => x.id === id); if (!pl) return;
    pl.inc.forEach((i) => incluidos.add(i));
    sumP += pl.p; if (pl.p > 0) n++; refT += pl.ref || pl.p;
    if (bon.has(pl.id)) { bonificados.add(pl.id); listaBon += pl.p; }
    lineas.push({ k: pr.k, n: pr.n === pl.n ? pr.n : `${pr.n} · ${pl.n}`, s: pl.inc.length ? "Incluye " + pl.inc.map((i) => modulo(i)!.n).join(", ") : "", inc: pl.inc.map((i) => modulo(i)!.n), p: pl.p });
  });
  const pct = dctoCombo(n);
  const desc = Math.round((sumP * pct) / 100);
  const extra = sel.modulos.filter((i) => !incluidos.has(i)).map((i) => modulo(i)).filter(Boolean) as Modulo[];
  const yrB = extra.filter((m) => m.anual && !bon.has(m.id)).reduce((a, m) => a + m.p, 0); // bonificado: no se cobra
  const yr = sel.anual ? 0 : yrB;
  const mods = extra.filter((m) => !m.anual);
  const sumE = mods.reduce((a, m) => a + m.p, 0);
  extra.forEach((m) => { if (bon.has(m.id)) { bonificados.add(m.id); if (!m.anual) listaBon += m.p; } });
  const bruto = sumP - desc + sumE;
  const pm = !promo || bruto <= 0 ? 0
    : promo.pct && promo.pct > 0 ? Math.round((bruto * Math.min(100, promo.pct)) / 100)
    : promo.monto > 0 ? Math.min(promo.monto, bruto) : 0;
  const bono = montoBono(sumP + sumE, bruto - pm, listaBon);
  const mes = bruto - pm - bono;
  refT += sumE;
  const anu = sel.anual ? Math.round(mes * DCTO_ANUAL) : 0;
  const total = mes - anu;
  return { lineas, mods, sumP, sumE, n, pct, desc, mes, anu, total, yr, yrB, ahorro: refT - total, ref: refT, incluidos, promo: pm ? { nombre: promo!.nombre, monto: pm, ...(promo!.pct ? { pct: promo!.pct } : {}) } : null, bono, bonificados };
}

/** Id de cada plan o módulo del catálogo en pricing_config (lo que se guarda en BillingSubscription.itemId).
 *  Los planes del POS y de la tienda usan el mismo id. Carta gratis no se contrata: es no tener carta inteligente. */
export const CONFIG_ID: Record<string, string> = {
  "carta-inteligente": "f1c00df6-bd21-4938-8a59-1df30d67206c",
  loyalty: "loyalty",
  boletas: "2531166d-b3be-4efc-bd32-3a25f373994c",
  mesas: "660fc144-d13b-4b49-b1c8-2940bd30361d",
  kds: "kds",
  inventario: "inventario",
  finanzas: "finanzas",
  apps: "99922c88-9a57-4a3e-9787-0a965cf91213",
  repartidores: "049ffb16-5b73-4515-8131-63fd4d39c98b",
  recuperacion: "87bd789c-a022-431b-a6ff-6c663e113b0c",
  reservas: "reservas",
  app: "app-propia",
  whatsapp: "d812571e-4a3e-416c-8162-2e9c1c66a16a",
  dominio: "dominio",
};
export const idConfig = (id: string) => CONFIG_ID[id] || id;
/** Ids antiguos que siguen en billing_subscription de producción → id del catálogo actual. */
export const ID_ANTIGUO: Record<string, string> = { "pos-inicial": "basico", "pos-evolucion": "avanzado", "pos-expande": "premium", "apps-delivery": "apps", "carta-qr": "carta-inteligente", "pedidos-wa": "whatsapp" };
/** Nombre legible de un ítem de suscripción (planes y módulos, también los ids antiguos). */
export function nombreItem(itemId: string, nombre?: string | null): string {
  const id = ID_ANTIGUO[itemId] || idCatalogo(itemId);
  for (const pr of PRODUCTOS_CAT) {
    const pl = pr.planes.find((x) => x.id === id);
    if (pl) return pr.k === "pos" ? `POS ${pl.n}` : pl.n;
  }
  const m = modulo(id);
  if (m) return m.n;
  return nombre && nombre !== itemId ? nombre : itemId;
}
export const idCatalogo = (cfgId: string) => Object.keys(CONFIG_ID).find((k) => CONFIG_ID[k] === cfgId) || cfgId;
export const categoriaDe = (k: ProductoId): string | null => (k === "pos" ? "__plans" : k === "tienda" ? "tienda-online" : null);

/** Módulos (ids de pricing_config) que vienen incluidos en estos planes (ids de pricing_config o del catálogo).
 *  Misma regla que la vitrina: lo incluido va en $0. */
export function incluidosDePlanes(ids: Iterable<string>): Set<string> {
  const set = new Set([...ids].map(idCatalogo));
  const out = new Set<string>();
  PRODUCTOS_CAT.forEach((pr) => pr.planes.forEach((pl) => { if (set.has(pl.id)) pl.inc.forEach((i) => out.add(idConfig(i))); }));
  return out;
}

/** Selección actual de un local a partir de sus suscripciones activas (itemId de pricing_config). */
export function seleccionDe(subs: { itemId: string }[]): Seleccion {
  const ids = new Set(subs.map((s) => idCatalogo(s.itemId)));
  const planes: Seleccion["planes"] = {};
  PRODUCTOS_CAT.forEach((pr) => { const pl = pr.planes.find((x) => x.p > 0 && ids.has(x.id)); if (pl) planes[pr.k] = pl.id; });
  // La carta gratis la tienen todos los locales (dueño, dic 2026): siempre aparece marcada si no tiene la pagada.
  if (!planes.carta) planes.carta = "carta-gratis";
  const inc = calcular({ planes, modulos: [], anual: false }).incluidos;
  const modulos = [...ids].filter((m) => !!modulo(m) && !inc.has(m));
  return { planes, modulos, anual: false };
}

/** ¿Son la misma selección? (planes, módulos y forma de pago) */
export function mismaSeleccion(a: Seleccion, b: Seleccion) {
  const pa = PRODUCTOS_CAT.every((pr) => (a.planes[pr.k] || null) === (b.planes[pr.k] || null));
  const ma = [...a.modulos].sort().join(), mb = [...b.modulos].sort().join();
  return pa && ma === mb && a.anual === b.anual;
}

// ── Precios vivos ────────────────────────────────────────────────────────────────────────────────────────
// Los precios que se editan en /admin/planes (pricing_config) mandan: se aplican sobre este catálogo en el
// servidor (getPricing) y en el navegador (usePrecios / Mi suscripción). Los textos y lo que incluye cada plan
// siguen aquí. «Anual» y «Pago único» también vienen de /admin/planes.
type PrecioCfg = { id: string; price: number; modulos?: string[]; name?: string; features?: string[] };
let versionPrecios = 0;
export const versionDePrecios = () => versionPrecios;
export function aplicarPrecios(cfg: { plans?: PrecioCfg[]; addons?: PrecioCfg[]; multisucursal?: TramoMulti[]; multisucursalMinimo?: number } | null | undefined) {
  if (!cfg) return;
  aplicarMulti(cfg.multisucursal);
  if (typeof cfg.multisucursalMinimo === "number" && Number.isFinite(cfg.multisucursalMinimo) && cfg.multisucursalMinimo >= 0 && cfg.multisucursalMinimo !== minimoMultiCat) { minimoMultiCat = cfg.multisucursalMinimo; versionPrecios++; }
  const precioDe = (lista: PrecioCfg[] | undefined, id: string) => {
    const x = lista?.find((i) => i.id === id);
    return x && typeof x.price === "number" && Number.isFinite(x.price) && x.price >= 0 ? Math.round(x.price) : null;
  };
  let cambio = false;
  MODULOS_CAT.forEach((m) => {
    const c = (cfg.addons as (PrecioCfg & { cobro?: string; unico?: number })[] | undefined)?.find((i) => i.id === idConfig(m.id));
    if (!c) return;
    // Un anual sin «Anual» marcado en /admin/planes es la config antigua (dominio en $0): se respeta el de aquí.
    if (m.anual && c.cobro !== "anual") return;
    const anual = c.cobro === "anual";
    const p = precioDe(cfg.addons, idConfig(m.id));
    if (p != null && p !== m.p) { m.p = p; cambio = true; }
    // El nombre que se pone en /admin/planes manda en todas partes (dic 2026).
    const nom = typeof c.name === "string" ? c.name.trim() : "";
    if (nom && nom !== m.n) { m.n = nom; cambio = true; }
    if (anual !== !!m.anual) { m.anual = anual; cambio = true; }
    // El pago único de /admin/planes manda: vacío = sin pago único (antes quedaba el del código, $29.900 de la
    // app, y se cobraba aunque en /admin/planes no apareciera).
    const u = Math.round(Number(c.unico) || 0);
    if ((u || undefined) !== m.unico) { m.unico = u || undefined; cambio = true; }
  });
  PRODUCTOS_CAT.forEach((pr) => pr.planes.forEach((pl) => {
    if (pl.p === 0) return; // Carta gratis
    const p = pr.k === "pos" || pr.k === "tienda" ? precioDe(cfg.plans, pl.id) : precioDe(cfg.addons, idConfig(pl.id));
    if (p != null && p !== pl.p) { pl.p = p; cambio = true; }
    // Módulos incluidos: los que se marcan en /admin/planes mandan sobre los del código (dic 2026).
    if (pr.k === "pos" || pr.k === "tienda") {
      const mods = cfg.plans?.find((x) => x.id === pl.id)?.modulos;
      const inc = (Array.isArray(mods) ? mods.filter((i) => MODULOS_CAT.some((m) => m.id === i)) : INC_CODIGO[pl.id] || []) as ModuloId[];
      if (inc.join() !== pl.inc.join()) { pl.inc = inc; cambio = true; }
    }
    // Nombre y textos desde /admin/planes. En POS y Tienda los textos se arman con los módulos incluidos, así
    // que de ahí solo se toma el nombre; en Carta y Loyalty también la lista de lo que incluye.
    const c = pr.k === "pos" || pr.k === "tienda" ? cfg.plans?.find((x) => x.id === pl.id) : cfg.addons?.find((x) => x.id === idConfig(pl.id));
    const nom = typeof c?.name === "string" ? c.name.trim() : "";
    if (nom && nom !== pl.n) { pl.n = nom; cambio = true; }
    if (pr.k !== "pos" && pr.k !== "tienda" && Array.isArray(c?.features)) {
      const fs = c!.features.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim());
      if (fs.length && fs.join("|") !== (pl.fb || []).join("|")) { pl.fb = fs; cambio = true; }
    }
    const f = textosPlan(pl.fb || pl.f, pl.inc);
    if (f.join("|") !== pl.f.join("|")) { pl.f = f; cambio = true; }
  }));
  if (!cambio) return;
  PRODUCTOS_CAT.forEach((pr) => pr.planes.forEach((pl) => {
    pl.ref = pl.inc.length ? (pr.k === "pos" ? pr.planes[0].p : pl.p) + pl.inc.reduce((a, i) => a + (modulo(i)?.p || 0), 0) : 0;
  }));
  versionPrecios++;
}

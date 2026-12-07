// Catálogo de precios QuieroComer (planes por producto + módulos adicionales). Fuente única para el sitio
// (quierocomer.com/precios) y para la vitrina de Mi suscripción. Precios netos mensuales (+ IVA).

export type ModuloId = "boletas" | "mesas" | "kds" | "inventario" | "finanzas" | "apps" | "repartidores" | "recuperacion" | "app" | "whatsapp" | "dominio";
export type Modulo = { id: ModuloId; n: string; p: number; w: string; anual?: boolean };
export type ProductoId = "pos" | "tienda" | "carta" | "loyalty";
export type PlanCat = { id: string; n: string; p: number; tag?: string; suave?: boolean; para: string; f: string[]; inc: ModuloId[]; ref: number };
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
  { id: "recuperacion", n: "Recuperación de clientes", p: 12900, w: "Cupones a quienes dejaron de pedir" },
  { id: "app", n: "App propia con tu marca (iPhone y Android)", p: 14900, w: "En App Store y Google Play. Implementación única $49.900" },
  { id: "whatsapp", n: "Pedidos por WhatsApp", p: 4900, w: "Pedidos desde tu carta digital" },
  { id: "dominio", n: "Dominio .cl propio", p: 19900, anual: true, w: "Tu tienda en turestaurante.cl, con registro y renovación incluidos" },
];
export const modulo = (id: string) => MODULOS_CAT.find((m) => m.id === id);

type PlanBase = Omit<PlanCat, "ref">;
const BASE: { k: ProductoId; n: string; d: string; planes: PlanBase[] }[] = [
  { k: "pos", n: "Punto de venta", d: "Vende en tu local: caja, comandas y cocina.", planes: [
    { id: "basico", n: "Básico", p: 19900, para: "Para empezar a vender en tu local.", f: ["Venta rápida, retiro y delivery", "Impresión de comandas", "Caja y arqueo", "Reportes y estadísticas avanzadas", "Usuarios ilimitados", "Carta QR digital gratis"], inc: [] },
    { id: "avanzado", n: "Avanzado", p: 34900, tag: "Recomendado", para: "Para locales con mesas y cocina.", f: ["Todo lo de Básico"], inc: ["boletas", "mesas", "kds", "inventario"] },
    { id: "premium", n: "Profesional", p: 49900, tag: "Todo incluido", suave: true, para: "Para locales con delivery o sucursales.", f: ["Todo lo de Avanzado", "Multisucursal"], inc: ["boletas", "mesas", "kds", "inventario", "finanzas", "apps", "repartidores"] },
  ] },
  { k: "tienda", n: "Tienda online", d: "Tu tienda propia, 0% comisión. El plan va por pedidos al mes.", planes: [
    { id: "tienda-pequeno", n: "Tienda 100", p: 19900, para: "Hasta 100 pedidos al mes.", f: ["Tienda con tu marca, 0% comisión", "Webpay, MercadoPago y Flow", "Panel de pedidos y comandas", "Cupones y encuestas", "Integración con Toteat"], inc: [] },
    { id: "tienda-crecer", n: "Tienda 500", p: 49900, tag: "Recomendado", para: "Hasta 500 pedidos al mes.", f: ["Todo lo de Tienda 100"], inc: ["repartidores"] },
    { id: "tienda-alto", n: "Tienda ilimitada", p: 89900, tag: "Todo incluido", suave: true, para: "Sin límite de pedidos.", f: ["Todo lo de Tienda 500", "Implementación de la app gratis ($49.900)"], inc: ["repartidores", "recuperacion", "app"] },
  ] },
  { k: "carta", n: "Carta digital", d: "La página de tu local en el celular de cada cliente.", planes: [
    { id: "carta-gratis", n: "Carta gratis", p: 0, para: "Tu carta QR, hoy mismo.", f: ["Carta QR digital", "1 diseño de carta", "Edita platos y precios"], inc: [] },
    { id: "carta-inteligente", n: "Carta inteligente", p: 25900, tag: "Todo incluido", suave: true, para: "Una carta que vende más.", f: ["Todos los diseños", "Destacados, ofertas y anuncios", "Multilenguaje", "Llamar al garzón", "Valoraciones y estadísticas"], inc: ["whatsapp"] },
  ] },
  { k: "loyalty", n: "Loyalty", d: "Que tus clientes vuelvan por su próximo premio.", planes: [
    { id: "loyalty", n: "Loyalty", p: 19900, tag: "Un solo plan", suave: true, para: "Tarjeta de fidelización en el celular.", f: ["Apple Wallet y Google Wallet", "Sellos, puntos y niveles", "Saludo de cumpleaños automático", "Aviso al pasar cerca del local", "Mails personalizados"], inc: [] },
  ] },
];

/** Valor de referencia: precio base del producto (POS) o del propio plan, más los módulos que trae incluidos. */
export const PRODUCTOS_CAT: Producto[] = BASE.map((pr) => ({
  ...pr,
  planes: pr.planes.map((pl) => ({ ...pl, ref: pl.inc.length ? (pr.k === "pos" ? pr.planes[0].p : pl.p) + pl.inc.reduce((a, i) => a + (modulo(i)?.p || 0), 0) : 0 })),
}));
export const producto = (k: ProductoId) => PRODUCTOS_CAT.find((p) => p.k === k)!;

/** Descuento por juntar productos pagados (con precio > 0): 2 → 10%, 3 → 15%, 4 → 20%. */
export const dctoCombo = (n: number) => (n >= 4 ? 20 : n === 3 ? 15 : n === 2 ? 10 : 0);
export const COMBOS: [n: number, pct: number][] = [[2, 10], [3, 15], [4, 20]];

/** Pagos únicos o por uso (informativos). */
export const PAGOS_UNICOS: [n: string, v: string][] = [
  ["Implementación de la app propia", "$49.900 una vez"],
  ["Delivery con courier", "por envío"],
  ["Instalación de redes", "$1.000 el metro"],
];

export type Seleccion = { planes: Partial<Record<ProductoId, string | null>>; modulos: string[]; anual: boolean };
export type Cuenta = {
  lineas: { k: ProductoId; n: string; s: string; p: number }[];
  mods: Modulo[]; sumP: number; sumE: number; n: number; pct: number; desc: number;
  mes: number; anu: number; total: number; yr: number; yrB: number; ahorro: number; ref: number; incluidos: Set<string>;
};

/** La cuenta de la vitrina, con los mismos números del sitio: combos, pago anual −20% y dominio gratis pagando anual. */
export function calcular(sel: Seleccion): Cuenta {
  const incluidos = new Set<string>();
  const lineas: Cuenta["lineas"] = [];
  let sumP = 0, refT = 0, n = 0;
  PRODUCTOS_CAT.forEach((pr) => {
    const id = sel.planes[pr.k]; if (!id) return;
    const pl = pr.planes.find((x) => x.id === id); if (!pl) return;
    pl.inc.forEach((i) => incluidos.add(i));
    sumP += pl.p; if (pl.p > 0) n++; refT += pl.ref || pl.p;
    lineas.push({ k: pr.k, n: `${pr.n} · ${pl.n}`, s: pl.inc.length ? "Incluye " + pl.inc.map((i) => modulo(i)!.n).join(", ") : "", p: pl.p });
  });
  const pct = dctoCombo(n);
  const desc = Math.round((sumP * pct) / 100);
  const extra = sel.modulos.filter((i) => !incluidos.has(i)).map((i) => modulo(i)).filter(Boolean) as Modulo[];
  const yrB = extra.filter((m) => m.anual).reduce((a, m) => a + m.p, 0);
  const yr = sel.anual ? 0 : yrB;
  const mods = extra.filter((m) => !m.anual);
  const sumE = mods.reduce((a, m) => a + m.p, 0);
  const mes = sumP - desc + sumE;
  refT += sumE;
  const anu = sel.anual ? Math.round(mes * DCTO_ANUAL) : 0;
  const total = mes - anu;
  return { lineas, mods, sumP, sumE, n, pct, desc, mes, anu, total, yr, yrB, ahorro: refT - total, ref: refT, incluidos };
}

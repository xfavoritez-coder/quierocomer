import { getPlatformSetting, setPlatformSetting } from "@/lib/platformSettings";

/**
 * Precios de QuieroComer (planes, add-ons, implementación y otros cobros).
 * Solo el superadmin los edita desde /admin/precios. Se guardan como JSON en
 * PlatformSetting (key "pricing_config"). Si no hay nada guardado, se usa
 * DEFAULT_PRICING (sembrado desde el Excel "Precios QuieroComer.com").
 */

export interface PricePlan {
  id: string;
  name: string;
  price: number; // CLP / mes
  features: string[];
  subtitle?: string;     // Subtítulo editable bajo el precio (ej: "+ $9.900 implementación única"). Si no se setea, se autogenera desde implementation.
  recommended?: boolean; // Marca el plan como "Recomendado" (resaltado). Solo uno por grupo.
  priceFrom?: boolean;   // Muestra un "Desde" pequeño antes del precio (ej: "Desde $19.900 /mes").
  includedAddons?: string[]; // IDs de add-ons incluidos en este plan (su precio se suma al total).
  addonPrices?: Record<string, number>; // Monto a usar por add-on incluido en ESTE plan (override; si no, el precio del add-on).
  offerPrice?: number;   // Precio oferta (promo). Si se setea, se muestra como precio final y el sumado va tachado.
  categoryId?: string;   // Sección donde se muestra ("__plans", "__addons", o id de una categoría custom). Vacío = sección por defecto de su pool.
  highlightedFeatures?: string[]; // Textos de características resaltadas (se muestran con ★ y en negrita).
  comingSoon?: boolean;  // Marca el módulo/extra como "Próximamente" (badge; aún no disponible para contratar).
  cobro?: "anual";       // Módulos: "anual" = `price` se cobra una vez al año (nunca suma al cobro mensual). Vacío = mensual.
  unico?: number;        // Módulos: pago único al contratarlo (p. ej. implementación de la app), además de su precio.
  modulos?: string[];    // Planes POS/Tienda: módulos del catálogo que trae incluidos (ids de src/lib/precios/catalogo.ts). Sin valor: los del código.
}

export interface PricingCategory {
  id: string;
  title: string;
  subtitle?: string;
}

export interface PriceLine {
  id: string;
  label: string;
  price: number; // CLP
  note?: string;
}

export interface PricingHeadings {
  plansTitle?: string;
  plansSub?: string;
  addonsTitle?: string;
  addonsSub?: string;
}

export const DEFAULT_HEADINGS: Required<PricingHeadings> = {
  plansTitle: "Planes POS",
  plansSub: "Suscripción mensual.",
  addonsTitle: "Módulos y extras",
  addonsSub: "Módulos que se contratan aparte o se suman a un plan.",
};

export interface PricingConfig {
  plans: PricePlan[];          // Planes de ecommerce (mensual)
  addons: PricePlan[];         // Paquetes / add-ons
  implementation: PriceLine[]; // Implementación (pago único)
  extras: PriceLine[];         // Otros cobros variables
  headings?: PricingHeadings;  // Títulos/subtítulos de las secciones por defecto
  categories?: PricingCategory[]; // Secciones/categorías custom (además de las 2 por defecto)
  multisucursal?: { desde: number; pct: number }[]; // Descuento por pagar varias sucursales juntas
  multisucursalMinimo?: number; // Neto mensual mínimo de una sucursal para contar en el descuento (anti sucursales fantasma)
}

const KEY = "pricing_config";

/** Lo que incluye Campañas y recuperación (ver renombrarCampanas). */
const CAMPANAS_FEATURES = ["Recuperación automática de clientes", "Campañas por correo a tus clientes", "Automáticas: bienvenida, cumpleaños y cliente fiel"];
/** Módulo Reservas (dic 2026, ver agregarReservas). */
const RESERVAS_ADDON = { id: "reservas", name: "Reservas", price: 14900, features: ["Página de reservas con tu marca", "Agenda del día para el garzón", "Mesas del salón asignadas solas", "Confirmación de asistencia por correo", "Encuesta: 5 estrellas a Google, el resto a reseña interna", "Clientes con visitas y no-shows"] };
export const DEFAULT_PRICING: PricingConfig = {
  plans: [
    // ── Planes POS ──
    { id: "pos-inicial", name: "Inicial", price: 19900, categoryId: "__plans", features: [
      "Tomar pedidos de venta rápida, retiro o delivery",
      "Reportes básicos",
      "Impresión de comandas",
      "Carta QR básica",
      "Usuarios ilimitados",
      "Arqueo de caja",
      "Integración Repartidores Uber y PedidosYa",
      "Servicio de soporte",
    ] },
    { id: "pos-evolucion", name: "Evolución", price: 39900, categoryId: "__plans", recommended: true, highlightedFeatures: ["Todo lo del plan Inicial"], features: [
      "Todo lo del plan Inicial",
      "Reportes de ventas y clientes",
      "Bodega",
      "Control de inventario",
      "Registro de gastos",
      "Carga de recetas y recetario",
      "Multicaja",
      "Gestión de clientes y proveedores",
      "Reportes avanzados, gráficos y estadísticos",
    ] },
    { id: "pos-expande", name: "Expande", price: 49900, categoryId: "__plans", highlightedFeatures: ["Todo lo del plan Inicial y Evolución"], features: [
      "Todo lo del plan Inicial y Evolución",
      "Conciliación bancaria",
      "Arqueo de caja ciego",
      "Pantalla KDS",
      "Multi-sucursal",
    ] },
    // ── Tienda Online ──
    { id: "tienda-pequeno", name: "Pequeño para empezar", price: 19900, categoryId: "tienda-online", highlightedFeatures: ["Hasta 100 pedidos/mes"], features: [
      "Hasta 100 pedidos/mes",
      "0% comisión de venta",
      "Integración con Webpay, MercadoPago y Flow",
      "Creación de cupones",
      "Imprimir comandas",
      "Reportes de ventas",
      "Sugerencias inteligentes",
      "Recuperación de clientes",
      "Integración con Toteat",
      "Encuestas a clientes",
      "20% descuento por sucursal adicional",
    ] },
    { id: "tienda-crecer", name: "Para crecer", price: 49900, categoryId: "tienda-online", recommended: true, highlightedFeatures: ["Hasta 500 pedidos/mes"], features: [
      "Hasta 500 pedidos/mes",
      "Todas las características del plan anterior",
    ] },
    { id: "tienda-alto", name: "Alto volumen", price: 89900, categoryId: "tienda-online", highlightedFeatures: ["Pedidos ilimitados"], features: [
      "Pedidos ilimitados",
      "Todas las características del plan anterior",
    ] },
  ],
  addons: [
    { id: "carta-qr", name: "Carta QR Inteligente", price: 25900, features: ["Carta digital interactiva", "Estadísticas", "Multi-idioma"] },
    { id: "pedidos-wa", name: "Pedidos por WhatsApp", price: 3100, features: ["Carta de pedidos por WhatsApp"] },
    { id: "loyalty", name: "Loyalty", price: 15900, features: ["Tarjeta de sellos digital", "Apple & Google Wallet", "Campañas automáticas"] },
    { id: "apps-delivery", name: "Integración Apps Delivery", price: 6900, features: ["Uber Eats, PedidosYa, Rappi"] },
    { id: "repartidores", name: "App Repartidores propios", price: 9900, features: ["App para tu flota", "Tracking en vivo"] },
    { id: "mesas", name: "Venta en mesas", price: 3900, features: ["Gestión de mesas", "Cuentas por mesa", "Comanda a cocina"] },
    { id: "recuperacion", name: "Campañas y recuperación", price: 14900, features: CAMPANAS_FEATURES },
    { ...RESERVAS_ADDON, features: [...RESERVAS_ADDON.features] },
    { id: "boletas", name: "Emisión de boletas electrónica", price: 5990, features: ["Boletas válidas ante SII", "Facturas electrónicas", "Integrado con el POS"] },
    { id: "inventario", name: "Inventario", price: 6900, features: ["Stock de cada insumo", "Recetas con su costo", "Compras y proveedores", "Conteo físico y mermas"] },
    { id: "finanzas", name: "Finanzas", price: 4900, features: ["Flujo de caja", "Conciliación bancaria", "Gastos por categoría"] },
  ],
  implementation: [],
  extras: [
    { id: "redes", label: "Instalación de redes e impresoras", price: 1000, note: "Por metro de cable de red" },
    { id: "wpp-msg", label: "WhatsApp enviado al cliente", price: 30, note: "Por mensaje enviado" },
    { id: "stickers", label: "Impresión de Stickers QR", price: 5000, note: "5x5 cm, 24 unidades" },
  ],
  headings: {
    plansTitle: "Planes POS",
    plansSub: "Suscripción mensual.",
    addonsTitle: "Módulos y extras",
    addonsSub: "Módulos que se contratan aparte o se suman a un plan.",
  },
  categories: [
    { id: "tienda-online", title: "Tienda Online", subtitle: "Plan de tienda online. Incluye todas las características listadas." },
  ],
};

function cleanPlans(a: unknown): PricePlan[] {
  if (!Array.isArray(a)) return [];
  return a.map((x, i) => {
    const o = (x || {}) as Record<string, unknown>;
    const subtitle = String(o.subtitle || "").trim();
    const includedAddons = Array.isArray(o.includedAddons) ? o.includedAddons.map((x) => String(x)).filter(Boolean) : [];
    const addonPrices: Record<string, number> = {};
    if (o.addonPrices && typeof o.addonPrices === "object") {
      for (const [id, v] of Object.entries(o.addonPrices as Record<string, unknown>)) {
        const n = Math.max(0, Math.round(Number(v) || 0));
        if (n > 0 && includedAddons.includes(id)) addonPrices[id] = n; // solo guardo overrides de add-ons realmente incluidos
      }
    }
    const offerPrice = Math.max(0, Math.round(Number(o.offerPrice) || 0));
    const categoryId = String(o.categoryId || "").trim();
    const features = Array.isArray(o.features) ? o.features.map((f) => String(f)).filter((f) => f.trim() !== "") : [];
    const highlightedFeatures = Array.isArray(o.highlightedFeatures)
      ? o.highlightedFeatures.map((x) => String(x)).filter((x) => features.some((f) => f.trim().toLowerCase() === x.trim().toLowerCase()))
      : [];
    return {
      id: String(o.id || `p${i}`),
      name: String(o.name || "").trim(),
      price: Math.max(0, Math.round(Number(o.price) || 0)),
      features,
      ...(subtitle ? { subtitle } : {}),
      ...(o.recommended === true ? { recommended: true } : {}),
      ...(o.priceFrom === true ? { priceFrom: true } : {}),
      ...(includedAddons.length ? { includedAddons } : {}),
      ...(Object.keys(addonPrices).length ? { addonPrices } : {}),
      ...(offerPrice > 0 ? { offerPrice } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(highlightedFeatures.length ? { highlightedFeatures } : {}),
      ...(o.comingSoon === true ? { comingSoon: true } : {}),
      ...(o.cobro === "anual" ? { cobro: "anual" as const } : {}),
      ...(Math.round(Number(o.unico) || 0) > 0 ? { unico: Math.round(Number(o.unico)) } : {}),
      ...(Array.isArray(o.modulos) ? { modulos: [...new Set(o.modulos.map((x) => String(x)).filter(Boolean))] } : {}),
    };
  });
}

function cleanLines(a: unknown): PriceLine[] {
  if (!Array.isArray(a)) return [];
  return a.map((x, i) => {
    const o = (x || {}) as Record<string, unknown>;
    const note = String(o.note || "").trim();
    return {
      id: String(o.id || `l${i}`),
      label: String(o.label || "").trim(),
      price: Math.max(0, Math.round(Number(o.price) || 0)),
      ...(note ? { note } : {}),
    };
  });
}

function cleanHeadings(h: unknown): PricingHeadings | undefined {
  const o = (h || {}) as Record<string, unknown>;
  const pick = (v: unknown) => { const s = String(v ?? "").trim(); return s || undefined; };
  const out: PricingHeadings = {
    ...(pick(o.plansTitle) ? { plansTitle: pick(o.plansTitle) } : {}),
    ...(pick(o.plansSub) ? { plansSub: pick(o.plansSub) } : {}),
    ...(pick(o.addonsTitle) ? { addonsTitle: pick(o.addonsTitle) } : {}),
    ...(pick(o.addonsSub) ? { addonsSub: pick(o.addonsSub) } : {}),
  };
  return Object.keys(out).length ? out : undefined;
}

function cleanCategories(a: unknown): PricingCategory[] {
  if (!Array.isArray(a)) return [];
  return a
    .map((x, i) => {
      const o = (x || {}) as Record<string, unknown>;
      const subtitle = String(o.subtitle || "").trim();
      return { id: String(o.id || `cat${i}`), title: String(o.title || "").trim(), ...(subtitle ? { subtitle } : {}) };
    })
    .filter((c) => c.id);
}

function normalize(p: unknown): PricingConfig {
  const o = (p || {}) as Record<string, unknown>;
  const headings = cleanHeadings(o.headings);
  const categories = cleanCategories(o.categories);
  return {
    plans: cleanPlans(o.plans),
    addons: cleanPlans(o.addons),
    implementation: cleanLines(o.implementation),
    extras: cleanLines(o.extras),
    ...(headings ? { headings } : {}),
    ...(categories.length ? { categories } : {}),
    ...(Array.isArray(o.multisucursal) ? { multisucursal: (o.multisucursal as { desde?: unknown; pct?: unknown }[])
      .map((x) => ({ desde: Math.round(Number(x?.desde)), pct: Math.round(Number(x?.pct)) }))
      .filter((x) => Number.isFinite(x.desde) && x.desde >= 2 && Number.isFinite(x.pct) && x.pct >= 0 && x.pct <= 90)
      .sort((a, b) => a.desde - b.desde) } : {}),
    ...(Number.isFinite(Number(o.multisucursalMinimo)) && Number(o.multisucursalMinimo) >= 0 ? { multisucursalMinimo: Math.round(Number(o.multisucursalMinimo)) } : {}),
  };
}

// Caché en memoria: getPricing se llama muchas veces por request (una por sucursal).
// 30s de TTL evita queries repetidas a platformSetting.
let _pricingCache: { data: PricingConfig; ts: number } | null = null;
const PRICING_TTL = 30_000;

export async function getPricing(): Promise<PricingConfig> {
  if (_pricingCache && Date.now() - _pricingCache.ts < PRICING_TTL) return _pricingCache.data;
  const raw = await getPlatformSetting(KEY);
  if (!raw) return DEFAULT_PRICING;
  try {
    const cfg = normalize(JSON.parse(raw));
    // Auto-merge: si no tiene categoría tienda-online, agregar planes y categoría desde defaults
    const hasTienda = (cfg.categories || []).some(c => c.id === "tienda-online");
    if (!hasTienda && DEFAULT_PRICING.categories?.length) {
      const defTiendaPlans = DEFAULT_PRICING.plans.filter(p => p.categoryId === "tienda-online");
      const defTiendaCat = DEFAULT_PRICING.categories!.find(c => c.id === "tienda-online");
      if (defTiendaCat && defTiendaPlans.length) {
        cfg.plans = [...cfg.plans, ...defTiendaPlans];
        cfg.categories = [...(cfg.categories || []), defTiendaCat];
        // Auto-migrate addons if still using old ones
        if (cfg.addons.length <= 2) {
          cfg.addons = DEFAULT_PRICING.addons;
        }
        // Update headings
        cfg.headings = { ...cfg.headings, plansTitle: "Planes POS", plansSub: "Suscripción mensual." };
        // Persist the migration
        await setPlatformSetting(KEY, JSON.stringify(normalize(cfg)));
      }
    }
    renombrarCampanas(cfg);
    agregarReservas(cfg);
    aplicarPrecios(cfg); // los precios de /admin/planes mandan también en el catálogo de Mi suscripción
    _pricingCache = { data: cfg, ts: Date.now() };
    return cfg;
  } catch {
    _pricingCache = { data: DEFAULT_PRICING, ts: Date.now() };
    return DEFAULT_PRICING;
  }
}

/** Campañas y recuperación (dueño, dic 2026): el add-on que antes se llamaba «Recuperación de clientes» ahora trae
 *  también Campañas y Automáticas. Si en /admin/planes sigue con el nombre antiguo, se muestra con el nuevo (y su
 *  nueva lista de lo que incluye) en todas partes; si el superadmin lo renombra, manda lo que escribió. */
function renombrarCampanas(cfg: PricingConfig) {
  for (const a of cfg.addons || []) {
    if ((a.id === "recuperacion" || a.id === "87bd789c-a022-431b-a6ff-6c663e113b0c" || /recuperaci[oó]n/i.test(a.name)) && /^\s*recuperaci[oó]n de clientes\s*$/i.test(a.name)) {
      a.name = "Campañas y recuperación";
      a.features = CAMPANAS_FEATURES;
    }
  }
}

/** Reservas (dueño, dic 2026): módulo nuevo. La config guardada en producción (pricing_config) no lo trae, y sin él no
 *  se puede contratar (validarItems exige que el ítem exista). Si falta, se agrega solo en memoria con su precio
 *  base; no se guarda nada. Cuando el superadmin lo edite en /admin/planes, manda lo que quede guardado. */
function agregarReservas(cfg: PricingConfig) {
  if (!Array.isArray(cfg.addons)) cfg.addons = [];
  if (cfg.addons.some((a) => a.id === RESERVAS_ADDON.id)) return;
  cfg.addons.push({ ...RESERVAS_ADDON, features: [...RESERVAS_ADDON.features] });
}

export async function setPricing(cfg: PricingConfig): Promise<void> {
  _pricingCache = null;
  await setPlatformSetting(KEY, JSON.stringify(normalize(cfg)));
}
import { aplicarPrecios } from "@/lib/precios/catalogo";

// ═══════════════════════════════════════════════════════════
//  Storefront del Ecommerce — carga y mapea los datos del
//  restaurante (Restaurant / Category / Dish) al shape que
//  usa el diseño clásico 1.0 (portado de Servio).
// ═══════════════════════════════════════════════════════════
import { gruposRepetibles } from "@/lib/modificadores/repetibles";
import { unstable_cache } from "next/cache";
import { datosTransferenciaDe, type DatosTransferencia } from "@/lib/ecommerce/transferencia";
import { anunciosDe, anunciosDeHorarios, type Anuncio } from "@/lib/ecommerce/anuncios";
import { prisma } from "@/lib/prisma";
import { direccionConDetalle } from "@/lib/communeUtils";
import { filasApp, ocultosEnCanal, preciosEnCanal, visibleEnApp } from "@/lib/carta/canales";
import { parseDeliveryZones, parseDeliveryConfig, type DeliveryZone, type DeliveryConfig } from "@/lib/ecommerce/delivery";
import { parseEcommerceConfig } from "@/lib/ecommerce/config";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import type { Prisma } from "@prisma/client";
import { parseAccompConfig, type AccompConfig } from "@/lib/ecommerce/accompaniments";
import { parseHours, resolveAvailability, DAY_KEYS, type OpenStatus, type DayHours } from "@/lib/ecommerce/hours";
import { activeHappyHours, bestHappyHourPrice, appliesToChannel } from "@/lib/happyHour";

export interface StoreTenant {
  id: string;
  slug: string;
  name: string;
  branchName: string | null; // nombre de sucursal dentro de la marca (ej. "Recoleta")
  logoUrl: string | null;
  bannerUrl: string | null;
  appAndroidUrl: string | null; // enlace a la app en Google Play (menú del ecommerce)
  appIosUrl: string | null; // enlace a la app en App Store (iPhone)
  primaryColor: string;
  headerBgColor: string;
  pageBgColor: string;
  storeFont?: string | null; // tipografía elegida (null = la del tema)
  pageBgImageUrl?: string | null; // foto de fondo (temas claros)
  pageBgImageVeil?: number;
  categoryColor: string;
  notesEnabled: boolean;
  itemNotesEnabled: boolean; // nota por producto en el modal (config tienda online)
  posShowDescriptions: boolean; // mostrar descripción de productos en "Tomar pedidos"
  address: string | null;
  whatsapp: string | null;
  phone: string | null;
  instagram: string | null;
  tiktok: string | null;
  facebook: string | null;
  youtube: string | null;
  googleMapsUrl: string | null;
  lat: number | null;
  lng: number | null;
  website: string | null;
  contactEmail: string | null;
  // Overrides para la página de Política de Privacidad (null = usa address/whatsapp/contactEmail).
  privacyEmail: string | null;
  privacyPhone: string | null;
  privacyAddress: string | null;
  favoritesEnabled: boolean;
  theme: "base" | "impact" | "modern"; // tema visual del storefront
  bannerProductIds: string[]; // productos destacados del banner (tema impact)
  customDomain: string | null; // dominio propio de la tienda (null = usa quierocomer.com/ecommerce/<slug>)
  faviconUrl: string | null; // favicon propio (null = usa el logo)
  gtmId: string | null; // Google Tag Manager container id (null = sin GTM)
  metaPixelId: string | null; // Meta (Facebook) Pixel ID (null = sin Pixel)
  pageTitle: string | null; // <title> personalizado (null = default)
  metaDescription: string | null; // meta description personalizada (null = default)
  brandSlug: string | null; // marca multisucursal (null = tienda independiente)
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  waitTime: string | null;
  waitTimePickup: string; // tiempo estimado retiro
  waitTimeDelivery: string; // tiempo estimado delivery
  minAmount: number | null;
  minOrderPickup: number; // mínimo de compra para retiro (0 = sin mínimo)
  minOrderDelivery: number; // mínimo de compra para delivery (0 = sin mínimo)
  paymentMethods: string[];
  /** Datos bancarios para pagar por transferencia (null = no configurados). */
  transferencia: DatosTransferencia | null;
  /** Anuncios activos para la cinta de arriba (la tienda filtra por día/hora en el navegador). */
  anuncios: Anuncio[];
  deliveryZones: DeliveryZone[]; // solo zonas activas (modo "zones")
  deliveryConfig: DeliveryConfig; // modo "distance" (polígono + km)
  googleMapsKey: string | null; // key de navegador para autocompletar direcciones
  accompaniments: AccompConfig; // acompañamientos del checkout
  openStatus: OpenStatus; // estado abierto/cerrado según horario
  weeklyHours: DayHours[] | null; // horario semanal (índice 0=Dom … 6=Sáb); null = siempre abierto (sin horario)
  scheduledOrdersEnabled: boolean; // el local acepta pedidos programados
  scheduleMaxDaysAhead: number; // días hacia adelante que se puede programar
  showTableMenu: boolean; // mostrar "Carta mesa" en el menú (link a /qr/<slug>)
  showWhatsApp: boolean; // mostrar botón flotante de WhatsApp
  showPhone: boolean; // mostrar teléfono de contacto
  primaryCategory: string | null; // categoría culinaria principal (para JSON-LD servesCuisine)
  commune: string | null; // comuna del local (para JSON-LD)
}

export interface StoreCategory {
  id: string;
  name: string;
  position: number;
}

export interface StoreOptionValue {
  id: string;
  name: string;
  price_delta: number;
  toteat_modifier_code: string | null;
  is_sold_out: boolean;
}

export interface StoreOptionGroup {
  id: string;
  name: string;
  is_required: boolean;
  min_select: number;
  max_select: number;
  /** Se puede elegir la misma opción varias veces (− / +). Ver lib/modificadores/repetibles. */
  allow_repeat?: boolean;
  values: StoreOptionValue[];
}

export interface StoreProduct {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  detailed_description: string | null; // descripción larga (lista tipo "Incluye")
  price: number;
  original_price: number | null; // precio tachado (si hay oferta)
  is_happy_hour?: boolean; // el precio vigente viene de un happy hour activo
  image_url: string | null;
  is_sold_out: boolean;
  is_hero: boolean; // destacado (para el banner del tema impact)
  daily_badge: boolean; // cinta "Solo hoy" visible en la tarjeta
  new_badge: boolean;  // cinta "Nuevo" visible en la tarjeta
  toteat_code: string | null;
  hidden?: boolean; // inactivo/oculto para el cliente (solo en gestión de carta)
  hide_from_ordering?: boolean; // oculto SOLO de la tienda online (sigue en carta QR y POS); solo en gestión
  is_active?: boolean; // false = deshabilitado en TODAS partes (isActive); solo en gestión
  diet: "OMNIVORE" | "VEGAN" | "VEGETARIAN"; // tipo de dieta del plato
  option_groups: StoreOptionGroup[];
  promo_id?: string | null; // oferta activa hoy sobre este plato (para analytics)
}

export interface StorefrontData {
  tenant: StoreTenant;
  categories: StoreCategory[];
  products: StoreProduct[];
  pages: import("./page-blocks").EcommercePageData[];
}


// ── Precio y disponibilidad vigentes de un plato ───────────────────────────
// Extraído para compartir la MISMA lógica entre la carga completa del catálogo
// (cacheada) y la capa "en vivo" (loadEcommerceLive), y que no diverjan.
type ActiveHHs = ReturnType<typeof activeHappyHours>;
// precioCanal (Mi carta › Tabla de precios, ProductoCanal.precio de «tienda» o «pos»): si existe,
// REEMPLAZA a d.price como precio regular y todo lo demás se calcula sobre él:
//  - discountPrice (precio fijo de oferta): solo se aplica si es menor que el precio del canal (gana el menor).
//  - Happy hour: % y monto fijo se descuentan del precio del canal; precio fijo solo si es menor (bestHappyHourPrice).
//  - Precio exclusivo app (appPrice): sigue mandando en la app (es más específico que el canal).
// Sin precioCanal (null/undefined) el resultado es EXACTAMENTE el de siempre.
// OJO: el checkout (/api/ecommerce/checkout) replica esta misma regla; si cambias una, cambia la otra.
export function dishEffectivePricing(
  d: { id: string; categoryId: string; price: number; discountPrice: number | null; appPrice?: number | null },
  activeHHs: ActiveHHs,
  fromApp?: boolean,
  precioCanal?: number | null,
): { price: number; original_price: number | null; is_happy_hour: boolean } {
  const regular = precioCanal != null && precioCanal > 0 ? precioCanal : d.price;
  // Precio exclusivo en la app: si existe y la visita viene de la app, ES el precio
  // (reemplaza oferta/happy hour). Se muestra el precio normal tachado si es menor.
  if (fromApp === true && d.appPrice != null && d.appPrice > 0) {
    return { price: d.appPrice, original_price: d.appPrice < regular ? regular : null, is_happy_hour: false };
  }
  // discountPrice = oferta (menor). Happy hour (si activo) compite: gana el menor.
  const offer = d.discountPrice != null && d.discountPrice > 0 && d.discountPrice < regular ? d.discountPrice : null;
  const hhPrice = activeHHs.length ? bestHappyHourPrice({ id: d.id, categoryId: d.categoryId, price: regular }, activeHHs) : null;
  const effective = Math.min(offer ?? regular, hhPrice ?? regular);
  const hasOffer = effective < regular;
  return { price: hasOffer ? effective : regular, original_price: hasOffer ? regular : null, is_happy_hour: hhPrice != null };
}
/** Precio a mostrar cuando hay una oferta (Promotion) activa con promoPrice.
 *  Sin precio de canal: igual que siempre (manda el promoPrice, tachado originalPrice o el precio base).
 *  Con precio de canal: el promoPrice es un precio fijo → gana el menor entre él y el precio del canal
 *  (ya con oferta/happy hour); el tachado es el precio del canal. */
function promoPricing(
  promo: { promoPrice: number | null; originalPrice: number | null } | null | undefined,
  pricing: { price: number; original_price: number | null; is_happy_hour: boolean },
  precioBase: number,
  precioCanal: number | null,
): { price: number; original_price: number | null; is_happy_hour: boolean } {
  if (promo?.promoPrice == null) return pricing;
  if (precioCanal == null || !(precioCanal > 0)) {
    // El tachado solo se muestra si de verdad es mayor que el precio de la oferta
    // (ej. «Miércoles Mix» con el mismo precio que el normal: no se tacha nada).
    const antes = promo.originalPrice ?? precioBase;
    return { price: promo.promoPrice, original_price: antes > promo.promoPrice ? antes : null, is_happy_hour: false };
  }
  return promo.promoPrice < pricing.price ? { price: promo.promoPrice, original_price: precioCanal, is_happy_hour: false } : pricing;
}
export function dishSoldOut(d: { soldOut: boolean | null; stockCountdown: number | null }): boolean {
  return d.soldOut === true || (d.stockCountdown != null && d.stockCountdown <= 0);
}

// Resuelve el restaurante por su `slug` (dominio principal) o por su dominio propio
// guardado en ecommerceStoreConfig.customDomain (cuando el request llega por haruna.cl).
// `key` es el slug o el host, según de dónde venga la request (lo decide el middleware).
function restaurantByKey(key: string): Prisma.RestaurantWhereInput {
  return { OR: [{ slug: key }, { ecommerceStoreConfig: { path: ["customDomain"], equals: key } }] };
}

/** Devuelve el brandSlug de un local sin tocar el cache (para page.tsx como fallback). */
export async function loadBrandSlugForSlug(key: string): Promise<string | null> {
  const r = await prisma.restaurant.findFirst({ where: restaurantByKey(key), select: { ecommerceStoreConfig: true } });
  return parseStoreConfig(r?.ecommerceStoreConfig).brandSlug;
}

/** Solo el tenant (para el checkout), sin cargar el catálogo. */
export async function loadEcommerceTenant(slug: string, opts?: { previa?: boolean }): Promise<StoreTenant | null> {
  const r = await prisma.restaurant.findFirst({
    where: restaurantByKey(slug),
    select: {
      id: true, slug: true, name: true, logoUrl: true, orderingBannerUrl: true, appAndroidUrl: true, appIosUrl: true,
      cartaAccentColor: true, address: true, commune: true, primaryCategory: true, whatsapp: true, phone: true, instagram: true, tiktok: true, facebook: true, youtube: true, googleMapsUrl: true, lat: true, lng: true, website: true,
      owner: { select: { email: true } },
      orderingDelivery: true, orderingWaitTime: true, orderingMinAmount: true,
      orderingPaymentMethods: true, ecommerceEnabled: true, ecommerceDeliveryZones: true, ecommerceDeliveryConfig: true, ecommerceConfig: true, ecommerceStoreConfig: true, ecommerceAccompaniments: true, ecommerceHours: true,
    },
  });
  // previa: vista previa del dueño (lib/ecommerce/vistaPrevia), aunque la tienda no esté activada.
  if (!r || (!r.ecommerceEnabled && !opts?.previa)) return null;
  const store = parseStoreConfig(r.ecommerceStoreConfig, { accent: r.cartaAccentColor, paymentMethods: (r.orderingPaymentMethods || "").split(",").map((s) => s.trim()).filter(Boolean), minOrder: r.orderingMinAmount ?? null, waitTime: r.orderingWaitTime });
  const hours = parseHours(r.ecommerceHours);
  const avail = resolveAvailability(hours, { deliveryEnabled: store.deliveryEnabled, pickupEnabled: store.pickupEnabled });
  return {
    id: r.id, slug: r.slug, name: r.name, branchName: store.branchName, logoUrl: store.storeLogoUrl ?? r.logoUrl, bannerUrl: store.bannerUrl ?? r.orderingBannerUrl, appAndroidUrl: r.appAndroidUrl ?? null, appIosUrl: r.appIosUrl ?? null,
    primaryColor: store.primaryColor, headerBgColor: store.headerBgColor, pageBgColor: store.pageBgColor, storeFont: store.storeFont, pageBgImageUrl: store.pageBgImageUrl, pageBgImageVeil: store.pageBgImageVeil, categoryColor: store.categoryColor, notesEnabled: store.notesEnabled, itemNotesEnabled: store.itemNotesEnabled, posShowDescriptions: store.posShowDescriptions,
    address: direccionConDetalle(r.address, (r.ecommerceStoreConfig as { addressDetail?: string } | null)?.addressDetail), whatsapp: r.whatsapp, phone: r.phone,
    instagram: r.instagram, tiktok: (r as any).tiktok ?? null, facebook: (r as any).facebook ?? null, youtube: (r as any).youtube ?? null, googleMapsUrl: (r as any).googleMapsUrl ?? null, lat: r.lat ?? null, lng: r.lng ?? null, website: r.website, contactEmail: r.owner?.email ?? null, privacyEmail: store.privacyEmail, privacyPhone: store.privacyPhone, privacyAddress: store.privacyAddress, favoritesEnabled: store.favoritesEnabled, theme: store.theme, bannerProductIds: store.bannerProductIds, customDomain: store.customDomain, faviconUrl: store.faviconUrl, gtmId: store.gtmId, metaPixelId: store.metaPixelId, pageTitle: store.pageTitle, metaDescription: store.metaDescription, brandSlug: store.brandSlug,
    deliveryEnabled: avail.deliveryEnabled, pickupEnabled: avail.pickupEnabled,
    waitTime: r.orderingWaitTime, waitTimePickup: store.waitTimePickup, waitTimeDelivery: store.waitTimeDelivery, minAmount: r.orderingMinAmount ?? null, minOrderPickup: store.minOrderPickup, minOrderDelivery: store.minOrderDelivery,
    paymentMethods: store.paymentMethods,
    transferencia: datosTransferenciaDe(r.ecommerceStoreConfig),
    anuncios: anunciosDe(r.ecommerceStoreConfig),
    deliveryZones: parseDeliveryZones(r.ecommerceDeliveryZones).filter((z) => z.active),
    deliveryConfig: parseDeliveryConfig(r.ecommerceDeliveryConfig),
    googleMapsKey: parseEcommerceConfig(r.ecommerceConfig).googleMaps?.apiKey || null,
    accompaniments: parseAccompConfig(r.ecommerceAccompaniments),
    openStatus: avail.openStatus,
    weeklyHours: hours.enabled ? DAY_KEYS.map((k) => hours.days[k]) : null,
    scheduledOrdersEnabled: store.scheduledOrdersEnabled,
    scheduleMaxDaysAhead: store.scheduleMaxDaysAhead,
    showTableMenu: store.showTableMenu,
    showWhatsApp: store.showWhatsApp,
    showPhone: store.showPhone,
    primaryCategory: r.primaryCategory ?? null,
    commune: r.commune ?? null,
  };
}

/**
 * Igual que loadEcommerceTenant pero CACHEADO (unstable_cache) por slug. Solo trae CONFIG del
 * local (horarios, zonas, métodos de pago, colores) — nada de precios/stock, que van por la capa
 * viva. Se usa en el flujo de alto tráfico (checkout, privacidad, agregar-widget) para no pegar a
 * la BD en cada visita: era `restaurant.findFirst` sin caché en cada carga y aparecía entre las
 * rutas que saturaban el pool (P2024). Se invalida al instante al editar la tienda
 * (revalidateEcommerce → tag ecom-storefront-slug-<slug>, el mismo que usa el storefront base) y,
 * como red de seguridad, cada 120s (acota el openStatus a ~2 min de atraso; el payload igual trae
 * weeklyHours para recomputar abierto/cerrado en el cliente).
 * NO usar para la vista previa del dueño (opts.previa): esa debe ser siempre fresca.
 */
export async function loadEcommerceTenantCached(slug: string): Promise<StoreTenant | null> {
  // Resolver primero la clave (slug o dominio propio) → id/slug canónico (resolveEcommerceTenant,
  // ya cacheado), para cachear por el MISMO tag que el storefront base (ecom-storefront-id/slug),
  // que revalidateEcommerce limpia al editar la tienda. Si taggeáramos por el slug crudo, entrar
  // por dominio propio no se invalidaría al instante.
  const resolved = await resolveEcommerceTenant(slug);
  if (!resolved) return null;
  return unstable_cache(
    () => loadEcommerceTenant(resolved.slug),
    [`ecom-tenant-${resolved.slug}`],
    { tags: ["ecom-storefront", `ecom-storefront-id-${resolved.id}`, `ecom-storefront-slug-${resolved.slug}`], revalidate: 120 }
  )();
}

/**
 * Carga los datos del storefront para un restaurante con Ecommerce activado.
 * Devuelve null si el local no existe o no tiene el pilar habilitado.
 */
export async function loadEcommerceStorefront(slug: string, opts?: { includeHidden?: boolean; fromApp?: boolean; forPos?: boolean; canal?: "uber"; previa?: boolean }): Promise<StorefrontData | null> {
  // includeHidden: incluye categorías/productos/modificadores inactivos u ocultos
  // (para la gestión de carta en el panel: p. ej. asignar códigos Toteat a
  // productos que aún no están activos o son ofertas de otro día). El storefront
  // público llama sin esto → sigue mostrando solo lo activo.
  // fromApp: la request viene desde la app nativa (cookie qc_app). Solo entonces
  // se muestran los platos marcados como appOnly (ver Dish.appOnly) — en la web
  // normal quedan ocultos para que sean exclusivos de la app.
  const includeHidden = opts?.includeHidden === true;
  const fromApp = opts?.fromApp === true;
  // forPos: la carta la pide el POS (Nuevo pedido/mesa), canal de venta EN LOCAL.
  // A diferencia de la tienda online, muestra también los productos/categorías
  // marcados "Ocultar de pedidos online" (hideFromOrdering/hideFromEcommerce) —
  // el personal los vende en el local — pero sigue respetando inactivos/borrados.
  const forPos = opts?.forPos === true && !includeHidden;
  const restaurant = await prisma.restaurant.findFirst({
    where: restaurantByKey(slug),
    select: {
      id: true, slug: true, name: true, logoUrl: true, orderingBannerUrl: true, appAndroidUrl: true, appIosUrl: true,
      cartaAccentColor: true, address: true, commune: true, whatsapp: true, phone: true, instagram: true, tiktok: true, facebook: true, youtube: true, googleMapsUrl: true, lat: true, lng: true, website: true,
      primaryCategory: true,
      owner: { select: { email: true } },
      orderingDelivery: true, orderingWaitTime: true, orderingMinAmount: true,
      orderingPaymentMethods: true, ecommerceEnabled: true, ecommerceDeliveryZones: true, ecommerceDeliveryConfig: true, ecommerceConfig: true, ecommerceStoreConfig: true, ecommerceAccompaniments: true, ecommerceHours: true,
      happyHours: { where: { isActive: true }, select: { id: true, name: true, days: true, startTime: true, endTime: true, discountType: true, discountValue: true, categoryIds: true, dishIds: true, channels: true, bannerText: true, bannerColor: true, isActive: true } },
    },
  });

  // previa: vista previa del dueño (sin cache, ver lib/ecommerce/vistaPrevia), aunque la tienda no esté activada.
  if (!restaurant || (!restaurant.ecommerceEnabled && !opts?.previa)) return null;

  // 004 · Mi carta «Se ve en»: productos apagados en este canal (POS, tienda o Uber).
  // Si la tabla aún no existe devuelve vacío y no oculta nada.
  // En la App (fromApp) manda visibleEnApp (lib/carta/canales): la fila «app» si existe; si no, lo de siempre
  // (se ve si no está oculto en la tienda; los «Solo en la app» ya entran por el where). Sin filas «app» = idéntico a antes.
  const enApp = fromApp && !includeHidden && !forPos && opts?.canal !== "uber";
  const ocultosCanal = includeHidden || enApp ? new Set<string>() : await ocultosEnCanal(restaurant.id, forPos ? "pos" : opts?.canal === "uber" ? "uber" : "tienda");
  const app = enApp ? await filasApp(restaurant.id) : null;
  const ocultoEnCanal = (d: { id: string }) => (app ? !visibleEnApp(app.app.get(d.id), app.tiendaOcultos.has(d.id)) : ocultosCanal.has(d.id));
  // Tabla de precios: precio propio del canal (POS o tienda). Uber NO (usa Dish.uberEatsPrice en lib/ubereats/menu.ts,
  // con el precio base como respaldo) ni la gestión de carta (includeHidden: se editan precios base).
  // Sin filas con precio → Map vacío → mismos precios de siempre.
  const preciosCanal = includeHidden || opts?.canal === "uber" ? new Map<string, number>() : await preciosEnCanal(restaurant.id, forPos ? "pos" : "tienda");

  // Happy hours activos ahora para el canal ecommerce (puede haber varios a la
  // vez; cada producto toma el mejor). No se aplica en modo gestión de carta.
  const activeHHs = includeHidden ? [] : activeHappyHours((restaurant.happyHours as any[]).filter((h) => appliesToChannel(h, "ecommerce")));

  const categories = await prisma.category.findMany({
    where: { restaurantId: restaurant.id, ...(includeHidden ? {} : { isActive: true, ...(forPos ? {} : { hideFromEcommerce: false }) }) },
    orderBy: { position: "asc" },
    select: {
      id: true, name: true, position: true, isActive: true,
      dishes: {
        // hideFromOrdering: platos ocultos de "Pedidos online" no se muestran en la tienda.
        // includeHidden (gestión de carta) sí los trae, pero nunca los borrados.
        where: includeHidden ? { deletedAt: null } : { isActive: true, deletedAt: null, ...(forPos ? {} : { hideFromOrdering: false }), ...(fromApp ? {} : { appOnly: false }) },
        orderBy: { position: "asc" },
        select: {
          id: true, categoryId: true, name: true, description: true, detailedDescription: true,
          price: true, discountPrice: true, appPrice: true, appOnly: true, photos: true, stockCountdown: true, soldOut: true,
          toteatProductId: true, isHero: true, dailyBadge: true, newBadge: true, isActive: true, hideFromOrdering: true, daysOfWeek: true, dishDiet: true,
          modifierTemplates: {
            select: {
              groups: {
                orderBy: { position: "asc" },
                select: {
                  id: true, name: true, required: true, minSelect: true, maxSelect: true, position: true,
                  options: {
                    where: includeHidden ? {} : { isHidden: false },
                    orderBy: { position: "asc" },
                    select: { id: true, name: true, priceAdjustment: true, toteatProductId: true, soldOut: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  // Promos activas hoy: aplicar nombre/precio override y guardar promo_id en el pedido
  type ActivePromo = { id: string; dishId: string; promoName: string | null; promoPrice: number | null; originalPrice: number | null };
  const promoByDishId = new Map<string, ActivePromo>();
  const now = new Date();
  const todayDow = new Date(now.toLocaleString("en-US", { timeZone: "America/Santiago" })).getDay();
  if (!includeHidden) {
    const activePromos = await (prisma as any).promotion.findMany({
      where: {
        restaurantId: restaurant.id,
        status: "ACTIVE",
        dishId: { not: null },
        OR: [{ validUntil: null }, { validUntil: { gt: now } }],
      },
      select: { id: true, dishId: true, promoName: true, promoPrice: true, originalPrice: true, daysOfWeek: true, validFrom: true },
    }).then((promos: any[]) => promos.filter((p: any) => {
      if (p.validFrom && new Date(p.validFrom) > now) return false;
      if (p.daysOfWeek?.length > 0 && !p.daysOfWeek.includes(todayDow)) return false;
      return true;
    }));
    for (const p of activePromos) promoByDishId.set(p.dishId, p);
  }

  const storeCategories: StoreCategory[] = [];
  const products: StoreProduct[] = [];

  // En la app, los productos solo-app o con precio exclusivo app se agrupan en una
  // categoría "Exclusivo de la APP" que va primera (ver abajo). Marcamos sus ids.
  const APP_EXCLUSIVE_ID = "app-exclusive";
  const exclusiveIds = new Set<string>();

  for (const cat of categories) {
    // Filtro por día: Dish.daysOfWeek ("mostrar solo estos días"). En gestión de
    // carta (includeHidden) se muestran todos; en la tienda se oculta el plato los
    // días no incluidos, igual que en la carta QR (getRestaurant.ts).
    const visibleDishes = includeHidden
      ? cat.dishes
      : cat.dishes.filter((d: any) => (!d.daysOfWeek?.length || d.daysOfWeek.includes(todayDow)) && !ocultoEnCanal(d));
    if (!visibleDishes.length) continue;
    storeCategories.push({ id: cat.id, name: cat.name, position: cat.position });
    for (const d of visibleDishes) {
      // Precio/oferta/happy hour vigentes (lógica compartida con loadEcommerceLive).
      const precioCanal = preciosCanal.get(d.id) ?? null;
      const pricing = dishEffectivePricing(d, activeHHs, fromApp, precioCanal);
      const activePromo = promoByDishId.get(d.id);

      // Override de nombre y precio si hay una oferta activa hoy
      const displayName = activePromo?.promoName || d.name;
      const displayPricing = promoPricing(activePromo, pricing, d.price, precioCanal);

      // Aplanar los grupos de modificadores de todas las plantillas del plato.
      const optionGroups: StoreOptionGroup[] = [];
      for (const tpl of d.modifierTemplates) {
        for (const g of tpl.groups) {
          if (!g.options.length) continue;
          optionGroups.push({
            id: g.id,
            name: g.name,
            is_required: g.required || g.minSelect > 0,
            min_select: g.required && g.minSelect < 1 ? 1 : g.minSelect,
            max_select: g.maxSelect,
            values: g.options.map((o) => ({
              id: o.id,
              name: o.name,
              price_delta: o.priceAdjustment,
              toteat_modifier_code: o.toteatProductId ?? null,
              is_sold_out: o.soldOut === true,
            })),
          });
        }
      }

      // ¿Exclusivo de la app? (solo-app o con precio exclusivo app). Solo aplica en fromApp.
      const isExclusive = fromApp && (d.appOnly === true || (d.appPrice != null && d.appPrice > 0));
      if (isExclusive) exclusiveIds.add(d.id);

      products.push({
        id: d.id,
        category_id: isExclusive ? APP_EXCLUSIVE_ID : d.categoryId,
        name: displayName,
        description: d.description,
        detailed_description: d.detailedDescription ?? null,
        price: displayPricing.price,
        original_price: displayPricing.original_price,
        is_happy_hour: displayPricing.is_happy_hour,
        image_url: d.photos?.[0] ?? null,
        is_sold_out: dishSoldOut(d),
        is_hero: d.isHero === true,
        daily_badge: d.dailyBadge === true || (activePromo != null && (activePromo as any).daysOfWeek?.length > 0),
        new_badge: d.newBadge === true,
        toteat_code: d.toteatProductId ?? null,
        // Oculto para el cliente: categoría inactiva, plato inactivo u oculto de
        // "Pedidos online". Solo se puebla con includeHidden (gestión de carta).
        hidden: !cat.isActive || d.isActive === false || (!forPos && d.hideFromOrdering === true),
        hide_from_ordering: d.hideFromOrdering === true,
        is_active: d.isActive !== false,
        diet: (d.dishDiet as StoreProduct["diet"]) || "OMNIVORE",
        option_groups: optionGroups,
        promo_id: activePromo?.id ?? null,
      });
    }
  }

  // Preguntas donde se puede repetir la misma opción (columna que se crea sola; si no existe, ninguna).
  {
    const rep = await gruposRepetibles([...new Set(products.flatMap((p) => p.option_groups.map((g) => g.id)))]);
    if (rep.size) for (const p of products) for (const g of p.option_groups) if (rep.has(g.id)) g.allow_repeat = true;
  }

  // App: categoría "Exclusivo de la APP" primera (solo-app + precio exclusivo app).
  // Se quitan las categorías que quedaron sin productos tras mover los exclusivos.
  if (fromApp && exclusiveIds.size > 0) {
    const usedCatIds = new Set(products.filter((p) => !p.hidden).map((p) => p.category_id));
    for (let i = storeCategories.length - 1; i >= 0; i--) {
      if (!usedCatIds.has(storeCategories[i].id)) storeCategories.splice(i, 1);
    }
    storeCategories.unshift({ id: APP_EXCLUSIVE_ID, name: "Exclusivo de la APP", position: -1 });
  }

  const fallbackMethods = (restaurant.orderingPaymentMethods || "").split(",").map((s) => s.trim()).filter(Boolean);
  const store = parseStoreConfig(restaurant.ecommerceStoreConfig, { accent: restaurant.cartaAccentColor, paymentMethods: fallbackMethods, minOrder: restaurant.orderingMinAmount ?? null, waitTime: restaurant.orderingWaitTime });
  const hours = parseHours(restaurant.ecommerceHours);
  const avail = resolveAvailability(hours, { deliveryEnabled: store.deliveryEnabled, pickupEnabled: store.pickupEnabled });

  return {
    tenant: {
      id: restaurant.id,
      slug: restaurant.slug,
      name: restaurant.name,
      branchName: store.branchName,
      logoUrl: store.storeLogoUrl ?? restaurant.logoUrl,
      bannerUrl: store.bannerUrl ?? restaurant.orderingBannerUrl,
      appAndroidUrl: restaurant.appAndroidUrl ?? null,
      appIosUrl: restaurant.appIosUrl ?? null,
      primaryColor: store.primaryColor,
      headerBgColor: store.headerBgColor,
      pageBgColor: store.pageBgColor,
      storeFont: store.storeFont,
      pageBgImageUrl: store.pageBgImageUrl,
      pageBgImageVeil: store.pageBgImageVeil,
      categoryColor: store.categoryColor,
      notesEnabled: store.notesEnabled,
      itemNotesEnabled: store.itemNotesEnabled,
      posShowDescriptions: store.posShowDescriptions,
      address: direccionConDetalle(restaurant.address, (restaurant.ecommerceStoreConfig as { addressDetail?: string } | null)?.addressDetail),
      whatsapp: restaurant.whatsapp,
      phone: restaurant.phone,
      instagram: restaurant.instagram,
      tiktok: (restaurant as any).tiktok ?? null,
      facebook: (restaurant as any).facebook ?? null,
      youtube: (restaurant as any).youtube ?? null,
      googleMapsUrl: (restaurant as any).googleMapsUrl ?? null,
      lat: (restaurant as any).lat ?? null,
      lng: (restaurant as any).lng ?? null,
      website: restaurant.website,
      contactEmail: restaurant.owner?.email ?? null,
      privacyEmail: store.privacyEmail,
      privacyPhone: store.privacyPhone,
      privacyAddress: store.privacyAddress,
      favoritesEnabled: store.favoritesEnabled,
      theme: store.theme,
      bannerProductIds: store.bannerProductIds,
      customDomain: store.customDomain,
      faviconUrl: store.faviconUrl,
      gtmId: store.gtmId,
      metaPixelId: store.metaPixelId,
      pageTitle: store.pageTitle,
      metaDescription: store.metaDescription,
      brandSlug: store.brandSlug,
      deliveryEnabled: avail.deliveryEnabled,
      pickupEnabled: avail.pickupEnabled,
      waitTime: restaurant.orderingWaitTime,
      waitTimePickup: store.waitTimePickup,
      waitTimeDelivery: store.waitTimeDelivery,
      minAmount: restaurant.orderingMinAmount ?? null,
      minOrderPickup: store.minOrderPickup,
      minOrderDelivery: store.minOrderDelivery,
      paymentMethods: store.paymentMethods,
      transferencia: datosTransferenciaDe(restaurant.ecommerceStoreConfig),
      anuncios: anunciosDe(restaurant.ecommerceStoreConfig),
      deliveryZones: parseDeliveryZones(restaurant.ecommerceDeliveryZones).filter((z) => z.active),
      deliveryConfig: parseDeliveryConfig(restaurant.ecommerceDeliveryConfig),
      googleMapsKey: parseEcommerceConfig(restaurant.ecommerceConfig).googleMaps?.apiKey || null,
      accompaniments: parseAccompConfig(restaurant.ecommerceAccompaniments),
      openStatus: avail.openStatus,
    weeklyHours: hours.enabled ? DAY_KEYS.map((k) => hours.days[k]) : null,
    scheduledOrdersEnabled: store.scheduledOrdersEnabled,
    scheduleMaxDaysAhead: store.scheduleMaxDaysAhead,
    showTableMenu: store.showTableMenu,
    showWhatsApp: store.showWhatsApp,
    showPhone: store.showPhone,
    primaryCategory: restaurant.primaryCategory ?? null,
    commune: restaurant.commune ?? null,
    },
    categories: storeCategories,
    products,
    pages: (await prisma.ecommercePage.findMany({
      where: { restaurantId: restaurant.id, published: true },
      orderBy: { position: "asc" },
      select: { id: true, slug: true, title: true, pageType: true, externalUrl: true, content: true, position: true, published: true, seoTitle: true, seoDescription: true, ogImageUrl: true },
    })).map(p => ({ ...p, pageType: p.pageType as "external_link" | "content", content: (Array.isArray(p.content) ? p.content : []) as unknown as import("./page-blocks").PageBlock[] })),
  };
}

// ═══════════════════════════════════════════════════════════
//  Storefront cacheado (menú estático) + capa "en vivo" (agotados/horario/HH)
//  ───────────────────────────────────────────────────────────
//  Patrón espejo de la carta QR (getRestaurantBySlug + revalidateQrCache):
//  - El catálogo PESADO (categorías+platos+modificadores) se cachea con
//    unstable_cache por restaurante; se invalida al instante al editar el menú
//    (revalidateEcommerceCache) y, como red de seguridad, revalida cada 10 min.
//  - Lo VOLÁTIL (abierto/cerrado, agotados, precio de happy hour por horario) se
//    recalcula fresco con una consulta liviana (loadEcommerceLive) y se mezcla en
//    cada request → el storefront muestra disponibilidad al día sin recalcularla
//    dentro de la lectura del menú (equivalente al "/disableds" de Mercat).
// ═══════════════════════════════════════════════════════════

// Resuelve (cacheado) la clave (slug o dominio propio) → id del restaurante, para
// cachear el catálogo por id (una sola entrada aunque se entre por slug o por
// dominio propio) e invalidar por id desde el panel.
function resolveEcommerceTenant(key: string): Promise<{ id: string; slug: string } | null> {
  return unstable_cache(
    async () => {
      const r = await prisma.restaurant.findFirst({ where: restaurantByKey(key), select: { id: true, slug: true, ecommerceEnabled: true } });
      if (!r || !r.ecommerceEnabled) throw new Error("ecom not found: " + key);
      return { id: r.id, slug: r.slug };
    },
    ["ecom-resolve", key],
    { tags: ["ecom-resolve", `ecom-resolve-${key}`], revalidate: 600 },
  )().catch(() => null);
}

/**
 * Catálogo del storefront CACHEADO (menú "estático"). Devuelve el mismo shape que
 * loadEcommerceStorefront, pero servido desde la Data Cache (sin pegarle a la BD
 * en cada visita). La disponibilidad/precio por horario puede estar hasta 10 min
 * vieja aquí — getEcommerceStorefront() la refresca con la capa en vivo.
 */
export async function getEcommerceStorefrontBaseCached(key: string, opts?: { fromApp?: boolean }): Promise<StorefrontData | null> {
  const fromApp = opts?.fromApp === true;
  const resolved = await resolveEcommerceTenant(key);
  if (!resolved) return null;
  // Día de Chile (YYYY-MM-DD) en la CLAVE del cache. loadEcommerceStorefront filtra
  // los platos por día (Dish.daysOfWeek) con el "hoy" del momento en que se construye
  // la entrada; como ese resultado queda congelado en la Data Cache hasta 10 min, una
  // entrada construida ayer servía el set de ayer. En una marca (kojo.cl) eso hace que
  // el plato "solo miércoles" aparezca un instante (sucursal representante, cache de
  // hoy) y desaparezca al cambiar a la sucursal guardada (cache de ayer), o al revés.
  // Clave por día ⇒ nunca se sirve el filtro de un día anterior; a medianoche se
  // construye una entrada nueva ya filtrada para hoy. SSR y el fetch del cliente
  // comparten la misma clave, así que coinciden (sin parpadeo).
  const chileDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
  return unstable_cache(
    async () => {
      const r = await loadEcommerceStorefront(key, { fromApp });
      if (!r) throw new Error("ecom storefront not found: " + key); // no cachear "no existe"
      return r;
    },
    ["ecom-storefront", resolved.id, String(fromApp), chileDay],
    // Taggeado por id (invalidación directa del panel) y por slug (para que el mismo
    // revalidateQrCache(slug) que ya corre al editar el menú también lo invalide).
    { tags: ["ecom-storefront", `ecom-storefront-id-${resolved.id}`, `ecom-storefront-slug-${resolved.slug}`], revalidate: 600 },
  )().catch(() => null);
}

export interface StorefrontLive {
  openStatus: OpenStatus;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  // id de plato → precio/disponibilidad vigentes (solo los que difieren se mezclan)
  products: Record<string, { price: number; original_price: number | null; is_happy_hour: boolean; is_sold_out: boolean; promo_name?: string | null; promo_id?: string | null; daily_badge?: boolean }>;
  /** Cinta de los horarios especiales del canal tienda (en vivo: un horario nuevo sale sin esperar el caché). */
  anunciosHorario?: Anuncio[];
}

/**
 * Capa EN VIVO (liviana, sin cachear): estado abierto/cerrado, métodos
 * disponibles, agotados y precio de happy hour por horario. Consulta mínima
 * (sin modificadores) para no recalcular todo el menú en cada lectura.
 */
export async function loadEcommerceLive(key: string, opts?: { fromApp?: boolean }): Promise<StorefrontLive | null> {
  const fromApp = opts?.fromApp === true;
  const r = await prisma.restaurant.findFirst({
    where: restaurantByKey(key),
    select: {
      id: true, cartaAccentColor: true, ecommerceEnabled: true, ecommerceStoreConfig: true, ecommerceHours: true,
      happyHours: { where: { isActive: true }, select: { id: true, name: true, days: true, startTime: true, endTime: true, discountType: true, discountValue: true, categoryIds: true, dishIds: true, channels: true, bannerText: true, bannerColor: true, isActive: true } },
      categories: {
        where: { isActive: true },
        select: { dishes: { where: { isActive: true, deletedAt: null, hideFromOrdering: false }, select: { id: true, categoryId: true, price: true, discountPrice: true, appPrice: true, soldOut: true, stockCountdown: true } } },
      },
    },
  });
  if (!r || !r.ecommerceEnabled) return null;
  const store = parseStoreConfig(r.ecommerceStoreConfig, { accent: r.cartaAccentColor });
  const avail = resolveAvailability(parseHours(r.ecommerceHours), { deliveryEnabled: store.deliveryEnabled, pickupEnabled: store.pickupEnabled });
  // Tope de pedidos del plan alcanzado (dueño, dic 2026): la tienda se muestra cerrada hasta que suba de plan
  // o empiece el ciclo siguiente. Si la consulta falla, la tienda sigue como estaba (nunca la cierra por error).
  // Plan vencido pasada la holgura (dueño, dic 2026): mismo cierre, sin fecha y sin decir por qué (no menciona pagos).
  const ol = await import("@/lib/billing/order-limits");
  const pausada = await ol.planPausado(r.id).catch(() => false);
  const llena = pausada ? "2099-12-31T23:59" : await ol.tiendaLlena(r.id).catch(() => null);
  if (llena) {
    avail.openStatus = { ...avail.openStatus, open: false, closedByClosure: true, closure: { reason: ol.TEXTO_TIENDA_CERRADA, affectsDelivery: true, affectsPickup: true, until: llena } };
    avail.deliveryEnabled = false; avail.pickupEnabled = false;
  }
  const activeHHs = activeHappyHours((r.happyHours as any[]).filter((h) => appliesToChannel(h, "ecommerce")));

  // Promos activas hoy (igual lógica que loadEcommerceStorefront) para aplicar
  // nombre de promo en la capa en vivo (sin depender del caché).
  const now = new Date();
  const todayDow = new Date(now.toLocaleString("en-US", { timeZone: "America/Santiago" })).getDay();
  const livePromos = await (prisma as any).promotion.findMany({
    where: { restaurantId: r.id, status: "ACTIVE", dishId: { not: null }, OR: [{ validUntil: null }, { validUntil: { gt: now } }] },
    select: { id: true, dishId: true, promoName: true, promoPrice: true, originalPrice: true, daysOfWeek: true, validFrom: true },
  }).then((promos: any[]) => promos.filter((p: any) => {
    if (p.validFrom && new Date(p.validFrom) > now) return false;
    if (p.daysOfWeek?.length > 0 && !p.daysOfWeek.includes(todayDow)) return false;
    return true;
  }));
  const promoByDishIdLive = new Map<string, { id: string; promoName: string | null; promoPrice: number | null; originalPrice: number | null; daysOfWeek: number[] }>();
  for (const p of livePromos) promoByDishIdLive.set(p.dishId, p);

  // Precio propio de la tienda (Tabla de precios). Vacío → precios de siempre.
  const preciosTienda = await preciosEnCanal(r.id, "tienda");

  const products: StorefrontLive["products"] = {};
  for (const c of r.categories) for (const d of c.dishes) {
    const promo = promoByDishIdLive.get(d.id);
    const precioCanal = preciosTienda.get(d.id) ?? null;
    const pricing = promoPricing(promo, dishEffectivePricing(d, activeHHs, fromApp, precioCanal), d.price, precioCanal);
    products[d.id] = { ...pricing, is_sold_out: dishSoldOut(d), promo_name: promo?.promoName ?? null, promo_id: promo?.id ?? null, daily_badge: promo != null && (promo.daysOfWeek?.length ?? 0) > 0 };
  }
  const anunciosHorario = anunciosDeHorarios((r.happyHours as any[]).filter((h) => appliesToChannel(h, "ecommerce")));
  return { openStatus: avail.openStatus, deliveryEnabled: avail.deliveryEnabled, pickupEnabled: avail.pickupEnabled, products, anunciosHorario };
}

/**
 * Storefront para la página pública: catálogo cacheado + capa en vivo mezclada.
 * Si la capa en vivo falla, devuelve el catálogo cacheado tal cual (nunca rompe).
 */
export async function getEcommerceStorefront(key: string, opts?: { fromApp?: boolean }): Promise<StorefrontData | null> {
  const base = await getEcommerceStorefrontBaseCached(key, opts);
  if (!base) return null;
  let live: StorefrontLive | null = null;
  try { live = await loadEcommerceLive(key, opts); } catch { live = null; }
  if (!live) return base;
  const tenant: StoreTenant = {
    ...base.tenant, openStatus: live.openStatus, deliveryEnabled: live.deliveryEnabled, pickupEnabled: live.pickupEnabled,
    // Anuncios del dueño primero y después la cinta de los horarios especiales (si hay varios, rotan).
    anuncios: live.anunciosHorario?.length ? [...(base.tenant.anuncios || []), ...live.anunciosHorario] : base.tenant.anuncios,
  };
  const products = base.products.map((p) => {
    const o = live!.products[p.id];
    if (!o) return p;
    return {
      ...p,
      name: o.promo_name || p.name,
      price: o.price,
      original_price: o.original_price,
      is_happy_hour: o.is_happy_hour,
      is_sold_out: o.is_sold_out,
      promo_id: o.promo_id ?? p.promo_id,
      daily_badge: o.daily_badge !== undefined ? o.daily_badge || p.daily_badge : p.daily_badge,
    };
  });
  return { tenant, categories: base.categories, products, pages: base.pages };
}

// ═══════════════════════════════════════════════════════════
//  Marca multisucursal: varias tiendas con el mismo brandSlug
//  (ecommerceStoreConfig.brandSlug) son sucursales de una marca.
// ═══════════════════════════════════════════════════════════
export interface BrandBranch {
  id: string;
  slug: string;
  name: string;
  branchName: string | null;
  address: string | null;
  whatsapp: string | null;
  phone: string | null;
  instagram: string | null;
  googleMapsUrl: string | null;
  lat: number | null;
  lng: number | null;
  logoUrl: string | null;
  primaryColor: string;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  open: boolean;
  opensAt: string | null; // si está cerrado y abre hoy más tarde
  hidden: boolean; // sucursal oculta: no se muestra en selector pero sí se evalúa para delivery
  deliveryPolygon: { lat: number; lng: number }[]; // polígono de zona de delivery (vacío si no tiene)
}
export interface BrandData {
  brandSlug: string;
  brandName: string;
  brandDomain: string | null;
  logoUrl: string | null;
  faviconUrl: string | null;
  googleMapsKey: string | null;
  branches: BrandBranch[];
  pageTitle: string | null;
  metaDescription: string | null;
  metaPixelId: string | null;
  gtmId: string | null;
}

/** Carga una marca y sus sucursales (locales ecommerce con el mismo brandSlug). */
export async function loadEcommerceBrand(brandSlug: string): Promise<BrandData | null> {
  const key = (brandSlug || "").trim().toLowerCase();
  if (!key) return null;
  const rows = await prisma.restaurant.findMany({
    where: { ecommerceEnabled: true, isActive: true, ecommerceStoreConfig: { path: ["brandSlug"], equals: key } },
    select: {
      id: true, slug: true, name: true, logoUrl: true, address: true, whatsapp: true, phone: true, instagram: true, googleMapsUrl: true, lat: true, lng: true,
      cartaAccentColor: true, ecommerceStoreConfig: true, ecommerceConfig: true,
      ecommerceHours: true, ecommerceDeliveryConfig: true,
    },
  });
  if (!rows.length) return null;

  const branches: BrandBranch[] = rows.map((r) => {
    const cfg = parseStoreConfig(r.ecommerceStoreConfig, { accent: r.cartaAccentColor });
    const dcfg = parseDeliveryConfig(r.ecommerceDeliveryConfig);
    const avail = resolveAvailability(parseHours(r.ecommerceHours), { deliveryEnabled: cfg.deliveryEnabled, pickupEnabled: cfg.pickupEnabled });
    return {
      id: r.id, slug: r.slug, name: r.name, branchName: cfg.branchName, address: direccionConDetalle(r.address, (r.ecommerceStoreConfig as { addressDetail?: string } | null)?.addressDetail),
      whatsapp: r.whatsapp ?? null, phone: r.phone ?? null, instagram: r.instagram ?? null, googleMapsUrl: r.googleMapsUrl ?? null,
      lat: dcfg.origin?.lat ?? r.lat ?? null, lng: dcfg.origin?.lng ?? r.lng ?? null,
      logoUrl: r.logoUrl, primaryColor: cfg.primaryColor,
      pickupEnabled: cfg.pickupEnabled, deliveryEnabled: cfg.deliveryEnabled,
      open: avail.openStatus.open,
      opensAt: avail.openStatus.opensAt ?? null,
      hidden: cfg.hiddenBranch,
      deliveryPolygon: dcfg.polygonIncluded ?? [],
    };
  }).sort((a, b) => {
    // abiertas primero, luego alfabético
    if (a.open !== b.open) return a.open ? -1 : 1;
    return (a.branchName || a.name).localeCompare(b.branchName || b.name);
  });

  const gmaps = parseEcommerceConfig(rows[0].ecommerceConfig).googleMaps?.apiKey || null;
  const allCfgs = rows.map((r) => parseStoreConfig(r.ecommerceStoreConfig, { accent: r.cartaAccentColor }));
  const firstCfg = allCfgs[0];
  return {
    brandSlug: key,
    brandName: branches[0]?.name || key,
    brandDomain: allCfgs.find((c) => c.brandDomain)?.brandDomain ?? null,
    logoUrl: branches.find((b) => b.logoUrl)?.logoUrl ?? null,
    faviconUrl: allCfgs.find((c) => c.faviconUrl)?.faviconUrl ?? null,
    googleMapsKey: gmaps,
    branches,
    pageTitle: firstCfg.pageTitle,
    metaDescription: firstCfg.metaDescription,
    metaPixelId: allCfgs.find((c) => c.metaPixelId)?.metaPixelId ?? null,
    gtmId: allCfgs.find((c) => c.gtmId)?.gtmId ?? null,
  };
}

/**
 * Resuelve una MARCA por su dominio propio (ecommerceStoreConfig.brandDomain).
 * Lo usa el storefront cuando la request llega por un dominio de marca (ej. kojo.cl):
 * en vez de una tienda de un solo local, sirve la página de marca (elige sucursal).
 */
export async function loadEcommerceBrandByDomain(domain: string): Promise<BrandData | null> {
  const key = (domain || "").trim().toLowerCase().replace(/^www\./, "");
  if (!key || !key.includes(".")) return null; // solo hosts reales, no slugs
  const r = await prisma.restaurant.findFirst({
    where: { ecommerceEnabled: true, ecommerceStoreConfig: { path: ["brandDomain"], equals: key } },
    select: { ecommerceStoreConfig: true },
  });
  if (!r) return null;
  const brandSlug = parseStoreConfig(r.ecommerceStoreConfig).brandSlug;
  if (!brandSlug) return null;
  return loadEcommerceBrand(brandSlug);
}

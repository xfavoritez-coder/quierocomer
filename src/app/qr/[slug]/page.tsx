import { esEmailDemo } from "@/lib/cuentaDemo";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { cache } from "react";
import { headers } from "next/headers";
import { esHostApp, localesDelDominio } from "@/lib/qr/cartaDominio";
import { pruebasDe, type Pruebas } from "@/lib/pruebas";
import { unstable_cache } from "next/cache";
import { getRestaurantBySlug } from "@/lib/qr/queries/getRestaurant";
import { conPrecioCanal } from "@/lib/carta/canales";
import {
  getTimeOfDay,
  getWeatherCondition,
  applyScheduleRules,
} from "@/lib/qr/utils/detectConditions";
import { isValidLang, parseLangHeader } from "@/lib/qr/i18n";
import type { Lang } from "@/lib/qr/i18n";
import CartaBasic from "@/components/qr/carta/CartaBasic";
import CartaRouter from "@/components/qr/carta/CartaRouter";
import CartaProximamente from "@/components/qr/carta/CartaProximamente";
import MenuPausedPage from "@/components/qr/MenuPausedPage";
import DesktopWrapper from "@/components/qr/carta/DesktopWrapper";
import DemoBanner from "@/components/qr/carta/DemoBanner";
import DemoOnboarding from "@/components/qr/carta/DemoOnboarding";
import OwnerPanelBar from "@/components/qr/carta/OwnerPanelBar";
import DemoViewToast from "@/components/qr/carta/DemoViewToast";
import ShowcaseMobileOnly from "@/components/qr/carta/ShowcaseMobileOnly";
import MultiMenuLanding from "@/components/qr/carta/MultiMenuLanding";
import { prisma } from "@/lib/prisma";
import { getCachedTopDishIds } from "@/lib/qr/utils/getTopDishIds";

// Deduplicate: both generateMetadata and page use the same query
// Metadata always uses Spanish (restaurant name doesn't change)
const getCachedRestaurant = cache((slug: string, lang: Lang) => getRestaurantBySlug(slug, lang));

// Carta en el dominio propio (src/lib/qr/cartaDominio.ts): handroll.cl/carta-qr llega aquí como /qr/_dominio
// (lo reescribe src/proxy.ts) y se resuelve al local de ese dominio.
const resolverSlug = cache(async (raw: string): Promise<string | null> => {
  if (raw !== "_dominio") return raw;
  const host = (await headers()).get("host") || "";
  const ls = await localesDelDominio(host);
  return ls.length === 1 ? ls[0].slug : null;
});

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const slug = await resolverSlug((await params).slug);
  if (!slug) return {};
  const restaurant = await getCachedRestaurant(slug, "es");

  if (!restaurant) return {};

  const address = (restaurant as any).address as string | null | undefined;
  const commune = (restaurant as any).communeSlug as string | null | undefined;
  const locationHint = address
    ? ` en ${address}`
    : commune
    ? ` en ${commune.replace(/-/g, " ")}`
    : "";

  const title = `${restaurant.name} · Carta | QuieroComer`;
  const description = `Carta digital de ${restaurant.name}${locationHint}. Platos con fotos y precios actualizados.`;
  // Usar el logo directamente como OG image — solución definitiva sin rutas dinámicas que puedan romperse
  const ogImage = restaurant.logoUrl || "https://quierocomer.com/og-default.png";

  return {
    title,
    description,
    // /qr/slug y /slug son la misma carta — canonical apunta a la URL limpia
    alternates: { canonical: `https://quierocomer.com/${slug}` },
    openGraph: {
      title,
      description,
      images: [{ url: ogImage, width: 200, height: 200 }],
      type: "website",
      url: `https://quierocomer.com/${slug}`,
    },
    twitter: {
      card: restaurant.logoUrl ? "summary" : "summary_large_image",
      title,
      description,
      images: [ogImage],
    },
  };
}

export default async function CartaPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ mesa?: string; vista?: string; lang?: string; showcase?: string; embed?: string; menu?: string; carta?: string }>;
}) {
  const rawSlug = (await params).slug;
  const todos = (await searchParams) as Record<string, string | string[] | undefined>;
  const { mesa: tableId, vista: urlView, lang: urlLang, showcase, embed, menu: menuSlug, carta: cartaParam } = await searchParams;
  const isShowcase = showcase === "1";
  const isEmbed = embed === "mobile";
  const isQrScan = !!tableId;

  // ── Carta en el dominio propio del local (dic 2026, src/lib/qr/cartaDominio.ts) ──
  const host = (await headers()).get("host") || "";
  const enDominioPropio = !esHostApp(host);
  const qs = () => { const u = new URLSearchParams(); for (const [k, v] of Object.entries(todos)) for (const x of Array.isArray(v) ? v : v != null ? [v] : []) u.append(k, x); const t = u.toString(); return t ? `?${t}` : ""; };
  const slugResuelto = await resolverSlug(rawSlug);
  if (!slugResuelto) redirect("/"); // handroll.cl/carta-qr en un dominio sin un único local → inicio de la tienda
  const slug = slugResuelto;
  if (enDominioPropio) {
    // En un dominio propio solo se muestran las cartas de los locales de ese dominio; el resto, en quierocomer.com.
    const ls = await localesDelDominio(host);
    if (!ls.some((l) => l.slug === slug)) redirect(`https://quierocomer.com/qr/${encodeURIComponent(slug)}${qs()}`);
  }

  // Resolve language: URL param > Accept-Language header > fallback (es)
  let lang: Lang = "es";
  if (isValidLang(urlLang)) {
    lang = urlLang;
  } else {
    const headerList = await headers();
    lang = parseLangHeader(headerList.get("accept-language"));
  }

  // Decisión de redirect a la Página de links (/[slug]). Antes iba SIN caché (hasta 3 queries a BD
  // por CADA visita del QR: restaurant + loyaltyProgram + platformSetting), que era la mayor fuente
  // de conexiones en horas peak (saturaba el pool → P2024). Ahora va en una caché CORTA (30s) con el
  // tag qr-restaurant-<slug>: una edición de carta la invalida al instante (revalidateQrCache) y, si
  // no, el toggle aplica a lo más 30s después. Solo se cachea la DECISIÓN (primitivas), no el email.
  if (!enDominioPropio && !cartaParam && !tableId && !isEmbed && !isShowcase) {
    const redir = await unstable_cache(
      async () => {
        const fresh = await prisma.restaurant.findUnique({
          where: { slug },
          select: { id: true, orderingEnabled: true, orderingNavHidden: true, reviewMode: true, googleReviewUrl: true, isActive: true, isDemo: true, owner: { select: { email: true } } },
        }).catch(() => null);
        // La Página de links solo se arma para locales activos, demos y la cuenta demo; a un local
        // inactivo lo manda de vuelta aquí. Sin esto quedaba un bucle /qr/slug → /slug → /qr/slug.
        if (!fresh || !(fresh.isActive || fresh.isDemo || esEmailDemo(fresh.owner?.email))) return null;
        const loyaltyActive = !!(await prisma.loyaltyProgram.findUnique({
          where: { restaurantId: fresh.id },
          select: { active: true },
        }).catch(() => null))?.active;
        const hasLanding = (fresh.orderingEnabled && !fresh.orderingNavHidden)
          || loyaltyActive
          || fresh.reviewMode === "private"
          || (fresh.reviewMode !== "off" && !!fresh.googleReviewUrl);
        // Página de links (dic 2026): el dueño elige qué abren los QR ya impresos (carta o links).
        const pl = await prisma.platformSetting.findUnique({ where: { key: `paginalinks:${fresh.id}` }, select: { value: true } }).catch(() => null);
        let qrImpreso: string | undefined;
        try { qrImpreso = pl?.value ? JSON.parse(pl.value)?.qrImpreso : undefined; } catch { qrImpreso = undefined; }
        return { hasLanding, qrImpreso: qrImpreso ?? null };
      },
      [`qr-redirect-${slug}`],
      { tags: ["qr-restaurant", `qr-restaurant-${slug}`], revalidate: 30 }
    )();
    // redirect() va FUERA de la caché (no se puede llamar dentro de unstable_cache).
    if (redir && (redir.qrImpreso === "links" || (redir.qrImpreso !== "carta" && redir.hasLanding))) redirect(`/${slug}`);
  }

  // El reenvío de quierocomer.com al dominio propio lo hacen src/proxy.ts (307 inmediato) y, de respaldo, layout.tsx.

  // Run restaurant fetch (with translations) and weather check in parallel
  const [restaurantCache, weather] = await Promise.all([
    getCachedRestaurant(slug, lang),
    getWeatherCondition(),
  ]);
  if (!restaurantCache) return notFound();
  // Mi carta › Tabla de precios: precio propio del Menú digital (vacío = precio base, misma lista de siempre).
  const restaurant = { ...restaurantCache, dishes: conPrecioCanal(restaurantCache.dishes, restaurantCache._preciosCanal?.menu) };

  // Verificar si el menú está activo (plan vigente)
  const _r = restaurant as any;
  const _now = new Date();
  const _chileDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(d);
  const _todayChile = _chileDate(_now);
  const _periodEnd = _r.currentPeriodEnd ? new Date(_r.currentPeriodEnd) : null;
  const _trialEnd = _r.trialEndsAt ? new Date(_r.trialEndsAt) : null;
  // Días de plazo después del vencimiento (los mismos 5 que promete Mi suscripción): no se corta nada,
  // pague con autocobro o a mano. Después del plazo recién se pausa.
  const _GRACE_MS = 5 * 24 * 60 * 60 * 1000;
  const _gracedEnd = _periodEnd ? new Date(_periodEnd.getTime() + _GRACE_MS) : null;
  const isMenuLive =
    _r.billingExempt ||
    _r.isDemo ||
    (_r.subscriptionStatus === "ACTIVE" && _gracedEnd && _chileDate(_gracedEnd) >= _todayChile) ||
    (_r.subscriptionStatus === "TRIALING" && _trialEnd && _chileDate(_trialEnd) >= _todayChile) ||
    (_r.subscriptionStatus === "CANCELED" && _periodEnd && _chileDate(_periodEnd) >= _todayChile);
  // Restaurants that never paid get free-tier access UNLESS they had a trial/demo that expired
  const neverPaid = !_r.lastPaymentAt;
  // Prueba de 7 días de la Carta inteligente (src/lib/pruebas.ts): mientras está activa, la carta va en línea aunque
  // el local arrastre una prueba antigua vencida (trialEndsAt) — caso El Suculento, dic 2026.
  const pruebaCarta = !isMenuLive ? (await pruebasDe([_r.id]).catch(() => ({} as Record<string, Pruebas>)))[_r.id]?.["carta-inteligente"] : undefined;
  const enPruebaCarta = !!pruebaCarta && pruebaCarta.estado === "activa" && new Date(pruebaCarta.fin).getTime() > _now.getTime();
  // Carta gratis siempre en línea (dueño, dic 2026): el local que nunca pagó no se pausa aunque arrastre una prueba
  // vencida (trialEndsAt); se ve como carta FREE (ver `plan` más abajo). Solo se pausa quien pagó y dejó de pagar.
  const isPaused = !isMenuLive && !enPruebaCarta && !neverPaid;

  // Only Premium restaurants support multilingual — override lang for others
  if ((restaurant as any).plan !== "PREMIUM" && !isValidLang(urlLang)) {
    lang = "es";
  }

  const timeOfDay = getTimeOfDay();

  const scheduled = applyScheduleRules(
    restaurant.dishes,
    restaurant.categories,
    restaurant.schedules,
    timeOfDay,
    weather
  );

  // Multi-menu: check if we should show landing or filter by menu group
  const menuGroups = (restaurant as any).menuGroups || [];
  const isMultiMenu = (restaurant as any).multiMenuEnabled && menuGroups.length >= 2;
  const showMultiMenuLanding = isMultiMenu && !menuSlug;

  // Filter categories by schedule (days + time range)
  const chileNow = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" }));
  const currentDay = chileNow.getDay(); // 0=dom, 1=lun, ...
  const currentTime = `${String(chileNow.getHours()).padStart(2, "0")}:${String(chileNow.getMinutes()).padStart(2, "0")}`;

  const filteredCategories = scheduled.categories.filter((cat: any) => {
    // No schedule = always visible
    if (!cat.scheduleDays || cat.scheduleDays.length === 0) return true;
    // Check day
    if (!cat.scheduleDays.includes(currentDay)) return false;
    // Check time range if set
    if (cat.scheduleStart && currentTime < cat.scheduleStart) return false;
    if (cat.scheduleEnd && currentTime > cat.scheduleEnd) return false;
    return true;
  });

  const visibleCatIds = new Set(filteredCategories.map((c: any) => c.id));

  // Filter categories/dishes by selected menu group
  let { dishes, categories } = { dishes: scheduled.dishes.filter((d: any) => visibleCatIds.has(d.categoryId)), categories: filteredCategories };
  let activeMenuGroup: { slug: string; name: string } | null = null;

  if (isMultiMenu && menuSlug) {
    const group = menuGroups.find((g: any) => g.slug === menuSlug);
    if (group) {
      activeMenuGroup = { slug: group.slug, name: group.name };
      const groupCatIds = new Set(group.categories.map((c: any) => c.id));
      // Cada carta muestra solo sus categorías (dueño, dic 2026: Hand Roll veía «Salsas y Extras» en Bebestibles
      // porque antes una categoría sin carta salía en todas). El panel avisa cuáles no están en ninguna carta.
      categories = scheduled.categories.filter((c: any) => groupCatIds.has(c.id));
      const filteredCatIds = new Set(categories.map((c: any) => c.id));
      dishes = scheduled.dishes.filter((d: any) => filteredCatIds.has(d.categoryId));
    }
    // If menuSlug is invalid, show full carta (graceful fallback)
  }

  // Fetch popular dishes, marketing promos, and announcements in parallel
  // Promos + announcements cached 2 min — reduces DB hits under high concurrency
  const getPromos = unstable_cache(
    (rid: string) => prisma.promotion.findMany({
      where: {
        restaurantId: rid,
        status: "ACTIVE",
        OR: [{ validFrom: null }, { validFrom: { lte: new Date() } }],
        AND: [{ OR: [{ validUntil: null }, { validUntil: { gte: new Date() } }] }],
      },
      orderBy: { createdAt: "desc" },
    }),
    ["qr-promos", restaurant.id],
    { tags: [`qr-restaurant-${restaurant.slug}`], revalidate: 600 }
  );
  const getAnnouncements = unstable_cache(
    (rid: string) => prisma.announcement.findMany({
      where: { restaurantId: rid, isActive: true },
      orderBy: { position: "asc" },
      select: { id: true, text: true, linkUrl: true, daysOfWeek: true, startDate: true, endDate: true },
    }),
    ["qr-announcements", restaurant.id],
    { tags: [`qr-restaurant-${restaurant.slug}`], revalidate: 600 }
  );
  const [topDishesRaw, activePromos, rawAnnouncements] = await Promise.all([
    getCachedTopDishIds(restaurant.id).catch(() => ({ dishIds: [] as string[], source: "none" as const, totalSalesToday: 0 })),
    getPromos(restaurant.id).catch((): Awaited<ReturnType<typeof getPromos>> => []),
    getAnnouncements(restaurant.id).catch((): Awaited<ReturnType<typeof getAnnouncements>> => []),
  ]);
  const topDishesResult = { ...topDishesRaw, dishIds: new Set(topDishesRaw.dishIds) };
  // Filter promos by day of week (0=sun, 1=mon, ..., 6=sat)
  const todayDow = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" })).getDay();
  const filteredPromos = activePromos.filter(p => !p.daysOfWeek?.length || p.daysOfWeek.includes(todayDow));
  // dishIds (array) o dishId (singular) — ambos campos apuntan a platos de la promo
  const promoDishIds = filteredPromos.flatMap(p => {
    const ids = [...p.dishIds];
    if ((p as any).dishId && !ids.includes((p as any).dishId)) ids.push((p as any).dishId);
    return ids;
  });
  // Los platos de las promos salían con una query sin caché por CADA visita. Los ids vienen de
  // `activePromos`, que ya está cacheada (600s) dentro de getRestaurantBySlug → cacheamos este
  // lookup con el mismo TTL y tag (una edición de carta lo invalida). Sorted → key estable.
  const promoDishes = promoDishIds.length ? await unstable_cache(
    (ids: string[]) => prisma.dish.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, description: true, price: true, photos: true, ingredients: true, ecommerceOnly: true },
    }).catch(() => []),
    [`qr-promo-dishes-${restaurant.slug}`],
    { tags: ["qr-restaurant", `qr-restaurant-${restaurant.slug}`], revalidate: 600 }
  )([...promoDishIds].sort()) : [];
  const promoDishMap = Object.fromEntries(promoDishes.map(d => [d.id, d]));
  // Ocultar el banner en la carta QR si el producto está marcado "solo ecommerce"
  // (Dish.ecommerceOnly): el plato ya se oculta de la carta, su banner también debe.
  const ecomOnlyDishIds = new Set(promoDishes.filter(d => (d as any).ecommerceOnly).map(d => d.id));
  const marketingPromos = filteredPromos
    .filter(p => {
      const allIds = [...p.dishIds, ...((p as any).dishId ? [(p as any).dishId] : [])];
      return !(allIds.length > 0 && allIds.every(id => ecomOnlyDishIds.has(id)));
    })
    .map(p => {
    const allIds = [...p.dishIds, ...((p as any).dishId && !p.dishIds.includes((p as any).dishId) ? [(p as any).dishId] : [])];
    return {
      id: p.id, name: p.name, description: p.description,
      promoType: p.promoType, imageUrl: p.imageUrl,
      discountPct: p.discountPct, promoPrice: p.promoPrice, originalPrice: p.originalPrice,
      validUntil: p.validUntil ? new Date(p.validUntil).toISOString() : null,
      daysOfWeek: p.daysOfWeek || [],
      dishes: allIds.map(id => promoDishMap[id]).filter(Boolean),
      featured: !!(p as any).featured,
      dishIds: allIds,
    };
  });

  // Filter announcements by day of week and date range
  const now = new Date();
  const activeAnnouncements = rawAnnouncements.filter(a => {
    if (a.daysOfWeek.length > 0 && !a.daysOfWeek.includes(todayDow)) return false;
    if (a.startDate && now < new Date(a.startDate)) return false;
    if (a.endDate && now > new Date(a.endDate)) return false; // endDate = fin del día en Chile (ya inclusivo)
    return true;
  }).map(a => ({ id: a.id, text: a.text, linkUrl: a.linkUrl }));

  // Resolve initial view server-side: URL param > restaurant default > fallback
  const validViews = ["premium", "lista", "impact", "feed"];
  const serverView = validViews.includes(urlView || "") ? urlView! : ((restaurant as any).defaultView || "premium");

  // Plan-based feature gating (done server-side so bypassing devtools doesn't help)
  // If the menu isn't actually live (expired trial / no subscription), treat as FREE regardless of DB plan field
  const plan = isMenuLive ? (((restaurant as any).plan || "FREE").toUpperCase()) : "FREE";
  const canShowPromos = plan === "SILVER" || plan === "GOLD" || plan === "PREMIUM";
  const canShowAnnouncements = plan === "GOLD" || plan === "PREMIUM";
  const hasDesignFeatures = plan === "SILVER" || plan === "GOLD" || plan === "PREMIUM";

  const isPremium = restaurant.cartaTheme === "PREMIUM";
  const cartaProps = {
    restaurant,
    categories,
    dishes,
    promotions: restaurant.promotions,
    marketingPromos: canShowPromos ? marketingPromos : [],
    ratingMap: restaurant.ratingMap,
    reviews: (restaurant as any).reviews,
    tableId,
    isQrScan,
    initialView: serverView,
    lang,
    happyHours: ((restaurant as any).happyHours || []).filter((h: any) => !h.channels?.length || h.channels.includes("qr")),
    timeOfDay,
    weather,
    popularDishIds: Array.from(topDishesResult.dishIds),
    announcements: canShowAnnouncements ? activeAnnouncements : [],
  };

  // Fetch lead data for DemoBanner inline form (only if demo)
  const leadData = (restaurant as any).isDemo ? await prisma.lead.findFirst({
    where: { generatedSlug: slug },
    select: { ownerName: true, email: true, whatsapp: true, panelVisitedAt: true, sellerId: true },
    orderBy: { createdAt: "desc" },
  }).catch(() => null) : null;
  // Demo de QuieroComer Ventas (presentada por un vendedor): carta "real" para probar en vivo
  // (botón del garzón) y sin los avisos de "Ir al panel" / "Vista previa".
  const isFieldDemo = !!leadData?.sellerId;
  if (isFieldDemo) (restaurant as any).fieldDemo = true;
  const ownerAlreadyVisitedPanel = !!leadData?.panelVisitedAt || isFieldDemo;
  // Empty carta: show "próximamente" when demo restaurant has no dishes yet
  if ((restaurant as any).isDemo && dishes.length === 0 && !isShowcase && !isEmbed) {
    return <CartaProximamente restaurantName={restaurant.name} logoUrl={restaurant.logoUrl} />;
  }

  const isImpactDemo = (restaurant as any).isDemo && (restaurant as any).defaultView === "impact";
  const colorMode = hasDesignFeatures ? ((restaurant as any).cartaColorMode || "LIGHT") : isImpactDemo ? "DARK" : "LIGHT";
  const themeClass = colorMode === "DARK" ? "carta-dark" : "carta-light";
  const accentColor = hasDesignFeatures ? ((restaurant as any).cartaAccentColor || null) : null;

  // Build Menu structured data for Google rich results (dish photos + prices)
  const allCategories: any[] = (restaurant as any).categories ?? [];
  const allDishes: any[] = (restaurant as any).dishes ?? [];
  const menuSections = allCategories
    .map((cat: any) => {
      const catDishes = allDishes.filter((d: any) => d.categoryId === cat.id);
      if (catDishes.length === 0) return null;
      return {
        '@type': 'MenuSection',
        name: cat.name,
        hasMenuItem: catDishes.map((d: any) => ({
          '@type': 'MenuItem',
          name: d.name,
          ...(d.description ? { description: d.description } : {}),
          ...(d.photos?.length > 0 ? { image: d.photos[0] } : {}),
          offers: {
            '@type': 'Offer',
            price: String(Math.round(d.price)),
            priceCurrency: 'CLP',
          },
        })),
      };
    })
    .filter(Boolean);

  // priceRange from average dish price
  const dishPrices = allDishes.map((d: any) => d.price).filter((p: any) => typeof p === 'number' && p > 0);
  const avgPrice = dishPrices.length > 0 ? dishPrices.reduce((a: number, b: number) => a + b, 0) / dishPrices.length : 0;
  const priceRange = avgPrice === 0 ? undefined : avgPrice < 5000 ? '$' : avgPrice < 10000 ? '$$' : avgPrice < 20000 ? '$$$' : '$$$$';

  // image array: logo first, then first dish photos (up to 5 total)
  const dishPhotos = allDishes.flatMap((d: any) => d.photos ?? []).filter(Boolean).slice(0, 4);
  const imageArray = [...(restaurant.logoUrl ? [restaurant.logoUrl] : []), ...dishPhotos];

  // sameAs: social / maps links
  const sameAsLinks = [
    (restaurant as any).instagram ? `https://www.instagram.com/${(restaurant as any).instagram.replace(/^@/, '')}` : null,
    (restaurant as any).googleMapsUrl || null,
    (restaurant as any).website || null,
  ].filter(Boolean);

  // openingHoursSpecification from orderingBusinessHours
  const BH_DAY_NAMES: Record<string, string> = {
    '0': 'Sunday', '1': 'Monday', '2': 'Tuesday', '3': 'Wednesday',
    '4': 'Thursday', '5': 'Friday', '6': 'Saturday',
  };
  const rawBH = (restaurant as any).orderingBusinessHours;
  const openingHoursSpecification = rawBH
    ? Object.entries(rawBH as Record<string, { open: boolean; from: string; to: string }>)
        .filter(([, v]) => v.open)
        .map(([k, v]) => ({
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: BH_DAY_NAMES[k],
          opens: v.from,
          closes: v.to,
        }))
    : undefined;

  const jsonLd: Record<string, any> = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: restaurant.name,
    url: `https://quierocomer.com/qr/${slug}`,
    ...(imageArray.length > 0 ? { image: imageArray } : {}),
    ...((restaurant as any).address ? {
      address: {
        '@type': 'PostalAddress',
        streetAddress: (restaurant as any).address,
        ...((restaurant as any).commune ? { addressLocality: (restaurant as any).commune } : {}),
        addressCountry: 'CL',
      },
    } : {}),
    ...((restaurant as any).phone ? { telephone: (restaurant as any).phone } : {}),
    ...((restaurant as any).googleRating ? {
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: (restaurant as any).googleRating,
        reviewCount: (restaurant as any).googleRatingCount ?? 1,
      },
    } : {}),
    ...(priceRange ? { priceRange } : {}),
    ...((restaurant as any).primaryCategory ? { servesCuisine: (restaurant as any).primaryCategory } : {}),
    ...((restaurant as any).lat && (restaurant as any).lng ? {
      geo: {
        '@type': 'GeoCoordinates',
        latitude: (restaurant as any).lat,
        longitude: (restaurant as any).lng,
      },
    } : {}),
    ...(openingHoursSpecification?.length ? { openingHoursSpecification } : {}),
    ...(sameAsLinks.length > 0 ? { sameAs: sameAsLinks } : {}),
    hasMenu: menuSections.length > 0 ? {
      '@type': 'Menu',
      name: 'Menú',
      url: `https://quierocomer.com/qr/${slug}`,
      ...((restaurant as any).updatedAt ? { dateModified: new Date((restaurant as any).updatedAt).toISOString() } : {}),
      hasMenuSection: menuSections,
    } : `https://quierocomer.com/qr/${slug}`,
  };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: 'https://quierocomer.com' },
      { '@type': 'ListItem', position: 2, name: restaurant.name, item: `https://quierocomer.com/qr/${slug}` },
    ],
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }} />
      {(restaurant as any).isDemo && !isShowcase && !ownerAlreadyVisitedPanel && <OwnerPanelBar slug={slug} />}
    <div className={`${themeClass}${accentColor ? " carta-custom-accent" : ""}`}>
      <script dangerouslySetInnerHTML={{ __html: `
        try {
          if (location.search.includes("embed=mobile")) {
            document.documentElement.style.scrollbarWidth = "none";
            var s = document.createElement("style");
            s.textContent = "::-webkit-scrollbar{display:none!important}html{scrollbar-width:none!important}";
            document.head.appendChild(s);
          }
          var o = localStorage.getItem("qc_theme_override");
          if (o && ${hasDesignFeatures ? "true" : "false"}) {
            var el = document.currentScript.parentElement;
            el.classList.remove("carta-dark", "carta-light");
            el.classList.add(o === "dark" ? "carta-dark" : "carta-light");
          }
        } catch(e) {}
      `}} />
      {accentColor && (
        <style dangerouslySetInnerHTML={{ __html: `
          .carta-dark, .carta-light {
            --carta-accent: ${accentColor};
            --carta-detail-price: ${accentColor};
            --carta-promo-border: ${accentColor}40;
            --carta-promo-shadow: 0 2px 12px ${accentColor}15;
            --carta-surface-rec: ${accentColor}14;
          }
          .carta-light.carta-custom-accent {
            --carta-promo-bg: linear-gradient(135deg, ${accentColor}0D 0%, ${accentColor}08 100%);
          }
          .carta-dark.carta-custom-accent {
            --carta-promo-bg: linear-gradient(135deg, ${accentColor}0F 0%, ${accentColor}08 100%);
          }
        `}} />
      )}
      {(restaurant as any).isDemo && !isFieldDemo && !isShowcase && (restaurant as any).defaultView !== "impact" && (
        <>
          <DemoBanner restaurantName={restaurant.name} restaurantSlug={slug} restaurantLogo={restaurant.logoUrl} restaurantId={restaurant.id} context="carta" leadName={leadData?.ownerName || undefined} leadEmail={leadData?.email || undefined} leadWhatsapp={leadData?.whatsapp || undefined} plan={(restaurant as any).plan} defaultView={(restaurant as any).defaultView} enabledLangs={(restaurant as any).enabledLangs} />
          <div style={{ height: 0 }} />
          <DemoViewToast restaurantId={restaurant.id} restaurantSlug={slug} defaultView={(restaurant as any).defaultView} />
        </>
      )}
      {isShowcase && !isEmbed && (
        <ShowcaseMobileOnly restaurantSlug={slug} restaurantName={restaurant.name} />
      )}
      {showMultiMenuLanding ? (
        <MultiMenuLanding
          menuGroups={menuGroups}
          restaurantName={restaurant.name}
          logoUrl={restaurant.logoUrl}
          accentColor={accentColor}
          dishes={dishes as any}
          categories={categories as any}
        />
      ) : (
        <DesktopWrapper
          restaurantName={restaurant.name}
          slug={slug}
          restaurant={restaurant as any}
          categories={categories as any}
          dishes={dishes as any}
          popularDishIds={new Set(cartaProps.popularDishIds || [])}
          tableId={tableId}
          isQrScan={isQrScan}
          lang={lang}
          marketingPromos={marketingPromos}
          menuGroups={isMultiMenu ? menuGroups : undefined}
          activeMenuSlug={activeMenuGroup?.slug}
        >
          {isPremium ? (
            <CartaRouter {...cartaProps} menuGroups={isMultiMenu ? menuGroups : undefined} activeMenuSlug={activeMenuGroup?.slug} />
          ) : (
            <CartaBasic {...cartaProps} />
          )}
        </DesktopWrapper>
      )}
    </div>
    {isPaused && <MenuPausedPage restaurantName={restaurant.name} logoUrl={restaurant.logoUrl} />}
</>
  );
}

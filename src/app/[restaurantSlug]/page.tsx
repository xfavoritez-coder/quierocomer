import type { Metadata } from 'next'
import { EMAIL_DEMO } from '@/lib/cuentaDemo'
import { notFound, redirect } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import PageHitTracker from '@/components/PageHitTracker'
import OwnerPanelBar from '@/components/qr/carta/OwnerPanelBar'
import MenuPausedPage from '@/components/qr/MenuPausedPage'
import PaginaLinksVista from '@/components/paginaLinks/PaginaLinksVista'
import { claveLinks, disponiblesDe, horasDe, leerConfigLinks, redesParaMostrar } from '@/lib/paginaLinks/server'
import { botonesDe, saltoDe } from '@/lib/paginaLinks/tipos'
const BASE = 'https://quierocomer.com'

export const revalidate = 3600

type Props = { params: Promise<{ restaurantSlug: string }> }

// ---------------------------------------------------------------------------
// Restaurant landing data
// ---------------------------------------------------------------------------

async function getRestaurantLanding(slug: string) {
  const r = await prisma.restaurant.findFirst({
    // Cuenta demo (correo «demo»): sus locales quedan isActive=false para no salir en los listados públicos,
    // pero su Página de links sí debe abrir (antes rebotaba /slug → /qr/slug → /slug sin fin).
    where: { slug, OR: [{ isActive: true }, { isDemo: true }, { owner: { email: { equals: EMAIL_DEMO, mode: 'insensitive' } } }] },
    select: {
      id: true,
      slug: true,
      name: true,
      logoUrl: true,
      orderingEnabled: true,
      orderingNavHidden: true,
      primaryCategory: true,
      address: true,
      commune: true,
      googleReviewUrl: true,
      googleRating: true,
      googleRatingCount: true,
      reviewReward: true,
      reviewMode: true,
      cartaAccentColor: true,
      cartaColorMode: true,
      profileType: true,
      isDemo: true,
      // Billing
      billingExempt: true,
      subscriptionStatus: true,
      currentPeriodEnd: true,
      trialEndsAt: true,
      flowSubscriptionId: true,
      lastPaymentAt: true,
      // For JSON-LD rich results
      lat: true,
      lng: true,
      instagram: true,
      googleMapsUrl: true,
      website: true,
      phone: true,
      orderingBusinessHours: true,
      ecommerceHours: true,
      ecommerceEnabled: true,
      ecommerceStoreConfig: true,
      updatedAt: true,
      categories: { select: { id: true, name: true }, orderBy: { position: 'asc' } },
      dishes: {
        where: { deletedAt: null, isActive: true, appOnly: false },
        select: { id: true, name: true, description: true, photos: true, price: true, categoryId: true },
        orderBy: { position: 'asc' },
      },
    },
  })
  if (!r) return null
  const loyaltyProgram = await prisma.loyaltyProgram.findUnique({
    where: { restaurantId: r.id },
    select: { active: true, name: true, stampIcon: true },
  })
  return { ...r, loyaltyProgram }
}

// ---------------------------------------------------------------------------
// Restaurant landing page component
// ---------------------------------------------------------------------------

async function RestaurantLanding({ r }: { r: NonNullable<Awaited<ReturnType<typeof getRestaurantLanding>>> & { id: string } }) {
  // Página de links (dic 2026): links, orden, links propios y redes que eligió el dueño en el panel.
  const [cfgLinks, dispLinks] = await Promise.all([leerConfigLinks(r as any), disponiblesDe(r as any)])
  const horasLinks = horasDe(r as any)
  // Diseño propio de la página de links; sin elegir, el de la carta QR.
  const accent = cfgLinks.color || (r as any).cartaAccentColor || '#F4A623'
  const isLight = (cfgLinks.modo || (r as any).cartaColorMode) !== 'DARK'

  // Build full Menu JSON-LD so Google can show dish photos from the canonical URL
  const allCategories = (r as any).categories ?? [];
  const allDishes = (r as any).dishes ?? [];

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
          offers: { '@type': 'Offer', price: String(Math.round(d.price)), priceCurrency: 'CLP' },
        })),
      };
    })
    .filter(Boolean);

  const dishPrices = allDishes.map((d: any) => d.price).filter((p: any) => typeof p === 'number' && p > 0);
  const avgPrice = dishPrices.length > 0 ? dishPrices.reduce((a: number, b: number) => a + b, 0) / dishPrices.length : 0;
  const priceRange = avgPrice === 0 ? undefined : avgPrice < 5000 ? '$' : avgPrice < 10000 ? '$$' : avgPrice < 20000 ? '$$$' : '$$$$';

  const dishPhotos = allDishes.flatMap((d: any) => d.photos ?? []).filter(Boolean).slice(0, 4);
  const imageArray = [...(r.logoUrl ? [r.logoUrl] : []), ...dishPhotos];

  const sameAsLinks = [
    (r as any).instagram ? `https://www.instagram.com/${(r as any).instagram.replace(/^@/, '')}` : null,
    (r as any).googleMapsUrl || null,
    (r as any).website || null,
  ].filter(Boolean);

  const BH_DAY_NAMES: Record<string, string> = {
    '0': 'Sunday', '1': 'Monday', '2': 'Tuesday', '3': 'Wednesday',
    '4': 'Thursday', '5': 'Friday', '6': 'Saturday',
  };
  const rawBH = (r as any).orderingBusinessHours;
  const openingHoursSpecification = rawBH
    ? Object.entries(rawBH as Record<string, { open: boolean; from: string; to: string }>)
        .filter(([, v]) => v.open)
        .map(([k, v]) => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: BH_DAY_NAMES[k], opens: v.from, closes: v.to }))
    : undefined;

  const jsonLd: Record<string, any> = {
    '@context': 'https://schema.org',
    '@type': 'Restaurant',
    name: r.name,
    url: `${BASE}/${r.slug}`,
    ...(imageArray.length > 0 ? { image: imageArray } : {}),
    ...(r.address ? {
      address: {
        '@type': 'PostalAddress',
        streetAddress: r.address,
        ...(r.commune ? { addressLocality: r.commune } : {}),
        addressCountry: 'CL',
      },
    } : {}),
    ...((r as any).phone ? { telephone: (r as any).phone } : {}),
    ...(r.googleRating ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: r.googleRating, reviewCount: r.googleRatingCount || 1 } } : {}),
    ...(priceRange ? { priceRange } : {}),
    ...(r.primaryCategory ? { servesCuisine: r.primaryCategory } : {}),
    ...((r as any).lat && (r as any).lng ? { geo: { '@type': 'GeoCoordinates', latitude: (r as any).lat, longitude: (r as any).lng } } : {}),
    ...(openingHoursSpecification?.length ? { openingHoursSpecification } : {}),
    ...(sameAsLinks.length > 0 ? { sameAs: sameAsLinks } : {}),
    hasMenu: menuSections.length > 0 ? {
      '@type': 'Menu',
      name: 'Menú',
      url: `${BASE}/qr/${r.slug}`,
      ...((r as any).updatedAt ? { dateModified: new Date((r as any).updatedAt).toISOString() } : {}),
      hasMenuSection: menuSections,
    } : `${BASE}/qr/${r.slug}`,
  };

  const breadcrumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: BASE },
      { '@type': 'ListItem', position: 2, name: r.name, item: `${BASE}/${r.slug}` },
    ],
  };

  return (
    <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }} />
    <PageHitTracker restaurantId={r.id} page="landing" />
    <PaginaLinksVista nombre={r.name} logoUrl={r.logoUrl} frase={cfgLinks.frase} portada={cfgLinks.portada} botones={botonesDe(cfgLinks, dispLinks)} redes={redesParaMostrar(cfgLinks, r as any)}
      horas={horasLinks} mostrarHorario={cfgLinks.horario} oscuro={!isLight} acento={accent} />
    </>
  )
}

// ---------------------------------------------------------------------------
// Category slug map
// ---------------------------------------------------------------------------

const CATEGORY_SLUGS: Record<string, string> = {
  'sushi': 'Sushi',
  'pizza': 'Pizza',
  'burger': 'Burger',
  'ramen': 'Ramen',
  'pasta': 'Pasta',
  'tacos': 'Tacos',
  'empanadas': 'Empanadas',
  'mariscos': 'Mariscos',
  'pollo': 'Pollo',
  'vegano': 'Vegano',
  'vegetariano': 'Vegetariano',
  'helados': 'Helados',
  'cafe': 'Café',
  'postres': 'Postres',
  'ensaladas': 'Ensaladas',
  'sandwiches': 'Sándwiches',
  'churrascos': 'Churrascos',
}

// ---------------------------------------------------------------------------
// Data helpers
// ---------------------------------------------------------------------------

async function getCommuneBySlug(slug: string) {
  return prisma.restaurant.findFirst({
    where: { communeSlug: slug, isActive: true, isDemo: false },
    select: { commune: true, communeSlug: true },
  })
}

async function getCommuneDishes(communeSlug: string) {
  const dishes = await prisma.dish.findMany({
    where: {
      isActive: true,
      hiddenFromFeed: false,
      appOnly: false,
      deletedAt: null,
      restaurant: { communeSlug, isActive: true, isDemo: false },
    },
    select: {
      id: true,
      name: true,
      price: true,
      photos: true,
      dishDiet: true,
      restaurant: { select: { name: true, slug: true } },
    },
    orderBy: { position: 'asc' },
    take: 80,
  })
  return dishes
}

async function getCommuneRestaurants(communeSlug: string) {
  return prisma.restaurant.findMany({
    where: { communeSlug, isActive: true, isDemo: false },
    select: { id: true, slug: true, name: true, logoUrl: true, address: true, primaryCategory: true },
    orderBy: { name: 'asc' },
  })
}

async function getGlobalCategoryDishes(category: string, categoryLabel: string) {
  return prisma.dish.findMany({
    where: {
      isActive: true,
      hiddenFromFeed: false,
      appOnly: false,
      deletedAt: null,
      OR: [
        { txCuisine: { has: category } },
        { txDishType: { has: category } },
        { txCuisine: { has: categoryLabel } },
        { txDishType: { has: categoryLabel } },
      ],
      restaurant: { isActive: true, isDemo: false },
    },
    select: {
      id: true,
      name: true,
      price: true,
      photos: true,
      dishDiet: true,
      restaurant: { select: { name: true, slug: true, commune: true } },
    },
    orderBy: { position: 'asc' },
    take: 100,
  })
}

// ---------------------------------------------------------------------------
// generateStaticParams
// ---------------------------------------------------------------------------

// Empty — pages generated on-demand via ISR (avoids connection pool exhaustion at build time)
export async function generateStaticParams() {
  return []
}

// ---------------------------------------------------------------------------
// generateMetadata
// ---------------------------------------------------------------------------

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { restaurantSlug } = await params

  // Check if slug is a global category
  if (CATEGORY_SLUGS[restaurantSlug]) {
    const categoryLabel = CATEGORY_SLUGS[restaurantSlug]
    const title = `${categoryLabel} en Chile · QuieroComer.cl`
    const description = `Los mejores platos de ${categoryLabel.toLowerCase()} en restaurantes de Chile. Fotos reales, precios actualizados.`
    return {
      title,
      description,
      alternates: { canonical: `${BASE}/${restaurantSlug}` },
      openGraph: {
        title,
        description,
        url: `${BASE}/${restaurantSlug}`,
        type: 'website',
        images: [{ url: `${BASE}/opengraph-image`, width: 1200, height: 630 }],
      },
      twitter: { card: 'summary_large_image', title, description },
    }
  }

  // Check if slug is a restaurant
  const rest = await getRestaurantLanding(restaurantSlug)
  if (rest) {
    const communePart = rest.commune ? ` · ${rest.commune}` : ''
    const categoryPart = rest.primaryCategory ? ` · ${rest.primaryCategory}` : ''
    const title = `Carta de ${rest.name}${communePart}${categoryPart} | QuieroComer`
    const description = rest.orderingEnabled && !rest.orderingNavHidden
      ? `Menú completo de ${rest.name}${communePart}. Ver platos, precios y pedir online sin apps.`
      : `Carta digital de ${rest.name}${communePart}. Ver menú completo con fotos y precios actualizados.`
    return {
      title,
      description,
      keywords: [`carta ${rest.name}`, `menú ${rest.name}`, `menu ${rest.name}`, rest.name, rest.commune ?? '', rest.primaryCategory ?? ''].filter(Boolean),
      alternates: { canonical: `${BASE}/${restaurantSlug}` },
      openGraph: {
        title,
        description,
        url: `${BASE}/${restaurantSlug}`,
        type: 'website',
        siteName: 'QuieroComer',
        images: rest.logoUrl
          ? [{ url: rest.logoUrl, width: 800, height: 800, alt: rest.name }]
          : [{ url: `${BASE}/opengraph-image`, width: 1200, height: 630 }],
      },
      twitter: { card: 'summary_large_image', title, description },
    }
  }

  const match = await getCommuneBySlug(restaurantSlug)
  if (!match) return { title: 'QuieroComer' }

  const commune = match.commune!
  const title = `${commune} · Qué pedir · QuieroComer.cl`
  const description = `Descubre qué comer en ${commune}. Los mejores platos de restaurantes en ${commune}, con fotos, precios y opciones veganas y vegetarianas.`

  return {
    title,
    description,
    alternates: { canonical: `${BASE}/${restaurantSlug}` },
    openGraph: {
      title,
      description,
      url: `${BASE}/${restaurantSlug}`,
      type: 'website',
      images: [{ url: `${BASE}/opengraph-image`, width: 1200, height: 630 }],
    },
    twitter: { card: 'summary_large_image', title, description },
  }
}

// ---------------------------------------------------------------------------
// GlobalCategoryPage component
// ---------------------------------------------------------------------------

async function GlobalCategoryPage({ categorySlug }: { categorySlug: string }) {
  const categoryLabel = CATEGORY_SLUGS[categorySlug]!
  const dishes = await getGlobalCategoryDishes(categorySlug, categoryLabel)

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${categoryLabel} en Chile`,
    description: `Los mejores platos de ${categoryLabel.toLowerCase()} en restaurantes de Chile`,
    numberOfItems: dishes.length,
    itemListElement: dishes.slice(0, 20).map((d, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: d.name,
      url: `${BASE}/${d.restaurant.slug}/${slugify(d.name)}`,
    })),
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <main className="min-h-screen bg-white dark:bg-zinc-950">
        <div className="bg-gradient-to-br from-orange-50 to-amber-50 dark:from-zinc-900 dark:to-zinc-800 border-b border-zinc-200 dark:border-zinc-700">
          <div className="max-w-5xl mx-auto px-4 py-10">
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-2">
              <Link href="/" className="hover:underline">QuieroComer.cl</Link>
              {' › '}{categoryLabel}
            </p>
            <h1 className="text-3xl font-bold text-zinc-900 dark:text-white">
              {categoryLabel} en Chile
            </h1>
            <p className="mt-2 text-zinc-600 dark:text-zinc-300">
              {dishes.length} plato{dishes.length !== 1 ? 's' : ''} encontrado{dishes.length !== 1 ? 's' : ''}
            </p>
          </div>
        </div>
        <div className="max-w-5xl mx-auto px-4 py-8">
          {dishes.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {dishes.map((dish, idx) => (
                <Link
                  key={dish.id}
                  href={`/${dish.restaurant.slug}/${slugify(dish.name)}`}
                  className="group rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700 hover:shadow-md transition-shadow bg-white dark:bg-zinc-900"
                >
                  <div className="aspect-square bg-zinc-100 dark:bg-zinc-800 relative overflow-hidden">
                    {dish.photos[0] ? (
                      <Image
                        src={dish.photos[0]}
                        alt={dish.name}
                        fill
                        priority={idx === 0}
                        className="object-cover group-hover:scale-105 transition-transform duration-300"
                        sizes="(max-width: 640px) 50vw, (max-width: 768px) 33vw, 25vw"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-3xl text-zinc-300">🍽</div>
                    )}
                    {dish.dishDiet === 'VEGAN' && (
                      <span className="absolute top-1.5 left-1.5 text-xs bg-green-600 text-white px-1.5 py-0.5 rounded-full font-medium">V</span>
                    )}
                    {dish.dishDiet === 'VEGETARIAN' && (
                      <span className="absolute top-1.5 left-1.5 text-xs bg-lime-600 text-white px-1.5 py-0.5 rounded-full font-medium">Veg</span>
                    )}
                  </div>
                  <div className="p-2.5">
                    <p className="text-sm font-medium text-zinc-800 dark:text-zinc-100 line-clamp-2 leading-snug">{dish.name}</p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">{dish.restaurant.name}</p>
                    {dish.restaurant.commune && (
                      <p className="text-xs text-zinc-400 dark:text-zinc-500 truncate">{dish.restaurant.commune}</p>
                    )}
                    <p className="text-sm font-semibold text-orange-600 dark:text-orange-400 mt-1">
                      ${dish.price.toLocaleString('es-CL')}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-zinc-500 dark:text-zinc-400">
              Aún no hay platos de {categoryLabel.toLowerCase()} cargados.
            </p>
          )}
        </div>
      </main>
    </>
  )
}

// ---------------------------------------------------------------------------
// Page component
// ---------------------------------------------------------------------------

export default async function CommuneOrNotFoundPage({ params }: Props) {
  const { restaurantSlug } = await params

  // Check if slug is a global category
  if (CATEGORY_SLUGS[restaurantSlug]) {
    return <GlobalCategoryPage categorySlug={restaurantSlug} />
  }

  // Check if slug is a restaurant
  const rest = await getRestaurantLanding(restaurantSlug)
  if (rest) {
    // STORE profile: redirect directly to loyalty page
    if (rest.profileType === 'STORE') {
      redirect(`/fidelidad/${restaurantSlug}`)
    }

    // Billing: check if menu is paused
    const _now = new Date()
    const _todayChile = new Date(_now.toLocaleString('en-US', { timeZone: 'America/Santiago' }))
    _todayChile.setHours(0, 0, 0, 0)
    const _chileDate = (d: Date) => { const c = new Date(d.toLocaleString('en-US', { timeZone: 'America/Santiago' })); c.setHours(0, 0, 0, 0); return c; }
    const _periodEnd = rest.currentPeriodEnd ? new Date(rest.currentPeriodEnd as unknown as string) : null
    const _trialEnd = rest.trialEndsAt ? new Date(rest.trialEndsAt as unknown as string) : null
    // 5 días de plazo después del vencimiento para todos (igual que Mi suscripción): no se corta nada.
    const _GRACE_MS = 5 * 24 * 60 * 60 * 1000
    const _gracedEnd = _periodEnd ? new Date(_periodEnd.getTime() + _GRACE_MS) : null
    const isMenuLive =
      (rest as any).billingExempt ||
      rest.isDemo ||
      ((rest as any).subscriptionStatus === 'ACTIVE' && _gracedEnd && _chileDate(_gracedEnd) >= _todayChile) ||
      ((rest as any).subscriptionStatus === 'TRIALING' && _trialEnd && _chileDate(_trialEnd) >= _todayChile) ||
      ((rest as any).subscriptionStatus === 'CANCELED' && _periodEnd && _chileDate(_periodEnd) >= _todayChile)
    const neverPaid = !(rest as any).lastPaymentAt
    // Carta gratis siempre en línea (dueño, dic 2026): el local que nunca pagó no se pausa aunque arrastre una prueba
    // vencida; se ve como carta FREE. Solo se pausa quien pagó y dejó de pagar (pasado el plazo de gracia).
    const isPaused = !isMenuLive && !neverPaid

    const hasOrdering = rest.orderingEnabled && !rest.orderingNavHidden
    const hasLoyalty = !!rest.loyaltyProgram?.active
    const hasReview = rest.reviewMode !== 'off' && (rest.reviewMode === 'private' || !!rest.googleReviewUrl)
    const activeFeatures = [hasOrdering, hasLoyalty, hasReview].filter(Boolean).length

    // Sin features activas y sin página de links armada por el dueño: servir la carta QR directamente.
    const conPaginaLinks = !!(await prisma.platformSetting.findUnique({ where: { key: claveLinks(rest.id) }, select: { key: true } }).catch(() => null))
    if (activeFeatures === 0 && !conPaginaLinks) {
      redirect(`/qr/${restaurantSlug}`)
    }
    // Dueño (dic 2026): si la página de links tiene un solo botón, se va directo a ese link (no tiene sentido
    // mostrar una página con un único botón). No aplica si el menú está en pausa ni a las cuentas demo.
    // Desde dic 2026 el dueño también elige: mostrar siempre la página, o ir directo a un botón (saltoDe).
    if (!isPaused) {
      const [cfgUno, dispUno] = await Promise.all([leerConfigLinks(rest as any), disponiblesDe(rest as any)])
      const salto = saltoDe(cfgUno, botonesDe(cfgUno, dispUno), !rest.isDemo)
      if (salto) redirect(salto.url)
    }
    const leadData = await prisma.lead.findFirst({
      where: { generatedSlug: restaurantSlug },
      select: { panelVisitedAt: true, sellerId: true },
    });
    const ownerAlreadyVisitedPanel = !!leadData?.panelVisitedAt || !!leadData?.sellerId; // demo de Ventas: sin "Ir al panel"
    // Siempre mostrar landing con carta + features activas
    return (
      <>
        {rest.isDemo && !ownerAlreadyVisitedPanel && <OwnerPanelBar slug={restaurantSlug} />}
        <RestaurantLanding r={rest} />
        {isPaused && <MenuPausedPage restaurantName={rest.name} logoUrl={rest.logoUrl} />}
      </>
    )
  }

  // Check if this slug belongs to a paused/inactive restaurant (expired subscription)
  // and redirect to /qr/ which renders the "corte de servicio" overlay properly
  const pausedRest = await prisma.restaurant.findFirst({
    where: { slug: restaurantSlug, isActive: false, isDemo: false },
    select: { id: true },
  })
  if (pausedRest) {
    redirect(`/qr/${restaurantSlug}`)
  }

  const match = await getCommuneBySlug(restaurantSlug)
  if (!match) notFound()

  const commune = match.commune!
  const communeSlug = match.communeSlug!

  const [dishes, restaurants] = await Promise.all([
    getCommuneDishes(communeSlug),
    getCommuneRestaurants(communeSlug),
  ])

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `Qué comer en ${commune}`,
    description: `Los mejores platos de restaurantes en ${commune}`,
    numberOfItems: dishes.length,
    itemListElement: dishes.slice(0, 20).map((d, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: d.name,
      url: `${BASE}/${d.restaurant.slug}/${slugify(d.name)}`,
    })),
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <main className="min-h-screen bg-white dark:bg-zinc-950">
        {/* Header */}
        <div className="bg-gradient-to-br from-orange-50 to-amber-50 dark:from-zinc-900 dark:to-zinc-800 border-b border-zinc-200 dark:border-zinc-700">
          <div className="max-w-5xl mx-auto px-4 py-10">
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mb-2">
              <Link href="/" className="hover:underline">QuieroComer.cl</Link>
              {' › '}{commune}
            </p>
            <h1 className="text-3xl font-bold text-zinc-900 dark:text-white">
              Qué comer en {commune}
            </h1>
            <p className="mt-2 text-zinc-600 dark:text-zinc-300">
              {restaurants.length} restaurante{restaurants.length !== 1 ? 's' : ''} · {dishes.length} plato{dishes.length !== 1 ? 's' : ''}
            </p>
            <div className="flex gap-2 mt-4 flex-wrap">
              <Link
                href={`/${communeSlug}/vegano`}
                className="text-sm px-3 py-1.5 rounded-full bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200 hover:bg-green-200 dark:hover:bg-green-800 transition-colors"
              >
                Opciones veganas
              </Link>
              <Link
                href={`/${communeSlug}/vegetariano`}
                className="text-sm px-3 py-1.5 rounded-full bg-lime-100 text-lime-800 dark:bg-lime-900 dark:text-lime-200 hover:bg-lime-200 dark:hover:bg-lime-800 transition-colors"
              >
                Opciones vegetarianas
              </Link>
            </div>
          </div>
        </div>

        <div className="max-w-5xl mx-auto px-4 py-8">
          {/* Restaurants list */}
          {restaurants.length > 0 && (
            <section className="mb-10">
              <h2 className="text-xl font-semibold text-zinc-800 dark:text-zinc-100 mb-4">
                Restaurantes en {commune}
              </h2>
              <div className="flex flex-wrap gap-3">
                {restaurants.map(r => (
                  <Link
                    key={r.id}
                    href={`/${communeSlug}/${r.slug}`}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:border-orange-400 dark:hover:border-orange-500 transition-colors bg-white dark:bg-zinc-900"
                  >
                    {r.logoUrl && (
                      <Image src={r.logoUrl} alt={r.name} width={28} height={28} className="rounded-full object-cover w-7 h-7" />
                    )}
                    <span className="text-sm font-medium text-zinc-700 dark:text-zinc-200">{r.name}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Dishes grid */}
          {dishes.length > 0 ? (
            <section>
              <h2 className="text-xl font-semibold text-zinc-800 dark:text-zinc-100 mb-4">
                Platos destacados en {commune}
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {dishes.map((dish, idx) => (
                  <Link
                    key={dish.id}
                    href={`/${dish.restaurant.slug}/${slugify(dish.name)}`}
                    className="group rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700 hover:shadow-md transition-shadow bg-white dark:bg-zinc-900"
                  >
                    <div className="aspect-square bg-zinc-100 dark:bg-zinc-800 relative overflow-hidden">
                      {dish.photos[0] ? (
                        <Image
                          src={dish.photos[0]}
                          alt={dish.name}
                          fill
                          priority={idx === 0}
                          className="object-cover group-hover:scale-105 transition-transform duration-300"
                          sizes="(max-width: 640px) 50vw, (max-width: 768px) 33vw, 25vw"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-3xl text-zinc-300">
                          🍽
                        </div>
                      )}
                      {dish.dishDiet === 'VEGAN' && (
                        <span className="absolute top-1.5 left-1.5 text-xs bg-green-600 text-white px-1.5 py-0.5 rounded-full font-medium">V</span>
                      )}
                      {dish.dishDiet === 'VEGETARIAN' && (
                        <span className="absolute top-1.5 left-1.5 text-xs bg-lime-600 text-white px-1.5 py-0.5 rounded-full font-medium">Veg</span>
                      )}
                    </div>
                    <div className="p-2.5">
                      <p className="text-sm font-medium text-zinc-800 dark:text-zinc-100 line-clamp-2 leading-snug">{dish.name}</p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">{dish.restaurant.name}</p>
                      <p className="text-sm font-semibold text-orange-600 dark:text-orange-400 mt-1">
                        ${dish.price.toLocaleString('es-CL')}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          ) : (
            <p className="text-zinc-500 dark:text-zinc-400">
              Aún no hay platos cargados para restaurantes en {commune}.
            </p>
          )}
        </div>
      </main>
    </>
  )
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
}

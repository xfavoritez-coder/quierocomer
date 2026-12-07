import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getRestaurantBySlug } from "@/lib/qr/queries/getRestaurant";
import { conRepetibles } from "@/lib/modificadores/repetibles";
import { ocultosEnCanal, conPrecioCanal } from "@/lib/carta/canales";
import { prisma } from "@/lib/prisma";
import { getCachedTopDishIds } from "@/lib/qr/utils/getTopDishIds";
import OrderMenuPage from "@/components/order/OrderMenuPage";
import { OrderCartProvider } from "@/components/order/OrderCartContext";
import MenuPausedPage from "@/components/qr/MenuPausedPage";
import CartaProximamente from "@/components/qr/carta/CartaProximamente";
import PageHitTracker from "@/components/PageHitTracker";
import OwnerPanelBar from "@/components/qr/carta/OwnerPanelBar";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const restaurant = await getRestaurantBySlug(slug, "es");
  if (!restaurant) return {};
  return {
    title: `Pedir en ${restaurant.name} | QuieroComer`,
    description: `Arma tu pedido de ${restaurant.name} y envíalo directo por WhatsApp. Sin apps, sin comisiones.`,
    alternates: { canonical: `https://quierocomer.com/pedir/${slug}` },
    openGraph: {
      title: `🛍️ Pide en ${restaurant.name}`,
      description: `Elige tus platos y envía tu pedido por WhatsApp. Rápido, sin apps.`,
      images: restaurant.logoUrl
        ? [{ url: restaurant.logoUrl, width: 400, height: 400, alt: restaurant.name }]
        : [],
      type: "website",
    },
    twitter: {
      card: "summary",
      title: `🛍️ Pide en ${restaurant.name}`,
      description: `Elige tus platos y envía tu pedido por WhatsApp. Rápido, sin apps.`,
      images: restaurant.logoUrl ? [restaurant.logoUrl] : [],
    },
  };
}

export default async function PedirPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  const [restaurant, config] = await Promise.all([
    getRestaurantBySlug(slug, "es"),
    prisma.restaurant.findUnique({
      where: { slug },
      select: {
        id: true, slug: true, name: true, logoUrl: true, plan: true,
        orderingEnabled: true, orderingPhone: true, orderingDelivery: true,
        orderingMinAmount: true, orderingWaitTime: true, orderingNote: true, orderingPaymentMethods: true,
        orderingBannerUrl: true, orderingMode: true, orderingShowFeatured: true,
        orderingColumns: true, orderingShowIdentify: true, orderingCategoryPhotos: true,
        whatsapp: true, address: true, phone: true,
        defaultView: true, cartaColorMode: true, cartaAccentColor: true, filterBarEnabled: true,
        billingExempt: true, isDemo: true,
        subscriptionStatus: true, currentPeriodEnd: true, trialEndsAt: true,
        flowSubscriptionId: true,
        orderingBusinessHours: true,
      },
    }),
  ]);

  if (!restaurant || !config) return notFound();

  // Only PREMIUM (or TRIALING or billingExempt) can use ordering (excepción: el-menu-de-la-esquina con plan GOLD)
  const ORDERING_EXCEPTIONS = ["el-menu-de-la-esquina"];
  const isOnTrial = config.subscriptionStatus === "TRIALING";
  if (config.plan !== "PREMIUM" && !isOnTrial && !config.billingExempt && !config.isDemo && !ORDERING_EXCEPTIONS.includes(slug)) {
    return (
      <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: "var(--font-body, sans-serif)", background: "#fafafa" }}>
        <div style={{ textAlign: "center", maxWidth: 360 }}>
          {config.logoUrl && <img src={config.logoUrl} alt={config.name} style={{ width: 72, height: 72, borderRadius: "50%", objectFit: "cover", display: "block", margin: "0 auto 16px" }} />}
          <h1 style={{ fontSize: "1.1rem", fontWeight: 700, margin: "0 0 8px" }}>{config.name}</h1>
          <p style={{ fontSize: "0.85rem", color: "#666", lineHeight: 1.6 }}>Los pedidos online no están disponibles en este restaurante por el momento.</p>
        </div>
      </div>
    );
  }

  // Verificar si el plan está vigente
  const chileDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(d);
  const todayChile = chileDate(new Date());
  const periodEnd = config.currentPeriodEnd ? new Date(config.currentPeriodEnd) : null;
  const trialEnd = config.trialEndsAt ? new Date(config.trialEndsAt) : null;
  // Para suscriptores con autocobro Flow activo: 5 días de gracia post-vencimiento
  // para cubrir retrasos de webhook. Pagos manuales: sin gracia, se corta en fecha.
  const hasAutoRenewal = !!(config as any).flowSubscriptionId;
  const GRACE_MS = hasAutoRenewal ? 5 * 24 * 60 * 60 * 1000 : 0;
  const gracedEnd = periodEnd ? new Date(periodEnd.getTime() + GRACE_MS) : null;
  const isMenuLive =
    config.billingExempt ||
    config.isDemo ||
    (config.subscriptionStatus === "ACTIVE" && gracedEnd && chileDate(gracedEnd) >= todayChile) ||
    (config.subscriptionStatus === "TRIALING" && trialEnd && chileDate(trialEnd) >= todayChile) ||
    (config.subscriptionStatus === "CANCELED" && periodEnd && chileDate(periodEnd) >= todayChile);
  const isPaused = !isMenuLive;

  // Ordering is disabled (only block if not paused — paused shows overlay over menu)
  if (!config.orderingEnabled && !isPaused) {
    return (
      <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: "var(--font-body, sans-serif)", background: "#fafafa" }}>
        <div style={{ textAlign: "center", maxWidth: 360 }}>
          {config.logoUrl && <img src={config.logoUrl} alt={config.name} style={{ width: 72, height: 72, borderRadius: "50%", objectFit: "cover", display: "block", margin: "0 auto 16px" }} />}
          <h1 style={{ fontSize: "1.1rem", fontWeight: 700, margin: "0 0 8px" }}>{config.name}</h1>
          <p style={{ fontSize: "0.85rem", color: "#666", lineHeight: 1.6 }}>Los pedidos online no están disponibles en este momento. Visítanos o contáctanos directamente.</p>
        </div>
      </div>
    );
  }

  const topDishes = await getCachedTopDishIds(config.id).catch(() => ({ dishIds: [] as string[] }));

  // Filtrar categorías por horario (igual que carta QR)
  const chileNow = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" }));
  const currentDay = chileNow.getDay();
  const currentTime = `${String(chileNow.getHours()).padStart(2, "0")}:${String(chileNow.getMinutes()).padStart(2, "0")}`;
  const filteredCats = (restaurant as any).categories.filter((cat: any) => {
    if (!cat.scheduleDays || cat.scheduleDays.length === 0) return true;
    if (!cat.scheduleDays.includes(currentDay)) return false;
    if (cat.scheduleStart && currentTime < cat.scheduleStart) return false;
    if (cat.scheduleEnd && currentTime > cat.scheduleEnd) return false;
    return true;
  });
  const visibleCatIds = new Set(filteredCats.map((c: any) => c.id));
  // 004 · Mi carta «Se ve en»: productos apagados en WhatsApp (nunca rompe si falta la tabla).
  const ocultosWsp = await ocultosEnCanal(config.id, "whatsapp");
  const scheduledRestaurant = {
    ...(restaurant as any),
    // filterBarEnabled se lee del query `config` (sin caché) para que el toggle se refleje
    // al instante; el `restaurant` viene de getRestaurantBySlug que cachea 5 min.
    filterBarEnabled: (config as any).filterBarEnabled ?? true,
    categories: filteredCats,
    // En Pedidos online se ocultan los platos marcados como hideFromOrdering (siguen en la carta /qr).
    // Mi carta › Tabla de precios: precio propio de WhatsApp (vacío = precio base). El carrito y el total del pedido
    // (OrderMenuPage/OrderCheckout → /api/orders) salen de estos mismos price/discountPrice.
    dishes: conPrecioCanal(
      (restaurant as any).dishes.filter((d: any) => visibleCatIds.has(d.categoryId) && !d.hideFromOrdering && !ocultosWsp.has(d.id)),
      (restaurant as any)._preciosCanal?.whatsapp,
    ),
  };
  // Preguntas donde se puede repetir la misma opción (− / +). Sin caché: el toggle se ve al instante.
  await conRepetibles(scheduledRestaurant.dishes.flatMap((d: any) => (d.modifierTemplates || []).flatMap((t: any) => t.groups || [])));

  // Empty carta: demo restaurant with no dishes yet
  if (config.isDemo && scheduledRestaurant.dishes.length === 0 && !isPaused) {
    return <CartaProximamente restaurantName={config.name} logoUrl={config.logoUrl} />;
  }

  const orderingConfig = {
    phone: config.orderingPhone || config.whatsapp || config.phone || "",
    delivery: config.orderingDelivery as "PICKUP" | "DELIVERY" | "BOTH",
    minAmount: config.orderingMinAmount ?? null,
    waitTime: config.orderingWaitTime ?? null,
    note: config.orderingNote ?? null,
    address: config.address ?? null,
    paymentMethods: ((config as any).orderingPaymentMethods || "efectivo,transferencia,tarjeta").split(",").filter(Boolean) as string[],
    orderingBannerUrl: (config as any).orderingBannerUrl || null,
    cartaView: (config as any).defaultView || "lista",
    cartaColorMode: (config as any).cartaColorMode || "LIGHT",
    cartaAccentColor: (config as any).cartaAccentColor || null,
    orderingMode: (config as any).orderingMode || "whatsapp",
    showFeatured: (config as any).orderingShowFeatured ?? true,
    columns: (config as any).orderingColumns || "one",
    showIdentify: (config as any).orderingShowIdentify ?? false,
    categoryPhotos: (config as any).orderingCategoryPhotos ?? true,
  };

  // ── Business hours check ──────────────────────────────────────────────────
  const rawBH = (config as any).orderingBusinessHours ?? null;
  let isClosed = false;
  let closedBusinessHours: Record<string, { open: boolean; from: string; to: string }> | null = null;
  const bhDays = rawBH && typeof rawBH === "object" ? Object.values(rawBH as Record<string, any>) : [];
  const anyDayOpen = bhDays.some((d: any) => d?.open === true);
  if (rawBH && typeof rawBH === "object" && anyDayOpen) {
    closedBusinessHours = rawBH as any;
    const day = String(chileNow.getDay()); // 0=Dom…6=Sab
    const dayConfig = (rawBH as any)[day];
    if (!dayConfig || !dayConfig.open) {
      isClosed = true;
    } else {
      const nowMins = chileNow.getHours() * 60 + chileNow.getMinutes();
      const parseMins = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
      const fromMins = parseMins(dayConfig.from || "00:00");
      const rawTo = dayConfig.to || "23:59";
      // "00:00" as closing time means midnight (end of day) = 1440 mins
      const toMins = rawTo === "00:00" ? 1440 : parseMins(rawTo);
      if (fromMins <= toMins) {
        // Normal range (e.g. 17:00 → 23:00 or 17:00 → 00:00=1440)
        isClosed = nowMins < fromMins || nowMins >= toMins;
      } else {
        // Crosses midnight (e.g. 22:00 → 02:00): open if nowMins >= fromMins OR nowMins < toMins
        isClosed = nowMins < fromMins && nowMins >= toMins;
      }
    }
  }

  const leadData = await prisma.lead.findFirst({
    where: { generatedSlug: slug },
    select: { panelVisitedAt: true, sellerId: true },
  });
  const ownerAlreadyVisitedPanel = !!leadData?.panelVisitedAt || !!leadData?.sellerId; // demo de Ventas: sin "Ir al panel"

  return (
    <>
      <PageHitTracker restaurantId={config.id} page="pedir" />
      {config.isDemo && !ownerAlreadyVisitedPanel && <OwnerPanelBar slug={slug} />}
      <OrderCartProvider>
        {isPaused && <MenuPausedPage restaurantName={config.name} logoUrl={config.logoUrl} mode="ordering" />}
        <OrderMenuPage
          restaurant={scheduledRestaurant as any}
          orderingConfig={orderingConfig}
          popularDishIds={topDishes.dishIds}
          isClosed={isClosed}
          businessHours={closedBusinessHours}
        />
      </OrderCartProvider>
    </>
  );
}

import { prisma } from "@/lib/prisma";
import { getPricing, type PricePlan } from "@/lib/pricing";
import { bonosDe, montoBono } from "@/lib/billing/bonos";

const IVA_RATE = 0.19;

// ── Types ────────────────────────────────────────────────────────

export interface SubscriptionItem {
  itemId: string;
  itemType: string;
  categoryId: string | null;
  status: string;
  name: string;
  price: number; // net CLP effective (override or catalog)
  priceOverride: number | null;
  catalogPrice: number;
  /** Bonificado por QuieroComer (superadmin): no se cobra mientras esté vigente. */
  bonificado?: boolean;
  /** Hasta cuándo dura la bonificación (null = para siempre). */
  bonoHasta?: string | null;
}

export interface BillingTotal {
  items: SubscriptionItem[];
  subtotal: number;
  discount: number;
  discountType: string | null;
  customPrice: number | null;
  /** Lo que se descuenta por ítems bonificados (neto, ya restado de totalNet). */
  bono: number;
  totalNet: number;
  totalGross: number; // net + IVA
}

// ── Core helpers ─────────────────────────────────────────────────

/**
 * Get all active/trialing subscriptions for a restaurant, resolved against PricingConfig.
 */
export async function getRestaurantSubscriptions(restaurantId: string): Promise<SubscriptionItem[]> {
  const [subs, config, bonos] = await Promise.all([
    prisma.billingSubscription.findMany({
      where: { restaurantId, status: { in: ["ACTIVE", "TRIALING"] } },
    }),
    getPricing(),
    bonosDe(restaurantId),
  ]);
  const bonoDe = new Map(bonos.map((b) => [b.itemId, b]));

  const allItems = [...config.plans, ...config.addons];
  const itemMap = new Map<string, PricePlan>(allItems.map(p => [p.id, p]));

  return subs.map(sub => {
    const catalog = itemMap.get(sub.itemId);
    const catalogPrice = catalog?.price ?? 0;
    // Un módulo de cobro anual (p. ej. el dominio) se cobra al contratarlo, nunca en el total del mes.
    const price = catalog?.cobro === "anual" ? 0 : sub.priceOverride ?? catalogPrice;
    return {
      itemId: sub.itemId,
      itemType: sub.itemType,
      categoryId: sub.categoryId,
      status: sub.status,
      name: catalog?.name ?? sub.itemId,
      price,
      priceOverride: sub.priceOverride,
      catalogPrice,
      ...(bonoDe.has(sub.itemId) ? { bonificado: true, bonoHasta: bonoDe.get(sub.itemId)!.hasta } : {}),
    };
  });
}

/**
 * Calculate the monthly billing total for a restaurant.
 */
export async function calculateMonthlyTotal(restaurantId: string): Promise<BillingTotal> {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: {
      billingExempt: true,
      billingCustomPrice: true,
      billingDiscount: true,
      billingDiscountType: true,
    },
  });

  const items = await getRestaurantSubscriptions(restaurantId);

  if (!restaurant || restaurant.billingExempt) {
    return { items, subtotal: 0, discount: 0, discountType: null, customPrice: null, bono: 0, totalNet: 0, totalGross: 0 };
  }

  const subtotal = items.reduce((sum, i) => sum + i.price, 0);

  // Custom price overrides everything
  if (restaurant.billingCustomPrice != null) {
    const totalNet = restaurant.billingCustomPrice;
    return {
      items, subtotal,
      discount: subtotal - totalNet,
      discountType: "custom",
      customPrice: restaurant.billingCustomPrice,
      bono: 0, // el precio especial manda: no se le resta nada más
      totalNet,
      totalGross: Math.round(totalNet * (1 + IVA_RATE)),
    };
  }

  // Apply discount
  let discount = 0;
  const discountType = restaurant.billingDiscountType || null;
  if (restaurant.billingDiscount && discountType) {
    if (discountType === "percent") {
      discount = Math.round(subtotal * restaurant.billingDiscount / 100);
    } else {
      discount = restaurant.billingDiscount; // fixed CLP
    }
  }

  const conDescuento = Math.max(0, subtotal - discount);
  // Ítems bonificados: se resta su parte proporcional (misma regla que la vitrina, ver lib/billing/bonos.ts).
  const bono = montoBono(subtotal, conDescuento, items.filter((i) => i.bonificado).reduce((s, i) => s + i.price, 0));
  const totalNet = conDescuento - bono;
  return {
    items, subtotal, discount, discountType, customPrice: null, bono,
    totalNet,
    totalGross: Math.round(totalNet * (1 + IVA_RATE)),
  };
}

// ── Feature gating ───────────────────────────────────────────────

/**
 * Check if a restaurant has an active subscription for a specific item.
 */
export async function hasActiveItem(restaurantId: string, itemId: string): Promise<boolean> {
  const sub = await prisma.billingSubscription.findUnique({
    where: { restaurantId_itemId: { restaurantId, itemId } },
  });
  return sub?.status === "ACTIVE" || sub?.status === "TRIALING";
}

/**
 * Check if a restaurant has any active plan in a category (e.g. "__plans" for POS, "tienda-online").
 */
export async function hasActivePlanInCategory(restaurantId: string, categoryId: string): Promise<boolean> {
  const sub = await prisma.billingSubscription.findFirst({
    where: { restaurantId, categoryId, status: { in: ["ACTIVE", "TRIALING"] } },
  });
  return !!sub;
}

/**
 * Get the active plan in a category (returns the subscription item or null).
 */
export async function getActivePlanInCategory(restaurantId: string, categoryId: string): Promise<SubscriptionItem | null> {
  const sub = await prisma.billingSubscription.findFirst({
    where: { restaurantId, categoryId, status: { in: ["ACTIVE", "TRIALING"] } },
  });
  if (!sub) return null;
  const config = await getPricing();
  const allItems = [...config.plans, ...config.addons];
  const catalog = allItems.find(p => p.id === sub.itemId);
  return {
    itemId: sub.itemId,
    itemType: sub.itemType,
    categoryId: sub.categoryId,
    status: sub.status,
    name: catalog?.name ?? sub.itemId,
    price: sub.priceOverride ?? catalog?.price ?? 0,
    priceOverride: sub.priceOverride,
    catalogPrice: catalog?.price ?? 0,
  };
}

// ── Subscription management ──────────────────────────────────────

/**
 * Activate a plan for a restaurant (deactivates existing plan in same category).
 */
export async function activatePlan(
  restaurantId: string,
  itemId: string,
  itemType: "plan" | "addon",
  categoryId: string | null,
  priceOverride?: number | null,
) {
  // If it's a plan (not addon), deactivate existing in same category
  if (itemType === "plan" && categoryId) {
    await prisma.billingSubscription.updateMany({
      where: { restaurantId, categoryId, status: { in: ["ACTIVE", "TRIALING"] } },
      data: { status: "CANCELED", canceledAt: new Date() },
    });
  }

  // Upsert the subscription
  await prisma.billingSubscription.upsert({
    where: { restaurantId_itemId: { restaurantId, itemId } },
    update: { status: "ACTIVE", priceOverride: priceOverride ?? null, canceledAt: null, activatedAt: new Date() },
    create: { restaurantId, itemId, itemType, categoryId, status: "ACTIVE", priceOverride: priceOverride ?? null },
  });
}

/**
 * Deactivate (cancel) a subscription item.
 */
export async function deactivateItem(restaurantId: string, itemId: string) {
  await prisma.billingSubscription.updateMany({
    where: { restaurantId, itemId, status: { in: ["ACTIVE", "TRIALING"] } },
    data: { status: "CANCELED", canceledAt: new Date() },
  });
}

/**
 * Módulos que se encienden solos al contratarlos en Mi suscripción (dic 2026).
 * - Inventario (add-on «inventario»): enciende Restaurant.bodegaEnabled, que es lo que revisan las API de Bodega.
 *   Si se quita del plan, se apaga; si el superadmin lo encendió a mano (sin add-on), no se toca.
 * - Finanzas (add-on «finanzas») no usa una marca: /api/panel/me lo calcula desde la suscripción.
 */
export const ADDON_INVENTARIO = "inventario";
export const ADDON_FINANZAS = "finanzas";
export async function sincronizarModulos(restaurantId: string, antes: string[], despues: string[]) {
  const tenia = antes.includes(ADDON_INVENTARIO);
  const tiene = despues.includes(ADDON_INVENTARIO);
  if (tiene && !tenia) await prisma.restaurant.update({ where: { id: restaurantId }, data: { bodegaEnabled: true } });
  else if (tenia && !tiene) await prisma.restaurant.update({ where: { id: restaurantId }, data: { bodegaEnabled: false } });
}

/** Locales que tienen Finanzas incluido sin contratarlo (los que lo usaban antes de que fuera un módulo pagado). */
const FINANZAS_INCLUIDO = ["horusvegan"];
/**
 * Ids de los locales que pueden usar Finanzas: los incluidos y los que tienen el add-on activo.
 * Restaurant.financialEnabled NO se usa: quedó encendido en casi todos los locales y no dice si lo pagan.
 */
export async function localesConFinanzas(locales: { id: string; slug: string }[], opts?: { sinPruebas?: boolean }): Promise<Set<string>> {
  const out = new Set(locales.filter((l) => FINANZAS_INCLUIDO.includes(l.slug)).map((l) => l.id));
  if (!locales.length) return out;
  // Prueba gratis de 7 días (src/lib/pruebas.ts): mientras dura, Finanzas se puede usar.
  if (!opts?.sinPruebas) {
    const { conPruebaFinanzas } = await import("@/lib/pruebas");
    (await conPruebaFinanzas(locales.map((l) => l.id))).forEach((id) => out.add(id));
  }
  const subs = await prisma.billingSubscription.findMany({
    where: { restaurantId: { in: locales.map((l) => l.id) }, itemId: ADDON_FINANZAS, status: { in: ["ACTIVE", "TRIALING"] } },
    select: { restaurantId: true },
  });
  subs.forEach((s) => out.add(s.restaurantId));
  return out;
}

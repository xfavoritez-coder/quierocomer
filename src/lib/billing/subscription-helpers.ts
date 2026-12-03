import { prisma } from "@/lib/prisma";
import { getPricing, type PricePlan } from "@/lib/pricing";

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
}

export interface BillingTotal {
  items: SubscriptionItem[];
  subtotal: number;
  discount: number;
  discountType: string | null;
  customPrice: number | null;
  totalNet: number;
  totalGross: number; // net + IVA
}

// ── Core helpers ─────────────────────────────────────────────────

/**
 * Get all active/trialing subscriptions for a restaurant, resolved against PricingConfig.
 */
export async function getRestaurantSubscriptions(restaurantId: string): Promise<SubscriptionItem[]> {
  const [subs, config] = await Promise.all([
    prisma.billingSubscription.findMany({
      where: { restaurantId, status: { in: ["ACTIVE", "TRIALING"] } },
    }),
    getPricing(),
  ]);

  const allItems = [...config.plans, ...config.addons];
  const itemMap = new Map<string, PricePlan>(allItems.map(p => [p.id, p]));

  return subs.map(sub => {
    const catalog = itemMap.get(sub.itemId);
    const catalogPrice = catalog?.price ?? 0;
    const price = sub.priceOverride ?? catalogPrice;
    return {
      itemId: sub.itemId,
      itemType: sub.itemType,
      categoryId: sub.categoryId,
      status: sub.status,
      name: catalog?.name ?? sub.itemId,
      price,
      priceOverride: sub.priceOverride,
      catalogPrice,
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
    return { items, subtotal: 0, discount: 0, discountType: null, customPrice: null, totalNet: 0, totalGross: 0 };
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

  const totalNet = Math.max(0, subtotal - discount);
  return {
    items, subtotal, discount, discountType, customPrice: null,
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

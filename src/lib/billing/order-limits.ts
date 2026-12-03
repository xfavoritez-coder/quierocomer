import { prisma } from "@/lib/prisma";

/**
 * Plan limits: maps tienda plan itemId to max monthly orders.
 * null = unlimited
 */
const PLAN_LIMITS: Record<string, number | null> = {
  "tienda-pequeno": 100,
  "tienda-crecer": 500,
  "tienda-alto": null, // unlimited
};

/**
 * Get the monthly order limit for a restaurant.
 * Returns { limit, used, remaining, pct } or null if no tienda plan / unlimited.
 */
export async function getOrderLimit(restaurantId: string): Promise<{
  limit: number;
  used: number;
  remaining: number;
  pct: number;
} | null> {
  // Check for manual override first
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { billingMaxOrders: true, billingExempt: true },
  });

  if (!restaurant) return null;
  if (restaurant.billingExempt) return null; // exempt = no limits

  let limit: number | null = restaurant.billingMaxOrders;

  // If no manual override, derive from tienda plan
  if (limit == null) {
    const tiendaSub = await prisma.billingSubscription.findFirst({
      where: { restaurantId, categoryId: "tienda-online", status: { in: ["ACTIVE", "TRIALING"] } },
    });
    if (!tiendaSub) return null; // no tienda plan
    limit = PLAN_LIMITS[tiendaSub.itemId] ?? null;
    if (limit == null) return null; // unlimited
  }

  // Count orders this month (Chile timezone)
  const chileNow = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" }));
  const monthStart = new Date(chileNow.getFullYear(), chileNow.getMonth(), 1);

  const used = await prisma.onlineOrder.count({
    where: {
      restaurantId,
      status: { not: "CANCELLED" },
      createdAt: { gte: monthStart },
    },
  });

  const remaining = Math.max(0, limit - used);
  const pct = limit > 0 ? Math.round((used / limit) * 100) : 0;

  return { limit, used, remaining, pct };
}

/**
 * Check if a restaurant can place a new order.
 * Returns { allowed: true } or { allowed: false, reason: string }
 */
export async function canPlaceOrder(restaurantId: string): Promise<{ allowed: boolean; reason?: string }> {
  const limits = await getOrderLimit(restaurantId);
  if (!limits) return { allowed: true }; // no limit or unlimited

  if (limits.remaining <= 0) {
    return {
      allowed: false,
      reason: `Has alcanzado el límite de ${limits.limit} pedidos mensuales de tu plan. Sube de plan para seguir recibiendo pedidos.`,
    };
  }

  return { allowed: true };
}

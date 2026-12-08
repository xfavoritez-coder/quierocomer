import { getPromo } from "@/lib/billing/promo";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth } from "@/lib/adminAuth";
import { getPricing } from "@/lib/pricing";
import { calculateMonthlyTotal } from "@/lib/billing/subscription-helpers";

/**
 * GET /api/billing/subscription-data?restaurantId=X
 * Returns everything the subscription page needs:
 * - Restaurant billing state
 * - Active subscriptions resolved against PricingConfig
 * - Full pricing catalog (plans + addons)
 * - Monthly total breakdown
 * - Payment history
 * - Billing info
 */
export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  const restaurantId = req.nextUrl.searchParams.get("restaurantId");
  if (!restaurantId) return NextResponse.json({ error: "restaurantId requerido" }, { status: 400 });

  // Todas las queries en un solo Promise.all — antes ordersThisMonth e invoices iban secuenciales.
  // calculateMonthlyTotal ya llama a getRestaurantSubscriptions, así que billing.items = subscriptions.
  const chileNow = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" }));
  const monthStart = new Date(chileNow.getFullYear(), chileNow.getMonth(), 1);

  const [restaurant, config, billing, payments, promo, ordersThisMonth, invoices] = await Promise.all([
    prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: {
        id: true, name: true, plan: true,
        subscriptionStatus: true, currentPeriodEnd: true, lastPaymentAt: true,
        trialEndsAt: true, billingExempt: true,
        billingCustomPrice: true, billingDiscount: true, billingDiscountType: true,
        billingMaxOrders: true, customPlanPriceNet: true,
        flowSubscriptionId: true,
        billingRut: true, billingCompanyName: true, billingGiro: true,
        billingAddress: true, billingCity: true, billingEmail: true,
        billingContactName: true, billingPhone: true,
      },
    }),
    getPricing(),
    calculateMonthlyTotal(restaurantId),
    prisma.panelActivity.findMany({
      where: { restaurantId, action: { in: ["payment_received", "manual_payment"] } },
      select: { id: true, action: true, details: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    getPromo(restaurantId),
    prisma.onlineOrder.count({
      where: { restaurantId, status: { not: "CANCELLED" }, createdAt: { gte: monthStart } },
    }),
    prisma.invoice.findMany({
      where: { restaurantId },
      select: { id: true, periodo: true, pdfUrl: true, emittedAt: true, emailSentAt: true, total: true },
      orderBy: { emittedAt: "desc" },
      take: 20,
    }),
  ]);
  const subscriptions = billing.items;

  if (!restaurant) return NextResponse.json({ error: "Restaurante no encontrado" }, { status: 404 });

  const hasAutoRenewal = !!restaurant.flowSubscriptionId;

  return NextResponse.json({
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      plan: restaurant.plan,
      subscriptionStatus: restaurant.subscriptionStatus,
      currentPeriodEnd: restaurant.currentPeriodEnd?.toISOString() || null,
      lastPaymentAt: restaurant.lastPaymentAt?.toISOString() || null,
      trialEndsAt: restaurant.trialEndsAt?.toISOString() || null,
      billingExempt: restaurant.billingExempt,
      billingCustomPrice: restaurant.billingCustomPrice,
      billingDiscount: restaurant.billingDiscount,
      billingDiscountType: restaurant.billingDiscountType,
      hasAutoRenewal,
      ordersThisMonth,
    },
    subscriptions,
    billing,
    // Descuento especial con nombre (lo pone el superadmin): se muestra en Mi suscripción.
    promo,
    catalog: {
      plans: config.plans,
      addons: config.addons,
      categories: config.categories || [],
      headings: config.headings || {},
    },
    payments: payments.map(p => {
      const d = p.details as any;
      return {
        id: p.id,
        date: p.createdAt.toISOString(),
        method: d?.method || d?.paymentMethod || (p.action === "manual_payment" ? "Manual" : "Flow"),
        amount: d?.amountGross || d?.amount || 0,
        plan: d?.plan || null,
      };
    }),
    invoices: invoices.map(i => ({
      id: i.id,
      periodo: i.periodo,
      pdfUrl: i.pdfUrl,
      date: i.emittedAt.toISOString(),
      amount: i.total || 0,
    })),
    billingInfo: {
      rut: restaurant.billingRut,
      companyName: restaurant.billingCompanyName,
      giro: restaurant.billingGiro,
      address: restaurant.billingAddress,
      city: restaurant.billingCity,
      email: restaurant.billingEmail,
      contactName: restaurant.billingContactName,
      phone: restaurant.billingPhone,
    },
  });
}

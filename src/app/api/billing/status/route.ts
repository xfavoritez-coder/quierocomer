import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  FLOW_PLANS,
  planFromFlowId,
  ivaOf,
  grossOf,
  IVA_RATE,
  missingBillingFields,
} from "@/lib/billing/plans-config";
import { effectivePlan } from "@/lib/billing/plans-central";

/**
 * GET /api/billing/status?restaurantId=...
 *
 * Devuelve el estado de billing del restaurant para mostrar en el panel.
 */
export async function GET(req: NextRequest) {
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const restaurantId = req.nextUrl.searchParams.get("restaurantId");
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });

  const RESTAURANT_BILLING_SELECT = {
    id: true, name: true, plan: true,
    mpCustomerId: true, mpSubscriptionId: true, mpPlanId: true,
    subscriptionStatus: true, trialEndsAt: true, trialReminderSentAt: true, currentPeriodEnd: true, lastPaymentAt: true,
    billingExempt: true, customPlanPriceNet: true, mpPayerEmail: true,
    flowCustomerId: true, flowSubscriptionId: true,
    billingCompanyName: true, billingRut: true, billingGiro: true,
    billingAddress: true, billingCity: true, billingEmail: true,
    loyaltyStatus: true, loyaltyPeriodEnd: true, loyaltyTrialEndsAt: true, loyaltyLastPaymentAt: true,
  } as const;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let restaurant: any = null;

  if (panelId.startsWith("tm_")) {
    // Team member (viewer): verify they belong to this restaurant, then read billing directly
    const memberId = panelId.slice(3);
    const member = await prisma.teamMember.findUnique({
      where: { id: memberId },
      select: { restaurantId: true, status: true },
    });
    if (!member || member.status !== "ACTIVE" || member.restaurantId !== restaurantId) {
      return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    }
    restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: RESTAURANT_BILLING_SELECT });
  } else {
    const owner = await prisma.restaurantOwner.findUnique({
      where: { id: panelId },
      include: {
        restaurants: {
          where: { id: restaurantId },
          select: RESTAURANT_BILLING_SELECT,
          take: 1,
        },
      },
    });
    restaurant = owner?.restaurants[0] ?? null;
  }

  if (!restaurant) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const activePlan = restaurant.mpPlanId ? planFromFlowId(restaurant.mpPlanId) : null;

  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const sessions30d = await prisma.session.count({ where: { restaurantId, startedAt: { gte: thirtyDaysAgo } } });

  // Adjuntar desglose neto/IVA/bruto a cada plan disponible
  const plansWithIva = Object.fromEntries(
    Object.entries(FLOW_PLANS).map(([key, cfg]) => [
      key,
      {
        ...cfg,
        amount: cfg.amountNet, // backwards-compat con clientes existentes
        amountIva: ivaOf(cfg.amountNet),
        amountGross: grossOf(cfg.amountNet),
      },
    ]),
  );

  const missing = missingBillingFields({
    billingCompanyName: restaurant.billingCompanyName,
    billingRut: restaurant.billingRut,
    billingGiro: restaurant.billingGiro,
    billingAddress: restaurant.billingAddress,
    billingCity: restaurant.billingCity,
    billingEmail: restaurant.billingEmail,
  });

  // Pedidos de la tienda online en el ciclo (para la cinta del panel al 80% / 100% del plan).
  const uso = await import("@/lib/billing/order-limits").then((m) => m.usoTienda(restaurantId)).catch(() => null);
  const tienda = uso && uso.limite != null ? { usados: uso.usados, limite: uso.limite, proyeccion: uso.proyeccion, fin: uso.fin, siguiente: uso.siguiente } : null;

  return NextResponse.json({
    tienda,
    restaurantId: restaurant.id,
    plan: restaurant.plan,
    subscriptionStatus: restaurant.subscriptionStatus,
    trialEndsAt: restaurant.trialEndsAt,
    currentPeriodEnd: restaurant.currentPeriodEnd,
    lastPaymentAt: restaurant.lastPaymentAt,
    hasSubscription: !!restaurant.mpSubscriptionId,
    hasAutoRenewal: !!restaurant.flowSubscriptionId,
    flowCustomerId: restaurant.flowCustomerId,
    trialUsed: !!(restaurant.trialReminderSentAt || restaurant.trialEndsAt),
    activePlan,
    activeFlowPlan: activePlan, // backward-compat con panel pages
    billingExempt: restaurant.billingExempt,
    customPlanPriceNet: restaurant.customPlanPriceNet,
    mpPayerEmail: restaurant.mpPayerEmail,
    sessions30d,
    plans: plansWithIva,
    ivaRate: IVA_RATE,
    // Loyalty: incluido en Plan Pro. También se mantiene acceso legacy si tenían loyalty billing activo.
    loyaltyStatus: restaurant.loyaltyStatus,
    loyaltyPeriodEnd: restaurant.loyaltyPeriodEnd,
    loyaltyTrialEndsAt: restaurant.loyaltyTrialEndsAt,
    loyaltyLastPaymentAt: restaurant.loyaltyLastPaymentAt,
    loyaltyTrialUsed: !!restaurant.loyaltyTrialEndsAt,
    hasLoyalty: (
      effectivePlan(restaurant.plan, restaurant.subscriptionStatus) === "PREMIUM" ||
      restaurant.loyaltyStatus === "ACTIVE" ||
      restaurant.loyaltyStatus === "TRIALING"
    ),
    billingInfo: {
      billingCompanyName: restaurant.billingCompanyName,
      billingRut: restaurant.billingRut,
      billingGiro: restaurant.billingGiro,
      billingAddress: restaurant.billingAddress,
      billingCity: restaurant.billingCity,
      billingEmail: restaurant.billingEmail,
      isComplete: missing.length === 0,
      missingFields: missing,
    },
  });
}

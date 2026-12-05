import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { prisma } from "@/lib/prisma";
import { flowPost } from "@/lib/billing/flow";
import { calculateMonthlyTotal, sincronizarModulos } from "@/lib/billing/subscription-helpers";
import { sesionPanel } from "@/lib/sesionServidor";

const IVA = 0.19;

/**
 * POST /api/billing/subscription-pay
 * Body: { restaurantId, items: [{itemId, itemType, categoryId}] }
 *
 * Calculates the price difference (proration if upgrading) and creates
 * a Flow payment. On return/webhook, the subscription items are activated.
 *
 * Logic:
 * - If total goes UP: charge the difference (prorated for remaining days)
 * - If total goes DOWN: save changes for next cycle (no payment)
 * - If new (was $0): charge full month or offer trial
 */
export async function POST(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req); // local demo: sin cobros, envíos ni integraciones reales
  if (bloqDemo) return bloqDemo;
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: { restaurantId: string; items: { itemId: string; itemType: string; categoryId: string | null }[] };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Body inválido" }, { status: 400 }); }

  const { restaurantId, items } = body;
  if (!restaurantId || !Array.isArray(items)) return NextResponse.json({ error: "Faltan parámetros" }, { status: 400 });

  const owner = await prisma.restaurantOwner.findUnique({
    where: { id: panelId },
    include: { restaurants: { where: { id: restaurantId }, select: { id: true, name: true, currentPeriodEnd: true, billingCustomPrice: true, trialReminderSentAt: true }, take: 1 } },
  });
  if (!owner?.restaurants[0]) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const restaurant = owner.restaurants[0];

  // Calculate current and new totals
  const currentBilling = await calculateMonthlyTotal(restaurantId);
  const { getPricing } = await import("@/lib/pricing");
  const config = await getPricing();
  const allItems = [...config.plans, ...config.addons];

  const newNet = items.reduce((sum, i) => {
    const catalogItem = allItems.find(p => p.id === i.itemId);
    return sum + (catalogItem?.price ?? 0);
  }, 0);
  const newGross = Math.round(newNet * (1 + IVA));

  const currentNet = currentBilling.totalNet;
  const diffNet = newNet - currentNet;

  // DOWNGRADE or no change: save items for next cycle, no payment
  if (diffNet <= 0) {
    await applyItems(restaurantId, items);
    // If downgrading, the new lower price takes effect next cycle
    // but items are updated now (features stay until period end)
    return NextResponse.json({ ok: true, action: "saved", newNet, newGross });
  }

  // NEW subscription (was $0): check if eligible for trial
  if (currentNet === 0) {
    const usedTrial = !!restaurant.trialReminderSentAt; // marker: trial was used before
    if (!usedTrial) {
      // Offer 7-day trial
      await applyItems(restaurantId, items);
      const trialEnd = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await prisma.restaurant.update({
        where: { id: restaurantId },
        data: {
          subscriptionStatus: "TRIALING",
          trialEndsAt: trialEnd,
          currentPeriodEnd: trialEnd,
          trialReminderSentAt: new Date(), // mark trial as used
        },
      });
      return NextResponse.json({ ok: true, action: "trial", trialEnd: trialEnd.toISOString(), newNet, newGross });
    }
    // Already used trial — charge full month
  }

  // UPGRADE: charge the prorated difference
  const now = new Date();
  const periodEnd = restaurant.currentPeriodEnd ? new Date(restaurant.currentPeriodEnd) : null;
  let chargeNet = diffNet;

  // Prorate: only charge for remaining days in the period
  if (periodEnd && periodEnd > now) {
    const totalDays = 30;
    const remainingMs = periodEnd.getTime() - now.getTime();
    const remainingDays = Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
    const ratio = remainingDays / totalDays;
    chargeNet = Math.round(diffNet * ratio);
  }

  // If no active period (first payment after trial), charge full month
  if (!periodEnd || periodEnd <= now) {
    chargeNet = newNet; // full month
  }

  const chargeGross = Math.round(chargeNet * (1 + IVA));
  if (chargeGross < 350) {
    // Flow minimum is ~$350 CLP — if difference is too small, just apply
    await applyItems(restaurantId, items);
    return NextResponse.json({ ok: true, action: "saved", newNet, newGross });
  }

  // Store pending items in a temporary field so webhook can activate them
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
  const commerceOrder = `sub_${restaurantId.slice(-8)}_${Date.now().toString(36)}`;

  try {
    const payment = await flowPost<{ url: string; token: string; flowOrder: number }>("/payment/create", {
      commerceOrder,
      subject: `${restaurant.name} — Actualización suscripción`,
      amount: chargeGross,
      email: owner.email,
      urlConfirmation: `${baseUrl}/api/billing/subscription-pay/confirm`,
      urlReturn: `${baseUrl}/api/billing/subscription-pay/return`,
    });

    // Save pending state
    await prisma.restaurant.update({
      where: { id: restaurantId },
      data: {
        flowRegisterToken: `${payment.token}|${payment.flowOrder}`,
        // Store pending items as JSON in a PanelActivity for the webhook to read
      },
    });

    // Store pending items
    await prisma.panelActivity.create({
      data: {
        restaurantId,
        action: "subscription_payment_pending",
        details: { items, chargeNet, chargeGross, commerceOrder, token: payment.token },
      },
    });

    return NextResponse.json({ ok: true, action: "pay", url: `${payment.url}?token=${payment.token}`, chargeNet, chargeGross });
  } catch (err: any) {
    console.error("[subscription-pay] Flow error:", err?.message);
    return NextResponse.json({ error: err?.message || "Error al crear pago" }, { status: 500 });
  }
}

async function applyItems(restaurantId: string, items: { itemId: string; itemType: string; categoryId: string | null }[]) {
  const now = new Date();
  const newItemIds = new Set(items.map(i => i.itemId));

  const current = await prisma.billingSubscription.findMany({
    where: { restaurantId, status: { in: ["ACTIVE", "TRIALING"] } },
  });

  // Deactivate removed items
  for (const s of current) {
    if (!newItemIds.has(s.itemId)) {
      await prisma.billingSubscription.update({
        where: { id: s.id },
        data: { status: "CANCELED", canceledAt: now },
      });
    }
  }

  // Activate new items
  const currentIds = new Set(current.map(s => s.itemId));
  for (const item of items) {
    if (!currentIds.has(item.itemId)) {
      await prisma.billingSubscription.upsert({
        where: { restaurantId_itemId: { restaurantId, itemId: item.itemId } },
        update: { status: "ACTIVE", canceledAt: null, activatedAt: now },
        create: { restaurantId, itemId: item.itemId, itemType: item.itemType, categoryId: item.categoryId, status: "ACTIVE" },
      });
    }
  }
  await sincronizarModulos(restaurantId, [...currentIds], [...newItemIds]);
}

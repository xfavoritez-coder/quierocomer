import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { prisma } from "@/lib/prisma";
import { flowPost } from "@/lib/billing/flow";
import { sincronizarModulos } from "@/lib/billing/subscription-helpers";

/**
 * POST /api/billing/subscription-pay/confirm
 * Flow webhook callback after subscription upgrade payment.
 * Activates the pending subscription items.
 */
export async function POST(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req); // local demo: sin cobros, envíos ni integraciones reales
  if (bloqDemo) return bloqDemo;
  try {
    const form = await req.formData();
    const token = form.get("token") as string;
    if (!token) return NextResponse.json({ error: "No token" }, { status: 400 });

    // Verify payment with Flow
    const payment = await flowPost<{ status: number; commerceOrder: string; amount: number }>("/payment/getStatus", { token });
    if (payment.status !== 2) return NextResponse.json({ error: "Payment not confirmed" }, { status: 400 });

    // Find the pending activity with this token
    const pending = await prisma.panelActivity.findFirst({
      where: { action: "subscription_payment_pending", details: { path: ["token"], equals: token } },
      orderBy: { createdAt: "desc" },
    });
    if (!pending) return NextResponse.json({ error: "No pending subscription found" }, { status: 404 });

    const { items, chargeGross, prorrateado } = pending.details as any;
    const restaurantId = pending.restaurantId;

    // Apply the subscription items
    const now = new Date();
    const newItemIds = new Set((items as any[]).map((i: any) => i.itemId));

    const current = await prisma.billingSubscription.findMany({
      where: { restaurantId, status: { in: ["ACTIVE", "TRIALING"] } },
    });

    for (const s of current) {
      if (!newItemIds.has(s.itemId)) {
        await prisma.billingSubscription.update({ where: { id: s.id }, data: { status: "CANCELED", canceledAt: now } });
      }
    }

    const currentIds = new Set(current.map(s => s.itemId));
    for (const item of items as any[]) {
      if (!currentIds.has(item.itemId)) {
        await prisma.billingSubscription.upsert({
          where: { restaurantId_itemId: { restaurantId, itemId: item.itemId } },
          update: { status: "ACTIVE", canceledAt: null, activatedAt: now },
          create: { restaurantId, itemId: item.itemId, itemType: item.itemType, categoryId: item.categoryId, status: "ACTIVE" },
        });
      }
    }

    await sincronizarModulos(restaurantId, [...currentIds], [...newItemIds]);

    // Update restaurant billing state. Si fue un cambio a mitad de mes (se cobró solo la diferencia
    // de los días que quedaban), el período NO se corre: el próximo cobro sigue en la misma fecha.
    const actual = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { currentPeriodEnd: true } });
    const finActual = actual?.currentPeriodEnd ? new Date(actual.currentPeriodEnd) : null;
    const periodEnd = prorrateado && finActual && finActual > now ? finActual : new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    await prisma.restaurant.update({
      where: { id: restaurantId },
      data: {
        subscriptionStatus: "ACTIVE",
        currentPeriodEnd: periodEnd,
        lastPaymentAt: now,
        orderingEnabled: true,
        flowRegisterToken: null,
      },
    });

    // Log payment
    await prisma.panelActivity.create({
      data: {
        restaurantId,
        action: "subscription_upgrade_paid",
        details: { amount: chargeGross, items: (items as any[]).map((i: any) => i.itemId), commerceOrder: payment.commerceOrder },
      },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[subscription-pay/confirm]", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

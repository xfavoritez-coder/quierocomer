import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth } from "@/lib/adminAuth";
import { sincronizarModulos } from "@/lib/billing/subscription-helpers";

/**
 * POST /api/billing/update-subscription
 * Updates the BillingSubscription rows for a restaurant based on the new selection.
 * Deactivates items no longer selected, activates new ones.
 */
export async function POST(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req); // local demo: sin cobros, envíos ni integraciones reales
  if (bloqDemo) return bloqDemo;
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  const body = await req.json().catch(() => null);
  if (!body?.restaurantId || !Array.isArray(body.items)) {
    return NextResponse.json({ error: "restaurantId e items requeridos" }, { status: 400 });
  }

  const { restaurantId, items } = body as {
    restaurantId: string;
    items: { itemId: string; itemType: string; categoryId: string | null }[];
  };

  const now = new Date();
  const newItemIds = new Set(items.map(i => i.itemId));

  // Get current active subscriptions
  const current = await prisma.billingSubscription.findMany({
    where: { restaurantId, status: { in: ["ACTIVE", "TRIALING"] } },
  });

  const currentIds = new Set(current.map(s => s.itemId));

  // Deactivate items that are no longer selected
  const toDeactivate = current.filter(s => !newItemIds.has(s.itemId));
  for (const s of toDeactivate) {
    await prisma.billingSubscription.update({
      where: { id: s.id },
      data: { status: "CANCELED", canceledAt: now },
    });
  }

  // Activate new items
  const toActivate = items.filter(i => !currentIds.has(i.itemId));
  for (const item of toActivate) {
    await prisma.billingSubscription.upsert({
      where: { restaurantId_itemId: { restaurantId, itemId: item.itemId } },
      update: { status: "ACTIVE", canceledAt: null, activatedAt: now, itemType: item.itemType, categoryId: item.categoryId },
      create: { restaurantId, itemId: item.itemId, itemType: item.itemType, categoryId: item.categoryId, status: "ACTIVE" },
    });
  }

  await sincronizarModulos(restaurantId, [...currentIds], [...newItemIds]);

  // Log the change
  await prisma.panelActivity.create({
    data: {
      restaurantId,
      action: "subscription_updated",
      details: {
        added: toActivate.map(i => i.itemId),
        removed: toDeactivate.map(s => s.itemId),
        total: items.length,
      },
    },
  });

  return NextResponse.json({ ok: true, activated: toActivate.length, deactivated: toDeactivate.length });
}

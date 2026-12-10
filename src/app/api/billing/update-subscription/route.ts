import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth } from "@/lib/adminAuth";
import { aplicarItems } from "@/lib/billing/grupo-items";
import { getPricing } from "@/lib/pricing";
import { incluidosDePlanes } from "@/lib/precios/catalogo";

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

  // Módulos que trae el plan elegido (los de /admin/planes): se agregan solos y quedan en $0, igual que al
  // pagar desde Mi suscripción. Al cambiar de plan, aplicarItems devuelve a precio normal lo que ya no incluye.
  await getPricing();
  const ya = new Set(items.map((i) => i.itemId));
  incluidosDePlanes(items.filter((i) => i.itemType === "plan").map((i) => i.itemId)).forEach((m) => {
    if (!ya.has(m)) items.push({ itemId: m, itemType: "addon", categoryId: null });
  });
  const newItemIds = new Set(items.map(i => i.itemId));
  const current = await prisma.billingSubscription.findMany({
    where: { restaurantId, status: { in: ["ACTIVE", "TRIALING"] } },
    select: { itemId: true },
  });
  const currentIds = new Set(current.map(s => s.itemId));
  const toActivate = items.filter(i => !currentIds.has(i.itemId));
  const toDeactivate = current.filter(s => !newItemIds.has(s.itemId));

  await aplicarItems(restaurantId, items);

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

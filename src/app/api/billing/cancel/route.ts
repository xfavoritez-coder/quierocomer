import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { prisma } from "@/lib/prisma";
import { sesionPanel } from "@/lib/sesionServidor";

/**
 * POST /api/billing/cancel
 * Body: { restaurantId }
 *
 * Cancela el plan. El restaurante mantiene acceso hasta el final del periodo
 * pagado (currentPeriodEnd), después baja a FREE automáticamente (vía cron).
 */
export async function POST(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req); // local demo: sin cobros, envíos ni integraciones reales
  if (bloqDemo) return bloqDemo;
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: { restaurantId?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Body inválido" }, { status: 400 }); }
  const { restaurantId } = body;
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });

  const owner = await prisma.restaurantOwner.findUnique({
    where: { id: panelId },
    include: { restaurants: { where: { id: restaurantId }, take: 1 } },
  });
  const restaurant = owner?.restaurants[0];
  if (!restaurant) {
    return NextResponse.json({ error: "Restaurante no encontrado" }, { status: 404 });
  }

  await prisma.restaurant.update({
    where: { id: restaurant.id },
    data: { subscriptionStatus: "CANCELED" },
  });

  return NextResponse.json({ ok: true });
}

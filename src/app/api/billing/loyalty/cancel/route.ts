import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { prisma } from "@/lib/prisma";
import { sesionPanel } from "@/lib/sesionServidor";

/**
 * POST /api/billing/loyalty/cancel
 * Cancela el módulo Loyalty al final del período actual.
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
  if (!owner || owner.status !== "ACTIVE") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const restaurant = owner.restaurants[0];
  if (!restaurant) return NextResponse.json({ error: "Restaurante no encontrado" }, { status: 404 });

  if (restaurant.loyaltyStatus === "NONE") {
    return NextResponse.json({ error: "No tienes Loyalty activo" }, { status: 409 });
  }

  await prisma.restaurant.update({
    where: { id: restaurantId },
    data: { loyaltyStatus: "CANCELED" },
  });

  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess } from "@/lib/ecommerce/panelAuth";
import { chileStartOfTodayUTC } from "@/lib/toteat/timezone";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/**
 * GET /api/panel/ecommerce/scheduled?restaurantId=X
 * Lista los pedidos PROGRAMADOS pendientes (aún no liberados a cocina/POS): los que
 * tienen scheduledFor a futuro y scheduledReleasedAt nulo. Alimenta la franja
 * "Programados" del board, para ver lo que ya está tomado pero sale a su hora.
 */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "restaurantId requerido" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  // Solo lo que REALMENTE sigue pendiente de liberar:
  // - scheduledFor desde el inicio del día de hoy (Chile) hacia adelante — los de
  //   días pasados ya debieron liberarse o quedaron huérfanos; no deben saturar la franja.
  // - mismo candado de pago que el cron de liberación: un pedido con gateway online que
  //   NUNCA se pagó (checkout abandonado) jamás se libera → no tiene por qué mostrarse.
  const todayStart = chileStartOfTodayUTC();
  const rows = await prisma.onlineOrder.findMany({
    where: {
      restaurantId,
      scheduledFor: { not: null, gte: todayStart },
      scheduledReleasedAt: null,
      status: { not: "CANCELLED" },
      OR: [
        { paymentGateway: null },
        { paymentGateway: "" },
        { paymentStatus: "paid" },
      ],
    },
    select: {
      id: true, customerName: true, customerPhone: true, orderType: true, deliveryAddress: true,
      total: true, scheduledFor: true, items: true, channel: true, createdAt: true,
    },
    orderBy: { scheduledFor: "asc" },
    take: 100,
  });

  const orders = rows.map((o) => ({
    id: o.id,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    orderType: o.orderType,
    deliveryAddress: o.deliveryAddress,
    total: o.total,
    scheduledFor: o.scheduledFor,
    channel: o.channel,
    itemCount: Array.isArray(o.items) ? (o.items as unknown[]).reduce((s: number, it) => s + (Number((it as { quantity?: number })?.quantity) || 1), 0) : 0,
  }));

  return NextResponse.json({ orders });
}

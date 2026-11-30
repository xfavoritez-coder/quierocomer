import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resolveKdsRestaurant } from "@/lib/kds/liteServer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Marca un pedido como "Listo" desde la KDS liviana (preparing → ready).
// Se refleja en el Centro de pedidos por Supabase Realtime.
export async function POST(req: NextRequest) {
  const token = req.cookies.get("kds_token")?.value || "";
  const rest = token ? await resolveKdsRestaurant(token) : null;
  if (!rest) return NextResponse.json({ ok: false, error: "No vinculado" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const id = String(body?.id || "");
  if (!id) return NextResponse.json({ ok: false, error: "Falta id" }, { status: 400 });

  const r = await prisma.posOrder.updateMany({
    where: { id, restaurantId: rest.id, opsStage: "preparing", posStatus: { not: "canceled" } },
    data: { opsStage: "ready", opsReadyForDeliveryAt: new Date() },
  });

  // Push a repartidores en turno si el pedido de delivery propio quedó listo.
  if (r.count > 0) {
    const o = await prisma.posOrder.findUnique({ where: { id }, select: { isDelivery: true, deliveryFee: true, provider: true, customerName: true, addressLine: true, orderReference: true } });
    if (o && o.isDelivery && (o.deliveryFee ?? 0) > 0 && o.provider !== "ubereats") {
      void import("@/lib/driver/notifyReady").then((m) => m.notifyDriversOrderReady({
        restaurantId: rest.id, customerName: o.customerName, addressLine: o.addressLine, orderReference: o.orderReference,
      })).catch(() => {});
    }
  }

  return NextResponse.json({ ok: r.count > 0 });
}

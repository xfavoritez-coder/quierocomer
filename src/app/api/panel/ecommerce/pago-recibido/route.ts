import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/panel/ecommerce/pago-recibido  { restaurantId, orderId }
 * El local confirma que recibió la TRANSFERENCIA de un pedido: paymentStatus → "paid".
 * Solo para pedidos pagados por transferencia (nunca toca Webpay/Flow/MercadoPago).
 * No emite boleta ni envía nada al POS: solo deja registrado el pago.
 */
export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const rid = String(b?.restaurantId || "").trim();
  const oid = String(b?.orderId || "").trim();
  if (!rid || !oid || !(await assertOwnership(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const o = await prisma.onlineOrder.findUnique({
    where: { id: oid },
    select: { restaurantId: true, paymentMethod: true, paymentStatus: true, paymentGateway: true, statusHistory: true },
  });
  if (!o || o.restaurantId !== rid) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  if (o.paymentMethod !== "transferencia" || o.paymentGateway) return NextResponse.json({ error: "Solo para pedidos por transferencia" }, { status: 400 });
  if (o.paymentStatus === "paid") return NextResponse.json({ ok: true, paymentStatus: "paid" });

  const hist = Array.isArray(o.statusHistory) ? (o.statusHistory as unknown[]) : [];
  await prisma.onlineOrder.update({
    where: { id: oid },
    data: {
      paymentStatus: "paid",
      // Entrada de registro (el stepper y la línea de tiempo ignoran PAYMENT_LOG).
      statusHistory: [...hist, { status: "PAYMENT_LOG", type: "TRANSFER_CONFIRMED", ts: new Date().toISOString(), note: "Transferencia confirmada por el local" }] as object,
    },
  });
  return NextResponse.json({ ok: true, paymentStatus: "paid" });
}

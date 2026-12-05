import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { webpayRefund, webpaySettingsFor, webpayAllowsPartialRefund } from "@/lib/payments/webpay";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) {
    return teamMemberCanAccess(panelId.slice(3), restaurantId);
  }
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/**
 * POST /api/panel/ecommerce/webpay/refund  { restaurantId, orderId, amount? }
 * Reembolsa una transacción Webpay. Sin amount → reembolso total (order.total);
 * con amount < total → reembolso parcial. Útil para la certificación de Transbank.
 */
export async function POST(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req); // local demo: sin cobros, envíos ni integraciones reales
  if (bloqDemo) return bloqDemo;
  const body = await req.json().catch(() => null);
  const restaurantId = (body?.restaurantId || "").toString();
  const orderId = (body?.orderId || "").toString();
  if (!restaurantId || !orderId) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const order = await prisma.onlineOrder.findUnique({
    where: { id: orderId },
    select: { id: true, restaurantId: true, total: true, webpayToken: true, webpayPaymentType: true, paymentGateway: true, statusHistory: true, restaurant: { select: { ecommerceConfig: true } } },
  });
  if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
  if (order.paymentGateway !== "webpay" || !order.webpayToken) return NextResponse.json({ error: "El pedido no tiene una transacción Webpay" }, { status: 400 });

  const amount = Math.round(Number(body?.amount) || order.total);
  if (!Number.isFinite(amount) || amount <= 0 || amount > order.total) {
    return NextResponse.json({ error: "Monto de reembolso inválido" }, { status: 400 });
  }
  // Candado: Transbank solo permite reembolso TOTAL en débito/prepago.
  if (amount < order.total && !webpayAllowsPartialRefund(order.webpayPaymentType)) {
    return NextResponse.json({ error: "Este pago fue con débito/prepago: Transbank solo permite devolución total." }, { status: 400 });
  }

  const res = await webpayRefund(order.webpayToken, amount, webpaySettingsFor({ ecommerceConfig: order.restaurant.ecommerceConfig }));
  if (!res.ok) return NextResponse.json({ error: res.error || "No se pudo reembolsar" }, { status: 400 });

  // Reembolso OK → marca el pedido como reembolsado (total o parcial) y deja
  // registro en el historial. Transbank es la fuente de verdad del dinero; esto
  // es solo el reflejo en el panel.
  const full = amount >= order.total;
  const hist = Array.isArray(order.statusHistory) ? (order.statusHistory as unknown[]) : [];
  hist.push({ type: "REFUND_LOG", ts: new Date().toISOString(), amount, refundType: res.type || null, full });
  await prisma.onlineOrder.update({
    where: { id: order.id },
    data: { paymentStatus: full ? "refunded" : "partial_refund", statusHistory: hist as unknown as object },
  });

  return NextResponse.json({ ok: true, type: res.type, amount, full });
}

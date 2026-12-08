import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { prisma } from "@/lib/prisma";
import { flowGet } from "@/lib/billing/flow";
import { ACCION_PENDIENTE, aplicarItems, guardarCombo, type ItemPlan } from "@/lib/billing/planNuevo";
import { marcarPromoAplicada } from "@/lib/billing/promo";

const DIA = 864e5;

/**
 * POST /api/billing/plan/confirmar — aviso de Flow del pago iniciado en /api/billing/plan/pagar.
 * Verifica el pago, activa lo elegido, guarda el combo y extiende el período (30 o 365 días).
 * Idempotente: si el token ya se procesó, responde ok sin repetir nada.
 */
export async function POST(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req);
  if (bloqDemo) return bloqDemo;
  try {
    const form = await req.formData();
    const token = form.get("token") as string;
    if (!token) return NextResponse.json({ error: "No token" }, { status: 400 });

    const ya = await prisma.panelActivity.count({ where: { action: "payment_received", details: { path: ["token"], equals: token } } });
    if (ya) return NextResponse.json({ ok: true, repetido: true });

    // Flow solo acepta GET en /payment/getStatus (con POST respondía error y el pago nunca se confirmaba: Horus, 8 dic 2026).
    const payment = await flowGet<{ status: number; commerceOrder: string; amount: number }>("/payment/getStatus", { token });
    if (payment.status !== 2) return NextResponse.json({ error: "Payment not confirmed" }, { status: 400 });

    const pending = await prisma.panelActivity.findFirst({
      where: { action: ACCION_PENDIENTE, details: { path: ["token"], equals: token } },
      orderBy: { createdAt: "desc" },
    });
    if (!pending) return NextResponse.json({ error: "No pending plan payment" }, { status: 404 });
    const d = pending.details as { items: ItemPlan[]; combo: number; promo?: number; tipo: "anual" | "mes" | "prorrateo"; chargeNet: number; chargeGross: number; commerceOrder: string };
    const restaurantId = pending.restaurantId;
    const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { currentPeriodEnd: true, subscriptionStatus: true } });
    if (!r) return NextResponse.json({ error: "Restaurante no encontrado" }, { status: 404 });

    await aplicarItems(restaurantId, d.items);
    await guardarCombo(restaurantId, d.combo || 0);
    await marcarPromoAplicada(restaurantId, d.promo || 0);
    await prisma.billingSubscription.updateMany({ where: { restaurantId, status: "TRIALING" }, data: { status: "ACTIVE" } });

    const now = new Date();
    const fin = r.currentPeriodEnd ? new Date(r.currentPeriodEnd) : null;
    const base = fin && fin > now && r.subscriptionStatus !== "TRIALING" ? fin : now;
    const periodEnd = d.tipo === "prorrateo" && fin && fin > now ? fin : new Date(base.getTime() + (d.tipo === "anual" ? 365 : 30) * DIA);
    await prisma.restaurant.update({
      where: { id: restaurantId },
      data: { subscriptionStatus: "ACTIVE", isActive: true, orderingEnabled: true, currentPeriodEnd: periodEnd, lastPaymentAt: now },
    });
    await prisma.panelActivity.create({
      data: {
        restaurantId, action: "payment_received",
        details: {
          token, commerceOrder: d.commerceOrder || payment.commerceOrder, amountNet: d.chargeNet, amountGross: d.chargeGross,
          plan: d.tipo === "anual" ? "Plan anual" : d.tipo === "prorrateo" ? "Cambio de plan" : "Mensualidad",
          method: "Pago online", periodEnd: periodEnd.toISOString(), source: "plan",
        },
      },
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[plan/confirmar]", error);
    return NextResponse.json({ error: "Error al confirmar" }, { status: 500 });
  }
}

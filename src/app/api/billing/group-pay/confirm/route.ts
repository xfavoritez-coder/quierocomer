import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { prisma } from "@/lib/prisma";
import { flowPost } from "@/lib/billing/flow";
import { type ItemSel, aplicarItems } from "@/lib/billing/grupo-items";

const DIA = 24 * 60 * 60 * 1000;

/**
 * POST /api/billing/group-pay/confirm — webhook de Flow del pago conjunto.
 * Cada sucursal incluida queda al día 30 días más: desde el fin de su período si aún
 * estaba vigente (pago adelantado), o desde hoy si estaba vencida, pendiente o en prueba.
 * Idempotente: si Flow avisa dos veces, la segunda no extiende de nuevo.
 */
export async function POST(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req);
  if (bloqDemo) return bloqDemo;
  try {
    const form = await req.formData();
    const token = form.get("token") as string;
    if (!token) return NextResponse.json({ error: "No token" }, { status: 400 });

    const payment = await flowPost<{ status: number; commerceOrder: string; amount: number }>("/payment/getStatus", { token });
    if (payment.status !== 2) return NextResponse.json({ ok: true, status: payment.status });

    const pendientes = await prisma.panelActivity.findMany({
      where: { action: "group_payment_pending", details: { path: ["token"], equals: token } },
    });
    if (!pendientes.length) return NextResponse.json({ error: "Pago no encontrado" }, { status: 404 });
    const yaPagado = await prisma.panelActivity.count({ where: { action: "payment_received", details: { path: ["token"], equals: token } } });
    if (yaPagado) return NextResponse.json({ ok: true, repetido: true });

    const now = new Date();
    for (const p of pendientes) {
      const d = p.details as { amountNet?: number; amountGross?: number; sucursales?: number; commerceOrder?: string; items?: ItemSel[] };
      const r = await prisma.restaurant.findUnique({ where: { id: p.restaurantId }, select: { subscriptionStatus: true, currentPeriodEnd: true } });
      if (!r) continue;
      // Si en el pago se cambió el plan de esta sucursal, se aplica ahora que está pagado.
      if (Array.isArray(d.items)) await aplicarItems(p.restaurantId, d.items);
      const fin = r.currentPeriodEnd ? new Date(r.currentPeriodEnd) : null;
      const base = r.subscriptionStatus === "ACTIVE" && fin && fin > now ? fin : now;
      const periodEnd = new Date(base.getTime() + 30 * DIA);
      await prisma.restaurant.update({
        where: { id: p.restaurantId },
        data: { subscriptionStatus: "ACTIVE", isActive: true, orderingEnabled: true, currentPeriodEnd: periodEnd, lastPaymentAt: now },
      });
      await prisma.billingSubscription.updateMany({ where: { restaurantId: p.restaurantId, status: "TRIALING" }, data: { status: "ACTIVE" } });
      await prisma.panelActivity.create({
        data: {
          restaurantId: p.restaurantId, action: "payment_received",
          details: {
            token, commerceOrder: d.commerceOrder || payment.commerceOrder, amountNet: d.amountNet || 0, amountGross: d.amountGross || 0,
            plan: (d.sucursales || 1) > 1 ? `Mensualidad · pago conjunto de ${d.sucursales} sucursales` : "Mensualidad",
            method: "Pago online", periodEnd: periodEnd.toISOString(), source: "group",
          },
        },
      });
    }
    return NextResponse.json({ ok: true, sucursales: pendientes.length });
  } catch (error) {
    console.error("[group-pay/confirm]", error);
    return NextResponse.json({ error: "Error al confirmar" }, { status: 500 });
  }
}

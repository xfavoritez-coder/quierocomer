import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { flowPost } from "@/lib/billing/flow";
import { aplicarCobroAutomatico } from "@/lib/billing/autopago";

/** Webhook de Flow de los cobros automáticos mensuales (/api/cron/autopago). */
export async function POST(req: NextRequest) {
  try {
    const token = ((await req.formData()).get("token") as string) || "";
    if (!token) return NextResponse.json({ error: "No token" }, { status: 400 });
    const st = await flowPost<{ status: number; commerceOrder: string; flowOrder: number; amount: number }>("/payment/getStatus", { token });
    if (st.status !== 2) return NextResponse.json({ ok: true, status: st.status });
    const it = await prisma.panelActivity.findFirst({ where: { action: "autopago_cobro", details: { path: ["commerceOrder"], equals: st.commerceOrder } } });
    if (!it) return NextResponse.json({ error: "Cobro no encontrado" }, { status: 404 });
    const d = it.details as { monto?: number };
    await aplicarCobroAutomatico(it.restaurantId, st.flowOrder, d.monto || st.amount || 0);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[autopago/confirm]", e);
    return NextResponse.json({ error: "Error al confirmar" }, { status: 500 });
  }
}

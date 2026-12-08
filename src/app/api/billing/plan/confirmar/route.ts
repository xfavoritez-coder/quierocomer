import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { confirmarPagoPlan } from "@/lib/billing/confirmarPlan";

/**
 * POST /api/billing/plan/confirmar — aviso de Flow del pago iniciado en /api/billing/plan/pagar.
 * Verifica el pago, activa lo elegido, guarda el combo y extiende el período (30 o 365 días).
 * Idempotente: si el token ya se procesó, responde ok sin repetir nada. La lógica está en
 * src/lib/billing/confirmarPlan.ts (también la usan el regreso desde Flow y el cron de pagos pendientes).
 */
export async function POST(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req);
  if (bloqDemo) return bloqDemo;
  try {
    const form = await req.formData();
    const token = form.get("token") as string;
    if (!token) return NextResponse.json({ error: "No token" }, { status: 400 });
    const r = await confirmarPagoPlan(token);
    if (r.ok) return NextResponse.json({ ok: true, estado: r.estado, ...(r.estado === "repetido" ? { repetido: true } : {}) });
    const status = r.estado === "no_pagado" ? 400 : 404;
    return NextResponse.json({ error: r.estado === "no_pagado" ? "Payment not confirmed" : r.estado === "sin_pendiente" ? "No pending plan payment" : "Restaurante no encontrado", flowStatus: r.ok ? undefined : r.flowStatus }, { status });
  } catch (error) {
    console.error("[plan/confirmar]", error);
    const e = error as { message?: string; code?: unknown; status?: unknown };
    // El detalle (sin datos del cliente) ayuda a diagnosticar desde fuera si algo vuelve a fallar.
    return NextResponse.json({ error: "Error al confirmar", detalle: String(e?.message || error).slice(0, 300), code: e?.code ?? null, status: e?.status ?? null }, { status: 500 });
  }
}

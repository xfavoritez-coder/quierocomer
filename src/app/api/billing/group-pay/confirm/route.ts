import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { confirmarPagoGrupo } from "@/lib/billing/confirmarGrupo";

/**
 * POST /api/billing/group-pay/confirm — aviso de Flow del pago conjunto.
 * Cada sucursal incluida queda al día 30 días más: desde el fin de su período si aún
 * estaba vigente (pago adelantado), o desde hoy si estaba vencida, pendiente o en prueba.
 * Idempotente. La lógica está en src/lib/billing/confirmarGrupo.ts (también la usan el regreso
 * desde Flow y el cron de pagos pendientes).
 */
export async function POST(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req);
  if (bloqDemo) return bloqDemo;
  try {
    const form = await req.formData();
    const token = form.get("token") as string;
    if (!token) return NextResponse.json({ error: "No token" }, { status: 400 });
    const r = await confirmarPagoGrupo(token);
    if (r.ok) return NextResponse.json({ ok: true, estado: r.estado, sucursales: r.sucursales });
    if (r.estado === "no_pagado") return NextResponse.json({ ok: true, status: r.flowStatus });
    return NextResponse.json({ error: "Pago no encontrado" }, { status: 404 });
  } catch (error) {
    console.error("[group-pay/confirm]", error);
    const e = error as { message?: string };
    return NextResponse.json({ error: "Error al confirmar", detalle: String(e?.message || error).slice(0, 300) }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { confirmarPagoGrupo, ACCION_GRUPO } from "@/lib/billing/confirmarGrupo";

/** GET /api/billing/group-pay/estado?t=<token> — ¿ya quedó confirmado el pago conjunto? De paso lo reintenta.
 *  Solo responde el estado (confirmado / procesando / rechazado), sin datos del pago. */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("t") || "";
  if (!token || token.length > 80) return NextResponse.json({ estado: "procesando" });
  const panelId = req.cookies.get("panel_id")?.value;
  const pend = await prisma.panelActivity.findFirst({ where: { action: ACCION_GRUPO, details: { path: ["token"], equals: token } }, select: { details: true } });
  if (!pend || !panelId || (pend.details as { ownerId?: string } | null)?.ownerId !== panelId) return NextResponse.json({ estado: "procesando" });
  try {
    const r = await confirmarPagoGrupo(token);
    if (r.ok) return NextResponse.json({ estado: "confirmado" });
    if (r.estado === "no_pagado" && r.flowStatus !== 1) return NextResponse.json({ estado: "rechazado" });
  } catch { /* se reintenta en la próxima consulta y en el cron */ }
  return NextResponse.json({ estado: "procesando" });
}

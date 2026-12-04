import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/adminAuth";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { tablaMovimientos } from "../movimientos-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/panel/caja-v2/movimientos { restaurantId, cajaId, tipo: "retiro"|"ingreso", monto, motivo?, por? }
 *  Registra un retiro o ingreso de efectivo en la caja ABIERTA (NUEVO, 004 · Caja y turnos).
 *  Necesita la tabla de prisma/migrations/app_unificada_06_caja.sql; sin ella responde 409 y no hace nada.
 *  No toca PosCashSession ni /api/pos/cash: el panel suma los movimientos a «Debería haber» al cerrar. */
export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const restaurantId = String(b.restaurantId || "");
  const cajaId = String(b.cajaId || "");
  if (!restaurantId || !cajaId) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
  if (!isSuperAdmin(req) && !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (!(await tablaMovimientos())) return NextResponse.json({ error: "Los movimientos de efectivo aún no están disponibles" }, { status: 409 });

  const tipo = b.tipo === "ingreso" ? "ingreso" : "retiro";
  const monto = Math.round(Number(b.monto) || 0);
  if (monto <= 0) return NextResponse.json({ error: "Escribe el monto" }, { status: 400 });
  const motivo = typeof b.motivo === "string" && b.motivo.trim() ? b.motivo.trim().slice(0, 200) : null;
  const por = typeof b.por === "string" && b.por.trim() ? b.por.trim().slice(0, 80) : null;

  const caja = await prisma.posCashSession.findUnique({ where: { id: cajaId }, select: { restaurantId: true, isOpen: true } });
  if (!caja || caja.restaurantId !== restaurantId) return NextResponse.json({ error: "Caja no encontrada" }, { status: 404 });
  if (!caja.isOpen) return NextResponse.json({ error: "La caja ya está cerrada" }, { status: 409 });

  const id = randomUUID();
  await prisma.$executeRaw`INSERT INTO "PosCashMovement" ("id", "restaurantId", "cashSessionId", "tipo", "monto", "motivo", "registradoPor") VALUES (${id}, ${restaurantId}, ${cajaId}, ${tipo}, ${monto}, ${motivo}, ${por})`;
  return NextResponse.json({ movimiento: { id, tipo, monto, motivo, por, at: new Date().toISOString() } });
}

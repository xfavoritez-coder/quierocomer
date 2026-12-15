import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { puedeTodas } from "../sucursales";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/panel/reportes-v2/pedido?restaurantId=X&id=Y — SOLO LECTURA.
 * El pedido completo del POS para abrir su detalle (el mismo modal del POS) desde Reportes › Delivery.
 * Devuelve { order: null } si el id no es un pedido del POS de ese local (p. ej. un pedido online sin espejo):
 * ahí el panel muestra el detalle con los datos de la fila.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const restaurantId = sp.get("restaurantId") || "";
  const id = sp.get("id") || "";
  if (!restaurantId || !id) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
  if (!(await puedeTodas(req, [restaurantId]))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const order = await prisma.posOrder.findUnique({ where: { id } }).catch(() => null);
  return NextResponse.json({ order: order && order.restaurantId === restaurantId ? order : null });
}

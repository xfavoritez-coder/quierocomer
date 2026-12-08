import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { isSuperAdmin } from "@/lib/adminAuth";
import { reporteRapido } from "@/lib/ventas/reporteRapido";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  if (isSuperAdmin(req)) return true;
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/**
 * GET /api/panel/inicio/ventas?restaurantId=X&from=YYYY-MM-DD&to=YYYY-MM-DD&cf=YYYY-MM-DD&ct=YYYY-MM-DD&min=N
 * Devuelve { actual, comparar, total } en una sola llamada HTTP.
 * - actual: reporte del período from→to
 * - comparar: reporte de cf→ct cortado a minuto `min` (si se pasa)
 * - total: reporte de cf→ct sin corte (solo si min se pasa, para "cerró en")
 */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const from = req.nextUrl.searchParams.get("from") || "";
  const to = req.nextUrl.searchParams.get("to") || from;
  const cf = req.nextUrl.searchParams.get("cf");
  const ct = req.nextUrl.searchParams.get("ct");
  const minStr = req.nextUrl.searchParams.get("min");
  const min = minStr ? parseInt(minStr, 10) : null;

  const [actual, comparar, total] = await Promise.all([
    reporteRapido(restaurantId, from, to, null),
    cf && ct ? reporteRapido(restaurantId, cf, ct, min) : Promise.resolve(null),
    cf && ct && min != null ? reporteRapido(restaurantId, cf, ct, null) : Promise.resolve(null),
  ]);

  return NextResponse.json({ actual, comparar, total });
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { isSuperAdmin } from "@/lib/adminAuth";
import { reporteRapido } from "@/lib/ventas/reporteRapido";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/panel/inicio/proyeccion?restaurantId=X  (o ids=A,B,C)
 * Historia para la proyección de ventas de Inicio (dueño, dic 2026): la venta de cada uno de los últimos 56 días
 * (8 semanas, hasta ayer) por hora de Chile, con las mismas reglas que las ventas de Inicio (reporteRapido).
 * El cálculo de la proyección se hace en el navegador, con lo que ya vendió hoy / la semana / el mes.
 * Respuesta: { porId: { [id]: { h: { "YYYY-MM-DD": number[24] } } | null } }.
 * Es historia cerrada (hasta ayer): se guarda en memoria hasta que cambia el día.
 */
const DIAS = 56;
const hoyCl = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
const masD = (ymd: string, n: number) => { const d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  if (isSuperAdmin(req)) return true;
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

type Hist = { h: Record<string, number[]> };
const memo = new Map<string, Promise<Hist>>();
function historia(rid: string, hoy: string): Promise<Hist> {
  const k = `${rid}|${hoy}`;
  const c = memo.get(k);
  if (c) return c;
  const p = reporteRapido(rid, masD(hoy, -DIAS), masD(hoy, -1), null, true).then((r) => ({
    h: Object.fromEntries(Object.entries(r.dayHours || {}).map(([d, hs]) => [d, hs.map((v) => Math.round(v))])),
  }));
  memo.set(k, p);
  p.catch(() => memo.delete(k));
  if (memo.size > 300) memo.delete(memo.keys().next().value as string);
  return p;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const ids = [...new Set((sp.get("ids") || sp.get("restaurantId") || "").split(",").map((x) => x.trim()).filter(Boolean))].slice(0, 30);
  if (!ids.length) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  const permisos = await Promise.all(ids.map((id) => assertOwnership(req, id)));
  if (permisos.some((ok) => !ok)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const hoy = hoyCl();
  const rs = await Promise.all(ids.map((id) => historia(id, hoy).catch(() => null)));
  return NextResponse.json({ hoy, porId: Object.fromEntries(ids.map((id, i) => [id, rs[i]])) }, { headers: { "Cache-Control": "private, max-age=1800" } });
}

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

// Rangos que ya terminaron (hasta ayer, sin corte por minuto) no cambian: se guardan en memoria 10 min.
// Inicio en «Todas» pide la comparación de cada sucursal cada vez; con esto la segunda visita es casi instantánea.
const memo = new Map<string, { at: number; p: Promise<Awaited<ReturnType<typeof reporteRapido>>> }>();
const hoyCl = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago" }).format(new Date());
function reporte(rid: string, from: string, to: string, min: number | null) {
  if (min != null || to >= hoyCl()) return reporteRapido(rid, from, to, min);
  const k = `${rid}|${from}|${to}`;
  const c = memo.get(k);
  if (c && Date.now() - c.at < 10 * 60_000) return c.p;
  const p = reporteRapido(rid, from, to, null);
  memo.set(k, { at: Date.now(), p });
  p.catch(() => memo.delete(k));
  if (memo.size > 500) memo.delete(memo.keys().next().value as string);
  return p;
}

/**
 * GET /api/panel/inicio/ventas?restaurantId=X&from=YYYY-MM-DD&to=YYYY-MM-DD&cf=YYYY-MM-DD&ct=YYYY-MM-DD&min=N
 * Devuelve { actual, comparar, total } en una sola llamada HTTP.
 * - actual: reporte del período from→to
 * - comparar: reporte de cf→ct cortado a minuto `min` (si se pasa)
 * - total: reporte de cf→ct sin corte (solo si min se pasa, para "cerró en")
 * Con ids=A,B,C (en vez de restaurantId) devuelve { porId: { A: {actual,comparar,total}, … } }: Inicio en «Todas»
 * hace UNA llamada en vez de una por sucursal (dueño, dic 2026: con 4 sucursales tardaba mucho en cargar).
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const from = sp.get("from") || "";
  const to = sp.get("to") || from;
  const cf = sp.get("cf");
  const ct = sp.get("ct");
  const minStr = sp.get("min");
  const min = minStr ? parseInt(minStr, 10) : null;
  const uno = async (rid: string) => {
    const [actual, comparar, total] = await Promise.all([
      reporte(rid, from, to, null),
      cf && ct ? reporte(rid, cf, ct, min) : Promise.resolve(null),
      cf && ct && min != null ? reporte(rid, cf, ct, null) : Promise.resolve(null),
    ]);
    return { actual, comparar, total };
  };

  const idsParam = sp.get("ids");
  if (idsParam) {
    const ids = [...new Set(idsParam.split(",").map((x) => x.trim()).filter(Boolean))].slice(0, 30);
    if (!ids.length) return NextResponse.json({ error: "Falta ids" }, { status: 400 });
    const permisos = await Promise.all(ids.map((id) => assertOwnership(req, id)));
    if (permisos.some((ok) => !ok)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    const rs = await Promise.all(ids.map((id) => uno(id).catch(() => null)));
    return NextResponse.json({ porId: Object.fromEntries(ids.map((id, i) => [id, rs[i]])) });
  }

  const restaurantId = sp.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  return NextResponse.json(await uno(restaurantId));
}

import { NextRequest, NextResponse } from "next/server";
import { idsDe, puedeTodas } from "@/app/api/panel/reportes-v2/sucursales";
import { mejorDiaHistorico } from "@/lib/notificaciones";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Inicio › felicitaciones por récord (dueño, dic 2026). El mejor día de la historia de cada sucursal HASTA AYER;
// el Inicio compara en vivo las ventas de hoy contra este monto. Solo cuenta si hay al menos 30 días de historia.
// GET ?restaurantId=X (o ?ids=a,b,c) → { [id]: { ymd, monto } | null }. SOLO LECTURA de ventas.
export async function GET(req: NextRequest) {
  const ids = idsDe(req.nextUrl.searchParams);
  if (!ids.length || !(await puedeTodas(req, ids))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const rs = await Promise.all(ids.map((id) => mejorDiaHistorico(id).catch(() => null)));
  const out: Record<string, { ymd: string; monto: number } | null> = {};
  ids.forEach((id, i) => {
    const r = rs[i];
    const dias = r ? (Date.now() - new Date(`${r.desde}T12:00:00Z`).getTime()) / 864e5 : 0;
    out[id] = r && r.monto > 0 && dias >= 30 ? { ymd: r.ymd, monto: r.monto } : null;
  });
  return NextResponse.json(out);
}

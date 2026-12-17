// Reservas › calendario: GET ?restaurantId&desde&hasta → cifras por día (y la lista liviana si son ≤ 7 días).
import { NextRequest, NextResponse } from "next/server";
import { ACTIVOS, enChile, leerConfig, sumarDias } from "@/lib/reservas/db";
import { horasDelDia } from "@/lib/reservas/disponibilidad";
import { reservasEntre } from "@/lib/reservas/servicio";
import { puede } from "../comun";

export const dynamic = "force-dynamic";
const F = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const rid = sp.get("restaurantId");
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const [hoy] = enChile();
  let desde = sp.get("desde") || hoy, hasta = sp.get("hasta") || sumarDias(hoy, 6);
  if (!F.test(desde) || !F.test(hasta) || hasta < desde) { desde = hoy; hasta = sumarDias(hoy, 6); }
  if (hasta > sumarDias(desde, 42)) hasta = sumarDias(desde, 42);
  const [rs, { config: c }] = await Promise.all([reservasEntre(rid, desde, hasta), leerConfig(rid)]);
  const dias: Record<string, { reservas: number; personas: number; porAprobar: number; canceladas: number; noLlegaron: number; cerrado: boolean }> = {};
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) dias[f] = { reservas: 0, personas: 0, porAprobar: 0, canceladas: 0, noLlegaron: 0, cerrado: c.cerrados.includes(f) || !horasDelDia(c, f).length };
  for (const r of rs) {
    const d = dias[r.fecha]; if (!d) continue;
    if (ACTIVOS.includes(r.estado) || r.estado === "termino") { d.reservas++; d.personas += r.personas; }
    if (r.estado === "solicitada") d.porAprobar++;
    if (r.estado === "cancelada") d.canceladas++;
    if (r.estado === "no_llego") d.noLlegaron++;
  }
  const lista = sumarDias(desde, 7) > hasta
    ? rs.filter((r) => ACTIVOS.includes(r.estado) || r.estado === "termino").map((r) => ({ id: r.id, fecha: r.fecha, hora: r.hora, nombre: r.nombre, personas: r.personas, estado: r.estado }))
    : [];
  return NextResponse.json({ desde, hasta, hoy, dias, lista, aforo: c.aforo }, { headers: { "Cache-Control": "no-store" } });
}

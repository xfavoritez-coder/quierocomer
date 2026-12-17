// Reservas › panel: horas de un día para un grupo, con la mesa que elegiría el sistema.
//   GET ?restaurantId&fecha&personas&sin=<id de reserva que se está cambiando>
// A diferencia de la página pública, no aplica anticipación ni máximo online (el local puede todo).
import { NextRequest, NextResponse } from "next/server";
import { leerConfig, minutos, aHora } from "@/lib/reservas/db";
import { leerSalon } from "@/lib/reservas/mesas";
import { cabe, huecos } from "@/lib/reservas/disponibilidad";
import { aDia, reservasDelDia } from "@/lib/reservas/servicio";
import { puede } from "../comun";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const rid = sp.get("restaurantId");
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const fecha = sp.get("fecha") || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return NextResponse.json({ error: "Fecha inválida" }, { status: 400 });
  const personas = Math.max(1, Math.min(200, Number(sp.get("personas")) || 2));
  const sin = sp.get("sin") || undefined;
  const [{ config: c }, salon, rs] = await Promise.all([leerConfig(rid), leerSalon(rid), reservasDelDia(rid, fecha)]);
  const dia = rs.map(aDia);
  const nombres = new Map(salon.mesas.map((m) => [m.id, m.nombre]));
  let lista = huecos(c, salon.mesas, dia, fecha, personas, -1, sin);
  // Día sin turnos (cerrado) o reserva fuera de horario: se ofrece todo el día cada 30 minutos.
  const fuera = !lista.length;
  if (fuera) lista = Array.from({ length: 30 }, (_, i) => aHora(9 * 60 + i * 30)).map((hora) => { const m = cabe(c, salon.mesas, dia, hora, personas, sin); return m ? { hora, libre: true, ...(m.length ? { mesas: m } : {}) } : { hora, libre: false }; });
  return NextResponse.json({
    fuera, horas: lista.map((h) => ({ ...h, mesasNombre: (h.mesas || []).map((m) => nombres.get(m) || "") })),
    turnoMin: lista.length ? minutos(lista[0].hora) : null,
  }, { headers: { "Cache-Control": "no-store" } });
}

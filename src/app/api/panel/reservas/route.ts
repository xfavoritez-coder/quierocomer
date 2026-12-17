// Reservas › panel «Hoy» (y cualquier día).
//   GET  ?restaurantId&fecha=YYYY-MM-DD → reservas del día, cifras, salón (mesas del POS) y mesas con cuenta abierta
//   POST { restaurantId, personas, fecha, hora, nombre, email, telefono, comentario, notaInterna, origen, mesas?, forzar?, avisar? }
//        → reserva hecha por el local (teléfono, sin reserva, etc.). `forzar`: aunque no haya cupo.
import { NextRequest, NextResponse, after } from "next/server";
import { enChile, leerConfig, ACTIVOS } from "@/lib/reservas/db";
import { leerSalon, mesasOcupadasPos } from "@/lib/reservas/mesas";
import { crearReserva, historial, reservasDelDia, ErrorReserva } from "@/lib/reservas/servicio";
import { usaMesas } from "@/lib/reservas/disponibilidad";
import { enviarCorreo } from "@/lib/reservas/correos";
import { fila, puede } from "./comun";

export const dynamic = "force-dynamic";
const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const rid = sp.get("restaurantId");
  if (!rid || !(await puede(req, rid))) return no("No autorizado", 403);
  const [hoy, ahora] = enChile();
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(sp.get("fecha") || "") ? sp.get("fecha")! : hoy;
  const [{ config: c }, salon, rs] = await Promise.all([leerConfig(rid), leerSalon(rid), reservasDelDia(rid, fecha)]);
  const [hist, ocupadasPos] = await Promise.all([
    historial(rid, rs.map((r) => r.clave)),
    fecha === hoy ? mesasOcupadasPos(rid, salon).catch(() => []) : Promise.resolve([] as string[]),
  ]);
  const filas = rs.map((r) => fila(r, salon, hist.get(r.clave)));
  const activas = filas.filter((r) => ACTIVOS.includes(r.estado) || r.estado === "termino");
  const cifras = {
    reservas: activas.length,
    personas: activas.reduce((a, r) => a + r.personas, 0),
    llegaron: filas.filter((r) => ["llego", "sentado", "termino"].includes(r.estado)).length,
    porLlegar: filas.filter((r) => ["reservada", "confirmada"].includes(r.estado)).length,
    porAprobar: filas.filter((r) => r.estado === "solicitada").length,
    noLlegaron: filas.filter((r) => r.estado === "no_llego").length,
    canceladas: filas.filter((r) => r.estado === "cancelada").length,
    sinConfirmar: filas.filter((r) => ["reservada"].includes(r.estado) && r.pidioConfirmacion && !r.respuesta).length,
  };
  return NextResponse.json({
    fecha, hoy, ahora, reservas: filas, cifras,
    salon: { ...salon, ocupadasPos, usaMesas: usaMesas(c, salon.mesas), mesasCfg: c.mesas },
    config: { noShowMin: c.noShowMin, duracionChica: c.duracionChica, duracionGrande: c.duracionGrande, aprobarManual: c.aprobarManual, abierta: c.abierta },
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const rid = String(b?.restaurantId || "");
  if (!b || !rid || !(await puede(req, rid))) return no("No autorizado", 403);
  const origen = ["telefono", "walkin", "panel"].includes(String(b.origen)) ? (String(b.origen) as "telefono" | "walkin" | "panel") : "panel";
  try {
    const r = await crearReserva(rid, {
      personas: Number(b.personas), fecha: String(b.fecha || ""), hora: String(b.hora || ""), nombre: String(b.nombre || "") || "Sin nombre",
      email: String(b.email || ""), telefono: String(b.telefono || ""), comentario: String(b.comentario || ""), notaInterna: String(b.notaInterna || ""),
      origen, forzar: b.forzar === true, mesas: Array.isArray(b.mesas) ? (b.mesas as unknown[]).map(String) : undefined,
    });
    if (b.avisar !== false && r.email) after(() => enviarCorreo("creada", r).catch(() => false));
    return NextResponse.json({ ok: true, id: r.id });
  } catch (e) {
    if (e instanceof ErrorReserva) return no(e.message);
    console.error("[reservas panel] crear", e);
    return no("No se pudo guardar.", 500);
  }
}

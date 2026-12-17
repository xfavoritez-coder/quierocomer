// Reservas › API pública de la página del comensal (sin sesión).
//   GET  ?local=<id>&personas=2&desde=YYYY-MM-DD&hasta=YYYY-MM-DD → estado de cada día (libre / lleno / cerrado)
//   GET  ?local=<id>&personas=2&fecha=YYYY-MM-DD                  → horas del día (libres y ocupadas)
//   POST { local, personas, fecha, hora, nombre, email, telefono, comentario, marketing } → crea la reserva
// Solo responde para locales con el módulo. Límite de pedidos por IP para evitar abusos.
import { NextRequest, NextResponse, after } from "next/server";
import { rateLimit, getClientIp } from "@/lib/rateLimit";
import { tieneReservas } from "@/lib/reservas/acceso";
import { enChile, leerConfig, sumarDias } from "@/lib/reservas/db";
import { crearReserva, diasDelMes, horasLibres, porToken, ErrorReserva } from "@/lib/reservas/servicio";
import { enviarCorreo } from "@/lib/reservas/correos";

export const dynamic = "force-dynamic";

const F = /^\d{4}-\d{2}-\d{2}$/;
const no = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(req: NextRequest) {
  if (!rateLimit(`res-get:${getClientIp(req)}`, { limit: 240, windowMs: 60_000 }).success) return no("Demasiadas consultas, espera un momento.", 429);
  const sp = req.nextUrl.searchParams;
  const local = sp.get("local") || "";
  const personas = Math.max(1, Math.min(50, Number(sp.get("personas")) || 2));
  if (!local || !(await tieneReservas(local))) return no("Este local no recibe reservas online.", 404);
  const { config: c } = await leerConfig(local);
  if (!c.abierta) return NextResponse.json({ cerrada: true, dias: {}, horas: [] }, { headers: { "Cache-Control": "no-store" } });
  const fecha = sp.get("fecha");
  if (fecha && F.test(fecha)) {
    // Al cambiar una reserva, su propia mesa no cuenta como ocupada.
    const cambio = sp.get("cambio");
    const propia = cambio ? await porToken(cambio) : null;
    const horas = await horasLibres(local, c, fecha, personas, undefined, propia && propia.restaurantId === local ? propia.id : undefined);
    return NextResponse.json({ horas }, { headers: { "Cache-Control": "no-store" } });
  }
  const [hoy] = enChile();
  let desde = sp.get("desde") || hoy, hasta = sp.get("hasta") || sumarDias(hoy, 41);
  if (!F.test(desde) || !F.test(hasta)) return no("Fechas inválidas.");
  if (desde < hoy) desde = hoy;
  if (hasta > sumarDias(desde, 45)) hasta = sumarDias(desde, 45);
  const dias = desde <= hasta ? await diasDelMes(local, c, desde, hasta, personas) : {};
  return NextResponse.json({ dias, maxOnline: c.maxOnline, ultimoDia: sumarDias(hoy, c.diasAdelante) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  if (!rateLimit(`res-post:${getClientIp(req)}`, { limit: 8, windowMs: 10 * 60_000 }).success) return no("Hiciste muchas reservas seguidas. Espera unos minutos.", 429);
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!b) return no("Faltan datos.");
  const local = String(b.local || "");
  if (!local || !(await tieneReservas(local))) return no("Este local no recibe reservas online.", 404);
  // Trampa para robots: un campo escondido que una persona nunca llena.
  if (typeof b.web === "string" && b.web.trim()) return NextResponse.json({ ok: true, token: "" });
  try {
    const r = await crearReserva(local, {
      personas: Number(b.personas), fecha: String(b.fecha || ""), hora: String(b.hora || ""),
      nombre: String(b.nombre || ""), email: String(b.email || ""), telefono: String(b.telefono || ""),
      comentario: String(b.comentario || ""), marketing: b.marketing === true, origen: "web",
    });
    after(() => enviarCorreo("creada", r).catch(() => false));
    return NextResponse.json({ ok: true, token: r.token, codigo: r.codigo, estado: r.estado }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof ErrorReserva) return no(e.message);
    console.error("[reservas] crear", e);
    return no("No pudimos guardar la reserva. Intenta de nuevo.", 500);
  }
}

// Reservas › lo que hace el comensal desde el link de su correo (sin sesión: el token largo es la llave).
//   GET                                  → su reserva y los datos del local
//   POST { accion: "si" }                → confirma que viene («¿Vienes?»)
//   POST { accion: "no" | "cancelar" }   → cancela
//   POST { accion: "cambiar", fecha, hora, personas } → cambia día, hora o personas (si hay lugar)
//   POST { accion: "opinion", nota, opinion? } → «¿Qué te pareció?»: 5★ (o lo que diga la config) lleva a Google;
//        menos queda como reseña interna en Reservas › Reseñas.
import { NextRequest, NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { rateLimit, getClientIp } from "@/lib/rateLimit";
import { VISITA, enChile, leerConfig, minutos } from "@/lib/reservas/db";
import { horasDelDia } from "@/lib/reservas/disponibilidad";
import { ErrorReserva, diaAbierto, editablePorComensal, editarReserva, porToken, responderAsistencia } from "@/lib/reservas/servicio";
import { localDe } from "@/lib/reservas/publico";
import { vistaPublica } from "@/lib/reservas/vista";
import { enviarCorreo } from "@/lib/reservas/correos";

export const dynamic = "force-dynamic";

const H = { "Cache-Control": "no-store" };
const no = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: H });

async function cargar(token: string) {
  const r = await porToken(token);
  if (!r) return null;
  const l = await localDe(r.restaurantId);
  if (!l) return null;
  return { r, l };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  if (!rateLimit(`res-gest:${getClientIp(req)}`, { limit: 120, windowMs: 60_000 }).success) return no("Demasiadas consultas.", 429);
  const { token } = await params;
  const x = await cargar(token);
  if (!x) return no("No encontramos esta reserva.", 404);
  const { config: c } = await leerConfig(x.r.restaurantId);
  return NextResponse.json(vistaPublica(x.r, x.l, c), { headers: H });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  if (!rateLimit(`res-gest-post:${getClientIp(req)}`, { limit: 30, windowMs: 10 * 60_000 }).success) return no("Demasiados intentos, espera unos minutos.", 429);
  const { token } = await params;
  const x = await cargar(token);
  if (!x) return no("No encontramos esta reserva.", 404);
  const { r, l } = x;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const { config: c } = await leerConfig(r.restaurantId);
  const accion = String(b.accion || "");

  if (accion === "si" || accion === "no" || accion === "cancelar") {
    if (!editablePorComensal(r)) return no("Esta reserva ya no se puede cambiar.");
    const nueva = await responderAsistencia(r, accion === "si");
    if (accion !== "si") after(() => enviarCorreo("cancelada", nueva, l).catch(() => false));
    return NextResponse.json(vistaPublica(nueva, l, c), { headers: H });
  }

  if (accion === "cambiar") {
    if (!editablePorComensal(r)) return no("Esta reserva ya no se puede cambiar.");
    const fecha = String(b.fecha || ""), hora = String(b.hora || ""), personas = Math.round(Number(b.personas) || r.personas);
    if (personas < 1 || personas > c.maxOnline) return no(`Para más de ${c.maxOnline} personas escríbenos directamente.`);
    if (!diaAbierto(c, fecha) || !horasDelDia(c, fecha).includes(hora)) return no("Ese día u hora no está disponible.");
    const [hoy, ahora] = enChile();
    if (fecha === hoy && minutos(hora) < minutos(ahora) + c.anticipacionMin) return no("Esa hora ya no está disponible.");
    try {
      const nueva = await editarReserva(r.restaurantId, r.id, { fecha, hora, personas });
      after(() => enviarCorreo("creada", nueva, l).catch(() => false));
      return NextResponse.json(vistaPublica(nueva, l, c), { headers: H });
    } catch (e) {
      if (e instanceof ErrorReserva) return no(e.message);
      return no("No pudimos cambiar la reserva. Intenta de nuevo.", 500);
    }
  }

  if (accion === "opinion") {
    if (!(VISITA.includes(r.estado) || r.encuestaEnviadaAt)) return no("Podrás opinar después de tu visita.");
    const nota = Math.round(Number(b.nota));
    if (!(nota >= 1 && nota <= 5)) return no("Elige de 1 a 5 estrellas.");
    const opinion = typeof b.opinion === "string" ? b.opinion.trim().slice(0, 1500) : null;
    const aGoogle = nota >= c.encuesta.googleDesde && !!l.googleReviewUrl;
    await prisma.$executeRaw`UPDATE "Reserva" SET "nota" = ${nota}, "opinion" = COALESCE(${opinion}, "opinion"), "opinionAt" = CURRENT_TIMESTAMP,
      "fueGoogle" = ("fueGoogle" OR ${aGoogle}::boolean), "opinionLeida" = CASE WHEN "nota" IS DISTINCT FROM ${nota}::int OR ${opinion}::text IS NOT NULL THEN false ELSE "opinionLeida" END,
      "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = ${r.id}`;
    const nueva = (await porToken(token))!;
    return NextResponse.json({ ...vistaPublica(nueva, l, c), google: aGoogle ? l.googleReviewUrl : null }, { headers: H });
  }

  return no("Acción desconocida.");
}

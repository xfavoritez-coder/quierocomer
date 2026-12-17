// Reservas › panel: cambiar una reserva.
//   PATCH { restaurantId, estado }                   → llegó, sentado, terminó, no llegó, cancelar, aceptar, rechazar, deshacer
//   PATCH { restaurantId, cambio: {...}, forzar? }   → día, hora, personas, mesas, notas, datos
// Al aceptar, rechazar o cancelar (el local) se le avisa al comensal por correo (avisar:false para no avisar).
import { NextRequest, NextResponse, after } from "next/server";
import { ESTADOS, type Estado } from "@/lib/reservas/db";
import { cambiarEstado, editarReserva, porId, ErrorReserva, type CambioReserva } from "@/lib/reservas/servicio";
import { enviarCorreo } from "@/lib/reservas/correos";
import { puede } from "../comun";

export const dynamic = "force-dynamic";
const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const rid = String(b?.restaurantId || "");
  if (!b || !rid || !(await puede(req, rid))) return no("No autorizado", 403);
  const antes = await porId(rid, id);
  if (!antes) return no("No encontramos la reserva.", 404);
  try {
    if (typeof b.estado === "string") {
      if (!(ESTADOS as readonly string[]).includes(b.estado)) return no("Estado inválido.");
      const estado = b.estado as Estado;
      const r = await cambiarEstado(rid, id, estado, "local");
      if (r && b.avisar !== false && r.email && antes.estado !== estado) {
        const tipo = antes.estado === "solicitada" && estado === "reservada" ? "aceptada" : estado === "rechazada" ? "rechazada" : estado === "cancelada" ? "cancelada" : null;
        if (tipo) after(() => enviarCorreo(tipo, r).catch(() => false));
      }
      return NextResponse.json({ ok: true });
    }
    if (b.cambio && typeof b.cambio === "object") {
      const c = b.cambio as CambioReserva;
      const r = await editarReserva(rid, id, c, { forzar: b.forzar === true });
      const mueve = r.fecha !== antes.fecha || r.hora !== antes.hora || r.personas !== antes.personas;
      if (mueve && b.avisar !== false && r.email) after(() => enviarCorreo("creada", r).catch(() => false));
      return NextResponse.json({ ok: true });
    }
    return no("Nada que cambiar.");
  } catch (e) {
    if (e instanceof ErrorReserva) return no(e.message);
    console.error("[reservas panel] editar", e);
    return no("No se pudo guardar.", 500);
  }
}

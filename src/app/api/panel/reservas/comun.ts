// Reservas › panel: permisos y formato común de las APIs. No es una ruta.
import type { NextRequest } from "next/server";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { isSuperAdmin } from "@/lib/adminAuth";
import { tieneReservas } from "@/lib/reservas/acceso";
import type { ReservaRow } from "@/lib/reservas/db";
import type { Salon } from "@/lib/reservas/mesas";

/** Dueño o equipo del local (o superadmin), y el local tiene el módulo. */
export async function puede(req: NextRequest, rid: string | null | undefined): Promise<boolean> {
  if (!rid) return false;
  if (!(isSuperAdmin(req) || (await assertOwnership(req, rid)))) return false;
  return tieneReservas(rid);
}

export type Historial = { visitas: number; noShows: number; canceladas: number; ultima: string | null };

/** Lo que el panel ve de una reserva. */
export function fila(r: ReservaRow, salon: Salon | null, h?: Historial) {
  const nombres = new Map((salon?.mesas || []).map((m) => [m.id, m.nombre]));
  return {
    id: r.id, codigo: r.codigo, nombre: r.nombre, email: r.email, telefono: r.telefono, personas: r.personas,
    fecha: r.fecha, hora: r.hora, duracionMin: r.duracionMin, mesas: r.mesas || [], mesasNombre: (r.mesas || []).map((m) => nombres.get(m) || "Mesa borrada"),
    estado: r.estado, origen: r.origen, comentario: r.comentario, notaInterna: r.notaInterna,
    respuesta: r.respuesta, pidioConfirmacion: !!r.pidioConfirmacionAt,
    llegoAt: r.llegoAt?.toISOString() || null, sentadoAt: r.sentadoAt?.toISOString() || null, terminoAt: r.terminoAt?.toISOString() || null,
    canceladaPor: r.canceladaPor, nota: r.nota, opinion: r.opinion, createdAt: r.createdAt.toISOString(),
    visitas: h?.visitas || 0, noShows: h?.noShows || 0,
  };
}
export type FilaReserva = ReturnType<typeof fila>;

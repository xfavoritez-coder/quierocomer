// Reservas › lo que ve el comensal de su reserva (página /reserva/<token> y su API). Sin datos internos del local
// (ni mesas ni notas internas).
import { VISITA, duracionPara, type ConfigReservas, type ReservaRow } from "@/lib/reservas/db";
import { editablePorComensal } from "@/lib/reservas/servicio";
import type { LocalReservas } from "@/lib/reservas/publico";

const BASE = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";

export function vistaPublica(r: ReservaRow, l: LocalReservas, c: ConfigReservas) {
  return {
    token: r.token, codigo: r.codigo, nombre: r.nombre, personas: r.personas, fecha: r.fecha, hora: r.hora, estado: r.estado,
    duracionMin: duracionPara(c, r.personas), respuesta: r.respuesta, pidioConfirmacion: !!r.pidioConfirmacionAt,
    editable: editablePorComensal(r), puedeOpinar: VISITA.includes(r.estado) || !!r.encuestaEnviadaAt,
    nota: r.nota, opinion: r.opinion, googleDesde: c.encuesta.googleDesde,
    local: {
      id: l.id, nombre: l.nombre, sucursal: l.sucursal, logoUrl: l.logoUrl, color: l.color, direccion: l.direccion, telefono: l.telefono,
      whatsapp: l.whatsapp, mapsUrl: l.mapsUrl, google: !!l.googleReviewUrl, urlReservar: `${BASE}/reservar/${l.slug}`,
      maxOnline: c.maxOnline, aviso: c.aviso, abierta: c.abierta, duracion: { chica: c.duracionChica, grande: c.duracionGrande },
    },
  };
}

export type VistaReserva = ReturnType<typeof vistaPublica>;

// Reservas › operaciones (dic 2026): leer el día, calcular horas libres, crear, cambiar estado, editar y lo que hace
// el comensal desde su link (confirmar, cancelar, cambiar). Toda escritura que ocupa mesa o cupo pasa por un candado
// por local y día (pg_advisory_xact_lock), así dos personas no pueden quedarse con la misma mesa al mismo tiempo.
// Solo servidor.
import { prisma } from "@/lib/prisma";
import {
  ACTIVOS, VISITA, asegurarTablas, claveDe, duracionPara, enChile, instanteChile, leerConfig, minutos, nuevoCodigo, nuevoId, nuevoToken, sumarDias,
  type ConfigReservas, type Estado, type ReservaRow,
} from "@/lib/reservas/db";
import { cabe, huecos, horasDelDia, type Hueco, type ReservaDia } from "@/lib/reservas/disponibilidad";
import { leerSalon, type Salon } from "@/lib/reservas/mesas";

export class ErrorReserva extends Error {}

export async function reservasDelDia(rid: string, fecha: string): Promise<ReservaRow[]> {
  await asegurarTablas();
  return prisma.$queryRaw<ReservaRow[]>`SELECT * FROM "Reserva" WHERE "restaurantId" = ${rid} AND "fecha" = ${fecha} ORDER BY "hora", "createdAt"`;
}

export async function reservasEntre(rid: string, desde: string, hasta: string): Promise<ReservaRow[]> {
  await asegurarTablas();
  return prisma.$queryRaw<ReservaRow[]>`SELECT * FROM "Reserva" WHERE "restaurantId" = ${rid} AND "fecha" >= ${desde} AND "fecha" <= ${hasta} AND "origen" <> 'import' ORDER BY "fecha", "hora", "createdAt"`;
}

export const aDia = (r: Pick<ReservaRow, "id" | "hora" | "personas" | "duracionMin" | "mesas" | "estado">): ReservaDia => ({ id: r.id, hora: r.hora, personas: r.personas, duracionMin: r.duracionMin, mesas: r.mesas || [], estado: r.estado });

/** ¿Se puede reservar ese día en la página? (no cerrado, dentro del rango, con turnos). */
export function diaAbierto(c: ConfigReservas, fecha: string): boolean {
  const [hoy] = enChile();
  if (fecha < hoy || fecha > sumarDias(hoy, c.diasAdelante)) return false;
  if (c.cerrados.includes(fecha)) return false;
  return horasDelDia(c, fecha).length > 0;
}

/** Horas para un grupo en un día (para la página del comensal). */
export async function horasLibres(rid: string, c: ConfigReservas, fecha: string, personas: number, salon?: Salon, sin?: string): Promise<Hueco[]> {
  if (!diaAbierto(c, fecha)) return [];
  const [hoy, ahora] = enChile();
  const s = salon || await leerSalon(rid);
  const rs = (await reservasDelDia(rid, fecha)).map(aDia);
  const desde = fecha === hoy ? minutos(ahora) + c.anticipacionMin : -1;
  return huecos(c, s.mesas, rs, fecha, personas, desde, sin).map(({ hora, libre }) => ({ hora, libre })); // las mesas no se muestran al comensal
}

/** Estado de cada día de un rango (para pintar el calendario del comensal): abierto con horas, lleno o cerrado. */
export async function diasDelMes(rid: string, c: ConfigReservas, desde: string, hasta: string, personas: number): Promise<Record<string, "libre" | "lleno" | "cerrado">> {
  const s = await leerSalon(rid);
  const todas = (await reservasEntre(rid, desde, hasta)).map((r) => ({ f: r.fecha, d: aDia(r) }));
  const [hoy, ahora] = enChile();
  const out: Record<string, "libre" | "lleno" | "cerrado"> = {};
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    if (!diaAbierto(c, f)) { out[f] = "cerrado"; continue; }
    const rs = todas.filter((x) => x.f === f).map((x) => x.d);
    const desdeMin = f === hoy ? minutos(ahora) + c.anticipacionMin : -1;
    out[f] = huecos(c, s.mesas, rs, f, personas, desdeMin).some((h) => h.libre) ? "libre" : "lleno";
  }
  return out;
}

export type NuevaReserva = {
  personas: number; fecha: string; hora: string; nombre: string; email?: string; telefono?: string;
  comentario?: string; notaInterna?: string; marketing?: boolean; origen?: "web" | "panel" | "telefono" | "walkin";
  /** Desde el panel: aceptar aunque no haya cupo o esté fuera de horario. */
  forzar?: boolean;
  /** Desde el panel: mesas elegidas a mano (si no, se eligen solas). */
  mesas?: string[];
};

const limpio = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, n) : "");

/** Crea una reserva (página o panel). Revisa el cupo con el candado del día. */
export async function crearReserva(rid: string, input: NuevaReserva): Promise<ReservaRow> {
  await asegurarTablas();
  const { config: c } = await leerConfig(rid);
  const personas = Math.round(Number(input.personas));
  if (!Number.isFinite(personas) || personas < 1 || personas > 200) throw new ErrorReserva("Elige cuántas personas son.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.fecha) || !/^\d{2}:\d{2}$/.test(input.hora)) throw new ErrorReserva("Elige el día y la hora.");
  const nombre = limpio(input.nombre, 80);
  const email = limpio(input.email, 120).toLowerCase();
  const telefono = limpio(input.telefono, 30);
  if (!nombre) throw new ErrorReserva("Escribe tu nombre.");
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) throw new ErrorReserva("Revisa tu correo.");
  const web = (input.origen || "web") === "web";
  if (web) {
    if (!email) throw new ErrorReserva("Escribe tu correo para enviarte la confirmación.");
    if (!c.abierta) throw new ErrorReserva("Por ahora no estamos recibiendo reservas online.");
    if (personas > c.maxOnline) throw new ErrorReserva(`Para más de ${c.maxOnline} personas escríbenos directamente.`);
    if (!diaAbierto(c, input.fecha)) throw new ErrorReserva("Ese día no hay reservas disponibles.");
    if (!horasDelDia(c, input.fecha).includes(input.hora)) throw new ErrorReserva("Esa hora no está disponible.");
    const [hoy, ahora] = enChile();
    if (input.fecha === hoy && minutos(input.hora) < minutos(ahora) + c.anticipacionMin) throw new ErrorReserva("Esa hora ya no está disponible.");
  }
  const salon = await leerSalon(rid);
  const dur = duracionPara(c, personas);
  const inicio = instanteChile(input.fecha, input.hora);
  const id = nuevoId(), token = nuevoToken(), codigo = nuevoCodigo(), clave = claveDe(email, telefono);
  const estado: Estado = web && c.aprobarManual ? "solicitada" : "reservada";
  const origen = input.origen || "web";

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"reserva:" + rid + ":" + input.fecha}))`;
    const rs = (await tx.$queryRaw<ReservaRow[]>`SELECT "id","hora","personas","duracionMin","mesas","estado" FROM "Reserva" WHERE "restaurantId" = ${rid} AND "fecha" = ${input.fecha}`).map(aDia);
    let mesas: string[] = [];
    if (input.mesas?.length) {
      const existen = new Set(salon.mesas.map((m) => m.id));
      mesas = input.mesas.filter((m) => existen.has(m)).slice(0, 8);
    } else {
      const m = cabe(c, salon.mesas, rs, input.hora, personas);
      if (m === null && !input.forzar) throw new ErrorReserva("Justo se ocupó esa hora. Elige otra, por favor.");
      mesas = m || [];
    }
    await tx.$executeRaw`INSERT INTO "Reserva" ("id","restaurantId","codigo","token","clave","nombre","email","telefono","personas","fecha","hora","inicio","duracionMin","mesas","estado","origen","comentario","notaInterna","marketing")
      VALUES (${id}, ${rid}, ${codigo}, ${token}, ${clave}, ${nombre}, ${email}, ${telefono}, ${personas}, ${input.fecha}, ${input.hora}, ${inicio}, ${dur}, ${mesas}::text[], ${estado}, ${origen}, ${limpio(input.comentario, 500)}, ${limpio(input.notaInterna, 500)}, ${!!input.marketing})`;
  });
  if (clave) await guardarCliente(rid, { clave, nombre, email, telefono, marketing: !!input.marketing }).catch(() => {});
  const r = await porId(rid, id);
  if (!r) throw new ErrorReserva("No se pudo guardar la reserva.");
  return r;
}

/** Guarda o actualiza los datos del comensal (sin borrar notas ni etiquetas). */
export async function guardarCliente(rid: string, d: { clave: string; nombre?: string; email?: string; telefono?: string; marketing?: boolean; notas?: string; origen?: string }): Promise<void> {
  await asegurarTablas();
  const id = nuevoId("rc");
  await prisma.$executeRaw`INSERT INTO "ReservaCliente" ("id","restaurantId","clave","nombre","email","telefono","marketing","notas","origen")
    VALUES (${id}, ${rid}, ${d.clave}, ${d.nombre || ""}, ${d.email || ""}, ${d.telefono || ""}, ${!!d.marketing}, ${d.notas || ""}, ${d.origen || "reserva"})
    ON CONFLICT ("restaurantId","clave") DO UPDATE SET
      "nombre" = CASE WHEN EXCLUDED."nombre" <> '' THEN EXCLUDED."nombre" ELSE "ReservaCliente"."nombre" END,
      "email" = CASE WHEN EXCLUDED."email" <> '' THEN EXCLUDED."email" ELSE "ReservaCliente"."email" END,
      "telefono" = CASE WHEN EXCLUDED."telefono" <> '' THEN EXCLUDED."telefono" ELSE "ReservaCliente"."telefono" END,
      "marketing" = "ReservaCliente"."marketing" OR EXCLUDED."marketing",
      "notas" = CASE WHEN EXCLUDED."notas" <> '' AND "ReservaCliente"."notas" = '' THEN EXCLUDED."notas" ELSE "ReservaCliente"."notas" END,
      "updatedAt" = CURRENT_TIMESTAMP`;
}

export async function porId(rid: string, id: string): Promise<ReservaRow | null> {
  await asegurarTablas();
  const r = await prisma.$queryRaw<ReservaRow[]>`SELECT * FROM "Reserva" WHERE "id" = ${id} AND "restaurantId" = ${rid}`;
  return r[0] || null;
}

export async function porToken(token: string): Promise<ReservaRow | null> {
  if (!token || token.length < 16 || token.length > 64) return null;
  await asegurarTablas();
  const r = await prisma.$queryRaw<ReservaRow[]>`SELECT * FROM "Reserva" WHERE "token" = ${token}`;
  return r[0] || null;
}

/** Cambia el estado (garzón o dueño) y anota cuándo. */
export async function cambiarEstado(rid: string, id: string, estado: Estado, por = "local"): Promise<ReservaRow | null> {
  await asegurarTablas();
  const ahora = new Date();
  // Volver atrás («Deshacer») limpia las marcas de tiempo de los pasos siguientes.
  await prisma.$executeRaw`UPDATE "Reserva" SET
    "estado" = ${estado},
    "llegoAt" = CASE WHEN ${estado}::text IN ('llego','sentado','termino') THEN COALESCE("llegoAt", ${ahora}) ELSE NULL END,
    "sentadoAt" = CASE WHEN ${estado}::text IN ('sentado','termino') THEN COALESCE("sentadoAt", ${ahora}) ELSE NULL END,
    "terminoAt" = CASE WHEN ${estado}::text = 'termino' THEN COALESCE("terminoAt", ${ahora}) ELSE NULL END,
    "canceladaAt" = CASE WHEN ${estado}::text IN ('cancelada','rechazada') THEN COALESCE("canceladaAt", ${ahora}) ELSE NULL END,
    "canceladaPor" = CASE WHEN ${estado}::text IN ('cancelada','rechazada') THEN COALESCE("canceladaPor", ${por}) ELSE NULL END,
    "updatedAt" = ${ahora}
    WHERE "id" = ${id} AND "restaurantId" = ${rid}`;
  return porId(rid, id);
}

export type CambioReserva = { fecha?: string; hora?: string; personas?: number; mesas?: string[]; notaInterna?: string; comentario?: string; nombre?: string; email?: string; telefono?: string };

/** Edita una reserva. Si cambia día, hora o personas, revisa el cupo (el panel puede forzar). */
export async function editarReserva(rid: string, id: string, cambio: CambioReserva, opts: { forzar?: boolean; mesasAuto?: boolean } = {}): Promise<ReservaRow> {
  await asegurarTablas();
  const r = await porId(rid, id);
  if (!r) throw new ErrorReserva("No encontramos la reserva.");
  const { config: c } = await leerConfig(rid);
  const fecha = cambio.fecha && /^\d{4}-\d{2}-\d{2}$/.test(cambio.fecha) ? cambio.fecha : r.fecha;
  const hora = cambio.hora && /^\d{2}:\d{2}$/.test(cambio.hora) ? cambio.hora : r.hora;
  const personas = cambio.personas ? Math.max(1, Math.min(200, Math.round(cambio.personas))) : r.personas;
  const mueve = fecha !== r.fecha || hora !== r.hora || personas !== r.personas;
  const salon = await leerSalon(rid);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"reserva:" + rid + ":" + fecha}))`;
    let mesas = r.mesas || [];
    if (cambio.mesas) {
      const existen = new Set(salon.mesas.map((m) => m.id));
      mesas = cambio.mesas.filter((m) => existen.has(m)).slice(0, 8);
    } else if (mueve || opts.mesasAuto) {
      const rs = (await tx.$queryRaw<ReservaRow[]>`SELECT "id","hora","personas","duracionMin","mesas","estado" FROM "Reserva" WHERE "restaurantId" = ${rid} AND "fecha" = ${fecha}`).map(aDia);
      const m = cabe(c, salon.mesas, rs, hora, personas, id);
      if (m === null && !opts.forzar) throw new ErrorReserva("No hay mesa libre a esa hora para ese grupo.");
      mesas = m || [];
    }
    const dur = duracionPara(c, personas), inicio = instanteChile(fecha, hora);
    const email = cambio.email !== undefined ? limpio(cambio.email, 120).toLowerCase() : r.email;
    const telefono = cambio.telefono !== undefined ? limpio(cambio.telefono, 30) : r.telefono;
    await tx.$executeRaw`UPDATE "Reserva" SET "fecha" = ${fecha}, "hora" = ${hora}, "personas" = ${personas}, "inicio" = ${inicio}, "duracionMin" = ${dur}, "mesas" = ${mesas}::text[],
      "notaInterna" = ${cambio.notaInterna !== undefined ? limpio(cambio.notaInterna, 500) : r.notaInterna},
      "comentario" = ${cambio.comentario !== undefined ? limpio(cambio.comentario, 500) : r.comentario},
      "nombre" = ${cambio.nombre !== undefined ? limpio(cambio.nombre, 80) || r.nombre : r.nombre},
      "email" = ${email}, "telefono" = ${telefono}, "clave" = ${claveDe(email, telefono)},
      "pidioConfirmacionAt" = CASE WHEN ${mueve}::boolean THEN NULL ELSE "pidioConfirmacionAt" END,
      "respuesta" = CASE WHEN ${mueve}::boolean THEN NULL ELSE "respuesta" END,
      "updatedAt" = CURRENT_TIMESTAMP
      WHERE "id" = ${id} AND "restaurantId" = ${rid}`;
  });
  return (await porId(rid, id))!;
}

/** El comensal responde «¿Vienes?» desde su correo. */
export async function responderAsistencia(r: ReservaRow, viene: boolean): Promise<ReservaRow> {
  const ahora = new Date();
  if (viene) {
    await prisma.$executeRaw`UPDATE "Reserva" SET "respuesta" = 'si', "respuestaAt" = ${ahora},
      "estado" = CASE WHEN "estado" = 'reservada' THEN 'confirmada' ELSE "estado" END, "updatedAt" = ${ahora} WHERE "id" = ${r.id}`;
  } else {
    await prisma.$executeRaw`UPDATE "Reserva" SET "respuesta" = 'no', "respuestaAt" = ${ahora}, "estado" = 'cancelada', "canceladaAt" = ${ahora}, "canceladaPor" = 'comensal', "updatedAt" = ${ahora}
      WHERE "id" = ${r.id} AND "estado" IN ('solicitada','reservada','confirmada')`;
  }
  return (await porToken(r.token))!;
}

/** ¿El comensal todavía puede cambiar o cancelar? (hasta la hora de la reserva, y solo si sigue vigente). */
export const editablePorComensal = (r: ReservaRow) => ["solicitada", "reservada", "confirmada"].includes(r.estado) && r.inicio.getTime() > Date.now();

/** Visitas, no-shows, cancelaciones y última visita por comensal (clave). */
export async function historial(rid: string, claves: string[]): Promise<Map<string, { visitas: number; noShows: number; canceladas: number; ultima: string | null }>> {
  const out = new Map<string, { visitas: number; noShows: number; canceladas: number; ultima: string | null }>();
  const ks = [...new Set(claves.filter(Boolean))];
  if (!ks.length) return out;
  await asegurarTablas();
  const [hoy] = enChile();
  const rows = await prisma.$queryRaw<{ clave: string; visitas: number; noShows: number; canceladas: number; ultima: string | null }[]>`
    SELECT "clave",
      count(*) FILTER (WHERE "estado" = ANY(${VISITA as string[]}::text[]) OR ("origen" = 'import' AND "estado" IN ('reservada','confirmada') AND "fecha" < ${hoy}))::int AS "visitas",
      count(*) FILTER (WHERE "estado" = 'no_llego')::int AS "noShows",
      count(*) FILTER (WHERE "estado" = 'cancelada')::int AS "canceladas",
      max("fecha") FILTER (WHERE "estado" = ANY(${VISITA as string[]}::text[]) OR ("origen" = 'import' AND "estado" IN ('reservada','confirmada') AND "fecha" < ${hoy})) AS "ultima"
    FROM "Reserva" WHERE "restaurantId" = ${rid} AND "clave" = ANY(${ks}::text[]) GROUP BY "clave"`;
  rows.forEach((r) => out.set(r.clave, { visitas: r.visitas, noShows: r.noShows, canceladas: r.canceladas, ultima: r.ultima }));
  return out;
}

export const activa = (e: Estado) => ACTIVOS.includes(e);

// Reservas (dic 2026). Tablas propias, ADITIVAS: se crean solas la primera vez que se usan (CREATE TABLE IF NOT
// EXISTS), igual que Campañas. No están en schema.prisma a propósito: así ninguna consulta de Prisma falla en
// producción antes de que existan. SQL equivalente en prisma/migrations/reservas.sql.
//
//  · ReservaConfig: una fila por local. «encendido» es la marca del módulo (la prueba gratis la prende y la apaga);
//    «config» guarda horarios, capacidad, mesas, correos, etc. (ver ConfigReservas).
//  · Reserva: cada reserva (también las importadas desde resOS, con origen «import»).
//  · ReservaCliente: datos del comensal que no vienen en la reserva (notas, etiquetas, importados de resOS).
//    Las visitas, no-shows y cancelaciones se calculan siempre desde Reserva (clave = correo o teléfono).
// Solo servidor.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";

let listo: Promise<void> | null = null;

const SQL = [
  `CREATE TABLE IF NOT EXISTS "ReservaConfig" (
    "restaurantId" TEXT PRIMARY KEY,
    "encendido" BOOLEAN NOT NULL DEFAULT false,
    "config" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "Reserva" (
    "id" TEXT PRIMARY KEY,
    "restaurantId" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "clave" TEXT NOT NULL DEFAULT '',
    "nombre" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "telefono" TEXT NOT NULL DEFAULT '',
    "personas" INTEGER NOT NULL DEFAULT 2,
    "fecha" TEXT NOT NULL,
    "hora" TEXT NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "duracionMin" INTEGER NOT NULL DEFAULT 90,
    "mesas" TEXT[] NOT NULL DEFAULT '{}',
    "estado" TEXT NOT NULL DEFAULT 'reservada',
    "origen" TEXT NOT NULL DEFAULT 'web',
    "comentario" TEXT NOT NULL DEFAULT '',
    "notaInterna" TEXT NOT NULL DEFAULT '',
    "marketing" BOOLEAN NOT NULL DEFAULT false,
    "pidioConfirmacionAt" TIMESTAMP(3),
    "respuesta" TEXT,
    "respuestaAt" TIMESTAMP(3),
    "llegoAt" TIMESTAMP(3),
    "sentadoAt" TIMESTAMP(3),
    "terminoAt" TIMESTAMP(3),
    "canceladaAt" TIMESTAMP(3),
    "canceladaPor" TEXT,
    "encuestaEnviadaAt" TIMESTAMP(3),
    "nota" INTEGER,
    "opinion" TEXT,
    "opinionAt" TIMESTAMP(3),
    "fueGoogle" BOOLEAN NOT NULL DEFAULT false,
    "opinionLeida" BOOLEAN NOT NULL DEFAULT false,
    "extId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Reserva_token_key" ON "Reserva" ("token")`,
  `CREATE INDEX IF NOT EXISTS "Reserva_rest_fecha_idx" ON "Reserva" ("restaurantId", "fecha")`,
  `CREATE INDEX IF NOT EXISTS "Reserva_rest_clave_idx" ON "Reserva" ("restaurantId", "clave")`,
  `CREATE INDEX IF NOT EXISTS "Reserva_estado_inicio_idx" ON "Reserva" ("estado", "inicio")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Reserva_rest_ext_key" ON "Reserva" ("restaurantId", "extId")`,
  `CREATE TABLE IF NOT EXISTS "ReservaCliente" (
    "id" TEXT PRIMARY KEY,
    "restaurantId" TEXT NOT NULL,
    "clave" TEXT NOT NULL,
    "nombre" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "telefono" TEXT NOT NULL DEFAULT '',
    "notas" TEXT NOT NULL DEFAULT '',
    "etiquetas" TEXT[] NOT NULL DEFAULT '{}',
    "marketing" BOOLEAN NOT NULL DEFAULT false,
    "origen" TEXT NOT NULL DEFAULT 'reserva',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "ReservaCliente_rest_clave_key" ON "ReservaCliente" ("restaurantId", "clave")`,
];

/** Crea las tablas de Reservas si no existen (una vez por proceso). */
export function asegurarTablas(): Promise<void> {
  if (!listo) {
    listo = (async () => {
      for (const s of SQL) await prisma.$executeRawUnsafe(s);
    })().catch((e) => { listo = null; throw e; });
  }
  return listo;
}

export const nuevoId = (p = "rs") => `${p}_${Date.now().toString(36)}${crypto.randomBytes(5).toString("hex")}`;
export const nuevoToken = () => crypto.randomBytes(18).toString("base64url");
/** Código corto para mostrar al comensal y buscar en el panel (sin letras que se confunden). */
export const nuevoCodigo = () => Array.from(crypto.randomBytes(6), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");

/** Clave del comensal: su correo (en minúsculas) o, si no dejó, su teléfono (solo dígitos, últimos 9). */
export function claveDe(email?: string | null, telefono?: string | null): string {
  const e = (email || "").trim().toLowerCase();
  if (e && e.includes("@")) return e;
  const t = (telefono || "").replace(/\D/g, "");
  return t.length >= 8 ? "tel:" + t.slice(-9) : "";
}

// ─────────────────────────── Configuración ───────────────────────────

export type Turno = { desde: string; hasta: string };
export type MesaCfg = { min: number; max: number; prioridad: number; reservable: boolean };
export type Combo = { id: string; mesas: string[]; min: number; max: number; prioridad: number };

export type ConfigReservas = {
  /** La página pública recibe reservas (el dueño la puede pausar sin apagar el módulo). */
  abierta: boolean;
  /** Horas en que se puede LLEGAR, por día de la semana (0 = domingo). */
  turnos: Record<string, Turno[]>;
  /** Cada cuántos minutos se ofrecen horas. */
  intervalo: 15 | 30;
  /** Cuánto dura una mesa, en minutos: grupos de 1 o 2 y grupos de 3 o más. */
  duracionChica: number;
  duracionGrande: number;
  /** Máximo de personas en el local a la vez (cuando no se usan mesas). */
  aforo: number;
  /** Máximo de personas que llegan en un mismo bloque (para no saturar la cocina). 0 = sin límite. */
  ritmo: number;
  /** Máximo de personas por reserva en la página; más que eso, se pide escribir al local. */
  maxOnline: number;
  /** Minutos mínimos de anticipación para reservar en la página. */
  anticipacionMin: number;
  /** Hasta cuántos días adelante se puede reservar. */
  diasAdelante: number;
  /** Cada reserva de la página queda «Por aprobar» hasta que el local la acepte. */
  aprobarManual: boolean;
  /** Días cerrados (YYYY-MM-DD). */
  cerrados: string[];
  /** Aviso que se muestra arriba en la página de reservas. */
  aviso: string;
  /** Asignar mesas del salón (las del POS) a cada reserva. */
  usarMesas: boolean;
  mesas: Record<string, MesaCfg>;
  combos: Combo[];
  /** Correo «¿Vienes?»: cuántas horas antes. */
  confirmacion: { activa: boolean; horasAntes: number };
  /** Correo «¿Qué te pareció?»: cuántas horas después de la llegada, y desde qué nota se invita a Google. */
  encuesta: { activa: boolean; horasDespues: number; googleDesde: number };
  /** Minutos de atraso tras los que una reserva se marca sola «No llegó». 0 = nunca. */
  noShowMin: number;
};

export const CONFIG_BASE: ConfigReservas = {
  abierta: true,
  turnos: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [{ desde: "13:00", hasta: "15:30" }, { desde: "19:30", hasta: "22:30" }]])),
  intervalo: 15,
  duracionChica: 90,
  duracionGrande: 120,
  aforo: 40,
  ritmo: 0,
  maxOnline: 8,
  anticipacionMin: 60,
  diasAdelante: 60,
  aprobarManual: false,
  cerrados: [],
  aviso: "",
  usarMesas: false,
  mesas: {},
  combos: [],
  confirmacion: { activa: true, horasAntes: 48 },
  encuesta: { activa: true, horasDespues: 18, googleDesde: 5 },
  noShowMin: 30,
};

const num = (v: unknown, d: number, min: number, max: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};
const hhmm = (v: unknown) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);

/** Normaliza lo guardado (o lo que manda el panel) a una config válida y completa. */
export function normalizarConfig(raw: unknown): ConfigReservas {
  const c = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const b = CONFIG_BASE;
  const turnos: Record<string, Turno[]> = {};
  const tr = (c.turnos && typeof c.turnos === "object" ? c.turnos : b.turnos) as Record<string, unknown>;
  for (let d = 0; d < 7; d++) {
    const l = Array.isArray(tr[String(d)]) ? (tr[String(d)] as Record<string, unknown>[]) : [];
    turnos[String(d)] = l.map((t) => ({ desde: hhmm(t?.desde), hasta: hhmm(t?.hasta) }))
      .filter((t): t is Turno => !!t.desde && !!t.hasta && t.desde <= t.hasta).slice(0, 4);
  }
  const mesas: Record<string, MesaCfg> = {};
  if (c.mesas && typeof c.mesas === "object") {
    for (const [id, m] of Object.entries(c.mesas as Record<string, Record<string, unknown>>).slice(0, 300)) {
      const min = num(m?.min, 1, 1, 50), max = num(m?.max, 4, 1, 60);
      mesas[id] = { min: Math.min(min, max), max: Math.max(min, max), prioridad: num(m?.prioridad, 2, 1, 3), reservable: m?.reservable !== false };
    }
  }
  const combos: Combo[] = Array.isArray(c.combos) ? (c.combos as Record<string, unknown>[]).slice(0, 60).map((k) => {
    const min = num(k?.min, 4, 1, 60), max = num(k?.max, 8, 1, 80);
    return { id: typeof k?.id === "string" && k.id ? k.id.slice(0, 40) : nuevoId("cb"), mesas: Array.isArray(k?.mesas) ? [...new Set((k.mesas as unknown[]).map(String))].slice(0, 8) : [], min: Math.min(min, max), max: Math.max(min, max), prioridad: num(k?.prioridad, 2, 1, 3) };
  }).filter((k) => k.mesas.length >= 2) : [];
  const conf = (c.confirmacion && typeof c.confirmacion === "object" ? c.confirmacion : {}) as Record<string, unknown>;
  const enc = (c.encuesta && typeof c.encuesta === "object" ? c.encuesta : {}) as Record<string, unknown>;
  return {
    abierta: c.abierta !== false,
    turnos,
    intervalo: Number(c.intervalo) === 30 ? 30 : 15,
    duracionChica: num(c.duracionChica, b.duracionChica, 30, 360),
    duracionGrande: num(c.duracionGrande, b.duracionGrande, 30, 480),
    aforo: num(c.aforo, b.aforo, 1, 2000),
    ritmo: num(c.ritmo, b.ritmo, 0, 500),
    maxOnline: num(c.maxOnline, b.maxOnline, 1, 50),
    anticipacionMin: num(c.anticipacionMin, b.anticipacionMin, 0, 7 * 24 * 60),
    diasAdelante: num(c.diasAdelante, b.diasAdelante, 1, 365),
    aprobarManual: c.aprobarManual === true,
    cerrados: Array.isArray(c.cerrados) ? [...new Set((c.cerrados as unknown[]).map(String).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)))].sort().slice(-200) : [],
    aviso: typeof c.aviso === "string" ? c.aviso.trim().slice(0, 300) : "",
    usarMesas: c.usarMesas === true,
    mesas,
    combos,
    confirmacion: { activa: conf.activa !== false, horasAntes: num(conf.horasAntes, 48, 2, 7 * 24) },
    encuesta: { activa: enc.activa !== false, horasDespues: num(enc.horasDespues, 18, 1, 7 * 24), googleDesde: num(enc.googleDesde, 5, 4, 5) },
    noShowMin: num(c.noShowMin, b.noShowMin, 0, 240),
  };
}

export type FilaConfig = { restaurantId: string; encendido: boolean; config: ConfigReservas; existe: boolean };

export async function leerConfig(rid: string): Promise<FilaConfig> {
  await asegurarTablas();
  const r = await prisma.$queryRaw<{ restaurantId: string; encendido: boolean; config: unknown }[]>`SELECT "restaurantId", "encendido", "config" FROM "ReservaConfig" WHERE "restaurantId" = ${rid}`;
  if (!r[0]) return { restaurantId: rid, encendido: false, config: normalizarConfig(CONFIG_BASE), existe: false };
  return { restaurantId: rid, encendido: r[0].encendido, config: normalizarConfig(r[0].config), existe: true };
}

export async function guardarConfig(rid: string, config: ConfigReservas): Promise<void> {
  await asegurarTablas();
  const v = JSON.stringify(config);
  await prisma.$executeRaw`INSERT INTO "ReservaConfig" ("restaurantId", "config") VALUES (${rid}, ${v}::jsonb)
    ON CONFLICT ("restaurantId") DO UPDATE SET "config" = ${v}::jsonb, "updatedAt" = CURRENT_TIMESTAMP`;
}

/** Marca del módulo (la prende la prueba gratis o al contratarlo; la apaga el fin de la prueba). */
export async function setEncendido(rid: string, on: boolean): Promise<void> {
  await asegurarTablas();
  await prisma.$executeRaw`INSERT INTO "ReservaConfig" ("restaurantId", "encendido") VALUES (${rid}, ${on})
    ON CONFLICT ("restaurantId") DO UPDATE SET "encendido" = ${on}, "updatedAt" = CURRENT_TIMESTAMP`;
}

export async function encendidos(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  try {
    await asegurarTablas();
    const r = await prisma.$queryRaw<{ restaurantId: string }[]>`SELECT "restaurantId" FROM "ReservaConfig" WHERE "encendido" = true AND "restaurantId" = ANY(${ids})`;
    return new Set(r.map((x) => x.restaurantId));
  } catch { return new Set(); }
}

// ─────────────────────────── Reservas ───────────────────────────

export const ESTADOS = ["solicitada", "reservada", "confirmada", "llego", "sentado", "termino", "no_llego", "cancelada", "rechazada"] as const;
export type Estado = (typeof ESTADOS)[number];
/** Estados que ocupan mesa o cupo. */
export const ACTIVOS: Estado[] = ["solicitada", "reservada", "confirmada", "llego", "sentado"];
/** Estados que cuentan como visita. */
export const VISITA: Estado[] = ["llego", "sentado", "termino"];

export type ReservaRow = {
  id: string; restaurantId: string; codigo: string; token: string; clave: string;
  nombre: string; email: string; telefono: string; personas: number; fecha: string; hora: string; inicio: Date; duracionMin: number;
  mesas: string[]; estado: Estado; origen: string; comentario: string; notaInterna: string; marketing: boolean;
  pidioConfirmacionAt: Date | null; respuesta: string | null; respuestaAt: Date | null;
  llegoAt: Date | null; sentadoAt: Date | null; terminoAt: Date | null; canceladaAt: Date | null; canceladaPor: string | null;
  encuestaEnviadaAt: Date | null; nota: number | null; opinion: string | null; opinionAt: Date | null; fueGoogle: boolean; opinionLeida: boolean;
  extId: string | null; createdAt: Date; updatedAt: Date;
};

/** Duración de la mesa según el tamaño del grupo. */
export const duracionPara = (c: ConfigReservas, personas: number) => (personas <= 2 ? c.duracionChica : c.duracionGrande);

// ─────────────────────────── Hora de Chile ───────────────────────────

const TZ = "America/Santiago";
const partes = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });

/** Fecha y hora de Chile de un instante: ["2026-12-17", "20:30"]. */
export function enChile(d: Date = new Date()): [string, string] {
  const p = Object.fromEntries(partes.formatToParts(d).map((x) => [x.type, x.value]));
  const h = p.hour === "24" ? "00" : p.hour;
  return [`${p.year}-${p.month}-${p.day}`, `${h}:${p.minute}`];
}

/** El instante (UTC) de una fecha y hora de Chile. */
export function instanteChile(fecha: string, hora: string): Date {
  const [y, m, d] = fecha.split("-").map(Number), [hh, mm] = hora.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  // Diferencia entre lo que marca Chile en ese instante y lo pedido (dos pasadas por los cambios de hora).
  let t = guess;
  for (let i = 0; i < 2; i++) {
    const [f, h] = enChile(new Date(t));
    const [fy, fm, fd] = f.split("-").map(Number), [fh, fmi] = h.split(":").map(Number);
    t += guess - Date.UTC(fy, fm - 1, fd, fh, fmi);
  }
  return new Date(t);
}

export const minutos = (h: string) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
export const aHora = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** Día de la semana (0 = domingo) de una fecha YYYY-MM-DD. */
export const diaSemana = (fecha: string) => new Date(`${fecha}T12:00:00Z`).getUTCDay();
export const sumarDias = (fecha: string, n: number) => { const d = new Date(`${fecha}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

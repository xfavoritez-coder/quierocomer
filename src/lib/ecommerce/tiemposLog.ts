// Historial de los tiempos que el local muestra a sus clientes (Delivery, Retiro) y del
// tiempo para solicitar motorista. Se registra SOLO cuando el valor CAMBIA (todas las
// ediciones pasan por PUT /api/panel/ecommerce/settings) → cero polling, cero tabla nueva.
// El log vive dentro del mismo JSON ecommerceStoreConfig (clave waitTimeLog), acotado a
// ~21 días. El gráfico "por hora" se deriva como escalón: cada hora toma el último valor
// vigente (último cambio ≤ fin de esa hora). Ver [[quierocomer-timezone-chile]].
import { chileDayStart, chileDayEnd, toChileDateStr } from "@/lib/promoDates";

export type WaitLogEntry = { t: number; d: string; r: string; m: string };

const TZ = "America/Santiago";
const horaChile = (ms: number): number => {
  const h = parseInt(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hour12: false }).format(new Date(ms)), 10);
  return Number.isFinite(h) ? h % 24 : 0;
};

export function parseWaitLog(raw: unknown): WaitLogEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: WaitLogEntry[] = [];
  for (const e of raw) {
    if (e && typeof e === "object") {
      const t = Number((e as Record<string, unknown>).t);
      if (Number.isFinite(t)) out.push({ t, d: String((e as Record<string, unknown>).d ?? ""), r: String((e as Record<string, unknown>).r ?? ""), m: String((e as Record<string, unknown>).m ?? "") });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Si alguno de los tres tiempos cambió, devuelve el log actualizado (podado). Si no, null. */
export function appendWaitLog(
  prevLogRaw: unknown,
  oldVals: { d: string; r: string; m: string },
  newVals: { d: string; r: string; m: string },
  now = Date.now(),
): WaitLogEntry[] | null {
  if (oldVals.d === newVals.d && oldVals.r === newVals.r && oldVals.m === newVals.m) return null;
  const log = parseWaitLog(prevLogRaw);
  const startToday = chileDayStart(toChileDateStr(new Date(now)))?.getTime() ?? now;
  const lastTs = log.length ? log[log.length - 1].t : 0;
  // Línea base con los valores VIEJOS al inicio del día si el último registro es anterior a hoy,
  // para que las horas previas al cambio muestren el valor que estaba vigente.
  if (lastTs < startToday) log.push({ t: startToday, d: oldVals.d, r: oldVals.r, m: oldVals.m });
  log.push({ t: now, d: newVals.d, r: newVals.r, m: newVals.m });
  // Poda: ~21 días; al menos los 2 últimos; tope 400 (los cambios son infrecuentes → queda chico).
  const cutoff = now - 21 * 864e5;
  let pruned = log.filter((e) => e.t >= cutoff);
  if (pruned.length < 2) pruned = log.slice(-2);
  if (pruned.length > 400) pruned = pruned.slice(-400);
  return pruned;
}

export type HourlySeries = {
  day: string;
  hours: number[];
  delivery: (number | null)[];
  retiro: (number | null)[];
  motoristas: (number | null)[];
  current: { d: number | null; r: number | null; m: number | null };
  hasLog: boolean;
};

const toNum = (s: string): number | null => { const n = parseInt(s, 10); return Number.isFinite(n) ? n : null; };

/** Rango horario de atención del local ese día (enteros 0..24). Se usa para que el
 *  eje del gráfico cubra el horario de operación en vez de un 10:00 fijo. */
export type OpenRange = { openHour: number; closeHour: number };

/** Serie "por hora" (escalón) de los tres tiempos para un día (YYYY-MM-DD, calendario Chile). */
export function deriveHourly(logRaw: unknown, day: string, current: { d: string; r: string; m: string }, openRange?: OpenRange | null, now = Date.now()): HourlySeries {
  const log = parseWaitLog(logRaw);
  const dayStart = chileDayStart(day)?.getTime() ?? 0;
  const dayEnd = chileDayEnd(day)?.getTime() ?? dayStart + 864e5;
  const isToday = toChileDateStr(new Date(now)) === day;
  const curNum = { d: toNum(current.d), r: toNum(current.r), m: toNum(current.m) };

  // Ventana del eje: por defecto 10 → 23 (hoy, hasta la hora actual). Si el local
  // tiene horario de atención configurado para ese día, el eje cubre ESE horario
  // (apertura → cierre) en lugar del 10:00 fijo.
  let startHour = 10;
  let endHour = isToday ? Math.min(23, horaChile(now)) : 23;
  if (openRange && openRange.closeHour > openRange.openHour) {
    startHour = Math.max(0, Math.min(23, openRange.openHour));
    const close = Math.max(0, Math.min(23, openRange.closeHour));
    endHour = isToday ? Math.min(close, Math.max(startHour, horaChile(now))) : close;
  }
  // Baja el inicio si hubo un cambio REAL más temprano ese día (p.ej. abrieron antes).
  // Se excluye la línea base (anclada EXACTAMENTE al inicio del día) para no arrancar a las 0:00.
  for (const e of log) if (e.t > dayStart && e.t <= dayEnd) startHour = Math.min(startHour, horaChile(e.t));
  if (startHour > endHour) startHour = Math.max(0, endHour - 1);

  // Último snapshot vigente en un instante dado.
  const valAt = (ms: number): WaitLogEntry | null => {
    let s: WaitLogEntry | null = null;
    for (const e of log) { if (e.t <= ms) s = e; else break; }
    return s;
  };

  const hours: number[] = [];
  const delivery: (number | null)[] = [], retiro: (number | null)[] = [], motoristas: (number | null)[] = [];
  for (let h = startHour; h <= endHour; h++) {
    hours.push(h);
    const hourEnd = Math.min(dayStart + (h + 1) * 3600 * 1000 - 1, dayEnd);
    const snap = valAt(hourEnd);
    delivery.push(snap ? toNum(snap.d) : curNum.d);
    retiro.push(snap ? toNum(snap.r) : curNum.r);
    motoristas.push(snap ? toNum(snap.m) : curNum.m);
  }
  return { day, hours, delivery, retiro, motoristas, current: curNum, hasLog: log.length > 0 };
}

// Reservas › disponibilidad y asignación de mesas (dic 2026).
//
// Sin mesas: una hora está libre si a esa hora (durante toda la duración de la mesa) el local no pasa del aforo.
// Con mesas (las del salón del POS, ver lib/reservas/mesas.ts): el sistema elige la mejor mesa o combinación libre
// para el grupo, como resOS:
//   1. solo mesas o combinaciones donde cabe el grupo (mínimo ≤ personas ≤ máximo) y que se pueden reservar;
//   2. primero las preferidas (prioridad 1 = «primero estas», 2 = normal, 3 = «solo si no queda otra»);
//   3. a igual prioridad, la que deja menos sillas vacías;
//   4. a igualdad, la mesa sola antes que una combinación (y la combinación con menos mesas).
// Además, el «ritmo» limita cuántas personas pueden llegar en un mismo bloque, para no saturar la cocina.
// Funciones puras: no leen la base (se les pasan las reservas del día).
import { ACTIVOS, aHora, diaSemana, duracionPara, minutos, type ConfigReservas, type Estado } from "@/lib/reservas/db";

export type ReservaDia = { id: string; hora: string; personas: number; duracionMin: number; mesas: string[]; estado: Estado };
export type MesaSalon = { id: string; nombre: string; sector: string | null; sectorId: string | null };

type Candidato = { mesas: string[]; prioridad: number; sobra: number; n: number };

/** Mesas o combinaciones donde cabe el grupo, ordenadas de mejor a peor. */
export function candidatos(c: ConfigReservas, salon: MesaSalon[], personas: number): Candidato[] {
  const existe = new Set(salon.map((m) => m.id));
  const out: Candidato[] = [];
  for (const m of salon) {
    const k = c.mesas[m.id];
    if (!k || !k.reservable) continue;
    if (personas >= k.min && personas <= k.max) out.push({ mesas: [m.id], prioridad: k.prioridad, sobra: k.max - personas, n: 1 });
  }
  for (const k of c.combos) {
    if (!k.mesas.every((id) => existe.has(id) && c.mesas[id]?.reservable !== false)) continue;
    if (personas >= k.min && personas <= k.max) out.push({ mesas: k.mesas, prioridad: k.prioridad, sobra: k.max - personas, n: k.mesas.length });
  }
  return out.sort((a, b) => a.prioridad - b.prioridad || a.sobra - b.sobra || a.n - b.n);
}

const choca = (ini: number, fin: number, r: ReservaDia) => {
  const a = minutos(r.hora), b = a + r.duracionMin;
  return ini < b && a < fin;
};

/** Mesas ocupadas entre [ini, fin) (minutos del día), sin contar la reserva `sin`. */
function ocupadas(reservas: ReservaDia[], ini: number, fin: number, sin?: string): Set<string> {
  const s = new Set<string>();
  for (const r of reservas) if (r.id !== sin && ACTIVOS.includes(r.estado) && choca(ini, fin, r)) r.mesas.forEach((m) => s.add(m));
  return s;
}

/** ¿Se usan mesas? Solo si está encendido y hay al menos una mesa configurada que exista en el salón. */
export const usaMesas = (c: ConfigReservas, salon: MesaSalon[]) => c.usarMesas && salon.some((m) => c.mesas[m.id]?.reservable);

/** La mejor mesa (o combinación) libre para el grupo a esa hora, o null si no hay. */
export function elegirMesa(c: ConfigReservas, salon: MesaSalon[], reservas: ReservaDia[], hora: string, personas: number, sin?: string): string[] | null {
  const ini = minutos(hora), fin = ini + duracionPara(c, personas);
  const occ = ocupadas(reservas, ini, fin, sin);
  for (const k of candidatos(c, salon, personas)) if (k.mesas.every((m) => !occ.has(m))) return k.mesas;
  return null;
}

/** Horas en que se puede llegar ese día según los turnos (cada `intervalo` minutos). */
export function horasDelDia(c: ConfigReservas, fecha: string): string[] {
  const out: string[] = [];
  for (const t of c.turnos[String(diaSemana(fecha))] || []) {
    for (let m = minutos(t.desde); m <= minutos(t.hasta); m += c.intervalo) out.push(aHora(m));
  }
  return [...new Set(out)].sort();
}

export type Hueco = { hora: string; libre: boolean; mesas?: string[] };

/** ¿Cabe un grupo a esa hora? Devuelve las mesas elegidas (si se usan) o [] si cabe sin mesas; null si no cabe. */
export function cabe(c: ConfigReservas, salon: MesaSalon[], reservas: ReservaDia[], hora: string, personas: number, sin?: string): string[] | null {
  const activas = reservas.filter((r) => r.id !== sin && ACTIVOS.includes(r.estado));
  if (c.ritmo > 0) {
    const bloque = Math.floor(minutos(hora) / c.intervalo);
    const llegan = activas.filter((r) => Math.floor(minutos(r.hora) / c.intervalo) === bloque).reduce((a, r) => a + r.personas, 0);
    if (llegan + personas > c.ritmo) return null;
  }
  if (usaMesas(c, salon)) return elegirMesa(c, salon, reservas, hora, personas, sin);
  // Sin mesas: el aforo no se puede pasar en ningún minuto de la estadía (se revisa al inicio de cada reserva que choca).
  const ini = minutos(hora), fin = ini + duracionPara(c, personas);
  const puntos = [ini, ...activas.map((r) => minutos(r.hora)).filter((m) => m > ini && m < fin)];
  for (const p of puntos) {
    const dentro = activas.filter((r) => choca(p, p + 1, r)).reduce((a, r) => a + r.personas, 0);
    if (dentro + personas > c.aforo) return null;
  }
  return [];
}

/** Todas las horas del día para un grupo, marcando cuáles están libres. `desdeMin`: no ofrecer antes de ese minuto (hoy). */
export function huecos(c: ConfigReservas, salon: MesaSalon[], reservas: ReservaDia[], fecha: string, personas: number, desdeMin = -1, sin?: string): Hueco[] {
  return horasDelDia(c, fecha).map((hora) => {
    if (minutos(hora) < desdeMin) return { hora, libre: false };
    const m = cabe(c, salon, reservas, hora, personas, sin);
    return m ? { hora, libre: true, ...(m.length ? { mesas: m } : {}) } : { hora, libre: false };
  });
}

// Proyección de ventas de Inicio (dueño, dic 2026). Sin IA: se usa cómo vende cada local según el día de la semana y la hora,
// con sus últimas 8 semanas (historia de /api/panel/inicio/proyeccion: venta de cada día por hora de Chile).
//
//  · Hoy: lo vendido + lo que falta. «Lo que falta» se estima con la parte del día que normalmente queda a esta hora
//    (mismos días de la semana), mezclando el ritmo de hoy y un día normal. Temprano (menos del 15 % del día hecho)
//    no se proyecta con el ritmo: se muestra la referencia de un día normal.
//  · Semana / mes: lo vendido en los días cerrados + hoy proyectado + cada día que falta según su día de la semana,
//    ajustado por cómo viene el período frente a lo normal (tendencia, acotada y suavizada).
//  · Siempre un rango (≈80 %), nunca un número exacto.

export type HistDia = Record<string, number[]>; // YYYY-MM-DD → 24 horas
export type Proy = {
  total: number; lo: number; hi: number;
  /** Venta esperada por día (hoy = total del día proyectado; días que faltan). */
  dias: Record<string, number>;
  /** Hoy: venta esperada de cada hora que falta (índice = hora). */
  horas: number[];
  /** Hoy todavía temprano: es la referencia de un día normal, no el ritmo de hoy. */
  referencia: boolean;
  /** Venta de un día normal como hoy (mismo día de la semana). */
  normal: number;
  semanas: number;
};

const masD = (ymd: string, n: number) => { const d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dsem = (ymd: string) => new Date(ymd + "T12:00:00Z").getUTCDay();
const suma = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/**
 * @param hist   historia (hasta ayer)
 * @param hoy    YYYY-MM-DD de Chile
 * @param nowMin minuto del día en Chile
 * @param hasta  último día del período (hoy para «Hoy»; domingo o fin de mes)
 * @param vendido venta real de cada día del período hasta hoy (hoy = lo que lleva)
 */
export function proyectar(hist: HistDia | null | undefined, hoy: string, nowMin: number, desde: string, hasta: string, vendido: Record<string, number>): Proy | null {
  if (!hist) return null;
  // Días de la historia desde la primera venta (un local nuevo no tiene 8 semanas).
  const dias: { d: string; t: number; h: number[] }[] = [];
  for (let i = 56; i >= 1; i--) { const d = masD(hoy, -i); const h = hist[d] || new Array(24).fill(0); dias.push({ d, t: suma(h), h }); }
  const ini = dias.findIndex((x) => x.t > 0);
  if (ini < 0) return null;
  const usados = dias.slice(ini);
  if (usados.length < 14 || usados.filter((x) => x.t > 0).length < 10) return null;

  // Día normal por día de la semana: promedio sin el mejor ni el peor (con 5 o más), y su dispersión.
  const base: { m: number; sd: number; h: number[] }[] = [];
  const todos = usados.map((x) => x.t);
  const mG = suma(todos) / todos.length;
  for (let w = 0; w < 7; w++) {
    const xs = usados.filter((x) => dsem(x.d) === w);
    let vs = xs.map((x) => x.t).sort((a, b) => a - b);
    if (vs.length >= 5) vs = vs.slice(1, -1);
    const m = vs.length ? suma(vs) / vs.length : mG;
    const sd = vs.length > 1 ? Math.sqrt(suma(vs.map((v) => (v - m) ** 2)) / (vs.length - 1)) : m * 0.25;
    const h = new Array(24).fill(0);
    for (const x of xs) x.h.forEach((v, i) => { h[i] += v; });
    base.push({ m, sd: Math.max(sd, m * 0.06), h });
  }

  // Tendencia del período: días ya cerrados frente a lo normal.
  let real = 0, normal = 0, n = 0;
  for (let d = desde; d < hoy && d <= hasta; d = masD(d, 1)) { real += vendido[d] || 0; normal += base[dsem(d)].m; n++; }
  let f = normal > 0 && n > 0 ? Math.min(1.6, Math.max(0.6, real / normal)) : 1;
  f = 1 + (f - 1) * (n / (n + 4));

  // Hoy.
  const bh = base[dsem(hoy)];
  const totH = suma(bh.h);
  const hNow = Math.min(23, Math.floor(nowMin / 60));
  const antes = totH > 0 ? suma(bh.h.slice(0, hNow)) + bh.h[hNow] * ((nowMin % 60) / 60) : 0;
  const s = totH > 0 ? Math.min(1, antes / totH) : 0;
  const lleva = vendido[hoy] || 0;
  const B = bh.m * f;
  const referencia = s < 0.15 || lleva <= 0;
  const falta = s >= 0.98 ? 0 : (1 - s) * (referencia ? B : 0.5 * B + 0.5 * (lleva / Math.max(s, 0.15)));
  const hoyTot = lleva + falta;
  let varz = ((1 - s) * bh.sd * f) ** 2;
  // Horas que faltan hoy: la forma de un día normal, escalada a lo que falta.
  const resto = bh.h.map((v, i) => (i < hNow ? 0 : i === hNow ? v * (1 - (nowMin % 60) / 60) : v));
  const sr = suma(resto);
  const horas = resto.map((v) => (sr > 0 ? (v / sr) * falta : 0));

  // Días que faltan del período.
  const proyDias: Record<string, number> = { [hoy]: hoyTot };
  let futuro = 0;
  for (let d = masD(hoy, 1); d <= hasta; d = masD(d, 1)) {
    const b = base[dsem(d)];
    proyDias[d] = b.m * f; futuro += b.m * f; varz += (b.sd * f) ** 2;
  }
  let cerrados = 0;
  for (let d = desde; d < hoy; d = masD(d, 1)) cerrados += vendido[d] || 0;
  const total = cerrados + hoyTot + futuro;
  const hw = 1.28 * Math.sqrt(varz) + 0.04 * futuro;
  return { total, lo: Math.max(cerrados + lleva, total - hw), hi: total + hw, dias: proyDias, horas, referencia, normal: bh.m, semanas: Math.max(1, Math.min(8, Math.floor(usados.length / 7))) };
}

/** Suma de varias sucursales («Todas»): el rango se combina como errores independientes. */
export function sumarProy(ps: Proy[]): Proy | null {
  if (!ps.length) return null;
  const total = suma(ps.map((p) => p.total));
  const hwLo = Math.sqrt(suma(ps.map((p) => (p.total - p.lo) ** 2))), hwHi = Math.sqrt(suma(ps.map((p) => (p.hi - p.total) ** 2)));
  const dias: Record<string, number> = {};
  for (const p of ps) for (const [k, v] of Object.entries(p.dias)) dias[k] = (dias[k] || 0) + v;
  const horas = new Array(24).fill(0);
  for (const p of ps) p.horas.forEach((v, i) => { horas[i] += v; });
  return { total, lo: total - hwLo, hi: total + hwHi, dias, horas, referencia: ps.every((p) => p.referencia), normal: suma(ps.map((p) => p.normal)), semanas: Math.min(...ps.map((p) => p.semanas)) };
}

/** «$27,1 M», «$850 mil». */
export const corto = (n: number) => n >= 1e6 ? `$${(Math.round(n / 1e5) / 10).toLocaleString("es-CL")} M` : n >= 1000 ? `$${Math.round(n / 1000).toLocaleString("es-CL")} mil` : `$${Math.round(n).toLocaleString("es-CL")}`;

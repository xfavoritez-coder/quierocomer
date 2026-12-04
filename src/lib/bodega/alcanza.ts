// 004 · Inventario v55 · «Alcanza N días»: regla exacta (cálculo puro, sin Prisma).
//  - Consumo: salidas de los últimos 14 días con motivo venta, produccion o merma
//    (las compras, ingresos y ajustes por conteo no son consumo).
//  - Promedio: total ÷ días abiertos de esas 2 semanas (día abierto = con al menos una venta).
//  - Peso por día de la semana: uso de ese día ÷ promedio (los días que no abre pesan 0).
//  - Proyección: desde hoy se resta día a día lo esperado con su peso; «Alcanza» son los
//    días completos que cubre el stock. 0 = «Hoy · se acaba».
//  - Con menos de 7 días descontándose: sin número («— · sin datos aún»).

export const MOTIVOS_CONSUMO = ["venta", "produccion", "merma"] as const;
export const VENTANA_DIAS = 14;
export const MIN_DIAS_HISTORIAL = 7;
const TZ = "America/Santiago";

/** Día local (Chile) en formato YYYY-MM-DD. */
export function diaLocal(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
/** Día de la semana de una clave YYYY-MM-DD, 0 = lunes … 6 = domingo. */
export function diaSemana(key: string): number {
  return (new Date(key + "T12:00:00Z").getUTCDay() + 6) % 7;
}
function sumarDias(key: string, n: number): string {
  const d = new Date(key + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type Alcanza = {
  /** Días completos que cubre el stock; null si no se puede calcular. */
  dias: number | null;
  estado: "ok" | "sin-datos" | "sin-consumo";
  /** Promedio por día abierto (unidad base del insumo). */
  consumoDiario: number;
  /** Peso de cada día de la semana, 0 = lunes. */
  pesosDia: number[];
  /** Días desde el primer consumo registrado. */
  diasHistorial: number;
  /** Lo usado cada uno de los últimos 14 días (el más antiguo primero); null = día cerrado. */
  usado14: (number | null)[];
  totalUsado: number;
  diasAbiertos: number;
};

export function calcularAlcanza(opts: {
  stock: number;
  /** Consumo por día local (YYYY-MM-DD) del insumo. */
  usadoPorDia: Map<string, number>;
  /** Días locales abiertos (con al menos una venta) de la bodega. */
  diasAbiertos: Set<string>;
  primerConsumo: Date | null;
  hoy?: Date;
}): Alcanza {
  const hoyKey = diaLocal(opts.hoy ?? new Date());
  const ventana = Array.from({ length: VENTANA_DIAS }, (_, i) => sumarDias(hoyKey, i - VENTANA_DIAS)); // 14 días antes de hoy
  const abiertos = ventana.filter((k) => opts.diasAbiertos.has(k) || (opts.usadoPorDia.get(k) || 0) > 0);
  const usado14 = ventana.map((k) => (abiertos.includes(k) ? opts.usadoPorDia.get(k) || 0 : null));
  const totalUsado = abiertos.reduce((s, k) => s + (opts.usadoPorDia.get(k) || 0), 0);
  const diasHistorial = opts.primerConsumo
    ? Math.max(0, Math.round((new Date(hoyKey + "T12:00:00Z").getTime() - new Date(diaLocal(opts.primerConsumo) + "T12:00:00Z").getTime()) / 864e5))
    : 0;
  const base = { usado14, totalUsado, diasAbiertos: abiertos.length, diasHistorial };

  if (diasHistorial < MIN_DIAS_HISTORIAL || !abiertos.length) {
    return { ...base, dias: null, estado: "sin-datos", consumoDiario: 0, pesosDia: [1, 1, 1, 1, 1, 1, 1] };
  }
  const prom = totalUsado / abiertos.length;
  if (!(prom > 0)) return { ...base, dias: null, estado: "sin-consumo", consumoDiario: 0, pesosDia: [1, 1, 1, 1, 1, 1, 1] };

  const pesosDia = Array.from({ length: 7 }, (_, w) => {
    const ds = abiertos.filter((k) => diaSemana(k) === w);
    if (!ds.length) return 0; // ese día no abre
    return ds.reduce((s, k) => s + (opts.usadoPorDia.get(k) || 0), 0) / ds.length / prom;
  });

  let s = opts.stock, dias = 0;
  if (s > 0) {
    const w0 = diaSemana(hoyKey);
    for (let d = 0; d < 366; d++) {
      const need = prom * pesosDia[(w0 + d) % 7];
      if (need > 0) { if (s < need) break; s -= need; }
      dias = d + 1;
    }
  }
  return { ...base, dias, estado: "ok", consumoDiario: prom, pesosDia };
}

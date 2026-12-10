// 004 · Inventario › Recetas y Preparaciones (v54/v55).
// Cálculos puros (sin Prisma): sirven en el servidor y en la pantalla.
//  - Conversión de unidades (g ⇄ kg, ml ⇄ L, un ⇄ docena).
//  - Costo real de un insumo: precio ÷ % aprovechable (precioConRendimiento).
//  - Costo de una preparación en cadena (puede llevar otras preparaciones).
//  - Control de ciclos: una preparación no puede usarse a sí misma.

export type UnidadMedida = "KG" | "GR" | "LT" | "ML" | "UN" | "DOCENA" | "PAQUETE" | "CAJA" | "BANDEJA" | "ATADO";

/** Meta de margen sobre el precio sin IVA (004 v54: 70% = costo 30%). Aún no es configurable. */
export const META_MARGEN = 70;
export const IVA = 1.19;
/** Más de esto, «El último precio es de hace N días. Revisa si subió». */
export const DIAS_PRECIO_VIEJO = 60;

// Dimensión y factor a la unidad mínima de su dimensión.
const DIM: Record<string, [string, number]> = {
  GR: ["masa", 1], KG: ["masa", 1000],
  ML: ["vol", 1], LT: ["vol", 1000],
  UN: ["un", 1], DOCENA: ["un", 12],
  PAQUETE: ["paq", 1], CAJA: ["caja", 1], BANDEJA: ["band", 1], ATADO: ["atado", 1],
};

/** Convierte `cantidad` de la unidad `de` a la unidad `a`. null si no son compatibles. */
export function convertir(cantidad: number, de: string, a: string): number | null {
  if (de === a) return cantidad;
  const x = DIM[de], y = DIM[a];
  if (!x || !y || x[0] !== y[0]) return null;
  return (cantidad * x[1]) / y[1];
}

/** Unidades en que se puede escribir una cantidad de un insumo con unidad base `base`. */
export function unidadesPara(base: string): UnidadMedida[] {
  const d = DIM[base]?.[0];
  return (Object.keys(DIM) as UnidadMedida[]).filter((k) => DIM[k][0] === d);
}

// ── Presentación (contenido por unidad): puente unidad discreta ↔ contenido (ej: 1 sobre = 5 g) ──
export type Presentacion = { unidadBase: string; contenidoPorUnidad?: number | null; unidadContenido?: string | null };
const tienePres = (i: Presentacion) => !!(i.contenidoPorUnidad && i.contenidoPorUnidad > 0 && i.unidadContenido);

/** Convierte `cantidad` de la unidad `unidad` a la UNIDAD BASE del insumo. Usa el puente de
 *  presentación si la unidad es del contenido (ej: base «Unidad», contenido 5 GR → 10 GR = 2 unidades).
 *  null si no es compatible ni por dimensión ni por presentación. */
export function aUnidadBase(cantidad: number, unidad: string, i: Presentacion): number | null {
  const directo = convertir(cantidad, unidad, i.unidadBase);
  if (directo != null) return directo;
  if (tienePres(i)) {
    const enContenido = convertir(cantidad, unidad, i.unidadContenido!);
    if (enContenido != null) return enContenido / (i.contenidoPorUnidad as number);
  }
  return null;
}

/** Unidades válidas para escribir una cantidad de este insumo: las de su dimensión base,
 *  más las de la dimensión del contenido si tiene presentación. */
export function unidadesParaInsumo(i: Presentacion): UnidadMedida[] {
  const base = unidadesPara(i.unidadBase);
  if (tienePres(i)) for (const x of unidadesPara(i.unidadContenido!)) if (!base.includes(x)) base.push(x);
  return base;
}

/** Unidad y cantidad por defecto al agregar una línea para este insumo: si tiene presentación,
 *  parte en su contenido (ej: 5 g = 1 unidad); si no, el default por dimensión. */
export function lineaPorDefectoInsumo(i: Presentacion): { cantidad: number; unidad: UnidadMedida } {
  if (tienePres(i)) return { cantidad: i.contenidoPorUnidad as number, unidad: i.unidadContenido as UnidadMedida };
  return lineaPorDefecto(i.unidadBase);
}

/** Unidad y cantidad por defecto al agregar una línea: 1 un, 100 g o 50 ml (v55). */
export function lineaPorDefecto(base: string): { cantidad: number; unidad: UnidadMedida } {
  const d = DIM[base]?.[0];
  if (d === "masa") return { cantidad: 100, unidad: "GR" };
  if (d === "vol") return { cantidad: 50, unidad: "ML" };
  return { cantidad: 1, unidad: (base as UnidadMedida) || "UN" };
}

export type InsumoCalc = {
  id: string;
  nombre: string;
  unidadBase: string;
  ultimoPrecio: number | null;
  rendimiento: number | null;
  precioConRendimiento: number | null;
  contenidoPorUnidad?: number | null;
  unidadContenido?: string | null;
};
export type LineaCalc = { insumoId: string; cantidad: number; unidad: string; tipo?: string };
export type PrepCalc = { id: string; insumoId: string; rinde: number; lineas: LineaCalc[] };

/** Costo real (sin IVA) por unidad base de un insumo comprado: precio ÷ % aprovechable. */
export function costoRealInsumo(i: InsumoCalc): number | null {
  if (i.precioConRendimiento != null && i.precioConRendimiento > 0) return i.precioConRendimiento;
  if (i.ultimoPrecio == null || i.ultimoPrecio <= 0) return null;
  const r = i.rendimiento && i.rendimiento > 0 ? i.rendimiento / 100 : 1;
  return i.ultimoPrecio / r;
}

export type Costo = { valor: number; sinPrecio: boolean };

/**
 * Calculadora de costos para una bodega. Las preparaciones se costean con su receta
 * (en cadena) y no con el precio guardado en su insumo.
 */
export function crearCalculadora(insumos: InsumoCalc[], preps: PrepCalc[]) {
  const byId = new Map(insumos.map((i) => [i.id, i]));
  const prepDe = new Map(preps.map((p) => [p.insumoId, p]));
  const memo = new Map<string, Costo>();

  /** Costo por unidad base del insumo (o de la preparación). */
  function costoUnit(insumoId: string, visitando: Set<string> = new Set()): Costo {
    const m = memo.get(insumoId);
    if (m) return m;
    const p = prepDe.get(insumoId);
    let out: Costo;
    if (p) {
      if (visitando.has(insumoId)) return { valor: 0, sinPrecio: true }; // ciclo: no debería pasar
      visitando.add(insumoId);
      const t = costoLineas(p.lineas, visitando);
      visitando.delete(insumoId);
      out = { valor: p.rinde > 0 ? t.valor / p.rinde : 0, sinPrecio: t.sinPrecio || !(p.rinde > 0) };
    } else {
      const i = byId.get(insumoId);
      const c = i ? costoRealInsumo(i) : null;
      out = c == null ? { valor: 0, sinPrecio: true } : { valor: c, sinPrecio: false };
    }
    memo.set(insumoId, out);
    return out;
  }

  /** Costo de una línea (cantidad en su unidad → unidad base del insumo). null si no tiene precio. */
  function costoLinea(l: LineaCalc, visitando?: Set<string>): number | null {
    const i = byId.get(l.insumoId);
    if (!i) return null;
    const q = aUnidadBase(l.cantidad, l.unidad, i);
    const c = costoUnit(l.insumoId, visitando);
    if (q == null || c.sinPrecio) return null;
    return q * c.valor;
  }

  function costoLineas(ls: LineaCalc[], visitando?: Set<string>): Costo {
    let valor = 0, sinPrecio = false;
    for (const l of ls) {
      const c = costoLinea(l, visitando);
      if (c == null) sinPrecio = true; else valor += c;
    }
    return { valor, sinPrecio };
  }

  /** ¿La preparación con insumo `prepInsumoId` usa (directo o en cadena) a `objetivo`? */
  function usa(prepInsumoId: string, objetivo: string, vistos: Set<string> = new Set()): boolean {
    if (prepInsumoId === objetivo) return true;
    if (vistos.has(prepInsumoId)) return false;
    vistos.add(prepInsumoId);
    const p = prepDe.get(prepInsumoId);
    if (!p) return false;
    return p.lineas.some((l) => l.insumoId === objetivo || usa(l.insumoId, objetivo, vistos));
  }

  return { costoUnit, costoLinea, costoLineas, usa, esPreparacion: (id: string) => prepDe.has(id), prepDe, byId };
}

/** Margen % sobre el precio sin IVA. `precio` es el de la carta (con IVA). */
export function margen(precio: number, costo: number): number | null {
  const neto = precio / IVA;
  if (!(neto > 0)) return null;
  return Math.round((1 - costo / neto) * 100);
}

/** Tono del margen: verde si llega a la meta, ámbar entre 60 y la meta, rojo bajo 60 (v54). */
export function tonoMargen(m: number, meta = META_MARGEN): "ok" | "mid" | "low" {
  return m >= meta ? "ok" : m >= 60 ? "mid" : "low";
}

/** Cuántas porciones alcanzan con el stock de hoy y qué se acaba primero (solo ingredientes). */
export function porcionesPosibles(
  lineas: LineaCalc[],
  stock: (insumoId: string) => ({ stock: number } & Presentacion) | null
): { n: number; limitante: string } | null {
  let best: { n: number; limitante: string } | null = null;
  for (const l of lineas) {
    if (l.tipo === "envase") continue;
    const s = stock(l.insumoId);
    if (!s) continue;
    const q = aUnidadBase(l.cantidad, l.unidad, s);
    if (q == null || q <= 0) continue;
    const n = Math.max(0, Math.floor(s.stock / q + 1e-9));
    if (!best || n < best.n) best = { n, limitante: l.insumoId };
  }
  return best;
}

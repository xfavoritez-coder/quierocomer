// Pedidos de Navidad (dic 2026): tipos y utilidades que sirven tanto en el servidor
// como en el navegador (sin Prisma). La configuración se guarda en la tabla propia
// "NavidadConfig" (src/lib/ecommerce/navidad.ts) y la página pública vive en
// /navidad de cada tienda (src/app/ecommerce/[slug]/navidad/page.tsx).

export interface NavidadConfig {
  activa: boolean;
  /** Nombres de los productos que entran en la carta de Navidad. null = toda la carta. */
  productos: string[] | null;
  /** Nombre del producto «estrella» (foto grande del inicio). null = se elige solo. */
  estrella: string | null;
  /** Días que se pueden reservar, como "MM-DD" (ej. "12-24"). */
  dias: string[];
}

/** Días que el local puede ofrecer (el panel muestra estos). */
export const NAVIDAD_DIAS_OPCIONES = ["12-21", "12-22", "12-23", "12-24", "12-25"];
export const NAVIDAD_DIAS_DEFECTO = ["12-23", "12-24", "12-25"];

/** Lo que la landing deja guardado (localStorage) para que el checkout entre en modo Navidad. */
export const NAVIDAD_KEY = "qc-navidad";
export interface NavidadSeleccion { rid: string; iso: string; modo: "pickup" | "delivery"; ts: number }

export function normNombre(s: string): string {
  return (s || "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function limpiarNavidad(raw: unknown, base: NavidadConfig): NavidadConfig {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const productos = Array.isArray(o.productos)
    ? [...new Set(o.productos.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim().slice(0, 200)))].slice(0, 500)
    : o.productos === null ? null : base.productos;
  const dias = Array.isArray(o.dias)
    ? NAVIDAD_DIAS_OPCIONES.filter((d) => (o.dias as unknown[]).includes(d))
    : base.dias;
  return {
    activa: typeof o.activa === "boolean" ? o.activa : base.activa,
    productos,
    estrella: typeof o.estrella === "string" && o.estrella.trim() ? o.estrella.trim().slice(0, 200) : o.estrella === null ? null : base.estrella,
    dias: dias.length ? dias : base.dias,
  };
}

const DOW_CORTO = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const DOW_LARGO = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];

/** Fecha de hoy en Chile como YYYY-MM-DD. */
export function hoyChileYmd(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Los días configurados como YYYY-MM-DD del año en curso (solo desde hoy en adelante). */
export function navidadYmds(dias: string[], now: Date = new Date()): string[] {
  const hoy = hoyChileYmd(now);
  const anio = hoy.slice(0, 4);
  return [...new Set(dias)].map((md) => `${anio}-${md}`).filter((ymd) => ymd >= hoy).sort();
}

/** Cómo se muestra un día en la tarjeta: número, nombre corto y subtítulo. */
export function infoDia(ymd: string): { num: string; dow: string; sub: string; especial: boolean } {
  const d = new Date(`${ymd}T12:00:00Z`);
  const md = ymd.slice(5);
  const sub = md === "12-24" ? "Nochebuena" : md === "12-25" ? "Navidad" : DOW_LARGO[d.getUTCDay()];
  return { num: String(d.getUTCDate()), dow: DOW_CORTO[d.getUTCDay()], sub, especial: md === "12-24" };
}

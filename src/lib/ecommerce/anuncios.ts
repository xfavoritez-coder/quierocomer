/**
 * Anuncios de la tienda online: una cinta arriba de toda la tienda (dic 2026).
 * Se guardan en Restaurant.ecommerceStoreConfig.anuncios (por sucursal, como el resto de la tienda).
 * La tienda recibe los activos y decide en el navegador cuál mostrar según día, fecha y hora de Chile.
 */

export const ICONOS_ANUNCIO = ["regalo", "fuego", "moto", "estrella", "megafono", "porcentaje", "ninguno"] as const;
export type IconoAnuncio = (typeof ICONOS_ANUNCIO)[number];

/** Colores sugeridos (la letra siempre va blanca). */
export const COLORES_ANUNCIO = ["#FEAC01", "#16A34A", "#DC2626", "#2563EB", "#7C3AED", "#57534E"];

export interface Anuncio {
  id: string;
  activo: boolean;
  texto: string;
  /** Código de cupón: se muestra en una pastilla y se copia al tocarlo. */
  codigo: string | null;
  color: string;
  icono: IconoAnuncio;
  /** Días de la semana (0 = domingo … 6 = sábado). Vacío = todos los días. */
  dias: number[];
  /** Fechas YYYY-MM-DD (incluidas). null = sin límite. */
  desde: string | null;
  hasta: string | null;
  /** Horario HH:MM. null = todo el día. */
  horaDesde: string | null;
  horaHasta: string | null;
  /** Link al tocar la cinta (https://… o /ruta). null = sin link. */
  link: string | null;
  /** El cliente la puede cerrar (vuelve al día siguiente). */
  cerrable: boolean;
  /** Texto en movimiento: la cinta pasa como un letrero (marquesina). */
  movimiento: boolean;
  /** Dónde mostrarlo: "web" (solo la tienda web), "app" (solo la app nativa) o "ambos". */
  donde: "web" | "app" | "ambos";
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const HEX = /^#[0-9a-fA-F]{6}$/;

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "";
}

function limpiarLink(v: unknown): string | null {
  const s = str(v, 300);
  if (!s) return null;
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s)) return `https://${s}`;
  return null;
}

export function limpiarAnuncio(raw: unknown): Anuncio | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const texto = str(o.texto, 140);
  if (!texto) return null;
  const codigo = str(o.codigo, 30).toUpperCase().replace(/\s+/g, "") || null;
  const color = typeof o.color === "string" && HEX.test(o.color) ? o.color.toUpperCase() : COLORES_ANUNCIO[0];
  const icono = (ICONOS_ANUNCIO as readonly string[]).includes(o.icono as string) ? (o.icono as IconoAnuncio) : "regalo";
  const dias = Array.isArray(o.dias) ? [...new Set(o.dias.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
  const desde = typeof o.desde === "string" && FECHA.test(o.desde) ? o.desde : null;
  const hasta = typeof o.hasta === "string" && FECHA.test(o.hasta) ? o.hasta : null;
  let horaDesde = typeof o.horaDesde === "string" && HORA.test(o.horaDesde) ? o.horaDesde : null;
  let horaHasta = typeof o.horaHasta === "string" && HORA.test(o.horaHasta) ? o.horaHasta : null;
  if (!horaDesde || !horaHasta) { horaDesde = null; horaHasta = null; }
  const id = str(o.id, 40).replace(/[^a-zA-Z0-9_-]/g, "") || Math.random().toString(36).slice(2, 10);
  const donde = o.donde === "web" || o.donde === "app" ? o.donde : "ambos";
  return {
    id, activo: o.activo !== false, texto, codigo, color, icono,
    dias: dias.length === 7 ? [] : dias,
    desde, hasta: desde && hasta && hasta < desde ? desde : hasta,
    horaDesde, horaHasta, link: limpiarLink(o.link), cerrable: o.cerrable !== false,
    movimiento: o.movimiento === true, donde,
  };
}

/** ¿El anuncio aplica al canal actual? esApp = corre dentro de la app nativa. */
export function anuncioEnCanal(a: Anuncio, esApp: boolean): boolean {
  return a.donde === "ambos" || (a.donde === "app" ? esApp : !esApp);
}

/** Lista guardada (máximo 10). */
export function limpiarAnuncios(raw: unknown): Anuncio[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(limpiarAnuncio).filter((a): a is Anuncio => !!a).slice(0, 10);
}

/** Los anuncios activos de una tienda (para enviarlos a la página pública). */
export function anunciosDe(storeConfig: unknown): Anuncio[] {
  const o = storeConfig && typeof storeConfig === "object" ? (storeConfig as Record<string, unknown>) : {};
  return limpiarAnuncios(o.anuncios).filter((a) => a.activo);
}

/** Horarios especiales (Mi carta › Horarios especiales) como cinta de la tienda online (dueño, dic 2026): antes solo
 *  bajaban los precios y la cinta salía únicamente en la carta QR. Mismo texto que la cinta de la carta; se muestra en
 *  los días y horas del horario (lo decide el navegador, como los demás anuncios). */
export function anunciosDeHorarios(hhs: { id: string; name?: string | null; days?: number[] | null; startTime?: string | null; endTime?: string | null; discountType?: string | null; discountValue?: number | null; bannerText?: string | null; bannerColor?: string | null; isActive?: boolean | null }[]): Anuncio[] {
  const out: Anuncio[] = [];
  for (const h of hhs || []) {
    if (h.isActive === false) continue;
    const dias = [...new Set((h.days || []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    if (!dias.length) continue; // sin días no corre nunca (igual que en la carta)
    const desde = typeof h.startTime === "string" && HORA.test(h.startTime) ? h.startTime : null;
    const hasta = typeof h.endTime === "string" && HORA.test(h.endTime) ? h.endTime : null;
    // Igual que el precio (lib/happyHour: desde <= hora < hasta): un horario que cruza la medianoche no rebaja nada,
    // así que tampoco se anuncia.
    if (!desde || !hasta || desde >= hasta) continue;
    const v = Math.round(Number(h.discountValue) || 0).toLocaleString("es-CL");
    const nombre = str(h.name, 80) || "Horario especial";
    const texto = str(h.bannerText, 140) || (h.discountType === "FIXED_PRICE" ? `${nombre} — Todo a $${v}` : h.discountType === "FIXED_AMOUNT" ? `${nombre} — $${v} de descuento` : `${nombre} — ${v}% de descuento`).slice(0, 140);
    const color = typeof h.bannerColor === "string" && HEX.test(h.bannerColor) ? h.bannerColor.toUpperCase() : COLORES_ANUNCIO[0];
    out.push({
      id: `hh-${String(h.id).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 36)}`, activo: true, texto, codigo: null, color, icono: "ninguno",
      dias: dias.length === 7 ? [] : dias, desde: null, hasta: null, horaDesde: desde, horaHasta: hasta,
      link: null, cerrable: false, movimiento: false, donde: "ambos",
    });
  }
  return out.slice(0, 5);
}

/** Fecha, día y hora actuales en Chile. */
export function ahoraChile(d = new Date()): { fecha: string; dia: number; hora: string } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" })
      .formatToParts(d).map((x) => [x.type, x.value]),
  );
  const dias = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return { fecha: `${p.year}-${p.month}-${p.day}`, dia: Math.max(0, dias.indexOf(p.weekday)), hora: `${p.hour}:${p.minute}` };
}

/** ¿Se muestra ahora? (día de la semana, rango de fechas y horario; el horario puede cruzar medianoche). */
export function anuncioVigente(a: Anuncio, ahora = ahoraChile()): boolean {
  if (!a.activo) return false;
  if (a.desde && ahora.fecha < a.desde) return false;
  if (a.hasta && ahora.fecha > a.hasta) return false;
  if (a.dias.length && !a.dias.includes(ahora.dia)) return false;
  if (a.horaDesde && a.horaHasta) {
    const h = ahora.hora;
    const dentro = a.horaDesde <= a.horaHasta ? h >= a.horaDesde && h < a.horaHasta : h >= a.horaDesde || h < a.horaHasta;
    if (!dentro) return false;
  }
  return true;
}

const NOMBRE_DIA = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const NOMBRE_DIA_LARGO = ["domingos", "lunes", "martes", "miércoles", "jueves", "viernes", "sábados"];

/** Resumen corto de cuándo se muestra («Solo jueves», «Lun, Mar · 18:00–20:00», «Todos los días»). */
export function cuandoSeMuestra(a: Anuncio): string {
  const partes: string[] = [];
  if (a.dias.length === 1) partes.push(`Solo ${NOMBRE_DIA_LARGO[a.dias[0]]}`);
  else if (a.dias.length === 2 && a.dias.includes(0) && a.dias.includes(6)) partes.push("Fines de semana");
  else if (a.dias.length) partes.push(a.dias.map((d) => NOMBRE_DIA[d]).join(", "));
  else partes.push("Todos los días");
  if (a.horaDesde && a.horaHasta) partes.push(`${a.horaDesde}–${a.horaHasta}`);
  const f = (s: string) => { const [, m, d] = s.split("-"); return `${Number(d)}/${Number(m)}`; };
  if (a.desde && a.hasta) partes.push(a.desde === a.hasta ? `el ${f(a.desde)}` : `${f(a.desde)} al ${f(a.hasta)}`);
  else if (a.desde) partes.push(`desde ${f(a.desde)}`);
  else if (a.hasta) partes.push(`hasta ${f(a.hasta)}`);
  return partes.join(" · ");
}

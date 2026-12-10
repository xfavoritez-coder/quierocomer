// Página de links (dic 2026): la página pública quierocomer.com/<slug> que el local pone en Instagram,
// WhatsApp y sus QR. El dueño elige qué links se muestran, en qué orden, agrega links propios y sus redes.
// Se guarda en PlatformSetting «paginalinks:<restaurantId>» (JSON). Sin datos guardados se arma sola con lo
// que el local tiene activo, igual que la página de siempre.
// Este archivo no usa la base: lo comparten la página pública, el panel y su vista previa.

export type TipoBase = "tienda" | "carta" | "whatsapp" | "fidelidad" | "resena";
export type IconoPropio = "link" | "calendario" | "mapa" | "estrella" | "regalo" | "corazon" | "musica" | "camara" | "telefono" | "bolsa";
export type LinkItem = { id: string; tipo: TipoBase | "propio"; on: boolean; titulo?: string; url?: string; icono?: IconoPropio };
export type Redes = { instagram?: string; tiktok?: string; facebook?: string; whatsapp?: string; maps?: string };
export type ConfigLinks = {
  links: LinkItem[];
  redes: Redes;
  frase?: string;
  /** Foto de portada arriba de la página (se difumina hacia abajo). */
  portada?: string;
  /** Diseño propio de la página (dic 2026). Sin valor: el de la carta QR. */
  color?: string;
  modo?: "LIGHT" | "DARK";
  /** Mostrar «Abierto ahora» con el horario de hoy (se toca para ver todos). */
  horario: boolean;
  /** Qué abren los QR que ya están impresos (quierocomer.com/qr/<slug>). Sin valor: como siempre. */
  qrImpreso?: "links" | "carta";
  /** Qué abre el link quierocomer.com/<slug> (dueño, dic 2026). Sin valor: automático (con un solo botón va directo a
   *  ese botón; con varios, muestra la página). «links»: la página siempre. «directo»: va al botón `directo`. */
  entrada?: "links" | "directo";
  /** Id del botón al que va directo el link (con `entrada: "directo"`). */
  directo?: string;
  /** Abrir la carta en el dominio propio de la tienda (handroll.cl/carta-qr) en vez de quierocomer.com, para que el
   *  comensal sea la misma persona en la carta y en la tienda (src/lib/qr/cartaDominio.ts). */
  cartaEnDominio?: boolean;
};
/** Lo que el local tiene para cada link de QuieroComer (null = no lo tiene activo). */
export type Disponibles = Record<TipoBase, { url: string; titulo: string; sub?: string } | null>;
/** Horario por día de la semana (0 = domingo), como en orderingBusinessHours. */
export type Horas = Record<string, { open: boolean; from: string; to: string }>;

export const BASES: TipoBase[] = ["tienda", "carta", "whatsapp", "fidelidad", "resena"];
export const NOMBRE_BASE: Record<TipoBase, string> = {
  tienda: "Tienda online", carta: "Carta digital", whatsapp: "Pedidos por WhatsApp", fidelidad: "Tarjeta de fidelidad", resena: "Reseñas",
};
export const ICONOS_PROPIOS: [IconoPropio, string][] = [
  ["link", "Link"], ["calendario", "Reservas"], ["mapa", "Ubicación"], ["estrella", "Destacado"], ["regalo", "Regalo"],
  ["corazon", "Favorito"], ["musica", "Música"], ["camara", "Fotos"], ["telefono", "Teléfono"], ["bolsa", "Compras"],
];

export function configPorDefecto(redes: Redes): ConfigLinks {
  return { links: BASES.map((t) => ({ id: t, tipo: t, on: true })), redes, horario: true };
}

/** Completa una configuración guardada: agrega los links base que falten (nuevos) y limpia lo inválido. */
export function normalizar(c: Partial<ConfigLinks> | null | undefined, redesPorDefecto: Redes): ConfigLinks {
  if (!c || !Array.isArray(c.links)) return configPorDefecto(redesPorDefecto);
  const links: LinkItem[] = [];
  const vistos = new Set<string>();
  for (const l of c.links.slice(0, 40)) {
    if (!l || typeof l.id !== "string" || vistos.has(l.id)) continue;
    if (l.tipo === "propio") {
      const url = limpiarUrl(l.url || "");
      if (!url) continue;
      links.push({ id: l.id, tipo: "propio", on: !!l.on, titulo: String(l.titulo || "").slice(0, 60) || "Link", url, icono: ICONOS_PROPIOS.some(([k]) => k === l.icono) ? l.icono : "link" });
    } else if (BASES.includes(l.tipo as TipoBase)) {
      links.push({ id: l.tipo, tipo: l.tipo, on: !!l.on, ...(l.titulo ? { titulo: String(l.titulo).slice(0, 60) } : {}) });
    } else continue;
    vistos.add(l.id);
  }
  for (const t of BASES) if (!vistos.has(t)) links.push({ id: t, tipo: t, on: true });
  const r = (c.redes || {}) as Redes;
  const s = (x: unknown) => (typeof x === "string" ? x.trim().slice(0, 200) : "");
  return {
    links,
    redes: { instagram: s(r.instagram), tiktok: s(r.tiktok), facebook: s(r.facebook), whatsapp: s(r.whatsapp), maps: s(r.maps) },
    frase: s(c.frase).slice(0, 120) || undefined,
    ...(typeof c.portada === "string" && /^https:\/\//i.test(c.portada) ? { portada: c.portada.slice(0, 500) } : {}),
    ...(typeof c.color === "string" && /^#[0-9a-f]{6}$/i.test(c.color) ? { color: c.color.toLowerCase() } : {}),
    ...(c.modo === "LIGHT" || c.modo === "DARK" ? { modo: c.modo } : {}),
    horario: c.horario !== false,
    ...(c.qrImpreso === "links" || c.qrImpreso === "carta" ? { qrImpreso: c.qrImpreso } : {}),
    ...(c.entrada === "links" ? { entrada: "links" as const } : c.entrada === "directo" && typeof c.directo === "string" && c.directo ? { entrada: "directo" as const, directo: c.directo.slice(0, 60) } : {}),
    ...(c.cartaEnDominio === true ? { cartaEnDominio: true } : {}),
  };
}

/** Acepta «instagram.com/x», «https://…» o «www.…»; devuelve una URL https válida o "". */
export function limpiarUrl(u: string): string {
  let x = (u || "").trim();
  if (!x) return "";
  if (/^(mailto:|tel:)/i.test(x)) return x.slice(0, 500);
  if (!/^https?:\/\//i.test(x)) x = `https://${x}`;
  try { const p = new URL(x); return p.protocol === "https:" || p.protocol === "http:" ? p.toString().slice(0, 500) : ""; } catch { return ""; }
}

/** Links de las redes (acepta @usuario, usuario o la URL completa). */
export function urlsRedes(r: Redes): { k: keyof Redes; url: string; nombre: string }[] {
  const user = (x: string) => x.replace(/^@/, "").replace(/^https?:\/\/(www\.)?[^/]+\//i, "").replace(/\/.*$/, "");
  const out: { k: keyof Redes; url: string; nombre: string }[] = [];
  if (r.instagram) out.push({ k: "instagram", nombre: "Instagram", url: /^https?:/i.test(r.instagram) ? r.instagram : `https://instagram.com/${user(r.instagram)}` });
  if (r.tiktok) out.push({ k: "tiktok", nombre: "TikTok", url: /^https?:/i.test(r.tiktok) ? r.tiktok : `https://www.tiktok.com/@${user(r.tiktok)}` });
  if (r.facebook) out.push({ k: "facebook", nombre: "Facebook", url: /^https?:/i.test(r.facebook) ? r.facebook : `https://facebook.com/${user(r.facebook)}` });
  if (r.whatsapp) { const n = r.whatsapp.replace(/\D/g, ""); if (n.length >= 8) out.push({ k: "whatsapp", nombre: "WhatsApp", url: `https://wa.me/${n.length === 9 ? `56${n}` : n}` }); }
  if (r.maps) out.push({ k: "maps", nombre: "Cómo llegar", url: /^https?:/i.test(r.maps) ? r.maps : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.maps)}` });
  return out;
}

export type Boton = { id: string; titulo: string; sub?: string; url: string; icono: TipoBase | IconoPropio; externo: boolean };
/** Botones que ve el cliente, en orden: solo los encendidos y que el local tiene activos. */
export function botonesDe(c: ConfigLinks, d: Disponibles): Boton[] {
  const out: Boton[] = [];
  for (const l of c.links) {
    if (!l.on) continue;
    if (l.tipo === "propio") { if (l.url) out.push({ id: l.id, titulo: l.titulo || "Link", url: l.url, icono: l.icono || "link", externo: true }); continue; }
    const x = d[l.tipo];
    if (!x) continue;
    out.push({ id: l.id, titulo: l.titulo || x.titulo, sub: l.titulo ? undefined : x.sub, url: x.url, icono: l.tipo, externo: /^https?:/i.test(x.url) });
  }
  return out;
}

/**
 * A qué botón salta el link sin mostrar la página (null = se muestra la página). Si el botón elegido ya no está
 * (se apagó el módulo o el link), vuelve a lo automático. `auto` = false deja fuera el salto automático (cuentas demo).
 */
export function saltoDe(c: ConfigLinks, bs: Boton[], auto = true): Boton | null {
  if (c.entrada === "links") return null;
  if (c.entrada === "directo") { const b = bs.find((x) => x.id === c.directo); if (b) return b; }
  return auto && bs.length === 1 ? bs[0] : null;
}

export const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
/** Día de la semana y minutos actuales en Chile. */
export function ahoraChile(d = new Date()) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.find((x) => x.type === "weekday")?.value || "Sun");
  const h = parseInt(p.find((x) => x.type === "hour")?.value || "0", 10) % 24, m = parseInt(p.find((x) => x.type === "minute")?.value || "0", 10);
  return { dia: wd < 0 ? 0 : wd, min: h * 60 + m };
}
const aMin = (s: string) => { const [h, m] = (s || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
/** Estado de hoy: abierto ahora (y hasta cuándo) o cerrado (y cuándo abre). */
export function estadoHoy(h: Horas, ahora = ahoraChile()): { abierto: boolean; txt: string } {
  const hoy = h[String(ahora.dia)];
  if (hoy?.open) {
    const a = aMin(hoy.from), b = aMin(hoy.to), cruza = b <= a;
    if ((ahora.min >= a && (cruza || ahora.min < b))) return { abierto: true, txt: `Abierto ahora · hasta las ${hoy.to}` };
    if (ahora.min < a) return { abierto: false, txt: `Cerrado · abre hoy a las ${hoy.from}` };
  }
  // Ayer cruzaba la medianoche y todavía no cierra.
  const ay = h[String((ahora.dia + 6) % 7)];
  if (ay?.open && aMin(ay.to) <= aMin(ay.from) && ahora.min < aMin(ay.to)) return { abierto: true, txt: `Abierto ahora · hasta las ${ay.to}` };
  for (let i = 1; i <= 7; i++) {
    const d = h[String((ahora.dia + i) % 7)];
    if (d?.open) return { abierto: false, txt: `Cerrado · abre ${i === 1 ? "mañana" : `el ${DIAS[(ahora.dia + i) % 7].toLowerCase()}`} a las ${d.from}` };
  }
  return { abierto: false, txt: "Cerrado" };
}

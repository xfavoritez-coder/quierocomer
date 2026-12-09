// Campañas › segmentos: qué clientes cumplen los filtros. Usa la misma base unificada de Clientes (cargarBase:
// pedidos del POS, tienda online, WhatsApp, menú digital y loyalty, unidos por correo/teléfono). Solo lectura.
import { cargarBase, estadoDe, itemNames, type Estado, type Grupo, type Origen } from "@/app/api/panel/clientes-v2/datos";

const DIA = 864e5;

export type Filtros = {
  pedidosMin?: number | null; pedidosMax?: number | null;
  ultimoMasDe?: number | null; ultimoMenosDe?: number | null;   // días desde el último pedido
  primeroMenosDe?: number | null;                                // nuevos: primer pedido hace menos de N días
  gastoMin?: number | null; gastoMax?: number | null;
  ticketMin?: number | null;
  topPct?: number | null;                                        // el N% que más gasta
  canales?: Origen[] | null;                                     // pidió o llegó por alguno de estos
  estados?: Estado[] | null;
  plato?: string | null;                                         // pidió este plato alguna vez
  cumpleMes?: boolean | null;                                    // cumple este mes
  loyalty?: boolean | null;                                      // es miembro de loyalty
};

export type ClienteSeg = {
  clave: string; id: string; nombre: string; email: string; telefono: string;
  pedidos: number; gastado: number; ticket: number; ultimo: number | null; primero: number | null;
  plato: string | null; dias: number | null; estado: Estado; cumple: string | null;
};

const num = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** Limpia lo que llega del panel (solo campos conocidos y con el tipo correcto). */
export function limpiarFiltros(raw: unknown): Filtros {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const f: Filtros = {};
  for (const k of ["pedidosMin", "pedidosMax", "ultimoMasDe", "ultimoMenosDe", "primeroMenosDe", "gastoMin", "gastoMax", "ticketMin", "topPct"] as const) {
    const n = num(o[k]); if (n !== null && n >= 0) f[k] = n;
  }
  const ORI: Origen[] = ["menu", "cumple", "tienda", "ws", "pos", "app", "loy", "enc"];
  const EST: Estado[] = ["activo", "nuevo", "riesgo", "perdido"];
  if (Array.isArray(o.canales)) { const c = o.canales.filter((x): x is Origen => ORI.includes(x as Origen)); if (c.length) f.canales = c; }
  if (Array.isArray(o.estados)) { const e = o.estados.filter((x): x is Estado => EST.includes(x as Estado)); if (e.length) f.estados = e; }
  if (typeof o.plato === "string" && o.plato.trim()) f.plato = o.plato.trim().slice(0, 120);
  if (o.cumpleMes === true) f.cumpleMes = true;
  if (o.loyalty === true) f.loyalty = true;
  return f;
}

const normTxt = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

function platoFav(g: Grupo): string | null {
  const c = new Map<string, { n: number; name: string }>();
  for (const p of g.pedidos) for (const it of itemNames(p.items)) {
    const k = normTxt(it.name);
    const x = c.get(k) || c.set(k, { n: 0, name: it.name }).get(k)!;
    x.n += it.qty;
  }
  let best: { n: number; name: string } | null = null;
  for (const x of c.values()) if (!best || x.n > best.n) best = x;
  return best?.name || null;
}

function aCliente(g: Grupo, now: number): ClienteSeg {
  const ult = g.pedidos[0]?.t ?? null;
  const pri = g.pedidos.length ? g.pedidos[g.pedidos.length - 1].t : null;
  const u = Math.max(ult || 0, g.lastSessionAt || 0, g.stampAt || 0, g.registeredAt || 0, g.enrolledAt || 0);
  const gastado = g.pedidos.reduce((s, p) => s + p.net, 0);
  return {
    clave: g.email ? "e:" + g.email : g.phone ? "t:" + g.phone : "i:" + g.id,
    id: g.id, nombre: g.name, email: g.email, telefono: g.phone,
    pedidos: g.pedidos.length, gastado, ticket: g.pedidos.length ? Math.round(gastado / g.pedidos.length) : 0,
    ultimo: ult, primero: pri, plato: platoFav(g), dias: ult ? Math.floor((now - ult) / DIA) : null,
    estado: estadoDe(g, u, now).estado, cumple: g.birthDate,
  };
}

/** Mes (1-12) y día de una fecha de cumpleaños guardada (sin corrimiento por zona horaria). */
export function mesDia(iso: string | null): [number, number] | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? [Number(m[2]), Number(m[3])] : null;
}

/** Fecha de hoy en Chile: [año, mes, día]. */
export function hoyChile(now = new Date()): [number, number, number] {
  const s = now.toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
  const [y, m, d] = s.split("-").map(Number);
  return [y, m, d];
}

export function filtrar(grupos: Grupo[], f: Filtros, now = Date.now()): ClienteSeg[] {
  let cs = grupos.map((g) => ({ g, c: aCliente(g, now) }));
  const [, mesHoy] = hoyChile(new Date(now));
  const plato = f.plato ? normTxt(f.plato) : null;
  cs = cs.filter(({ g, c }) => {
    if (f.pedidosMin != null && c.pedidos < f.pedidosMin) return false;
    if (f.pedidosMax != null && c.pedidos > f.pedidosMax) return false;
    if (f.ultimoMasDe != null && (c.dias == null || c.dias < f.ultimoMasDe)) return false;
    if (f.ultimoMenosDe != null && (c.dias == null || c.dias > f.ultimoMenosDe)) return false;
    if (f.primeroMenosDe != null && (c.primero == null || (now - c.primero) / DIA > f.primeroMenosDe)) return false;
    if (f.gastoMin != null && c.gastado < f.gastoMin) return false;
    if (f.gastoMax != null && c.gastado > f.gastoMax) return false;
    if (f.ticketMin != null && c.ticket < f.ticketMin) return false;
    if (f.canales?.length && !f.canales.some((o) => g.origenes.has(o))) return false;
    if (f.estados?.length && !f.estados.includes(c.estado)) return false;
    if (f.loyalty && !g.memberIds.length) return false;
    if (f.cumpleMes) { const md = mesDia(c.cumple); if (!md || md[0] !== mesHoy) return false; }
    if (plato && !g.pedidos.some((p) => itemNames(p.items).some((it) => normTxt(it.name) === plato))) return false;
    return true;
  });
  let out = cs.map((x) => x.c);
  if (f.topPct != null && f.topPct > 0 && f.topPct < 100) {
    const conPedidos = out.filter((c) => c.pedidos > 0).sort((a, b) => b.gastado - a.gastado);
    out = conPedidos.slice(0, Math.max(1, Math.ceil((conPedidos.length * f.topPct) / 100)));
  }
  return out.sort((a, b) => b.gastado - a.gastado);
}

export async function clientesDe(restaurantId: string, f: Filtros, fresh = false) {
  const base = await cargarBase(restaurantId, fresh);
  return { base, clientes: filtrar(base.grupos, f) };
}

/** Platos más pedidos de la base (para el filtro «Plato que pide»). */
export function platosTop(grupos: Grupo[], n = 60): string[] {
  const c = new Map<string, { n: number; name: string }>();
  for (const g of grupos) for (const p of g.pedidos) for (const it of itemNames(p.items)) {
    const k = normTxt(it.name);
    const x = c.get(k) || c.set(k, { n: 0, name: it.name }).get(k)!;
    x.n += it.qty;
  }
  return [...c.values()].sort((a, b) => b.n - a.n).slice(0, n).map((x) => x.name);
}

/** Segmentos listos (los mismos filtros que arma el panel al tocarlos). */
export const PRESETS: { key: string; nombre: string; desc: string; filtros: Filtros }[] = [
  { key: "mejores", nombre: "Tus mejores clientes", desc: "El 10% que más gasta.", filtros: { topPct: 10 } },
  { key: "riesgo", nombre: "En riesgo", desc: "Pedían seguido y llevan más de 30 días sin volver.", filtros: { pedidosMin: 2, ultimoMasDe: 30, ultimoMenosDe: 120 } },
  { key: "unavez", nombre: "Pidieron una sola vez", desc: "Probaron y no volvieron. Dales una razón.", filtros: { pedidosMin: 1, pedidosMax: 1, ultimoMasDe: 21 } },
  { key: "nuevos", nombre: "Nuevos este mes", desc: "Su primer pedido fue en los últimos 30 días.", filtros: { primeroMenosDe: 30 } },
  { key: "cumple", nombre: "Cumplen este mes", desc: "Tienen su cumpleaños este mes.", filtros: { cumpleMes: true } },
  { key: "todos", nombre: "Todos con correo", desc: "Toda tu base de clientes con correo.", filtros: {} },
];

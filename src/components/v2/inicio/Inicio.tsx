"use client";
// Inicio (diseño nuevo, 004 «Inicio, primer ingreso, login y lanzamiento»).
// Dos modos: cuenta recién creada (primeros pasos + ejemplo) y local con ventas.
// Ventas: reporte existente /api/panel/ecommerce/pos-orders/report (hoy hasta esta hora
// vs el mismo día de la semana pasada hasta la misma hora). Avisos: /api/panel/inicio.
// Período (selector de fechas, dic 2026): ?periodo=ayer|esta-semana|semana-pasada|este-mes|mes-pasado|ultimos-7|ultimos-14|ultimos-30
// o ?periodo=personalizado&desde=&hasta= (hoy no se escribe; los antiguos semana/mes se siguen leyendo).
// Semana pasada y mes pasado se comparan con la semana y el mes anteriores; los últimos N días y un rango a mano,
// con los N días justo antes. Ayer se compara con el mismo día de la semana anterior;
// esta semana (lunes a hoy) con los mismos días de la semana pasada; este mes (día 1 a hoy) con el mes pasado a la misma altura.
import CargaQC from "@/components/v2/CargaQC";
import SelectorFechas, { SF_ATAJOS, sfDias, sfRangoAtajo, sfTexto } from "@/components/v2/SelectorFechas";
import { ValoracionPanel } from "@/components/v2/clientes/Satisfaccion";
import { ValoracionFila, VfStyles } from "@/components/v2/clientes/crm";
import { abrirRecorrido } from "@/components/v2/Recorrido";
import AddressPicker from "@/components/admin/AddressPicker";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Check, MessageCircle, Play, ChevronRight, Store, UtensilsCrossed, Clock, ShoppingBag, ArrowRight, ArrowDown, ArrowUpDown, QrCode, Gift, Bike, Users, TrendingUp } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { supabase } from "@/lib/supabase";
import { Box, Btn, V2Styles, fmt } from "@/components/v2/ui";
import { useVistaSucursal } from "@/components/v2/vistaSucursal";
import { proyectar, sumarProy, corto, type HistDia, type Proy } from "./proyeccion";

type Rep = { productSales: number; ordersCount: number; hourly: { hour: number; sales: number; orders: number }[]; daily?: { day: string; sales: number; orders: number }[]; channels: { name: string; sales: number; orders: number }[]; products: { name: string; qty: number; revenue?: number }[]; productsBy?: Record<string, { name: string; qty: number; revenue?: number }[]>; dineInStats?: { totalOrders: number }; tipsTotal?: number; discountTotal?: number; discountsBy?: { name: string; monto: number; n: number }[] };
// Se marca la primera vez que Inicio termina de cargar en esta pestaña.
let inicioYaCargo = false;
// Inicio al instante (dueño, dic 2026: con 4 sucursales se quedaba en «Cargando…»). Se guarda lo último que se vio en
// este dispositivo y se muestra de inmediato (atenuado) mientras llegan los números nuevos. Las ventas se guardan
// con la fecha del día en la clave: un «Hoy» de ayer nunca se muestra como si fuera de hoy.
const CACHE_MS = 6 * 3600e3;
function leerCache<T>(k: string): T | null {
  try { const o = JSON.parse(localStorage.getItem(k) || "null"); return o && Date.now() - o.t < CACHE_MS ? (o.v as T) : null; } catch { return null; }
}
/** Copa dorada con brillos, para el récord de ventas. */
function Copa() {
  return <svg className="q-rec-c" viewBox="0 0 64 64" aria-hidden>
    <defs>
      <linearGradient id="qcg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#FFE27A" /><stop offset=".45" stopColor="#FEAC01" /><stop offset="1" stopColor="#D97706" /></linearGradient>
      <linearGradient id="qcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#B45309" /><stop offset="1" stopColor="#78350F" /></linearGradient>
    </defs>
    <circle cx="32" cy="32" r="30" fill="#FFF7DF" stroke="#FCD98A" strokeWidth="1.5" />
    <path d="M20 18h-6a1 1 0 0 0-1 1c0 6 3.5 10.5 9 11.5M44 18h6a1 1 0 0 1 1 1c0 6-3.5 10.5-9 11.5" fill="none" stroke="#E59A00" strokeWidth="3" strokeLinecap="round" />
    <path d="M19 14h26v8c0 8.3-5.8 14-13 14s-13-5.7-13-14z" fill="url(#qcg)" />
    <path d="M23 17h4v6c0 4 1.4 6.8 3.5 8.6-4.5-.8-7.5-4.6-7.5-9.6z" fill="#fff" opacity=".45" />
    <path d="M32 19.5l1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" fill="#fff" opacity=".9" />
    <path d="M29 36h6v6h-6z" fill="#E59A00" />
    <rect x="22" y="42" width="20" height="8" rx="2" fill="url(#qcb)" />
    <rect x="26" y="44.5" width="12" height="3" rx="1" fill="#FCD34D" />
    <path className="q-sp" d="M12 8l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2z" fill="#FEAC01" />
    <path className="q-sp q-sp2" d="M53 9l.9 2.2 2.2.9-2.2.9-.9 2.2-.9-2.2-2.2-.9 2.2-.9z" fill="#F59E0B" />
    <path className="q-sp q-sp3" d="M54 44l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z" fill="#FBBF24" />
  </svg>;
}

function guardarCache(k: string, v: unknown) {
  try {
    const pre = k.split(":")[0] + ":";
    for (let i = localStorage.length - 1; i >= 0; i--) { const x = localStorage.key(i); if (x && x.startsWith(pre) && x !== k) { const o = JSON.parse(localStorage.getItem(x) || "null"); if (!o || Date.now() - o.t > CACHE_MS) localStorage.removeItem(x); } }
    localStorage.setItem(k, JSON.stringify({ t: Date.now(), v }));
  } catch { /* sin espacio o modo privado: se carga normal */ }
}
type CacheVentas = { hoy: Rep; ant: Rep | null; antTotal: { ventas: number; pedidos: number; corte: number } | null; porSuc: Suc[] | null };

type Comentario = { id: string; name: string | null; comment: string | null; avg: number | null; at: string; suc?: string };
type Ini = { atencion: { stockBajo: number; resenasMalas: number; pruebaDias: number | null; pagoPendiente: boolean }; pasos: { datos: boolean; productos: boolean; horarios: boolean; pedidoPrueba: boolean }; datosLocal?: { address: string; phone: string; instagram: string; lat?: number | null; lng?: number | null }; conVentas: boolean; bloques?: { ventas: boolean; whatsapp: boolean; carta: boolean }; slug: string | null; dominio?: string | null; comentarios?: Comentario[] };

const TZ = "America/Santiago";
const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
/** Minutos desde medianoche en hora Chile (para comparar «hasta las 16:04»). */
const minCl = () => { const p = new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date()); return (parseInt(p.find((x) => x.type === "hour")?.value || "0", 10) % 24) * 60 + parseInt(p.find((x) => x.type === "minute")?.value || "0", 10); };
const hourCl = () => { const h = parseInt(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "2-digit", hour12: false }).format(new Date()), 10); return h === 24 ? 0 : h; };
// «App» = pedidos desde la app propia del local (ej. Hand Roll), aparte de la tienda web.
const CANAL: Record<string, string> = { Mesa: "Mesas", "Venta rapida": "Venta rápida", "Venta rápida": "Venta rápida", Web: "Tienda online", "Tienda online": "Tienda online", App: "App", "Apps de delivery": "Apps de delivery", Retiro: "Retiro", Delivery: "Delivery manual" }; // «Delivery» = el tomado en el POS (teléfono, WhatsApp o en el local), no la tienda online (dueño, dic 2026)
const diaDe = (ymdStr: string) => new Date(ymdStr + "T12:00:00Z").toLocaleDateString("es-CL", { timeZone: "UTC", weekday: "long" });
const masD = (ymdStr: string, n: number) => { const d = new Date(ymdStr + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
type Periodo = "hoy" | "ayer" | "esta-semana" | "semana-pasada" | "este-mes" | "mes-pasado" | "ultimos-7" | "ultimos-14" | "ultimos-30" | "personalizado";
const CLAVES: Periodo[] = ["hoy", "ayer", "esta-semana", "semana-pasada", "este-mes", "mes-pasado", "ultimos-7", "ultimos-14", "ultimos-30", "personalizado"];
type Cust = { from: string; to: string } | null;
const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
const VACIO: Rep = { productSales: 0, ordersCount: 0, hourly: [], channels: [], products: [] };
const INI_VACIO: Ini = { atencion: { stockBajo: 0, resenasMalas: 0, pruebaDias: null, pagoPendiente: false }, pasos: { datos: false, productos: false, horarios: false, pedidoPrueba: false }, conVentas: true, slug: null };

/** WhatsApp y carta de varias sucursales («Todas»): se suman los números, las series por hora o día y los tops. */
function sumarTop<T extends { name: string }>(ls: T[][], k: keyof T): T[] {
  const m = new Map<string, T>();
  for (const l of ls) for (const x of l) { const y = m.get(x.name); if (y) (y[k] as unknown as number) += Number(x[k]) || 0; else m.set(x.name, { ...x }); }
  return [...m.values()].sort((a, b) => Number(b[k]) - Number(a[k]));
}
function sumarSerie<T extends { k: string }>(ls: T[][], v: keyof T): T[] {
  const m = new Map<string, T>();
  for (const l of ls) for (const x of l) { const y = m.get(x.k); if (y) (y[v] as unknown as number) += Number(x[v]) || 0; else m.set(x.k, { ...x }); }
  return [...m.values()].sort((a, b) => a.k.localeCompare(b.k, "es", { numeric: true }));
}
function sumarWsp(ws: Wsp[]): Wsp | null {
  if (!ws.length) return null;
  if (ws.length === 1) return ws[0];
  const s = (f: (w: Wsp) => { pedidos: number; monto: number } | null) => { const xs = ws.map(f).filter(Boolean) as { pedidos: number; monto: number }[]; if (!xs.length) return null; const pedidos = xs.reduce((n, x) => n + x.pedidos, 0), monto = xs.reduce((n, x) => n + x.monto, 0); return { pedidos, monto, ticket: pedidos ? Math.round(monto / pedidos) : 0 }; };
  return { actual: s((w) => w.actual)!, comparar: s((w) => w.comparar), serie: sumarSerie(ws.map((w) => w.serie), "n"), top: sumarTop(ws.map((w) => w.top), "qty") };
}
function sumarCarta(cs: Carta[]): Carta | null {
  if (!cs.length) return null;
  if (cs.length === 1) return cs[0];
  const s = (xs: CartaK[]): CartaK => {
    const visitas = xs.reduce((n, x) => n + x.visitas, 0);
    return { visitas, visitantes: xs.reduce((n, x) => n + x.visitantes, 0), volvieron: xs.reduce((n, x) => n + x.volvieron, 0),
      platosPorVisita: visitas ? xs.reduce((n, x) => n + (x.platosPorVisita || 0) * x.visitas, 0) / visitas : 0 };
  };
  const comp = cs.map((c) => c.comparar).filter(Boolean) as CartaK[];
  return { actual: { ...s(cs.map((c) => c.actual)), llamadas: cs.reduce((n, c) => n + (c.actual.llamadas || 0), 0) }, comparar: comp.length ? s(comp) : null,
    serie: sumarSerie(cs.map((c) => c.serie), "visitas"), top: sumarTop(cs.map((c) => c.top), "visitas") };
}

/** Suma los reportes de varias sucursales (vista «Todas»), como el POS en «todas». */
function sumar(reps: Rep[]): Rep {
  const horas = new Map<number, { hour: number; sales: number; orders: number }>();
  const dias = new Map<string, { day: string; sales: number; orders: number }>();
  const canales = new Map<string, { name: string; sales: number; orders: number }>();
  const platos = new Map<string, { name: string; qty: number; revenue: number }>();
  const porCanal = new Map<string, Map<string, { name: string; qty: number; revenue: number }>>();
  let mesas = 0;
  const descs = new Map<string, { name: string; monto: number; n: number }>();
  for (const r of reps) {
    for (const d of r.discountsBy || []) { const x = descs.get(d.name) || { name: d.name, monto: 0, n: 0 }; x.monto += d.monto; x.n += d.n; descs.set(d.name, x); }
    for (const [k, ps] of Object.entries(r.productsBy || {})) {
      const m = porCanal.get(k) || new Map(); porCanal.set(k, m);
      for (const p of ps) { const x = m.get(p.name) || { name: p.name, qty: 0, revenue: 0 }; x.qty += p.qty || 0; x.revenue += p.revenue || 0; m.set(p.name, x); }
    }
    for (const d of r.daily || []) { const x = dias.get(d.day) || { day: d.day, sales: 0, orders: 0 }; x.sales += d.sales || 0; x.orders += d.orders || 0; dias.set(d.day, x); }
    for (const h of r.hourly || []) { const x = horas.get(h.hour) || { hour: h.hour, sales: 0, orders: 0 }; x.sales += h.sales || 0; x.orders += h.orders || 0; horas.set(h.hour, x); }
    for (const c of r.channels || []) { const x = canales.get(c.name) || { name: c.name, sales: 0, orders: 0 }; x.sales += c.sales || 0; x.orders += c.orders || 0; canales.set(c.name, x); }
    for (const p of r.products || []) { const x = platos.get(p.name) || { name: p.name, qty: 0, revenue: 0 }; x.qty += p.qty || 0; x.revenue += p.revenue || 0; platos.set(p.name, x); }
    mesas += r.dineInStats?.totalOrders || 0;
  }
  return {
    productSales: reps.reduce((n, r) => n + (r.productSales || 0), 0), tipsTotal: reps.reduce((n, r) => n + (r.tipsTotal || 0), 0), discountTotal: reps.reduce((n, r) => n + (r.discountTotal || 0), 0), ordersCount: reps.reduce((n, r) => n + (r.ordersCount || 0), 0),
    hourly: [...horas.values()], daily: [...dias.values()].sort((a, b) => a.day.localeCompare(b.day)), channels: [...canales.values()], products: [...platos.values()].sort((a, b) => b.qty - a.qty),
    productsBy: Object.fromEntries([...porCanal.entries()].map(([k, m]) => [k, [...m.values()]])), dineInStats: { totalOrders: mesas },
    discountsBy: [...descs.values()].sort((a, b) => b.monto - a.monto),
  };
}
type Suc = { id: string; ventas: number; pedidos: number; antes: number | null; /** venta de cada día del período (proyección) */ dias?: Record<string, number> };
// Bloques por canal (dic 2026): pedidos por WhatsApp (/api/panel/inicio/whatsapp) y carta digital
// (/api/panel/menu-digital/reportes?que=resumen). Solo lectura.
type Loy = { activo: boolean; miembros: number; nuevos: number; sellos: number; canjes: number; locales: number };
type Wsp = { actual: { pedidos: number; monto: number; ticket: number }; comparar: { pedidos: number; monto: number; ticket: number } | null; serie: { k: string; n: number }[]; top: { name: string; qty: number }[] };
type CartaK = { visitantes: number; visitas: number; platosPorVisita: number; volvieron: number };
type Carta = { actual: CartaK & { llamadas: number }; comparar: CartaK | null; serie: { k: string; visitas: number }[]; top: { name: string; visitas: number }[] };
/** Rango del período y su comparación (días completos). «Hoy» no se compara: el día va en curso. */
function rangoDe(periodo: Periodo, cust?: Cust) {
  const t = ymd(new Date());
  const lun = masD(t, -((new Date(t + "T12:00:00Z").getUTCDay() + 6) % 7));
  const [yA, mA, dA] = t.split("-").map(Number);
  const pM = mA === 1 ? 12 : mA - 1, pY = mA === 1 ? yA - 1 : yA, pMes = `${pY}-${String(pM).padStart(2, "0")}`;
  const ult = new Date(Date.UTC(pY, pM, 0)).getUTCDate();
  if (periodo === "hoy") return { from: t, to: t, cf: null, ct: null };
  if (periodo === "ayer") return { from: masD(t, -1), to: masD(t, -1), cf: masD(t, -8), ct: masD(t, -8) };
  if (periodo === "esta-semana") return { from: lun, to: t, cf: masD(lun, -7), ct: masD(t, -7) };
  if (periodo === "este-mes") return { from: `${t.slice(0, 7)}-01`, to: t, cf: `${pMes}-01`, ct: `${pMes}-${String(Math.min(dA, ult)).padStart(2, "0")}` };
  if (periodo === "semana-pasada") return { from: masD(lun, -7), to: masD(lun, -1), cf: masD(lun, -14), ct: masD(lun, -8) };
  if (periodo === "mes-pasado") {
    const ini = `${pMes}-01`, fin = `${pMes}-${String(ult).padStart(2, "0")}`;
    const ppM = pM === 1 ? 12 : pM - 1, ppY = pM === 1 ? pY - 1 : pY;
    return { from: ini, to: fin, cf: `${ppY}-${String(ppM).padStart(2, "0")}-01`, ct: masD(ini, -1) };
  }
  // Últimos N días y rango a mano: se comparan con los mismos N días justo antes.
  const r = (periodo === "personalizado" && cust ? cust : sfRangoAtajo(periodo, t)) || { from: t, to: t };
  const n = sfDias(r.from, r.to);
  return { from: r.from, to: r.to, cf: masD(r.from, -n), ct: masD(r.from, -1) };
}
const DIAS_C = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
/** Barras simples por día (o por hora si es un solo día), con el máximo en ámbar fuerte. */
function Serie({ pts }: { pts: { k: string; v: number }[] }) {
  const m = Math.max(1, ...pts.map((p) => p.v));
  const hora = pts.length === 24;
  const et = (k: string) => (hora ? `${k}h` : pts.length <= 7 ? DIAS_C[new Date(k + "T12:00:00Z").getUTCDay()] : String(Number(k.slice(8))));
  const imax = pts.reduce((b, p, i) => (p.v > pts[b].v ? i : b), 0);
  // Rangos largos (calendario): menos etiquetas para que no se amontonen.
  const cada = hora ? 3 : pts.length > 90 ? 30 : pts.length > 31 ? 7 : pts.length > 16 ? 3 : 1;
  return (
    <div className="q-sr">
      <div className="q-srb">{pts.map((p, i) => <div key={p.k} title={`${et(p.k)}: ${p.v}`}><i className={i === imax && p.v > 0 ? "mx" : undefined} style={{ height: `${Math.max(2, (p.v / m) * 100)}%` }} /></div>)}</div>
      <div className="q-srx">{pts.map((p, i) => <span key={p.k}>{i % cada === 0 ? et(p.k) : ""}</span>)}</div>
    </div>
  );
}

// cmp = valor absoluto con el que se compara (monto/cantidad del período pasado), en pequeño junto al %.
// inverso: subir es malo (ej. descuentos dados) → el ▲ va en rojo.
/** A cuántos se les dio el descuento: personas (cupones), mesas o pedidos. */
function unidadDesc(nombre: string, n: number) {
  const u = /cup[oó]n/i.test(nombre) ? ["persona", "personas"] : /^mesa/i.test(nombre) ? ["mesa", "mesas"] : ["pedido", "pedidos"];
  return n === 1 ? u[0] : u[1];
}

function Delta({ v, unit = "%", vs, vsc, cmp, inverso, sd }: { v: number | null; unit?: string; vs?: string; vsc?: string; cmp?: string; inverso?: boolean; sd?: string }) {
  if (v === null) return <em className="q-kd">Sin datos {sd || "de la semana pasada"}</em>;
  const up = v >= 0;
  return <em className={`q-kd ${up !== !!inverso ? "q-up" : "q-dn"}`}><span className="q-kdn">{up ? "▲" : "▼"} {Math.abs(v)}{unit}</span>{cmp && <span className="q-kdc"> · {cmp}</span>}{vs && <span className="q-kdv"> {vs}</span>}{(vsc || vs) && <span className="q-kdvc"> vs {vsc || vs}</span>}</em>;
}

function Kpis({ items }: { items: { label: string; value: React.ReactNode; d: React.ReactNode; c: string; x?: React.ReactNode }[] }) {
  // Con 5 tarjetas el primero (ventas) va más ancho, para que ninguna quede sola en una fila.
  return <div className={`q-kc${items.length === 5 ? " q-kc5" : ""}`}>{items.map((k) => <div key={k.label} className="q-k" style={{ ["--c" as string]: k.c }}><small>{k.label}</small><b>{k.value}</b>{k.d}{k.x}</div>)}</div>;
}

/** Curva suave del período (área + comparación punteada). Sin datos suficientes, nada.
 *  Con proyección (p): la línea sigue punteada desde el último punto real, con una banda suave (± banda) y el
 *  total proyectado en una etiqueta al final. */
type Curva = { a: (number | null)[]; b: (number | null)[] | null; p?: (number | null)[] | null; banda?: number; fin?: string };
function CurvaKh({ a, b, p, banda = 0, fin }: Curva) {
  const W = 400, H = 100, pad = 8;
  const fi = p ? p.findIndex((v) => v != null) : -1;
  const conP = !!p && fi >= 0;
  const vals = [...a, ...(b || []), ...(conP ? p!.map((v, i) => (v == null ? null : v * (1 + (i > fi ? banda : 0)))) : [])].filter((v): v is number => v != null);
  const n = Math.max(a.length, b?.length || 0, conP ? p!.length : 0);
  if (n < 2 || !vals.some((v) => v > 0)) return <div className="q-kh-cv q-kh-cv0" />;
  const mx = Math.max(1, ...vals) * 1.08, st = W / (n - 1);
  const Y = (v: number) => H - pad - (v / mx) * (H - pad * 2);
  const pts = (s: (number | null)[], k: (v: number, i: number) => number = (v) => v) => s.map((v, i) => (v == null ? null : [i * st, Y(k(v, i))] as [number, number])).filter((x): x is [number, number] => !!x);
  const path = (p: [number, number][]) => p.reduce((d, [x1, y1], i) => {
    if (!i) return `M${x1},${y1}`;
    const [x0, y0] = p[i - 1], cx = (x0 + x1) / 2;
    return `${d} C${cx},${y0} ${cx},${y1} ${x1},${y1}`;
  }, "");
  const pa = pts(a), pb = b ? pts(b) : [];
  const svg = (extra: React.ReactNode) => (
    <svg className="q-kh-cv" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      <defs><linearGradient id="qkhg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#E9A23B" stopOpacity=".28" /><stop offset="1" stopColor="#E9A23B" stopOpacity="0" /></linearGradient></defs>
      {pb.length > 1 && <path d={path(pb)} fill="none" stroke="#D6D3D1" strokeWidth="2" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
      {extra}
      {pa.length > 1 && <path d={`${path(pa)} L${pa[pa.length - 1][0]},${H} L0,${H} Z`} fill="url(#qkhg)" />}
      {pa.length > 1 && <path d={path(pa)} fill="none" stroke="#E9A23B" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
  const pp = conP ? pts(p!) : [];
  if (pp.length < 2) return svg(null);
  const up = pts(p!, (v, i) => v * (1 + (i > fi ? banda : 0))), dn = pts(p!, (v, i) => v * (1 - (i > fi ? banda : 0)));
  const bandaD = `${path(up)} L${[...dn].reverse().map(([x, y]) => `${x},${y}`).join(" L")} Z`;
  const [hx, hy] = pa.length ? pa[pa.length - 1] : pp[0];
  const ey = pp[pp.length - 1][1];
  return (
    <div className="q-kh-cw">
      {svg(<>
        {banda > 0 && <path d={bandaD} fill="#F0B03A" fillOpacity=".1" />}
        <line x1={hx} x2={hx} y1="4" y2={H} stroke="#E7DCC4" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
        <path d={path(pp)} fill="none" stroke="#E2A53B" strokeWidth="2.4" strokeDasharray="2 6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </>)}
      <span className="q-pj-hoy" style={{ left: `${(hx / W) * 100}%`, top: `${(hy / H) * 100}%` }} />
      {fin && <span className="q-pj-fin" style={{ top: `${(ey / H) * 100}%`, transform: ey / H < 0.3 ? "translateY(30%)" : undefined }}>{fin}</span>}
    </div>
  );
}

type KhTab = "ventas" | "pedidos" | "ticket" | "descuentos" | "proyeccion";
/** Inicio (dueño, dic 2026, opción A): una tarjeta con pestañas como «Ingresos» del admin. Número grande de la
 *  pestaña elegida con su comparación, las otras métricas en mini tarjetas y la curva del período. */
function KpiHero({ eb, tabs, curvas, desc, pj }: {
  eb: string;
  /** Proyección de ventas: la frase (al lado del gráfico en computador, bajo la comparación en celular) y la lista por sucursal. */
  pj?: { linea: React.ReactNode; lista: React.ReactNode | null; cel: React.ReactNode } | null;
  tabs: Record<Exclude<KhTab, "proyeccion">, { label: string; corto: string; value: string; d: React.ReactNode; mini: React.ReactNode; color: string }>
    & { proyeccion?: { label: string; corto: string; value: string; d: React.ReactNode; mini: React.ReactNode; color: string } };
  curvas: Partial<Record<KhTab, Curva>>;
  desc: React.ReactNode;
}) {
  // Proyección en su propia pestaña (dueño, dic 2026): en «Ventas» se confundía el cierre estimado con lo vendido.
  // Solo se ve si uno la toca; «Ventas» queda como antes, sin estimados.
  const [tabSel, setTab] = useState<KhTab>("ventas");
  const base: Exclude<KhTab, "proyeccion">[] = ["ventas", "pedidos", "ticket", "descuentos"];
  const orden: KhTab[] = pj && tabs.proyeccion ? [...base, "proyeccion"] : base;
  const tab: KhTab = tabSel === "proyeccion" && !(pj && tabs.proyeccion) ? "ventas" : tabSel;
  const t = tab === "proyeccion" ? tabs.proyeccion! : tabs[tab];
  const cv = curvas[tab];
  const vp = tab === "proyeccion" && pj ? pj : null;
  const curva = cv ? <CurvaKh a={cv.a} b={cv.b} p={vp ? cv.p : null} banda={cv.banda} fin={cv.fin} /> : null;
  return (
    <div className={`q-kh${cv ? "" : " q-kh-sc"}`}>
      <div className="q-kh-tb" role="tablist">
        {orden.map((k) => { const x = k === "proyeccion" ? tabs.proyeccion! : tabs[k]; return <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}><span className="q-kh-l">{x.label}</span><span className="q-kh-c">{x.corto}</span></button>; })}
      </div>
      <div className="q-kh-iz">
        <span className="q-kh-eb">{eb}</span>
        <b className="q-kh-n"><NumVivo key={tab} v={t.value} /></b><div className="q-kh-d">{t.d}</div>
        {tab === "descuentos" ? <div className="q-kh-ds">{desc}</div> : null}
        <div className="q-kh-mi">
          {base.filter((k) => k !== tab).slice(0, 3).map((k) => (
            <button key={k} type="button" onClick={() => setTab(k)}>
              <small><i style={{ background: tabs[k].color }} /><span className="q-kh-l">{k === "ticket" ? "Ticket prom." : tabs[k].label}</span><span className="q-kh-c">{tabs[k].corto}</span></small>
              <b><NumVivo v={tabs[k].value} /></b>{tabs[k].mini}
            </button>
          ))}
        </div>
        {vp?.lista}
      </div>
      {cv ? <div className={`q-kh-de${vp ? " q-pj-col" : ""}`}>{vp ? <><div className="q-pj-d">{vp.linea}</div><div className="q-pj-de">{curva}</div></> : curva}</div> : null}
    </div>
  );
}

function HourChart({ today, last, dia, nowH }: { today: number[]; last: number[]; dia: string; nowH: number | null }) {
  const hours = useMemo(() => {
    const has = (h: number) => today[h] > 0 || last[h] > 0;
    let a = 11, b = Math.max(nowH ?? 22, 15);
    for (let h = 0; h < 24; h++) if (has(h)) { a = Math.min(a, h); b = Math.max(b, h); }
    return Array.from({ length: b - a + 1 }, (_, i) => a + i);
  }, [today, last, nowH]);
  const max = Math.max(1, ...hours.map((h) => Math.max(today[h], last[h])));
  const { top, ticks } = ejeY(max);
  return (
    <div className="q-bch" role="img" aria-label="Ventas por hora de hoy">
      <div className="q-bgrid">{ticks.map((t) => <div key={t} style={{ bottom: `${(t / top) * 100}%` }}><span>{montoEje(t)}</span></div>)}</div>
      <div className="q-bcols" style={{ gridTemplateColumns: `repeat(${hours.length},1fr)` }}>
        {hours.map((h, i) => (
          <div key={h} className="q-bcol" tabIndex={today[h] || last[h] ? 0 : -1}>
            {(today[h] > 0 || last[h] > 0) && <div className={`q-btip${borde(i, hours.length)}`}><b>{h}:00 · {fmt(today[h])}</b><br />{dia} {fmt(last[h])}</div>}
            {today[h] > 0 ? <i style={{ height: `${(today[h] / top) * 100}%` }} /> : <span className="q-bnd">·</span>}
            <em>{h}{h === nowH && <><br /><b>ahora</b></>}</em>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Eje Y con números redondos y a lo más ~6 líneas, sea cual sea el monto (dic 2026: con un mes salían 23 líneas). */
function ejeY(max: number) {
  const bruto = max / 5;
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, bruto))));
  const step = Math.max(10000, [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= bruto) || 10 * p);
  const top = Math.max(step, Math.ceil(max / step) * step);
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step).reverse() };
}
/** El cuadro de detalle de las primeras y últimas barras se ancla al borde, para que no quede cortado. */
const borde = (i: number, n: number) => { const k = n > 6 ? 2 : 1; return n > 1 && i < k ? " l" : n > 1 && i >= n - k ? " r" : ""; };

/** Etiqueta del eje de montos: $2M, $1,5M, $500 mil, 0. */
function montoEje(t: number) {
  if (!t) return "0";
  if (t >= 1_000_000) return `$${(t / 1_000_000).toLocaleString("es-CL", { maximumFractionDigits: 2 })}M`;
  if (t >= 1000) return `$${Math.round(t / 1000).toLocaleString("es-CL")} mil`;
  return `$${t.toLocaleString("es-CL")}`;
}

/** Ventas por día («Esta semana» / «Este mes»): cada barra es un día; el detalle lo compara con el mismo día del período anterior. */
function DayChart({ dias, actual, antes, cmp }: { dias: { k: string; c: string | null }[]; actual: Record<string, number>; antes: Record<string, number>; cmp: string }) {
  const semana = dias.length <= 7;
  const max = Math.max(1, ...dias.map((d) => Math.max(actual[d.k] || 0, d.c ? antes[d.c] || 0 : 0)));
  const { top, ticks } = ejeY(max);
  const hoyK = ymd(new Date());
  const et = (k: string) => (semana ? DIAS_C[new Date(k + "T12:00:00Z").getUTCDay()] : String(Number(k.slice(8))));
  const largo = (k: string) => new Date(k + "T12:00:00Z").toLocaleDateString("es-CL", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
  const cada = dias.length > 16 ? 3 : 1;
  return (
    <div className="q-bch" role="img" aria-label="Ventas por día">
      <div className="q-bgrid">{ticks.map((t) => <div key={t} style={{ bottom: `${(t / top) * 100}%` }}><span>{montoEje(t)}</span></div>)}</div>
      <div className="q-bcols" style={{ gridTemplateColumns: `repeat(${dias.length},1fr)` }}>
        {dias.map((d, i) => {
          const v = actual[d.k] || 0, a = d.c ? antes[d.c] || 0 : 0;
          return (
            <div key={d.k} className="q-bcol" tabIndex={v || a ? 0 : -1}>
              {(v > 0 || a > 0) && <div className={`q-btip${borde(i, dias.length)}`}><b>{largo(d.k)} · {fmt(v)}</b>{d.c && <><br />{cmp} ({largo(d.c)}) {fmt(a)}</>}</div>}
              {v > 0 ? <i style={{ height: `${(v / top) * 100}%` }} /> : <span className="q-bnd">·</span>}
              <em>{i % cada === 0 || d.k === hoyK ? et(d.k) : ""}{d.k === hoyK && <><br /><b>hoy</b></>}</em>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Bars({ rows }: { rows: [string, number][] }) {
  const m = Math.max(1, ...rows.map((r) => r[1]));
  return <div className="q-chb">{rows.map(([n, v]) => <div key={n}><span>{n}</span><span className="q-tr"><i style={{ width: `${(v / m) * 100}%` }} /></span><span className="q-v">{fmt(v)}</span></div>)}</div>;
}
/** Número que sube (o baja) contando cuando cambia, como un marcador (dueño, dic 2026: «ver en vivo cómo sube»).
 *  Recibe el texto ya formateado («$535.440», «48 min», «15») y anima solo la parte numérica. La primera vez se
 *  muestra tal cual; con «reducir movimiento» activado en el equipo, cambia sin animación. */
function NumVivo({ v }: { v: string }) {
  const m = /^(\D*?)(\d{1,3}(?:\.\d{3})+|\d+)(\D*)$/.exec(v);
  const n = m ? Number(m[2].replace(/\./g, "")) : null;
  const [vis, setVis] = useState(n);
  const prev = useRef(n);
  useEffect(() => {
    if (n == null) return;
    const de = prev.current; prev.current = n;
    const quieto = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (de == null || de === n || quieto) { setVis(n); return; }
    let raf = 0; const t0 = performance.now(), dur = Math.min(650, 380 + Math.abs(n - de) / 500); // rápido (dueño, dic 2026)
    const paso = (t: number) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      setVis(Math.round(de + (n - de) * e));
      if (k < 1) raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [n]);
  if (!m || n == null) return <>{v}</>;
  const x = vis ?? n, conPunto = m[2].includes(".") || x < 1000;
  return <span className="q-nv">{m[1]}{conPunto ? x.toLocaleString("es-CL") : String(x)}{m[3]}</span>;
}

function Top({ rows }: { rows: [string, number][] }) {
  return <>{rows.map(([n, q], i) => <div key={n} className="q-tp"><span className="q-n">{i + 1}</span><span className="q-tn">{n}</span><b>{q}</b></div>)}</>;
}

/** Lo más vendido: unidades y monto por producto, ordenable por cualquiera de las dos (dueño, dic 2026). */
/** Lo más vendido, con una pestaña por canal cuando vende por más de uno (Todo · Mesas · Tienda online · Retiro…). */
function TopVentas({ titulo, rows, porCanal }: { titulo: string; rows: { name: string; qty: number; revenue?: number }[]; porCanal?: Record<string, { name: string; qty: number; revenue?: number }[]> }) {
  const [por, setPor] = useState<"qty" | "monto">("qty");
  const [canal, setCanal] = useState("");
  const canales = Object.entries(porCanal || {}).filter(([, ps]) => ps.length)
    .map(([k, ps]) => ({ k, l: CANAL[k] || k, total: ps.reduce((n, p) => n + (p.revenue || 0), 0) })).sort((a, b) => b.total - a.total);
  const activo = canales.some((c) => c.k === canal) ? canal : "";
  const lista = activo ? porCanal![activo] : rows;
  const v = (x: { qty: number; revenue?: number }) => (por === "qty" ? x.qty : x.revenue || 0);
  const fs = [...lista].sort((a, b) => v(b) - v(a) || b.qty - a.qty).slice(0, 5);
  const max = Math.max(1, ...fs.map(v));
  const Col = ({ k, l }: { k: "qty" | "monto"; l: string }) => (
    <button type="button" className={por === k ? "on" : ""} aria-pressed={por === k} onClick={() => setPor(k)} title={`Ordenar por ${l.toLowerCase()}`}>{l}{por === k ? <ArrowDown /> : <ArrowUpDown />}</button>
  );
  return (
    <>
    {/* Título a la izquierda y los canales arriba a la derecha (dueño, dic 2026). */}
    <div className="q-tv-top">
      <div className="q-eb">{titulo}</div>
      {canales.length > 1 && (
        <div className="q-tv-tabs" role="tablist" aria-label="Canal">
          {[{ k: "", l: "Todo" }, ...canales].map((c) => <button key={c.k || "todo"} type="button" role="tab" aria-selected={activo === c.k} className={activo === c.k ? "on" : ""} onClick={() => setCanal(c.k)}>{c.l}</button>)}
        </div>
      )}
    </div>
    <div className="q-tv">
      <div className="q-tv-h"><span /><Col k="qty" l="Unidades" /><Col k="monto" l="Monto" /></div>
      {fs.map((x) => (
        <div key={x.name} className="q-tv-r">
          <span className="q-tv-n"><span>{x.name}</span></span>
          <span className={`q-tv-c${por === "qty" ? " on" : ""}`}>{x.qty.toLocaleString("es-CL")}</span>
          <span className={`q-tv-c${por === "monto" ? " on" : ""}`}>{fmt(x.revenue || 0)}</span>
          {/* Barra bajo la fila completa: nombre y cifras quedan en la misma línea (dueño, dic 2026). */}
          <i className="q-tv-b"><b style={{ width: `${(v(x) / max) * 100}%` }} /></i>
        </div>
      ))}
    </div>
    </>
  );
}

/** Carta digital › Los platos más vistos (dueño, dic 2026): igual que «Lo más vendido», con vistas, vendidos y monto,
 *  ordenable por cualquiera. Lo vendido sale de las ventas del mismo período (se cruza por nombre del plato). */
function TopVistos({ titulo, vistos, ventas }: { titulo: string; vistos: { name: string; visitas: number }[]; ventas: { name: string; qty: number; revenue?: number }[] }) {
  type K = "vistas" | "qty" | "monto";
  const [por, setPor] = useState<K>("vistas");
  const nk = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  const vend = new Map<string, { qty: number; revenue: number }>();
  for (const p of ventas) { const k = nk(p.name); const x = vend.get(k) || { qty: 0, revenue: 0 }; x.qty += p.qty || 0; x.revenue += p.revenue || 0; vend.set(k, x); }
  const filas = vistos.map((x) => ({ name: x.name, vistas: x.visitas, qty: vend.get(nk(x.name))?.qty || 0, monto: vend.get(nk(x.name))?.revenue || 0 }));
  const fs = [...filas].sort((a, b) => b[por] - a[por] || b.vistas - a.vistas).slice(0, 5);
  const max = Math.max(1, ...fs.map((x) => x[por]));
  const conVentas = ventas.length > 0;
  const Col = ({ k, l }: { k: K; l: string }) => (
    <button type="button" className={por === k ? "on" : ""} aria-pressed={por === k} onClick={() => setPor(k)} title={`Ordenar por ${l.toLowerCase()}`}>{l}{por === k ? <ArrowDown /> : <ArrowUpDown />}</button>
  );
  const cols = conVentas ? "minmax(0,1fr) 58px 72px 88px" : "minmax(0,1fr) 72px";
  return (
    <>
      <div className="q-tv-top"><div className="q-eb">{titulo}</div></div>
      <div className="q-tv">
        <div className="q-tv-h" style={{ gridTemplateColumns: cols }}><span /><Col k="vistas" l="Vistas" />{conVentas && <><Col k="qty" l="Vendidos" /><Col k="monto" l="Monto" /></>}</div>
        {fs.map((x) => (
          <div key={x.name} className="q-tv-r" style={{ gridTemplateColumns: cols }}>
            <span className="q-tv-n"><span>{x.name}</span></span>
            <span className={`q-tv-c${por === "vistas" ? " on" : ""}`}>{x.vistas.toLocaleString("es-CL")}</span>
            {conVentas && <>
              <span className={`q-tv-c${por === "qty" ? " on" : ""}`}>{x.qty ? x.qty.toLocaleString("es-CL") : "—"}</span>
              <span className={`q-tv-c${por === "monto" ? " on" : ""}`}>{x.monto ? fmt(x.monto) : "—"}</span>
            </>}
            <i className="q-tv-b"><b style={{ width: `${(x[por] / max) * 100}%` }} /></i>
          </div>
        ))}
      </div>
    </>
  );
}

const PASOS = [
  { k: "datos", t: "Datos de tu restaurante", s: "Dirección, teléfono e Instagram.", min: "2 min", href: "/panel/configuracion/general" },
  { k: "productos", t: "Cambia los productos de ejemplo por los tuyos", s: "Sube tu carta o edítala aquí mismo.", min: "10 min", href: "/panel/menus" },
  { k: "horarios", t: "Define tus horarios", s: "Cuándo abres y cuándo recibes pedidos.", min: "2 min", href: "/panel/configuracion/horarios" },
] as const;
// «Haz un pedido de prueba» salió (dueño, dic 2026). Datos del local: se completan en un modal (?datos=1).
function avance(ini: Ini) { const done = PASOS.filter((p) => ini.pasos[p.k]).length; return { done, total: PASOS.length, pc: Math.round((done / PASOS.length) * 100) }; }
const ICONO_PASO = { datos: Store, productos: UtensilsCrossed, horarios: Clock } as const;
const BOTON_PASO = { datos: "Completar datos", productos: "Subir mi carta", horarios: "Definir horarios" } as const;
export function Pasos({ ini, onDatos }: { ini: Ini; onDatos?: () => void }) {
  const { done, total } = avance(ini);
  const nx = PASOS.findIndex((p) => !ini.pasos[p.k]);
  const sig = nx >= 0 ? PASOS[nx] : null;
  const SigIc = sig ? ICONO_PASO[sig.k] : Check;
  return (
    <div className="q-pa">
      <div className="q-pa-h">
        <div><b>Primeros pasos</b><small>{done === total ? "¡Todo listo para vender!" : `${done} de ${total} listos · te quedan unos ${PASOS.filter((p) => !ini.pasos[p.k]).reduce((a, p) => a + parseInt(p.min), 0)} min`}</small></div>
        <div className="q-pa-bar" aria-hidden="true">{PASOS.map((p) => <i key={p.k} className={ini.pasos[p.k] ? "on" : ""} />)}</div>
      </div>
      {sig && (
        <a className="q-pa-sig" href={sig.href} onClick={(e) => { if (sig.k === "datos" && onDatos) { e.preventDefault(); onDatos(); } }}>
          <span className="q-pa-sig-ic"><SigIc /></span>
          <span className="q-pa-sig-t"><em>Paso {nx + 1} · siguiente</em><b>{sig.t}</b><small>{sig.s}</small></span>
          <span className="q-pa-sig-b">{BOTON_PASO[sig.k]}<ArrowRight /></span>
        </a>
      )}
      <div className="q-pa-l">
        {PASOS.map((p, i) => {
          if (i === nx) return null;
          const ok = ini.pasos[p.k];
          const Ic = ICONO_PASO[p.k];
          return (
            <a key={p.k} href={p.href} className={`q-pa-r${ok ? " ok" : ""}`} onClick={(e) => { if (p.k === "datos" && onDatos) { e.preventDefault(); onDatos(); } }}>
              <span className="q-pa-ic">{ok ? <Check /> : <Ic />}</span>
              <span className="q-pa-t"><b>{p.t}</b><small>{p.s} · {p.min}</small></span>
              <ChevronRight className="q-pa-ch" />
            </a>
          );
        })}
      </div>
    </div>
  );
}

// Modal rápido: pide solo lo que falta (dirección, teléfono, Instagram) y lo guarda sin salir del Inicio.
function DatosLocal({ rid, inicial, onClose, onSaved }: { rid: string; inicial?: { address: string; phone: string; instagram: string; lat?: number | null; lng?: number | null }; onClose: () => void; onSaved: (d: { address: string; phone: string; instagram: string; lat: number | null; lng: number | null }) => void }) {
  const [d, setD] = useState({ address: inicial?.address || "", phone: inicial?.phone || "", instagram: inicial?.instagram || "" });
  // Ubicación (lat/lng) de la dirección elegida en la lista de Google, como en la tienda online.
  const [geo, setGeo] = useState<{ lat: number | null; lng: number | null }>({ lat: inicial?.lat ?? null, lng: inicial?.lng ?? null });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  // La dirección falta si no está o si no tiene ubicación en el mapa (lat/lng).
  const faltaCampo = (k: "address" | "phone" | "instagram") => !(inicial?.[k] || "").trim() || (k === "address" && inicial?.lat == null);
  const campos: [keyof typeof d, string, string, string][] = [
    ["address", "Dirección", "Ej: Av. Italia 1234, Providencia", "Para que tus clientes sepan dónde estás."],
    ["phone", "Teléfono", "Ej: 9 1234 5678", "Para que te llamen o escriban."],
    ["instagram", "Instagram", "@tulocal", "Opcional. Aparece en tu carta y página de links."],
  ];
  const guardar = async () => {
    if (!d.address.trim() || !d.phone.trim()) { setError("Completa la dirección y el teléfono."); return; }
    if (geo.lat == null || geo.lng == null) { setError("Elige tu dirección de la lista para ubicarla en el mapa."); return; }
    setGuardando(true); setError(null);
    const r = await fetch(`/api/admin/locales/${rid}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: d.address.trim(), lat: geo.lat, lng: geo.lng, phone: d.phone.trim(), instagram: d.instagram.trim().replace(/^@/, "") || null }) }).catch(() => null);
    setGuardando(false);
    if (!r?.ok) { setError("No se pudo guardar. Intenta de nuevo."); return; }
    onSaved({ address: d.address.trim(), phone: d.phone.trim(), instagram: d.instagram.trim(), lat: geo.lat, lng: geo.lng });
  };
  const faltan = campos.filter(([k]) => k !== "instagram" && faltaCampo(k)).map(([, l]) => l.toLowerCase());
  return (
    <div className="q-dm-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="q-dm" role="dialog" aria-modal="true" aria-labelledby="q-dm-t">
        <span className="q-dm-ic"><Store /></span>
        <h3 id="q-dm-t">Datos de tu restaurante</h3>
        <p>{faltan.length ? `Te falta ${faltan.join(" y ")}. Complétalo aquí y listo.` : "Revisa que todo esté bien."}</p>
        {campos.map(([k, l, ph, hint]) => {
          const falta = k !== "instagram" && faltaCampo(k);
          return (
            <div key={k} className={`q-dm-f${falta ? " falta" : ""}`}>
              <span>{l}{falta && <em>Falta</em>}</span>
              {k === "address"
                ? <div className="q-dm-ad"><AddressPicker mapa={false} address={d.address} lat={geo.lat} lng={geo.lng} autoFocus={falta} onChange={(a, la, ln) => { setD((x) => ({ ...x, address: a })); setGeo({ lat: la, lng: ln }); setError(null); }} /></div>
                : <input value={d[k]} placeholder={ph} onChange={(e) => { setD({ ...d, [k]: e.target.value }); setError(null); }} autoFocus={falta && k === campos.find(([x]) => x !== "instagram" && faltaCampo(x))?.[0]} />}
              {k !== "address" && <small>{hint}</small>}
            </div>
          );
        })}
        {error && <p className="q-dm-err">{error}</p>}
        <div className="q-dm-a"><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" disabled={guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar"}</Btn></div>
      </div>
    </div>
  );
}

export default function InicioV2() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId;
  const rest = session?.restaurants?.find((r) => r.id === rid);
  // «Todas las sucursales» o «Todas · {marca}» (arriba en el menú): Inicio suma esas sucursales y muestra cada una abajo.
  const vista = useVistaSucursal();
  const ids = vista.tipo !== "una" && vista.ids.length > 1 ? vista.ids : null;
  const idsKey = ids?.join(",") || "";
  const clave = idsKey || rid || undefined;
  const [porSuc, setPorSuc] = useState<Suc[] | null>(null);
  const [hoy, setHoy] = useState<Rep | null>(null);
  const [ant, setAnt] = useState<Rep | null>(null);
  // Período comparado COMPLETO (cómo cerró), solo cuando el actual está en curso (hoy / esta semana).
  const [antTotal, setAntTotal] = useState<{ ventas: number; pedidos: number; corte: number } | null>(null);
  const [ini, setIni] = useState<Ini | null>(null);
  const [nowH, setNowH] = useState<number | null>(null);
  const [fecha, setFecha] = useState({ larga: "", dia: "" });
  // Modal «Completar datos» con su propia dirección (?datos=1).
  const [datosAbierto, setDatosAbiertoSt] = useState(false);
  useEffect(() => { const r = () => setDatosAbiertoSt(new URLSearchParams(window.location.search).get("datos") === "1"); r(); window.addEventListener("popstate", r); return () => window.removeEventListener("popstate", r); }, []);
  const setDatosAbierto = (v: boolean) => {
    const u = new URL(window.location.href); if (v) u.searchParams.set("datos", "1"); else u.searchParams.delete("datos");
    window.history.pushState(null, "", u.pathname + u.search); setDatosAbiertoSt(v);
  };
  // Panel de una valoración de «Últimas valoraciones» con su propia dirección (?valoracion=<id>&suc=<local>).
  const [valoracion, setValoracionSt] = useState<{ id: string; suc: string } | null>(null);
  useEffect(() => { const r = () => { const q = new URLSearchParams(window.location.search); const v = q.get("valoracion"); setValoracionSt(v ? { id: v, suc: q.get("suc") || "" } : null); }; r(); window.addEventListener("popstate", r); return () => window.removeEventListener("popstate", r); }, []);
  const setValoracion = (v: { id: string; suc: string } | null) => {
    const u = new URL(window.location.href);
    if (v) { u.searchParams.set("valoracion", v.id); if (v.suc && v.suc !== rid) u.searchParams.set("suc", v.suc); else u.searchParams.delete("suc"); }
    else { u.searchParams.delete("valoracion"); u.searchParams.delete("suc"); }
    window.history.pushState(null, "", u.pathname + u.search); setValoracionSt(v);
  };
  const [periodo, setPeriodoSt] = useState<Periodo>("hoy");
  // Rango marcado a mano en el calendario (periodo «personalizado»).
  const [cust, setCust] = useState<Cust>(null);
  const perKey = periodo === "personalizado" && cust ? `p:${cust.from}:${cust.to}` : periodo;
  const [cargando, setCargando] = useState(false);
  // Si la consulta de ventas falla o no responde a tiempo, Inicio deja de estar atenuado y ofrece reintentar.
  const [sinAct, setSinAct] = useState(false);
  // Al recargar se muestra lo guardado en el teléfono SIN atenuar (no parece pegado): solo un «Actualizando…» discreto,
  // y los números suben solos cuando llega lo nuevo. Atenuado queda solo cuando no hay nada guardado de esa vista.
  const [actualizando, setActualizando] = useState(false);
  const ridPrevio = useRef<string | undefined>(undefined);
  const [recCerrado, setRecCerrado] = useState("");
  const nombres = useMemo(() => {
    type R = { id: string; name: string; branchName?: string | null; commune?: string | null };
    const sel = ((session?.restaurants || []) as unknown as R[]).filter((x) => ids?.includes(x.id));
    const variasMarcas = new Set(sel.map((x) => x.name.trim().toLowerCase())).size > 1;
    const lugar = (x: R) => (x.branchName || x.commune || "").toString();
    return Object.fromEntries(sel.map((x) => [x.id, variasMarcas || !lugar(x) ? [x.name, lugar(x)].filter(Boolean).join(" · ") : lugar(x)])) as Record<string, string>;
  }, [idsKey, session?.restaurants?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  // Favicon de la marca de cada sucursal, para «Ventas por sucursal». Sin favicon → la inicial de la marca.
  const iconos = useMemo(() => {
    type R = { id: string; name: string; faviconUrl?: string | null };
    return Object.fromEntries(((session?.restaurants || []) as unknown as R[]).filter((x) => ids?.includes(x.id)).map((x) => [x.id, { url: x.faviconUrl || null, inicial: (x.name.trim()[0] || "?").toUpperCase() }])) as Record<string, { url: string | null; inicial: string }>;
  }, [idsKey, session?.restaurants?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const leer = () => {
      const q = new URLSearchParams(window.location.search), p = q.get("periodo") || "";
      const k = (({ semana: "esta-semana", mes: "este-mes" } as Record<string, Periodo>)[p] || (CLAVES.includes(p as Periodo) ? p : "hoy")) as Periodo;
      const de = q.get("desde") || "", ha = q.get("hasta") || "", ok = (x: string) => /^\d{4}-\d{2}-\d{2}$/.test(x);
      if (k === "personalizado") {
        if (!ok(de) || !ok(ha)) { setCust(null); setPeriodoSt("hoy"); return; }
        const t = ymd(new Date());
        let f = de <= ha ? de : ha, to = de <= ha ? ha : de;
        if (to > t) to = t; if (f > to) f = to; if (sfDias(f, to) > 366) f = masD(to, -365);
        setCust({ from: f, to }); setPeriodoSt("personalizado"); return;
      }
      setCust(null); setPeriodoSt(k);
    };
    leer(); window.addEventListener("popstate", leer);
    return () => window.removeEventListener("popstate", leer);
  }, []);
  // Reportes abre con el mismo período que tenías marcado en Inicio (dueño, dic 2026).
  useEffect(() => { try { sessionStorage.setItem("qc:periodoInicio", periodo === "personalizado" && cust ? `personalizado:${cust.from}:${cust.to}` : periodo); } catch {} }, [perKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const setPeriodo = (p: Periodo, c?: Cust) => {
    const cc = p === "personalizado" ? c || null : null;
    if (p === "personalizado" && !cc) return;
    setPeriodoSt(p); setCust(cc);
    const u = new URL(window.location.href);
    if (p === "hoy") u.searchParams.delete("periodo"); else u.searchParams.set("periodo", p);
    if (cc) { u.searchParams.set("desde", cc.from); u.searchParams.set("hasta", cc.to); } else { u.searchParams.delete("desde"); u.searchParams.delete("hasta"); }
    window.history.pushState(null, "", u);
  };

  useEffect(() => {
    const now = new Date();
    setNowH(hourCl());
    const larga = now.toLocaleDateString("es-CL", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
    setFecha({ larga: larga[0].toUpperCase() + larga.slice(1), dia: now.toLocaleDateString("es-CL", { timeZone: TZ, weekday: "long" }) });
  }, []);

  useEffect(() => {
    if (!rid) return;
    const j = (u: string) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const ck = `qcini:${clave}`;
    const guardado = leerCache<Ini>(ck);
    // Varias sucursales: los avisos no frenan la pantalla. Se muestra lo guardado (o nada) y se completan al llegar.
    setIni(guardado ?? (ids ? { ...INI_VACIO, pasos: { datos: true, productos: true, horarios: true, pedidoPrueba: true }, conVentas: true, slug: null, comentarios: [], bloques: { ventas: true, whatsapp: false, carta: false } } as Ini : null));
    let vivo = true;
    if (ids) {
      // Avisos de todas: se suman. Los primeros pasos y los links son de cada sucursal (no se muestran).
      Promise.all(ids.map((id) => j(`/api/panel/inicio?restaurantId=${id}`))).then((ds) => {
        const ok = ds.filter((d): d is Ini => !!d && !d.error);
        const s = (k: "stockBajo" | "resenasMalas") => ok.reduce((n, d) => n + (d.atencion?.[k] || 0), 0);
        // El plan es de la cuenta: basta con el primero que lo informe.
        const pd = ok.map((d) => d.atencion?.pruebaDias).filter((x): x is number => typeof x === "number");
        // Últimos comentarios de todas las sucursales juntos, del más nuevo al más viejo, con el nombre de la sucursal.
        const comentarios = ds.flatMap((d, i) => (d && !d.error && Array.isArray(d.comentarios) ? (d.comentarios as Comentario[]).map((c) => ({ ...c, suc: ids[i] })) : []))
          .sort((x, y) => +new Date(y.at) - +new Date(x.at)).slice(0, 5);
        const nuevo: Ini = { atencion: { stockBajo: s("stockBajo"), resenasMalas: s("resenasMalas"), pruebaDias: pd.length ? Math.min(...pd) : null, pagoPendiente: ok.some((d) => d.atencion?.pagoPendiente) },
          pasos: { datos: true, productos: true, horarios: true, pedidoPrueba: true }, conVentas: true, slug: null, comentarios,
          // Bloques de canal en «Todas»: se muestran si alguna sucursal los usa (carta QR, WhatsApp).
          bloques: { ventas: true, whatsapp: ok.some((d) => d.bloques?.whatsapp), carta: ok.some((d) => d.bloques?.carta) } };
        if (!vivo) return;
        setIni(nuevo); if (ok.length) guardarCache(ck, nuevo);
      });
      return () => { vivo = false; };
    }
    j(`/api/panel/inicio?restaurantId=${rid}`).then((d) => { if (!vivo) return; const ok = d && !d.error; setIni(ok ? d : INI_VACIO); if (ok) guardarCache(ck, d); });
    return () => { vivo = false; };
  }, [clave, rest?.posEnabled]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ventas del período elegido y su comparación. Al cambiar de período se mantiene lo anterior (atenuado) mientras carga.
  // En vivo (dueño, dic 2026): con Inicio abierto, ventas, pedidos, ticket, sucursales y delivery se actualizan solos,
  // al instante. NO es polling: mientras no pase nada no se consulta la base. Supabase empuja el aviso cuando entra o
  // cambia un pedido (realtime) y recién ahí se piden las ventas, una sola vez por los avisos que llegan juntos (un
  // pedido nuevo trae 2-3 cambios seguidos). Solo con la pestaña a la vista (escondida, se pide una vez al volver).
  // En semana o mes la consulta es más grande: ahí se espera al menos 10 s entre una y otra. «Ayer» no escucha.
  const [vivoN, setVivoN] = useState(0);
  const silencioso = useRef(false);
  // Hay una consulta de ventas en camino: el aviso en vivo espera a que termine (no la corta para empezar otra).
  const ocupado = useRef(false);
  useEffect(() => {
    const sb = supabase;
    const lista = ids || (rid ? [rid] : []);
    if (!sb || rangoDe(periodo, cust).to < ymd(new Date()) || !lista.length) return;
    const espera = periodo === "hoy" ? 2_000 : 10_000;
    let ult = Date.now(), t: ReturnType<typeof setTimeout> | null = null, pendiente = false;
    const pedir = () => {
      t = null;
      if (document.visibilityState !== "visible") { pendiente = true; return; }
      if (ocupado.current) { t = setTimeout(pedir, 1_000); return; }
      pendiente = false; ult = Date.now(); silencioso.current = true; setVivoN((n) => n + 1);
    };
    const aviso = () => { if (!t) t = setTimeout(pedir, Math.max(800, ult + espera - Date.now())); };
    const onVis = () => { if (document.visibilityState === "visible" && pendiente) aviso(); };
    const chs = lista.slice(0, 30).map((id) => sb.channel(`inicio-vivo-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "PosOrder", filter: `restaurantId=eq.${id}` }, aviso)
      .on("postgres_changes", { event: "*", schema: "public", table: "OnlineOrder", filter: `restaurantId=eq.${id}` }, aviso)
      .subscribe());
    document.addEventListener("visibilitychange", onVis);
    return () => { if (t) clearTimeout(t); chs.forEach((ch) => sb.removeChannel(ch)); document.removeEventListener("visibilitychange", onVis); };
  }, [clave, perKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!rid) return;
    let vivo = true;
    // Tiempo límite (dueño, dic 2026: «se queda pegado cuando recargo»): si la respuesta no llega en 12 s se corta y
    // se reintenta; así la pantalla nunca queda atenuada esperando para siempre.
    const ctrl: AbortController[] = [];
    const j = (u: string) => {
      const ac = new AbortController(); ctrl.push(ac);
      const tm = setTimeout(() => ac.abort(), 12_000);
      return fetch(u, { signal: ac.signal, cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null).finally(() => clearTimeout(tm));
    };
    const mn = minCl(), t = ymd(new Date());
    // Rango y comparación según el período (ver rangoDe). Mes en curso: vs el mes pasado a la misma altura.
    // Hoy: vs el mismo día de la semana pasada. Si el rango llega a hoy, la comparación se corta a esta misma hora.
    const rg = rangoDe(periodo, cust);
    const from = rg.from, to = rg.to, cf = rg.cf || masD(t, -7), ct = rg.ct || masD(t, -7);
    const enCurso = to >= t;
    const ck = `qcven:${clave}:${perKey}:${t}`;
    // Refresco en vivo: sin atenuar la pantalla ni volver a lo guardado; los números cambian solos.
    const silencio = silencioso.current; silencioso.current = false;
    const guardado = silencio ? null : leerCache<CacheVentas>(ck);
    if (silencio) { /* se queda lo que está a la vista hasta que llegue lo nuevo */ }
    else if (guardado) { setHoy(guardado.hoy); setAnt(guardado.ant); setAntTotal(guardado.antTotal); setPorSuc(guardado.porSuc); ridPrevio.current = clave; }
    else if (ridPrevio.current !== clave) { setHoy(null); setAnt(null); setAntTotal(null); setPorSuc(null); ridPrevio.current = clave; }
    if (!silencio) { if (guardado) { setActualizando(true); setCargando(false); } else setCargando(true); }
    ocupado.current = true;
    // Un solo request por sucursal: /api/panel/inicio/ventas devuelve { actual, comparar, total }.
    type Fila = readonly [Rep, Rep | null, Rep | null];
    const uno = async (id: string): Promise<Fila | null> => {
      const params = new URLSearchParams({ restaurantId: id, from, to, cf, ct });
      if (enCurso) params.set("min", String(mn));
      const d = await j(`/api/panel/inicio/ventas?${params}`);
      if (!d || d.error) return null;
      return [(d.actual || VACIO) as Rep, d.comparar as Rep | null, d.total as Rep | null] as const;
    };
    // «Todas»: una sola llamada con todas las sucursales (antes era una por sucursal y esperaba a la más lenta).
    const todas = async () => {
      const params = new URLSearchParams({ ids: ids!.join(","), from, to, cf, ct });
      if (enCurso) params.set("min", String(mn));
      const d = await j(`/api/panel/inicio/ventas?${params}`);
      const rs = ids!.map((id): Fila | null => {
        const x = d?.porId?.[id];
        return x ? [(x.actual || VACIO) as Rep, x.comparar as Rep | null, x.total as Rep | null] as const : null;
      });
      // Respaldo: las sucursales que no llegaron (o todas, si la llamada falló) se piden una vez más, cada una aparte.
      return Promise.all(rs.map((x, i) => x ?? uno(ids![i])));
    };
    // Una sucursal: si falla o no responde, se reintenta una vez.
    const sola = async () => [(await uno(rid)) ?? (vivo ? await uno(rid) : null)];
    (ids ? todas() : sola()).then((rs0) => {
      if (!vivo) return;
      ocupado.current = false;
      const fallo = rs0.some((x) => !x);
      setSinAct(fallo);
      // No llegó todo: si ya hay números a la vista (lo guardado o lo de antes de un refresco en vivo) se dejan tal
      // cual, sin atenuar. Nunca se reemplazan por ceros ni se guardan datos incompletos.
      if (fallo && (silencio || guardado)) { setCargando(false); setActualizando(false); return; }
      const rs = rs0.map((x) => x ?? ([VACIO, null, null] as const));
      const antes = rs.map((x) => x[1]).filter((x): x is Rep => !!x);
      const tots = rs.map((x) => x[2]).filter((x): x is Rep => !!x);
      const v: CacheVentas = {
        hoy: ids ? sumar(rs.map((x) => x[0])) : rs[0][0],
        ant: ids ? (antes.length ? sumar(antes) : null) : rs[0][1],
        antTotal: enCurso && tots.length ? { ventas: tots.reduce((n, x) => n + (x.productSales || 0), 0), pedidos: tots.reduce((n, x) => n + (x.ordersCount || 0), 0), corte: mn } : null,
        porSuc: ids ? ids.map((id, i) => ({ id, ventas: rs[i][0].productSales || 0, pedidos: rs[i][0].ordersCount || 0, antes: rs[i][1] ? rs[i][1]!.productSales || 0 : null, dias: Object.fromEntries((rs[i][0].daily || []).map((d) => [d.day, d.sales || 0])) })) : null,
      };
      setHoy(v.hoy); setAnt(v.ant); setAntTotal(v.antTotal); setPorSuc(v.porSuc);
      setCargando(false); setActualizando(false);
      if (!fallo) guardarCache(ck, v);
    }).catch(() => { if (vivo) { ocupado.current = false; setCargando(false); setActualizando(false); setSinAct(true); } });
    return () => { vivo = false; ocupado.current = false; ctrl.forEach((c) => c.abort()); };
  }, [clave, perKey, vivoN]); // eslint-disable-line react-hooks/exhaustive-deps

  // Si quedó sin actualizar, se reintenta solo al volver a la pestaña o al recuperar internet. Al volver a la página
  // con «atrás» (el iPhone la guarda congelada) se piden los números de nuevo, sin atenuar.
  useEffect(() => {
    const otraVez = () => { silencioso.current = true; setVivoN((n) => n + 1); };
    const onVis = () => { if (document.visibilityState === "visible" && sinAct) otraVez(); };
    const onShow = (e: PageTransitionEvent) => { if (e.persisted) otraVez(); };
    window.addEventListener("online", onVis); document.addEventListener("visibilitychange", onVis); window.addEventListener("pageshow", onShow);
    return () => { window.removeEventListener("online", onVis); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("pageshow", onShow); };
  }, [sinAct]);

  // Proyección de ventas (dueño, dic 2026): historia de 8 semanas por hora. Se pide aparte y un poco después de las
  // ventas (no atrasa Inicio) y se guarda en el dispositivo con la fecha del día (es historia cerrada, hasta ayer).
  // Dueño (dic 2026): «mejor quita esto». La pestaña Proyección ya no se muestra y no se pide la historia (no carga de más).
  const [hist] = useState<Record<string, HistDia | null> | null>(null);

  // Bloques de WhatsApp, carta y loyalty. En «Todas» se suman las sucursales (dueño, dic 2026: Hand Roll en «Todas»
  // no veía su carta QR ni su loyalty).
  const [wsp, setWsp] = useState<Wsp | null>(null);
  const [carta, setCarta] = useState<Carta | null>(null);
  const [loy, setLoy] = useState<{ a: Loy; c: Loy | null } | null>(null);
  // Tiempo de entrega (dic 2026): una o varias sucursales, solo con repartidores propios o Delifast (lo decide la API).
  // Récord histórico (dueño, dic 2026): el mejor día de cada sucursal hasta ayer. Hoy se compara en vivo.
  const [records, setRecords] = useState<Record<string, { ymd: string; monto: number } | null> | null>(null);
  useEffect(() => {
    if (!rid && !ids) return;
    let vivo = true;
    fetch(`/api/panel/inicio/record?${ids ? `ids=${idsKey}` : `restaurantId=${rid}`}`).then((x) => (x.ok ? x.json() : null)).catch(() => null)
      .then((d) => { if (vivo) setRecords(d && !d.error ? d : null); });
    return () => { vivo = false; };
  }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps
  const [tiempo, setTiempo] = useState<{ mostrar: boolean; pedidos?: number; promedio?: number | null; prometido?: number | null; pctATiempo?: number | null; despacho?: { monto: number; pedidos: number; sucursales: Record<string, { n: number; monto: number }> }; sucursales?: Record<string, { pedidos: number; promedio: number | null; prometido: number | null }> } | null>(null);
  useEffect(() => {
    if (!rid && !ids) { setTiempo(null); return; }
    let vivo = true;
    const { from, to } = rangoDe(periodo, cust);
    fetch(`/api/panel/inicio/tiempo?${ids ? `ids=${idsKey}` : `restaurantId=${rid}`}&from=${from}&to=${to}`).then((x) => (x.ok ? x.json() : null)).catch(() => null)
      .then((d) => { if (vivo) setTiempo(d && !d.error ? d : null); });
    return () => { vivo = false; };
  }, [clave, perKey, vivoN]); // eslint-disable-line react-hooks/exhaustive-deps
  const bWsp = !!ini?.bloques?.whatsapp, bCarta = !!ini?.bloques?.carta;
  useEffect(() => {
    if (!rid || (!bWsp && !bCarta)) { setWsp(null); setCarta(null); return; }
    let vivo = true;
    const { from, to, cf, ct } = rangoDe(periodo, cust);
    const lista = ids || [rid];
    const q = (id: string) => `restaurantId=${id}&from=${from}&to=${to}${cf && ct ? `&cfrom=${cf}&cto=${ct}` : ""}`;
    const j = (u: string) => fetch(u).then((r) => (r.ok ? r.json() : null)).then((d) => (d && !d.error ? d : null)).catch(() => null);
    Promise.all([
      bWsp ? Promise.all(lista.map((id) => j(`/api/panel/inicio/whatsapp?${q(id)}`))) : null,
      bCarta ? Promise.all(lista.map((id) => j(`/api/panel/menu-digital/reportes?que=resumen&ligero=1&${q(id)}`))) : null,
    ]).then(([ws, cs]) => {
      if (!vivo) return;
      setWsp(ws ? sumarWsp(ws.filter(Boolean) as Wsp[]) : null); setCarta(cs ? sumarCarta(cs.filter(Boolean) as Carta[]) : null);
    });
    return () => { vivo = false; };
  }, [clave, perKey, bWsp, bCarta]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!rid) { setLoy(null); return; }
    let vivo = true;
    const { from, to, cf, ct } = rangoDe(periodo, cust);
    const lista = ids || [rid];
    const j = (id: string, f: string, t: string) => fetch(`/api/panel/reportes-v2/modulos?que=loyalty&ligero=1&restaurantId=${id}&from=${f}&to=${t}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const sumaL = (ds: (Record<string, number | boolean> | null)[]): Loy | null => {
      const on = ds.filter((d) => d && d.activo) as Record<string, number>[];
      if (!on.length) return null;
      const s = (k: string) => on.reduce((n, d) => n + (Number(d[k]) || 0), 0);
      return { activo: true, miembros: s("miembros"), nuevos: s("nuevos"), sellos: s("sellos"), canjes: s("canjes"), locales: on.length };
    };
    Promise.all([Promise.all(lista.map((id) => j(id, from, to))), cf && ct ? Promise.all(lista.map((id) => j(id, cf, ct))) : null]).then(([a, c]) => {
      if (!vivo) return;
      const la = sumaL(a);
      setLoy(la ? { a: la, c: c ? sumaL(c) : null } : null);
    });
    return () => { vivo = false; };
  }, [clave, perKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const listo = !!(ini && hoy);
  useEffect(() => { if (listo) inicioYaCargo = true; }, [listo]);
  const yaCargo = inicioYaCargo;
  const nombre = (session?.name || "").split(" ")[0];
  const slug = ids ? null : ini?.slug || rest?.slug;
  const links: [string, string][] = slug ? [
    ["Página de links", `quierocomer.com/${slug}`],
    ...(rest?.ecommerceEnabled ? [["Tienda online", ini?.dominio || `quierocomer.com/ecommerce/${slug}`] as [string, string]] : []),
    ["Carta QR digital", `quierocomer.com/qr/${slug}?carta=1`],
    ["Pedidos Wsp", `quierocomer.com/pedir/${slug}`],
    ["Fidelidad", `quierocomer.com/fidelidad/${slug}`],
    ["Reseñas", `quierocomer.com/resena/${slug}`],
  ] : [];

  if (session && !rid) return <div className="q"><V2Styles /><h1 className="q-h1">Inicio</h1><p className="q-lead">Elige un local en el selector de arriba para ver su resumen.</p></div>;
  // Primera carga: pantalla de carga de QC (la Q ámbar con la barra).
  // Cargas siguientes (cambio de local, volver a Inicio): skeleton inline.
  if ((!ini || !hoy) && !yaCargo) return <CargaQC />;
  if (!ini || !hoy) return <div className="q"><V2Styles /><Styles /><div className="q-skel" style={{ height: 38, width: 300 }} /><div className="q-kc">{[0, 1, 2, 3].map((i) => <div key={i} className="q-skel" style={{ height: 96 }} />)}</div><div className="q-skel" style={{ height: 260 }} /></div>;

  // ── Cuenta recién creada ──
  if (!ini.conVentas) {
    const { done, pc, total } = avance(ini);
    return (
      <div className="q"><V2Styles /><Styles />
        <div className="q-wel">
          <div className="q-ring" style={{ ["--p" as string]: pc }}><span>{pc}%<small>listo</small></span></div>
          <div style={{ minWidth: 0 }}>
            <span className="q-okp">✓ Cuenta activada</span>
            <h1>¡Bienvenido{nombre ? `, ${nombre}` : ""}!</h1>
            <p className="q-lead">{total - done === 1 ? "Te falta 1 paso" : `Te faltan ${total - done} pasos`} para empezar a vender con {rest?.name || "tu restaurante"}.</p>
          </div>
        </div>
        <a className="q-tour" href="/panel?recorrido=1" onClick={(e) => { e.preventDefault(); abrirRecorrido(); }}><span className="q-tpl"><Play /></span><span><b>¿Primera vez? Haz el recorrido</b><small>2 minutos, paso a paso, sobre tu propia app</small></span><ChevronRight className="q-tch" /></a>
        <Pasos ini={ini} onDatos={() => setDatosAbierto(true)} />
        {datosAbierto && rid && <DatosLocal rid={rid} inicial={ini.datosLocal} onClose={() => setDatosAbierto(false)}
          onSaved={(d) => { setIni({ ...ini, datosLocal: d, pasos: { ...ini.pasos, datos: !!(d.address && d.phone) } }); setDatosAbierto(false); }} />}
        <div className="q-i2">
          <Box title="Así te ven tus clientes">
            <div className="q-lnk">{links.map(([n, u]) => <a key={n} href={`https://${u}`} target="_blank" rel="noopener noreferrer"><span><b>{n}</b><small>{u}</small></span><ExternalLink /></a>)}</div>
          </Box>
          <Box title="Te ayudamos">
            <p className="q-note" style={{ margin: "0 18px 12px" }}>¿Dudas para partir? Te ayudamos en una llamada.</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", padding: "0 18px 16px" }}>
              {/* Abre WhatsApp con el mensaje listo para pedir la llamada (dueño, dic 2026). */}
              <a className="q-btn q-ghost" target="_blank" rel="noopener noreferrer"
                href={`https://wa.me/56999946208?text=${encodeURIComponent(`Hola, necesito una llamada para que me ayuden a partir con QuieroComer${rid && nombres[rid] ? ` (${nombres[rid]})` : ""}.`)}`}>Agendar una llamada</a>
            </div>
          </Box>
        </div>
        <div className="q-ej">
          <div className="q-ejh"><span className="q-ejt">Ejemplo</span><b>Tu negocio de un vistazo</b><small>Así se verá tu Inicio cuando empieces a vender</small></div>
          <Kpis items={[
            { label: "Ventas de hoy", value: fmt(1284500), d: <Delta v={12} vs="la semana pasada" cmp={fmt(1147000)} />, c: "#16a34a" },
            { label: "Pedidos", value: 86, d: <Delta v={8} unit=" pedidos" vs="la semana pasada" cmp="78 pedidos" />, c: "#FEAC01" },
            { label: "Ticket promedio", value: fmt(14935), d: <Delta v={-3} vs="la semana pasada" cmp={fmt(15397)} />, c: "#3b82f6" },
            { label: "Mesas atendidas", value: 31, d: <em className="q-kd">hoy</em>, c: "#8b5cf6" },
          ]} />
          <div className="q-i2">
            <Box title="Ventas por canal"><Bars rows={[["Mesas", 742000], ["Tienda online", 318500], ["Pedidos Wsp", 148000], ["Venta rápida", 76000]]} /></Box>
            <Box title="Lo más vendido hoy"><Top rows={[["Tu plato estrella", 24], ["Hamburguesa de la casa", 19], ["Limonada de menta", 12], ["Brownie", 9]]} /></Box>
          </div>
        </div>
      </div>
    );
  }

  // ── Local con ventas ──
  const today = Array.from({ length: 24 }, (_, i) => hoy.hourly?.find((x) => x.hour === i)?.sales || 0);
  const last = Array.from({ length: 24 }, (_, i) => ant?.hourly?.find((x) => x.hour === i)?.sales || 0);
  const tk = hoy.ordersCount ? Math.round(hoy.productSales / hoy.ordersCount) : 0;
  const tkA = ant?.ordersCount ? Math.round(ant.productSales / ant.ordersCount) : 0;
  const tHoy = ymd(new Date());
  const diaAyer = diaDe(masD(tHoy, -1));
  const cap = (x: string) => (x ? x[0].toUpperCase() + x.slice(1) : x);
  const rgP = rangoDe(periodo, cust);
  const nD = sfDias(rgP.from, rgP.to), unDia = rgP.from === rgP.to;
  const rtx = sfTexto(rgP.from, rgP.to, tHoy);
  const nAnt = nD === 1 ? "el día anterior" : `los ${nD} días anteriores`;
  const P = periodo === "ayer"
    ? { ventas: "Ventas de ayer", corto: "ayer", vs: `el ${diaAyer} anterior`, vsc: `${diaAyer.slice(0, 3)} anterior`, cmp: `${cap(diaAyer)} anterior`, sub: "Ayer", rep: "ayer", pas: "del día anterior", vsl: `vs el ${diaAyer} anterior` }
    : periodo === "esta-semana"
    ? { ventas: "Ventas de la semana", corto: "esta semana", vs: "la semana pasada a esta altura", vsc: "semana pasada", cmp: "Semana pasada", sub: "Esta semana (lunes a hoy), sumando cada hora", rep: "esta-semana", pas: "de la semana pasada", vsl: "vs la semana pasada" }
    : periodo === "este-mes"
    ? { ventas: "Ventas del mes", corto: "este mes", vs: "el mes pasado a esta altura", vsc: "mes pasado", cmp: "Mes pasado", sub: "Este mes (día 1 a hoy), sumando cada hora", rep: "este-mes", pas: "del mes pasado", vsl: "vs el mes pasado" }
    : periodo === "semana-pasada"
    ? { ventas: "Ventas de la semana pasada", corto: "la semana pasada", vs: "la semana anterior", vsc: "sem. anterior", cmp: "Semana anterior", sub: "Semana pasada (lunes a domingo)", rep: "semana-pasada", pas: "de la semana anterior", vsl: "vs la semana anterior" }
    : periodo === "mes-pasado"
    ? { ventas: "Ventas del mes pasado", corto: "el mes pasado", vs: "el mes anterior", vsc: "mes anterior", cmp: "Mes anterior", sub: "Mes pasado", rep: "mes-pasado", pas: "del mes anterior", vsl: "vs el mes anterior" }
    : periodo !== "hoy"
    ? { ventas: periodo === "personalizado" ? `Ventas del ${rtx}` : `Ventas de los últimos ${nD} días`, corto: periodo === "personalizado" ? `${unDia ? "el" : "del"} ${rtx}` : `en los últimos ${nD} días`,
        vs: `${nAnt}${rgP.to >= tHoy ? " a esta altura" : ""}`, vsc: unDia ? "día anterior" : `${nD} días antes`, cmp: unDia ? "Día anterior" : `${nD} días anteriores`,
        sub: periodo === "personalizado" ? rtx : `Últimos ${nD} días`, rep: periodo, pas: unDia ? "del día anterior" : `de los ${nD} días anteriores`, vsl: `vs ${nAnt}` }
    : { ventas: "Ventas de hoy", corto: "hoy", vs: `el ${fecha.dia} pasado a esta hora`, vsc: `${fecha.dia.slice(0, 3)} pasado`, cmp: `${cap(fecha.dia) || "Mismo día"} pasado`, sub: "Hoy", rep: "hoy", pas: "del día pasado", vsl: "" };
  const dia = P.cmp;
  // «Esta semana» / «Este mes»: el gráfico va por día. Cada día se compara con el mismo día del período anterior
  // (mismo día de la semana pasada; mismo número de día del mes pasado); el día de hoy se compara hasta esta misma hora.
  const porDia = !unDia ? (() => {
    const r = rgP;
    const dias: { k: string; c: string | null }[] = [];
    for (let d = r.from, i = 0; d <= r.to && i < 400; d = masD(d, 1), i++) { const c = r.cf ? masD(r.cf, i) : null; dias.push({ k: d, c: c && r.ct && c <= r.ct ? c : null }); }
    const mapa = (x: Rep | null | undefined) => Object.fromEntries((x?.daily || []).map((v) => [v.day, v.sales]));
    return { dias, actual: mapa(hoy), antes: mapa(ant) };
  })() : null;
  // Proyección (solo Hoy, Esta semana y Este mes; en el mes desde el día 4, con al menos 3 días cerrados).
  // Con «Todas» se proyecta cada sucursal y se suman; una sucursal sin historia suficiente cuenta con lo que ya vendió.
  const pj = (() => {
    if (!hist || periodo === "ayer" || nowH == null) return null;
    if (periodo === "este-mes" && Number(tHoy.slice(8)) < 4) return null;
    const mn = minCl();
    const lun = masD(tHoy, -((new Date(tHoy + "T12:00:00Z").getUTCDay() + 6) % 7));
    const [yy, mo] = tHoy.split("-").map(Number);
    const finMes = `${tHoy.slice(0, 7)}-${String(new Date(Date.UTC(yy, mo, 0)).getUTCDate()).padStart(2, "0")}`;
    const [desde, hasta] = periodo === "hoy" ? [tHoy, tHoy] : periodo === "esta-semana" ? [lun, masD(lun, 6)] : [`${tHoy.slice(0, 7)}-01`, finMes];
    const base = porSuc || (rid ? [{ id: rid, ventas: hoy.productSales, pedidos: 0, antes: null, dias: Object.fromEntries((hoy.daily || []).map((d) => [d.day, d.sales || 0])) } as Suc] : []);
    if (periodo !== "hoy" && base.some((x) => !x.dias)) return null; // datos guardados de antes: espera los nuevos
    const filas = base.map((x) => ({ id: x.id, ventas: x.ventas, p: proyectar(hist[x.id], tHoy, mn, desde, hasta, periodo === "hoy" ? { [tHoy]: x.ventas } : x.dias!) }));
    const con = filas.filter((f): f is { id: string; ventas: number; p: Proy } => !!f.p);
    const sp = sumarProy(con.map((f) => f.p));
    if (!sp) return null;
    const sin = filas.filter((f) => !f.p).reduce((n, f) => n + f.ventas, 0);
    return { ...sp, total: sp.total + sin, lo: sp.lo + sin, hi: sp.hi + sin, filas: con, hasta };
  })();
  const pjVista = pj ? (() => {
    const dN = diaDe(tHoy), pl = dN.endsWith("s") ? dN : `${dN}s`, w = pj.semanas;
    const segun = periodo === "hoy" ? (w === 1 ? `tu último ${dN}` : `tus últimos ${w} ${pl}`) : (w === 1 ? "tu última semana" : `tus últimas ${w} semanas`);
    const frase = periodo === "hoy"
      ? (pj.referencia ? <>Un {dN} normal vendes <b>~{corto(pj.normal)}</b></> : <>A este ritmo cierras hoy en <b>~{corto(pj.total)}</b></>)
      : <>Proyección a fin de {periodo === "esta-semana" ? "semana" : "mes"} <b>~{corto(pj.total)}</b></>;
    const sub = periodo === "hoy" && pj.referencia ? `aún es temprano para medir el ritmo de hoy · según ${segun}` : `entre ${corto(pj.lo)} y ${corto(pj.hi)} · según ${segun}`;
    const linea = <div className="q-pj-a"><span className="q-pj-ic"><TrendingUp size={14} strokeWidth={2.2} aria-hidden /></span><span>{frase}<small>{sub}</small></span></div>;
    const lista = porSuc && pj.filas.length > 1 ? (
      <details className="q-pj-det" open>
        {/* Dueño, dic 2026: el número grande se confundía con la venta. Ahora el destacado es lo vendido (real) y la
            proyección va chica y gris al lado («de ~$395 mil»), con el título que lo explica. */}
        <summary>{periodo === "hoy" ? "Por sucursal: vendido y cierre estimado" : `Por sucursal: vendido y proyección a fin de ${periodo === "esta-semana" ? "semana" : "mes"}`}</summary>
        <ul className="q-pj-l">{[...pj.filas].sort((x, y) => y.p.total - x.p.total).map((f) => {
          const av = f.p.total > 0 ? Math.min(100, Math.round((f.ventas / f.p.total) * 100)) : 0;
          return <li key={f.id}><span className="q-pj-sn">{nombres[f.id] || "Sucursal"}</span><span className="q-pj-bar"><i style={{ width: `${av}%` }} /></span><b title="Vendido">{corto(f.ventas)}</b><small title={periodo === "hoy" ? "Cierre estimado del día" : "Proyección"}>de ~{corto(f.p.total)}</small></li>;
        })}</ul>
      </details>
    ) : null;
    // Celular (dueño, dic 2026, opción C): tarjetita arriba a la derecha, al lado del número, con cuánto llevas.
    const llevas = pj.filas.reduce((n, f) => n + f.ventas, 0) + (porSuc ? porSuc.filter((x) => !pj.filas.some((f) => f.id === x.id)).reduce((n, x) => n + x.ventas, 0) : 0);
    const meta = periodo === "hoy" && pj.referencia ? pj.normal : pj.total;
    const av = meta > 0 ? Math.min(100, Math.round((llevas / meta) * 100)) : 0;
    const cel = <div className="q-pj-c" title={sub}>
      <small><TrendingUp size={12} strokeWidth={2.4} aria-hidden />{periodo === "hoy" ? (pj.referencia ? `Un ${dN} normal` : "Cierras hoy en") : `Fin de ${periodo === "esta-semana" ? "semana" : "mes"}`}</small>
      <b>~{corto(meta)}</b>
      <span className="q-pj-bar"><i style={{ width: `${av}%` }} /></span>
      <em>Llevas el {av}%</em>
    </div>;
    void cel;
    const tituloPj = periodo === "hoy" ? (pj.referencia ? `Un ${dN} normal` : "Cierre estimado de hoy") : `Proyección a fin de ${periodo === "esta-semana" ? "semana" : "mes"}`;
    const detPj = <em className="q-kd">{tituloPj} · llevas {fmt(llevas)} ({av}%)<br />{sub}</em>;
    return { linea, lista, cel, valor: `~${corto(meta)}`, detPj };
  })() : null;
  const sinVentasHoy = periodo === "hoy" && !hoy.ordersCount;
  const canales = [...(hoy.channels || []).filter((c) => c.sales > 0).reduce((m, c) => { const k = CANAL[c.name] || c.name; m.set(k, (m.get(k) || 0) + c.sales); return m; }, new Map<string, number>())]
    .sort((x, y) => y[1] - x[1]);
  const top = hoy.products || [];
  // Con varias sucursales (vista «Todas»), al lado del gráfico van las ventas por sucursal;
  // con una sola, lo que requiere atención.
  // Últimos comentarios de las encuestas (dueño, dic 2026: reemplaza a «Requiere tu atención»).
  // Con una sucursal va al lado del gráfico; en «Todas» ahí van las ventas por sucursal y los comentarios abajo.
  const cmts = ini.comentarios || [];
  const repUrl = (pestana: string) => `/panel/analytics?${new URLSearchParams({ pestana, ...(P.rep ? { periodo: P.rep } : {}), ...(periodo === "personalizado" ? { desde: rgP.from, hasta: rgP.to } : {}) })}`;
  // Nunca un bloque vacío en Inicio (dueño, dic 2026): sin valoraciones, el bloque no aparece.
  const cmtBox = cmts.length > 0 && (
    <Box title="Últimas valoraciones" className="q-cmtb" mas={{ href: "/panel/ecommerce/encuesta", label: "Ver todas las valoraciones" }}>
      {cmts.length ? <div className="q-cmts vf-list"><VfStyles />
        {cmts.map((c) => (
          <ValoracionFila key={c.id} nombre={c.name || "Anónimo"} nota={c.avg} comentario={c.comment} lugar={c.suc ? nombres[c.suc] : null} fecha={c.at}
            onClick={() => setValoracion({ id: c.id, suc: c.suc || rid || "" })} />
        ))}
      </div> : <p className="q-note" style={{ margin: "0 18px 16px" }}>Aún no hay valoraciones. Llegan cuando tus clientes responden la encuesta después de su pedido.</p>}
    </Box>
  );
  const B = ini.bloques;
  const conVentas = !B || B.ventas;
  const pCorto = periodo === "personalizado" ? rtx : SF_ATAJOS.find((x) => x[0] === periodo)?.[1] || "Hoy";
  const vsTxt = P.vsl;
  const dlt = (a: number, b: number | undefined | null) => (periodo === "hoy" || b == null ? <em className="q-kd">{periodo === "hoy" ? "En lo que va del día" : "Sin datos para comparar"}</em> : <Delta v={pct(a, b)} vs={vsTxt} />);
  const wspBox = bWsp && (
    <section className="q-blq">
      <div className="q-blh"><span className="q-bli"><MessageCircle /></span><h2>Pedidos por WhatsApp</h2><small>{pCorto} · desde tu carta</small></div>
      {wsp ? <>
        <Kpis items={[
          { label: "Pedidos recibidos", value: wsp.actual.pedidos, d: dlt(wsp.actual.pedidos, wsp.comparar?.pedidos), c: "#16a34a" },
          { label: "Monto pedido", value: fmt(wsp.actual.monto), d: dlt(wsp.actual.monto, wsp.comparar?.monto), c: "#FEAC01" },
          { label: "Ticket promedio", value: fmt(wsp.actual.ticket), d: dlt(wsp.actual.ticket, wsp.comparar?.ticket || null), c: "#3b82f6" },
          { label: "Visitas que terminaron en pedido", value: carta && carta.actual.visitas ? `${(Math.round((wsp.actual.pedidos / carta.actual.visitas) * 1000) / 10).toLocaleString("es-CL")}%` : "—", d: <em className="q-kd">{carta ? `${wsp.actual.pedidos} de ${carta.actual.visitas.toLocaleString("es-CL")} visitas` : "Visitas a tu carta"}</em>, c: "#8b5cf6" },
        ]} />
        <div className="q-i2 q-i2w">
          <Box><div className="q-chh"><div><b>{unDia ? "Pedidos por hora" : "Pedidos por día"}</b><small>Pedidos que te mandaron por WhatsApp</small></div></div><Serie pts={wsp.serie.map((x) => ({ k: x.k, v: x.n }))} /></Box>
          <Box title="Lo más pedido" mas={{ href: "/panel/pedir-online", label: "Ver todos los pedidos" }}>{wsp.top.length ? <Top rows={wsp.top.map((x) => [x.name, x.qty] as [string, number])} /> : <p className="q-note" style={{ margin: "0 18px 16px" }}>Sin pedidos {P.corto}.</p>}</Box>
        </div>
      </> : <div className="q-kc">{[0, 1, 2, 3].map((i) => <div key={i} className="q-skel" style={{ height: 96 }} />)}</div>}
    </section>
  );
  const cartaBox = bCarta && (
    <section className="q-blq">
      <div className="q-blh"><span className="q-bli"><QrCode /></span><h2>Tu carta digital</h2><small>{pCorto}</small></div>
      {carta ? <>
        <Kpis items={[
          { label: "Visitas a tu carta", value: carta.actual.visitas.toLocaleString("es-CL"), d: dlt(carta.actual.visitas, carta.comparar?.visitas), c: "#FEAC01" },
          { label: "Personas distintas", value: carta.actual.visitantes.toLocaleString("es-CL"), d: dlt(carta.actual.visitantes, carta.comparar?.visitantes), c: "#16a34a" },
          { label: "Platos vistos por visita", value: (Math.round((carta.actual.platosPorVisita || 0) * 10) / 10).toLocaleString("es-CL"), d: dlt(carta.actual.platosPorVisita || 0, carta.comparar?.platosPorVisita || null), c: "#3b82f6" },
          { label: "Volvieron a tu carta", value: carta.actual.visitantes ? `${Math.round((carta.actual.volvieron / carta.actual.visitantes) * 100)}%` : "—", d: <em className="q-kd">{carta.actual.volvieron.toLocaleString("es-CL")} personas que ya habían venido</em>, c: "#8b5cf6" },
        ]} />
        <div className="q-i2 q-i2w">
          <Box><div className="q-chh"><div><b>{unDia ? "Visitas por hora" : "Visitas por día"}</b><small>Veces que abrieron tu carta{carta.actual.llamadas ? ` · ${carta.actual.llamadas} llamadas al garzón` : ""}</small></div></div><Serie pts={carta.serie.map((x) => ({ k: x.k, v: x.visitas }))} /></Box>
          <Box title={carta.top.length ? undefined : "Los platos más vistos"} mas={{ href: "/panel/menu-digital/reportes" }}>{carta.top.length ? <TopVistos titulo="Los platos más vistos" vistos={carta.top} ventas={hoy?.products || []} /> : <p className="q-note" style={{ margin: "0 18px 16px" }}>Sin visitas {P.corto}.</p>}</Box>
        </div>
      </> : <div className="q-kc">{[0, 1, 2, 3].map((i) => <div key={i} className="q-skel" style={{ height: 96 }} />)}</div>}
    </section>
  );
  const loyBox = loy && (loy.a.miembros > 0 || loy.a.nuevos > 0 || loy.a.sellos > 0 || loy.a.canjes > 0) && (
    <section className="q-blq">
      <div className="q-blh"><span className="q-bli"><Gift /></span><h2>Loyalty</h2><small>{pCorto}{ids && loy.a.locales > 1 ? ` · ${loy.a.locales} sucursales` : ""}</small><a href="/panel/loyalty">Ver Loyalty<ChevronRight /></a></div>
      {/* Diseño (dueño, dic 2026): una sola tarjeta. Los miembros (total) a la izquierda; lo del período a la derecha. */}
      <div className="q-ly">
        <div className="q-ly-h">
          <span className="q-ly-i"><Users /></span>
          <div><b>{loy.a.miembros.toLocaleString("es-CL")}</b><small>{loy.a.miembros === 1 ? "miembro" : "miembros"} en tu tarjeta</small></div>
        </div>
        <div className="q-ly-s">
          {([["Nuevos miembros", "Nuevos", loy.a.nuevos, loy.c?.nuevos, "+"], ["Sellos dados", "Sellos", loy.a.sellos, loy.c?.sellos, ""], ["Premios canjeados", "Premios", loy.a.canjes, loy.c?.canjes, ""]] as [string, string, number, number | undefined, string][]).map(([l, lc, v, c, pre]) => (
            <div key={l}><small><span className="q-ly-l">{l}</span><span className="q-ly-lc">{lc}</span></small><b>{v > 0 ? pre : ""}{v.toLocaleString("es-CL")}</b>{periodo === "hoy" ? null : c == null ? <em className="q-kd">Sin datos para comparar</em> : dlt(v, c)}</div>
          ))}
        </div>
      </div>
    </section>
  );
  const attBox = porSuc ? <PorSucursal filas={porSuc} nombres={nombres} iconos={iconos} corto={P.corto} vs={P.cmp} cargando={cargando} compacto entrega={tiempo?.mostrar ? tiempo.sucursales : undefined} /> : cmtBox;
  // Delivery (dueño, dic 2026, opción A): un solo bloque con la entrega promedio, los despachos y lo cobrado en
  // despacho; con varias sucursales, una tablita por sucursal.
  const dlBox = (() => {
        const dp = tiempo?.despacho;
        const conT = !!tiempo?.mostrar && !!tiempo.pedidos;
        if (!conT && !(dp && dp.pedidos > 0)) return null;
        const pasado = conT && tiempo!.promedio && tiempo!.prometido ? tiempo!.promedio - tiempo!.prometido : 0;
        const ts = tiempo?.sucursales || {};
        const filas = porSuc ? [...new Set([...Object.keys(dp?.sucursales || {}), ...Object.keys(ts).filter((k) => ts[k].pedidos > 0)])]
          .map((id) => ({ id, n: dp?.sucursales[id]?.n || ts[id]?.pedidos || 0, monto: dp?.sucursales[id]?.monto || 0, min: ts[id]?.promedio ?? null, prom: ts[id]?.prometido ?? null }))
          .sort((x, y) => y.monto - x.monto || y.n - x.n) : [];
        return <div className="q-dl">
          {/* «A tiempo · prometido N min» va junto al título, a la derecha (dueño, dic 2026). */}
          <div className="q-dl-h"><Bike size={16} strokeWidth={2} aria-hidden />Delivery {P.corto}
            {conT && tiempo!.prometido ? <span className={`q-dl-c${pasado > 0 ? " dn" : ""}`}>{pasado > 0 ? `${pasado} min ↑` : "A tiempo"}<i>&nbsp;· prometido: {tiempo!.prometido} min</i></span> : null}
          </div>
          <div className="q-dl-st">
            {conT && <div><small>Entrega promedio</small><b style={pasado > 0 ? { color: "#DC2626" } : undefined}><NumVivo v={`${tiempo!.promedio} min`} /></b></div>}
            <div><small>Despachos</small><b><NumVivo v={(dp?.pedidos || tiempo?.pedidos || 0).toLocaleString("es-CL")} /></b></div>
            <div><small>Cobrado en despacho</small><b><NumVivo v={fmt(dp?.monto || 0)} /></b></div>
          </div>
          {filas.length > 1 && <div className="q-dl-tb">
            <div className="h"><span>Sucursal</span><span>Desp.</span><span>Entrega</span><span>Cobrado</span></div>
            {filas.map((x) => <div key={x.id}><b>{nombres[x.id] || "Sucursal"}</b><span><NumVivo v={String(x.n)} /></span><span style={x.min && x.prom && x.min > x.prom ? { color: "#DC2626" } : undefined}>{x.min ? <NumVivo v={`${x.min} min`} /> : "—"}</span><span><NumVivo v={fmt(x.monto)} /></span></div>)}
          </div>}
        </div>;
  })();
  // Con una sucursal, Delivery va solo a lo ancho (dueño, dic 2026); con varias, al lado de «Ventas por sucursal».
  const ladoDl = porSuc ? attBox : null;

  return (
    <div className="q"><V2Styles /><Styles />
      {/* Sin saludo ni fecha arriba (dueño, dic 2026: «quitemos esto»): Inicio parte directo en el período. */}
      {/* Los primeros pasos son solo para cuentas nuevas (dueño, dic 2026): a los locales que ya trabajan no se les muestran. */}
      <div className="q-per">
        <SelectorFechas k={periodo} from={rgP.from} to={rgP.to} hoy={tHoy}
          onCambio={(k, f, t) => setPeriodo(k as Periodo, k === "personalizado" ? { from: f, to: t } : null)}
          nota={(f, t) => {
            // Con qué se compara el rango marcado (si es igual a un atajo, como ese atajo).
            const kk = (SF_ATAJOS.find(([x]) => { const r = sfRangoAtajo(x, tHoy); return r && r.from === f && r.to === t; })?.[0] || "personalizado") as Periodo;
            if (kk === "hoy") return "Se compara con el mismo día de la semana pasada";
            const r = rangoDe(kk, { from: f, to: t });
            return r.cf && r.ct ? `Se compara con ${sfTexto(r.cf, r.ct, tHoy)}` : null;
          }} />
        {conVentas && sinAct && !cargando && <span className="q-per-n">No se pudo actualizar · <button type="button" onClick={() => setVivoN((n) => n + 1)}>Reintentar</button></span>}
        {conVentas && actualizando && !sinAct && <span className="q-per-n q-per-act">Actualizando…</span>}
        {conVentas && sinVentasHoy && !cargando && !sinAct && !actualizando && <span className="q-per-n">Aún no hay ventas hoy · <button type="button" onClick={() => setPeriodo("ayer")}>Ver ayer</button></span>}
      </div>
      {/* Plan vencido (dueño, dic 2026): pasada la holgura, el POS y los pedidos online quedan en pausa. Tarjeta roja
          fija en Inicio + una ventana al entrar, una vez al día. Nada se borra. */}
      {ini?.atencion.pagoPendiente && <PlanPausado dueno={session?.role === "OWNER" || session?.role === "SUPERADMIN"} />}
      {conVentas ? <>
      {periodo === "hoy" && !cargando && records && (() => {
        // Sucursales que hoy superaron su mejor día de la historia.
        const rotas = (porSuc || (rid ? [{ id: rid, ventas: hoy.productSales }] : [])).filter((x) => { const r = records[x.id]; return r && x.ventas > r.monto; });
        if (!rotas.length) return null;
        const r0 = records[rotas[0].id]!;
        const fechaR = new Date(`${r0.ymd}T12:00:00Z`).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
        // Se ve todo el día (mientras siga siendo récord) hasta que lo cierren; cerrado, no vuelve ese día.
        const recK = `qcrec:${new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" })}:${rotas.map((x) => x.id).join(",")}`;
        if (recCerrado === recK || (() => { try { return !!localStorage.getItem(recK); } catch { return false; } })()) return null;
        return <div className="q-rec" role="status"><Copa /><div className="q-rec-t">
          <b>{!porSuc ? "¡Felicitaciones! Hoy rompiste tu récord de ventas"
            : rotas.length === 1 ? `¡${nombres[rotas[0].id] || "Una sucursal"} rompió su récord de ventas hoy!`
            : `¡${rotas.length} sucursales rompieron su récord de ventas hoy!`}</b>
          {porSuc && rotas.length > 1
            // Varias (dueño, dic 2026): cada una con lo que lleva y su récord anterior.
            ? <ul className="q-rec-l">{rotas.map((x) => <li key={x.id}><b>{nombres[x.id] || "Sucursal"}</b><span>{fmt(x.ventas)}<em>antes {fmt(records[x.id]!.monto)}</em></span></li>)}</ul>
            : <span>{porSuc ? `Hoy lleva ${fmt(rotas[0].ventas)} vendidos y es su mejor día de la historia. El récord anterior era el ${fechaR}, con ${fmt(r0.monto)}.` : `Hoy llevas ${fmt(hoy.productSales)} vendidos y es tu mejor día de la historia. El récord anterior era el ${fechaR}, con ${fmt(r0.monto)}.`}</span>}
        </div><button type="button" className="q-rec-x" aria-label="Cerrar" onClick={() => { try { localStorage.setItem(recK, "1"); } catch { /* sin almacenamiento */ } setRecCerrado(recK); }}>×</button><i className="q-rec-cf" aria-hidden /></div>;
      })()}
      <div className={cargando ? "q-dim" : undefined}>
      {(() => {
        const dlt = (v: number | null, unit = "%") => v == null ? <em className="q-kh-md0">sin comparación</em> : <em className={v >= 0 ? "q-kh-mu" : "q-kh-mdn"}>{v >= 0 ? "▲" : "▼"} {Math.abs(v)}{unit}</em>;
        const dPed = ant ? hoy.ordersCount - ant.ordersCount : null;
        const descs = hoy.discountsBy || [];
        const detalle = descs.length > 0 ? <span className="q-kx">{descs.slice(0, 4).map((d) => (
          <span key={d.name} className="q-kxr"><span className="q-kxt"><span>{d.name.replace(/tienda online/i, "online")}</span><b>{fmt(d.monto)}</b></span><em>{d.n.toLocaleString("es-CL")} {unidadDesc(d.name, d.n)}</em><i><u style={{ width: `${Math.max(4, Math.round((d.monto / Math.max(1, hoy.discountTotal || 0)) * 100))}%` }} /></i></span>
        ))}</span> : <span className="q-kx">Sin descuentos en este período</span>;
        // Curvas: por hora (hoy / ayer) o por día (semana / mes). El ticket por hora es el acumulado hasta esa hora.
        type HS = { hour: number; sales: number; orders: number }[];
        const porHora = (hs: HS | undefined, hasta: number | null, lo: number, hi: number) => {
          let cs = 0, co = 0;
          const v = { s: [] as (number | null)[], o: [] as (number | null)[], t: [] as (number | null)[] };
          for (let h = lo; h <= hi; h++) {
            const x = (hs || []).find((y) => y.hour === h);
            cs += x?.sales || 0; co += x?.orders || 0;
            const fuera = hasta != null && h > hasta;
            v.s.push(fuera ? null : x?.sales || 0); v.o.push(fuera ? null : x?.orders || 0); v.t.push(fuera ? null : co ? Math.round(cs / co) : null);
          }
          return v;
        };
        let cA: ReturnType<typeof porHora>, cB: ReturnType<typeof porHora> | null;
        if (porDia) {
          const da = new Map((hoy.daily || []).map((d) => [d.day, d])), db = new Map((ant?.daily || []).map((d) => [d.day, d]));
          const de = (m: Map<string, { sales: number; orders: number }>, k: string | null) => (k ? m.get(k) : undefined);
          cA = { s: porDia.dias.map((d) => de(da, d.k)?.sales || 0), o: porDia.dias.map((d) => de(da, d.k)?.orders || 0), t: porDia.dias.map((d) => { const x = de(da, d.k); return x && x.orders ? Math.round(x.sales / x.orders) : null; }) };
          cB = ant ? { s: porDia.dias.map((d) => (d.c ? de(db, d.c)?.sales || 0 : null)), o: porDia.dias.map((d) => (d.c ? de(db, d.c)?.orders || 0 : null)), t: porDia.dias.map((d) => { const x = de(db, d.c); return x && x.orders ? Math.round(x.sales / x.orders) : null; }) } : null;
        } else {
          const con = [...(hoy.hourly || []), ...(ant?.hourly || [])].filter((h) => h.sales > 0 || h.orders > 0).map((h) => h.hour);
          const lo = con.length ? Math.min(11, ...con) : 11;
          const hi = Math.max(con.length ? Math.max(...con) : 15, periodo === "hoy" && nowH != null ? nowH : 0, 15);
          cA = porHora(hoy.hourly, periodo === "hoy" ? nowH : null, lo, hi);
          cB = ant ? porHora(ant.hourly, null, lo, hi) : null;
        }
        // Ventas con proyección: la curva se alarga hasta el final del período (o la última hora en que se suele vender)
        // y sigue punteada desde el último punto real.
        let cvV: Curva = { a: cA.s, b: cB?.s ?? null };
        if (pj) {
          let a = cA.s, b = cB?.s ?? null, p: (number | null)[] = [];
          if (porDia) {
            const fut: string[] = [];
            for (let d = masD(tHoy, 1); d <= pj.hasta; d = masD(d, 1)) fut.push(d);
            const k = porDia.dias.length - 1;
            a = [...cA.s, ...fut.map(() => null)];
            b = cB ? [...cB.s, ...fut.map(() => null)] : null;
            p = [...cA.s.slice(0, k).map(() => null), cA.s[k] ?? 0, ...fut.map((d) => pj.dias[d] || 0)];
          } else if (nowH != null) {
            const sh = pj.horas.reduce((x, y) => x + y, 0);
            const ult = pj.horas.reduce((u, v, i) => (v > sh * 0.015 ? i : u), -1);
            const con = [...(hoy.hourly || []), ...(ant?.hourly || [])].filter((h) => h.sales > 0 || h.orders > 0).map((h) => h.hour);
            const lo = con.length ? Math.min(11, ...con) : 11;
            const hi = Math.max(con.length ? Math.max(...con) : 15, nowH, 15, ult);
            a = porHora(hoy.hourly, nowH, lo, hi).s;
            b = ant ? porHora(ant.hourly, null, lo, hi).s : null;
            p = a.map((v, i) => (lo + i < nowH ? null : lo + i === nowH ? v ?? 0 : pj.horas[lo + i] || 0));
          }
          const futuro = p.slice(p.findIndex((v) => v != null) + 1).reduce<number>((x, y) => x + (y || 0), 0);
          const banda = futuro > 0 ? Math.min(0.5, Math.max(0.05, (pj.hi - pj.total) / futuro)) : 0;
          cvV = { a, b, p, banda, fin: corto(pj.total) };
        }
        const eb = periodo === "hoy" ? fecha.larga : pCorto;
        return <KpiHero eb={eb} desc={detalle} pj={pjVista}
          curvas={{ ventas: { a: cA.s, b: cB?.s ?? null }, proyeccion: cvV, pedidos: { a: cA.o, b: cB?.o ?? null }, ticket: { a: cA.t, b: cB?.t ?? null } }}
          tabs={{
            ventas: { label: "Ventas", corto: "Ventas", value: fmt(hoy.productSales), color: "#E9A23B", d: <Delta v={ant ? pct(hoy.productSales, ant.productSales) : null} vs={P.vs} vsc={P.vsc} cmp={ant ? fmt(ant.productSales) : undefined} sd={P.pas} />, mini: dlt(ant ? pct(hoy.productSales, ant.productSales) : null) },
            pedidos: { label: "Pedidos", corto: "Pedidos", value: hoy.ordersCount.toLocaleString("es-CL"), color: "#16A34A", d: ant ? <Delta v={hoy.ordersCount - ant.ordersCount} unit={Math.abs(hoy.ordersCount - ant.ordersCount) === 1 ? " pedido" : " pedidos"} vs={P.vs} vsc={P.vsc} cmp={`${ant.ordersCount} ${ant.ordersCount === 1 ? "pedido" : "pedidos"}`} /> : <Delta v={null} sd={P.pas} />, mini: dlt(dPed, Math.abs(dPed ?? 0) === 1 ? " pedido" : " pedidos") },
            ticket: { label: "Ticket promedio", corto: "Ticket", value: fmt(tk), color: "#3B82F6", d: <Delta v={ant ? pct(tk, tkA) : null} vs={P.vs} vsc={P.vsc} cmp={ant ? fmt(tkA) : undefined} sd={P.pas} />, mini: dlt(ant ? pct(tk, tkA) : null) },
            descuentos: { label: "Descuentos", corto: "Descuentos", value: fmt(hoy.discountTotal || 0), color: "#8B5CF6", d: <em className="q-kd">{descs.length ? `En ${descs.length} ${descs.length === 1 ? "canal" : "canales"} · cupones y promos` : "Cupones y promos"}</em>, mini: <em className="q-kh-md0">{descs.length ? `${descs.length} ${descs.length === 1 ? "canal" : "canales"}` : "sin descuentos"}</em> },
          }} />;
      })()}
      </div>
      {/* Varias sucursales: Delivery al lado de «Ventas por sucursal», en dos columnas en el computador. Una sucursal:
          Delivery solo, a lo ancho (dueño, dic 2026). El gráfico «Ventas por hora / por día» salió del Inicio. */}
      {dlBox ? (
        <div className={ladoDl ? `q-i2 q-dlps${porSuc ? " q-dlpm" : ""}` : undefined}>
          <div className={`q-dlw${cargando ? " q-dim" : ""}`}>{dlBox}</div>
          {ladoDl && (porSuc ? ladoDl : <div className="q-dk">{ladoDl}</div>)}
        </div>
      ) : porSuc && attBox}
      {(canales.length > 0 || top.length > 0 || cargando) && <div className={`q-i2${cargando ? " q-dim" : ""}`}>
        {/* Una sucursal: primero «Lo más vendido» y después «Ventas por canal» (dueño, dic 2026). */}
        {porSuc ? <>
          <Box title="Ventas por canal" mas={{ href: repUrl("ventas") }}>{canales.length ? <Bars rows={canales} /> : <p className="q-note" style={{ margin: "0 18px 16px" }}>{periodo === "hoy" ? "Aún no hay ventas hoy." : `Sin ventas ${P.corto}.`}</p>}</Box>
          <Box title={top.length ? undefined : `Lo más vendido ${P.corto}`} mas={{ href: repUrl("platos") }}>{top.length ? <TopVentas titulo={`Lo más vendido ${P.corto}`} rows={top} porCanal={hoy.productsBy} /> : <p className="q-note" style={{ margin: "0 18px 16px" }}>{periodo === "hoy" ? "Aún no hay ventas hoy." : `Sin ventas ${P.corto}.`}</p>}</Box>
        </> : <>
          <Box title={top.length ? undefined : `Lo más vendido ${P.corto}`} mas={{ href: repUrl("platos") }}>{top.length ? <TopVentas titulo={`Lo más vendido ${P.corto}`} rows={top} porCanal={hoy.productsBy} /> : <p className="q-note" style={{ margin: "0 18px 16px" }}>{periodo === "hoy" ? "Aún no hay ventas hoy." : `Sin ventas ${P.corto}.`}</p>}</Box>
          <Box title="Ventas por canal" mas={{ href: repUrl("ventas") }}>{canales.length ? <Bars rows={canales} /> : <p className="q-note" style={{ margin: "0 18px 16px" }}>{periodo === "hoy" ? "Aún no hay ventas hoy." : `Sin ventas ${P.corto}.`}</p>}</Box>
        </>}
      </div>}
      {/* Orden (dueño, dic 2026): ventas → delivery → lo más vendido → ventas por canal → últimas valoraciones → carta
          digital → los otros módulos. */}
      {cmtBox}
      {cartaBox}
      {wspBox}
      {loyBox}
      </> : <>
      {porSuc ? cmtBox : cmtBox && <div className="q-i2">{cmtBox}<div /></div>}
      {cartaBox}
      {wspBox}
      {loyBox}
      </>}
      {valoracion && <ValoracionPanel id={valoracion.id} inicial={cmts.find((x) => x.id === valoracion.id)} onClose={() => setValoracion(null)} />}
      {links.length > 0 && <><div className="q-eb2">Tus accesos directos</div>
        <div className="q-lnk q-lnkr">{links.map(([n, u]) => <a key={n} href={`https://${u}`} target="_blank" rel="noopener noreferrer"><span><b>{n}</b><small>{u}</small></span><ExternalLink /></a>)}</div></>}
    </div>
  );
}

/** Favicon de la marca; si no tiene o no carga, un circulito con la inicial de su nombre. */
function IconoMarca({ url, inicial }: { url: string | null; inicial: string }) {
  const [falla, setFalla] = useState(false);
  if (!url || falla) return <span className="q-suc-ic q-suc-in" aria-hidden>{inicial}</span>;
  return <img src={url} alt="" className="q-suc-ic" onError={() => setFalla(true)} />;
}

/** Vista «Todas»: cuánto vendió cada sucursal en el período, con su comparación. */
function PorSucursal({ filas, nombres, iconos, corto, vs, cargando, compacto, entrega }: { filas: Suc[]; nombres: Record<string, string>; iconos: Record<string, { url: string | null; inicial: string }>; corto: string; vs: string; cargando: boolean; compacto?: boolean; entrega?: Record<string, { pedidos: number; promedio: number | null; prometido: number | null }> }) {
  const fs = [...filas].sort((a, b) => b.ventas - a.ventas);
  const m = Math.max(1, ...fs.map((x) => x.ventas));
  return (
    <Box title={`Ventas por sucursal ${corto}`} className={cargando ? "q-dim" : undefined} mas={{ href: "/panel/analytics?pestana=ventas" }}>
      <div className={`q-suc${compacto ? " q-succ" : ""}`}>
        {fs.map((x) => {
          const d = x.antes != null ? pct(x.ventas, x.antes) : null;
          return (
            <div key={x.id} className="q-suc-go" role="button" tabIndex={0} title={`Ver ${nombres[x.id] || "sucursal"}`}
              onClick={() => window.dispatchEvent(new CustomEvent("qc:elegir-sucursal", { detail: x.id }))}
              onKeyDown={(e) => { if (e.key === "Enter") window.dispatchEvent(new CustomEvent("qc:elegir-sucursal", { detail: x.id })); }}>
              <span className="q-suc-n"><b>{iconos[x.id] && <IconoMarca {...iconos[x.id]} />}{nombres[x.id] || "Sucursal"}</b><small><NumVivo v={String(x.pedidos)} /> {x.pedidos === 1 ? "pedido" : "pedidos"}{x.pedidos > 0 ? <> · <NumVivo v={fmt(Math.round(x.ventas / x.pedidos))} /> ticket promedio</> : ""}</small>
</span>
              <span className="q-tr"><i style={{ width: `${(x.ventas / m) * 100}%` }} /></span>
              <span className="q-suc-v"><b><NumVivo v={fmt(x.ventas)} /></b>{x.antes != null || d != null ? <span className="q-suc-d">{x.antes != null ? <em className="q-suc-a" title={`Vendió ${fmt(x.antes)} ${vs.toLowerCase()}`}>{fmt(x.antes)}</em> : null}{d != null ? <small className={d >= 0 ? "q-up" : "q-dn"} title={`vs ${vs.toLowerCase()}`}>{d >= 0 ? "▲" : "▼"} {Math.abs(d)}%</small> : null}</span> : null}</span>
            </div>
          );
        })}
      </div>
    </Box>
  );
}

export function Styles() {
  return <style>{`
    .q-dm-ov{position:fixed;inset:0;z-index:80;background:rgba(87,83,78,.45);display:flex;align-items:center;justify-content:center;padding:16px}
    .q-dm{background:#fff;border-radius:20px;padding:26px 24px 20px;width:100%;max-width:440px;max-height:calc(100dvh - 32px);overflow:auto;box-shadow:0 24px 60px -20px rgba(87,83,78,.5)}
    .q-dm-ic{width:44px;height:44px;border-radius:13px;background:var(--amber-tint);color:var(--amber-ink);display:flex;align-items:center;justify-content:center;margin-bottom:12px}.q-dm-ic svg{width:21px;height:21px}
    .q-dm h3{margin:0;font-size:19px;font-weight:800;letter-spacing:-.02em}
    .q-dm>p{margin:4px 0 16px;color:var(--ink3);font-size:13.5px}
    .q-dm-f{display:block;margin-bottom:12px}
    .q-dm-f span{display:flex;align-items:center;gap:8px;font-weight:600;font-size:13.5px;margin-bottom:5px}
    .q-dm-f em{font-style:normal;font-size:11px;font-weight:700;color:var(--amber-ink);background:var(--amber-tint);border-radius:99px;padding:1px 8px}
    .q-dm-ad input{background:#fff!important;border:0!important;box-shadow:inset 0 0 0 1px var(--pline);border-radius:10px!important;font-size:14px!important;color:var(--ink)!important}
    .q-dm-f input{width:100%;padding:10px 12px;border-radius:10px;border:0;box-shadow:inset 0 0 0 1px var(--pline);font:inherit;color:var(--ink);outline:none}
    .q-dm-f.falta input{box-shadow:inset 0 0 0 1.5px #F5C451;background:#FFFCF4}
    .q-dm-f input:focus{box-shadow:inset 0 0 0 2px var(--amber)}
    .q-dm-f small{display:block;font-size:12px;color:var(--ink3);margin-top:4px}
    .q-dm-err{color:#B91C1C;font-size:13px;margin:0 0 8px}
    .q-dm-a{display:flex;justify-content:flex-end;gap:8px;margin-top:6px}
    /* Bloques por canal (dic 2026): Tus ventas, Pedidos por WhatsApp, Tu carta digital. */
    .q-blq{margin-top:30px}
    .q-blh{display:flex;align-items:center;gap:10px;margin:0 0 2px}.q-blh0{margin-top:22px}
    .q-bli{width:32px;height:32px;border-radius:10px;background:#FFF1D1;color:#B07400;display:grid;place-items:center;flex:none}.q-bli svg{width:17px;height:17px}
    .q-blh h2{margin:0;font-size:17px;font-weight:800;letter-spacing:-.01em;color:var(--ink)}.q-blh small{color:var(--ink3);font-size:12.5px}
    .q-blh a{margin-left:auto;display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:600;color:#A86E00!important;text-decoration:none;white-space:nowrap}.q-blh a svg{width:14px;height:14px}
    .q-blh+.q-kc{margin-top:12px}
    .q-ly{margin-top:12px;display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,2fr);background:#fff;border:1px solid var(--line);border-radius:16px;overflow:hidden}
    .q-ly-h{display:flex;align-items:center;gap:14px;padding:18px 20px;background:linear-gradient(135deg,#FFF8E6 0%,#FFFDF7 100%);border-right:1px solid var(--line)}
    .q-ly-i{width:44px;height:44px;border-radius:14px;background:#FFF4D6;border:1px solid #F7DD9A;color:#A86E00;display:grid;place-items:center;flex:none}.q-ly-i svg{width:22px;height:22px}
    .q-ly-h b{display:block;font-size:30px;font-weight:800;letter-spacing:-.02em;line-height:1.05;color:var(--ink);font-variant-numeric:tabular-nums}
    .q-ly-h small{display:block;margin-top:3px;font-size:13px;font-weight:600;color:var(--ink3)}
    .q-ly-s{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
    .q-ly-s>div{padding:16px 18px;min-width:0;display:flex;flex-direction:column;gap:4px}.q-ly-s>div+div{border-left:1px solid var(--line)}
    .q-ly-s small{font-size:12.5px;font-weight:600;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .q-ly-s b{font-size:22px;font-weight:800;letter-spacing:-.01em;color:var(--ink);font-variant-numeric:tabular-nums}
    .q-ly-s .q-kd{font-size:12px}.q-ly-lc{display:none}.q-ly-s .q-kdv,.q-ly-s .q-kdc{display:none}
    @media(max-width:700px){.q-ly{grid-template-columns:1fr}.q-ly-h{border-right:0;border-bottom:1px solid var(--line);padding:16px}
      .q-ly-s>div{padding:12px 10px 13px;align-items:center;text-align:center}.q-ly-s small{font-size:12px}.q-ly-l{display:none}.q-ly-lc{display:inline}.q-ly-s b{font-size:20px}.q-ly-s .q-kd{font-size:11px}}
    .q-sr{padding:6px 18px 14px}.q-srb{display:flex;align-items:flex-end;gap:4px;height:150px}
    .q-srb>div{flex:1;height:100%;display:flex;align-items:flex-end;justify-content:center}.q-srb i{display:block;width:78%;max-width:34px;border-radius:5px 5px 0 0;background:#FDD97A}.q-srb i.mx{background:#FEAC01}
    .q-srx{display:flex;gap:4px;margin-top:6px}.q-srx span{flex:1;text-align:center;font-size:11px;color:var(--ink3);white-space:nowrap}
    @media(max-width:700px){.q-blh small{display:none}}
    /* Saludo más discreto que el título de una sección: lo importante en Inicio son los números. */
    .q .q-h1{font-size:22px;font-weight:700;letter-spacing:-.02em;margin:0 0 3px;color:var(--ink)}
    .q-skel{background:#F3F1EC;border-radius:14px;margin-bottom:14px;animation:qsk 1.2s ease-in-out infinite}@keyframes qsk{50%{opacity:.55}}
    .q-kc{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:18px 0 14px}
    .q-kc5{grid-template-columns:repeat(6,minmax(0,1fr))}.q-kc5>.q-k:first-child{grid-column:span 2}
    .q-kc .q-kx .q-kxb{display:inline;font:600 11.5px/1.4 Inter,system-ui,sans-serif;color:#0E9384;letter-spacing:0;margin:0}
    .q-k{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px 16px;position:relative;overflow:hidden;min-width:0}
    .q-k:before{content:"";position:absolute;left:0;top:14px;bottom:14px;width:3px;border-radius:0 3px 3px 0;background:var(--c)}
    .q-k small{display:block;color:var(--ink3);font-size:12.5px;font-weight:600}.q-k b{display:block;font-size:24px;font-weight:700;letter-spacing:-.02em;margin:4px 0 2px;font-variant-numeric:tabular-nums;color:var(--ink)}
    .q-kd{font-style:normal;font-size:12.5px;font-weight:600;color:var(--ink3)}.q-kd.q-up{color:#15803d}.q-kd.q-dn{color:#DC2626}.q-rec{position:relative;overflow:hidden;display:flex;gap:16px;align-items:center;background:radial-gradient(120% 140% at 0% 0%,#FFE7A3 0%,#FFF3D1 38%,#FFFBF0 75%);border:1px solid #F8CF6B;border-radius:18px;padding:16px 44px 16px 16px;margin:18px 0 16px;box-shadow:0 1px 3px rgba(120,80,0,.06);animation:qrec .55s cubic-bezier(.2,1.3,.4,1)}
    .q-rec-c{flex:none;width:64px;height:64px;animation:qcopa 2.6s ease-in-out infinite}
    .q-rec-c .q-sp{transform-origin:center;transform-box:fill-box;animation:qsp 1.8s ease-in-out infinite}.q-rec-c .q-sp2{animation-delay:.6s}.q-rec-c .q-sp3{animation-delay:1.2s}
    .q-rec-t{position:relative;z-index:1;min-width:0}.q-rec b{display:block;font-size:16px;color:#57534E;font-weight:800;line-height:1.3}.q-rec-t span{display:block;font-size:13px;color:#78716C;margin-top:3px;line-height:1.45}
    .q-rec-l{list-style:none;margin:8px 0 0;padding:0;display:grid}.q-rec-l li{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:7px 0;border-top:1px solid rgba(180,83,9,.12);font-size:13px;color:#57534E}
    .q-rec .q-rec-l b{display:block;font-size:13.5px;font-weight:700;min-width:0}.q-rec-l span{text-align:right;font-weight:700;color:#292524;font-variant-numeric:tabular-nums;white-space:nowrap}.q-rec-l em{display:block;font-style:normal;font-weight:500;font-size:11.5px;color:#A8A29E}
    .q-rec-x{position:absolute;top:8px;right:10px;z-index:2;width:28px;height:28px;border:0;border-radius:50%;background:rgba(255,255,255,.7);color:#A8A29E;font-size:18px;line-height:1;cursor:pointer}.q-rec-x:hover{background:#fff;color:#57534E}
    .q-rec-cf{position:absolute;top:0;bottom:0;left:0;width:96px;pointer-events:none;background:radial-gradient(circle,#FEAC01 2px,transparent 2.5px) 78% 22%/100% 100% no-repeat,radial-gradient(circle,#F472B6 2px,transparent 2.5px) 88% 70%/100% 100% no-repeat,radial-gradient(circle,#60A5FA 2.5px,transparent 3px) 70% 82%/100% 100% no-repeat,radial-gradient(circle,#34D399 2px,transparent 2.5px) 95% 35%/100% 100% no-repeat,radial-gradient(circle,#FEAC01 1.5px,transparent 2px) 64% 12%/100% 100% no-repeat,radial-gradient(circle,#F472B6 1.5px,transparent 2px) 58% 90%/100% 100% no-repeat;opacity:.75}
    @keyframes qcopa{0%,100%{transform:translateY(0) rotate(-3deg)}50%{transform:translateY(-3px) rotate(3deg)}}@keyframes qsp{0%,100%{opacity:.2;transform:scale(.5)}50%{opacity:1;transform:scale(1)}}
    @media(max-width:600px){.q-rec{gap:12px;padding:14px 40px 14px 12px}.q-rec-c{width:52px;height:52px}.q-rec b{font-size:15px}}
    @keyframes qrec{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}
    .q-suc .q-suc-n small.q-suc-t .q-suc-ti{display:inline-block;vertical-align:-2px;margin-right:5px;color:#A8A29E}.q-suc-rn{font-style:normal;color:#A8A29E}.q .q-suc .q-suc-n small.q-suc-t{display:block;margin-top:3px;white-space:normal}.q-suc .q-suc-n .q-suc-t b{display:inline;font-size:inherit;font-weight:700;color:#57534E;margin:0}
    .q-kdv,.q-kdc,.q-kdvc{color:var(--ink3);font-weight:500}.q-kdvc{display:none}
    .q-dl{position:relative;overflow:hidden;background:#fff;border:1px solid var(--line);border-radius:18px;padding:16px 18px;margin:12px 0 14px;container:qdl/inline-size}
    /* Delivery + Ventas por sucursal: 2 columnas solo en pantallas anchas; en celular y tablet una columna, con
       «Ventas por sucursal» primero (dueño, dic 2026). */
    .q-dlps{margin-top:12px}
    .q-dlps.q-dlpm>.q-dlw{order:2}
    @media(min-width:1200px){.q-dlps.q-dlpm{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr)}}
    @media(max-width:1199px){.q-dlps.q-dlpm{grid-template-columns:minmax(0,1fr)}}
    .q-dlps>.q-dlw{min-width:0;display:flex;flex-direction:column}.q-dlps .q-dl{margin:0;flex:1}
    .q-dl-h{display:flex;align-items:center;flex-wrap:wrap;gap:6px 7px;font-size:13.5px;font-weight:600;color:var(--ink2)}.q-dl-h .q-dl-c{margin-left:auto}.q-dl-h svg{color:var(--ink3)}
    .q-dl-st{display:grid;grid-template-columns:repeat(auto-fit,minmax(0,1fr));grid-auto-flow:column;gap:10px;margin:12px 0 0}
    .q-dl-st div{background:#FAFAF9;border-radius:12px;padding:10px 12px;min-width:0}.q-dl-st small{display:block;font-size:11.5px;color:var(--ink3);font-weight:600}
    .q-dl-st b{display:block;font-size:22px;font-weight:800;letter-spacing:-.02em;margin-top:2px;font-variant-numeric:tabular-nums;color:#292524}
    .q-dl-c{display:inline-flex;white-space:nowrap;font-size:11.5px;font-weight:700;padding:2px 9px;border-radius:99px;background:#F0FDF4;color:#15803D;border:1px solid #DCFCE7}.q-dl-c i{font-style:normal;font-weight:500}
    /* Si la pastilla no cabe al lado del título, baja alineada a la izquierda (no suelta a la derecha). */
    @container qdl (max-width:340px){.q-dl-h .q-dl-c{margin-left:0}}.q-dl-c.dn{background:#FEF6F6;color:#DC2626;border-color:#FDE2E2}
    .q-dl-tb{margin-top:10px}.q-dl-tb>div{display:grid;grid-template-columns:1fr 52px 66px 84px;gap:6px;align-items:center;padding:8px 0;border-top:1px solid #F5F5F4;font-size:13px}
    .q-dl-tb .h{font-size:11px;color:#A8A29E;font-weight:700;letter-spacing:.04em;text-transform:uppercase;border:0;padding-bottom:2px}
    .q-dl-tb span{text-align:right;font-variant-numeric:tabular-nums}.q-dl-tb .h span:first-child{text-align:left}.q-dl-tb b{font-weight:600;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    @media(max-width:600px){.q-dl-st b{font-size:17px}.q-dl-tb>div{grid-template-columns:1fr 34px 54px 72px;font-size:12.5px}}
    .q-kh{position:relative;overflow:hidden;border-radius:22px;border:1px solid #EFE7D6;background:radial-gradient(120% 90% at 0% 0%,#FBEFD6 0%,#FCF6EA 40%,#FFFFFF 78%);padding:20px 22px 0;margin:18px 0 14px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,44%);gap:0 28px}
    .q-kh-tb{grid-column:1/-1;display:flex;gap:22px;border-bottom:1px solid #EDE9E1;overflow-x:auto;overflow-y:hidden;overscroll-behavior:contain;touch-action:pan-x;scrollbar-width:none}.q-kh-tb::-webkit-scrollbar{display:none}
    .q .q-kh-tb button{all:unset;cursor:pointer;padding:0 0 11px;font-size:15px;font-weight:600;color:#A8A29E;white-space:nowrap;position:relative}
    .q .q-kh-tb button.on{color:#44403C}.q .q-kh-tb button.on:after{content:"";position:absolute;left:0;right:0;bottom:0;height:3px;border-radius:3px;background:#F0B03A}
    .q .q-kh-tb button:focus-visible{outline:2px solid #F0B03A;outline-offset:3px;border-radius:4px}
    .q-kh-c{display:none}
    .q-kh-iz{padding:16px 0 20px;min-width:0}.q-kh-sc .q-kh-iz{grid-column:1/-1}
    .q-kh-eb{display:block;font-size:11.5px;font-weight:700;letter-spacing:.08em;color:#A8A29E;text-transform:uppercase}
    .q .q-kh-n{display:block;font-size:48px;font-weight:800;line-height:1.05;letter-spacing:-.03em;color:#44403C;font-variant-numeric:tabular-nums;margin:6px 0 6px}
    .q-kh-d .q-kd{font-size:13px}.q-kh-d .q-kd,.q-kh-d .q-kd .q-kdc,.q-kh-d .q-kd .q-kdv,.q-kh-d .q-kd .q-kdvc{color:#A8A29E;font-weight:500}.q-kh-d .q-kd.q-up .q-kdn{color:#15803d;font-weight:700}.q-kh-d .q-kd.q-dn .q-kdn{color:#DC2626;font-weight:700}
    .q-kh-ds{max-width:420px}
    .q-kh-mi{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:16px}
    .q .q-kh-mi button{all:unset;cursor:pointer;background:rgba(255,255,255,.82);border:1px solid #EEEAE3;border-radius:16px;padding:11px 12px;min-width:0;transition:border-color .15s,box-shadow .15s}
    .q .q-kh-mi button:hover{border-color:#E7DCC4;box-shadow:0 4px 14px rgba(120,90,30,.07)}.q .q-kh-mi button:focus-visible{outline:2px solid #F0B03A;outline-offset:2px}
    .q-kh-mi small{display:flex;align-items:center;gap:6px;font-size:12px;color:#78716C;font-weight:600;white-space:nowrap;overflow:hidden}
    .q-kh-mi small i{width:7px;height:7px;border-radius:50%;flex:none}
    .q .q-kh-mi b{display:block;font-size:20px;font-weight:800;margin:3px 0 1px;color:#44403C;letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .q-kh-mi em{display:block;font-style:normal;font-size:11.5px;font-weight:700;white-space:nowrap}
    .q-kh-mu{color:#15803D}.q-kh-mdn{color:#DC2626}.q-kh-md0{color:#A8A29E;font-weight:600!important}
    .q-kh-de{align-self:end;min-width:0;margin-right:-22px}
    .q-kh-cv{display:block;width:100%;height:190px}.q-kh-cv0{height:24px}
    .q-kh-cw{position:relative}
    .q-pj-a{display:flex;gap:10px;align-items:flex-start;margin-top:12px;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.7);border:1px dashed #EBD9AE;max-width:440px}
    .q-pj-ic{width:26px;height:26px;border-radius:8px;background:#FFF4D6;border:1px solid #F7DD9A;color:#A86E00;display:grid;place-items:center;flex:none}
    .q-pj-a>span:last-child{font-size:14px;color:#57534E;line-height:1.35;min-width:0}.q .q-pj-a b{font-weight:800;color:#44403C;white-space:nowrap}.q-pj-a small{display:block;font-size:12px;color:#A8A29E;margin-top:1px}
    .q-pj-det{margin-top:14px}.q-pj-det summary{cursor:pointer;font-size:12.5px;font-weight:700;color:#A86E00;list-style:none;padding:2px}.q-pj-det summary::-webkit-details-marker{display:none}.q-pj-det summary::after{content:" ▾"}.q-pj-det:not([open]) summary::after{content:" ▸"}
    .q-pj-l{list-style:none;margin:6px 0 0;padding:0;display:grid;gap:7px}
    .q-pj-l li{display:grid;grid-template-columns:minmax(0,110px) minmax(0,1fr) auto auto;gap:10px;align-items:center;font-size:12.5px;color:#57534E}
    .q .q-pj-l li b{font-size:13px;font-weight:700;color:#44403C;font-variant-numeric:tabular-nums;white-space:nowrap}.q-pj-l li small{color:#A8A29E;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
    .q-pj-sn{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}
    .q-pj-bar{display:block;height:6px;border-radius:9px;background:#F1ECE2;overflow:hidden}.q-pj-bar i{display:block;height:100%;border-radius:9px;background:linear-gradient(90deg,#F6C35F,#E2A53B)}
    .q-pj-hoy{position:absolute;width:9px;height:9px;border-radius:50%;background:#fff;border:2.5px solid #E2A53B;transform:translate(-50%,-50%);pointer-events:none}
    .q-pj-fin{position:absolute;right:8px;transform:translateY(-130%);font-size:11.5px;font-weight:800;color:#A86E00;background:#FFF4D6;border:1px solid #F7DD9A;border-radius:999px;padding:2px 8px;white-space:nowrap;pointer-events:none}
    @media(min-width:901px){
      .q .q-pj-c{display:none}.q .q-pj-nd{display:block}
      .q-pj-col{align-self:stretch;display:flex;flex-direction:column;justify-content:space-between}
      .q-pj-d{padding:18px 22px 6px 0}.q-pj-d .q-pj-a{margin-top:0;max-width:none}
      .q-pj-de{flex:1;min-height:190px;display:flex}.q-pj-de>.q-kh-cw{flex:1;display:flex}.q-pj-de .q-kh-cv{height:auto;flex:1;min-height:190px}
    }
    .q-pj-nd{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}.q-pj-nd>div:first-child{min-width:0}
    .q-pj-c{flex:none;width:116px;margin-top:6px;padding:9px 10px;border-radius:14px;background:#fff;border:1px solid #EEEAE3;box-shadow:0 4px 14px rgba(120,90,30,.07)}
    .q-pj-c small{display:flex;align-items:center;gap:4px;font-size:10.5px;font-weight:700;color:#A86E00;white-space:nowrap;overflow:hidden}
    .q .q-pj-c b{display:block;font-size:19px;font-weight:800;color:#44403C;letter-spacing:-.02em;margin:3px 0 6px;white-space:nowrap}
    .q-pj-c em{display:block;font-style:normal;font-size:10.5px;font-weight:700;color:#A86E00;margin-top:4px;white-space:nowrap}
    @media(max-width:900px){.q .q-pj-nd .q-kh-n{font-size:clamp(28px,9vw,36px)}}
    @media(max-width:900px){.q-pj-d{display:none}.q-pj-l{gap:10px}.q-pj-l li{grid-template-columns:minmax(0,1fr) auto auto;grid-template-areas:"n v p" "b b b";gap:4px 8px}.q-pj-sn{grid-area:n}.q .q-pj-l li b{grid-area:v}.q-pj-l li small{grid-area:p}.q-pj-l .q-pj-bar{grid-area:b;height:5px}}
    @media(max-width:900px){
      .q-kh{grid-template-columns:minmax(0,1fr);padding:18px 16px 0;margin:14px 0 12px}
      .q-kh-tb{gap:18px}.q-kh-l{display:none}.q-kh-c{display:inline}
      .q .q-kh-n{font-size:40px}
      .q-kh-iz{padding:14px 0 6px}
      .q-kh-mi{gap:7px;margin-top:14px}.q .q-kh-mi button{padding:10px 9px}.q .q-kh-mi b{font-size:16px}.q-kh-mi small{font-size:11.5px;gap:5px}
      .q-kh-de{margin:0 -16px}.q-kh-cv{height:88px}.q-kh-cv0{display:none}
    }
    .q-kx{display:block;margin-top:6px;font-size:11.5px;color:var(--ink3);line-height:1.4}
    .q-kx:has(.q-kxr){display:grid;gap:8px;margin-top:8px}.q-kxr{display:block;min-width:0}
    .q-kxt{display:flex;justify-content:space-between;align-items:baseline;gap:6px}.q-kxt>span{font-size:12px;font-weight:600;color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
    .q .q-kx .q-kxt b{font:700 12px/1.4 Inter,system-ui,sans-serif;letter-spacing:0;color:var(--ink2);flex:none;margin:0;font-variant-numeric:tabular-nums}
    .q-kxr em{display:block;font-style:normal;font-size:11px;color:var(--mute);margin-top:1px}
    .q-kxr i{display:block;height:4px;border-radius:9px;background:#F1EEFB;margin-top:4px;overflow:hidden}.q-kxr i u{display:block;height:100%;border-radius:9px;background:#A78BFA}
    .q-kxl{display:flex;justify-content:space-between;gap:8px}.q-kxl>span{min-width:0}.q-kx .q-kxl b{font:600 11.5px/1.5 Inter,system-ui,sans-serif;letter-spacing:0;color:var(--ink2);flex:none;margin:0}.q-kxl+.q-kxl{margin-top:2px}
    .q-i2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;margin-bottom:14px}.q-i2 .q-box{margin:0}
    .q-i2w{grid-template-columns:minmax(0,1.7fr) minmax(0,1fr)}.q-i2w.q-i2s{grid-template-columns:minmax(0,1fr) minmax(0,1.7fr)}
    .q-chh{display:flex;align-items:flex-start;gap:12px;padding:16px 18px 6px}.q-chh>div{flex:1;min-width:0}.q-chh b{display:block}.q-chh small{color:var(--ink3);font-size:12.5px}
    .q-bch{position:relative;height:220px;margin:8px 22px 34px 82px}
    .q-bgrid>div{position:absolute;left:0;right:0;border-top:1px solid #F3F1EC}.q-bgrid span{position:absolute;left:-74px;top:-8px;width:62px;white-space:nowrap;text-align:right;font-size:11px;color:var(--ink3);font-variant-numeric:tabular-nums}
    .q-bcols{position:absolute;inset:0;display:grid;gap:4px}
    .q-bcol{position:relative;display:flex;align-items:flex-end;justify-content:center;outline:none}
    .q-bcol i{display:block;width:70%;max-width:26px;background:#FEAC01;border-radius:4px 4px 0 0;min-height:2px}
    .q-bcol:hover i,.q-bcol:focus i{background:#FEAC01}
    .q-bnd{color:#D6D3CD;font-size:12px;line-height:1}
    .q-bcol em{position:absolute;top:100%;left:0;right:0;text-align:center;font-style:normal;font-size:11px;color:var(--ink3);margin-top:6px;line-height:1.2}.q-bcol em b{color:#8A5A00;font-weight:700}
    .q-btip{display:none;position:absolute;bottom:calc(100% + 6px);left:50%;transform:translateX(-50%);background:#57534E;color:#fff;font-size:12px;padding:7px 10px;border-radius:8px;white-space:nowrap;z-index:3;pointer-events:none}
    .q-bcol:hover .q-btip,.q-bcol:focus .q-btip{display:block}.q-bcol .q-btip{bottom:auto;top:-10px;transform:translate(-50%,-100%)}
    .q-bcol .q-btip.l{left:0;transform:translate(0,-100%)}.q-bcol .q-btip.r{left:auto;right:0;transform:translate(0,-100%)}
    .q-ar{display:flex;align-items:center;gap:10px;padding:10px 18px;border-top:1px solid #F3F1EC;font-size:13.5px}.q-ar:first-of-type{border-top:0}
    .q-ar i{width:8px;height:8px;border-radius:50%;flex:none}.q-ar span{flex:1;min-width:0}.q-sm{padding:6px 11px;font-size:12.5px}
    .q-att{padding-bottom:6px}
    .q-chb{padding:10px 18px 14px}.q-chb>div{display:grid;grid-template-columns:140px 1fr 96px;align-items:center;gap:12px;padding:6px 0;font-size:13.5px}
    .q-tr{height:10px;background:#F3F1EC;border-radius:9px;overflow:hidden}.q-tr i{display:block;height:100%;background:#FEAC01;border-radius:0 4px 4px 0;transition:width .9s cubic-bezier(.2,.7,.2,1)}
    .q-nv{font-variant-numeric:tabular-nums}
    .q-v{text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
    .q-tp{display:flex;align-items:center;gap:10px;padding:8px 18px;border-top:1px solid #F3F1EC;font-size:13.5px}.q-eb+.q-tp{border-top:0}
    .q-n{width:22px;height:22px;border-radius:50%;background:var(--amber-tint);color:#8A5A00;font-size:12px;font-weight:700;display:grid;place-items:center;flex:none}
    .q-tn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.q-tp b{font-variant-numeric:tabular-nums}
    .q-suc{padding:0 18px 12px}.q-suc>div{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) 120px;align-items:center;gap:14px;padding:10px 0;border-top:1px solid #F3F1EC}.q-suc>div:first-child{border-top:0}.q-suc>.q-suc-go{cursor:pointer;margin:0 -10px;padding-left:10px;padding-right:10px;border-radius:12px;transition:background .15s}.q-suc>.q-suc-go:hover{background:#FAF8F4}
    .q-suc-ic{display:inline-block!important;width:16px;height:16px;border-radius:4px;object-fit:contain;vertical-align:-3px;margin-right:7px}.q-suc-in{display:inline-grid!important;vertical-align:middle;position:relative;top:-2px;place-items:center;border-radius:50%;background:#FFF1D1;color:#A86E00;font-size:9.5px;font-weight:800;line-height:1}.q-suc-n b{display:block;font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.q-suc-n small{display:block;font-size:12px;color:var(--ink3)}
    .q-succ>div{grid-template-columns:minmax(0,1fr) auto;row-gap:7px;column-gap:12px}.q-succ .q-tr{grid-column:1/-1;grid-row:2;display:block!important}.q-succ .q-suc-v{grid-column:2;grid-row:1}
    .q-suc-v{text-align:right}.q-suc-v b{display:block;font-size:14px;font-variant-numeric:tabular-nums}.q-suc-v small{display:inline-block;max-width:140px;line-height:1.3;font-size:12px;font-weight:600;color:var(--ink3)}.q-suc-v .q-up{color:#16a34a}.q-suc-v .q-dn{color:#DC2626}.q-suc-d{display:flex;justify-content:flex-end;align-items:baseline;gap:8px;white-space:nowrap}.q-suc-d small{max-width:none!important}.q-suc-a{font-style:normal;font-size:13px;font-weight:500;color:#A8A29E;font-variant-numeric:tabular-nums}
    .q-eb2{font-size:13px;font-weight:700;color:var(--ink2);margin:18px 2px 8px}
    .q-cmts{padding:8px 18px 0;display:flex;flex-direction:column;gap:10px}
    .q-cmt{display:block;width:100%;text-align:left;font:inherit;color:inherit;cursor:pointer;padding:10px 14px;border:1px solid var(--line);border-radius:10px;background:#FAFAF8;transition:border-color .15s,background .15s}
    .q-cmt:hover{border-color:#FEAC01;background:#FFFBEB}
    .q-cmt-h{display:flex;align-items:center;gap:8px;margin-bottom:4px}
    .q-cmt-n{font-weight:600;font-size:13px;color:var(--ink)}
    .q-cmt-s{font-size:13px;color:#FEAC01;letter-spacing:1px}
    .q-cmt-d{font-size:12px;color:var(--ink3);margin-left:auto}
    .q-cmt-t{margin:0;font-size:13.5px;color:var(--ink2);line-height:1.45;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
    .q-tv{padding:0 18px}
    .q-tv-top{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 14px 10px 18px}
    .q-tv-top .q-eb{flex:none;padding:0}
    .q-tv-top .q-tv-tabs{margin:0;padding:0;justify-content:flex-start;min-width:0}.q-tv-top .q-tv-tabs>:first-child{margin-left:auto}
    @media(max-width:700px){.q-tv-top{flex-wrap:wrap;gap:8px}.q-tv-top .q-tv-tabs{flex:1 1 100%}.q-tv-top .q-tv-tabs>:first-child{margin-left:0}}
    .q-tv-tabs{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:4px 0 12px;padding-bottom:2px}.q-tv-tabs::-webkit-scrollbar{display:none}
    .q-tv-tabs button{flex:none;border:1px solid var(--line)!important;background:#fff!important;border-radius:999px!important;padding:4px 11px!important;min-height:0!important;height:auto!important;font-family:inherit;font-size:12.5px!important;font-weight:500;line-height:1.4!important;color:var(--ink2);cursor:pointer;white-space:nowrap;box-shadow:none!important}
    .q-tv-tabs button:hover{border-color:#D6D3CE}.q-tv-tabs button.on{background:#FFF4D6!important;border-color:#FEAC01!important;color:#57534E;font-weight:600}
    .q-tv-h,.q-tv-r{display:grid;grid-template-columns:minmax(0,1fr) 76px 96px;align-items:center;gap:10px}
    .q-tv-r{padding:11px 0;border-top:1px solid var(--pline)}
    .q-tv-h{padding:0 0 8px;font-size:11.5px;font-weight:600;color:var(--ink3)}
    .q-tv-h button{border:0;background:none;padding:2px 0;font:inherit;color:inherit;cursor:pointer;display:inline-flex;align-items:center;justify-content:flex-end;gap:3px;justify-self:end}
    .q-tv-h button svg{width:12px;height:12px;opacity:.45}.q-tv-h button:hover{color:#57534E}
    .q-tv-h button.on{color:#57534E;font-weight:700}.q-tv-h button.on svg{opacity:1;color:#A86E00}
    .q-tv-r{row-gap:7px}
    .q-tv-n{min-width:0}.q-tv-n>span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:14px}
    .q-tv-b{grid-column:1/-1;display:block;height:3px;border-radius:3px;background:#F3F1EC;overflow:hidden}.q-tv-b b{display:block;height:100%;border-radius:3px;background:#FEAC01;transition:width .25s}
    @media(max-width:700px){.q-tv-h,.q-tv-r{grid-template-columns:minmax(0,1fr) 64px 84px;gap:8px}.q-tv-r{row-gap:7px}}
    .q-tv-c{text-align:right;font-size:13.5px;color:var(--ink3);font-variant-numeric:tabular-nums;white-space:nowrap}.q-tv-c.on{color:#57534E;font-weight:700}
    .q-bxm{display:flex;flex-direction:column}.q-bxm>.q-bxf{margin-top:auto}
    .q-bxm>:nth-last-child(2){margin-bottom:16px}
    .q-bxf{display:flex;align-items:center;justify-content:center;gap:6px;margin:0;padding:13px 18px;border-top:1px solid var(--pline);font-size:13.5px;font-weight:600;color:#78716C;text-decoration:none;border-radius:0 0 14px 14px;transition:background .15s,color .15s}
    .q-bxf:hover{background:#F7F6F3;color:#44403C}
    .q-bxf svg{width:16px;height:16px;transition:transform .15s}.q-bxf:hover svg{transform:translateX(3px)}
    .q-lnk{display:grid;gap:8px;padding:0 18px 16px}.q-lnkr{grid-template-columns:repeat(auto-fill,minmax(240px,1fr));padding:0}
    .q-lnk a{display:flex;align-items:center;gap:10px;padding:11px 14px;border:1px solid var(--line);border-radius:12px;background:#fff;color:var(--ink);text-decoration:none}
    .q-lnk a span{flex:1;min-width:0}.q-lnk b{display:block;font-size:13.5px}.q-lnk small{display:block;font-size:12px;color:var(--ink3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.q-lnk svg{width:16px;height:16px;color:var(--ink3);flex:none}
    .q-per{display:flex;align-items:center;flex-wrap:wrap;gap:8px 14px;margin:0 0 -4px}
    .q-segp{display:inline-flex;gap:7px}
    .q .q-segp button{border:1px solid #E7E5E0;background:#fff;font:inherit;font-size:13.5px;font-weight:600;color:#78716C;padding:6px 14px;border-radius:999px;cursor:pointer;white-space:nowrap;transition:border-color .15s,color .15s}
    .q .q-segp button:hover{border-color:#D6D3D1;color:var(--ink2)}
    .q .q-segp button.on{background:#FFF4D6;color:#A86E00;border-color:#F7DD9A}
    .q .q-segp button:focus-visible{outline:2px solid var(--amber);outline-offset:1px}
    .q-per-n{font-size:13px;color:var(--ink3)}.q-per-act{animation:qPerAct 1.4s ease-in-out infinite}@keyframes qPerAct{50%{opacity:.45}}@media(prefers-reduced-motion:reduce){.q-per-act{animation:none}}.q-per-n button{border:0;background:none;padding:0;font:inherit;font-weight:600;color:var(--amber-ink);cursor:pointer;text-decoration:underline;text-underline-offset:2px}
    .q .q-per-r{margin-left:auto;display:inline-flex;align-items:center;gap:2px;font-size:13px;font-weight:600;color:var(--amber-ink);text-decoration:none;white-space:nowrap}.q-per-r svg{width:15px;height:15px}
    .q-dim{opacity:.5;transition:opacity .15s}
    @media(max-width:700px){.q-per{gap:8px}.q-segp{max-width:100%;overflow-x:auto;scrollbar-width:none;gap:6px}.q-segp::-webkit-scrollbar{display:none}.q .q-segp button{padding:6px 12px}}
    .q .q-fal{border:0;cursor:pointer;font-family:inherit;display:inline-flex;align-items:center;gap:4px;margin-top:10px;padding:7px 12px;border-radius:999px;background:var(--amber-tint);color:#8A5A00;font-size:13px;font-weight:600;text-decoration:none}.q .q-fal svg{width:15px;height:15px;transition:transform .15s}
    .q-mo{display:none}.q-dk{display:block}.q-dk .q-box{height:100%}
    .q-wel{display:flex;align-items:center;gap:18px;margin-bottom:14px}.q-wel h1{font-size:26px;font-weight:700;margin:6px 0 2px;letter-spacing:-.02em}
    .q-okp{display:inline-block;padding:4px 10px;border-radius:999px;background:#DCFCE7;color:#15803d;font-size:12px;font-weight:700}
    .q-ring{--p:0;width:84px;height:84px;border-radius:50%;flex:none;background:conic-gradient(#FEAC01 calc(var(--p)*1%),#F3F1EC 0);display:grid;place-items:center}
    .q-ring span{width:66px;height:66px;border-radius:50%;background:#fff;display:grid;place-items:center;align-content:center;font-weight:700;font-size:18px;line-height:1}.q-ring small{display:block;font-size:11px;color:var(--ink3);font-weight:600;margin-top:2px}
    .q-tour{display:flex;align-items:center;gap:12px;padding:12px 16px;margin-bottom:14px;background:#fff;border:1px solid #FBD786;border-radius:14px;color:var(--ink);text-decoration:none;max-width:520px}
    .q-tpl{width:36px;height:36px;border-radius:50%;background:#FEAC01;display:grid;place-items:center;flex:none}.q-tpl svg{width:16px;height:16px;color:#fff;fill:#fff}
    .q-tour>span:nth-child(2){flex:1;min-width:0}.q-tour b{display:block;font-size:14px}.q-tour small{color:var(--ink3);font-size:12.5px}.q-tch{width:18px;height:18px;color:var(--ink3);flex:none}
    .q-st{display:flex;align-items:center;gap:12px;padding:12px 18px;border-top:1px solid #F3F1EC}.q-eb+.q-st{border-top:0}
    .q-sc{width:26px;height:26px;border-radius:50%;box-shadow:inset 0 0 0 1.5px var(--pline);display:grid;place-items:center;font-size:12.5px;font-weight:700;color:var(--ink3);flex:none}
    .q-st.ok .q-sc{background:#16a34a;box-shadow:none;color:#fff}.q-st.ok .q-sc svg{width:14px;height:14px}.q-st.ok b{color:var(--ink3);text-decoration:line-through}
    .q-st .q-btn{flex:none;text-decoration:none}
    a.q-st{color:inherit;text-decoration:none;cursor:pointer;transition:background .12s}a.q-st:hover{background:#FAF9F6}a.q-st:last-child{border-radius:0 0 14px 14px}a.q-st:focus-visible{outline:2px solid var(--amber);outline-offset:-2px}
    .q-pa{background:#fff;border:1px solid var(--line);border-radius:14px;overflow:hidden;margin-bottom:12px}
    .q-pa-h{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:16px 18px 12px;flex-wrap:wrap}
    .q-pa-h b{display:block;font-size:15px;font-weight:650;letter-spacing:-.01em;color:var(--ink)}.q-pa-h small{display:block;font-size:12.5px;color:var(--ink3);margin-top:2px}
    .q-pa-bar{display:flex;gap:4px}.q-pa-bar i{width:28px;height:4px;border-radius:9px;background:#F1EEE8}.q-pa-bar i.on{background:#FEAC01}
    .q-pa-sig{display:flex;align-items:center;gap:14px;margin:0 10px 6px;padding:13px 12px;border-radius:12px;background:#FFFAF0;box-shadow:inset 0 0 0 1px #F6E6C2;color:var(--ink);text-decoration:none;transition:background .15s,box-shadow .15s}
    .q-pa-sig:hover{background:#FFF6E2;box-shadow:inset 0 0 0 1px #F1D48F}
    .q-pa-sig-ic{width:36px;height:36px;border-radius:11px;background:#fff;display:grid;place-items:center;flex:none;box-shadow:inset 0 0 0 1px #F3E2BC}.q-pa-sig-ic svg{width:18px;height:18px;color:var(--amber-ink);stroke-width:1.9}
    .q-pa-sig-t{flex:1;min-width:0}.q-pa-sig-t em{display:block;font-size:11.5px;font-weight:600;color:var(--amber-ink);font-style:normal}
    .q-pa-sig-t b{display:block;font-size:14.5px;font-weight:600;margin:1px 0 1px}.q-pa-sig-t small{display:block;font-size:12.5px;color:var(--ink3)}
    .q-pa-sig-b{display:inline-flex;align-items:center;gap:5px;flex:none;padding:7px 12px;border-radius:9px;background:#fff;box-shadow:inset 0 0 0 1px #EADFC8;color:var(--amber-ink);font-size:13px;font-weight:600}.q-pa-sig-b svg{width:14px;height:14px;transition:transform .15s}.q-pa-sig:hover .q-pa-sig-b svg{transform:translateX(2px)}
    .q-pa-l{padding:0 10px 8px}
    .q-pa-r{display:flex;align-items:center;gap:14px;padding:10px 12px;border-radius:10px;color:var(--ink);text-decoration:none;transition:background .12s}.q-pa-r:hover{background:#FAF9F6}
    .q-pa-ic{width:36px;height:36px;border-radius:11px;background:#F7F6F2;display:grid;place-items:center;flex:none}.q-pa-ic svg{width:17px;height:17px;color:var(--ink3);stroke-width:1.9}
    .q-pa-t{flex:1;min-width:0}.q-pa-t b{display:block;font-size:14px;font-weight:600}.q-pa-t small{display:block;font-size:12.5px;color:var(--ink3);margin-top:1px}
    .q-pa-ch{width:16px;height:16px;color:#CFCAC0;flex:none;transition:transform .15s,color .15s}.q-pa-r:hover .q-pa-ch{transform:translateX(2px);color:var(--ink3)}
    .q-pa-r.ok .q-pa-ic{background:#E8F6EC}.q-pa-r.ok .q-pa-ic svg{color:#16a34a;stroke-width:2.6;width:16px;height:16px}.q-pa-r.ok b{color:var(--ink3);font-weight:500;text-decoration:line-through;text-decoration-color:#C9C4BA}
    @media(max-width:700px){.q-pa-sig{flex-wrap:wrap;row-gap:10px}.q-pa-sig-t{flex:1 1 calc(100% - 50px)}.q-pa-sig-b{margin-left:50px}.q-pa-bar i{width:20px}}
    .q-ej{border:1.5px dashed #D6D3CD;border-radius:16px;padding:16px;margin-top:18px}
    .q-ejh{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}.q-ejh small{color:var(--ink3);font-size:12.5px}
    .q-ejt{padding:3px 9px;border-radius:999px;background:#F3F1EC;color:var(--ink2);font-size:11.5px;font-weight:700}
    a.q-btn{text-decoration:none}
    .q-ahora{margin:10px 2px 0;font-size:13px;color:var(--ink3);line-height:1.45}.q-ahora b{color:var(--ink2);font-weight:700}
    @media(max-width:900px){.q-kc{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.q-kc5>.q-k:first-child{grid-column:1/-1}.q-k b{font-size:20px}.q-kdv{display:none}.q-kdvc{display:inline}
      .q-i2,.q-i2w,.q-i2w.q-i2s{grid-template-columns:minmax(0,1fr)}.q-mo{display:block;margin-bottom:14px}.q-dk{display:none}.q-dsk{display:none}
      .q-bch{height:180px;margin-left:72px;margin-right:14px}.q-bgrid span{left:-68px;width:58px;font-size:10.5px}.q-bcol em{font-size:10px}.q-bcols{gap:2px}
      .q-chb>div{grid-template-columns:96px 1fr 80px;font-size:12.5px}
      .q-suc>div{grid-template-columns:minmax(0,1fr) 96px}.q-suc .q-tr{display:none}
      .q-wel{gap:14px}.q-ring{width:68px;height:68px}.q-ring span{width:54px;height:54px;font-size:15px}.q-wel h1{font-size:22px}}
  `}</style>;
}

function PlanPausado({ dueno }: { dueno: boolean }) {
  const k = `qcpausa:${new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" })}`;
  const [modal, setModal] = useState(false);
  useEffect(() => { try { if (!localStorage.getItem(k)) setModal(true); } catch { /* sin almacenamiento */ } }, [k]);
  const cerrar = () => { try { localStorage.setItem(k, "1"); } catch { /* sin almacenamiento */ } setModal(false); };
  const pagar = () => { cerrar(); window.location.href = "/panel/suscripcion"; };
  const txt = "Tu Punto de venta y los pedidos de tu tienda online están en pausa. Tus ventas, productos y clientes siguen guardados: al pagar, todo vuelve a funcionar al tiro.";
  return (<>
    <div className="q-pz" role="alert">
      <span className="q-pz-i" aria-hidden>!</span>
      <div className="q-pz-t"><b>Tu plan está vencido</b><span>{txt}</span></div>
      {dueno ? <button type="button" className="q-pz-b" onClick={pagar}>Pagar ahora</button> : <span className="q-pz-n">Avísale al dueño del local</span>}
    </div>
    {modal && <div className="q-pz-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <div className="q-pz-m" role="dialog" aria-modal="true" aria-label="Tu plan está vencido">
        <span className="q-pz-i big" aria-hidden>!</span>
        <h3>Tu plan está vencido</h3>
        <p>{txt}</p>
        <div className="q-pz-f">
          <button type="button" className="q-pz-g" onClick={cerrar}>Ahora no</button>
          {dueno ? <button type="button" className="q-pz-b" onClick={pagar}>Pagar y reactivar</button> : <button type="button" className="q-pz-b" onClick={cerrar}>Entendido</button>}
        </div>
      </div>
    </div>}
    <style>{`
      .q-pz{display:flex;align-items:center;gap:14px;background:#FEF2F2;border:1px solid #FECACA;border-radius:18px;padding:16px;margin:18px 0 16px}
      .q-pz-i{flex:none;width:40px;height:40px;border-radius:50%;background:#B42318;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:20px}
      .q-pz-i.big{width:52px;height:52px;font-size:26px;margin:0 auto 12px}
      .q-pz-t{flex:1;min-width:0}.q-pz-t b{display:block;font-size:16px;font-weight:800;color:#991B1B}.q-pz-t span{display:block;font-size:13px;color:#7F1D1D;margin-top:3px;line-height:1.45}
      .q .q-pz-b{flex:none;white-space:nowrap;background:#B42318;color:#fff;border:0;border-radius:12px;padding:11px 18px;font:inherit;font-weight:700;cursor:pointer}
      .q .q-pz-b:hover{background:#912018}
      .q .q-pz-g{white-space:nowrap;background:#fff;color:#57534E;border:1px solid #E7E5E4;border-radius:12px;padding:11px 18px;font:inherit;font-weight:600;cursor:pointer}
      .q-pz-n{flex:none;font-size:13px;font-weight:600;color:#991B1B}
      .q-pz-ov{position:fixed;inset:0;z-index:80;background:rgba(41,37,36,.45);display:flex;align-items:center;justify-content:center;padding:16px}
      .q-pz-m{width:min(420px,100%);background:#fff;border-radius:18px;padding:26px 22px 20px;text-align:center;box-shadow:0 20px 60px rgba(23,22,15,.25)}
      .q-pz-m h3{margin:0 0 8px;font-size:19px;font-weight:800;color:#57534E}.q-pz-m p{margin:0 0 18px;font-size:14px;line-height:1.5;color:#78716C}
      .q-pz-f{display:flex;gap:10px;justify-content:center}.q .q-pz-f button{flex:1;width:auto;min-width:0;padding-left:10px;padding-right:10px}
      @media(max-width:600px){.q-pz{flex-wrap:wrap}.q .q-pz-b{width:100%}.q-pz-n{width:100%}}
    `}</style>
  </>);
}

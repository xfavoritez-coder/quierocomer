"use client";
// Reportes v2: piezas compartidas (fechas, datos, gráficos y tablas).
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { fmt } from "@/components/v2/ui";

// ── Tipos de las APIs de solo lectura /api/panel/reportes-v2 ──
export type Canal = "mesa" | "tienda" | "app" | "rapida" | "retiro" | "ws" | "apps";
export type Dia = { ymd: string; ventas: number; pedidos: number; propinas: number };
export type Agg = {
  ventas: number; pedidos: number; propinas: number; descuentos: number; ventaMesa: number; propinaMesa: number;
  dias: Dia[]; pagos: { label: string; monto: number; pedidos: number }[];
  canales: { key: Canal; label: string; ventas: number; pedidos: number }[];
  platos: { name: string; qty: number; venta: number; canales?: Partial<Record<Canal, [number, number]>> }[];
  modificadores: { name: string; grupo: string; qty: number }[];
  horas: { hora: number; ventas: number; pedidos: number; mesas: number; ventaMesa?: number }[];
  mesa: { mesas: number; ventas: number; comensales: number; porPersona: number | null; duracion: number | null; garzones: { nombre: string; mesas: number; venta: number; comensales: number; propinas: number }[];
    porMesa?: MesaFila[]; porSector?: { nombre: string; cuentas: number; venta: number; comensales: number; propinas: number; mesas: number }[]; grupos?: { k: string; n: number }[]; duraciones?: { k: string; n: number }[] };
  delivery: { n: number; prom: number | null; prep: number | null; transito: number | null; dentro45: number | null; dias: { ymd: string; n: number; prom: number | null; prep: number | null; transito: number | null }[] };
};
export type ClientesRep = {
  compradores: number; nuevos: number; vuelven: number; sinIdentificar: number;
  nuevosPorCanal: { key: Canal; label: string; n: number }[];
  top: { id?: string; nombre: string; pedidos: number; gastado: number; ultima: string; canal: string }[];
};
export type Reporte = { desde: string; hasta: string; canalesConVenta: Canal[]; actual: Agg; comparar: Agg | null; clientes: ClientesRep | null;
  /** Período en curso: lo del período comparado hasta el mismo momento (corte = instante equivalente a «ahora»). */
  compararAhora?: { ventas: number; pedidos: number; corte: string } | null;
  /** Solo con varias sucursales (?ids=): lo de cada una en el período y en la comparación. */
  sucursales?: { id: string; ventas: number; pedidos: number; comparar: { ventas: number; pedidos: number } | null }[] | null };
export type MenuRep = { visitas: number; miraron: number; conCuenta: number; llamadas: number; vistas: { name: string; vistas: number }[]; sinResultado: { query: string; n: number }[]; resenas?: { promedio: number; n: number } | null };
export type MesaFila = { label: string; cuentas: number; venta: number; comensales: number; propinas: number; duracion: number | null };
export type TiendaRep = {
  embudo: { paso: string; n: number }[]; abandonos: number; abandonosEnPago?: number; montoAbandonado: number;
  recuperacion?: { enviados: number; abiertos: number; clics: number; volvieron: number; motivos: { motivo: string; n: number }[] };
  cuponesFallidos: { codigo: string; n: number }[]; cuponesOk?: number; satisfaccion: { promedio: number; n: number } | null;
  ventas?: {
    total: number; pedidos: number; descuentos: number; conDescuento: number; app: { pedidos: number; ventas: number };
    porDia: { ymd: string; ventas: number; pedidos: number }[]; porHora: { hora: number; ventas: number; pedidos: number }[];
    top: { name: string; qty: number; venta: number }[]; pagos: { label: string; monto: number; pedidos: number }[]; clientes: number; recurrentes: number;
  };
};
export type LoyRep = { activo: boolean; meta?: number; miembros?: number; nuevos?: number; sellos?: number; canjes?: number; miembro?: { clientes: number; gasto: number; visitas: number } | null; noMiembro?: { clientes: number; gasto: number; visitas: number } | null };

// ── Fechas (siempre en hora de Chile, como YYYY-MM-DD) ──
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const DSEM = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
export const hoyCL = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const D = (ymd: string) => new Date(ymd + "T12:00:00Z");
export const addD = (ymd: string, n: number) => { const d = D(ymd); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const addM = (ymd: string, n: number) => {
  const d = D(ymd); const day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(day, last)); return d.toISOString().slice(0, 10);
};
export const diasEntre = (a: string, b: string) => Math.round((D(b).getTime() - D(a).getTime()) / 864e5);
export const diaCorto = (ymd: string) => `${D(ymd).getUTCDate()} ${MES[D(ymd).getUTCMonth()]}`;
export const diaSem = (ymd: string) => `${DSEM[D(ymd).getUTCDay()]} ${D(ymd).getUTCDate()}`;
/** Nombre corto de un rango para «vs …»; con el año si no es el año en curso. */
export const rangoNombre = (a: string, b: string) => `${rangoTxt(a, b)}${b.slice(0, 4) !== hoyCL().slice(0, 4) ? ` ${b.slice(0, 4)}` : ""}`;
export const rangoTxt = (a: string, b: string) => {
  if (a === b) return diaCorto(a);
  const da = D(a), db = D(b);
  return da.getUTCMonth() === db.getUTCMonth() && da.getUTCFullYear() === db.getUTCFullYear() ? `${da.getUTCDate()} – ${diaCorto(b)}` : `${diaCorto(a)} – ${diaCorto(b)}`;
};

export const PERIODOS: [string, string][] = [["hoy", "Hoy"], ["ayer", "Ayer"], ["esta-semana", "Esta semana"], ["semana-pasada", "Semana pasada"], ["este-mes", "Este mes"], ["mes-pasado", "Mes pasado"], ["ultimos-7", "Últimos 7 días"], ["ultimos-14", "Últimos 14 días"], ["ultimos-30", "Últimos 30 días"], ["personalizado", "Personalizado"]];
// «Período anterior» (dic 2026, con los últimos N días): los mismos N días justo antes del período.
export const COMPARAR: [string, string][] = [["anterior", "Período anterior"], ["semana-pasada", "Semana pasada"], ["mismo-dia", "Mismo día semana pasada"], ["mes-pasado", "Mes pasado"], ["ano-pasado", "Mismo período año pasado"], ["personalizado", "Fechas personalizadas"], ["nada", "No comparar"]];
export const CANALES: [Canal | "todos", string][] = [["todos", "Todos los canales"], ["mesa", "Mesa"], ["tienda", "Tienda online"], ["app", "App"], ["rapida", "Venta rápida"], ["retiro", "Retiro"], ["ws", "WhatsApp"], ["apps", "Uber Eats y PedidosYa"]];

export type Rango = { from: string; to: string; nombre: string; fechas: string };
export function rango(periodo: string, desde: string | null, hasta: string | null): Rango {
  const hoy = hoyCL();
  const lun = addD(hoy, -((D(hoy).getUTCDay() + 6) % 7));
  const mes1 = hoy.slice(0, 8) + "01";
  const finMes = (m1: string) => addD(addM(m1, 1), -1);
  let from = addD(lun, 0), to = addD(lun, 6);
  if (periodo === "hoy") from = to = hoy;
  else if (periodo === "ayer") from = to = addD(hoy, -1);
  else if (periodo === "semana-pasada") { from = addD(lun, -7); to = addD(lun, -1); }
  else if (periodo === "este-mes") { from = mes1; to = finMes(mes1); }
  else if (periodo === "mes-pasado") { from = addM(mes1, -1); to = finMes(from); }
  else if (periodo === "ultimos-7" || periodo === "ultimos-14" || periodo === "ultimos-30") { from = addD(hoy, -(Number(periodo.slice(8)) - 1)); to = hoy; }
  else if (periodo === "personalizado" && desde && hasta && /^\d{4}-\d{2}-\d{2}$/.test(desde) && /^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
    from = desde <= hasta ? desde : hasta; to = desde <= hasta ? hasta : desde;
    if (diasEntre(from, to) > 366) from = addD(to, -366);
  }
  const nombre = (PERIODOS.find((p) => p[0] === periodo) || PERIODOS[2])[1];
  // Período en curso (esta semana / este mes): se muestra hasta HOY, no hasta el domingo o fin de mes,
  // para que se lea como «lunes a hoy» y no como 7 días corridos.
  const fechas = to > hoy && from <= hoy ? (from === hoy ? `${diaSem(hoy)} (hoy)` : `${diaCorto(from)} – hoy`) : rangoTxt(from, to);
  return { from, to, nombre, fechas };
}
/** Comparación por defecto según el período: día → mismo día semana pasada, mes → mes pasado, semana → semana pasada. */
// Personalizado (dueño, dic 2026): un rango largo contra «semana pasada» no tenía sentido; solo se ven las ventas
// del rango, sin comparar (se puede elegir una comparación a mano).
export const compararDefecto = (periodo: string) => (periodo === "hoy" || periodo === "ayer" ? "mismo-dia" : periodo === "este-mes" || periodo === "mes-pasado" ? "mes-pasado" : periodo === "personalizado" ? "nada" : periodo.startsWith("ultimos-") ? "anterior" : "semana-pasada");
/** Rango de comparación, recortado a los días que ya pasaron del período actual (comparación justa). */
// Fechas personalizadas (dueño, dic 2026): el rango que elijas en «Comparar con» (?cdesde=&chasta=). Si aún no hay
// fechas, se propone el mismo largo justo antes del período.
export function rangoComparar(r: Rango, cmp: string, cdesde?: string | null, chasta?: string | null): { from: string; to: string } | null {
  if (cmp === "nada") return null;
  const hoy = hoyCL();
  const hastaReal = r.to > hoy ? (r.from > hoy ? r.from : hoy) : r.to;
  if (cmp === "personalizado" || cmp === "anterior") {
    const ok = (x?: string | null): x is string => !!x && /^\d{4}-\d{2}-\d{2}$/.test(x);
    if (cmp === "personalizado" && ok(cdesde) && ok(chasta)) {
      let from = cdesde <= chasta ? cdesde : chasta; const to = cdesde <= chasta ? chasta : cdesde;
      if (diasEntre(from, to) > 366) from = addD(to, -366);
      return { from, to };
    }
    const largo = diasEntre(r.from, hastaReal);
    return { from: addD(r.from, -largo - 1), to: addD(r.from, -1) };
  }
  const mover = (x: string) => (cmp === "mes-pasado" ? addM(x, -1) : cmp === "ano-pasado" ? addM(x, -12) : addD(x, -7));
  return { from: mover(r.from), to: mover(hastaReal) };
}

// ── Formato ──
export const miles = (n: number) => Math.round(n / 1000).toLocaleString("es-CL");
/** Monto corto y claro para gráficos: «$122 mil», «$1,25 M», «$800». (Antes «122» solo, que confundía.) */
export const plata = (n: number) => {
  if (!n) return "0";
  if (Math.abs(n) >= 1e6) return `$${(Math.round(n / 1e4) / 100).toLocaleString("es-CL")} M`;
  if (Math.abs(n) >= 1000) return `$${Math.round(n / 1000).toLocaleString("es-CL")} mil`;
  return `$${Math.round(n).toLocaleString("es-CL")}`;
};
export const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b - 1) * 100) : null);
export const num = (n: number) => n.toLocaleString("es-CL");
export function Delta({ a, b, inverso, sufijo = "" }: { a: number; b: number | null | undefined; inverso?: boolean; sufijo?: string }) {
  if (b == null || b <= 0) return null;
  const p = pct(a, b) as number;
  const bueno = inverso ? p <= 0 : p >= 0;
  return <span className={`q-rp-dl ${p === 0 ? "" : bueno ? "up" : "dn"}`}>{p === 0 ? "=" : p > 0 ? "▲" : "▼"} {Math.abs(p)}%{sufijo}</span>;
}

// ── Datos ──
export function useJson<T>(url: string | null): { data: T | null; error: string | null; loading: boolean } {
  const [st, setSt] = useState<{ url: string | null; data: T | null; error: string | null }>({ url: null, data: null, error: null });
  useEffect(() => {
    if (!url) return;
    let vivo = true;
    // Nunca queda pegado en «Cargando…» (dueño, dic 2026): a los 60 s se corta y se ofrece reintentar.
    const ctl = new AbortController();
    const tope = setTimeout(() => ctl.abort(), 60000);
    fetch(url, { signal: ctl.signal }).then(async (r) => { const d = await r.json().catch(() => ({ error: "El servidor no respondió bien" })); if (!r.ok) throw new Error(d.error || "Error"); if (vivo) setSt({ url, data: d, error: null }); })
      .catch((e) => { if (vivo) setSt({ url, data: null, error: e?.name === "AbortError" ? "Se demoró demasiado en cargar." : e.message || "No se pudo cargar" }); })
      .finally(() => clearTimeout(tope));
    return () => { vivo = false; clearTimeout(tope); ctl.abort(); };
  }, [url]);
  return { data: st.url === url ? st.data : null, error: st.url === url ? st.error : null, loading: !!url && st.url !== url };
}

// ── Gráfico de barras (una o dos series) ──
export type Barra = { k: string; label: string; sub?: string; v: number | null; c?: number | null; tip?: React.ReactNode; valor?: string };
export function Barras({ data, fmtEje = (n) => num(n), promedio, alto = 200, aria }: { data: Barra[]; fmtEje?: (n: number) => string; promedio?: number | null; alto?: number; aria: string }) {
  const max0 = Math.max(1, ...data.map((d) => Math.max(d.v || 0, d.c || 0)), promedio || 0);
  const paso = escala(max0);
  const max = paso * 4;
  const doble = data.some((d) => d.c != null);
  return (
    <div className="q-rp-ch" role="img" aria-label={aria} style={{ ["--h" as string]: alto + "px" }}>
      <div className="q-rp-grid">{[4, 3, 2, 1, 0].map((i) => <div key={i} style={{ bottom: `${(i / 4) * 100}%` }}><span>{fmtEje(paso * i)}</span></div>)}
        {promedio != null && <div className="q-rp-avg" style={{ bottom: `${(promedio / max) * 100}%` }} />}
      </div>
      <div className={`q-rp-cols${data.length > 16 ? " many" : ""}`}>
        {data.map((d, i) => (
          // ini/fin: el tooltip de las primeras y últimas barras se ancla al borde para no salirse del gráfico.
          <div key={d.k} className={`q-rp-col${d.v == null ? " nod" : ""}${i < 2 ? " ini" : i >= data.length - 2 ? " fin" : ""}`} tabIndex={d.v == null ? undefined : 0}>
            {d.v == null ? <span className="q-rp-nd">—</span> : (<>
              {d.tip && <div className="q-rp-tip">{d.tip}</div>}
              <div className="q-rp-pair">
                {doble && <i className="b" style={{ height: `${((d.c || 0) / max) * 100}%` }} />}
                <i style={{ height: `${(d.v / max) * 100}%` }}>{data.length <= 16 && d.v > 0 && <span className="q-rp-val">{d.valor ?? fmtEje(d.v)}</span>}</i>
              </div>
            </>)}
            <em>{d.label}{d.sub && <><br /><b>{d.sub}</b></>}</em>
          </div>
        ))}
      </div>
    </div>
  );
}
function escala(max: number) {
  const raw = max / 4; const p = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}

/** Filas con barra horizontal y monto alineado a la derecha. */
export function BarrasH({ rows, fmtV = fmt, vacio = "Sin datos en este período" }: { rows: { k: string; label: string; v: number; sub?: string }[]; fmtV?: (n: number) => string; vacio?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  if (!rows.length) return <p className="q-rp-vac">{vacio}</p>;
  return <div className="q-rp-bh">{rows.map((r) => (
    <div key={r.k}><span className="l">{r.label}{r.sub && <small>{r.sub}</small>}</span><span className="b"><i style={{ width: `${(r.v / max) * 100}%` }} /></span><span className="v">{fmtV(r.v)}</span></div>
  ))}</div>;
}

/** Caja con título (eyebrow). */
export function Caja({ t, children, extra, className }: { t: React.ReactNode; children: React.ReactNode; extra?: React.ReactNode; className?: string }) {
  return <div className={`q-box q-rp-box${className ? " " + className : ""}`}><div className="q-rp-bt"><b>{t}</b>{extra}</div>{children}</div>;
}

/** Estado vacío honesto: qué falta y dónde se consigue. */
export function SinDatos({ t, txt, accion }: { t: string; txt: string; accion?: React.ReactNode }) {
  return <div className="q-rp-sd"><b>{t}</b><p>{txt}</p>{accion}</div>;
}

// ── Tablas ordenables ──
// Cada columna se ordena con clic en su título; otro clic invierte. Números parten de mayor a menor y
// textos de la A a la Z. Queda en la dirección (?orden=<col>&dir=asc|desc); los vacíos («—») van al final.
type SpCtx = { sp: URLSearchParams; setSp: (p: Record<string, string | null>) => void };
type Col<T> = { v: (x: T) => number | string | null | undefined; txt?: boolean };
export function ordenTabla<T>(c: SpCtx, filas: T[], cols: Record<string, Col<T>>, def: string) {
  const q = c.sp.get("orden");
  const k = q && cols[q] ? q : def;
  const ini = (key: string) => (cols[key].txt ? "asc" : "desc");
  const d0 = c.sp.get("dir");
  const dir: "asc" | "desc" = q === k && (d0 === "asc" || d0 === "desc") ? d0 : ini(k);
  const col = cols[k];
  const ordenadas = filas.slice().sort((a, b) => {
    const x = col.v(a), y = col.v(b);
    const nx = x == null || x === "", ny = y == null || y === "";
    if (nx || ny) return nx && ny ? 0 : nx ? 1 : -1;
    const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "es", { numeric: true });
    return dir === "asc" ? r : -r;
  });
  const clic = (key: string) => {
    const nd = key === k ? (dir === "asc" ? "desc" : "asc") : ini(key);
    c.setSp({ orden: key === def ? (nd === ini(key) ? null : key) : key, dir: nd === ini(key) ? null : nd });
  };
  const th = (id: string, children: React.ReactNode, className?: string) => {
    const on = id === k;
    return (
      <th key={id} className={`q-rp-so${on ? " on" : ""}${className ? " " + className : ""}`} aria-sort={on ? (dir === "asc" ? "ascending" : "descending") : "none"}>
        <button type="button" onClick={() => clic(id)}>{children}{on ? (dir === "asc" ? <ArrowUp /> : <ArrowDown />) : <ArrowUpDown className="z" />}</button>
      </th>
    );
  };
  return { filas: ordenadas, th, orden: k, dir };
}

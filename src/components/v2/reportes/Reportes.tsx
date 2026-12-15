"use client";
// Reportes (diseño nuevo, 004 «Reportes: diseño aprobado…», «pestañas restantes (v51)» y «Delivery y repartidores»).
// Datos: /api/panel/reportes-v2 (ventas, platos, mesas, delivery, clientes; solo lectura) y
//        /api/panel/reportes-v2/modulos (menú digital, tienda online, loyalty; solo lectura) + /api/panel/clientes-v2.
// Direcciones: ?pestana= · ?periodo= · ?desde=&hasta= (personalizado) · ?comparar= · ?canal= · ?orden=&dir= (clic en el título de cada columna de las tablas) · ?filtros=1 (hoja en celular).
// Los valores normales (esta semana, su comparación por defecto, todos los canales, orden por venta) no se escriben.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, Clock, Download, FileSpreadsheet, Printer, SlidersHorizontal, X } from "lucide-react";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { useVistaSucursal } from "@/components/v2/vistaSucursal";
import { Btn, Stats, Toast, V2Styles, fmt, Girando } from "@/components/v2/ui";
import {
  addD, Barras, BarrasH, CANALES, COMPARAR, Caja, Delta, PERIODOS, SinDatos, compararDefecto, diaCorto, diaSem, hoyCL, plata, num, pct, rango, rangoComparar, rangoTxt, useJson, ordenTabla,
  type Agg, type Canal, type MenuRep, type Rango, type Reporte,
} from "./comun";
import { ClientesTab, DeliveryTab, FinanzasTab, LoyaltyTab, MenuTab, MesasTab, SugerenciasTab, TiendaTab, RpOtrosStyles } from "./Pestanas";
import { ResumenTab, Curva, CURVA_CSS } from "./Resumen";

import CargaQC from "@/components/v2/CargaQC";
import TiemposPorHora from "./TiemposPorHora";
export type Ctx = {
  rid: string; r: Rango;
  /** Vista «Todas las sucursales» o «Todas · {marca}»: las sucursales que se suman (null = una sucursal). */
  ids: string[] | null; nombres: Record<string, string>; cmp: { from: string; to: string } | null; cmpNombre: string | null; canal: Canal | null; canalNombre: string;
  sp: URLSearchParams; setSp: (p: Record<string, string | null>) => void; hoy: string; ir: (p: string) => void; mods: Mods;
  /** El local tiene algún producto que vende (si no, solo carta digital: Clientes muestra los visitantes de la carta). */
  vende?: boolean;
  /** Tienda online › Reportes con su canal normal: no se repite «· Tienda online» en los textos. */
  canalTxt?: string;
};
type Mods = { tienda: boolean; pos: boolean; loyalty: boolean; delivery: boolean };

const TABS: [string, string, string][] = [
  ["sugerencias", "✨ Sugerencias", "Tu local, interpretado: qué hacer hoy, según tus datos."],
  ["resumen", "Resumen", "Lo más importante del período, en una mirada."],
  ["ventas", "Ventas", "Cuánto vendiste, cuándo y cómo te pagaron."],
  ["platos", "Productos", "Qué productos se venden, cuánto dejan y cuáles mirar."],
  ["clientes", "Clientes", "Quiénes te compran y cuántos vuelven."],
  ["delivery", "Delivery y repartidores", "Cuánto se demoran tus deliveries y dónde se atrasan."],
  ["tiempos", "Tiempos de entrega", "Cómo cambiaron durante el día los tiempos que ven tus clientes (Delivery, Retiro) y el de solicitar motoristas."],
  ["mesas", "Mesas", "Cómo rinden tus mesas y garzones."],
  ["menu", "Menú digital", "Qué miran tus clientes en el menú digital."],
  ["tienda", "Tienda online", "Cómo compran en tu tienda online."],
  ["loyalty", "Loyalty", "Cómo funciona tu programa de fidelidad."],
  ["finanzas", "Finanzas e inventario", "Plata que entra, plata que sale y lo que cuesta cada plato."],
];

export function useParams() {
  const [sp, setSp] = useState<URLSearchParams>(() => new URLSearchParams());
  useEffect(() => {
    const r = () => setSp(new URLSearchParams(window.location.search));
    // Sin período en la URL: el que tenías marcado en Inicio (Hoy / Ayer / Esta semana / Este mes) en vez de «Esta semana» fijo.
    // Se escribe en la URL con replaceState (no agrega un paso a «Atrás»).
    const ini = () => {
      const q = new URLSearchParams(window.location.search);
      if (!q.get("periodo") && !q.get("desde")) {
        let p: string | null = null;
        try { p = ({ hoy: "hoy", ayer: "ayer", semana: "esta-semana", mes: "este-mes" } as Record<string, string>)[sessionStorage.getItem("qc:periodoInicio") || ""] || null; } catch {}
        if (p && p !== "esta-semana") { q.set("periodo", p); window.history.replaceState(window.history.state, "", window.location.pathname + "?" + q.toString()); }
      }
      setSp(q);
    };
    ini(); window.addEventListener("popstate", r); return () => window.removeEventListener("popstate", r);
  }, []);
  // pushState: «Atrás» vuelve al filtro anterior (004).
  const set = useCallback((patch: Record<string, string | null>) => {
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(patch)) { if (v) url.searchParams.set(k, v); else url.searchParams.delete(k); }
    if (url.search !== window.location.search) window.history.pushState(null, "", url.pathname + url.search);
    setSp(new URLSearchParams(url.search));
  }, []);
  return [sp, set] as const;
}

// Tienda online › Reportes usa esta misma pantalla, acotada: solo el canal Tienda online por defecto
// («Todos los canales» queda en el filtro) y sin las pestañas que no son de la tienda.
const TABS_TIENDA = ["resumen", "ventas", "platos", "clientes", "delivery", "tiempos", "tienda"];

export default function ReportesV2({ ambito }: { ambito?: "tienda" } = {}) {
  const enTienda = ambito === "tienda";
  const { selectedRestaurantId: rid, restaurants } = useAdminSession();
  type R = { id: string; name: string; branchName?: string | null; commune?: string | null; ecommerceEnabled?: boolean; posEnabled?: boolean; hasToteat?: boolean; centroPedidosEnabled?: boolean; orderingEnabled?: boolean; appEnabled?: boolean };
  // Con «Todas las sucursales» o «Todas · {marca}» arriba en el menú, el reporte suma esas sucursales.
  const vista = useVistaSucursal();
  const rs = (restaurants || []) as unknown as R[];
  const ids = vista.tipo !== "una" && vista.ids.length > 1 ? vista.ids : null;
  const idsKey = ids?.join(",") || "";
  const nombres = useMemo(() => {
    const sel = rs.filter((x) => ids?.includes(x.id));
    const variasMarcas = new Set(sel.map((x) => x.name.trim().toLowerCase())).size > 1;
    const lugar = (x: R) => (x.branchName || x.commune || "").toString();
    return Object.fromEntries(sel.map((x) => [x.id, variasMarcas || !lugar(x) ? [x.name, lugar(x)].filter(Boolean).join(" · ") : lugar(x)]));
  }, [idsKey, rs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const delGrupo = ids ? rs.filter((x) => ids.includes(x.id)) : [];
  const rest = (ids ? {
    ecommerceEnabled: delGrupo.some((x) => x.ecommerceEnabled), posEnabled: delGrupo.some((x) => x.posEnabled),
    hasToteat: delGrupo.some((x) => x.hasToteat), centroPedidosEnabled: delGrupo.some((x) => x.centroPedidosEnabled),
    orderingEnabled: delGrupo.some((x) => x.orderingEnabled), appEnabled: delGrupo.some((x) => x.appEnabled),
  } : rs.find((x) => x.id === rid)) as Partial<R> | undefined;
  const [sp, setSp] = useParams();
  const [movil, setMovil] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    const m = window.matchMedia("(max-width:700px)"); const r = () => setMovil(m.matches);
    r(); m.addEventListener("change", r); return () => m.removeEventListener("change", r);
  }, []);

  const periodo = PERIODOS.some((p) => p[0] === sp.get("periodo")) ? (sp.get("periodo") as string) : "esta-semana";
  const r = useMemo(() => rango(periodo, sp.get("desde"), sp.get("hasta")), [periodo, sp]);
  const cmpKey = COMPARAR.some((c) => c[0] === sp.get("comparar")) ? (sp.get("comparar") as string) : compararDefecto(periodo);
  const cmp = useMemo(() => rangoComparar(r, cmpKey), [r, cmpKey]);
  const canal = (CANALES.some((c) => c[0] === sp.get("canal") && c[0] !== "todos") ? sp.get("canal") : enTienda && sp.get("canal") !== "todos" ? "tienda" : null) as Canal | null;
  // En Tienda online lo normal es el canal tienda (no se escribe) y «todos» sí se escribe.
  const canalParam = (v: string) => enTienda ? (v === "tienda" ? null : v) : (v === "todos" ? null : v);
  const canalNombre = (CANALES.find((c) => c[0] === (canal || "todos")) as [string, string])[1];
  const cmpNombre = cmpKey === "nada" ? null : (COMPARAR.find((c) => c[0] === cmpKey) as [string, string])[1];

  const est = useJson<{ loyalty: boolean }>(rid && !ids ? `/api/panel/reportes-v2/modulos?restaurantId=${rid}&que=estado&from=${r.from}&to=${r.to}` : null);
  const mods: Mods = {
    tienda: !!rest?.ecommerceEnabled, pos: !!rest?.posEnabled || !!rest?.hasToteat,
    loyalty: !!est.data?.loyalty, delivery: !!rest?.ecommerceEnabled || !!rest?.centroPedidosEnabled || !!rest?.posEnabled || !!rest?.hasToteat,
  };
  // Con varias sucursales: las pestañas que se pueden sumar (Tiempos, Loyalty, Finanzas y Sugerencias son de una sucursal).
  // Pestañas según los productos que tiene activos el local (dueño, dic 2026: «no puede ser lo mismo para todos»):
  // · Tienda online, Mesas, Delivery/Tiempos y Loyalty salen solo si el local tiene ese producto (mods, arriba).
  // · Resumen, Ventas, Productos, Sugerencias y Finanzas necesitan ventas: solo con algún producto que venda
  //   (tienda, POS, Toteat, centro de pedidos, pedidos por WhatsApp o app). Sin ninguno (solo carta digital, caso
  //   Alleria) Reportes abre en «Menú digital» y no se piden datos de ventas.
  // · Clientes sale siempre: con ventas muestra los compradores y debajo los visitantes de la carta; sin ventas, solo los visitantes.
  const vende = enTienda || !rest || !!(rest.ecommerceEnabled || rest.posEnabled || rest.hasToteat || rest.centroPedidosEnabled || rest.orderingEnabled || rest.appEnabled);
  const DE_VENTAS = ["sugerencias", "resumen", "ventas", "platos", "finanzas"];
  const tabsTodas = TABS.filter(([k]) => !enTienda || TABS_TIENDA.includes(k)).map(([k, l, d]) => (enTienda && k === "tienda" ? [k, "Conversión", d] : [k, l, d]) as [string, string, string]).filter(([k]) => (ids && ["tiempos", "loyalty", "finanzas", "sugerencias"].includes(k) ? false : k === "tienda" ? mods.tienda : k === "mesas" ? mods.pos : k === "loyalty" ? mods.loyalty : (k === "delivery" || k === "tiempos") ? mods.delivery : true));
  // Sin ventas, «Menú digital» va primero.
  const tabs = vende ? tabsTodas : [...tabsTodas.filter(([k]) => k === "menu"), ...tabsTodas.filter(([k]) => k !== "menu" && !DE_VENTAS.includes(k))];
  const pestana = tabs.some((t) => t[0] === sp.get("pestana")) ? (sp.get("pestana") as string) : vende ? "resumen" : "menu";
  const tab = tabs.find((t) => t[0] === pestana) as [string, string, string];

  // En celular la pestaña activa siempre queda a la vista.
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => { tabsRef.current?.querySelector<HTMLElement>(".on")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [pestana]);

  const ctx: Ctx | null = rid ? { rid, ids, nombres, r, cmp, cmpNombre, canal, canalNombre, sp, setSp, hoy: hoyCL(), ir: (p) => setSp({ pestana: p === "resumen" ? null : p, orden: null, dir: null, pag: null }), mods, vende, canalTxt: canal && !(enTienda && canal === "tienda") ? ` · ${canalNombre}` : "" } : null;
  const filtrosActivos = (sp.get("comparar") && sp.get("comparar") !== compararDefecto(periodo)) || (enTienda ? canal !== "tienda" : !!canal);
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2800); };

  return (
    <div className="q q-rp">
      <V2Styles /><RpStyles /><RpOtrosStyles />
      <h1>{enTienda ? "Reportes de tu tienda online" : "Reportes"}</h1>
      <div className="q-rp-tabs" ref={tabsRef}>
        {tabs.map(([k, l]) => <button key={k} className={k === pestana ? "on" : ""} onClick={() => ctx?.ir(k)}>{l}</button>)}
      </div>

      {pestana !== "sugerencias" && (<>
        <div className="q-rp-bar">
          <label className="q-rp-sel per">
            <Clock /><b>{r.nombre}</b><span className="q-rp-dt">{r.fechas}</span><ChevronDown />
            <select value={periodo} onChange={(e) => {
              const v = e.target.value;
              if (v === "personalizado") setSp({ periodo: v, desde: r.from, hasta: r.to, comparar: null });
              else setSp({ periodo: v === "esta-semana" ? null : v, desde: null, hasta: null, comparar: null });
            }} aria-label="Período">{PERIODOS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
          {!movil && (<>
            <label className="q-rp-sel">
              <span>{cmpNombre ? `vs ${cmpNombre}` : "Sin comparar"}</span><ChevronDown />
              <select value={cmpKey} onChange={(e) => setSp({ comparar: e.target.value === compararDefecto(periodo) ? null : e.target.value })} aria-label="Comparar con">
                {COMPARAR.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            {vende && <label className={`q-rp-sel${canal ? " on" : ""}`}>
              <span>{canal ? canalNombre : "Canal: Todos"}</span><ChevronDown />
              <select value={canal || "todos"} onChange={(e) => setSp({ canal: canalParam(e.target.value) })} aria-label="Canal">
                {CANALES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>}
            <span className="q-rp-sp" />
          </>)}
          {movil && <button className="q-rp-ic" onClick={() => setSp({ filtros: "1" })} aria-label="Más filtros"><SlidersHorizontal />{filtrosActivos && <i />}</button>}
          <Exportar movil={movil} onCsv={() => exportarCsv(pestana, r, say)}
            onDetalle={ctx ? () => exportarDetalle(ctx, pestana, canal, say) : undefined}
            detalleLabel={pestana === "mesas" ? "Detalle de mesas (Excel)" : "Detalle por pedido (Excel)"} />
        </div>
        {periodo === "personalizado" && (
          <div className="q-rp-cus">
            <label>Desde<input type="date" value={r.from} max={r.to} onChange={(e) => e.target.value && setSp({ desde: e.target.value })} /></label>
            <label>Hasta<input type="date" value={r.to} min={r.from} onChange={(e) => e.target.value && setSp({ hasta: e.target.value })} /></label>
          </div>
        )}
      </>)}

      {!ctx || (!ids && !rest) ? <CargaQC enPagina />
        : pestana === "ventas" ? <VentasTab c={ctx} />
        : pestana === "platos" ? <PlatosTab c={ctx} />
        : pestana === "clientes" ? <ClientesTab c={ctx} />
        : pestana === "delivery" ? <DeliveryTab c={ctx} />
        : pestana === "tiempos" ? <TiemposTab c={ctx} />
        : pestana === "mesas" ? <MesasTab c={ctx} />
        : pestana === "menu" ? <MenuTab c={ctx} />
        : pestana === "tienda" ? <TiendaTab c={ctx} />
        : pestana === "loyalty" ? <LoyaltyTab c={ctx} />
        : pestana === "finanzas" ? <FinanzasTab c={ctx} />
        : pestana === "sugerencias" ? <SugerenciasTab c={ctx} />
        : <ResumenTab c={ctx} />}

      {movil && sp.get("filtros") === "1" && (
        <div className="q-ov q-rp-sheet" onMouseDown={(e) => { if (e.target === e.currentTarget) setSp({ filtros: null }); }}>
          <div className="q-rp-sh" role="dialog" aria-modal="true" aria-label="Filtros del reporte">
            <div className="q-rp-shh"><b>Filtros del reporte</b><button className="q-btn q-ghost q-ico" onClick={() => setSp({ filtros: null })} aria-label="Cerrar"><X /></button></div>
            <div className="q-eb">Comparar con</div>
            <div className="q-rp-opts">{COMPARAR.map(([k, l]) => <button key={k} className={cmpKey === k ? "on" : ""} onClick={() => setSp({ comparar: k === compararDefecto(periodo) ? null : k })}>{l}</button>)}</div>
            {vende && <><div className="q-eb">Canal</div>
            <div className="q-rp-opts">{CANALES.map(([k, l]) => <button key={k} className={(canal || "todos") === k ? "on" : ""} onClick={() => setSp({ canal: canalParam(k) })}>{l}</button>)}</div></>}
            <div className="q-rp-shf"><Btn kind="pri" onClick={() => setSp({ filtros: null })}>Ver reporte</Btn></div>
          </div>
        </div>
      )}
      <Toast text={toast} />
    </div>
  );
}

export function Exportar({ movil, onCsv, onDetalle, detalleLabel }: { movil: boolean; onCsv: () => void; onDetalle?: () => void; detalleLabel?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [open]);
  return (
    <div className="q-rp-exp" ref={ref}>
      {movil ? <button className="q-rp-ic" onClick={() => setOpen(!open)} aria-label="Exportar"><Download /></button>
        : <Btn onClick={() => setOpen(!open)}><Download />Exportar</Btn>}
      {open && (
        <div className="q-rp-menu" role="menu">
          <button onClick={() => { setOpen(false); onCsv(); }}><FileSpreadsheet />Resumen (Excel/CSV)</button>
          {onDetalle && <button onClick={() => { setOpen(false); onDetalle(); }}><FileSpreadsheet />{detalleLabel || "Detalle por pedido (Excel)"}</button>}
          <button onClick={() => { setOpen(false); setTimeout(() => window.print(), 50); }}><Printer />PDF para imprimir</button>
        </div>
      )}
    </div>
  );
}

/** Exporta las tablas visibles de la pestaña como CSV (se abre en Excel). */
export function exportarCsv(pestana: string, r: Rango, say: (t: string) => void) {
  const tablas = [...document.querySelectorAll<HTMLTableElement>(".q-rp table")];
  if (!tablas.length) { say("Esta pestaña no tiene tablas para exportar; usa «PDF para imprimir»"); return; }
  const filas: string[][] = [[`Reporte ${pestana}`, rangoTxt(r.from, r.to)]];
  for (const t of tablas) { filas.push([]); for (const tr of t.querySelectorAll("tr")) filas.push([...tr.querySelectorAll("th,td")].map((c) => (c.textContent || "").trim())); }
  const csv = "﻿" + filas.map((f) => f.map((v) => `"${v.replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = `reporte-${pestana}-${r.from}-a-${r.to}.csv`; a.click(); URL.revokeObjectURL(url);
}

/** Exporta el detalle PEDIDO POR PEDIDO (del mismo origen que arma el reporte, así cuadra
 *  con los totales). Útil p.ej. para revisar las propinas de mesa una por una. En la pestaña
 *  Mesas trae solo pedidos de mesa; en el resto, respeta el filtro de canal activo. */
type Pago = { metodo: string; monto: number };
type DetalleRow = { t: number; canal: string; mesa: string; garzon: string; comensales: number | null; neto: number; propina: number; descuento: number; total: number; pago: string; pagos: Pago[]; cliente: string };
export async function exportarDetalle(c: Ctx, pestana: string, canal: string | null, say: (t: string) => void) {
  try {
    say("Preparando el detalle…");
    const canalQ = pestana === "mesas" ? "&solo=mesas" : (canal ? `&canal=${canal}` : "");
    const resp = await fetch(`/api/panel/reportes-v2?${qSuc(c)}&from=${c.r.from}&to=${c.r.to}&detalle=1${canalQ}`).then((x) => x.json()).catch(() => null);
    const rows: DetalleRow[] = resp?.detalle || [];
    if (!rows.length) { say("No hay pedidos en el período para exportar"); return; }
    const canalL = Object.fromEntries(CANALES) as Record<string, string>;
    const fmtDT = (t: number) => new Date(t).toLocaleString("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    // Una columna por MÉTODO DE PAGO (orden de aparición). Un pago mixto reparte su monto
    // en la columna de cada medio; «Total pagado» suma todos.
    const metodos: string[] = [];
    for (const r of rows) for (const p of r.pagos || []) if (p.metodo && !metodos.includes(p.metodo)) metodos.push(p.metodo);
    const montoDe = (r: DetalleRow, m: string) => (r.pagos || []).filter((p) => p.metodo === m).reduce((s, p) => s + (p.monto || 0), 0);
    const totalPago = (r: DetalleRow) => (r.pagos || []).reduce((s, p) => s + (p.monto || 0), 0);
    const head = ["Fecha y hora", "Canal", "Mesa", "Garzón", "Comensales", "Productos (neto)", "Propina", "Descuento", ...metodos, "Total pagado", "Cliente"];
    const filas: (string | number)[][] = [head];
    for (const r of rows) filas.push([fmtDT(r.t), canalL[r.canal] || r.canal, r.mesa, r.garzon, r.comensales ?? "", r.neto, r.propina, r.descuento,
      ...metodos.map((m) => { const v = montoDe(r, m); return v > 0 ? v : ""; }), totalPago(r), r.cliente]);
    // Fila de totales (para cuadrar de un vistazo).
    const sum = (f: (r: DetalleRow) => number) => rows.reduce((n, r) => n + (Number(f(r)) || 0), 0);
    filas.push(["TOTAL", "", "", "", "", sum((r) => r.neto), sum((r) => r.propina), sum((r) => r.descuento),
      ...metodos.map((m) => sum((r) => montoDe(r, m))), sum((r) => totalPago(r)), `${rows.length} pedidos`]);
    const csv = "﻿" + filas.map((f) => f.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `detalle-${pestana === "mesas" ? "mesas" : "pedidos"}-${c.r.from}-a-${c.r.to}.csv`; a.click(); URL.revokeObjectURL(url);
    say("Listo, descargando el detalle");
  } catch { say("No se pudo exportar el detalle"); }
}

/** Sucursal(es) del reporte para la dirección de la API: ids=a,b,c (varias) o restaurantId=X. */
export const qSuc = (c: Ctx) => (c.ids ? `ids=${c.ids.join(",")}` : `restaurantId=${c.rid}`);

export function useReporte(c: Ctx, conClientes = false) {
  const q = new URLSearchParams({ from: c.r.from, to: c.r.to });
  if (c.ids) q.set("ids", c.ids.join(",")); else q.set("restaurantId", c.rid);
  if (c.cmp) { q.set("cfrom", c.cmp.from); q.set("cto", c.cmp.to); }
  if (c.canal) q.set("canal", c.canal);
  if (conClientes) q.set("clientes", "1");
  return useJson<Reporte>(`/api/panel/reportes-v2?${q}`);
}
export function useMenuRep(c: Ctx) { return useJson<MenuRep>(`/api/panel/reportes-v2/modulos?${qSuc(c)}&que=menu&from=${c.r.from}&to=${c.r.to}`); }

export const Cargando = ({ error }: { error?: string | null }) => (error
  ? <div className="q-err">{error} <button className="q-rp-reint" onClick={() => window.location.reload()}>Reintentar</button></div>
  : <Girando texto="Cargando reporte…" />);

/** Totales del período de comparación (ya viene recortado a los días que pasaron). */
export const totales = (a: Agg | null | undefined) => (a ? { ventas: a.ventas, pedidos: a.pedidos, ticket: a.pedidos ? a.ventas / a.pedidos : 0 } : null);

// ── Ventas ──────────────────────────────────────────────────────────────
type CumplTipo = { medidos: number; prometidoProm: number | null; realProm: number | null; aTiempo: number; tarde: number; pctATiempo: number | null };
type Cumpl = CumplTipo & { from: string; to: string; porTipo: { delivery: CumplTipo; retiro: CumplTipo } };
const minT = (n: number | null) => (n == null ? "—" : `${n} min`);

// Desglose de cumplimiento de un tipo (delivery o retiro).
function CumplBloque({ d }: { d: CumplTipo }) {
  if (!d.medidos) return <SinDatos t="Sin pedidos medidos" txt="No hubo pedidos de este tipo con tiempo prometido y completados en el período." />;
  const pct = d.pctATiempo ?? 0;
  const color = pct >= 85 ? "#15803d" : pct >= 65 ? "#B45309" : "#DC2626";
  return (
    <div style={{ padding: "2px 18px 6px" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 10 }}>
        <b style={{ fontSize: 26, fontWeight: 800, color }}>{d.pctATiempo != null ? `${d.pctATiempo}%` : "—"}</b>
        <span style={{ fontSize: 13, color: "var(--ink2,#57534e)", fontWeight: 600 }}>a tiempo · {d.aTiempo} de {d.medidos}</span>
      </div>
      <div style={{ height: 8, borderRadius: 99, background: "var(--sunk,#EFEDE8)", overflow: "hidden", marginBottom: 12 }}>
        <div style={{ width: `${pct}%`, height: "100%", background: color, borderRadius: 99 }} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 13.5 }}>
        <div><span style={{ color: "var(--ink3,#8a857c)" }}>Prometido prom.</span><br /><b style={{ fontSize: 16 }}>{minT(d.prometidoProm)}</b></div>
        <div><span style={{ color: "var(--ink3,#8a857c)" }}>Real prom.</span><br /><b style={{ fontSize: 16, color: d.realProm != null && d.prometidoProm != null && d.realProm > d.prometidoProm ? "#DC2626" : "#15803d" }}>{minT(d.realProm)}</b></div>
      </div>
      {d.tarde > 0 && <p style={{ margin: "10px 0 0", fontSize: 12.5, color: "var(--ink3,#8a857c)" }}>{d.tarde} {d.tarde === 1 ? "pedido llegó" : "pedidos llegaron"} tarde (real sobre lo prometido).</p>}
    </div>
  );
}

function TiemposTab({ c }: { c: Ctx }) {
  // Vista por hora de UN día: el último del período, pero nunca FUTURO (p.ej. "esta semana"
  // termina el domingo) → se limita a hoy, que es el último día con datos.
  const day = c.r.to && c.r.to <= c.hoy ? c.r.to : c.hoy;
  const esHoy = day === c.hoy;
  const nowHour = esHoy ? (parseInt(new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hour: "numeric", hour12: false }).format(new Date()), 10) || 0) % 24 : null;
  const fecha = (() => { const [y, m, dd] = day.split("-"); return `${dd}/${m}/${y}`; })();
  const cmp = useJson<Cumpl>(c.rid ? `/api/panel/ecommerce/tiempos-cumplimiento?restaurantId=${c.rid}&from=${c.r.from}&to=${c.r.to}` : null);
  const k = cmp.data;
  return (<>
    {/* ── Cumplimiento de la promesa (prometido vs real), delivery + retiro ── */}
    {!k ? <Caja t="Cumplimiento de la promesa"><Girando chico /></Caja>
      : k.medidos === 0 ? (
        <Caja t="Cumplimiento de la promesa">
          <SinDatos t="Aún no hay pedidos medidos" txt="En cuanto entren pedidos con un tiempo prometido y se marquen entregados (delivery) o listos (retiro), verás acá cuánto cumpliste vs lo que prometiste." />
        </Caja>
      ) : (<>
        <div className="q-rp-k4"><Stats items={[
          { label: "Pedidos medidos", value: num(k.medidos), sub: c.r.nombre.toLowerCase() },
          { label: "Prometido prom.", value: minT(k.prometidoProm) },
          { label: "Real prom.", value: minT(k.realProm), sub: k.realProm != null && k.prometidoProm != null ? (k.realProm > k.prometidoProm ? `${k.realProm - k.prometidoProm} min sobre lo prometido` : `${k.prometidoProm - k.realProm} min bajo lo prometido`) : "" },
          { label: "A tiempo", value: k.pctATiempo != null ? `${k.pctATiempo}%` : "—", sub: `${k.aTiempo} de ${k.medidos}` },
        ]} /></div>
        <div className="q-rp-g2">
          <Caja t="Delivery · creado → entregado"><CumplBloque d={k.porTipo.delivery} /></Caja>
          <Caja t="Retiro · creado → listo"><CumplBloque d={k.porTipo.retiro} /></Caja>
        </div>
      </>)}

    {/* ── Tiempos configurados por hora (lo que ve el cliente) ── */}
    <Caja t={`Tiempos mostrados por hora · ${esHoy ? "hoy" : fecha}`}>
      <p className="q-rp-sub">Qué tiempo de espera vieron tus clientes en cada hora del día (Delivery y Retiro) y con cuánta anticipación se pidió motorista. Cada tramo es un valor; si lo cambiaste, aparece un tramo nuevo desde esa hora.</p>
      <TiemposPorHora rid={c.rid} day={esHoy ? undefined : day} nowHour={nowHour} alto={240} />
    </Caja>
  </>);
}

function VentasTab({ c }: { c: Ctx }) {
  const { data, error } = useReporte(c);
  if (!data) return <Cargando error={error} />;
  const a = data.actual, b = data.comparar, tb = totales(b);
  const ticket = a.pedidos ? a.ventas / a.pedidos : 0;
  const unDia = c.r.from === c.r.to;
  const cn = c.cmpNombre?.toLowerCase();
  const vacio = a.pedidos === 0;
  return (<>
    <div className="q-rp-k4"><Stats items={[
      { label: "Ventas", value: fmt(a.ventas), sub: <Delta a={a.ventas} b={tb?.ventas} sufijo={cn ? ` vs ${cn}` : ""} /> },
      { label: "Pedidos", value: num(a.pedidos), sub: <Delta a={a.pedidos} b={tb?.pedidos} /> },
      { label: "Ticket promedio", value: a.pedidos ? fmt(ticket) : "—", sub: <Delta a={ticket} b={tb?.ticket} /> },
      { label: "Propinas", value: fmt(a.propinas), sub: a.ventaMesa ? `${(Math.round((a.propinaMesa / a.ventaMesa) * 1000) / 10).toLocaleString("es-CL")}% de la venta en mesa` : "Sin ventas en mesa" },
    ]} /></div>
    {vacio ? <Caja t="Sin ventas"><SinDatos t="No hay ventas en este período" txt={`Revisa otro período${c.canal ? " o quita el filtro de canal" : ""}. Las ventas salen del punto de venta y de la tienda online.`} /></Caja> : (<>
      <Caja t={unDia ? "Ventas por hora" : "Ventas por día"} extra={<Leyenda c={c} />}>
        <p className="q-rp-sub"><span className="q-rp-hd">pasa el mouse para comparar</span><span className="q-rp-hm">toca el gráfico para comparar</span></p>
        {unDia ? <Barras aria="Ventas por hora" fmtEje={plata} data={horasConVenta(a, b).map((h) => ({
          k: String(h.hora), label: `${h.hora}h`, v: h.v, c: h.c,
          tip: <><b>{h.hora}:00 · {fmt(h.v)}</b><br />{h.n} pedidos{b ? ` · ${cn} ${fmt(h.c || 0)}` : ""}</>,
        }))} /> : <VentasPorDia c={c} a={a} b={b} />}
      </Caja>
      {/* Con un solo canal elegido (ej. Tienda online › Reportes) el cuadro «Por canal» sobra: solo los medios de pago. */}
      <div className={c.canal ? "" : "q-rp-g2"}>
        <Caja t="Cómo te pagaron"><BarrasH rows={a.pagos.map((p) => ({ k: p.label, label: p.label, v: p.monto, sub: `${p.pedidos} ${p.pedidos === 1 ? "pedido" : "pedidos"}` }))} /></Caja>
        {!c.canal && <Caja t="Por canal"><BarrasH rows={a.canales.map((x) => ({ k: x.key, label: x.label, v: x.ventas, sub: `${x.pedidos} ${x.pedidos === 1 ? "pedido" : "pedidos"}` }))} /></Caja>}
      </div>
      {!unDia && <DetalleDias c={c} a={a} b={b} />}
    </>)}
    <PorSucursal c={c} data={data} />
  </>);
}

/** Vista «Todas»: cuánto vendió cada sucursal (como el reporte del POS en «todas»). */
export function PorSucursal({ c, data }: { c: Ctx; data: Reporte }) {
  if (!c.ids || !data.sucursales) return null;
  const filas = [...data.sucursales].sort((x, y) => y.ventas - x.ventas);
  const total = filas.reduce((n, x) => n + x.ventas, 0), pedidos = filas.reduce((n, x) => n + x.pedidos, 0);
  const max = Math.max(1, ...filas.map((x) => x.ventas));
  const cn = c.cmpNombre?.toLowerCase();
  return (
    <Caja t="Ventas por sucursal" className="q-rp-tw" extra={<span className="q-rp-sw">Desliza →</span>}>
      <p className="q-rp-sub">{c.r.fechas}{c.canalTxt}{cn ? ` · comparado con ${cn}` : ""}</p>
      <div className="q-rp-sc"><table className="q-rp-t q-rp-suc">
        <thead><tr><th className="fx">Sucursal</th><th>Ventas</th><th>Del total</th><th>Pedidos</th><th>Ticket</th>{cn && <th>vs {cn}</th>}</tr></thead>
        <tbody>{filas.map((x) => (
          <tr key={x.id}>
            <td className="fx"><b>{c.nombres[x.id] || "Sucursal"}</b><span className="q-rp-sbar"><i style={{ width: `${(x.ventas / max) * 100}%` }} /></span></td>
            <td><b>{fmt(x.ventas)}</b></td>
            <td>{total ? `${Math.round((x.ventas / total) * 100)}%` : "—"}</td>
            <td>{num(x.pedidos)}</td>
            <td>{x.pedidos ? fmt(x.ventas / x.pedidos) : "—"}</td>
            {cn && <td>{x.comparar && x.comparar.ventas > 0 ? <Delta a={x.ventas} b={x.comparar.ventas} /> : "—"}</td>}
          </tr>
        ))}</tbody>
        <tfoot><tr className="tot"><td className="fx">Total · {filas.length} sucursales</td><td>{fmt(total)}</td><td>100%</td><td>{num(pedidos)}</td><td>{pedidos ? fmt(total / pedidos) : "—"}</td>{cn && <td><Delta a={total} b={filas.reduce((n, x) => n + (x.comparar?.ventas || 0), 0)} /></td>}</tr></tfoot>
      </table></div>
    </Caja>
  );
}

function horasConVenta(a: Agg, b: Agg | null) {
  const hs = a.horas.map((h, i) => ({ hora: h.hora, v: h.ventas, n: h.pedidos, c: b ? b.horas[i].ventas : null }));
  const con = hs.filter((h) => h.v || h.c);
  if (!con.length) return hs.slice(12, 24);
  const min = Math.min(...con.map((h) => h.hora)), max = Math.max(...con.map((h) => h.hora));
  return hs.slice(min, max + 1);
}

/** Ventas por día. Con rangos largos (dueño, dic 2026: «quiero ver todo el año y qué día vendí más», como Google
 *  Analytics): se puede agrupar por día, semana o mes (?agrupar=), las fechas de abajo van espaciadas y arriba
 *  queda el mejor día del período. Con muchas barras la comparación va solo en el detalle al tocar la barra. */
function VentasPorDia({ c, a, b }: { c: Ctx; a: Agg; b: Agg | null }) {
  const cn = c.cmpNombre?.toLowerCase();
  const filas = a.dias.map((d, i) => ({ d, cd: b?.dias[i] || null })).filter(({ d }) => d.ymd <= c.hoy);
  const n = filas.length;
  const pedido = c.sp.get("agrupar");
  const agr: "dia" | "semana" | "mes" = n <= 31 ? "dia" : pedido === "dia" || pedido === "semana" || pedido === "mes" ? pedido : n > 180 ? "mes" : n > 62 ? "semana" : "dia";
  const variosAnos = filas.length > 0 && filas[0].d.ymd.slice(0, 4) !== filas[n - 1].d.ymd.slice(0, 4);
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const mesTxt = (ymd: string, corto: boolean) => { const m = MESES[Number(ymd.slice(5, 7)) - 1]; return (corto ? m.slice(0, 3) : m[0].toUpperCase() + m.slice(1)) + (variosAnos || !corto ? ` ${corto ? ymd.slice(2, 4) : ymd.slice(0, 4)}` : ""); };
  type G = { k: string; ini: string; fin: string; ventas: number; pedidos: number; c: number | null };
  const grupos: G[] = [];
  for (const { d, cd } of filas) {
    const k = agr === "mes" ? d.ymd.slice(0, 7) : agr === "semana" ? addD(d.ymd, -((new Date(d.ymd + "T12:00:00Z").getUTCDay() + 6) % 7)) : d.ymd;
    let g = grupos[grupos.length - 1];
    if (!g || g.k !== k) { g = { k, ini: d.ymd, fin: d.ymd, ventas: 0, pedidos: 0, c: cd ? 0 : null }; grupos.push(g); }
    g.fin = d.ymd; g.ventas += d.ventas; g.pedidos += d.pedidos; if (cd) g.c = (g.c || 0) + cd.ventas;
  }
  const muchas = grupos.length > 62;
  // Eje y valores: con meses de varios millones, «8,9 M» en vez de «8.932» (que además se cortaba en el celular).
  const corto = plata;
  // Etiquetas: todas si caben; si no, el 1 de cada mes (o cada 7 días hasta 2 meses).
  const etiqueta = (g: G, i: number) => {
    if (agr === "mes") return mesTxt(g.ini, true);
    if (agr === "semana") return grupos.length <= 16 || i % Math.ceil(grupos.length / 8) === 0 ? diaCorto(g.ini) : "";
    if (n <= 16) return diaSem(g.ini);
    if (n <= 31) return String(Number(g.ini.slice(8)));
    if (n <= 62) return i % 7 === 0 ? diaCorto(g.ini) : "";
    return g.ini.slice(8) === "01" ? mesTxt(g.ini, true) : "";
  };
  const mejor = filas.reduce<typeof filas[number] | null>((m, x) => (x.d.ventas > (m?.d.ventas || 0) ? x : m), null);
  return (<>
    {n > 31 && <div className="q-rp-agr">
      <span className="q-rp-seg">{([["dia", "Día"], ["semana", "Semana"], ["mes", "Mes"]] as const).map(([k, l]) => <button key={k} className={agr === k ? "on" : ""} onClick={() => c.setSp({ agrupar: k })}>{l}</button>)}</span>
      {mejor && mejor.d.ventas > 0 && <div className="q-rp-mejor"><span className="q-rp-mjt">🏆</span>
        <span><small>Tu mejor día del período</small><b>{diaLargo(mejor.d.ymd, variosAnos)}</b></span>
        <span className="q-rp-mjm"><b>{fmt(mejor.d.ventas)}</b><small>{num(mejor.d.pedidos)} pedidos</small></span></div>}
    </div>}
    {muchas ? <><style>{CURVA_CSS}</style><div className="q-rp-cvw"><Curva aria="Ventas por día" etiquetas puntos={grupos.map((g, i) => ({
      k: g.k, label: etiqueta(g, i), v: g.ventas, c: g.c,
      tip: <><b>{`${diaSem(g.ini)} ${MESES[Number(g.ini.slice(5, 7)) - 1].slice(0, 3)}`} · {fmt(g.ventas)}</b><span>{num(g.pedidos)} pedidos{g.c != null && cn ? ` · ${cn} ${fmt(g.c)}` : ""}</span></>,
    }))} /></div></> : <Barras aria="Ventas por día" fmtEje={corto} data={grupos.map((g, i) => ({
      k: g.k, label: etiqueta(g, i), sub: agr === "dia" && g.ini === c.hoy && n <= 31 ? "hoy" : undefined,
      v: g.ventas, c: g.c,
      tip: <><b>{agr === "mes" ? mesTxt(g.ini, false) : agr === "semana" ? `Semana del ${diaCorto(g.ini)}` : `${diaSem(g.ini)} ${MESES[Number(g.ini.slice(5, 7)) - 1].slice(0, 3)}`} · {fmt(g.ventas)}</b><br />{num(g.pedidos)} pedidos{g.c != null && cn ? ` · ${cn} ${fmt(g.c)}` : ""}</>,
    }))} />}
  </>);
}

const DIAS_L = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MESES_L = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** «Viernes 8 de mayo» (con el año si el rango cruza años). */
const diaLargo = (ymd: string, ano: boolean) => { const d = new Date(ymd + "T12:00:00Z"); return `${DIAS_L[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES_L[d.getUTCMonth()]}${ano ? ` ${d.getUTCFullYear()}` : ""}`; };

function Leyenda({ c }: { c: Ctx }) {
  return <span className="q-rp-lg"><span><i />{c.r.nombre}</span>{c.cmpNombre && <span><i className="b" />{c.cmpNombre}</span>}</span>;
}

function DetalleDias({ c, a, b }: { c: Ctx; a: Agg; b: Agg | null }) {
  const filas0 = a.dias.map((d, i) => ({ d, cd: b?.dias[i] })).filter(({ d }) => d.ymd <= c.hoy);
  const tb = totales(b);
  const o = ordenTabla(c, filas0, {
    dia: { v: (x) => x.d.ymd, txt: true }, pedidos: { v: (x) => x.d.pedidos }, ventas: { v: (x) => x.d.ventas },
    ticket: { v: (x) => (x.d.pedidos ? x.d.ventas / x.d.pedidos : null) }, propinas: { v: (x) => x.d.propinas },
    vs: { v: (x) => (x.cd && x.cd.ventas > 0 ? x.d.ventas / x.cd.ventas : null) },
  }, "dia");
  const filas = o.filas;
  return (
    <Caja t="Detalle por día" extra={<span className="q-rp-sw">Desliza →</span>} className="q-rp-tw">
      <div className="q-rp-sc"><table className="q-rp-t">
        <thead><tr>{o.th("dia", "Día", "fx")}{o.th("pedidos", "Pedidos")}{o.th("ventas", "Ventas")}{o.th("ticket", "Ticket")}{o.th("propinas", "Propinas")}{b && o.th("vs", `vs ${c.cmpNombre?.toLowerCase()}`)}</tr></thead>
        <tbody>
          {filas.map(({ d, cd }) => (
            <tr key={d.ymd}><td className="fx"><b>{diaSem(d.ymd)}</b> <small>{diaCorto(d.ymd)}</small></td><td>{d.pedidos}</td><td>{fmt(d.ventas)}</td><td>{d.pedidos ? fmt(d.ventas / d.pedidos) : "—"}</td><td>{fmt(d.propinas)}</td>
              {b && <td>{cd && cd.ventas > 0 ? <Delta a={d.ventas} b={cd.ventas} /> : "—"}</td>}</tr>
          ))}
          <tr className="tot"><td className="fx"><b>Total</b></td><td>{a.pedidos}</td><td>{fmt(a.ventas)}</td><td>{a.pedidos ? fmt(a.ventas / a.pedidos) : "—"}</td><td>{fmt(a.propinas)}</td>{b && <td><Delta a={a.ventas} b={tb?.ventas} /></td>}</tr>
        </tbody>
      </table></div>
    </Caja>
  );
}

// ── Platos ──────────────────────────────────────────────────────────────
const CANALES_UI = CANALES.filter((x): x is [Canal, string] => x[0] !== "todos");
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
function PlatosTab({ c }: { c: Ctx }) {
  const { data, error } = useReporte(c);
  const menu = useMenuRep(c);
  const [fMod, setFMod] = useState("");
  if (!data) return <Cargando error={error} />;
  const a = data.actual, b = data.comparar;
  const vistas = new Map((menu.data?.vistas || []).map((v) => [norm(v.name), v.vistas]));
  // El número del ranking es siempre el lugar por venta; ordenar la tabla no lo cambia.
  const base = a.platos.map((p) => ({ ...p, vistas: vistas.get(norm(p.name)) ?? null })).sort((x, y) => y.venta - x.venta).map((p, i) => ({ ...p, rk: i + 1 }));
  // Venta de cada plato por canal (Mesa, Tienda online, Retiro…): una columna por canal con venta en el período.
  // Con el filtro de canal puesto no se repite (ya es un solo canal).
  const chs = c.canal ? [] : CANALES_UI.filter(([k]) => a.platos.some((p) => p.canales?.[k]?.[1]));
  type Fila = (typeof base)[number];
  const cols: Record<string, { v: (p: Fila) => string | number | null; txt?: boolean }> = {
    plato: { v: (p) => p.name, txt: true }, vendidos: { v: (p) => p.qty }, venta: { v: (p) => p.venta },
    vistas: { v: (p) => p.vistas }, conversion: { v: (p) => (p.vistas ? p.qty / p.vistas : null) },
  };
  for (const [k] of chs) cols["c-" + k] = { v: (p) => p.canales?.[k]?.[1] ?? null };
  const o = ordenTabla(c, base, cols, "venta");
  const filas = o.filas;
  const vendidos = a.platos.reduce((s, p) => s + p.qty, 0);
  const vendidosB = b ? b.platos.reduce((s, p) => s + p.qty, 0) : null;
  const top = [...a.platos].sort((x, y) => y.venta - x.venta)[0];
  // «Para mirar»: el plato más abierto en el menú digital que menos se pide (mín. 20 vistas).
  const ventasPorNombre = new Map(a.platos.map((p) => [norm(p.name), p.qty]));
  const mirar = (menu.data?.vistas || []).filter((v) => v.vistas >= 20).map((v) => ({ ...v, pedidos: ventasPorNombre.get(norm(v.name)) || 0 }))
    .sort((x, y) => x.pedidos / x.vistas - y.pedidos / y.vistas)[0];
  return (<>
    <div className="q-rp-k4"><Stats items={[
      { label: "Platos vendidos", value: num(Math.round(vendidos)), sub: <Delta a={vendidos} b={vendidosB} /> },
      { label: "El que más vende", value: <span className="q-rp-kt">{top?.name || "—"}</span>, sub: top ? fmt(top.venta) : "Sin ventas" },
      { label: "Margen promedio", value: "—", sub: "Falta el costo de las recetas" },
      { label: "Para mirar", value: <span className="q-rp-kt">{mirar ? mirar.name : "—"}</span>, sub: mirar ? `${num(mirar.vistas)} vistas, ${num(Math.round(mirar.pedidos))} pedidos` : menu.data ? "Ningún plato muy visto y poco pedido" : "…" },
    ]} /></div>
    <Caja t="Ranking de platos" className="q-rp-tw" extra={<span className="q-rp-sw">Desliza →</span>}>
      {!filas.length ? <SinDatos t="Sin platos vendidos en este período" txt="Los platos salen de las líneas de cada pedido del punto de venta y de la tienda online." /> : (<>
        <div className="q-rp-sc"><table className="q-rp-t">
          <thead><tr>{o.th("plato", "Plato", "fx")}{o.th("vendidos", "Vendidos")}{o.th("venta", "Venta total")}{chs.map(([k, l]) => o.th("c-" + k, l))}{o.th("vistas", "Vistas en el menú")}{o.th("conversion", "Conversión")}</tr></thead>
          <tbody>{filas.slice(0, 100).map((p) => (
            <tr key={p.name}><td className="fx"><span className="q-rp-rk">{p.rk}</span><b>{p.name}</b></td><td>{num(Math.round(p.qty * 10) / 10)}</td><td>{fmt(p.venta)}</td>
              {chs.map(([k]) => { const x = p.canales?.[k]; return <td key={k}>{x && x[1] ? <>{fmt(x[1])}<small className="q-rp-cq">{num(Math.round(x[0] * 10) / 10)} un.</small></> : <span className="q-rp-mg">—</span>}</td>; })}
              <td>{p.vistas == null ? "—" : num(p.vistas)}</td><td>{p.vistas ? `${Math.min(100, Math.round((p.qty / p.vistas) * 100))}%` : "—"}</td></tr>
          ))}</tbody>
        </table></div>
      </>)}
    </Caja>
    <p className="q-rp-nota">Haz clic en el título de cualquier columna para ordenar de mayor a menor o al revés. <b>Conversión</b> = de cada 100 personas que abren el plato en el menú digital, cuántas lo piden. El margen aparece cuando cada plato tenga su receta con costo en <b>Bodega</b>.{filas.length > 100 ? ` Se muestran los 100 primeros de ${filas.length}.` : ""}</p>
    {(() => {
      const mods = a.modificadores || [];
      const f = norm(fMod);
      const vis = f ? mods.filter((m) => norm(m.name).includes(f) || norm(m.grupo).includes(f)) : mods;
      return (
        <Caja t="Modificadores más pedidos" className="q-rp-tw"
          extra={<input className="q-rp-mf" placeholder="Buscar… (ej: salmón)" value={fMod} onChange={(e) => setFMod(e.target.value)} />}>
          {!mods.length ? (
            <SinDatos t="Sin modificadores en este período" txt="Los modificadores son las opciones que el cliente elige en cada plato (ej: «Salmón» en «Envolturas Special»). Se cuentan desde las líneas de cada pedido." />
          ) : !vis.length ? (
            <SinDatos t={`Ningún modificador coincide con «${fMod}»`} txt="Prueba con otra palabra o borra el filtro." />
          ) : (
            <div className="q-rp-sc"><table className="q-rp-t">
              <thead><tr><th className="fx">Modificador</th><th>Grupo</th><th>Veces pedido</th></tr></thead>
              <tbody>{vis.slice(0, 200).map((m, i) => (
                <tr key={m.grupo + "\u0000" + m.name}><td className="fx"><span className="q-rp-rk">{i + 1}</span><b>{m.name}</b></td><td>{m.grupo ? <span className="q-rp-gr">{m.grupo}</span> : <span className="q-rp-mg">—</span>}</td><td>{num(Math.round(m.qty * 10) / 10)}</td></tr>
              ))}</tbody>
            </table></div>
          )}
        </Caja>
      );
    })()}
    <p className="q-rp-nota">El <b>grupo</b> sale de tu carta (ej. «Salmón» es una opción del grupo «Envolturas Special»). Si el mismo nombre está en varios grupos se muestran juntos (ej. «Envolturas Special · Envolturas Sin Arroz»), porque el pedido guarda la opción pero no desde qué grupo se eligió. Cada opción suma la cantidad de la línea (2 unidades de un plato = 2). Incluye punto de venta y tienda online.</p>
  </>);
}

export { Link, pct };

export function RpStyles() {
  return <style>{`
    .q-rp-eb{font:600 11px var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--mute);margin-bottom:4px}
    .q-rp>.q-lead{margin-bottom:14px}
    .q-rp-tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
    .q-rp-tabs button{flex:none;padding:7px 13px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff;font-weight:600;font-size:13.5px;color:var(--ink2);white-space:nowrap}
    .q-rp-tabs button.on{box-shadow:inset 0 0 0 1.5px var(--amber);color:var(--ink)}
    .q-rp-bar{display:flex;align-items:center;gap:8px;margin-bottom:12px}
    .q-rp-sel{position:relative;display:inline-flex;align-items:center;gap:6px;padding:9px 12px;border-radius:10px;background:#fff;box-shadow:inset 0 0 0 1px var(--pline);font-weight:600;color:var(--ink2);white-space:nowrap;cursor:pointer;min-width:0}
    .q-rp-sel svg{width:15px;height:15px;color:var(--mute);flex:none}
    .q-rp-sel select{position:absolute;inset:0;opacity:0;cursor:pointer;font:inherit;width:100%}
    .q-rp-sel.on,.q-rp-sel.per{background:var(--amber-tint);box-shadow:inset 0 0 0 1px #FBD786;color:#8A5A00}
    .q-rp-sel.per svg{color:#A86E00}.q-rp-sel.per b{font-weight:700}.q-rp-dt{font-weight:500;color:#8A5A00;opacity:.85}
    .q-rp-sel:focus-within{box-shadow:inset 0 0 0 1px var(--amber),0 0 0 4px var(--amber-tint2)}
    .q-rp-sp{flex:1}
    .q-rp-ic{position:relative;width:42px;height:42px;flex:none;border-radius:10px;background:#fff!important;box-shadow:inset 0 0 0 1px var(--pline);display:grid;place-items:center;color:var(--ink2)!important}
    .q-rp-ic svg{width:18px;height:18px}.q-rp-ic i{position:absolute;top:8px;right:8px;width:8px;height:8px;border-radius:50%;background:var(--amber)}
    .q-rp-exp{position:relative;flex:none}
    .q-rp-menu{position:absolute;right:0;top:calc(100% + 6px);background:#fff;border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 30px rgba(23,22,15,.14);padding:6px;min-width:210px;z-index:20;display:flex;flex-direction:column}
    .q-rp-menu button{display:flex;align-items:center;gap:9px;padding:9px 10px;border-radius:8px;font-weight:600;font-size:13.5px;color:var(--ink2);text-align:left}
    .q-rp-menu button:hover{background:var(--hover)}.q-rp-menu svg{width:16px;height:16px}
    .q-rp-cus{display:flex;gap:10px;margin:-4px 0 12px;flex-wrap:wrap}
    .q-rp-cus label{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:var(--ink3)}
    .q-rp-cus input{font:inherit;padding:8px 10px;border:1px solid var(--pline);border-radius:10px;background:#fff;color:var(--ink)}
    .q-rp-cmpm{font-size:12.5px;color:var(--ink3);margin:-4px 2px 12px}
    .q-rp-k4 .q-stats{grid-template-columns:repeat(4,minmax(0,1fr))!important}
    .q-rp-k5 .q-stats{grid-template-columns:repeat(5,minmax(0,1fr))!important}
    .q-rp-suc td.fx b{display:block}.q-rp-suc tbody td{padding-top:14px;padding-bottom:16px}.q-rp-suc tfoot td{padding-top:16px;padding-bottom:16px}.q-rp-sbar{display:block;height:5px;border-radius:9px;background:#F3F1EC;margin-top:7px;max-width:220px;overflow:hidden}.q-rp-sbar i{display:block;height:100%;border-radius:9px;background:#FEAC01}
    .q-rp-k3 .q-stats{grid-template-columns:repeat(3,minmax(0,1fr))!important}
    .q-rp-kt{display:block;font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .q-rp-dl{font-weight:600}.q-rp-dl.up{color:#15803D}.q-rp-dl.dn{color:#B91C1C}
    .q-rp-box{padding:0 0 14px}
    .q-rp-bt{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:14px 18px 6px}
    .q-rp-bt>b{font-size:15px;font-weight:700}
    .q-rp-sub{margin:-2px 18px 8px;color:var(--ink3);font-size:12.5px}
    .q-rp-hm{display:none}
    .q-rp-lg{display:flex;gap:14px;font-size:12.5px;color:var(--ink3)}.q-rp-lg span{display:inline-flex;align-items:center;gap:6px}
    .q-rp-lg i{width:10px;height:10px;border-radius:3px;background:var(--amber)}.q-rp-lg i.b{background:#EADFC8}
    .q-rp-lg i.ln{height:0;border-top:2px dashed var(--dark);border-radius:0;background:none;width:16px}
    .q-rp-ch{position:relative;height:var(--h);margin:22px 18px 0 64px}
    .q-rp-grid{position:absolute;inset:0}
    .q-rp-grid>div{position:absolute;left:0;right:0;border-top:1px solid #F1EFEA}
    .q-rp-grid span{position:absolute;right:calc(100% + 8px);top:-8px;font-size:11px;color:var(--mute);font-variant-numeric:tabular-nums;white-space:nowrap}
    .q-rp-avg{position:absolute;left:0;right:0;border-top:2px dashed var(--dark);opacity:.7}
    .q-rp-cols{position:absolute;inset:0;display:flex;gap:6px}
    .q-rp-col{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;outline:none}
    .q-rp-col em{position:absolute;top:calc(100% + 6px);font-style:normal;font-size:11.5px;color:var(--ink3);text-align:center;white-space:nowrap;line-height:1.3}
    .q-rp-col em b{color:#8A5A00}
    .q-rp-pair{display:flex;align-items:flex-end;justify-content:center;gap:3px;height:100%;width:100%}
    .q-rp-pair i{position:relative;display:block;width:min(26px,42%);background:var(--amber);border-radius:5px 5px 0 0;min-height:1px}
    .q-rp-pair i.b{background:#EADFC8}
    .q-rp-agr{display:flex;align-items:center;flex-wrap:wrap;gap:8px 14px;margin:0 18px 4px}
    .q-rp-seg{display:inline-flex;background:#F5F3EF;border-radius:9px;padding:3px}.q-rp-seg button{border:0;background:none;font:600 12.5px Inter,sans-serif;color:var(--ink3);padding:5px 12px;border-radius:7px;cursor:pointer}.q-rp-seg button.on{background:#fff;color:#57534E;box-shadow:0 1px 2px rgba(0,0,0,.08)}
    .q-rp-agr{justify-content:space-between}
    .q-rp-mejor{display:flex;align-items:center;gap:12px;background:#FFF8E6;border:1px solid #FDE7B0;border-radius:14px;padding:10px 14px;min-width:0}
    .q-rp-mjt{width:36px;height:36px;border-radius:50%;background:#FEAC01;display:grid;place-items:center;font-size:18px;flex:none}
    .q-rp-mejor small{display:block;font-size:11.5px;color:#8A5A00;font-weight:600}.q-rp-mejor b{display:block;color:#57534E;font-size:14.5px;font-weight:700}
    .q-rp-mjm{margin-left:auto;text-align:right}.q-rp-mjm b{font-size:16px}.q-rp-mjm small{color:var(--ink3);font-weight:500}
    @media(max-width:700px){.q-rp-mejor{width:100%}}
    .q-rp-cvw{margin:6px 18px 0}.q-rp-cvw .rs-cv-ax em{white-space:nowrap}
    .q-rp-reint{margin-left:8px;border:1px solid #E7E5E4;background:#fff;border-radius:8px;padding:4px 10px;font:600 12.5px Inter,sans-serif;color:#57534E;cursor:pointer}
    .q-rp-cols.many .q-rp-pair i{width:45%;border-radius:3px 3px 0 0}.q-rp-cols.many{gap:2px}
    .q-rp-val{font-style:normal;position:absolute;bottom:calc(100% + 3px);left:50%;transform:translateX(-50%);font-size:11px;font-weight:700;color:var(--ink2);white-space:nowrap}
    .q-rp-nd{color:var(--mute);margin-bottom:4px}
    .q-rp-tip{display:none;position:absolute;top:0;left:50%;transform:translateX(-50%);box-shadow:0 6px 18px rgba(87,83,78,.22);background:var(--dark);color:#fff;padding:8px 10px;border-radius:9px;font-size:12px;line-height:1.45;white-space:nowrap;z-index:5;pointer-events:none}
    .q-rp-col:hover .q-rp-tip,.q-rp-col:focus .q-rp-tip{display:block}
    .q-rp-col.ini .q-rp-tip{left:0;transform:none}.q-rp-col.fin .q-rp-tip{left:auto;right:0;transform:none}
    .q-rp-col:hover .q-rp-pair i:not(.b),.q-rp-col:focus .q-rp-pair i:not(.b){background:var(--amber-press)}
    .q-rp-box .q-rp-ch{margin-bottom:34px}
    .q-rp-g2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
    .q-rp-g2>.q-box{margin-bottom:12px}
    .q-rp-bh{display:flex;flex-direction:column;padding:0 18px}
    .q-rp-bh>div{display:grid;grid-template-columns:minmax(110px,40%) 1fr auto;gap:12px;align-items:center;padding:8px 0;border-top:1px solid #F3F1EC;font-size:13.5px}
    .q-rp-bh>div:first-child{border-top:0}
    .q-rp-bh .l{display:flex;flex-direction:column;min-width:0}.q-rp-bh .l small{color:var(--mute);font-size:11.5px}
    .q-rp-bh .b{height:8px;border-radius:99px;background:#F5F3EF;overflow:hidden}.q-rp-bh .b i{display:block;height:100%;border-radius:99px;background:var(--amber)}
    .q-rp-bh .v{font-weight:600;font-variant-numeric:tabular-nums;text-align:right;min-width:84px}
    .q-rp-vac{margin:4px 18px 0;color:var(--ink3);font-size:13px}
    .q-rp-tw{padding-bottom:0}
    .q-rp-sc{overflow-x:auto}
    .q-rp-t{width:100%;border-collapse:collapse;font-size:13.5px}
    .q-rp-t th{font:600 11px var(--mono);letter-spacing:.05em;text-transform:uppercase;color:var(--mute);text-align:right;padding:10px 14px;border-bottom:1px solid var(--line);white-space:nowrap;background:#fff}
    .q-rp-t td{text-align:right;padding:10px 14px;border-top:1px solid #F3F1EC;font-variant-numeric:tabular-nums;white-space:nowrap;background:#fff}
    .q-rp-t tbody tr:first-child td{border-top:0}
    .q-rp-t .fx{text-align:left}
    .q-rp-t th.q-rp-so{padding:0}
    .q-rp-so button{all:unset;box-sizing:border-box;display:flex;align-items:center;justify-content:flex-end;gap:5px;width:100%;padding:10px 14px;cursor:pointer;font:inherit;letter-spacing:inherit;text-transform:inherit;color:inherit;white-space:nowrap}
    .q-rp-so.fx button{justify-content:flex-start}
    .q-rp-so button:hover{color:var(--ink)}
    .q-rp-so button:focus-visible{outline:2px solid var(--amber);outline-offset:-2px;border-radius:6px}
    .q-rp-so svg{width:13px;height:13px;flex:none}
    .q-rp-so svg.z{opacity:.35}
    .q-rp-so button:hover svg.z{opacity:.7}
    .q-rp-so.on{color:var(--ink)}.q-rp-so.on svg{color:var(--amber-ink)}
    .q-rp-t td.fx small{color:var(--mute);margin-left:4px}
    .q-rp-t tr.tot td{background:#FAF9F7;font-weight:700;border-top:1px solid var(--line)}
    .q-rp-rk{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:7px;background:#F5F3EF;color:var(--ink3);font-size:11.5px;font-weight:700;margin-right:10px}
    .q-rp-mg{display:inline-block;padding:2px 9px;border-radius:999px;background:#F5F5F4;color:var(--mute);font-weight:600;font-size:12px}
    .q-rp-cq{display:block;font-size:11.5px;color:var(--ink3);font-weight:500}
    .q-rp-sw{display:none;font-size:12px;color:var(--mute)}
    .q-rp-nota{font-size:12.5px;color:var(--ink3);margin:2px 2px 14px;line-height:1.5}
    .q-rp-mf{padding:7px 11px;border-radius:9px;background:#fff;box-shadow:inset 0 0 0 1px var(--pline);font-size:13px;color:var(--ink);width:min(220px,46vw)}
    .q-rp-mf:focus{outline:none;box-shadow:inset 0 0 0 1.5px var(--amber)}
    .q-rp-gr{display:inline-block;padding:2px 8px;border-radius:999px;background:var(--hover);color:var(--ink2);font-size:12px;font-weight:600;white-space:nowrap}
    .q-rp-sd{padding:6px 18px 4px}.q-rp-sd b{display:block;font-size:14.5px;margin-bottom:4px}.q-rp-sd p{margin:0 0 10px;color:var(--ink3);font-size:13.5px;line-height:1.5}
    .q-rp-load{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.q-rp-load i{height:84px;border-radius:12px;background:linear-gradient(90deg,#F3F1EC,#FAF9F7,#F3F1EC);background-size:200% 100%;animation:qrpl 1.2s infinite}
    @keyframes qrpl{to{background-position:-200% 0}}
    .q-rp-sheet{align-items:flex-end;justify-content:stretch}
    .q-rp-sh{background:#fff;width:100%;border-radius:18px 18px 0 0;padding:6px 0 16px;max-height:85vh;overflow:auto}
    .q-rp-shh{display:flex;align-items:center;justify-content:space-between;padding:8px 16px 0}.q-rp-shh b{font-size:17px}
    .q-rp-opts{display:flex;flex-wrap:wrap;gap:6px;padding:4px 16px 6px}
    .q-rp-opts button{padding:8px 13px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff;font-weight:600;font-size:13.5px;color:var(--ink2)}
    .q-rp-opts button.on{background:var(--amber-tint);box-shadow:inset 0 0 0 1px #FBD786;color:#8A5A00}
    .q-rp-shf{display:flex;padding:14px 16px 0}.q-rp-shf .q-pri{flex:1;justify-content:center}
    @media(max-width:700px){
      .q-rp-tabs{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin:0 -16px 12px;padding:0 16px}.q-rp-tabs::-webkit-scrollbar{display:none}
      .q-rp-sel.per{flex:1}.q-rp-sel.per .q-rp-dt{overflow:hidden;text-overflow:ellipsis}
      .q-rp-k4 .q-stats,.q-rp-k3 .q-stats,.q-rp-k5 .q-stats{grid-template-columns:1fr 1fr!important}.q-rp-k5 .q-stats>div:last-child{grid-column:1/-1}
      .q-rp-k4 .q-stats>div:nth-child(3):last-child,.q-rp-k3 .q-stats>div:nth-child(3):last-child{grid-column:1/-1}
      .q-rp-g2{grid-template-columns:1fr;gap:0}
      .q-rp-hd{display:none}.q-rp-hm{display:inline}
      .q-rp-ch{margin-left:56px;margin-right:12px}
      .q-rp-val{font-size:10px}
      .q-rp-cols{gap:3px}
      .q-rp-sw{display:inline}
      .q-rp-bh>div{grid-template-columns:minmax(96px,42%) 1fr auto}
      .q-rp-load{grid-template-columns:1fr 1fr}
    }
    @media print{.q-rp-bar,.q-rp-tabs,.q-rp-cmpm{display:none!important}}
  `}</style>;
}

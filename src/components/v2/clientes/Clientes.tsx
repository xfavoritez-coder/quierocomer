"use client";
// Clientes (diseño nuevo, 004 «Clientes: diseño aprobado para construir TAL CUAL» + «Cliente único»).
// Lista unificada de todos los canales y ficha en panel lateral.
// APIs: /api/panel/clientes-v2 (lista, solo lectura) · /api/panel/clientes-v2/ficha (ficha, solo lectura) ·
//       /api/panel/clients/[id] PATCH (editar clientes del menú digital, ya existía) ·
//       /api/panel/clientes-v2/borrar POST («Borrar sus datos»). La unión es solo automática (correo o teléfono): el local no une a mano.
// Direcciones: ?q= · ?estado= · ?origen= · ?orden= · ?dir=asc|desc (clic en el título de cada columna) · ?filtros=1 (hoja en celular) · ?cliente=<id> (ficha) ·
//              ?vista=detalles (pestaña en celular) · ?act=<tipo> (filtro de la línea de tiempo) · ?editar=1 · ?borrar=1.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ChevronRight, Download, Lock, Mail, MessageCircle, MoreHorizontal, Merge, Pencil, Phone, Search, SlidersHorizontal, Trash2, Undo2, Upload, X } from "lucide-react";
import { useVistaSucursal, tituloDeVista } from "@/components/v2/vistaSucursal";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { usePanelSession } from "@/lib/admin/usePanelSession";
import { canAccess, maxVisibleClients } from "@/lib/plans";
import { Box, Btn, Empty, Field, PageHead, Panel, Stats, Toast, V2Styles, fmt, initials, Girando } from "@/components/v2/ui";
import { fijarAlto } from "./crm";

type Origen = "menu" | "cumple" | "tienda" | "ws" | "pos" | "app" | "loy" | "enc" | "imp";
type Estado = "activo" | "nuevo" | "riesgo" | "perdido";
type Cli = {
  id: string; nombre: string; email: string | null; telefono: string | null; origenes: Origen[]; pedidos: number; gastado: number;
  ultima: string | null; primera: string; frecuenciaDias: number | null; estado: Estado; cumple: string | null; dieta: string | null;
  qrUserId: string | null; registrado: string | null; via: string | null;
};
type Anon = { id: string; visitas: number; ultima: string };
type Datos = { modulos: Origen[]; clientes: Cli[]; anonimos: Anon[]; totalAnonimos: number };
type Ev = { t: string; tipo: "pedido" | "visita" | "loyalty" | "encuesta" | "recuperacion" | "registro" | "tienda"; origen: Origen; titulo: string; detalle: string };
type Rec = {
  id: string; tipo: string; estado: string; convertido: boolean; enviado: string | null; abierto: string | null; clic: string | null; volvio: string | null;
  cupon: string | null; motivo: string | null; detalleMotivo: string | null; comentario: string | null; diasSinVenir: number | null; frecuencia: number | null;
  pedidoAlVolver: { monto: number; items: string; t: string } | null;
};
type Ficha = {
  anonimo: false; id: string; nombre: string; email: string | null; telefono: string | null; emails: string[]; telefonos: string[];
  origenes: Origen[]; estado: Estado; cumple: string | null; dieta: string | null; qrUserId: string | null; qrEmail: string | null; qrNombre: string | null;
  pedidos: number; gastado: number; ticket: number; frecuenciaDias: number | null; visitas: number; proyeccion: number | null;
  favoritos: string[]; canal: string[]; direccion: string | null; sucursal?: string | null; desde?: string | null; loyalty: { sellos: number; meta: number | null; tarjetas: number } | null;
  satisfaccion: { promedio: number; n: number } | null; recuperacion: Rec[]; cupones: { codigo: string; t: string; pedido: string; descuento: number }[];
  dispositivos: number; registrado: string | null; recibeCorreos: boolean | null; eventos: Ev[];
  privacidad?: { aceptado: string; canal: string; texto: string } | null; marketing?: { acepta: boolean; t: string; canal: string; texto: string } | null;
  uniones?: Union[]; migracion?: boolean;
} | { anonimo: true; visitas: number; eventos: Ev[] };
type Union = { id: string; a: string; b: string; t: string; por: string | null };
const CANAL_TXT: Record<string, string> = { menu: "menú digital", tienda: "tienda online", loyalty: "loyalty", whatsapp: "WhatsApp" };

export const ORIG: Record<Origen, [string, string]> = {
  menu: ["Menú digital", "#7C3AED"], cumple: ["Cumpleaños", "#DB2777"], tienda: ["Tienda online", "#2563EB"], ws: ["WhatsApp", "#16A34A"],
  pos: ["Punto de venta", "#FEAC01"], app: ["Apps de delivery", "#DC2626"], loy: ["Loyalty", "#0D9488"], enc: ["Encuesta", "#64748B"],
  imp: ["Importado", "#4F46E5"],
};
const EST: Record<Estado | "anonimo", [string, string]> = {
  activo: ["Activo", "ok"], nuevo: ["Nuevo", "ok"], riesgo: ["En riesgo", "warn"], perdido: ["Perdido", "dn"], anonimo: ["Anónimo", "mute"],
};
const FILTROS: [string, string][] = [["todos", "Todos"], ["activo", "Activos"], ["nuevo", "Nuevos"], ["riesgo", "En riesgo"], ["perdido", "Perdidos"], ["anonimo", "Anónimos"]];
const ORDEN: [string, string][] = [["ultima", "Última visita"], ["gastado", "Más gastado"], ["pedidos", "Más pedidos"], ["nombre", "Nombre"], ["antiguo", "Más antiguo"], ["origen", "Origen"], ["estado", "Estado"]];
// Orden por columna: clic en el título ordena; otro clic invierte. Números y fechas parten de mayor a menor.
type Dir = "asc" | "desc";
const DIR_INICIAL: Record<string, Dir> = { nombre: "asc", antiguo: "asc", estado: "asc" };
const dirDe = (orden: string, d: string | null): Dir => (d === "asc" || d === "desc" ? d : DIR_INICIAL[orden] || "desc");
const EST_RANK: Record<Estado, number> = { activo: 0, nuevo: 1, riesgo: 2, perdido: 3 };
const ASC: Record<string, (a: Cli, b: Cli) => number> = {
  ultima: (a, b) => (a.ultima || "").localeCompare(b.ultima || ""), gastado: (a, b) => a.gastado - b.gastado,
  pedidos: (a, b) => a.pedidos - b.pedidos, nombre: (a, b) => a.nombre.localeCompare(b.nombre, "es"),
  antiguo: (a, b) => a.primera.localeCompare(b.primera), estado: (a, b) => EST_RANK[a.estado] - EST_RANK[b.estado],
  origen: (a, b) => (ORIG[a.origenes[0]]?.[0] || "").localeCompare(ORIG[b.origenes[0]]?.[0] || "", "es") || a.origenes.length - b.origenes.length,
};
function Th({ k, label, n, orden, dir, onSort }: { k: string; label: string; n?: boolean; orden: string; dir: Dir; onSort: (k: string) => void }) {
  const on = orden === k;
  return (
    <th className={`q-cl-sort${n ? " n" : ""}${on ? " on" : ""}`} aria-sort={on ? (dir === "asc" ? "ascending" : "descending") : "none"}>
      <button onClick={() => onSort(k)} title={`Ordenar por ${label.toLowerCase()}`}>
        {label}{on ? (dir === "asc" ? <ArrowUp /> : <ArrowDown />) : <ArrowUpDown className="z" />}
      </button>
    </th>
  );
}
// «Tienda online»: todo lo que hizo en la tienda (visitas, carrito, favoritos, «Repetir pedido», su año) y sus pedidos de ahí.
const ACT: [string, string][] = [["todo", "Todo"], ["pedido", "Pedidos"], ["tienda", "Tienda online"], ["visita", "Visitas"], ["loyalty", "Loyalty"], ["encuesta", "Encuestas"], ["recuperacion", "Recuperación"]];
const DIETA: Record<string, string> = { omnivore: "Come de todo", vegetarian: "Vegetariana", vegan: "Vegana", OMNIVORE: "Come de todo", VEGETARIAN: "Vegetariana", VEGAN: "Vegana" };
const VIA: Record<string, string> = {
  birthday_banner: "Cumpleaños", post_genio: "Genio", cta_post_genio: "CTA Genio", cta_repeat_dish: "CTA Plato", cta_promo_unlock: "CTA Promo",
  favorites: "Favoritos", session: "Sesión", unknown: "Directo",
};
// Parámetros de la ficha que se limpian al abrir o cerrar otra.
const CERRAR = { vista: null, act: null, editar: null, borrar: null };
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const DIA = 864e5;
const POR_PAGINA = 50;

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const cumpleTxt = (iso: string | null) => { if (!iso) return null; const d = new Date(iso); return `${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`; };
const fechaCorta = (iso: string) => { const d = new Date(iso); return `${d.getDate()} ${MESES[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : ""}`; };
const haceTxt = (iso: string | null) => {
  if (!iso) return "—";
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const dias = Math.floor((d0.getTime() - new Date(iso).getTime()) / DIA) + 1;
  if (dias <= 0) return "hoy";
  if (dias === 1) return "ayer";
  if (dias < 31) return `hace ${dias} días`;
  if (dias < 365) { const m = Math.round(dias / 30); return m <= 1 ? "hace 1 mes" : `hace ${m} meses`; }
  const a = Math.floor(dias / 365); return a === 1 ? "hace 1 año" : `hace ${a} años`;
};
const cuandoTxt = (iso: string) => {
  const d = new Date(iso); const h = d.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false });
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  if (d >= d0) return `Hoy ${h}`;
  if (d.getTime() >= d0.getTime() - DIA) return `Ayer ${h}`;
  return `${fechaCorta(iso)} · ${h}`;
};
const frecTxt = (d: number | null) => (d == null ? "—" : d <= 1 ? "a diario" : d === 7 ? "cada semana" : d < 25 ? `cada ${d} días` : d < 45 ? "cada mes" : `cada ${Math.round(d / 30)} meses`);
const waNum = (t: string) => { let d = t.replace(/\D/g, ""); if (d.length === 9 && d.startsWith("9")) d = "56" + d; return d; };
const telTxt = (t: string | null) => (!t ? null : /^9\d{8}$/.test(t) ? `+56 9 ${t.slice(1, 5)} ${t.slice(5)}` : t);
const anonNombre = (id: string) => `Visitante anónimo #${id.slice(-4).toUpperCase()}`;

function useParams() {
  const [sp, setSp] = useState<URLSearchParams>(() => new URLSearchParams());
  useEffect(() => {
    const r = () => setSp(new URLSearchParams(window.location.search));
    r(); window.addEventListener("popstate", r); return () => window.removeEventListener("popstate", r);
  }, []);
  const set = useCallback((patch: Record<string, string | null>) => {
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(patch)) { if (v) url.searchParams.set(k, v); else url.searchParams.delete(k); }
    window.history.replaceState(null, "", url.pathname + url.search);
    setSp(new URLSearchParams(url.search));
  }, []);
  return [sp, set] as const;
}

const OTag = ({ o }: { o: Origen }) => <span className="q-otag" style={{ ["--oc" as string]: ORIG[o][1] }}>{ORIG[o][0]}</span>;
const OTags = ({ o, max }: { o: Origen[]; max?: number }) => (
  <span className="q-otags">{(max ? o.slice(0, max) : o).map((k) => <OTag key={k} o={k} />)}{max && o.length > max && <span className="q-otag more">+{o.length - max}</span>}</span>
);
// «Lo conocimos por» (dueño, dic 2026): solo el canal por el que llegó (el primero); por dónde más compra va aparte en gris.
const OLlego = ({ o }: { o: Origen[] }) => {
  if (!o.length) return null;
  const resto = o.slice(1).filter((k) => k !== "enc");
  return (
    <span className="q-otags"><OTag o={o[0]} />
      {resto.length > 0 && <span className="q-otam" title={`También: ${resto.map((k) => ORIG[k][0]).join(", ")}`}>también {resto.map((k) => ORIG[k][0]).join(", ")}</span>}
    </span>
  );
};
const EPill = ({ e }: { e: Estado | "anonimo" }) => <span className={`q-pill q-pill-${EST[e][1]}${e === "perdido" ? " q-lost" : ""}`}>{EST[e][0]}</span>;
const CAv = ({ nombre, anon, size = 36 }: { nombre: string; anon?: boolean; size?: number }) => (
  <span className={`q-cav${anon ? " anon" : ""}`} style={{ width: size, height: size, fontSize: Math.round(size / 3) }}>{anon ? "?" : initials(nombre)}</span>
);

export default function ClientesV2() {
  const { selectedRestaurantId: rid, restaurants } = useAdminSession();
  const { activePlan } = usePanelSession();
  const isDemo = !!(restaurants?.find((r) => r.id === rid) as { isDemo?: boolean } | undefined)?.isDemo;
  // Vista «Todas las sucursales» o «Todas · {marca}»: los clientes de todas, unidos (ids=a,b,c).
  const vista = useVistaSucursal();
  const ids = vista.tipo !== "una" && vista.ids.length > 1 ? vista.ids : null;
  const suc = ids ? `ids=${ids.join(",")}` : `restaurantId=${rid}`;
  const [sp, setSp] = useParams();
  const q = sp.get("q") || "";
  const estado = sp.get("estado") || "todos";
  const origen = (sp.get("origen") || "todos") as Origen | "todos";
  const orden = sp.get("orden") || "ultima";
  const dir = dirDe(orden, sp.get("dir"));
  const ordenar = (k: string) => {
    const d: Dir = orden === k ? (dir === "asc" ? "desc" : "asc") : dirDe(k, null);
    setSp({ orden: k === "ultima" ? null : k, dir: d === dirDe(k, null) ? null : d });
  };
  const cliente = sp.get("cliente");

  const [datos, setDatos] = useState<Datos | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pag, setPag] = useState(1);
  const [movil, setMovil] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(max-width:700px)"); const r = () => setMovil(m.matches);
    r(); m.addEventListener("change", r); return () => m.removeEventListener("change", r);
  }, []);
  const [toast, setToast] = useState<string | null>(null);
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2800); };
  const [impOpen, setImpOpen] = useState(false);

  const load = useCallback((fresh = false) => {
    if (isDemo) { setDatos(DEMO); return; }
    if (!rid) return;
    setErr(null);
    if (!fresh) setDatos(null);
    fetch(`/api/panel/clientes-v2?${suc}${fresh ? "&fresh=1" : ""}`)
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || "Error"); setDatos({ modulos: [], clientes: [], anonimos: [], totalAnonimos: 0, ...d }); })
      .catch((e) => { setErr(e.message || "No se pudieron cargar los clientes"); setDatos({ modulos: [], clientes: [], anonimos: [], totalAnonimos: 0 }); });
  }, [rid, isDemo, suc]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPag(1); }, [q, estado, origen, orden, dir]);

  // Plan: el plan limita cuántos clientes del menú digital (registro y cumpleaños) se ven, como la pantalla anterior.
  const maxVisible = maxVisibleClients(activePlan);
  const canExport = canAccess(activePlan, "clients_export");
  const bloqueados = useMemo(() => {
    if (!datos || !Number.isFinite(maxVisible)) return new Set<string>();
    const soloMenu = datos.clientes.filter((c) => c.origenes.every((o) => o === "menu" || o === "cumple"))
      .sort((a, b) => (b.registrado || "").localeCompare(a.registrado || ""));
    return new Set(soloMenu.slice(maxVisible).map((c) => c.id));
  }, [datos, maxVisible]);
  const visibles = useMemo(() => (datos?.clientes || []).filter((c) => !bloqueados.has(c.id)), [datos, bloqueados]);

  const kpi = useMemo(() => {
    const conPedido = visibles.filter((c) => c.pedidos > 0).length;
    const mes = new Date().getMonth();
    return {
      ident: visibles.length,
      recurrentes: conPedido ? Math.round((visibles.filter((c) => c.pedidos >= 2).length / conPedido) * 100) : 0,
      riesgo: visibles.filter((c) => c.estado === "riesgo").length,
      cumple: visibles.filter((c) => c.cumple && new Date(c.cumple).getUTCMonth() === mes).length,
    };
  }, [visibles]);

  const base = useMemo(() => {
    const nq = norm(q.trim()); const dq = q.replace(/\D/g, "");
    return visibles.filter((c) => (origen === "todos" || c.origenes.includes(origen)) &&
      (!nq || norm(c.nombre).includes(nq) || (c.email || "").includes(nq) || (dq.length >= 3 && (c.telefono || "").includes(dq))));
  }, [visibles, q, origen]);
  const conteo = useMemo(() => {
    const m: Record<string, number> = { todos: base.length, activo: 0, nuevo: 0, riesgo: 0, perdido: 0, anonimo: datos?.totalAnonimos || 0 };
    for (const c of base) m[c.estado]++;
    return m;
  }, [base, datos]);
  const lista = useMemo(() => {
    const l = estado === "todos" ? base.slice() : base.filter((c) => c.estado === estado);
    const f = ASC[orden] || ASC.ultima; const s = dir === "asc" ? 1 : -1;
    return l.sort((a, b) => s * f(a, b) || a.nombre.localeCompare(b.nombre, "es"));
  }, [base, estado, orden, dir]);
  const anonimos = useMemo(() => {
    const l = estado === "anonimo" && origen === "todos" && !q ? (datos?.anonimos || []).slice() : [];
    const s = dir === "asc" ? 1 : -1;
    if (orden === "visitas" || orden === "pedidos") return l.sort((a, b) => s * (a.visitas - b.visitas));
    return l.sort((a, b) => s * a.ultima.localeCompare(b.ultima));
  }, [datos, estado, origen, q, orden, dir]);
  const origenes = (datos?.modulos || []).filter((o) => o in ORIG);

  const exportar = () => {
    if (!canExport) { say("Exportar clientes está disponible en un plan superior"); return; }
    const rows = [["Nombre", "Correo", "Teléfono", "Estado", "Lo conocimos por", "Pedidos", "Total gastado", "Última visita", "Cumpleaños", "Dieta", "Registrado en el menú", "Vía"]];
    for (const c of visibles) rows.push([
      c.nombre, c.email || "", telTxt(c.telefono) || "", EST[c.estado][0], c.origenes.map((o) => ORIG[o][0]).join(" / "), String(c.pedidos), String(c.gastado),
      c.ultima ? new Date(c.ultima).toLocaleDateString("es-CL") : "", cumpleTxt(c.cumple) || "", c.dieta ? DIETA[c.dieta] || c.dieta : "",
      c.registrado ? new Date(c.registrado).toLocaleDateString("es-CL") : "", c.via ? VIA[c.via] || c.via : "",
    ]);
    const csv = "﻿" + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = "clientes.csv"; a.click(); URL.revokeObjectURL(url);
  };

  const filtroActivo = origen !== "todos" || orden !== "ultima" || !!sp.get("dir");
  const abrir = (id: string) => setSp({ cliente: id, ...CERRAR });

  return (
    <div className="q q-cl">
      <V2Styles /><ClStyles />
      <PageHead
        title="Clientes"
        lead={ids ? <>Los clientes de <b>{vista.tipo === "todas" ? "todas tus sucursales" : tituloDeVista(vista)}</b> ({ids.length}), de todos los canales.</> : "Todos tus clientes de todos los canales, en un solo lugar."}
        actions={<>
          {rid && !isDemo && !ids && <Btn onClick={() => setImpOpen(true)} title="Importar clientes desde un archivo CSV"><Upload />Importar</Btn>}
          <Btn onClick={exportar} title={canExport ? "Descargar en CSV" : "Disponible en un plan superior"} className={canExport ? "" : "q-cl-off"}>{canExport ? <Download /> : <Lock />}Exportar</Btn>
        </>}
      />
      {err && <div className="q-err">{err}</div>}
      {!datos ? <Girando texto="Cargando clientes…" /> : (<>
        <div className="q-cl-k">
          <Stats items={[
            { label: "Identificados", value: kpi.ident.toLocaleString("es-CL"), sub: `+ ${(datos.totalAnonimos || 0).toLocaleString("es-CL")} anónimos` },
            { label: "Recurrentes", value: `${kpi.recurrentes}%`, sub: "2 o más pedidos" },
            { label: "En riesgo", value: kpi.riesgo.toLocaleString("es-CL"), tone: kpi.riesgo ? "warn" : undefined, sub: "No vuelven hace rato" },
            { label: "Cumpleaños", value: kpi.cumple.toLocaleString("es-CL"), sub: "Este mes" },
          ]} />
        </div>

        <div className="q-cl-bar">
          <label className="q-cl-srch"><Search />
            <input value={q} onChange={(e) => setSp({ q: e.target.value || null })} placeholder={movil ? "Buscar cliente" : "Buscar por nombre, correo o teléfono"} aria-label="Buscar cliente" />
            {q && <button onClick={() => setSp({ q: null })} aria-label="Borrar búsqueda"><X /></button>}
          </label>
          <label className={`q-cl-sel q-cl-d${origen !== "todos" ? " on" : ""}`}>
            <span>Origen: {origen === "todos" ? "Todos" : ORIG[origen][0]}</span><ChevronDown />
            <select value={origen} onChange={(e) => setSp({ origen: e.target.value === "todos" ? null : e.target.value })} aria-label="Origen">
              <option value="todos">Todos los orígenes</option>
              {origenes.map((o) => <option key={o} value={o}>{ORIG[o][0]}</option>)}
            </select>
          </label>
          <label className="q-cl-sel q-cl-d">
            <span>Ordenar: {(ORDEN.find((o) => o[0] === orden) || ORDEN[0])[1]}{sp.get("dir") ? (dir === "asc" ? " ↑" : " ↓") : ""}</span><ChevronDown />
            <select value={orden} onChange={(e) => setSp({ orden: e.target.value === "ultima" ? null : e.target.value, dir: null })} aria-label="Ordenar">
              {ORDEN.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          <button className="q-cl-fil q-cl-m" onClick={() => setSp({ filtros: "1" })} aria-label="Filtros"><SlidersHorizontal />{filtroActivo && <i />}</button>
        </div>

        <div className="q-cl-cats">
          {FILTROS.map(([k, l]) => (
            <button key={k} className={estado === k ? "on" : ""} onClick={(e) => { fijarAlto(e.currentTarget); setSp({ estado: k === "todos" ? null : k }); }}>
              {l}<span>{(conteo[k] || 0).toLocaleString("es-CL")}</span>
            </button>
          ))}
        </div>
        {origen !== "todos" && <div className="q-cl-fo">Origen: <b>{ORIG[origen]?.[0] || origen}</b><button onClick={() => setSp({ origen: null })}>Quitar filtro ✕</button></div>}

        {estado === "anonimo" ? (
          anonimos.length ? <AnonList list={anonimos} total={datos.totalAnonimos} onOpen={abrir} orden={orden} dir={dir} onSort={ordenar} />
            : <Box><Empty title={origen !== "todos" || q ? "Los anónimos no tienen origen ni datos para buscar" : "Sin visitantes anónimos"} text={origen !== "todos" || q ? "Quita el filtro o la búsqueda para verlos." : "Aquí aparecen quienes miraron tu menú digital sin dejar sus datos (últimos 90 días)."} /></Box>
        ) : !lista.length ? (
          <Box><Empty title={datos.clientes.length ? "No hay clientes con este filtro" : "Todavía no tienes clientes"} text={datos.clientes.length ? "Prueba con otro estado u origen." : "Aparecen cuando alguien compra, deja su correo en el menú digital o se une a loyalty."} /></Box>
        ) : (<>
          <Box className="q-cl-d q-cl-tw">
            <table className="q-cl-t">
              <thead><tr>
                <Th k="nombre" label="Cliente" orden={orden} dir={dir} onSort={ordenar} />
                <Th k="origen" label="Lo conocimos por" orden={orden} dir={dir} onSort={ordenar} />
                <Th k="pedidos" label="Pedidos" n orden={orden} dir={dir} onSort={ordenar} />
                <Th k="gastado" label="Total gastado" n orden={orden} dir={dir} onSort={ordenar} />
                <Th k="ultima" label="Última visita" orden={orden} dir={dir} onSort={ordenar} />
                <Th k="estado" label="Estado" orden={orden} dir={dir} onSort={ordenar} />
                <th />
              </tr></thead>
              <tbody>
                {lista.slice(0, pag * POR_PAGINA).map((c) => (
                  <tr key={c.id} onClick={() => abrir(c.id)} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") abrir(c.id); }}>
                    <td><div className="q-cl-who"><CAv nombre={c.nombre} /><span><b>{c.nombre}</b><small>{c.email || telTxt(c.telefono) || "Sin datos de contacto"}</small></span></div></td>
                    <td><OLlego o={c.origenes} /></td>
                    <td className="n">{c.pedidos}</td>
                    <td className="n">{c.pedidos ? fmt(c.gastado) : "—"}</td>
                    <td className="v">{haceTxt(c.ultima)}</td>
                    <td><EPill e={c.estado} /></td>
                    <td><ChevronRight className="q-chev" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Box>
          <div className="q-cl-m q-cl-cards">
            {lista.slice(0, pag * POR_PAGINA).map((c) => (
              <button key={c.id} className="q-cl-card" onClick={() => abrir(c.id)}>
                <CAv nombre={c.nombre} size={44} />
                <span className="q-cl-cb">
                  <span className="q-cl-ct"><b>{c.nombre}</b><EPill e={c.estado} /></span>
                  <span className="q-cl-cm">{c.pedidos} {c.pedidos === 1 ? "pedido" : "pedidos"}{c.pedidos ? " · " + fmt(c.gastado) : ""} · {haceTxt(c.ultima)}</span>
                  <OLlego o={c.origenes} />
                </span>
                <ChevronRight className="q-chev" />
              </button>
            ))}
          </div>
          {lista.length > pag * POR_PAGINA && (
            <div className="q-cl-more"><Btn onClick={() => setPag(pag + 1)}>Ver más ({(lista.length - pag * POR_PAGINA).toLocaleString("es-CL")} restantes)</Btn></div>
          )}
        </>)}

        {bloqueados.size > 0 && estado !== "anonimo" && (
          <Box className="pad q-cl-lock">
            <Lock />
            <span><b>{bloqueados.size} {bloqueados.size === 1 ? "cliente más" : "clientes más"} del menú digital</b><small>Tu plan muestra {maxVisible} clientes registrados en el menú digital (cumpleaños y correo). Desbloquéalos todos con un plan superior.</small></span>
            <Link href="/panel/planes" className="q-btn q-pri">Ver planes</Link>
          </Box>
        )}
      </>)}

      <FiltrosHoja open={movil && sp.get("filtros") === "1"} onClose={() => setSp({ filtros: null })} origen={origen} orden={orden} origenes={origenes}
        onOrigen={(o) => setSp({ origen: o === "todos" ? null : o })} onOrden={(o) => setSp({ orden: o === "ultima" ? null : o, dir: null })} />

      {cliente && (
        <FichaPanel
          key={cliente} id={cliente} rid={rid} suc={suc} isDemo={isDemo} sp={sp} setSp={setSp} lista={datos?.clientes || []} anonimos={datos?.anonimos || []}
          onClose={() => setSp({ cliente: null, ...CERRAR })}
          onChanged={(msg, cerrar, nuevoId) => { say(msg); load(true); if (cerrar) setSp({ cliente: null, ...CERRAR }); else if (nuevoId) setSp({ cliente: nuevoId, ...CERRAR }); }}
        />
      )}
      {impOpen && rid && <ImportarPanel rid={rid} onClose={() => setImpOpen(false)} onDone={(msg) => { setImpOpen(false); say(msg); load(true); }} />}
      <Toast text={toast} />
    </div>
  );
}

function AnonList({ list, total, onOpen, orden, dir, onSort }: { list: Anon[]; total: number; onOpen: (id: string) => void; orden: string; dir: Dir; onSort: (k: string) => void }) {
  const o = orden === "visitas" || orden === "pedidos" ? "visitas" : "ultima";
  return (<>
    <Box className="q-cl-d q-cl-tw">
      <table className="q-cl-t">
        <thead><tr><th>Cliente</th><th>Lo conocimos por</th>
          <Th k="visitas" label="Visitas" n orden={o} dir={dir} onSort={onSort} />
          <Th k="ultima" label="Última visita" orden={o} dir={dir} onSort={onSort} />
          <th>Estado</th><th /></tr></thead>
        <tbody>{list.map((a) => (
          <tr key={a.id} onClick={() => onOpen(a.id)}>
            <td><div className="q-cl-who"><CAv nombre="" anon /><span><b>{anonNombre(a.id)}</b><small>Sin datos de contacto</small></span></div></td>
            <td><OTags o={["menu"]} /></td><td className="n">{a.visitas}</td><td className="v">{haceTxt(a.ultima)}</td><td><EPill e="anonimo" /></td><td><ChevronRight className="q-chev" /></td>
          </tr>
        ))}</tbody>
      </table>
    </Box>
    <div className="q-cl-m q-cl-cards">{list.map((a) => (
      <button key={a.id} className="q-cl-card" onClick={() => onOpen(a.id)}>
        <CAv nombre="" anon size={44} />
        <span className="q-cl-cb"><span className="q-cl-ct"><b>{anonNombre(a.id)}</b><EPill e="anonimo" /></span>
          <span className="q-cl-cm">{a.visitas} {a.visitas === 1 ? "visita" : "visitas"} al menú · {haceTxt(a.ultima)}</span><OTags o={["menu"]} /></span>
        <ChevronRight className="q-chev" />
      </button>
    ))}</div>
    {total > list.length && <p className="q-note">Se muestran los {list.length} más recientes de {total.toLocaleString("es-CL")} visitantes anónimos de los últimos 90 días.</p>}
  </>);
}

function FiltrosHoja({ open, onClose, origen, orden, origenes, onOrigen, onOrden }: {
  open: boolean; onClose: () => void; origen: string; orden: string; origenes: Origen[]; onOrigen: (o: string) => void; onOrden: (o: string) => void;
}) {
  if (!open) return null;
  return (
    <div className="q-ov q-cl-sheet" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="q-cl-sh" role="dialog" aria-modal="true" aria-label="Filtros">
        <div className="q-cl-shh"><b>Filtros</b><button className="q-btn q-ghost q-ico" onClick={onClose} aria-label="Cerrar"><X /></button></div>
        <div className="q-eb">Origen</div>
        <div className="q-cl-opts">
          {[["todos", "Todos"] as [string, string], ...origenes.map((o) => [o, ORIG[o][0]] as [string, string])].map(([k, l]) => (
            <button key={k} className={origen === k ? "on" : ""} onClick={() => onOrigen(k)}>{l}</button>
          ))}
        </div>
        <div className="q-eb">Ordenar</div>
        <div className="q-cl-opts">{ORDEN.map(([k, l]) => <button key={k} className={orden === k ? "on" : ""} onClick={() => onOrden(k)}>{l}</button>)}</div>
        <div className="q-cl-shf">
          {(origen !== "todos" || orden !== "ultima") && <Btn onClick={() => { onOrigen("todos"); onOrden("ultima"); }}>Quitar filtros</Btn>}
          <Btn kind="pri" onClick={onClose}>Ver clientes</Btn>
        </div>
      </div>
    </div>
  );
}

// ── Ficha ────────────────────────────────────────────────────────────────
function FichaPanel({ id, rid, suc, isDemo, sp, setSp, lista, anonimos, onClose, onChanged }: {
  id: string; rid: string | null; suc: string; isDemo: boolean; sp: URLSearchParams; setSp: (p: Record<string, string | null>) => void; lista: Cli[]; anonimos: Anon[];
  onClose: () => void; onChanged: (msg: string, cerrar?: boolean, nuevoId?: string) => void;
}) {
  const [f, setF] = useState<Ficha | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [recAbierta, setRecAbierta] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const vista = sp.get("vista") === "detalles" ? "det" : "act";
  const act = sp.get("act") || "todo";
  const fila = lista.find((c) => c.id === id);

  const load = useCallback(() => {
    if (isDemo) { setF(demoFicha(id)); return; }
    if (!rid) return;
    fetch(`/api/panel/clientes-v2/ficha?${suc}&id=${encodeURIComponent(id)}`)
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error || "Error"); setF(d); })
      .catch((e) => setErr(e.message || "No se pudo cargar la ficha"));
  }, [id, rid, suc, isDemo]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!menu) return;
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, [menu]);

  const anon = id.startsWith("g_");
  const nombre = f && !f.anonimo ? f.nombre : fila?.nombre || (anon ? anonNombre(id) : "Cliente");
  const eventos = (f?.eventos || []).filter((e) => act === "todo" || e.tipo === act || (act === "tienda" && e.tipo === "pedido" && e.origen === "tienda"));
  const ff = f && !f.anonimo ? f : null;
  const tel = ff?.telefono || null;
  const puedeEditar = !!ff?.qrUserId && !isDemo;
  const contacto = ff ? [ff.email, telTxt(tel), ff.cumple ? `🎂 ${cumpleTxt(ff.cumple)}` : null].filter(Boolean) : [];

  return (<>
    <div className="q-cl-fp">
      <Panel open onClose={onClose} title="Clientes" lead={<button className="q-cl-bk" onClick={onClose} aria-label="Volver a Clientes">‹</button>}>
        {err ? <div className="q-err" style={{ marginTop: 16 }}>{err}</div> : !f ? <Girando texto="Cargando ficha…" /> : (<>
          {/* Ficha A compacta (dueño, dic 2026): perfil en una tarjeta, acciones directas y los números en una franja.
              Computador: dos columnas (perfil, números y detalles | actividad). Celular: pestañas Actividad / Detalles. */}
          <div className={`q-cl-fa${ff ? "" : " solo"} v-${vista}`}>
            <div className="q-cl-side">
              <div className="q-cl-pf">
                <div className="q-cl-pfh">
                  <CAv nombre={nombre} anon={anon} size={48} />
                  <div className="q-cl-pfn">
                    <div className="q-cl-ht"><h2>{nombre}</h2><EPill e={anon ? "anonimo" : ff!.estado} /></div>
                    <small>{ff ? (contacto.length ? contacto.map((x, i) => <span key={i}>{i ? " · " : ""}<span className="nw">{x}</span></span>) : "Sin datos de contacto")
                      : "Sin datos de contacto · se une a una ficha cuando deje su correo o teléfono"}</small>
                  </div>
                  {ff && !isDemo && (
                    <div className="q-cl-ha" ref={menuRef}>
                      <Btn className="q-ico" aria-label="Más acciones" onClick={() => setMenu(!menu)}><MoreHorizontal /></Btn>
                      {menu && (
                        <div className="q-cl-menu" role="menu">
                          {puedeEditar && <button onClick={() => { setMenu(false); setSp({ editar: "1" }); }}><Pencil />Editar datos</button>}
                          <button className="bad" onClick={() => { setMenu(false); setSp({ borrar: "1" }); }}><Trash2 />Borrar sus datos</button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div className="q-cl-pfp"><OTags o={ff ? ff.origenes : ["menu"]} />{ff?.sucursal && <span className="q-cl-sp">{ff.sucursal}</span>}</div>
                {ff && (
                  <div className="q-cl-acc">
                    {tel ? <a className="wa" href={`https://wa.me/${waNum(tel)}`} target="_blank" rel="noopener noreferrer"><MessageCircle />WhatsApp</a> : <span className="off" title="No tiene teléfono"><MessageCircle />WhatsApp</span>}
                    {tel ? <a href={`tel:+${waNum(tel)}`}><Phone />Llamar</a> : <span className="off" title="No tiene teléfono"><Phone />Llamar</span>}
                    {ff.email ? <a href={`mailto:${ff.email}`}><Mail />Correo</a> : <span className="off" title="No tiene correo"><Mail />Correo</span>}
                  </div>
                )}
              </div>

              <div className="q-cl-strip">
                {ff ? (<>
                  <div title="Lo que pagó sin contar envío ni propina"><small>Gastado</small><b>{fmt(ff.gastado)}</b><em>{ff.pedidos} {ff.pedidos === 1 ? "pedido" : "pedidos"}</em></div>
                  <div><small>Ticket</small><b>{ff.pedidos ? fmt(ff.ticket) : "—"}</b><em>promedio</em></div>
                  <div title={frecTxt(ff.frecuenciaDias)}><small>Frecuencia</small><b>{ff.frecuenciaDias == null ? "—" : ff.frecuenciaDias <= 1 ? "Diaria" : ff.frecuenciaDias < 45 ? `${ff.frecuenciaDias} días` : `${Math.round(ff.frecuenciaDias / 30)} meses`}</b><em>{ff.frecuenciaDias == null ? (ff.pedidos === 1 ? "1er pedido" : "sin datos") : "entre pedidos"}</em></div>
                  <div><small>Menú</small><b>{ff.visitas.toLocaleString("es-CL")}</b><em>{ff.visitas === 1 ? "visita" : "visitas"}</em></div>
                </>) : (<>
                  <div><small>Menú</small><b>{f.visitas.toLocaleString("es-CL")}</b><em>visitas</em></div>
                  <div><small>Pedidos</small><b>—</b><em>sin identificar</em></div>
                </>)}
              </div>

              {ff && <div className="q-cl-tabs"><button className={vista === "act" ? "on" : ""} onClick={() => setSp({ vista: null })}>Actividad</button><button className={vista === "det" ? "on" : ""} onClick={() => setSp({ vista: "detalles" })}>Detalles</button></div>}

              {ff && (
                <div className="q-cl-det">
                  <div className="q-cl-dt">Detalles</div>
                  <Box title="Datos">
                    <KV k="Dirección habitual" v={ff.direccion || "—"} />
                    {ff.sucursal && <KV k="Sucursal" v={ff.sucursal} />}
                    <KV k="Canal preferido" v={ff.canal.join(" y ") || "—"} />
                    <KV k="Cliente desde" v={ff.desde ? fechaCorta(ff.desde) : "—"} />
                    <KV k="Platos favoritos" v={ff.favoritos.join(" · ") || "—"} />
                    <KV k="Dieta" v={ff.dieta ? DIETA[ff.dieta] || ff.dieta : "—"} />
                  </Box>
                  <Box title="Fidelidad y recuperación">
                    <KV k="Loyalty" v={ff.loyalty ? `${ff.loyalty.sellos}${ff.loyalty.meta ? "/" + ff.loyalty.meta : ""} sellos${ff.loyalty.tarjetas ? ` · ${ff.loyalty.tarjetas} ${ff.loyalty.tarjetas === 1 ? "tarjeta completa" : "tarjetas completas"}` : ""}` : "No está inscrito"} />
                    <KV k="Satisfacción" v={ff.satisfaccion ? `★ ${ff.satisfaccion.promedio.toFixed(1).replace(".", ",")} (${ff.satisfaccion.n} ${ff.satisfaccion.n === 1 ? "encuesta" : "encuestas"})` : "Sin encuestas"} />
                    <KV k="Recuperación" v={ff.recuperacion.length ? (ff.recuperacion.some((r) => r.convertido) ? "Recuperado" : ff.recuperacion[0].estado) : "No ha entrado"} tone={ff.recuperacion.some((r) => r.convertido) ? "ok" : undefined} />
                    <KV k="Proyección mensual" v={ff.proyeccion ? fmt(ff.proyeccion) : "—"} />
                  </Box>
                  {ff.recuperacion.length > 0 && (
                    <Box title="Recuperación">
                      {ff.recuperacion.map((r) => (
                        <div key={r.id}>
                          <button className="q-cl-kv q-click" onClick={() => setRecAbierta(recAbierta === r.id ? null : r.id)}>
                            <span>{r.tipo}<small>{r.enviado ? fechaCorta(r.enviado) : "En cola"}</small></span>
                            <b className={r.convertido ? "q-up" : ""}>{r.estado}</b><span className="q-cl-vd">{recAbierta === r.id ? "Ocultar" : "Ver detalle →"}</span>
                          </button>
                          {recAbierta === r.id && <RecDetalle r={r} />}
                        </div>
                      ))}
                    </Box>
                  )}
                  <Box title="Cupones usados">
                    {ff.cupones.length ? ff.cupones.map((c, i) => <KV key={i} k={c.codigo} sub={`${c.pedido} · ${fechaCorta(c.t)}`} v={c.descuento ? "−" + fmt(c.descuento) : "Usado"} />)
                      : <p className="q-note" style={{ padding: "4px 18px 14px", margin: 0 }}>No ha usado cupones.</p>}
                  </Box>
                  <Box title="Identidad y privacidad">
                    {(ff.emails.length > 1 || ff.telefonos.length > 1) && <KV k="Datos unidos" v={[...ff.emails, ...ff.telefonos.map((t) => telTxt(t) as string)].join(" · ")} />}
                    <KV k="Dispositivos unidos" v={ff.dispositivos ? String(ff.dispositivos) : "—"} />
                    <KV k="Registrado en el menú" v={ff.registrado ? fechaCorta(ff.registrado) : "No"} />
                    <KV k="Recibe correos" v={ff.recibeCorreos == null ? "—" : ff.recibeCorreos ? "Sí" : "Se dio de baja"} />
                    <KV k="Aviso de privacidad" sub={ff.privacidad ? `En ${CANAL_TXT[ff.privacidad.canal] || ff.privacidad.canal}` : undefined}
                      v={ff.privacidad ? `Aceptado el ${fechaCorta(ff.privacidad.aceptado)}` : "Sin registro"} />
                    <KV k="Acepta marketing" sub={ff.marketing ? `${CANAL_TXT[ff.marketing.canal] || ff.marketing.canal} · ${fechaCorta(ff.marketing.t)}` : undefined}
                      v={ff.marketing ? (ff.marketing.acepta ? "Sí" : "No") : "Sin registro"} tone={ff.marketing?.acepta ? "ok" : undefined} />
                    {!isDemo && (
                      <div className="q-cl-pa">
                        <Btn kind="danger" onClick={() => setSp({ borrar: "1" })}>Borrar sus datos</Btn>
                      </div>
                    )}
                  </Box>
                </div>
              )}
            </div>

            <div className="q-box q-cl-act">
              <div className="q-eb" style={{ marginBottom: 12 }}>Actividad en todos los canales</div>
              {ff && <div className="q-cl-cats sm">{ACT.map(([k, l]) => <button key={k} className={act === k ? "on" : ""} onClick={() => setSp({ act: k === "todo" ? null : k })}>{l}</button>)}</div>}
              {eventos.length ? (
                <div className="q-cl-tl">{eventos.map((e, i) => (
                  <div key={i} className="q-cl-tli"><i style={{ ["--oc" as string]: ORIG[e.origen][1] }} /><div><b>{e.titulo}</b>{e.detalle && <span>{e.detalle}</span>}<small>{cuandoTxt(e.t)} · {e.tipo === "recuperacion" ? "Recuperación" : ORIG[e.origen][0]}</small></div></div>
                ))}</div>
              ) : <p className="q-note" style={{ padding: "6px 18px 16px" }}>Sin actividad de este tipo.</p>}
            </div>
          </div>
        </>)}
      </Panel>
    </div>
      {ff && puedeEditar && sp.get("editar") === "1" && (
        <EditarPanel f={ff} rid={rid!} onClose={() => setSp({ editar: null })} onSaved={() => { setSp({ editar: null }); load(); onChanged("Cliente actualizado"); }} />
      )}
      {ff && !isDemo && sp.get("borrar") === "1" && (
        <BorrarPanel f={ff} rid={rid!} onClose={() => setSp({ borrar: null })} onDone={() => onChanged("Datos borrados de tus clientes", true)} />
      )}
  </>);
}

function KV({ k, v, sub, tone }: { k: string; v: React.ReactNode; sub?: string; tone?: "ok" }) {
  return <div className="q-cl-kv"><span>{k}{sub && <small>{sub}</small>}</span><b className={tone === "ok" ? "q-up" : ""}>{v}</b></div>;
}

function RecDetalle({ r }: { r: Rec }) {
  const linea = (k: string, v: string | null | undefined) => (v ? <div><span>{k}</span><b>{v}</b></div> : null);
  return (
    <div className="q-cl-rec">
      {linea("No venía hace", r.diasSinVenir != null ? `${r.diasSinVenir} días${r.frecuencia ? ` (venía cada ${Math.round(r.frecuencia)})` : ""}` : null)}
      {linea("Enviado", r.enviado ? fechaCorta(r.enviado) : "En cola")}
      {linea("Lo abrió", r.abierto ? fechaCorta(r.abierto) : null)}
      {linea("Hizo clic", r.clic ? fechaCorta(r.clic) : null)}
      {linea("Motivo", r.motivo ? r.motivo + (r.detalleMotivo ? ` · ${r.detalleMotivo}` : "") : null)}
      {r.comentario && <div><span>Comentario</span><b>«{r.comentario}»</b></div>}
      {linea("Cupón", r.cupon)}
      {r.pedidoAlVolver ? <div><span>Al volver</span><b>{fmt(r.pedidoAlVolver.monto)} · {r.pedidoAlVolver.items} · {fechaCorta(r.pedidoAlVolver.t)}</b></div>
        : linea("Resultado", r.volvio ? `Volvió el ${fechaCorta(r.volvio)}` : "Aún no vuelve")}
    </div>
  );
}

function EditarPanel({ f, rid, onClose, onSaved }: { f: Extract<Ficha, { anonimo: false }>; rid: string; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(f.qrNombre || f.nombre || "");
  const [email, setEmail] = useState(f.qrEmail || f.email || "");
  const [birth, setBirth] = useState(f.cumple ? f.cumple.slice(0, 10) : "");
  const [diet, setDiet] = useState((f.dieta || "").toLowerCase());
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    if (!email.includes("@")) { setErr("Escribe un correo válido"); return; }
    setSaving(true); setErr(null);
    try {
      const r = await fetch(`/api/panel/clients/${f.qrUserId}?restaurantId=${rid}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, birthDate: birth || null, dietType: diet || null }),
      });
      if (!r.ok) { const d = await r.json().catch(() => ({})); setErr(d.error || "No se pudo guardar"); return; }
      onSaved();
    } finally { setSaving(false); }
  };
  return (
    <Panel open onClose={onClose} title="Editar cliente" footer={<><Btn onClick={onClose} disabled={saving}>Cancelar</Btn><Btn kind="pri" onClick={save} disabled={saving}>{saving ? "Guardando…" : "Guardar"}</Btn></>}>
      <div className="q-sec">
        {err && <div className="q-err">{err}</div>}
        <Field label="Nombre"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre" /></Field>
        <Field label="Correo"><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="correo@ejemplo.cl" /></Field>
        <div className="q-g2">
          <Field label="Cumpleaños" opt><input type="date" value={birth} onChange={(e) => setBirth(e.target.value)} /></Field>
          <Field label="Dieta" opt>
            <select value={diet} onChange={(e) => setDiet(e.target.value)}>
              <option value="">Sin especificar</option><option value="omnivore">Come de todo</option><option value="vegetarian">Vegetariana</option><option value="vegan">Vegana</option>
            </select>
          </Field>
        </div>
        <p className="q-note">Son los datos que dejó en el menú digital. Sus pedidos no cambian.</p>
      </div>
    </Panel>
  );
}

function BorrarPanel({ f, rid, onClose, onDone }: { f: Extract<Ficha, { anonimo: false }>; rid: string; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const borrar = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/panel/clientes-v2/borrar`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, id: f.id }),
      });
      if (!r.ok) { const d = await r.json().catch(() => ({})); setErr(d.error || "No se pudo borrar"); return; }
      onDone();
    } finally { setBusy(false); }
  };
  return (
    <Panel open onClose={onClose} title="Borrar sus datos" footer={<><Btn onClick={onClose} disabled={busy}>Cancelar</Btn><Btn kind="pri" className="q-cl-red" onClick={borrar} disabled={busy}>{busy ? "Borrando…" : "Sí, borrar"}</Btn></>}>
      <div className="q-sec">
        {err && <div className="q-err">{err}</div>}
        <p style={{ margin: "0 0 10px", lineHeight: 1.55 }}><b>{f.nombre}</b> deja de aparecer en Clientes{f.qrUserId ? " y se borra su registro del menú digital (correo, cumpleaños y dieta)" : ""}.</p>
        <p className="q-note">Sus pedidos siguen en el historial de ventas, porque son parte de tu contabilidad. Si vuelve a comprar o a dejar sus datos, aparece de nuevo.</p>
      </div>
    </Panel>
  );
}


function ImportarPanel({ rid, onClose, onDone }: { rid: string; onClose: () => void; onDone: (msg: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<{ total: number; imported: number; skipped: number; withDate: number } | null>(null);

  const subir = async () => {
    if (!file) return;
    setBusy(true); setErr(null); setRes(null);
    try {
      const text = await file.text();
      const r = await fetch(`/api/panel/ecommerce/clientes/import?restaurantId=${rid}`, {
        method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: text,
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setErr(d.error || "No se pudo importar el archivo"); return; }
      setRes({ total: d.total ?? 0, imported: d.imported ?? 0, skipped: d.skipped ?? 0, withDate: d.withDate ?? 0 });
    } catch {
      setErr("No se pudo leer el archivo");
    } finally { setBusy(false); }
  };

  return (
    <Panel open onClose={onClose} title="Importar clientes"
      footer={res
        ? <Btn kind="pri" onClick={() => onDone(`${res.imported.toLocaleString("es-CL")} contactos importados`)}>Ver clientes</Btn>
        : <><Btn onClick={onClose} disabled={busy}>Cancelar</Btn><Btn kind="pri" onClick={subir} disabled={busy || !file}>{busy ? "Importando…" : "Importar"}</Btn></>}>
      <div className="q-sec">
        {err && <div className="q-err">{err}</div>}
        {res ? (
          <>
            <p style={{ margin: "0 0 10px", lineHeight: 1.55 }}>Listo ✅ Se importaron <b>{res.imported.toLocaleString("es-CL")}</b> contactos
              {res.withDate ? <> ({res.withDate.toLocaleString("es-CL")} con fecha de último pedido)</> : null}.</p>
            {res.skipped > 0 && <p className="q-note">{res.skipped.toLocaleString("es-CL")} fila(s) se omitieron por no tener teléfono ni correo válido.</p>}
            <p className="q-note">Aparecen en la lista con la etiqueta <b>Importado</b> y su estado (En riesgo / Perdido) según su último pedido. Si un teléfono ya es cliente tuyo en QuieroComer, gana el dato real.</p>
          </>
        ) : (
          <>
            <p style={{ margin: "0 0 10px", lineHeight: 1.55 }}>Sube un archivo <b>CSV</b> con tus clientes de otra base de datos. Detecto automáticamente las columnas de teléfono, nombre, dirección, nº de pedidos, total y fecha del último pedido.</p>
            <label className="q-imp-drop">
              <input type="file" accept=".csv,text/csv,text/plain" onChange={(e) => { setFile(e.target.files?.[0] || null); setErr(null); }} style={{ display: "none" }} />
              <Upload />
              <span>{file ? file.name : "Elegir archivo CSV…"}</span>
            </label>
            <p className="q-note">Son <b>solo contactos</b>: sirven para ver recencia, segmentar y mensajear. No se suman a tus reportes de ventas ni ingresos. Al importar se reemplaza la última lista subida.</p>
          </>
        )}
      </div>
    </Panel>
  );
}


// ── Modo demo (locales de demostración, como la pantalla anterior) ─────────
const hace = (d: number) => new Date(Date.now() - d * DIA).toISOString();
const DEMO: Datos = {
  modulos: ["menu", "cumple", "tienda", "ws", "pos", "loy", "enc"], totalAnonimos: 9730,
  anonimos: [{ id: "g_demo8f2a", visitas: 3, ultima: hace(0) }, { id: "g_demo1c7e", visitas: 1, ultima: hace(2) }],
  clientes: [
    { id: "d1", nombre: "Francisca Castillo", email: "fran.castillo@gmail.com", telefono: "981234567", origenes: ["menu", "cumple", "tienda", "pos", "loy", "enc"], pedidos: 14, gastado: 212400, ultima: hace(2), primera: hace(200), frecuenciaDias: 9, estado: "activo", cumple: "1994-03-14", dieta: "vegan", qrUserId: "d1", registrado: hace(200), via: "birthday_banner" },
    { id: "d2", nombre: "Andrés Araya", email: "andres@gmail.com", telefono: "966120034", origenes: ["ws", "tienda", "pos"], pedidos: 9, gastado: 118300, ultima: hace(0), primera: hace(110), frecuenciaDias: 12, estado: "activo", cumple: null, dieta: null, qrUserId: null, registrado: null, via: null },
    { id: "d3", nombre: "Paula Herrera", email: "paula.h@gmail.com", telefono: "976543210", origenes: ["menu", "pos", "enc"], pedidos: 6, gastado: 96500, ultima: hace(41), primera: hace(160), frecuenciaDias: 20, estado: "riesgo", cumple: "1990-08-02", dieta: null, qrUserId: "d3", registrado: hace(160), via: "session" },
    { id: "d4", nombre: "Joaquín Vidal", email: "joaquin@vidal.cl", telefono: null, origenes: ["tienda"], pedidos: 3, gastado: 41200, ultima: hace(95), primera: hace(180), frecuenciaDias: 30, estado: "perdido", cumple: null, dieta: null, qrUserId: null, registrado: null, via: null },
    { id: "d5", nombre: "Camila Ortiz", email: "camila.o@gmail.com", telefono: "999887766", origenes: ["menu", "cumple", "loy"], pedidos: 0, gastado: 0, ultima: hace(1), primera: hace(5), frecuenciaDias: null, estado: "nuevo", cumple: "1996-12-21", dieta: "vegetarian", qrUserId: "d5", registrado: hace(5), via: "birthday_banner" },
  ],
};
function demoFicha(id: string): Ficha {
  if (id.startsWith("g_")) return { anonimo: true, visitas: 3, eventos: [{ t: hace(0), tipo: "visita", origen: "menu", titulo: "Escaneó el menú digital en una mesa", detalle: "Miró 6 platos · 4 min" }] };
  const c = DEMO.clientes.find((x) => x.id === id) || DEMO.clientes[0];
  return {
    anonimo: false, id: c.id, nombre: c.nombre, email: c.email, telefono: c.telefono, emails: c.email ? [c.email] : [], telefonos: c.telefono ? [c.telefono] : [],
    origenes: c.origenes, estado: c.estado, cumple: c.cumple, dieta: c.dieta, qrUserId: c.qrUserId, qrEmail: c.email, qrNombre: c.nombre,
    pedidos: c.pedidos, gastado: c.gastado, ticket: c.pedidos ? Math.round(c.gastado / c.pedidos) : 0, frecuenciaDias: c.frecuenciaDias, visitas: 23,
    proyeccion: c.frecuenciaDias && c.pedidos ? Math.round((c.gastado / c.pedidos) * 30 / c.frecuenciaDias) : null,
    favoritos: c.pedidos ? ["Bowl Raíz", "Burger de lentejas"] : [], canal: c.pedidos ? ["Mesa", "Delivery"] : [], direccion: c.pedidos ? "Grecia 3725" : null,
    loyalty: c.origenes.includes("loy") ? { sellos: 7, meta: 10, tarjetas: 1 } : null, satisfaccion: c.origenes.includes("enc") ? { promedio: 4, n: 2 } : null,
    recuperacion: [], cupones: c.pedidos ? [{ codigo: "VUELVE10", t: hace(2), pedido: "#5553", descuento: 990 }] : [],
    dispositivos: 2, registrado: c.registrado, recibeCorreos: c.qrUserId ? true : null,
    eventos: [
      { t: hace(0), tipo: "visita", origen: "menu", titulo: "Escaneó el menú digital en una mesa", detalle: "Miró 6 platos · 12 min" },
      ...(c.pedidos ? [
        { t: hace(0), tipo: "pedido", origen: "pos", titulo: "Pagó Mesa 4 en el POS", detalle: "2 Bowl Raíz, 1 Kombucha · $24.600" } as Ev,
        { t: hace(2), tipo: "pedido", origen: "tienda", titulo: "Pedido #5553 por la tienda online", detalle: "Delivery a Grecia 3725 · 1 Burger de lentejas · $9.390 · usó cupón VUELVE10" } as Ev,
      ] : []),
      ...(c.origenes.includes("loy") ? [{ t: hace(0), tipo: "loyalty", origen: "loy", titulo: "Sumó un sello", detalle: "Tarjeta de fidelidad" } as Ev] : []),
      ...(c.origenes.includes("enc") ? [{ t: hace(11), tipo: "encuesta", origen: "enc", titulo: "Respondió la encuesta de satisfacción", detalle: "★★★★☆ 4,0 · «La comida rica, el delivery llegó tibio»" } as Ev] : []),
      ...(c.registrado ? [{ t: c.registrado, tipo: "registro", origen: c.via === "birthday_banner" ? "cumple" : "menu", titulo: c.via === "birthday_banner" ? "Registró su cumpleaños en el menú digital" : "Dejó su correo en el menú digital", detalle: "Recibe saludos y beneficios de cumpleaños" } as Ev] : []),
    ],
  };
}

function ClStyles() {
  return <style>{`
    .q-cl .q-cl-m{display:none}
    .q-cl-k .q-stats{grid-template-columns:repeat(4,minmax(0,1fr))!important}
    .q-cl-bar{display:flex;gap:8px;margin-bottom:12px;align-items:center}
    .q-cl-srch{flex:1;display:flex;align-items:center;gap:8px;background:#fff;border:1px solid var(--pline);border-radius:10px;padding:0 12px;min-width:0}
    .q-cl-srch svg{width:16px;height:16px;color:var(--mute);flex:none}.q-cl-srch input{flex:1;min-width:0;border:0;outline:0;font:inherit;font-size:14.5px;padding:10px 0;background:none;color:var(--ink)}
    .q-cl-srch:focus-within{border-color:var(--amber);box-shadow:0 0 0 4px var(--amber-tint2)}
    .q-cl-sel{position:relative;display:inline-flex;align-items:center;gap:6px;padding:9px 12px;border-radius:10px;background:#fff;box-shadow:inset 0 0 0 1px var(--pline);font-weight:600;color:var(--ink2);white-space:nowrap;cursor:pointer}
    .q-cl-sel svg{width:15px;height:15px;color:var(--mute)}
    .q-cl-sel select{position:absolute;inset:0;opacity:0;cursor:pointer;font:inherit}
    .q-cl-sel.on{background:var(--amber-tint);box-shadow:inset 0 0 0 1px #FBD786;color:#8A5A00}
    .q-cl-sel:focus-within{box-shadow:inset 0 0 0 1px var(--amber),0 0 0 4px var(--amber-tint2)}
    .q-cl-fil{position:relative;width:42px;height:42px;flex:none;border-radius:10px;background:#fff!important;box-shadow:inset 0 0 0 1px var(--pline);display:none;place-items:center;color:var(--ink2)!important}
    .q-cl-fil svg{width:18px;height:18px}.q-cl-fil i{position:absolute;top:8px;right:8px;width:8px;height:8px;border-radius:50%;background:var(--amber)}
    .q-cl-cats{display:flex;gap:6px;margin-bottom:12px;overflow-x:auto;scrollbar-width:none}.q-cl-cats::-webkit-scrollbar{display:none}
    .q-cl-cats button{flex:none;display:inline-flex;align-items:center;gap:7px;padding:7px 12px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff;font-weight:600;font-size:13px;color:var(--ink2)}
    .q-cl-cats button span{font-size:12px;color:var(--mute);font-variant-numeric:tabular-nums}
    .q-cl-cats button.on{background:#FFF4D6;box-shadow:inset 0 0 0 1px #F7DD9A;color:#A86E00}.q-cl-cats button.on span{color:#A86E00}
    .q-cl-cats.sm{padding:0 18px;margin-bottom:6px}.q-cl-cats.sm button{padding:6px 11px;font-size:12.5px}
    .q-cl-fo{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--ink3);margin:-2px 2px 12px}.q-cl-fo b{color:var(--ink)}
    .q .q-cl-fo button{margin-left:6px;color:var(--amber-ink);font-weight:600;font-size:13px}
    .q-otags{display:flex;flex-wrap:wrap;gap:4px}
    .q-otam{font-size:12px;color:var(--ink3,#78716C);align-self:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:180px}
    .q-otag{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:600;padding:2px 8px 2px 7px;border-radius:999px;background:color-mix(in srgb,var(--oc) 10%,#fff);color:color-mix(in srgb,var(--oc) 75%,#292524);white-space:nowrap}
    .q-otag::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--oc)}
    .q-otag.more{background:#F5F5F4;color:var(--ink3)}.q-otag.more::before{display:none}
    .q-cav{border-radius:50%;background:var(--dark);color:#fff;display:grid;place-items:center;font-weight:700;flex:none;letter-spacing:.02em}
    .q-cav.anon{background:#B5B0A6}
    .q-lost{background:#FEF2F2;color:#C2410C}
    .q-cl-tw{overflow-x:auto}
    .q-cl-t{width:100%;border-collapse:collapse;font-size:14px}
    .q-cl-t th{font:600 11px var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--mute);text-align:left;padding:12px 14px;border-bottom:1px solid var(--line);white-space:nowrap}
    .q-cl-t th.q-cl-sort{padding:0}
    .q-cl-sort button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:5px;width:100%;padding:12px 14px;cursor:pointer;font:inherit;letter-spacing:inherit;text-transform:inherit;color:inherit}
    .q-cl-sort.n button{justify-content:flex-end}
    .q-cl-sort button:hover{color:var(--ink)}
    .q-cl-sort button:focus-visible{outline:2px solid var(--amber);outline-offset:-2px;border-radius:6px}
    .q-cl-sort svg{width:13px;height:13px;flex:none}
    .q-cl-sort svg.z{opacity:0;transition:opacity .12s}
    .q-cl-sort button:hover svg.z{opacity:.55}
    .q-cl-sort.on{color:var(--ink)}.q-cl-sort.on svg{color:var(--amber-ink)}
    .q-cl-t td{padding:11px 14px;border-top:1px solid #F3F1EC;vertical-align:middle}
    .q-cl-t tbody tr:first-child td{border-top:0}
    .q-cl-t tbody tr{cursor:pointer}.q-cl-t tbody tr:hover{background:#FCFBF9}.q-cl-t tbody tr:hover b{text-decoration:underline;text-underline-offset:3px}
    .q-cl-t tbody tr:focus-visible{outline:2px solid var(--amber);outline-offset:-2px}
    .q-cl-t .n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
    .q-cl-t .v{color:var(--ink3);white-space:nowrap}
    .q-cl-t td:last-child{width:28px;padding-left:0}
    .q-cl-who{display:flex;align-items:center;gap:11px;min-width:0}.q-cl-who>span:last-child{min-width:0;display:flex;flex-direction:column}
    .q-cl-who b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:240px}.q-cl-who small{color:var(--ink3);font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:240px}
    .q-cl-cards{flex-direction:column;gap:8px}
    .q-cl-card{display:flex;align-items:center;gap:12px;width:100%;text-align:left;background:#fff!important;border:1px solid var(--line)!important;border-radius:14px;padding:12px 12px 12px 14px}
    .q-cl-cb{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
    .q-cl-ct{display:flex;align-items:center;justify-content:space-between;gap:8px}.q-cl-ct b{font-weight:600;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .q-cl-cm{font-size:13px;color:var(--ink3)}
    .q-cl-more{display:flex;justify-content:center;margin:4px 0 12px}
    .q-cl-lock{display:flex;align-items:center;gap:14px}.q-cl-lock>svg{width:20px;height:20px;color:var(--amber-ink);flex:none}
    .q-cl-lock>span{flex:1;display:flex;flex-direction:column}.q-cl-lock small{color:var(--ink3);font-size:13px;margin-top:2px;line-height:1.45}
    .q-cl-lock a{text-decoration:none}
    .q-cl-off{opacity:.65}
    .q-cl-sheet{align-items:flex-end;justify-content:stretch}
    .q-cl-sh{background:#fff;width:100%;border-radius:18px 18px 0 0;padding:6px 0 16px;animation:qup .2s ease-out;max-height:85vh;overflow:auto}
    @keyframes qup{from{transform:translateY(30px);opacity:.4}}
    .q-cl-shh{display:flex;align-items:center;justify-content:space-between;padding:8px 16px 0}.q-cl-shh b{font-size:17px}
    .q-cl-opts{display:flex;flex-wrap:wrap;gap:6px;padding:4px 16px 6px}
    .q-cl-opts button{padding:8px 13px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff;font-weight:600;font-size:13.5px;color:var(--ink2)}
    .q-cl-opts button.on{background:var(--amber-tint);box-shadow:inset 0 0 0 1px #FBD786;color:#8A5A00}
    .q-cl-shf{display:flex;gap:8px;padding:14px 16px 0}.q-cl-shf .q-pri{flex:1;justify-content:center}
    /* Ficha */
    .q-cl-fp .q-pan{width:min(1000px,100%);background:#FAF9F7}
    .q-cl-fp .q-pan-b{padding:16px 20px 24px}
    .q-cl-bk{font-size:24px;line-height:1;color:var(--ink3);padding:0 4px}
    .q-cl-hero{display:flex;align-items:flex-start;gap:16px;background:#fff;border:1px solid var(--line);border-radius:14px;padding:18px;margin-bottom:12px}
    .q-cl-hi{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px}
    .q-cl-ht{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.q-cl-ht h2{margin:0;font-size:21px;font-weight:800;letter-spacing:-.02em}
    .q-cl-hc{display:flex;flex-wrap:wrap;gap:6px 16px;color:var(--ink2);font-size:13.5px}.q-cl-hc span{display:inline-flex;align-items:center;gap:6px;min-width:0;overflow-wrap:anywhere}
    .q-cl-hc svg{width:14px;height:14px;color:var(--mute);flex:none}
    .q-cl-ha{position:relative;display:flex;gap:8px;flex:none}
    .q-cl-menu{position:absolute;right:0;top:calc(100% + 6px);background:#fff;border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 30px rgba(23,22,15,.14);padding:6px;min-width:220px;z-index:5;display:flex;flex-direction:column}
    .q-cl-menu a,.q-cl-menu button,.q-cl-menu span{display:flex;align-items:center;gap:9px;padding:9px 10px;border-radius:8px;font-weight:600;font-size:13.5px;color:var(--ink2);text-decoration:none;text-align:left}
    .q-cl-menu a:hover,.q-cl-menu button:hover{background:var(--hover)}
    .q-cl-menu svg{width:16px;height:16px;flex:none}.q-cl-menu .bad{color:#B91C1C!important}
    .q-cl-menu .off{color:var(--mute);flex-wrap:wrap}.q-cl-menu .off small{width:100%;padding-left:25px;font-weight:500;font-size:12px}
    .q-cl-fk .q-stats{grid-template-columns:repeat(4,minmax(0,1fr))!important}
    .q-cl-fk .q-stats>div{background:#fff}
    .q-cl-fa{display:grid;grid-template-columns:330px minmax(0,1fr);gap:16px;align-items:start}
    .q-cl-fa.solo{grid-template-columns:1fr}
    .q-cl-side{display:flex;flex-direction:column;gap:12px;min-width:0}
    .q-cl-pf{background:#fff;border:1px solid #EEECE7;border-radius:16px;padding:16px}
    .q-cl-pfh{display:flex;align-items:center;gap:12px}
    .q-cl-pfn{flex:1;min-width:0}.q-cl-pfn .q-cl-ht{gap:7px}.q-cl-pfn h2{font-size:19px!important;line-height:1.2;overflow-wrap:anywhere}
    .q-cl-pfn>small{display:block;margin-top:3px;font-size:12.5px;color:#A8A29E;overflow-wrap:anywhere;line-height:1.4}.q-cl-pfn .nw{white-space:nowrap}
    .q-cl-pfh .q-cl-ha{align-self:flex-start}
    .q-cl-pfp{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:12px}
    .q-cl-sp{font-size:11.5px;font-weight:600;padding:3px 9px;border-radius:99px;background:#F3F1EC;color:#57534E;white-space:nowrap}
    .q-cl-acc{display:flex;gap:8px;margin-top:12px}
    .q-cl-acc>*{flex:1;min-width:0;display:flex;align-items:center;justify-content:center;gap:6px;height:38px;border-radius:11px;background:#fff;border:1px solid #E7E5E0;font-size:13px;font-weight:600;color:#57534E;text-decoration:none;white-space:nowrap}
    .q-cl-acc>a:hover{border-color:#D6D3D1;background:#FAF9F7}.q-cl-acc .wa{color:#15803d}.q-cl-acc .off{opacity:.45;cursor:default}
    .q-cl-acc svg{width:15px;height:15px;flex:none}
    .q-cl-strip{display:grid;grid-template-columns:1fr 1fr;background:#fff;border:1px solid #EEECE7;border-radius:16px;overflow:hidden}
    .q-cl-strip>div{padding:11px 12px;min-width:0;border-left:1px solid #F1EFEA;border-top:1px solid #F1EFEA}
    .q-cl-strip>div:nth-child(odd){border-left:0}.q-cl-strip>div:nth-child(-n+2){border-top:0}
    .q-cl-strip small{display:block;font-size:10.5px;color:#A8A29E;font-weight:600;text-transform:uppercase;letter-spacing:.04em}
    .q-cl-strip b{display:block;font-size:16px;font-weight:700;margin-top:3px;color:#292524;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .q-cl-strip em{display:block;font-style:normal;font-size:11.5px;color:#A8A29E;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .q-cl-dt{font-size:12px;font-weight:700;color:#A8A29E;text-transform:uppercase;letter-spacing:.05em;margin:6px 2px -2px;line-height:1}
    .q-cl-fa .q-cl-det .q-box:last-child{margin-bottom:0}
    .q-cl-fa .q-cl-kv>b{max-width:62%}
    .q-cl-split{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:12px;align-items:start}
    .q-cl-split.solo{grid-template-columns:1fr}
    .q-cl-act{padding-bottom:6px}
    .q-cl-tl{padding:8px 18px 10px}
    .q-cl-tli{display:grid;grid-template-columns:12px minmax(0,1fr);gap:12px;position:relative;padding-bottom:16px}
    .q-cl-tli::before{content:"";position:absolute;left:5px;top:14px;bottom:-2px;width:2px;background:#F1EFEA}
    .q-cl-tli:last-child::before{display:none}
    .q-cl-tli i{width:12px;height:12px;border-radius:50%;background:var(--oc);margin-top:3px;box-shadow:0 0 0 3px color-mix(in srgb,var(--oc) 16%,#fff)}
    .q-cl-tli div{display:flex;flex-direction:column;gap:2px;min-width:0}
    .q-cl-tli b{font-weight:700;font-size:14px}.q-cl-tli span{color:var(--ink2);font-size:13px;line-height:1.45;overflow-wrap:anywhere}.q-cl-tli small{color:var(--mute);font-size:12px}
    .q-cl-det .q-box{margin-bottom:12px}
    .q-cl-kv{display:flex;align-items:center;gap:10px;width:100%;padding:10px 18px;border-top:1px solid #F3F1EC;text-align:left;font-size:13.5px;background:#fff}
    .q-eb+.q-cl-kv,.q-eb+div>.q-cl-kv{border-top:0}
    .q-cl-kv>span{flex:1;min-width:0;color:var(--ink2);display:flex;flex-direction:column}.q-cl-kv>span small{color:var(--mute);font-size:12px}
    .q-cl-kv>b{font-weight:600;text-align:right;max-width:60%;overflow-wrap:anywhere}
    .q-cl-kv .q-cl-vd{flex:none;color:var(--amber-ink);font-weight:600;font-size:12.5px;max-width:none}
    .q-cl-rec{margin:0 18px 12px;padding:10px 12px;border-radius:10px;background:#FAF9F7;border:1px solid #F3F1EC;display:flex;flex-direction:column;gap:6px;font-size:13px}
    .q-cl-rec div{display:flex;gap:10px;justify-content:space-between}.q-cl-rec span{color:var(--ink3)}.q-cl-rec b{font-weight:600;text-align:right}
    .q-cl-pa{padding:6px 18px 14px;display:flex;flex-wrap:wrap;gap:8px}
    .q-cl-kv button.q-cl-vd{display:inline-flex;align-items:center;gap:5px}.q-cl-kv button.q-cl-vd svg{width:14px;height:14px}
    .q-cl-hi .q-btn svg,.q-cl-pa .q-btn svg{width:15px;height:15px}
    .q-cl-ul{display:flex;flex-direction:column;gap:8px;margin-top:12px}
    .q-cl-ul .q-cl-card:hover{border-color:#FBD786!important;background:#FFFBF5!important}
    .q-cl-uq{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:14px;border:1px solid var(--line);border-radius:12px;background:#FAF9F7}
    .q-cl-uq .q-cl-who{flex:1;min-width:180px}.q-cl-um{width:18px;height:18px;color:var(--amber-ink);flex:none}
    .q-cl-red{background:#B91C1C!important}.q-cl-red:hover{background:#991B1B!important}
    .q-cl-tabs{display:none;gap:22px;border-bottom:1px solid #E7E5E0;padding:0 2px;margin-top:2px}
    .q .q-cl-tabs button{padding:0 0 10px;font-size:14px;font-weight:600;color:#A8A29E;position:relative}
    .q .q-cl-tabs button.on{color:#292524}
    .q .q-cl-tabs button.on::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:2.5px;border-radius:3px;background:#F0B03A}
    @media(max-width:700px){
      .q-cl .q-cl-d{display:none!important}
      .q-cl .q-cl-m{display:flex}
      .q-cl .q-cl-fil{display:grid}
      .q-cl-k .q-stats{grid-template-columns:1fr 1fr!important}
      .q-cl-k .q-stats>div:nth-child(3):last-child{grid-column:auto}
      .q-cl-fp .q-pan-b{padding:12px 14px 20px}
      .q-cl-hero{flex-wrap:wrap;padding:14px;gap:12px}
      .q-cl-hi{width:calc(100% - 68px);flex:none}
      .q-cl-ha{width:100%;justify-content:flex-end}.q-cl-ha>.q-cl-ed{flex:1;justify-content:center}
      .q-cl-pfh .q-cl-ha{width:auto}
      .q-cl-fk .q-stats{grid-template-columns:1fr 1fr!important}
      .q-cl-fk .q-stats>div:nth-child(3):last-child{grid-column:auto}
      .q-cl-fk .q-stats b{font-size:17px}
      .q-cl-tabs{display:flex}
      .q-cl-fa{grid-template-columns:1fr;gap:12px}
      .q-cl-fa.v-act .q-cl-det{display:none}
      .q-cl-fa.v-det .q-cl-act{display:none}
      .q-cl-dt{display:none}
      .q-cl-pf{padding:14px}
      .q-cl-strip{grid-template-columns:repeat(4,minmax(0,1fr))}
      .q-cl-strip>div{border-top:0!important;border-left:1px solid #F1EFEA!important;padding:10px 8px}.q-cl-strip>div:first-child{border-left:0!important}
      .q-cl-strip b{font-size:14.5px}.q-cl-strip em{font-size:11px}
      .q-cl-fa.solo .q-cl-strip{grid-template-columns:1fr 1fr}
      .q-cl-split{grid-template-columns:1fr}
      .q-cl-split.v-act .q-cl-det{display:none}
      .q-cl-split.v-det .q-cl-act{display:none}
      .q-cl-lock{flex-wrap:wrap}.q-cl-lock a{width:100%;justify-content:center}
    }
    .q-imp-drop{display:flex;align-items:center;gap:10px;justify-content:center;padding:18px 14px;border:2px dashed #D9D5CC;border-radius:14px;cursor:pointer;color:var(--dark);font-weight:600;background:#FBFAF8;transition:border-color .15s,background .15s}
    .q-imp-drop:hover{border-color:#FEAC01;background:#FFFCF3}
    .q-imp-drop svg{width:20px;height:20px;flex:none}
  `}</style>;
}

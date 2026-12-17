"use client";
// Campañas y recuperación › Campañas y › Automáticas (dic 2026, antes Clientes › Campañas). Correos a segmentos de clientes, con cupón único por
// cliente, envío ahora o programado, resultados (abrieron, pidieron, ventas) y 4 automáticas que se envían solas.
// Direcciones: (inicio) · ?nueva=1&paso=1|2|3[&id=<borrador>][&seg=<segmento listo>] · ?ver=<id> · ?auto=<clave>
// APIs: /api/panel/campanas (+ /segmento, /vista, /prueba, /auto, /[id]).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, Check, ChevronRight, Plus, X } from "lucide-react";
import Link from "next/link";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { useVistaSucursal } from "@/components/v2/vistaSucursal";
import { Btn, Girando, Panel, Pill, Switch, Toast, V2Styles, fmt } from "@/components/v2/ui";
import { useUrl, useMovil } from "./crm";

// ───────────────────────── Tipos ─────────────────────────
type Origen = "tienda" | "ws" | "pos" | "app" | "menu" | "loy";
type Estado = "activo" | "nuevo" | "riesgo" | "perdido";
type Filtros = {
  pedidosMin?: number | null; pedidosMax?: number | null; ultimoMasDe?: number | null; ultimoMenosDe?: number | null;
  primeroMenosDe?: number | null; gastoMin?: number | null; gastoMax?: number | null; ticketMin?: number | null; topPct?: number | null;
  canales?: Origen[] | null; estados?: Estado[] | null; plato?: string | null; cumpleMes?: boolean | null; loyalty?: boolean | null;
};
type Cupon = { pct: number; dias: number } | null;
type Camp = {
  id: string; nombre: string; estado: string; filtros: Filtros; asunto: string; cuerpo: string; cupon: Cupon;
  programadaPara: string | null; enviadaAt: string | null; createdAt: string; total: number;
  enviados: number; abiertos: number; pidieron: number; ventas: number;
};
type Auto = {
  key: string; nombre: string; cuando: string; activa: boolean; asunto: string; cuerpo: string; cupon: Cupon;
  cfg: { dias?: number; n?: number; canal?: "correo" | "whatsapp" | "ambos" }; enviados30: number; pidieron30: number; ventas30: number;
};
type Datos = {
  demo: boolean; email: string | null;
  recuperacion?: { activa: boolean; pct: number | null };
  tienda: { nombre: string; cupones: boolean; url: string; accent: string; logoUrl: string | null };
  totalClientes: number; conCorreo: number;
  resumen: { enviados: number; abiertos: number; pidieron: number; ventas: number };
  presets: { key: string; nombre: string; desc: string; filtros: Filtros; total: number }[];
  platos: string[]; autos: Auto[]; campanas: Camp[];
  regaloCumple?: string | null;
  cumpleHoy?: { nombre: string; telefono: string }[];
};
type Seg = {
  total: number; base: number; reciben: number; sinCorreo: number; deBaja: number; recien: number; sobreTope: number;
  gastado: number; ticket: number; pedidosProm: number; diasProm: number | null;
  muestra: { nombre: string; pedidos: number; dias: number | null; plato: string | null }[];
};
type Detalle = {
  campana: { id: string; tipo: string; nombre: string; estado: string; asunto: string; cuerpo: string; cupon: Cupon; programadaPara: string | null; enviadaAt: string | null; createdAt: string; total: number; filtros: Filtros };
  totales: { enviados: number; pendientes: number; fallidos: number; abiertos: number; clics: number; pidieron: number; ventas: number; cupones: number };
  destinatarios: { nombre: string; email: string; estado: string; fecha: string | null; ventas: number; cupon: string | null; cuponUsado: boolean }[];
};

const ICO: Record<string, [string, string]> = {
  mejores: ["⭐", "#FFF3D6"], riesgo: ["⏳", "#FDECEC"], unavez: ["1️⃣", "#E8F0FB"], nuevos: ["🌱", "#E9F6EC"], cumple: ["🎂", "#FBE9F3"], todos: ["📬", "#F1EFEA"],
};
const CANALES: [Origen, string][] = [["tienda", "Tienda online"], ["ws", "WhatsApp"], ["pos", "Punto de venta"], ["app", "Apps de delivery"], ["menu", "Menú digital"], ["loy", "Loyalty"]];
const ESTADOS: [Estado, string][] = [["activo", "Activos"], ["nuevo", "Nuevos"], ["riesgo", "En riesgo"], ["perdido", "Perdidos"]];
const VARS: [string, string][] = [["{nombre}", "Nombre"], ["{plato_favorito}", "Plato favorito"], ["{dias_sin_pedir}", "Días sin pedir"], ["{local}", "Tu local"]];
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const fecha = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" }) : "—");
const fechaHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Santiago" }) : "—");
const nf = (n: number) => n.toLocaleString("es-CL");

// ───────────────────────── Filtros (paso 1) ─────────────────────────
type FKey = "pedidos" | "ultimo" | "primero" | "gasto" | "ticket" | "top" | "canal" | "estado" | "plato" | "cumple" | "loyalty";
const FDEF: [FKey, string][] = [
  ["pedidos", "Cantidad de pedidos"], ["ultimo", "Último pedido"], ["gasto", "Gasto total"], ["ticket", "Ticket promedio"], ["top", "Los que más gastan"],
  ["canal", "Canal"], ["estado", "Tipo de cliente"], ["plato", "Plato que pide"], ["primero", "Primer pedido"], ["cumple", "Cumplen este mes"], ["loyalty", "Miembro Loyalty"],
];
const tiene = (f: Filtros, k: FKey): boolean => {
  switch (k) {
    case "pedidos": return f.pedidosMin != null || f.pedidosMax != null;
    case "ultimo": return f.ultimoMasDe != null || f.ultimoMenosDe != null;
    case "primero": return f.primeroMenosDe != null;
    case "gasto": return f.gastoMin != null || f.gastoMax != null;
    case "ticket": return f.ticketMin != null;
    case "top": return f.topPct != null;
    case "canal": return !!f.canales?.length;
    case "estado": return !!f.estados?.length;
    case "plato": return !!f.plato;
    case "cumple": return !!f.cumpleMes;
    case "loyalty": return !!f.loyalty;
  }
};
const sinFiltro = (f: Filtros, k: FKey): Filtros => {
  const n = { ...f };
  const del: Record<FKey, (keyof Filtros)[]> = {
    pedidos: ["pedidosMin", "pedidosMax"], ultimo: ["ultimoMasDe", "ultimoMenosDe"], primero: ["primeroMenosDe"], gasto: ["gastoMin", "gastoMax"],
    ticket: ["ticketMin"], top: ["topPct"], canal: ["canales"], estado: ["estados"], plato: ["plato"], cumple: ["cumpleMes"], loyalty: ["loyalty"],
  };
  for (const x of del[k]) delete n[x];
  return n;
};
const conFiltro = (f: Filtros, k: FKey, platos: string[]): Filtros => {
  const d: Record<FKey, Filtros> = {
    pedidos: { pedidosMin: 3 }, ultimo: { ultimoMasDe: 30 }, primero: { primeroMenosDe: 30 }, gasto: { gastoMin: 40000 }, ticket: { ticketMin: 15000 },
    top: { topPct: 10 }, canal: { canales: ["tienda"] }, estado: { estados: ["riesgo"] }, plato: { plato: platos[0] || "" }, cumple: { cumpleMes: true }, loyalty: { loyalty: true },
  };
  return { ...f, ...d[k] };
};
const numOrNull = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.round(Number(v.replace(/\D/g, "")) || 0)));

function resumenFiltros(f: Filtros, presets: Datos["presets"]): string {
  const p = presets.find((x) => JSON.stringify(x.filtros) === JSON.stringify(f));
  if (p) return p.nombre;
  const out: string[] = [];
  if (f.topPct != null) out.push(`el ${f.topPct}% que más gasta`);
  if (f.pedidosMin != null && f.pedidosMin === f.pedidosMax) out.push(`${f.pedidosMin} pedido${f.pedidosMin === 1 ? "" : "s"}`);
  else { if (f.pedidosMin != null) out.push(`${f.pedidosMin}+ pedidos`); if (f.pedidosMax != null) out.push(`máx. ${f.pedidosMax} pedidos`); }
  if (f.ultimoMasDe != null) out.push(`sin pedir hace ${f.ultimoMasDe}+ días`);
  if (f.ultimoMenosDe != null) out.push(`pidió en los últimos ${f.ultimoMenosDe} días`);
  if (f.primeroMenosDe != null) out.push(`nuevos (${f.primeroMenosDe} días)`);
  if (f.gastoMin != null) out.push(`gastó más de ${fmt(f.gastoMin)}`);
  if (f.gastoMax != null) out.push(`gastó menos de ${fmt(f.gastoMax)}`);
  if (f.ticketMin != null) out.push(`ticket sobre ${fmt(f.ticketMin)}`);
  if (f.canales?.length) out.push(f.canales.map((c) => CANALES.find((x) => x[0] === c)?.[1]).join(" o "));
  if (f.estados?.length) out.push(f.estados.map((c) => ESTADOS.find((x) => x[0] === c)?.[1].toLowerCase()).join(" o "));
  if (f.plato) out.push(`piden ${f.plato}`);
  if (f.cumpleMes) out.push("cumplen este mes");
  if (f.loyalty) out.push("miembros Loyalty");
  const s = out.join(" · ");
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : "Todos con correo";
}

// ───────────────────────── Componente ─────────────────────────
export default function CampanasV2({ vista = "campanas" }: { vista?: "campanas" | "automaticas" }) {
  const session = useSessionContext();
  const vistaSuc = useVistaSucursal();
  // Varias sucursales (dueño, dic 2026): las campañas son de cada local (sus clientes, su cupón). En «Todas» se elige
  // la sucursal arriba, solo entre las que tienen el módulo; antes se usaba la elegida en el menú aunque no lo tuviera.
  const conModulo = useMemo(() => {
    if (vistaSuc.tipo === "una") return [];
    return ((session?.restaurants || []) as { id: string; name: string; campanasOn?: boolean; ecommerceStoreConfig?: unknown }[])
      .filter((r) => vistaSuc.ids.includes(r.id) && r.campanasOn !== false)
      .map((r) => {
        const lugar = ((r.ecommerceStoreConfig && typeof r.ecommerceStoreConfig === "object" ? (r.ecommerceStoreConfig as { branchName?: string }).branchName : "") || "").trim();
        return { id: r.id, nombre: lugar || r.name };
      });
  }, [vistaSuc, session?.restaurants]);
  const [ridElegido, setRidElegido] = useState<string | null>(null);
  useEffect(() => { try { setRidElegido(sessionStorage.getItem("qc_cp_local")); } catch {} }, []);
  const elegirLocal = (id: string) => { setRidElegido(id); try { sessionStorage.setItem("qc_cp_local", id); } catch {} };
  const sel = session?.selectedRestaurantId || null;
  const rid = conModulo.length
    ? (conModulo.find((x) => x.id === ridElegido) || conModulo.find((x) => x.id === sel) || conModulo[0]).id
    : sel;
  const [sp, setSp] = useUrl();
  const movil = useMovil(760);
  const [d, setD] = useState<Datos | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const aviso = useCallback((t: string) => { setToast(t); setTimeout(() => setToast(null), 3200); }, []);

  const cargar = useCallback(async () => {
    if (!rid) return;
    setErr(null);
    try {
      const r = await fetch(`/api/panel/campanas?restaurantId=${rid}${vista === "automaticas" ? "&lite=1" : ""}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Error");
      setD(j);
    } catch (e) { setErr((e as Error).message || "No se pudieron cargar las campañas"); }
  }, [rid, vista]);
  useEffect(() => { setD(null); cargar(); }, [cargar]);

  const nueva = sp.get("nueva") === "1";
  const ver = sp.get("ver");
  const autoKey = sp.get("auto");

  return (
    <div className="q cp">
      <V2Styles /><style>{CSS}</style>
      {conModulo.length > 1 && !nueva && !ver && (
        <div className="cp-suc" role="tablist" aria-label="Sucursal">
          <span>Sucursal</span>
          {conModulo.map((x) => <button key={x.id} type="button" role="tab" aria-selected={x.id === rid} className={x.id === rid ? "on" : ""} onClick={() => elegirLocal(x.id)}>{x.nombre}</button>)}
        </div>
      )}
      {!d && !err && <Girando texto={vista === "automaticas" ? "Cargando automáticas…" : "Cargando campañas…"} />}
      {err && <div className="q-err">{err} <button className="q-link" onClick={cargar}>Reintentar</button></div>}
      {d && rid && vista === "automaticas" && <Automaticas d={d} rid={rid} setSp={setSp} aviso={aviso} recargar={cargar} />}
      {d && rid && vista !== "automaticas" && (nueva
        ? <Asistente d={d} rid={rid} sp={sp} setSp={setSp} aviso={aviso} recargar={cargar} movil={movil} />
        : ver
          ? <VerCampana rid={rid} id={ver} d={d} setSp={setSp} aviso={aviso} recargar={cargar} />
          : <Inicio d={d} setSp={setSp} />)}
      {d && rid && autoKey && <EditarAuto rid={rid} d={d} k={autoKey} setSp={setSp} aviso={aviso} recargar={cargar} />}
      <Toast text={toast} />
    </div>
  );
}

type SetSp = (patch: Record<string, string | null>, replace?: boolean) => void;

// ───────────────────────── Inicio ─────────────────────────
function Inicio({ d, setSp }: { d: Datos; setSp: SetSp }) {
  const r = d.resumen;
  const estadoPill = (c: Camp) => c.estado === "enviada" ? <Pill tone="ok">Enviada</Pill> : c.estado === "enviando" ? <Pill tone="warn">Enviando…</Pill>
    : c.estado === "programada" ? <Pill tone="warn">Programada</Pill> : <Pill>Borrador</Pill>;
  const sub = (c: Camp) => [resumenFiltros(c.filtros, d.presets), c.estado === "programada" ? fechaHora(c.programadaPara) : c.enviadaAt ? fecha(c.enviadaAt) : fecha(c.createdAt), c.cupon ? `cupón ${c.cupon.pct}%` : null].filter(Boolean).join(" · ");
  const abrir = (c: Camp) => c.estado === "borrador" ? setSp({ nueva: "1", paso: "1", id: c.id }) : setSp({ ver: c.id });
  return (
    <>
      <div className="q-hd">
        <div><h1>Campañas</h1><p className="q-lead">Elige a qué clientes escribirles, mándales un correo con tu marca y mira cuánto vendiste gracias a cada campaña.</p></div>
        <div className="q-hd-a"><Btn kind="pri" onClick={() => setSp({ nueva: "1", paso: "1", seg: null, id: null })}><Plus /> Nueva campaña</Btn></div>
      </div>
      {d.demo && <div className="cp-demo">Cuenta demo: puedes probar todo, pero no se envían correos reales a los clientes.</div>}
      <div className="cp-kpis">
        <div><small>Enviados (30 días)</small><b>{nf(r.enviados)}</b><em>{nf(d.conCorreo)} clientes con correo</em></div>
        <div><small>Abrieron</small><b>{r.enviados ? pct(r.abiertos, r.enviados) + "%" : "—"}</b><em>{nf(r.abiertos)} correos abiertos</em></div>
        <div><small>Pidieron después</small><b>{nf(r.pidieron)}</b><em className="up">{r.enviados ? `${(Math.round((r.pidieron / r.enviados) * 1000) / 10).toLocaleString("es-CL")}% de los que recibieron` : "en los 7 días siguientes"}</em></div>
        <div><small>Ventas generadas</small><b className="up">{fmt(r.ventas)}</b><em className="up">pedidos ≤7 días después</em></div>
      </div>

      <div className="q-box">
        <div className="q-eb">Segmentos listos · toca uno para enviarle una campaña</div>
        <div className="cp-segs">
          {d.presets.map((p) => (
            <button key={p.key} className="cp-seg" onClick={() => setSp({ nueva: "1", paso: "1", seg: p.key, id: null })}>
              <span className="cp-seg-h"><i style={{ background: ICO[p.key]?.[1] }}>{ICO[p.key]?.[0]}</i><b>{p.nombre}</b></span>
              <small>{p.desc}</small>
              <span className="cp-seg-f"><span><b>{nf(p.total)}</b> clientes</span><em>Enviar campaña <ArrowRight /></em></span>
            </button>
          ))}
        </div>
      </div>

      <div className="q-box">
        <div className="q-eb">Tus campañas</div>
        {!d.campanas.length ? (
          <div className="q-empty"><b>Aún no envías campañas</b><p>Elige un segmento listo o arma uno a tu medida.</p><Btn kind="pri" onClick={() => setSp({ nueva: "1", paso: "1", seg: null, id: null })}><Plus /> Nueva campaña</Btn></div>
        ) : (
          <div className="cp-tbl">
            <div className="cp-tr cp-th"><span>Campaña</span><span>Estado</span><span>Enviados</span><span>Abrieron</span><span>Pidieron</span><span>Ventas</span></div>
            {d.campanas.map((c) => {
              const sent = c.estado === "enviada" || c.estado === "enviando";
              return (
                <button key={c.id} className="cp-tr" onClick={() => abrir(c)}>
                  <span className="cp-cn"><b>{c.nombre}</b><small>{sub(c)}</small></span>
                  <span className="cp-st">{estadoPill(c)}</span>
                  <span data-l="Enviados">{sent ? nf(c.enviados) : "—"}</span>
                  <span data-l="Abrieron">{sent && c.enviados ? pct(c.abiertos, c.enviados) + "%" : "—"}</span>
                  <span data-l="Pidieron">{sent ? nf(c.pidieron) : "—"}</span>
                  <span data-l="Ventas" className={sent && c.ventas ? "up" : ""}>{sent ? fmt(c.ventas) : "—"}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <p className="q-note">Nunca se envía a quien se dio de baja ni dos campañas al mismo cliente en 48 horas. «Pidieron» cuenta pedidos hechos hasta 7 días después del correo (en cualquier canal con el mismo correo).</p>
    </>
  );
}

// ───────────────────────── Automáticas ─────────────────────────
// Recuperación arriba (es la que más vende y tiene su propia pantalla) y abajo las que se envían solas.
// «Te extrañamos» se fusionó con Recuperación (dic 2026): no se muestra. «Bienvenida» se sacó (dueño, dic 2026: es raro
// mandar un correo de bienvenida a alguien que solo compró una vez).
const AUTO_ICO: Record<string, [string, string]> = { bienvenida: ["👋", "#E9F6EC"], cumple: ["🎂", "#FBE9F3"], fiel: ["⭐", "#FFF3D6"] };
function Automaticas({ d, rid, setSp, aviso, recargar }: { d: Datos; rid: string; setSp: SetSp; aviso: (t: string) => void; recargar: () => Promise<void> }) {
  const autos = d.autos.filter((a) => a.key !== "extranamos" && a.key !== "bienvenida");
  const [on, setOn] = useState<Record<string, boolean>>({});
  const [ocup, setOcup] = useState<string | null>(null);
  const esOn = (a: Auto) => on[a.key] ?? a.activa;
  const cambiar = async (a: Auto) => {
    const v = !esOn(a);
    setOn((o) => ({ ...o, [a.key]: v })); setOcup(a.key);
    const r = await fetch("/api/panel/campanas/auto", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, key: a.key, activa: v }) }).catch(() => null);
    setOcup(null);
    if (!r?.ok) { setOn((o) => ({ ...o, [a.key]: !v })); const j = await r?.json().catch(() => null); aviso(j?.error || "No se pudo guardar"); return; }
    aviso(v ? `«${a.nombre}» encendida` : `«${a.nombre}» apagada`);
    recargar();
  };
  const rec = d.recuperacion;
  const encendidas = autos.filter(esOn).length + (rec?.activa ? 1 : 0);
  // Canal del saludo de cumpleaños (dueño, dic 2026): correo (sale solo), WhatsApp (lo envías con un toque) o los dos.
  const [canal, setCanal] = useState<Record<string, string>>({});
  const canalDe = (a: Auto) => canal[a.key] ?? a.cfg.canal ?? "correo";
  const cambiarCanal = async (a: Auto, v: "correo" | "whatsapp" | "ambos") => {
    const antes = canalDe(a);
    if (antes === v) return;
    setCanal((c) => ({ ...c, [a.key]: v }));
    const r = await fetch("/api/panel/campanas/auto", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, key: a.key, cfg: { canal: v } }) }).catch(() => null);
    if (!r?.ok) { setCanal((c) => ({ ...c, [a.key]: antes })); aviso("No se pudo guardar"); return; }
    aviso(v === "correo" ? "Cumpleaños: por correo" : v === "whatsapp" ? "Cumpleaños: por WhatsApp" : "Cumpleaños: por correo y WhatsApp");
    recargar();
  };
  const textoWsp = (nombre: string) => {
    const n = nombre.trim().split(/\s+/)[0] || "";
    const regalo = d.regaloCumple && d.tienda.cupones ? ` Tenemos un regalo para ti: ${d.regaloCumple}.` : "";
    return `¡Feliz cumpleaños${n ? `, ${n}` : ""}! 🎂 Te saluda todo el equipo de ${d.tienda.nombre}.${regalo} ¡Te esperamos para celebrar!`;
  };
  const waLink = (tel: string, nombre: string) => {
    let t = tel.replace(/\D/g, "");
    if (t.length === 9 && t.startsWith("9")) t = "56" + t;
    return `https://wa.me/${t}?text=${encodeURIComponent(textoWsp(nombre))}`;
  };
  return (
    <>
      <div className="q-hd">
        <div><h1>Automáticas</h1><p className="q-lead">Correos que se envían solos, una vez por cliente y en el momento justo. Los enciendes una vez y trabajan cada día por ti.</p></div>
      </div>
      {d.demo && <div className="cp-demo">Cuenta demo: puedes encenderlas, pero no se envían correos reales a los clientes.</div>}
      <div className="cp-on"><b>{encendidas}</b> de {autos.length + 1} encendidas<span> · se revisan una vez al día y se envían entre las 10:00 y las 21:00</span></div>

      <Link href="/panel/campanas/recuperacion" className="cp-rec">
        <span className="cp-rec-i">🔄</span>
        <span className="cp-rec-t">
          <span className="cp-rec-h"><b>Recuperación</b><em>La que más vende</em></span>
          <small>A quien dejó de venir le preguntamos por qué y le regalamos un cupón{rec?.pct ? ` de ${rec.pct}%` : ""} para que vuelva.</small>
        </span>
        <span className={`cp-est${rec?.activa ? " on" : ""}`}>{rec?.activa ? "Encendida" : "Apagada"}</span>
        <ChevronRight className="cp-rec-ch" />
      </Link>

      <div className="cp-ag">
        {autos.map((a) => {
          const v = esOn(a);
          const [ico, bg] = AUTO_ICO[a.key] || ["✉️", "#F1EFEA"];
          return (
            <div key={a.key} className={`cp-ac${v ? " on" : ""}`}>
              <div className="cp-ac-h">
                <i style={{ background: bg }}>{ico}</i>
                <button type="button" role="switch" aria-checked={v} aria-label={v ? `Apagar ${a.nombre}` : `Encender ${a.nombre}`} disabled={ocup === a.key} className={`q-swb${v ? " on" : ""}`} onClick={() => cambiar(a)} />
              </div>
              <b>{a.nombre}</b>
              <small>{a.cuando}{a.key === "cumple" ? (d.regaloCumple && d.tienda.cupones ? `, con su regalo: ${d.regaloCumple}` : "") : a.cupon ? `, con ${a.cupon.pct}% de descuento` : ""}.</small>
              {a.key === "cumple" && (
                <div className="cp-canal">
                  <span>Enviar por</span>
                  <div role="radiogroup" aria-label="Canal del saludo de cumpleaños">
                    {([["correo", "Correo"], ["whatsapp", "WhatsApp"], ["ambos", "Los dos"]] as const).map(([k, l]) => (
                      <button key={k} type="button" role="radio" aria-checked={canalDe(a) === k} className={canalDe(a) === k ? "on" : ""} onClick={() => cambiarCanal(a, k)}>{l}</button>
                    ))}
                  </div>
                  {canalDe(a) !== "correo" && <em>WhatsApp no deja enviar saludos automáticos: cada día te mostramos aquí quién cumple y lo saludas con un toque.</em>}
                </div>
              )}
              <div className="cp-ac-n">
                {v || a.enviados30 ? <><span><b>{nf(a.enviados30)}</b> enviados</span><span><b>{nf(a.pidieron30)}</b> volvieron</span><span className={a.ventas30 ? "up" : ""}><b>{fmt(a.ventas30)}</b></span></> : <span>Apagada</span>}
              </div>
              <button type="button" className="cp-ac-e" onClick={() => setSp({ auto: a.key })}>Editar correo <ArrowRight /></button>
            </div>
          );
        })}
      </div>
      {(d.cumpleHoy?.length ?? 0) > 0 && (
        <div className="cp-hoy">
          <div className="cp-hoy-h"><b>🎂 Cumplen años hoy</b><span>{d.cumpleHoy!.length}</span></div>
          <p>Salúdalos por WhatsApp: se abre el chat con el mensaje listo{d.regaloCumple && d.tienda.cupones ? " y su regalo" : ""}.</p>
          <div className="cp-hoy-l">
            {d.cumpleHoy!.map((c) => (
              <div key={c.telefono} className="cp-hoy-f">
                <span><b>{c.nombre || "Cliente"}</b><small>+{c.telefono.length === 9 ? "56" + c.telefono : c.telefono}</small></span>
                <a href={waLink(c.telefono, c.nombre)} target="_blank" rel="noopener noreferrer">Saludar por WhatsApp</a>
              </div>
            ))}
          </div>
        </div>
      )}
      <p className="q-note">Los números son de los últimos 30 días. Nunca se envía a quien se dio de baja ni dos correos al mismo cliente en 48 horas.</p>
    </>
  );
}

// ───────────────────────── Asistente (pasos 1-3) ─────────────────────────
function Pasos({ paso, ir, reciben }: { paso: number; ir: (p: number) => void; reciben: number | null }) {
  const P: [number, string][] = [[1, "A quién"], [2, "Mensaje"], [3, "Cuándo"]];
  return (
    <div className="cp-steps">
      {P.map(([n, l]) => (
        <button key={n} className={`cp-step${paso === n ? " on" : paso > n ? " ok" : ""}`} onClick={() => ir(n)}>
          <i>{paso > n ? <Check /> : n}</i>{l}{n === 1 && paso > 1 && reciben != null ? ` · ${nf(reciben)}` : ""}
        </button>
      ))}
    </div>
  );
}

function Asistente({ d, rid, sp, setSp, aviso, recargar, movil }: { d: Datos; rid: string; sp: URLSearchParams; setSp: SetSp; aviso: (t: string) => void; recargar: () => Promise<void>; movil: boolean }) {
  const paso = Math.min(3, Math.max(1, Number(sp.get("paso")) || 1));
  const idUrl = sp.get("id");
  const segUrl = sp.get("seg");
  const previa = idUrl ? d.campanas.find((c) => c.id === idUrl) : null;
  const preset = segUrl ? d.presets.find((p) => p.key === segUrl) : null;

  const [id, setId] = useState<string | null>(previa?.id || null);
  const [f, setF] = useState<Filtros>(() => previa?.filtros || preset?.filtros || {});
  const [nombre, setNombre] = useState(previa?.nombre || (preset ? `${preset.nombre} · ${fecha(new Date().toISOString())}` : ""));
  const [asunto, setAsunto] = useState(previa?.asunto || "{nombre}, te tenemos algo especial 🎁");
  const [cuerpo, setCuerpo] = useState(previa?.cuerpo || "Hace rato que no te vemos por {local}. Te dejamos un descuento para que vuelvas por {plato_favorito} esta semana.");
  const [cupon, setCupon] = useState<Cupon>(previa ? previa.cupon : d.tienda.cupones ? { pct: 15, dias: 7 } : null);
  const [cuando, setCuando] = useState<"ahora" | "luego">(previa?.programadaPara ? "luego" : "ahora");
  const [hora, setHora] = useState(() => {
    const base = previa?.programadaPara ? new Date(previa.programadaPara) : new Date(Date.now() + 864e5);
    if (!previa?.programadaPara) base.setHours(11, 0, 0, 0);
    const z = (n: number) => String(n).padStart(2, "0");
    return `${base.getFullYear()}-${z(base.getMonth() + 1)}-${z(base.getDate())}T${z(base.getHours())}:${z(base.getMinutes())}`;
  });
  const [seg, setSeg] = useState<Seg | null>(null);
  const [cargandoSeg, setCargandoSeg] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [prueba, setPrueba] = useState(false);

  // Segmento en vivo (con una pequeña espera mientras se escribe).
  const fKey = JSON.stringify(f);
  useEffect(() => {
    let vivo = true;
    setCargandoSeg(true);
    const t = setTimeout(async () => {
      try {
        const r = await fetch("/api/panel/campanas/segmento", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, filtros: f }) });
        const j = await r.json();
        if (vivo && r.ok) setSeg(j);
      } finally { if (vivo) setCargandoSeg(false); }
    }, 350);
    return () => { vivo = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fKey, rid]);

  const ir = (p: number) => setSp({ paso: String(p) });
  const ejemplo = seg?.muestra[0] ? { nombre: seg.muestra[0].nombre, plato: seg.muestra[0].plato, dias: seg.muestra[0].dias } : undefined;

  const guardar = async (accion: "borrador" | "programar" | "enviar") => {
    setGuardando(true);
    try {
      const prog = cuando === "luego" ? new Date(hora).toISOString() : null;
      const r = await fetch("/api/panel/campanas", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: rid, id, nombre: nombre.trim() || resumenFiltros(f, d.presets), filtros: f, asunto, cuerpo, cupon, programadaPara: prog, accion }),
      });
      const j = await r.json();
      if (!r.ok) { aviso(j.error || "No se pudo guardar"); return; }
      setId(j.id);
      await recargar();
      if (accion === "borrador") { aviso("Borrador guardado"); setSp({ id: j.id }, true); return; }
      if (accion === "programar") { aviso(`Programada para el ${fechaHora(prog)}`); setSp({ nueva: null, paso: null, id: null, seg: null, ver: j.id }); return; }
      aviso(j.demo ? `Listo (demo): ${nf(j.total)} correos simulados, no se envió nada real` : j.estado === "enviada" ? `¡Enviada a ${nf(j.total)} clientes!` : `Enviando a ${nf(j.total)} clientes…`);
      setSp({ nueva: null, paso: null, id: null, seg: null, ver: j.id });
    } finally { setGuardando(false); setConfirmar(false); }
  };

  const titulo = paso === 1 ? "Elige a quién le llega. El número se actualiza al tiro." : paso === 2 ? "Escribe el mensaje. Así se verá en el correo de tus clientes." : "Elige cuándo sale y revisa antes de enviar.";
  return (
    <>
      <button className="cp-back" onClick={() => setSp({ nueva: null, paso: null, id: null, seg: null })}><ArrowLeft /> Campañas</button>
      <div className="q-hd"><div><h1>{previa ? "Editar campaña" : "Nueva campaña"}</h1><p className="q-lead">{titulo}</p></div></div>
      <Pasos paso={paso} ir={ir} reciben={seg?.reciben ?? null} />

      {paso === 1 && (
        <div className="cp-g2">
          <div className="q-box pad">
            <div className="cp-eb">Clientes que cumplen todo esto</div>
            <EditorFiltros f={f} setF={setF} platos={d.platos} />
          </div>
          <div className="q-box pad cp-side">
            <div className="cp-eb">Tu segmento</div>
            <div className="cp-big"><b>{seg ? nf(seg.reciben) : "—"}</b><span>clientes lo recibirían{cargandoSeg ? "…" : ""}</span></div>
            <div className="cp-bar"><i style={{ width: `${seg ? Math.min(100, pct(seg.reciben, seg.base) || (seg.reciben ? 1 : 0)) : 0}%` }} /></div>
            {seg && (
              <p className="cp-mini">
                {pct(seg.reciben, seg.base)}% de tus {nf(seg.base)} clientes · {nf(seg.total)} cumplen los filtros
                {seg.sinCorreo ? ` · ${nf(seg.sinCorreo)} sin correo` : ""}{seg.deBaja ? ` · ${nf(seg.deBaja)} dados de baja` : ""}
                {seg.recien ? ` · ${nf(seg.recien)} recibieron otra campaña hace menos de 48 h` : ""}{seg.sobreTope ? ` · tope de 5.000 por campaña` : ""}
              </p>
            )}
            {seg && seg.total > 0 && (
              <div className="cp-minis">
                <div><small>Gastaron en total</small><b>{fmt(seg.gastado)}</b></div>
                <div><small>Ticket promedio</small><b>{fmt(seg.ticket)}</b></div>
                <div><small>Pedidos promedio</small><b>{seg.pedidosProm.toLocaleString("es-CL")}</b></div>
                <div><small>Sin pedir hace</small><b>{seg.diasProm != null ? `${seg.diasProm} días` : "—"}</b></div>
              </div>
            )}
            {!!seg?.muestra.length && (
              <>
                <div className="cp-eb" style={{ marginTop: 16 }}>Algunos de ellos</div>
                {seg.muestra.slice(0, 4).map((m, i) => (
                  <div key={i} className="cp-who"><b>{m.nombre}</b><span>{m.pedidos} pedido{m.pedidos === 1 ? "" : "s"}{m.dias != null ? ` · hace ${m.dias} d` : ""}</span></div>
                ))}
              </>
            )}
            <div className="cp-foot">
              <Btn onClick={() => guardar("borrador")} disabled={guardando}>Guardar borrador</Btn>
              <Btn kind="pri" onClick={() => ir(2)} disabled={!seg || !seg.reciben}>Siguiente: mensaje <ArrowRight /></Btn>
            </div>
          </div>
        </div>
      )}

      {paso === 2 && (
        <div className="cp-g2">
          <div className="q-box pad">
            <div className="cp-eb">Mensaje</div>
            <Mensaje asunto={asunto} setAsunto={setAsunto} cuerpo={cuerpo} setCuerpo={setCuerpo} cupon={cupon} setCupon={setCupon} cupones={d.tienda.cupones} />
            <div className="cp-foot">
              <Btn onClick={() => setPrueba(true)} disabled={!asunto.trim() || !cuerpo.trim()}>Enviarme una prueba</Btn>
              <Btn kind="pri" onClick={() => ir(3)} disabled={!asunto.trim() || !cuerpo.trim()}>Siguiente: cuándo <ArrowRight /></Btn>
            </div>
          </div>
          <div className="q-box pad cp-side">
            <div className="cp-eb">Vista previa{ejemplo ? ` · como la verá ${ejemplo.nombre.split(" ")[0]}` : ""}</div>
            <VistaPrevia rid={rid} asunto={asunto} cuerpo={cuerpo} cupon={cupon} ejemplo={ejemplo} />
          </div>
        </div>
      )}

      {paso === 3 && (
        <div className="cp-g2">
          <div className="q-box pad">
            <div className="cp-eb">Cuándo</div>
            <div className="cp-when">
              <button className={cuando === "ahora" ? "on" : ""} onClick={() => setCuando("ahora")}><b>Enviar ahora</b><small>Sale en los próximos minutos</small></button>
              <button className={cuando === "luego" ? "on" : ""} onClick={() => setCuando("luego")}><b>Programar</b><small>Elige día y hora</small></button>
            </div>
            {cuando === "luego" && (
              <div className="q-f" style={{ marginTop: 12 }}>
                <label>Día y hora</label>
                <input type="datetime-local" value={hora} onChange={(e) => setHora(e.target.value)} />
                <small className="q-hint">Tip: los correos de comida rinden más a media mañana o antes de almuerzo y cena. Se envía a los clientes que cumplan el segmento ese día.</small>
              </div>
            )}
            <div className="q-f" style={{ marginTop: 6 }}>
              <label>Nombre de la campaña <small>solo lo ves tú</small></label>
              <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={resumenFiltros(f, d.presets)} maxLength={120} />
            </div>
            <div className="cp-foot">
              <Btn onClick={() => guardar("borrador")} disabled={guardando}>Guardar borrador</Btn>
              <Btn kind="pri" disabled={guardando || !seg?.reciben || !asunto.trim() || !cuerpo.trim()} onClick={() => (cuando === "ahora" ? setConfirmar(true) : guardar("programar"))}>
                {cuando === "ahora" ? `Enviar a ${nf(seg?.reciben || 0)} clientes` : "Programar envío"}
              </Btn>
            </div>
          </div>
          <div className="q-box pad cp-side">
            <div className="cp-eb">Resumen</div>
            <div className="cp-res">
              <div><small>A quién</small><b>{resumenFiltros(f, d.presets)}</b><span>{seg ? `${nf(seg.reciben)} clientes con correo` : "…"}</span></div>
              <div><small>Asunto</small><b>{asunto || "—"}</b></div>
              <div><small>Cupón</small><b>{cupon ? `${cupon.pct}% de descuento, único por cliente` : "Sin cupón"}</b>{cupon && <span>Vale {cupon.dias} días, un solo uso en la tienda online</span>}</div>
              <div><small>Cuándo</small><b>{cuando === "ahora" ? "Ahora" : fechaHora(new Date(hora).toISOString())}</b></div>
            </div>
            {d.demo && <p className="cp-demo" style={{ marginTop: 12 }}>Cuenta demo: el envío se simula, no llega ningún correo.</p>}
          </div>
        </div>
      )}

      {prueba && <PruebaModal rid={rid} email={d.email} asunto={asunto} cuerpo={cuerpo} cupon={cupon} ejemplo={ejemplo} demo={d.demo} cerrar={() => setPrueba(false)} aviso={aviso} />}
      {confirmar && (
        <Modal cerrar={() => setConfirmar(false)}>
          <h3>¿Enviar ahora a {nf(seg?.reciben || 0)} clientes?</h3>
          <p>Les llega «{asunto}»{cupon ? `, con un cupón de ${cupon.pct}%` : ""}. Un envío no se puede deshacer.</p>
          <div className="cp-mf"><Btn onClick={() => setConfirmar(false)}>Cancelar</Btn><Btn kind="pri" disabled={guardando} onClick={() => guardar("enviar")}>{guardando ? "Enviando…" : "Sí, enviar"}</Btn></div>
        </Modal>
      )}
    </>
  );
}

function Num({ v, on, pre, w = 64 }: { v: number | null | undefined; on: (n: number | null) => void; pre?: string; w?: number }) {
  return (
    <span className="cp-num">{pre && <em>{pre}</em>}<input inputMode="numeric" style={{ width: w }} defaultValue={v != null ? (pre === "$" ? v.toLocaleString("es-CL") : String(v)) : ""} onBlur={(e) => on(numOrNull(e.target.value))} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} /></span>
  );
}

function EditorFiltros({ f, setF, platos }: { f: Filtros; setF: (f: Filtros) => void; platos: string[] }) {
  const activos = FDEF.filter(([k]) => tiene(f, k));
  const libres = FDEF.filter(([k]) => !tiene(f, k));
  const set = (patch: Filtros) => setF({ ...f, ...patch });
  const fila = (k: FKey, label: string) => {
    let ctl: React.ReactNode = null;
    if (k === "pedidos") {
      const op = f.pedidosMin != null && f.pedidosMin === f.pedidosMax ? "eq" : f.pedidosMax != null && f.pedidosMin == null ? "max" : "min";
      const v = op === "max" ? f.pedidosMax : f.pedidosMin;
      ctl = <>
        <select className="cp-sel" value={op} onChange={(e) => { const n = v ?? 1; const o = e.target.value; set(o === "eq" ? { pedidosMin: n, pedidosMax: n } : o === "max" ? { pedidosMin: null, pedidosMax: n } : { pedidosMin: n, pedidosMax: null }); }}>
          <option value="min">al menos</option><option value="max">como máximo</option><option value="eq">exactamente</option>
        </select>
        <Num key={op + v} v={v} on={(n) => set(op === "eq" ? { pedidosMin: n, pedidosMax: n } : op === "max" ? { pedidosMax: n } : { pedidosMin: n })} />
      </>;
    } else if (k === "ultimo") {
      const op = f.ultimoMasDe != null && f.ultimoMenosDe != null ? "entre" : f.ultimoMenosDe != null ? "menos" : "mas";
      ctl = <>
        <select className="cp-sel" value={op} onChange={(e) => { const o = e.target.value; set(o === "entre" ? { ultimoMasDe: f.ultimoMasDe ?? 30, ultimoMenosDe: (f.ultimoMasDe ?? 30) + 60 } : o === "menos" ? { ultimoMasDe: null, ultimoMenosDe: f.ultimoMenosDe ?? f.ultimoMasDe ?? 30 } : { ultimoMasDe: f.ultimoMasDe ?? f.ultimoMenosDe ?? 30, ultimoMenosDe: null }); }}>
          <option value="mas">hace más de</option><option value="menos">hace menos de</option><option value="entre">entre</option>
        </select>
        {op !== "menos" && <Num key={"a" + f.ultimoMasDe} v={f.ultimoMasDe} on={(n) => set({ ultimoMasDe: n })} />}
        {op === "entre" && <span className="cp-y">y</span>}
        {op !== "mas" && <Num key={"b" + f.ultimoMenosDe} v={f.ultimoMenosDe} on={(n) => set({ ultimoMenosDe: n })} />}
        <span className="cp-y">días</span>
      </>;
    } else if (k === "primero") {
      ctl = <><span className="cp-y">hace menos de</span><Num key={"p" + f.primeroMenosDe} v={f.primeroMenosDe} on={(n) => set({ primeroMenosDe: n })} /><span className="cp-y">días</span></>;
    } else if (k === "gasto") {
      const op = f.gastoMax != null && f.gastoMin == null ? "menos" : "mas";
      const v = op === "menos" ? f.gastoMax : f.gastoMin;
      ctl = <>
        <select className="cp-sel" value={op} onChange={(e) => set(e.target.value === "menos" ? { gastoMin: null, gastoMax: v ?? 40000 } : { gastoMax: null, gastoMin: v ?? 40000 })}>
          <option value="mas">más de</option><option value="menos">menos de</option>
        </select>
        <Num key={op + v} v={v} pre="$" w={90} on={(n) => set(op === "menos" ? { gastoMax: n } : { gastoMin: n })} />
      </>;
    } else if (k === "ticket") {
      ctl = <><span className="cp-y">más de</span><Num key={"t" + f.ticketMin} v={f.ticketMin} pre="$" w={90} on={(n) => set({ ticketMin: n })} /></>;
    } else if (k === "top") {
      ctl = <><span className="cp-y">el</span><Num key={"x" + f.topPct} v={f.topPct} w={48} on={(n) => set({ topPct: n == null ? null : Math.min(99, Math.max(1, n)) })} /><span className="cp-y">% que más gasta</span></>;
    } else if (k === "canal") {
      ctl = CANALES.map(([c, l]) => {
        const on = !!f.canales?.includes(c);
        return <button key={c} className={`cp-chip${on ? " on" : ""}`} onClick={() => { const s = new Set(f.canales || []); if (on) s.delete(c); else s.add(c); set({ canales: s.size ? [...s] : [c] }); }}>{l}</button>;
      });
    } else if (k === "estado") {
      ctl = ESTADOS.map(([c, l]) => {
        const on = !!f.estados?.includes(c);
        return <button key={c} className={`cp-chip${on ? " on" : ""}`} onClick={() => { const s = new Set(f.estados || []); if (on) s.delete(c); else s.add(c); set({ estados: s.size ? [...s] : [c] }); }}>{l}</button>;
      });
    } else if (k === "plato") {
      ctl = platos.length
        ? <select className="cp-sel" style={{ maxWidth: 240 }} value={f.plato || ""} onChange={(e) => set({ plato: e.target.value })}>{platos.map((p) => <option key={p} value={p}>{p}</option>)}</select>
        : <span className="cp-y">Aún no hay pedidos con platos</span>;
    } else if (k === "cumple") {
      ctl = <span className="cp-y">con fecha de cumpleaños este mes</span>;
    } else if (k === "loyalty") {
      ctl = <span className="cp-y">tienen tarjeta de Loyalty</span>;
    }
    return (
      <div key={k} className="cp-f">
        <b>{label}</b><div className="cp-fc">{ctl}</div>
        <button className="cp-x" aria-label={`Quitar ${label}`} onClick={() => setF(sinFiltro(f, k))}><X /></button>
      </div>
    );
  };
  return (
    <>
      {activos.length ? activos.map(([k, l]) => fila(k, l)) : <p className="cp-vacio">Sin filtros: le llega a todos tus clientes con correo. Agrega filtros para afinar.</p>}
      <div className="cp-add">
        {libres.map(([k, l]) => <button key={k} onClick={() => setF(conFiltro(f, k, platos))}><Plus /> {l}</button>)}
      </div>
    </>
  );
}

function Mensaje({ asunto, setAsunto, cuerpo, setCuerpo, cupon, setCupon, cupones, sinCupon }: {
  asunto: string; setAsunto: (s: string) => void; cuerpo: string; setCuerpo: (s: string) => void; cupon: Cupon; setCupon: (c: Cupon) => void; cupones: boolean; sinCupon?: boolean;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const insertar = (v: string) => {
    const el = ta.current;
    if (!el) { setCuerpo(cuerpo + v); return; }
    const a = el.selectionStart ?? cuerpo.length, b = el.selectionEnd ?? cuerpo.length;
    setCuerpo(cuerpo.slice(0, a) + v + cuerpo.slice(b));
    requestAnimationFrame(() => { el.focus(); el.selectionStart = el.selectionEnd = a + v.length; });
  };
  return (
    <>
      <div className="q-f"><label>Asunto</label><input value={asunto} onChange={(e) => setAsunto(e.target.value)} maxLength={200} placeholder="{nombre}, te guardamos tu mesa" /></div>
      <div className="q-f"><label>Texto</label><textarea ref={ta} rows={6} value={cuerpo} onChange={(e) => setCuerpo(e.target.value)} maxLength={5000} /></div>
      <div className="cp-vars"><small>Agregar al texto:</small>{VARS.map(([v, l]) => <button key={v} onClick={() => insertar(v)}>{l}</button>)}</div>
      {!sinCupon && <div className={`cp-cup${cupon ? " on" : ""}${cupones ? "" : " off"}`}>
        <button type="button" role="switch" aria-checked={!!cupon} aria-label="Incluir cupón" disabled={!cupones} className={`q-swb${cupon ? " on" : ""}`} onClick={() => setCupon(cupon ? null : { pct: 15, dias: 7 })} />
        <div>
          <b>Incluir cupón de descuento</b>
          {cupones
            ? <small>Un código único por cliente, de un solo uso. Así sabemos quién compró gracias a la campaña.</small>
            : <small>Los cupones se canjean en la Tienda online. Actívala para usarlos en tus campañas.</small>}
          {cupon && (
            <div className="cp-cupc">
              <span className="cp-num"><input inputMode="numeric" style={{ width: 52 }} value={cupon.pct} onChange={(e) => setCupon({ ...cupon, pct: Math.min(90, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)) })} /><em>% de descuento</em></span>
              <span className="cp-num"><em>válido</em><input inputMode="numeric" style={{ width: 44 }} value={cupon.dias} onChange={(e) => setCupon({ ...cupon, dias: Math.min(60, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)) })} /><em>días</em></span>
            </div>
          )}
        </div>
      </div>}
    </>
  );
}

function VistaPrevia({ rid, asunto, cuerpo, cupon, ejemplo, cumple }: { rid: string; asunto: string; cuerpo: string; cupon: Cupon; ejemplo?: { nombre: string; plato: string | null; dias: number | null }; cumple?: boolean }) {
  const [html, setHtml] = useState<string | null>(null);
  const [alto, setAlto] = useState(520);
  const key = JSON.stringify({ asunto, cuerpo, cupon, ejemplo, cumple });
  useEffect(() => {
    let vivo = true;
    const t = setTimeout(async () => {
      const r = await fetch("/api/panel/campanas/vista", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, asunto, cuerpo, cupon, ejemplo, cumple: !!cumple }) }).catch(() => null);
      const j = r?.ok ? await r.json() : null;
      if (vivo && j?.html) setHtml(j.html);
    }, 400);
    return () => { vivo = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, rid]);
  if (!html) return <Girando chico texto="Armando la vista previa…" />;
  return (
    <iframe className="cp-frame" title="Vista previa del correo" srcDoc={html} sandbox="allow-same-origin" style={{ height: alto }}
      onLoad={(e) => { const doc = (e.target as HTMLIFrameElement).contentDocument; if (doc) setAlto(Math.min(1100, doc.documentElement.scrollHeight + 4)); }} />
  );
}

function Modal({ children, cerrar }: { children: React.ReactNode; cerrar: () => void }) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") cerrar(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [cerrar]);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="q cp-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
      <style>{CSS}</style>
      <div className="cp-modal" role="dialog" aria-modal="true">{children}</div>
    </div>, document.body);
}

function PruebaModal({ rid, email, asunto, cuerpo, cupon, ejemplo, demo, cerrar, aviso }: { rid: string; email: string | null; asunto: string; cuerpo: string; cupon: Cupon; ejemplo?: { nombre: string; plato: string | null; dias: number | null }; demo: boolean; cerrar: () => void; aviso: (t: string) => void }) {
  const [to, setTo] = useState(email || "");
  const [env, setEnv] = useState(false);
  const enviar = async () => {
    setEnv(true);
    const r = await fetch("/api/panel/campanas/prueba", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, email: to, asunto, cuerpo, cupon, ejemplo }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setEnv(false);
    if (r?.ok) { aviso(`Prueba enviada a ${to}`); cerrar(); } else aviso(j.error || "No se pudo enviar la prueba");
  };
  return (
    <Modal cerrar={cerrar}>
      <h3>Enviarme una prueba</h3>
      {demo ? <p>En la cuenta demo no se envían correos. Usa la vista previa para ver cómo queda.</p> : (
        <>
          <p>Te llega el correo tal cual, con datos de ejemplo{ejemplo ? ` de ${ejemplo.nombre.split(" ")[0]}` : ""} y «[Prueba]» en el asunto.</p>
          <div className="q-f"><label>Tu correo</label><input type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="tu@correo.cl" autoFocus /></div>
        </>
      )}
      <div className="cp-mf"><Btn onClick={cerrar}>{demo ? "Entendido" : "Cancelar"}</Btn>{!demo && <Btn kind="pri" disabled={env || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)} onClick={enviar}>{env ? "Enviando…" : "Enviar prueba"}</Btn>}</div>
    </Modal>
  );
}

// ───────────────────────── Detalle de una campaña ─────────────────────────
function VerCampana({ rid, id, d, setSp, aviso, recargar }: { rid: string; id: string; d: Datos; setSp: SetSp; aviso: (t: string) => void; recargar: () => Promise<void> }) {
  const [x, setX] = useState<Detalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [borrar, setBorrar] = useState(false);
  const leer = useCallback(async () => {
    const r = await fetch(`/api/panel/campanas/${id}?restaurantId=${rid}`, { cache: "no-store" }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    if (r?.ok && j) setX(j); else setError(j?.error || "No se pudo cargar la campaña");
  }, [id, rid]);
  useEffect(() => { leer(); }, [leer]);
  // Mientras se envía, se actualiza sola.
  useEffect(() => {
    if (x?.campana.estado !== "enviando") return;
    const t = setInterval(leer, 8000);
    return () => clearInterval(t);
  }, [x?.campana.estado, leer]);
  const quitar = async () => {
    const r = await fetch(`/api/panel/campanas/${id}?restaurantId=${rid}`, { method: "DELETE" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { aviso(j.error || "No se pudo borrar"); return; }
    aviso(x?.campana.estado === "programada" ? "Envío cancelado" : "Borrador eliminado");
    await recargar();
    setSp({ ver: null });
  };
  const volver = <button className="cp-back" onClick={() => setSp({ ver: null })}><ArrowLeft /> Campañas</button>;
  if (error) return <>{volver}<div className="q-err">{error}</div></>;
  if (!x) return <>{volver}<Girando texto="Cargando campaña…" /></>;
  const c = x.campana, t = x.totales;
  const ESTADO: Record<string, [string, "ok" | "warn" | "mute" | "dn"]> = {
    pidio: ["Pidió", "ok"], clic: ["Hizo clic", "warn"], abrio: ["Abrió", "warn"], enviado: ["Enviado", "mute"], demo: ["Simulado (demo)", "mute"],
    pendiente: ["En cola", "mute"], enviando: ["Enviando", "mute"], fallido: ["No se pudo enviar", "dn"],
  };
  const pendiente = c.estado === "borrador" || c.estado === "programada";
  return (
    <>
      {volver}
      <div className="q-hd">
        <div><h1>{c.nombre}</h1><p className="q-lead">
          {c.estado === "programada" ? `Programada para el ${fechaHora(c.programadaPara)}` : c.estado === "enviando" ? "Enviándose ahora… (se actualiza sola)" : c.enviadaAt ? `Enviada el ${fechaHora(c.enviadaAt)}` : "Borrador"}
          {" · "}{resumenFiltros(c.filtros, d.presets)}
        </p></div>
        {pendiente && <div className="q-hd-a"><Btn onClick={() => setBorrar(true)}>{c.estado === "programada" ? "Cancelar envío" : "Borrar"}</Btn><Btn kind="pri" onClick={() => setSp({ ver: null, nueva: "1", paso: "1", id: c.id })}>Editar</Btn></div>}
      </div>
      {!pendiente && (
        <div className="cp-kpis cp-k5">
          <div><small>Enviados</small><b>{nf(t.enviados)}</b><em>{t.pendientes ? `${nf(t.pendientes)} en cola` : t.fallidos ? `${nf(t.fallidos)} no se pudieron enviar` : "correos entregados al envío"}</em></div>
          <div><small>Abrieron</small><b>{t.enviados ? pct(t.abiertos, t.enviados) + "%" : "—"}</b><em>{nf(t.abiertos)} personas</em></div>
          <div><small>Hicieron clic</small><b>{nf(t.clics)}</b><em>en «Pedir ahora»</em></div>
          <div><small>Pidieron</small><b>{nf(t.pidieron)}</b><em>{t.cupones ? `${nf(t.cupones)} usaron el cupón` : "hasta 7 días después"}</em></div>
          <div><small>Ventas generadas</small><b className="up">{fmt(t.ventas)}</b><em>{t.pidieron ? `${fmt(Math.round(t.ventas / t.pidieron))} por pedido` : "—"}</em></div>
        </div>
      )}
      <div className="cp-g2">
        <div className="q-box">
          <div className="q-eb">{pendiente ? "Le llegará a" : "Quiénes la recibieron"}</div>
          {pendiente ? <p className="cp-pad">Los clientes que cumplan «{resumenFiltros(c.filtros, d.presets)}» al momento del envío.</p>
            : !x.destinatarios.length ? <p className="cp-pad">Nadie aún.</p>
            : x.destinatarios.slice(0, 200).map((r, i) => (
              <div key={i} className="cp-rr">
                <span><b>{r.nombre}</b><small>{r.email}{r.cupon ? ` · ${r.cupon}${r.cuponUsado ? " (usado)" : ""}` : ""}</small></span>
                <span className="cp-rr-r"><Pill tone={ESTADO[r.estado]?.[1] || "mute"}>{ESTADO[r.estado]?.[0] || r.estado}</Pill>{r.ventas ? <b className="up">{fmt(r.ventas)}</b> : <small>{fecha(r.fecha)}</small>}</span>
              </div>
            ))}
          {x.destinatarios.length > 200 && <p className="cp-pad q-note">Y {nf(x.destinatarios.length - 200)} más.</p>}
        </div>
        <div className="q-box pad cp-side">
          <div className="cp-eb">El correo</div>
          <VistaPrevia rid={rid} asunto={c.asunto} cuerpo={c.cuerpo} cupon={c.cupon} />
        </div>
      </div>
      {borrar && (
        <Modal cerrar={() => setBorrar(false)}>
          <h3>{c.estado === "programada" ? "¿Cancelar el envío programado?" : "¿Borrar este borrador?"}</h3>
          <p>{c.estado === "programada" ? "La campaña se borra y no sale." : "Se borra y no se puede recuperar."}</p>
          <div className="cp-mf"><Btn onClick={() => setBorrar(false)}>Volver</Btn><Btn kind="pri" onClick={quitar}>{c.estado === "programada" ? "Sí, cancelar" : "Sí, borrar"}</Btn></div>
        </Modal>
      )}
    </>
  );
}

// ───────────────────────── Editar automática (panel lateral) ─────────────────────────
function EditarAuto({ rid, d, k, setSp, aviso, recargar }: { rid: string; d: Datos; k: string; setSp: SetSp; aviso: (t: string) => void; recargar: () => Promise<void> }) {
  const a = d.autos.find((x) => x.key === k);
  const [activa, setActiva] = useState(!!a?.activa);
  const [asunto, setAsunto] = useState(a?.asunto || "");
  const [cuerpo, setCuerpo] = useState(a?.cuerpo || "");
  const [cupon, setCupon] = useState<Cupon>(a?.cupon || null);
  const [dias, setDias] = useState(a?.cfg.dias ?? 30);
  const [n, setN] = useState(a?.cfg.n ?? 5);
  const [guardando, setGuardando] = useState(false);
  const cerrar = useCallback(() => setSp({ auto: null }), [setSp]);
  const cambios = useMemo(() => !!a && (activa !== a.activa || asunto !== a.asunto || cuerpo !== a.cuerpo || JSON.stringify(cupon) !== JSON.stringify(a.cupon) || (k === "extranamos" && dias !== a.cfg.dias) || (k === "fiel" && n !== a.cfg.n)), [a, activa, asunto, cuerpo, cupon, dias, n, k]);
  if (!a) return null;
  const guardar = async () => {
    setGuardando(true);
    const r = await fetch("/api/panel/campanas/auto", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, key: k, activa, asunto, cuerpo, cupon, cfg: { dias, n } }) }).catch(() => null);
    setGuardando(false);
    if (!r?.ok) { aviso("No se pudo guardar"); return; }
    await recargar();
    aviso(activa ? `«${a.nombre}» encendida` : `«${a.nombre}» guardada (apagada)`);
    cerrar();
  };
  return (
    <Panel open onClose={cerrar} title={a.nombre} footer={<><Btn onClick={cerrar}>Cancelar</Btn><Btn kind="pri" disabled={!cambios || guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar"}</Btn></>}>
      <div className="q-sec cp-autsw">
        <Switch on={activa} onChange={setActiva} label={activa ? "Encendida" : "Apagada"} hint={`${a.cuando}. Se revisa una vez al día y se envía entre las 10:00 y las 21:00.`} />
        {k === "extranamos" && (
          <div className="q-f" style={{ marginTop: 10 }}><label>Días sin pedir</label><input inputMode="numeric" value={dias} onChange={(e) => setDias(Math.min(180, Number(e.target.value.replace(/\D/g, "")) || 0))} onBlur={() => setDias(Math.max(7, dias))} /><small className="q-hint">Solo clientes que ya pidieron 2 o más veces. Si Recuperación de la tienda ya les escribió este mes, no se les manda este.</small></div>
        )}
        {k === "fiel" && (
          <div className="q-f" style={{ marginTop: 10 }}><label>Al completar el pedido número</label><input inputMode="numeric" value={n} onChange={(e) => setN(Math.min(100, Number(e.target.value.replace(/\D/g, "")) || 0))} onBlur={() => setN(Math.max(2, n))} /></div>
        )}
        {k === "cumple" && <p className="q-note">Usa la fecha de cumpleaños que dejaron en el menú digital, en la tienda online o en Loyalty.</p>}
        {d.demo && <p className="cp-demo" style={{ marginTop: 10 }}>Cuenta demo: puedes encenderla, pero nunca se envían correos reales.</p>}
        <p className="q-note">Últimos 30 días: {nf(a.enviados30)} enviados · {nf(a.pidieron30)} volvieron · {fmt(a.ventas30)} en ventas.</p>
      </div>
      <div className="q-sec">
        <h4>El correo</h4>
        <Mensaje asunto={asunto} setAsunto={setAsunto} cuerpo={cuerpo} setCuerpo={setCuerpo} cupon={cupon} setCupon={setCupon} cupones={d.tienda.cupones} sinCupon={k === "cumple"} />
        {k === "cumple" && (
          // Un solo regalo de cumpleaños (dueño, dic 2026): el correo lleva el regalo de Mi restaurante, el mismo que el
          // cliente ve en la tienda, con el mismo código. Así nunca recibe dos regalos.
          <div className="cp-reg">
            <i>🎁</i>
            <div>
              <b>{!d.tienda.cupones ? "Solo el saludo" : d.regaloCumple ? `Su regalo: ${d.regaloCumple}` : "Solo el saludo, sin regalo"}</b>
              <small>{!d.tienda.cupones
                ? "El regalo se canjea en la Tienda online. Actívala para incluirlo en este correo."
                : "Es el regalo de cumpleaños de tu local, el mismo que el cliente ve en tu tienda online y con el mismo código. Un solo regalo por cliente al año."}</small>
              {d.tienda.cupones && <a href="/panel/configuracion/general#regalo-cumple">Cambiar el regalo <ArrowRight /></a>}
            </div>
          </div>
        )}
      </div>
      <div className="q-sec">
        <h4>Vista previa</h4>
        <VistaPrevia rid={rid} asunto={asunto} cuerpo={cuerpo} cupon={cupon} cumple={k === "cumple"} />
      </div>
    </Panel>
  );
}

// ───────────────────────── Estilos ─────────────────────────
const CSS = `
.cp-reg{display:flex;gap:12px;align-items:flex-start;border:1px solid #F7DD9A;background:#FFF9EA;border-radius:12px;padding:12px 14px;margin-top:12px}
.cp-reg>i{font-style:normal;font-size:20px;line-height:1.2}.cp-reg b{display:block;font-size:14px;color:var(--ink)}
.cp-reg small{display:block;font-size:12.5px;color:var(--ink2);line-height:1.45;margin-top:2px}
.cp-reg a{display:inline-flex;align-items:center;gap:4px;margin-top:6px;font-size:13px;font-weight:700;color:#A86E00;text-decoration:none}.cp-reg a svg{width:14px;height:14px}
.cp-suc{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:0 0 16px}
.cp-suc>span{font-size:12.5px;color:var(--ink3);font-weight:600;margin-right:4px}
.cp-suc button{border:1px solid var(--line);background:#fff;border-radius:999px;padding:6px 13px;font:inherit;font-size:13px;font-weight:600;color:var(--ink2);cursor:pointer;white-space:nowrap}
.cp-suc button.on{background:#FFF4D6;border-color:#F7DD9A;color:#A86E00}
.cp .up,.cp-kpis .up{color:#15803D!important}
.cp-demo{background:var(--amber-tint2,#FFF8E8);border:1px solid #F6E3B4;color:#8A5A00;border-radius:12px;padding:10px 14px;font-size:13.5px;margin:0 0 12px}
.cp-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:12px}
.cp-kpis.cp-k5{grid-template-columns:repeat(5,minmax(0,1fr))}
.cp-kpis>div{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px 16px;min-width:0}
.cp-kpis small{display:block;font-size:12.5px;font-weight:600;color:var(--ink3)}
.cp-kpis b{display:block;font-size:24px;font-weight:800;letter-spacing:-.02em;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.cp-kpis em{display:block;font-style:normal;font-size:12px;color:var(--ink3);margin-top:3px}
.cp-segs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;padding:8px 16px 16px}
.cp-seg{display:flex;flex-direction:column;gap:6px;text-align:left;border:1px solid var(--line)!important;border-radius:12px;padding:14px!important;background:#fff!important;transition:border-color .12s,box-shadow .12s}
.cp-seg:hover{border-color:var(--amber)!important;box-shadow:0 0 0 3px var(--amber-tint2)}
.cp-seg-h{display:flex;align-items:center;gap:10px}.cp-seg-h i{width:32px;height:32px;border-radius:9px;display:grid;place-items:center;font-style:normal;font-size:16px;flex:none}.cp-seg-h b{font-size:15px}
.cp-seg small{color:var(--ink3);font-size:13px;line-height:1.45;flex:1}
.cp-seg-f{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-top:2px}.cp-seg-f span{color:var(--ink3);font-size:13px}.cp-seg-f span b{color:var(--ink);font-size:18px;font-weight:800}
.cp-seg-f em{font-style:normal;color:var(--amber-ink);font-weight:700;font-size:13px;display:inline-flex;align-items:center;gap:4px;white-space:nowrap}.cp-seg-f em svg{width:14px;height:14px}
.cp-on{font-size:13.5px;color:var(--ink2);margin:-4px 0 14px}.cp-on b{color:var(--ink);font-weight:800}.cp-on span{color:var(--ink3)}
.cp-rec{display:flex;align-items:center;gap:14px;padding:18px 18px;border-radius:16px;border:1px solid #F3E2B5;background:radial-gradient(120% 160% at 0% 0%,#FFF1C2 0%,#FFF8E6 50%,#fff 100%);text-decoration:none;color:inherit;margin-bottom:14px;transition:box-shadow .15s}
.cp-rec:hover{box-shadow:0 8px 24px -14px rgba(168,110,0,.45)}
.cp-rec-i{width:46px;height:46px;border-radius:13px;background:#fff;display:grid;place-items:center;font-size:22px;flex:none;box-shadow:inset 0 0 0 1px #F3E2B5}
.cp-rec-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.cp-rec-h{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.cp-rec-h b{font-size:16px;color:var(--ink)}
.cp-rec-h em{font-style:normal;font-size:11.5px;font-weight:700;padding:2px 9px;border-radius:99px;background:#FFF4D6;color:#A86E00;border:1px solid #F7DD9A;white-space:nowrap}
.cp-rec-t small{color:var(--ink2);font-size:13.5px;line-height:1.45}
.cp-est{flex:none;font-size:12.5px;font-weight:700;padding:4px 10px;border-radius:99px;background:#F1EFEA;color:var(--ink3);white-space:nowrap}.cp-est.on{background:#E8F6EC;color:#15803D}
.cp-rec-ch{width:18px;height:18px;color:var(--mute);flex:none}
.cp-ag{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.cp-ac{display:flex;flex-direction:column;gap:6px;border:1px solid var(--line);border-radius:16px;background:#fff;padding:16px;min-width:0;transition:border-color .15s}
.cp-ac.on{border-color:#F7DD9A}
.cp-ac-h{display:flex;align-items:center;justify-content:space-between;margin-bottom:4px}
.cp-ac-h i{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;font-style:normal;font-size:19px}
.cp-ac>b{font-size:15.5px;color:var(--ink)}
.cp-ac>small{color:var(--ink3);font-size:13px;line-height:1.45;flex:1}
.cp-ac-n{display:flex;flex-wrap:wrap;gap:4px 12px;padding:10px 0;border-top:1px solid #F3F1EC;margin-top:4px;font-size:12.5px;color:var(--ink3)}.cp-ac-n b{color:var(--ink);font-weight:700}.cp-ac-n .up b{color:#15803D}
.cp-canal{display:flex;flex-direction:column;gap:6px;margin-top:4px}
.cp-canal>span{font-size:12px;font-weight:700;color:var(--ink3)}
.cp-canal>div{display:flex;gap:4px;padding:3px;background:#F5F4F1;border-radius:10px}
.cp-canal button{flex:1;height:30px;border:1px solid transparent;border-radius:8px;background:none;font-family:inherit;font-size:12.5px;font-weight:600;line-height:1;color:var(--ink2);cursor:pointer;white-space:nowrap}
.cp-canal button.on{background:#FFF4D6;color:#A86E00;border-color:#F7DD9A}
.cp-canal em{font-style:normal;font-size:12px;line-height:1.4;color:var(--ink3)}
.cp-hoy{margin-top:16px;border:1px solid #F7DD9A;background:#FFFCF3;border-radius:16px;padding:16px}
.cp-hoy-h{display:flex;align-items:center;gap:8px}.cp-hoy-h b{font-size:15px;color:var(--ink)}
.cp-hoy-h span{font-size:12px;font-weight:700;color:#A86E00;background:#FFF4D6;border:1px solid #F7DD9A;border-radius:999px;padding:1px 8px}
.cp-hoy>p{margin:4px 0 10px;font-size:13px;color:var(--ink3)}
.cp-hoy-l{display:flex;flex-direction:column}
.cp-hoy-f{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid #F3EAD2}
.cp-hoy-f>span{min-width:0}.cp-hoy-f b{display:block;font-size:14px;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cp-hoy-f small{font-size:12px;color:var(--ink3)}
.cp-hoy-f a{flex:none;height:34px;padding:0 14px;border-radius:10px;background:#16A34A;color:#fff;font-size:13px;font-weight:700;display:inline-flex;align-items:center;text-decoration:none;white-space:nowrap}
.q .cp-ac-e{align-self:flex-start;display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:700;color:var(--amber-ink);padding:2px 0;white-space:nowrap}.cp-ac-e svg{width:14px;height:14px}
@media(max-width:900px){.cp-ag{grid-template-columns:1fr}}
@media(max-width:560px){.cp-rec{flex-wrap:wrap}.cp-rec-t{flex-basis:calc(100% - 60px)}.cp-est{margin-left:60px}.cp-rec-ch{display:none}}
.cp-autos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:8px 16px 16px}
.cp-auto{display:flex;align-items:center;gap:12px;text-align:left;border:1px solid var(--line)!important;border-radius:12px;padding:14px!important;background:#fff!important}
.cp-auto:hover{background:#FCFBF9!important}
.cp-auto-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}.cp-auto-t b{font-size:15px}.cp-auto-t small{color:var(--ink3);font-size:13px}.cp-auto-t em{font-style:normal;font-size:12.5px;font-weight:600;color:var(--mute)}
.cp-tbl{display:flex;flex-direction:column}
.cp-tr{display:grid;grid-template-columns:minmax(0,2.4fr) 1.1fr repeat(4,minmax(0,.9fr));gap:10px;align-items:center;padding:12px 18px;border-top:1px solid #F3F1EC;text-align:left;width:100%;background:#fff;font-variant-numeric:tabular-nums}
.cp-tr>span:nth-child(n+3){text-align:right}
button.cp-tr:hover{background:#FCFBF9}
.cp-th{font-size:12.5px;font-weight:600;color:var(--ink3);border-top:0;padding-top:4px;padding-bottom:8px}
.cp-cn{display:flex;flex-direction:column;min-width:0}.cp-cn b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cp-cn small{color:var(--ink3);font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-back{display:inline-flex;align-items:center;gap:6px;color:var(--ink3)!important;font-weight:600;font-size:13.5px;margin:0 0 10px;padding:4px 0}.cp-back svg{width:16px;height:16px}
.cp-steps{display:flex;gap:8px;margin:0 0 14px;flex-wrap:wrap}
.cp-step{display:inline-flex;align-items:center;gap:8px;padding:7px 14px 7px 8px;border-radius:999px;background:#fff!important;box-shadow:inset 0 0 0 1px var(--pline);color:var(--ink3)!important;font-weight:600;white-space:nowrap}
.cp-step i{width:22px;height:22px;border-radius:50%;background:#F1EFEA;color:var(--ink3);display:grid;place-items:center;font-style:normal;font-size:12px;font-weight:700}.cp-step i svg{width:13px;height:13px}
.cp-step.on{box-shadow:inset 0 0 0 1.5px var(--amber);color:var(--ink)!important}.cp-step.on i{background:var(--amber);color:#fff}
.cp-step.ok i{background:#16A34A;color:#fff}
.cp-g2{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:12px;align-items:start}
.cp-eb{font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--mute);margin:0 0 10px}
.cp-f{display:flex;align-items:center;gap:10px;border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:8px;flex-wrap:wrap}
.cp-f>b{font-weight:700;white-space:nowrap}
.cp-fc{display:flex;align-items:center;gap:6px;flex-wrap:wrap;flex:1;min-width:0}
.cp-x{margin-left:auto;color:var(--mute)!important;padding:4px!important;border-radius:8px}.cp-x:hover{background:var(--hover)!important}.cp-x svg{width:16px;height:16px}
.cp-sel{font:inherit;font-size:14px;padding:7px 10px;border:1px solid var(--pline);border-radius:9px;background:#FAF9F7;color:var(--ink);max-width:100%}
.cp-num{display:inline-flex;align-items:center;gap:4px}.cp-num em{font-style:normal;color:var(--ink3);font-size:13.5px}
.cp-num input{font:inherit;font-size:14px;padding:7px 9px;border:1px solid var(--pline);border-radius:9px;background:#FAF9F7;color:var(--ink);text-align:center}
.cp-num input:focus,.cp-sel:focus{outline:none;border-color:var(--amber);box-shadow:0 0 0 3px var(--amber-tint2)}
.cp-y{color:var(--ink3);font-size:13.5px}
.cp-chip{padding:6px 11px!important;border-radius:999px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff!important;font-size:13px;font-weight:600;color:var(--ink3)!important;white-space:nowrap}
.cp-chip.on{background:var(--amber-tint2)!important;box-shadow:inset 0 0 0 1.5px var(--amber);color:#8A5A00!important}
.cp-add{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
.cp-add button{display:inline-flex;align-items:center;gap:5px;padding:7px 12px;border-radius:999px;border:1px dashed var(--pline)!important;color:var(--ink3)!important;font-size:13.5px;font-weight:500;white-space:nowrap}
.cp-add button:hover{border-color:var(--amber)!important;color:var(--ink)!important}.cp-add svg{width:14px;height:14px}
.cp-vacio{color:var(--ink3);font-size:13.5px;margin:0 0 8px}
.cp-side{position:sticky;top:12px}
.cp-big{display:flex;align-items:baseline;gap:8px}.cp-big b{font-size:46px;font-weight:800;letter-spacing:-.04em;line-height:1;font-variant-numeric:tabular-nums}.cp-big span{color:var(--ink3)}
.cp-bar{height:7px;border-radius:99px;background:#F1EFEA;margin:12px 0 8px;overflow:hidden}.cp-bar i{display:block;height:100%;background:var(--amber);border-radius:99px;transition:width .3s}
.cp-mini{color:var(--ink3);font-size:12.5px;margin:0 0 12px;line-height:1.5}
.cp-minis{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.cp-minis>div{background:#FAF9F7;border-radius:10px;padding:10px 12px;min-width:0}.cp-minis small{display:block;font-size:12px;color:var(--ink3)}.cp-minis b{display:block;font-weight:700;font-size:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cp-who{display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid #F3F1EC;font-size:13.5px}.cp-who span{color:var(--ink3);white-space:nowrap}.cp-who b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-foot{display:flex;justify-content:space-between;gap:8px;margin-top:16px}
.cp-vars{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:-4px 0 14px}.cp-vars small{color:var(--ink3);font-size:12.5px;margin-right:2px}
.cp-vars button{font:600 12.5px var(--mono)!important;padding:5px 9px!important;border-radius:8px;background:#F3F1EC!important;color:var(--ink2)!important;white-space:nowrap}
.cp-cup{display:flex;gap:12px;align-items:flex-start;border:1px solid var(--line);border-radius:12px;padding:12px 14px}
.cp-cup.on{background:var(--amber-tint2,#FFF8E8);border-color:#F6E3B4}.cp-cup.off{opacity:.75}
.cp-cup .q-swb{margin-top:2px}.cp-cup b{display:block}.cp-cup small{display:block;color:var(--ink3);font-size:12.5px;line-height:1.45;margin-top:2px}
.cp-cupc{display:flex;flex-wrap:wrap;gap:8px 14px;margin-top:10px}.cp-cupc .cp-num{white-space:nowrap}
.cp-autsw .q-sw{padding:0 0 4px;border-top:0}
.cp-frame{width:100%;border:0;border-radius:12px;background:#F3F1EC;display:block}
.cp-when{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.cp-when button{text-align:left;border-radius:12px;padding:12px 14px!important;box-shadow:inset 0 0 0 1px var(--pline);background:#fff!important}
.cp-when button.on{box-shadow:inset 0 0 0 1.5px var(--amber);background:var(--amber-tint2,#FFF8E8)!important}
.cp-when b{display:block}.cp-when small{display:block;color:var(--ink3);font-size:12.5px;margin-top:2px}
.cp-res>div{padding:10px 0;border-top:1px solid #F3F1EC}.cp-res>div:first-child{border-top:0;padding-top:0}
.cp-res small{display:block;font-size:12px;color:var(--ink3);font-weight:600}.cp-res b{display:block;font-weight:600;margin-top:2px;word-break:break-word}.cp-res span{display:block;color:var(--ink3);font-size:12.5px}
.cp-rr{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 18px;border-top:1px solid #F3F1EC}
.cp-rr>span:first-child{display:flex;flex-direction:column;min-width:0}.cp-rr b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cp-rr small{color:var(--ink3);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-rr-r{display:flex!important;flex-direction:column;align-items:flex-end;gap:3px;flex:none}
.cp-pad{padding:4px 18px 16px;margin:0;color:var(--ink3)}
.cp-ov{position:fixed;inset:0;background:rgba(23,22,15,.32);z-index:150;display:flex;align-items:center;justify-content:center;padding:16px}
.cp-modal{background:#fff;border-radius:16px;padding:22px;width:min(440px,100%);box-shadow:0 25px 60px rgba(23,22,15,.25)}
.cp-modal h3{margin:0 0 6px;font-size:18px;font-weight:800;letter-spacing:-.01em}.cp-modal p{margin:0 0 14px;color:var(--ink3);line-height:1.5}
.cp-mf{display:flex;justify-content:flex-end;gap:8px;margin-top:6px}
@media(max-width:1100px){.cp-segs{grid-template-columns:repeat(2,minmax(0,1fr))}.cp-kpis.cp-k5{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:860px){.cp-g2{grid-template-columns:1fr}.cp-side{position:static}}
@media(max-width:760px){
 .cp-kpis,.cp-kpis.cp-k5{grid-template-columns:1fr 1fr}.cp-kpis b{font-size:20px}
 .cp-segs,.cp-autos{grid-template-columns:1fr;padding:6px 12px 12px}
 .cp-th{display:none}
 .cp-tr{grid-template-columns:repeat(4,minmax(0,1fr));gap:6px 8px;padding:12px 14px}
 .cp-tr .cp-cn{grid-column:1/4}.cp-tr .cp-st{grid-column:4;justify-self:end}
 .cp-tr>span:nth-child(n+3){text-align:left}
 .cp-tr>span[data-l]::before{content:attr(data-l);display:block;font-size:11px;color:var(--mute);font-weight:500}
 .cp-foot{flex-direction:column-reverse}.cp-foot .q-btn{width:100%;justify-content:center}
 .cp-big b{font-size:40px}
 .cp-f{display:grid;grid-template-columns:1fr auto;gap:8px}.cp-f>.cp-fc{grid-column:1/-1;grid-row:2}.cp-x{grid-column:2;grid-row:1}
 .cp-steps{flex-wrap:nowrap;overflow-x:auto;padding-bottom:2px}
}
`;

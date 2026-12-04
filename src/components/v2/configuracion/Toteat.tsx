"use client";
// Configuración › Integraciones › Toteat v2 (004 · «Integraciones y Toteat (prototipo v50)»).
// REGLA: no romper Toteat. Esta pantalla solo cambia el diseño; escribe con las MISMAS APIs
// y los MISMOS payloads que las pantallas actuales:
//  - Token del webhook: /api/panel/ecommerce/pos-orders/config (GET; POST genera, POST {rotate:true} rota)
//    y /pos-orders/test (probar) — como CentroPedidosConfig y PosConfigToteatPanel.
//  - posMode y toteatTableMap: PUT /api/panel/ecommerce/pos-orders/settings { restaurantId, config: {...} }.
//  - Reintento automático (posRetryEnabled): PUT /api/panel/ecommerce/settings, como Tienda › Configuración.
//  - Reintentar ahora: POST /api/panel/ecommerce/resend-pos { restaurantId, id }, como Pedidos.
//  - Claves de Toteat: PUT /api/admin/locales/[id] { toteat* } + /api/admin/toteat/sync-now, como ToteatMappingPanel.
//  - Productos: /api/admin/dishes/toteat-status, auto-map-toteat (platos y modificadores), [id]/map-toteat,
//    /api/admin/toteat/import-preview|import-apply — como ToteatMappingPanel.
// Lo que no tenía API de lectura (estado, registro) sale de /api/panel/integraciones (solo lectura, sin secretos).

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Clock, Plus, X } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Btn, Panel, Toast, V2Styles } from "@/components/v2/ui";
import { IG_CSS } from "./Integraciones";

import CargaQC from "@/components/v2/CargaQC";
type Claves = { xir: string | null; xil: string | null; xiu: string | null; tokenFin: string | null; completo: boolean };
type Info = {
  conectado: boolean; tieneTokenWebhook: boolean; envio: Claves | null; ventas: Claves | null;
  posSendToToteat: boolean; reintentoAutomatico: boolean;
  ultimoRecibido: { at: string; mesa: string | null; tipo: string | null } | null;
  ultimoWebhook: { ok: boolean; at: string } | null;
  ultimoEnviado: { at: string; numero: number | null } | null;
  pendientes: { id: string; numero: number | null; error: string; agotado: boolean; at: string }[];
  ventasActualizadas: string | null;
  modificadores: { conPrecio: number; conCodigo: number };
};
type Missing = { products: { name: string; price: number }[]; modifiersPaid: { name: string; price: number }[] };
type Unmapped = { id: string; name: string; category: string | null; suggestion: { toteatProductId: string; name: string } | null };
type Status = { summary: { total: number; mapped: number; hasCredentials?: boolean; catalogSize: number }; unmapped: Unmapped[]; catalog: { toteatProductId: string; name: string; hierarchyName: string | null }[] };
type Reg = { at: string; dir: "in" | "out"; estado: "ok" | "err"; detalle: string };
type WizardItem = { toteatId: string; toteatName: string; toteatPrice: number; toteatCategory: string | null; action: "already-mapped" | "match-found" | "new"; suggestedDishId: string | null; suggestedDishName: string | null; chosen: "map" | "create" | "skip" };
type Tab = "resumen" | "conexion" | "productos" | "mesas" | "registro";

const TABS: [Tab, string][] = [["resumen", "Resumen"], ["conexion", "Conexión"], ["productos", "Productos"], ["mesas", "Mesas"], ["registro", "Registro"]];
const J = { "Content-Type": "application/json" };
const leerUrl = () => {
  const q = new URLSearchParams(typeof window !== "undefined" ? window.location.search : "");
  const p = q.get("pestana") as Tab | null;
  return { tab: (p && TABS.some(([k]) => k === p) ? p : "resumen") as Tab, soloErr: q.get("solo") === "errores", periodo: q.get("periodo") === "7-dias" ? "7-dias" : "hoy" };
};
function ponerUrl(params: Record<string, string | null>, push = false) {
  const u = new URL(window.location.href);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v); else u.searchParams.delete(k);
  (push ? window.history.pushState : window.history.replaceState).call(window.history, null, "", u.pathname + u.search);
}
const hora = (s: string | Date) => new Date(s).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Santiago" });
const dia = (s: string | Date) => new Date(s).toLocaleDateString("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" }).replace(".", "");
const esHoy = (s: string | Date) => dia(s) === dia(new Date());
const cuando = (s: string | Date) => (esHoy(s) ? `a las ${hora(s)}` : `el ${dia(s)} a las ${hora(s)}`);
function hace(s: string | Date) {
  const m = Math.round((Date.now() - +new Date(s)) / 60000);
  if (m < 1) return "recién";
  if (m < 60) return `hace ${m} minuto${m === 1 ? "" : "s"}`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} hora${h === 1 ? "" : "s"}`;
  return `el ${dia(s)}`;
}
const copiar = (t: string, avisar: (s: string) => void, msg = "Copiado") => { navigator.clipboard?.writeText(t).then(() => avisar(msg)).catch(() => {}); };

const CSS = `
.q .tt-back{display:inline-flex;align-items:center;gap:4px;font-size:13.5px;margin-bottom:10px;color:var(--ink3);text-decoration:underline;text-underline-offset:3px}.q .tt-back svg{width:15px;height:15px}
.q .tt-hd{display:flex;align-items:flex-start;gap:14px;margin-bottom:16px}.q .tt-ht{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:2px}.q .tt-ht h1{margin:0}
.q .tt-tabs{display:flex;gap:8px;border-bottom:1px solid var(--line);margin:0 0 16px;overflow-x:auto;scrollbar-width:none}
.q .tt-tabs button{padding:10px 12px;font-size:14px;font-weight:600;color:var(--ink3);border-bottom:2px solid transparent;white-space:nowrap;display:inline-flex;align-items:center;gap:6px}
.q .tt-tabs button.tt-on{color:var(--ink);border-bottom-color:var(--ink2)}
.q .tt-bad{font:700 11px var(--mono);background:var(--amber);color:#fff;padding:1px 6px;border-radius:99px}
.q .tt-box{background:#fff;border:1px solid var(--line);border-radius:14px;margin-bottom:12px}
.q .tt-prob{display:flex;align-items:center;gap:12px;background:var(--amber-tint2);border:1px solid #FBD786;border-radius:14px;padding:12px 14px;margin-bottom:8px}
.q .tt-prob b{font-size:14px;color:#6B4600;display:block}.q .tt-prob small{color:var(--ink2);font-size:13px;display:block}
.q .tt-pi{width:26px;height:26px;border-radius:50%;background:var(--amber);color:#fff;font-weight:800;display:grid;place-items:center;flex:none}
.q .tt-flow{padding:4px 16px}.q .tt-fr{display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid #F3F1EC}.q .tt-fr:first-child{border-top:0}
.q .tt-fr b{display:block;font-size:14px;font-weight:600}.q .tt-fr small{display:block;color:var(--ink3);font-size:12.5px}
.q .tt-dot{width:10px;height:10px;border-radius:50%;flex:none}.q .tt-dot.ok{background:#16A34A;box-shadow:0 0 0 4px #DCFCE7}.q .tt-dot.warn{background:var(--amber);box-shadow:0 0 0 4px var(--amber-tint)}.q .tt-dot.mute{background:#D6D3CD;box-shadow:0 0 0 4px #F3F1EC}
.q .tt-sw{display:flex;align-items:center;gap:14px;padding:12px 0;border-top:1px solid #F3F1EC}.q .tt-sw:first-child{border-top:0}
.q .tt-sw>div{flex:1;min-width:0}.q .tt-sw b{display:block;font-size:14px;font-weight:600}.q .tt-sw small{display:block;color:var(--ink3);font-size:12.5px;line-height:1.45}
.q .tt-swb:disabled{opacity:.55;cursor:not-allowed}
.q .tt-card{max-width:680px;padding:16px}.q .tt-card h3{margin:0;font-size:16px;font-weight:700}.q .tt-card>p{color:var(--ink2);font-size:13.5px;margin:2px 0 14px;line-height:1.5}
.q .tt-card label,.q .tt-lb{display:block;font-size:13.5px;color:var(--ink);margin:10px 0 6px}
.q .tt-cp{display:flex;align-items:center;gap:6px;background:#FAF9F7;border:1px solid var(--pline);border-radius:10px;padding:6px 6px 6px 12px}
.q .tt-cp code{flex:1;min-width:0;font:500 12.5px var(--mono);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink)}
.q .tt-sm{padding:6px 10px!important;font-size:13px!important;border-radius:8px!important}
.q .tt-det{margin-top:10px}.q .tt-det summary{cursor:pointer;color:#B45309;font-size:13px;font-weight:600}.q .tt-det[open] summary{margin-bottom:8px}
.q .tt-okm{background:#DCFCE7;color:#15803D;border-radius:10px;padding:11px 14px;font-weight:600;font-size:13.5px;margin-top:14px}
.q .tt-erm{background:#FEF2F2;color:#B91C1C;border-radius:10px;padding:11px 14px;font-weight:600;font-size:13.5px;margin-top:14px}
.q .tt-acts{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:14px;flex-wrap:wrap}
.q .tt-lnkb{color:var(--ink3);text-decoration:underline;text-underline-offset:3px;font-size:13.5px;font-weight:600}
.q .tt-g2{display:grid;grid-template-columns:1fr 1fr;gap:0 10px}
.q .tt-in{width:100%;min-width:0;font:inherit;font-size:14px;padding:10px 12px;border:1px solid var(--pline);border-radius:10px;background:#fff;outline:none;color:var(--ink)}
.q .tt-in:focus{border-color:var(--amber);box-shadow:0 0 0 3px var(--amber-tint2)}
.q .tt-in.mono{font-family:var(--mono);font-size:13px}.q .tt-in[readonly]{background:#FAF9F7;color:var(--ink2)}
.q .tt-bar{height:8px;border-radius:99px;background:#F3EDE2;overflow:hidden;margin:8px 0 14px}.q .tt-bar i{display:block;height:100%;border-radius:99px}
.q .tt-bh{display:flex;justify-content:space-between;gap:10px;font-size:14px}.q .tt-bh b{font-weight:600}.q .tt-bh span{font:700 13px var(--mono);white-space:nowrap}
.q .tt-btns{display:flex;flex-wrap:wrap;gap:8px}
.q .tt-mr{display:flex;align-items:center;gap:10px;padding:12px 0;border-top:1px solid #F3F1EC;flex-wrap:wrap}.q .tt-mr:first-child{border-top:0}
.q .tt-mr>div:first-child{flex:1;min-width:140px}.q .tt-mr b{display:block;font-size:14px;font-weight:600}.q .tt-mr small{color:var(--ink3);font-size:12.5px}
.q .tt-sug{display:flex;align-items:center;gap:8px;background:#F0FDF4;border-radius:10px;padding:4px 4px 4px 10px}.q .tt-sug small{color:#15803D!important;font-size:12.5px}
.q .tt-note{font-size:12.5px;color:var(--ink3);margin:6px 2px 0;line-height:1.5}
.q .tt-mh,.q .tt-mrow{display:grid;grid-template-columns:130px 1fr 36px;gap:8px;align-items:center}
.q .tt-mh{font:600 11px var(--mono);text-transform:uppercase;letter-spacing:.04em;color:var(--ink3);margin-bottom:6px}.q .tt-mrow{margin-bottom:6px}
.q .tt-x{width:36px;height:36px;display:grid;place-items:center;border-radius:9px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff}.q .tt-x svg{width:16px;height:16px}
.q .tt-add{display:inline-flex;align-items:center;gap:4px;color:var(--amber-ink);font-weight:600;text-decoration:underline;text-underline-offset:3px;margin-top:8px}.q .tt-add svg{width:16px;height:16px}
.q .tt-fbar{display:flex;gap:8px;padding:8px 10px;margin-bottom:12px;flex-wrap:wrap}
.q .tt-fp{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--pline);background:#fff;border-radius:99px;padding:6px 12px;font-weight:600;font-size:13.5px;color:var(--ink2);position:relative}
.q .tt-fp svg{width:14px;height:14px}.q .tt-fp.tt-a{background:var(--amber-tint2);border-color:#FBD786;color:var(--ink)}
.q .tt-fp select{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%}
.q .tt-lg{display:flex;align-items:center;gap:12px;padding:11px 0;border-top:1px solid #F3F1EC;font-size:13.5px}.q .tt-lg:first-child{border-top:0}
.q .tt-lh{font:600 12.5px var(--mono);color:var(--ink3);flex:none;min-width:42px}
.q .tt-ld{font-size:12px;font-weight:600;width:84px;flex:none}.q .tt-ld.in{color:#1D4ED8}.q .tt-ld.out{color:#6B4600}
.q .tt-set{max-width:620px;padding:16px}.q .tt-set h3{margin:0 0 6px;font-size:16px;font-weight:700}
.q .tt-st{display:flex;gap:12px;padding:10px 0}.q .tt-sn{width:26px;height:26px;border-radius:50%;background:var(--amber);color:#fff;font-weight:700;display:grid;place-items:center;flex:none;font-size:13px}
.q .tt-st>div{flex:1;min-width:0}.q .tt-st b{display:block;font-size:14px;font-weight:600}.q .tt-st small{display:block;color:var(--ink2);font-size:13px;margin-top:2px;line-height:1.5}
.q .tt-st .tt-lb{font-size:12px;margin:8px 0 4px;color:var(--ink2)}
.q .tt-mod{position:fixed;inset:0;background:rgba(23,22,15,.32);z-index:130;display:grid;place-items:center;padding:16px}
.q .tt-mb{background:#fff;border-radius:16px;width:min(480px,100%);padding:20px;box-shadow:0 20px 50px rgba(23,22,15,.2);max-height:90vh;overflow:auto}
.q .tt-mb h3{margin:0 0 10px;font-size:17px;font-weight:700;display:flex;align-items:center;gap:8px}.q .tt-mb h3 span{flex:1}
.q .tt-mb p{color:var(--ink2);margin:0 0 12px;line-height:1.5;font-size:14px}
.q .tt-mb pre{background:#FAF9F7;border:1px solid var(--pline);border-radius:10px;padding:12px;font:inherit;font-size:13px;white-space:pre-wrap;word-break:break-word;margin:0 0 14px;color:var(--ink)}
.q .tt-ma{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:6px}
.q .tt-wz{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid #F3F1EC}.q .tt-wz:first-child{border-top:0}
.q .tt-wz>div{flex:1;min-width:0}.q .tt-wz b{display:block;font-size:14px;font-weight:600}.q .tt-wz small{color:var(--ink3);font-size:12.5px}
.q .tt-wz select{font:inherit;font-size:13px;padding:7px 8px;border:1px solid var(--pline);border-radius:9px;background:#fff;max-width:150px}
.q .tt-cat{display:block;width:100%;text-align:left;padding:10px 4px;border-top:1px solid #F3F1EC}.q .tt-cat:hover{background:#FCFBF9}.q .tt-cat b{font-weight:600;font-size:14px;display:block}.q .tt-cat small{color:var(--ink3);font-size:12.5px;font-family:var(--mono)}
@media(max-width:700px){
 .q .tt-g2{grid-template-columns:1fr}.q .tt-mh,.q .tt-mrow{grid-template-columns:96px 1fr 36px}
 .q .tt-prob{flex-wrap:wrap}.q .tt-prob>div:nth-child(2){flex:1 1 calc(100% - 40px)!important}.q .tt-prob .q-btn{margin-left:38px}.q .tt-sug{flex:1 1 100%}.q .tt-sug small{flex:1}
 .q .tt-lg{flex-wrap:wrap;gap:4px 10px}.q .tt-lg>span:nth-child(3){flex:1 1 100%!important;order:4}.q .tt-lg>.ig-pp{margin-left:auto}
 .q .tt-hd{gap:12px}.q .tt-hd .ig-logo.lg{width:40px;height:40px;font-size:17px}
}
`;

export default function Toteat() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || null;
  const nombreLocal = session?.restaurants.find((r) => r.id === rid)?.name || "";
  const [url, setUrlState] = useState(leerUrl);
  const [info, setInfo] = useState<Info | null>(null);
  const [cargaErr, setCargaErr] = useState(false);
  const [missing, setMissing] = useState<Missing | null>(null);
  const [posMode, setPosMode] = useState<boolean | null>(null);
  const [tableMap, setTableMap] = useState<Record<string, string> | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const avisar = useCallback((t: string) => { setToast(t); setTimeout(() => setToast(null), 2800); }, []);

  useEffect(() => {
    const h = () => setUrlState(leerUrl());
    window.addEventListener("popstate", h); return () => window.removeEventListener("popstate", h);
  }, []);
  const irTab = (t: Tab) => { ponerUrl({ pestana: t === "resumen" ? null : t, solo: null, periodo: null }, true); setUrlState(leerUrl()); };

  const cargarInfo = useCallback(async () => {
    if (!rid) return;
    const r = await fetch(`/api/panel/integraciones?restaurantId=${rid}`).catch(() => null);
    if (!r?.ok) { setCargaErr(true); return; }
    const j = await r.json(); setInfo(j.toteat); setCargaErr(false);
  }, [rid]);
  const cargarMissing = useCallback(() => {
    if (!rid) return;
    fetch(`/api/panel/ecommerce/pos-orders/toteat-missing-codes?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.ok) setMissing(d); }).catch(() => {});
  }, [rid]);
  const cargarSettings = useCallback(() => {
    if (!rid) return;
    fetch(`/api/panel/ecommerce/pos-orders/settings?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!d) return;
      if (typeof d.posModeEffective === "boolean") setPosMode(d.posModeEffective);
      const m = d.config?.toteatTableMap;
      setTableMap(m && typeof m === "object" && !Array.isArray(m) ? m : {});
    }).catch(() => {});
  }, [rid]);
  useEffect(() => { setInfo(null); setMissing(null); setPosMode(null); setTableMap(null); cargarInfo(); cargarMissing(); cargarSettings(); }, [cargarInfo, cargarMissing, cargarSettings]);

  const faltanProd = info?.envio && missing ? missing.products.length : 0;
  const problemas = (faltanProd > 0 ? 1 : 0) + ((info?.pendientes.length || 0) > 0 ? 1 : 0);
  const pill = !info ? null : !info.conectado ? <span className="ig-pp off">Sin conectar</span>
    : problemas ? <span className="ig-pp warn">{problemas === 1 ? "1 cosa por revisar" : `${problemas} cosas por revisar`}</span> : <span className="ig-pp ok">Conectado</span>;

  return (
    <div className="q">
      <V2Styles />
      <style>{IG_CSS + CSS}</style>
      <Link href="/panel/integraciones" className="tt-back"><ChevronLeft />Integraciones</Link>
      <div className="tt-hd">
        <span className="ig-logo lg" style={{ background: "#E8542F" }}>T</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="tt-ht"><h1>Toteat</h1>{pill}</div>
          <p className="q-lead">{info && !info.conectado ? "Conecta Toteat para que los pedidos pasen solos entre tu caja Toteat y QuieroComer." : "Tu caja Toteat y QuieroComer conversan solas: los pedidos pasan en ambos sentidos."}</p>
        </div>
      </div>
      {cargaErr && <p className="q-err">No pudimos cargar el estado de Toteat. Vuelve a intentarlo en un rato.</p>}
      {!info ? (!cargaErr && <CargaQC enPagina />) : !info.conectado ? (
        <Conectar rid={rid!} nombreLocal={nombreLocal} avisar={avisar} listo={async () => { await cargarInfo(); irTab("conexion"); }} />
      ) : (
        <>
          <nav className="tt-tabs" role="tablist">
            {TABS.map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={url.tab === k} className={url.tab === k ? "tt-on" : ""} onClick={() => irTab(k)}>
                {l}{k === "productos" && faltanProd > 0 && <i className="tt-bad">{faltanProd}</i>}
              </button>
            ))}
          </nav>
          {url.tab === "resumen" && <Resumen rid={rid!} info={info} faltan={faltanProd} posMode={posMode} setPosMode={setPosMode} irTab={irTab} recargar={cargarInfo} avisar={avisar} />}
          {url.tab === "conexion" && <Conexion rid={rid!} info={info} avisar={avisar} recargar={cargarInfo} />}
          {url.tab === "productos" && <Productos rid={rid!} info={info} avisar={avisar} recargar={() => { cargarInfo(); cargarMissing(); }} />}
          {url.tab === "mesas" && <Mesas rid={rid!} map={tableMap} setMap={setTableMap} avisar={avisar} />}
          {url.tab === "registro" && <Registro rid={rid!} soloErr={url.soloErr} periodo={url.periodo} cambiar={(p) => { ponerUrl(p); setUrlState(leerUrl()); }} />}
        </>
      )}
      <Toast text={toast} />
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="tt-mod" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="tt-mb" role="dialog" aria-modal="true">
        <h3><span>{title}</span><button type="button" className="tt-x" onClick={onClose} aria-label="Cerrar"><X /></button></h3>
        {children}
      </div>
    </div>
  );
}

// ───────────────────────── Resumen ─────────────────────────
function Resumen({ rid, info, faltan, posMode, setPosMode, irTab, recargar, avisar }: { rid: string; info: Info; faltan: number; posMode: boolean | null; setPosMode: (v: boolean) => void; irTab: (t: Tab) => void; recargar: () => Promise<void>; avisar: (s: string) => void }) {
  const [reintento, setReintento] = useState(info.reintentoAutomatico);
  const [ocupado, setOcupado] = useState("");
  useEffect(() => setReintento(info.reintentoAutomatico), [info.reintentoAutomatico]);
  const pend = info.pendientes;

  async function guardarPosMode(v: boolean) {
    setPosMode(v); setOcupado("posMode");
    const r = await fetch("/api/panel/ecommerce/pos-orders/settings", { method: "PUT", headers: J, body: JSON.stringify({ restaurantId: rid, config: { posMode: v } }) }).catch(() => null);
    setOcupado("");
    if (r?.ok) avisar("Guardado"); else { setPosMode(!v); avisar("No se pudo guardar"); }
  }
  async function guardarReintento(v: boolean) {
    setReintento(v); setOcupado("reintento");
    try {
      // Igual que Tienda › Configuración: se lee la config completa y se guarda con el cambio.
      const g = await fetch(`/api/panel/ecommerce/settings?restaurantId=${rid}`);
      const d = await g.json();
      if (!g.ok || !d?.config) throw new Error();
      const r = await fetch("/api/panel/ecommerce/settings", { method: "PUT", headers: J, body: JSON.stringify({ restaurantId: rid, config: { ...d.config, posRetryEnabled: v } }) });
      if (!r.ok) throw new Error();
      avisar("Guardado");
    } catch { setReintento(!v); avisar("No se pudo guardar"); }
    setOcupado("");
  }
  async function reintentarAhora() {
    setOcupado("retry");
    let ok = 0;
    for (const p of pend) {
      const r = await fetch("/api/panel/ecommerce/resend-pos", { method: "POST", headers: J, body: JSON.stringify({ restaurantId: rid, id: p.id }) }).catch(() => null);
      if (r?.ok) ok++;
    }
    setOcupado("");
    avisar(ok === pend.length ? (ok === 1 ? "El pedido llegó a Toteat" : `Los ${ok} pedidos llegaron a Toteat`) : ok ? `Llegaron ${ok} de ${pend.length}. Los demás se siguen reintentando` : "Toteat todavía no los recibe. Revisa que la caja esté abierta");
    recargar();
  }
  async function actualizarVentas() {
    setOcupado("sync");
    const r = await fetch("/api/admin/toteat/sync-now", { method: "POST", headers: J, body: JSON.stringify({ restaurantId: rid, days: 1, force: true }) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setOcupado("");
    if (r?.ok && !d?.error) { avisar("Ventas de Toteat actualizadas"); recargar(); } else avisar(d?.error ? "Toteat no respondió. Revisa tus claves en Conexión" : "No se pudo actualizar");
  }

  const errPend = pend[0]?.error || "";
  const motivo = /caja/i.test(errPend) ? "La caja de Toteat estaba cerrada." : /c[oó]digo/i.test(errPend) ? "Tienen productos sin código Toteat." : errPend ? `Toteat respondió: «${errPend.slice(0, 90)}».` : "";
  const flujos: { k: string; n: string; d: string; dot: "ok" | "warn" | "mute" }[] = [
    {
      k: "in", n: "Pedidos de Toteat → tu tablero",
      d: !info.tieneTokenWebhook ? "Falta pegar tu dirección en Toteat. Mírala en Conexión" : info.ultimoRecibido ? `Último recibido ${cuando(info.ultimoRecibido.at)}${info.ultimoRecibido.mesa ? ` · ${info.ultimoRecibido.mesa}` : ""}` : "Todavía no llega ningún pedido",
      dot: !info.tieneTokenWebhook ? "warn" : info.ultimoWebhook && !info.ultimoWebhook.ok ? "warn" : info.ultimoRecibido ? "ok" : "mute",
    },
    {
      k: "out", n: "Pedidos online → Toteat",
      d: !info.envio ? "Las claves de envío las deja listas el equipo de QuieroComer" : pend.length ? `${pend.length} pendiente${pend.length === 1 ? "" : "s"} de reenvío${info.ultimoEnviado ? ` · último enviado ${hora(info.ultimoEnviado.at)}` : ""}` : info.ultimoEnviado ? `Último enviado ${cuando(info.ultimoEnviado.at)}${info.ultimoEnviado.numero ? ` · pedido #${info.ultimoEnviado.numero}` : ""}` : "Todavía no se envía ningún pedido",
      dot: !info.envio ? "mute" : pend.length ? "warn" : info.ultimoEnviado ? "ok" : "mute",
    },
    {
      k: "sync", n: "Ventas de Toteat → Inicio y Reportes",
      d: !info.ventas?.completo ? "Faltan las claves de Toteat para traer tus ventas" : info.ventasActualizadas ? `Actualizado ${hace(info.ventasActualizadas)}` : "Todavía no se traen ventas",
      dot: !info.ventas?.completo ? "mute" : info.ventasActualizadas && Date.now() - +new Date(info.ventasActualizadas) < 26 * 3600_000 ? "ok" : "warn",
    },
  ];
  const sw = (on: boolean, fn: (v: boolean) => void, label: string, dis = false) => <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={dis} className={`q-swb tt-swb${on ? " on" : ""}`} onClick={() => fn(!on)} />;

  return (
    <>
      {faltan > 0 && (
        <div className="tt-prob"><div className="tt-pi">!</div><div style={{ flex: 1, minWidth: 0 }}><b>{faltan === 1 ? "1 producto no tiene código Toteat" : `${faltan} productos no tienen código Toteat`}</b><small>Si un cliente los pide online, el pedido no puede llegar a Toteat.</small></div><Btn kind="pri" className="tt-sm" onClick={() => irTab("productos")}>Conectarlos</Btn></div>
      )}
      {pend.length > 0 && (
        <div className="tt-prob"><div className="tt-pi">!</div><div style={{ flex: 1, minWidth: 0 }}><b>{pend.length === 1 ? "1 pedido no llegó a Toteat" : `${pend.length} pedidos no llegaron a Toteat`}</b><small>{motivo} {info.reintentoAutomatico ? "Se reintentan solos cada minuto durante la primera hora." : "El reintento automático está apagado."}</small></div><Btn className="tt-sm" disabled={ocupado === "retry"} onClick={reintentarAhora}>{ocupado === "retry" ? "Reintentando…" : "Reintentar ahora"}</Btn></div>
      )}
      <div className="tt-box tt-flow">
        {flujos.map((f) => (
          <div key={f.k} className="tt-fr"><span className={`tt-dot ${f.dot}`} /><div style={{ flex: 1, minWidth: 0 }}><b>{f.n}</b><small>{f.d}</small></div>
            {f.k === "sync" && info.ventas?.completo && <Btn className="tt-sm" disabled={ocupado === "sync"} onClick={actualizarVentas}>{ocupado === "sync" ? "Actualizando…" : "Actualizar"}</Btn>}
          </div>
        ))}
      </div>
      <div className="ig-eb" style={{ marginTop: 20 }}>Cómo trabajas con Toteat</div>
      <div className="tt-box" style={{ padding: "4px 16px" }}>
        <div className="tt-sw"><div><b>Ver todos los pedidos de Toteat en el tablero</b><small>Mesas, retiros y deliveries que entran por Toteat aparecen en tu punto de venta.</small></div>{sw(!!posMode, guardarPosMode, "Ver todos los pedidos de Toteat en el tablero", posMode === null || ocupado === "posMode")}</div>
        <div className="tt-sw"><div><b>Enviar a Toteat los pedidos que tomas aquí</b><small>Lo que vendes en el punto de venta de QuieroComer también queda en Toteat. Lo activa el equipo de QuieroComer.</small></div>{sw(info.posSendToToteat, () => {}, "Enviar a Toteat los pedidos que tomas aquí", true)}</div>
        <div className="tt-sw"><div><b>Reintentar solo si un envío falla</b><small>Por ejemplo, si la caja de Toteat estaba cerrada.</small></div>{sw(reintento, guardarReintento, "Reintentar solo si un envío falla", ocupado === "reintento")}</div>
      </div>
    </>
  );
}

// ───────────────────────── Conexión ─────────────────────────
function Conexion({ rid, info, avisar, recargar }: { rid: string; info: Info; avisar: (s: string) => void; recargar: () => Promise<void> }) {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [ver, setVer] = useState(false);
  const [probando, setProbando] = useState(false);
  const [prueba, setPrueba] = useState<{ ok: boolean; t: string } | null>(null);
  const [confirmar, setConfirmar] = useState(false);
  const [claves, setClaves] = useState(false);

  const cargar = useCallback(() => {
    fetch(`/api/panel/ecommerce/pos-orders/config?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null)).then((d) => setToken(d ? d.token ?? null : null)).catch(() => setToken(null));
  }, [rid]);
  useEffect(() => { cargar(); }, [cargar]);

  // Misma llamada que CentroPedidosConfig/PosConfigToteatPanel. rotate:true es el modo de la API para
  // reemplazar el token (sin él, la API devuelve el actual).
  async function generar(rotar: boolean) {
    const r = await fetch("/api/panel/ecommerce/pos-orders/config", { method: "POST", headers: J, body: JSON.stringify(rotar ? { restaurantId: rid, rotate: true } : { restaurantId: rid }) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    if (!r?.ok || !d?.token) { avisar(d?.error || "No se pudo generar el token"); return; }
    setToken(d.token); setPrueba(null); setConfirmar(false);
    if (rotar) { setVer(true); avisar("Token nuevo generado. Pégalo en Toteat"); } else avisar("Token generado");
    recargar();
  }
  async function probar() {
    setProbando(true); setPrueba(null);
    try {
      const r = await fetch("/api/panel/ecommerce/pos-orders/test", { method: "POST", headers: J, body: JSON.stringify({ restaurantId: rid }) });
      const d = await r.json();
      if (!r.ok) setPrueba({ ok: false, t: d.error || "La prueba falló" });
      else setPrueba((d.webhook?.created ?? 0) > 0 ? { ok: true, t: "✓ ¡Funciona! Llegó un pedido de prueba. Míralo en el tablero." } : { ok: false, t: "La dirección respondió, pero no se creó el pedido de prueba." });
      recargar();
    } catch { setPrueba({ ok: false, t: "Error de conexión" }); }
    setProbando(false);
  }

  const base = typeof window !== "undefined" ? window.location.origin : "https://quierocomer.com";
  const webhook = `${base}/api/ecommerce/toteat/webhook`;
  const oculto = (t: string) => t.slice(0, 4) + "•".repeat(12);
  const c = info.envio || info.ventas;
  const funcionando = (info.ultimoEnviado && Date.now() - +new Date(info.ultimoEnviado.at) < 3 * 864e5) || (info.ventasActualizadas && Date.now() - +new Date(info.ventasActualizadas) < 2 * 864e5);

  return (
    <>
      <div className="tt-box tt-card">
        <h3>Recibir pedidos de Toteat</h3>
        <p>En Toteat, en la configuración del <b>Post Hook de pedidos</b>, pega esta dirección y agrega el encabezado con tu token.</p>
        {token === undefined ? <p className="q-lead">Cargando…</p> : !token ? (
          <Btn kind="pri" onClick={() => generar(false)}>Generar el token de tu local</Btn>
        ) : (
          <>
            <label>Dirección (Post Hook URL)</label>
            <div className="tt-cp"><code>{webhook}</code><Btn className="tt-sm" onClick={() => copiar(webhook, avisar, "Dirección copiada")}>Copiar</Btn></div>
            <label>Encabezado</label>
            <div className="tt-cp"><code>x-webhook-token</code><Btn className="tt-sm" onClick={() => copiar("x-webhook-token", avisar, "Encabezado copiado")}>Copiar</Btn></div>
            <label>Token de tu local</label>
            <div className="tt-cp"><code>{ver ? token : oculto(token)}</code><Btn className="tt-sm" onClick={() => setVer(!ver)}>{ver ? "Ocultar" : "Ver"}</Btn><Btn className="tt-sm" onClick={() => copiar(token, avisar, "Token copiado")}>Copiar</Btn></div>
            <details className="tt-det"><summary>¿Toteat no te deja agregar encabezados? Usa la dirección con el token incluido</summary>
              <div className="tt-cp"><code>{ver ? `${webhook}?token=${token}` : `…/toteat/webhook?token=${oculto(token)}`}</code><Btn className="tt-sm" onClick={() => copiar(`${webhook}?token=${token}`, avisar, "Dirección copiada")}>Copiar</Btn></div>
            </details>
            {prueba && <div className={prueba.ok ? "tt-okm" : "tt-erm"}>{prueba.t}</div>}
            <div className="tt-acts"><button type="button" className="tt-lnkb" onClick={() => setConfirmar(true)}>Generar un token nuevo</button><Btn kind="pri" className="tt-sm" disabled={probando} onClick={probar}>{probando ? "Probando…" : "Probar conexión"}</Btn></div>
          </>
        )}
      </div>

      <div className="tt-box tt-card">
        <h3>Enviar pedidos a Toteat</h3>
        <p>Con estas claves de Toteat mandamos tus pedidos online a tu caja y traemos tus ventas y tu carta.</p>
        <div className="tt-g2">
          {([["Restaurant ID (xir)", c?.xir], ["Local ID (xil)", c?.xil], ["User ID (xiu)", c?.xiu], ["API Token", c?.tokenFin ? "••••••••" + c.tokenFin : c ? "••••••••" : ""]] as [string, string | null | undefined][]).map(([l, v]) => (
            <div key={l}><span className="tt-lb">{l}</span><input className="tt-in mono" readOnly value={v || ""} placeholder="Sin guardar" aria-label={l} /></div>
          ))}
        </div>
        <div className="tt-acts"><span className="q-lead" style={{ fontSize: 13 }}>{!c ? "Todavía no hay claves guardadas" : funcionando ? "✓ Claves guardadas y funcionando" : "✓ Claves guardadas"}</span><Btn className="tt-sm" onClick={() => setClaves(true)}>Cambiar claves</Btn></div>
      </div>

      {confirmar && (
        <Modal title="¿Generar un token nuevo?" onClose={() => setConfirmar(false)}>
          <p>El token actual deja de funcionar al tiro. <b>Tendrás que pegar el nuevo en Toteat</b>, o los pedidos de Toteat dejarán de llegar a tu tablero.</p>
          <div className="tt-ma"><Btn onClick={() => setConfirmar(false)}>Volver</Btn><Btn kind="pri" onClick={() => generar(true)}>Sí, generar uno nuevo</Btn></div>
        </Modal>
      )}
      {claves && <CambiarClaves rid={rid} info={info} onClose={() => setClaves(false)} avisar={avisar} recargar={recargar} />}
    </>
  );
}

/** Guarda las claves con la MISMA llamada que ToteatMappingPanel (PUT /api/admin/locales/[id] con
 *  toteatRestaurantId/LocalId/UserId/ApiToken) y luego pide las ventas (sync-now) para comprobarlas.
 *  Hoy no existe una API que pruebe claves ANTES de guardarlas, así que no se inventa. */
async function guardarClaves(rid: string, f: { xir: string; xil: string; xiu: string; token: string }): Promise<{ ok: boolean; msg: string; sync?: boolean }> {
  const r = await fetch(`/api/admin/locales/${rid}`, { method: "PUT", headers: J, body: JSON.stringify({ toteatRestaurantId: f.xir.trim(), toteatLocalId: f.xil.trim(), toteatUserId: f.xiu.trim(), toteatApiToken: f.token.trim() }) }).catch(() => null);
  const out = await r?.json().catch(() => ({}));
  if (!r?.ok) return { ok: false, msg: out?.error || "No se pudieron guardar las claves" };
  // Si el servidor descartó las claves (hoy solo las acepta en locales con plan Premium), no quedan guardadas.
  if (!out?.toteatApiToken) return { ok: false, msg: "Las claves no se guardaron: hoy solo se pueden cargar desde aquí en locales con plan Premium. Escríbenos y las cargamos por ti." };
  const s = await fetch("/api/admin/toteat/sync-now", { method: "POST", headers: J, body: JSON.stringify({ restaurantId: rid }) }).catch(() => null);
  const sd = await s?.json().catch(() => null);
  return { ok: true, msg: "Claves guardadas", sync: !!s?.ok && !sd?.error };
}

function CambiarClaves({ rid, info, onClose, avisar, recargar }: { rid: string; info: Info; onClose: () => void; avisar: (s: string) => void; recargar: () => Promise<void> }) {
  const [f, setF] = useState({ xir: info.ventas?.xir || "", xil: info.ventas?.xil || "", xiu: info.ventas?.xiu || "", token: "" });
  const [err, setErr] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  async function guardar() {
    setErr(null);
    if (!f.xir.trim() || !f.xil.trim() || !f.xiu.trim() || !f.token.trim()) return setErr("Completa los 4 campos");
    setGuardando(true);
    const r = await guardarClaves(rid, f);
    setGuardando(false);
    if (!r.ok) return setErr(r.msg);
    avisar(r.sync ? "Claves guardadas. Ya trajimos tus ventas de Toteat" : "Claves guardadas, pero Toteat no respondió. Revisa que estén bien");
    await recargar(); onClose();
  }
  const campo = (k: keyof typeof f, l: string, pw = false) => <div key={k}><span className="tt-lb">{l}</span><input className="tt-in mono" type={pw ? "password" : "text"} value={f[k]} placeholder={pw ? "••••" : "Ej: 1234"} onChange={(e) => setF({ ...f, [k]: e.target.value })} aria-label={l} /></div>;
  return (
    <Modal title="Cambiar claves de Toteat" onClose={onClose}>
      <div className="tt-g2">{campo("xir", "Restaurant ID (xir)")}{campo("xil", "Local ID (xil)")}{campo("xiu", "User ID (xiu)")}{campo("token", "API Token", true)}</div>
      <p className="tt-note" style={{ margin: "12px 0" }}>Al guardar, traemos tus ventas de Toteat para comprobar que las claves funcionan.{info.envio ? " Las claves con que se envían los pedidos online las cambia el equipo de QuieroComer; escríbenos si también cambiaron." : ""}</p>
      {err && <p className="q-err">{err}</p>}
      <div className="tt-ma"><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" disabled={guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar"}</Btn></div>
    </Modal>
  );
}

// ───────────────────────── Productos ─────────────────────────
function Productos({ rid, info, avisar, recargar }: { rid: string; info: Info; avisar: (s: string) => void; recargar: () => void }) {
  const [st, setSt] = useState<Status | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState("");
  const [elegir, setElegir] = useState<Unmapped | null>(null);
  const [wz, setWz] = useState<WizardItem[] | null>(null);

  const cargar = useCallback(() => {
    fetch(`/api/admin/dishes/toteat-status?restaurantId=${rid}`).then((r) => r.json()).then((d) => { if (d?.error) setErr(d.error); else { setSt(d); setErr(null); } }).catch(() => setErr("No pudimos cargar tus productos"));
  }, [rid]);
  useEffect(() => { cargar(); }, [cargar]);
  const refrescar = () => { cargar(); recargar(); };

  async function mapear(dishId: string, toteatProductId: string, nombre: string) {
    setOcupado(dishId);
    const r = await fetch(`/api/admin/dishes/${dishId}/map-toteat`, { method: "PATCH", headers: J, body: JSON.stringify({ toteatProductId }) }).catch(() => null);
    setOcupado("");
    if (r?.ok) { avisar(`«${nombre}» quedó conectado con Toteat`); setElegir(null); refrescar(); } else avisar("No se pudo conectar");
  }
  async function porNombre() {
    setOcupado("auto");
    try {
      const [a, b] = await Promise.all([
        fetch("/api/admin/dishes/auto-map-toteat", { method: "POST", headers: J, body: JSON.stringify({ restaurantId: rid }) }).then((r) => r.json()),
        fetch("/api/admin/modifiers/auto-map-toteat", { method: "POST", headers: J, body: JSON.stringify({ restaurantId: rid }) }).then((r) => r.json()),
      ]);
      const p = a?.summary?.matched ?? 0, m = b?.summary?.matched ?? 0;
      avisar(p || m ? `Conectamos ${p} producto${p === 1 ? "" : "s"}${m ? ` y ${m} modificador${m === 1 ? "" : "es"}` : ""}` : "No encontramos más coincidencias por nombre");
      refrescar();
    } catch { avisar("No se pudo conectar por nombre"); }
    setOcupado("");
  }
  async function traerCarta() {
    setOcupado("import");
    try {
      const r = await fetch("/api/admin/toteat/import-preview", { method: "POST", headers: J, body: JSON.stringify({ restaurantId: rid }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "");
      setWz(d.items.map((i: WizardItem) => ({ ...i, chosen: i.action === "already-mapped" ? "skip" : i.action === "match-found" ? "map" : "create" })));
    } catch (e) { avisar((e as Error).message ? `Toteat no respondió: ${(e as Error).message}` : "No pudimos traer tu carta de Toteat"); }
    setOcupado("");
  }
  async function aplicar() {
    if (!wz) return;
    setOcupado("apply");
    try {
      const actions = wz.filter((i) => i.action !== "already-mapped").map((i) => ({
        toteatId: i.toteatId, action: i.chosen,
        dishId: i.chosen === "map" ? i.suggestedDishId : undefined,
        name: i.chosen === "create" ? i.toteatName : undefined,
        price: i.chosen === "create" ? i.toteatPrice : undefined,
        category: i.chosen === "create" ? i.toteatCategory : undefined,
      }));
      const r = await fetch("/api/admin/toteat/import-apply", { method: "POST", headers: J, body: JSON.stringify({ restaurantId: rid, actions }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "");
      await fetch("/api/admin/modifiers/auto-map-toteat", { method: "POST", headers: J, body: JSON.stringify({ restaurantId: rid }) }).catch(() => {});
      const s = d.summary;
      avisar(`Listo: ${s.mapped} conectados, ${s.created} creados y ${s.skipped} sin cambios`);
      setWz(null); refrescar();
    } catch (e) { avisar("No se pudo traer la carta" + ((e as Error).message ? `: ${(e as Error).message}` : "")); }
    setOcupado("");
  }

  const total = st?.summary.total ?? 0, conectados = st?.summary.mapped ?? 0;
  const mp = info.modificadores;
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 100);
  const lista = st?.unmapped || [];
  const nuevos = wz?.filter((i) => i.action !== "already-mapped") || [];

  return (
    <>
      {err && <p className="q-err">{err}</p>}
      <div className="tt-box" style={{ padding: 16 }}>
        <div className="tt-bh"><b>Productos conectados con Toteat</b><span>{st ? `${conectados} de ${total}` : "…"}</span></div>
        <div className="tt-bar"><i style={{ width: `${st ? pct(conectados, total) : 0}%`, background: conectados < total ? "var(--amber)" : "#16A34A" }} /></div>
        <div className="tt-bh"><b>Modificadores con precio</b><span>{mp.conCodigo} de {mp.conPrecio}</span></div>
        <div className="tt-bar"><i style={{ width: `${pct(mp.conCodigo, mp.conPrecio)}%`, background: mp.conCodigo < mp.conPrecio ? "var(--amber)" : "#16A34A" }} /></div>
        <div className="tt-btns">
          <Btn className="tt-sm" disabled={!!ocupado} onClick={porNombre}>{ocupado === "auto" ? "Conectando…" : "Conectar por nombre"}</Btn>
          <Btn className="tt-sm" disabled={!!ocupado} onClick={traerCarta}>{ocupado === "import" ? "Trayendo…" : "Traer la carta de Toteat"}</Btn>
          <Link href="/panel/menus" className="q-btn q-ghost tt-sm">Ver en Mi carta</Link>
        </div>
      </div>
      {!st ? (!err && <p className="q-lead">Cargando productos…</p>) : lista.length ? (
        <>
          <div className="ig-eb" style={{ marginTop: 20 }}>Sin código Toteat ({lista.length})</div>
          <div className="tt-box" style={{ padding: "4px 16px" }}>
            {lista.map((u) => (
              <div key={u.id} className="tt-mr">
                <div><b>{u.name}</b><small>{u.category || "Sin categoría"}</small></div>
                {u.suggestion && <div className="tt-sug"><small>¿Es «{u.suggestion.name}» <span style={{ fontFamily: "var(--mono)" }}>{u.suggestion.toteatProductId}</span>?</small><Btn kind="pri" className="tt-sm" disabled={ocupado === u.id} onClick={() => mapear(u.id, u.suggestion!.toteatProductId, u.name)}>Sí, conectar</Btn></div>}
                <Btn className="tt-sm" onClick={() => setElegir(u)}>{u.suggestion ? "Otro" : "Elegir producto"}</Btn>
              </div>
            ))}
          </div>
          <p className="tt-note">Los productos sin código no se pueden enviar a Toteat. Los modificadores con precio sin código llegan sin su detalle.</p>
        </>
      ) : (
        <p className="tt-note" style={{ marginTop: 12 }}>{mp.conCodigo < mp.conPrecio ? "✓ Todos tus productos tienen código Toteat. A los modificadores con precio que faltan se les pone el código en Mi carta." : "✓ Todos tus productos y modificadores tienen código Toteat."}</p>
      )}
      <p className="tt-note">El código de cada producto y modificador también se edita en Mi carta.</p>

      <Elegir abierto={!!elegir} plato={elegir} catalogo={st?.catalog || []} ocupado={!!ocupado} onClose={() => setElegir(null)} onElegir={(id) => elegir && mapear(elegir.id, id, elegir.name)} />
      <Panel open={!!wz} onClose={() => setWz(null)} title="Traer la carta de Toteat" footer={<><Btn onClick={() => setWz(null)}>Cancelar</Btn><Btn kind="pri" disabled={ocupado === "apply" || !nuevos.length} onClick={aplicar}>{ocupado === "apply" ? "Guardando…" : "Aplicar"}</Btn></>}>
        <p className="tt-note" style={{ margin: "12px 0" }}>Estos son los productos de tu carta de Toteat. Elige qué hacer con cada uno: conectarlo con un producto que ya tienes, crearlo en tu carta o dejarlo como está.</p>
        {!nuevos.length ? <p className="q-lead">Tu carta ya está al día con Toteat ✓</p> : nuevos.map((i, n) => (
          <div key={i.toteatId} className="tt-wz">
            <div><b>{i.toteatName}</b><small>{i.toteatCategory || "Sin categoría"} · ${Math.round(i.toteatPrice || 0).toLocaleString("es-CL")}{i.suggestedDishName ? ` · se parece a «${i.suggestedDishName}»` : ""}</small></div>
            <select value={i.chosen} aria-label={`Qué hacer con ${i.toteatName}`} onChange={(e) => setWz((w) => w!.map((x) => (x.toteatId === i.toteatId ? { ...x, chosen: e.target.value as WizardItem["chosen"] } : x)))} data-n={n}>
              {i.suggestedDishId && <option value="map">Conectar</option>}
              <option value="create">Crear en mi carta</option>
              <option value="skip">No hacer nada</option>
            </select>
          </div>
        ))}
      </Panel>
    </>
  );
}

function Elegir({ abierto, plato, catalogo, ocupado, onClose, onElegir }: { abierto: boolean; plato: Unmapped | null; catalogo: Status["catalog"]; ocupado: boolean; onClose: () => void; onElegir: (id: string) => void }) {
  const [q, setQ] = useState("");
  useEffect(() => { setQ(""); }, [plato?.id]);
  const n = q.trim().toLowerCase();
  const L = useMemo(() => catalogo.filter((c) => !n || c.name.toLowerCase().includes(n) || c.toteatProductId.toLowerCase().includes(n)).slice(0, 80), [catalogo, n]);
  return (
    <Panel open={abierto} onClose={onClose} title={plato ? `Conectar «${plato.name}»` : ""}>
      <div className="q-f" style={{ marginTop: 12 }}><label>Busca el producto en tu carta de Toteat</label><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre o código" autoFocus /></div>
      {!catalogo.length ? <p className="q-lead">Todavía no tenemos tu carta de Toteat. Se arma con tus ventas: revisa tus claves en Conexión.</p>
        : L.length ? L.map((c) => <button key={c.toteatProductId} type="button" className="tt-cat" disabled={ocupado} onClick={() => onElegir(c.toteatProductId)}><b>{c.name}</b><small>{c.toteatProductId}{c.hierarchyName ? ` · ${c.hierarchyName}` : ""}</small></button>)
          : <p className="q-lead">No encontramos productos con ese nombre.</p>}
    </Panel>
  );
}

// ───────────────────────── Mesas ─────────────────────────
function Mesas({ rid, map, setMap, avisar }: { rid: string; map: Record<string, string> | null; setMap: (m: Record<string, string>) => void; avisar: (s: string) => void }) {
  const [filas, setFilas] = useState<[string, string][]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    if (!map) return;
    const f = Object.entries(map).sort((a, b) => Number(a[0]) - Number(b[0]));
    setFilas(f.length ? f : [["", ""]]);
  }, [map]);
  const set = (i: number, k: 0 | 1, v: string) => setFilas((f) => f.map((x, j) => (j === i ? (k === 0 ? [v, x[1]] : [x[0], v]) : x)));

  async function guardar() {
    setErr(null);
    const llenas = filas.filter(([a, b]) => a.trim() || b.trim());
    if (llenas.some(([a]) => !/^\d+$/.test(a.trim()))) return setErr("El número en Toteat debe ser solo números (por ejemplo, 10).");
    if (llenas.some(([, b]) => !b.trim())) return setErr("Ponle un nombre a cada mesa, o quítala.");
    const nums = llenas.map(([a]) => a.trim());
    if (new Set(nums).size !== nums.length) return setErr("Hay números de mesa repetidos.");
    const m: Record<string, string> = {};
    for (const [a, b] of llenas) m[a.trim()] = b.trim().slice(0, 40);
    setGuardando(true);
    // Mismo payload que PosConfigToteatPanel: { restaurantId, config: { toteatTableMap } }.
    const r = await fetch("/api/panel/ecommerce/pos-orders/settings", { method: "PUT", headers: J, body: JSON.stringify({ restaurantId: rid, config: { toteatTableMap: m } }) }).catch(() => null);
    setGuardando(false);
    if (!r?.ok) { const d = await r?.json().catch(() => ({})); return setErr(d?.error || "No se pudo guardar"); }
    setMap(m);
    const n = Object.keys(m).length;
    avisar(n ? `Guardado · ${n} ${n === 1 ? "mesa" : "mesas"}` : "Guardado");
  }

  return (
    <div className="tt-box tt-card" style={{ maxWidth: 560 }}>
      <h3>Nombres de las mesas</h3>
      <p>Toteat manda cada mesa con un número. Aquí le pones el nombre que usas en tu local.</p>
      {!map ? <p className="q-lead">Cargando…</p> : (
        <>
          <div className="tt-mh"><span>Número en Toteat</span><span>Nombre en tu tablero</span><span /></div>
          {filas.map(([a, b], i) => (
            <div key={i} className="tt-mrow">
              <input className="tt-in mono" inputMode="numeric" value={a} placeholder="10" onChange={(e) => set(i, 0, e.target.value)} aria-label={`Número en Toteat, fila ${i + 1}`} />
              <input className="tt-in" value={b} placeholder="S-1" maxLength={40} onChange={(e) => set(i, 1, e.target.value)} aria-label={`Nombre en tu tablero, fila ${i + 1}`} />
              <button type="button" className="tt-x" aria-label="Quitar" onClick={() => setFilas((f) => (f.length > 1 ? f.filter((_, j) => j !== i) : [["", ""]]))}><X /></button>
            </div>
          ))}
          <button type="button" className="tt-add" onClick={() => setFilas((f) => [...f, ["", ""]])}><Plus />Agregar mesa</button>
          <p className="tt-note">Las mesas que no estén en la lista se ven como «Mesa número». El cambio aplica a los pedidos nuevos que lleguen de Toteat.</p>
          {err && <p className="q-err" style={{ marginTop: 10 }}>{err}</p>}
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 10 }}><Btn kind="pri" className="tt-sm" disabled={guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar"}</Btn></div>
        </>
      )}
    </div>
  );
}

// ───────────────────────── Registro ─────────────────────────
function Registro({ rid, soloErr, periodo, cambiar }: { rid: string; soloErr: boolean; periodo: string; cambiar: (p: Record<string, string | null>) => void }) {
  const [L, setL] = useState<Reg[] | null>(null);
  useEffect(() => {
    setL(null);
    const q = new URLSearchParams({ restaurantId: rid, registro: "1", periodo, ...(soloErr ? { solo: "errores" } : {}) });
    fetch(`/api/panel/integraciones?${q}`).then((r) => (r.ok ? r.json() : null)).then((d) => setL(d?.registro || [])).catch(() => setL([]));
  }, [rid, soloErr, periodo]);
  const dias = periodo === "7-dias";
  return (
    <>
      <div className="tt-box tt-fbar">
        <span className="tt-fp tt-a"><Clock />{dias ? "Últimos 7 días" : "Hoy"} ▾
          <select value={periodo} aria-label="Período" onChange={(e) => cambiar({ periodo: e.target.value === "hoy" ? null : e.target.value })}><option value="hoy">Hoy</option><option value="7-dias">Últimos 7 días</option></select>
        </span>
        <button type="button" className={`tt-fp${soloErr ? " tt-a" : ""}`} aria-pressed={soloErr} onClick={() => cambiar({ solo: soloErr ? null : "errores" })}>{soloErr ? "✓ " : ""}Solo errores</button>
      </div>
      <div className="tt-box" style={{ padding: "4px 16px" }}>
        {!L ? <p className="q-lead" style={{ padding: "12px 0" }}>Cargando…</p> : !L.length ? <p className="q-lead" style={{ padding: "12px 0" }}>{soloErr ? "Sin errores en este período ✓" : "No hubo movimientos en este período."}</p> : L.map((r, i) => (
          <div key={i} className="tt-lg">
            <span className="tt-lh">{dias && !esHoy(r.at) ? `${dia(r.at)} ${hora(r.at)}` : hora(r.at)}</span>
            <span className={`tt-ld ${r.dir}`}>{r.dir === "in" ? "↓ Recibido" : "↑ Enviado"}</span>
            <span style={{ flex: 1, minWidth: 0 }}>{r.detalle}</span>
            <span className={`ig-pp ${r.estado === "ok" ? "ok" : "err"}`}>{r.estado === "ok" ? "Ok" : "Error"}</span>
          </div>
        ))}
      </div>
      <p className="tt-note">Aquí ves cada pedido que entra o sale de Toteat. Si algo no llega, empieza por aquí.</p>
    </>
  );
}

// ───────────────────────── Sin conectar ─────────────────────────
function Conectar({ rid, nombreLocal, avisar, listo }: { rid: string; nombreLocal: string; avisar: (s: string) => void; listo: () => Promise<void> }) {
  const [f, setF] = useState({ xir: "", xil: "", xiu: "", token: "" });
  const [err, setErr] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [correo, setCorreo] = useState(false);
  async function conectar() {
    setErr(null);
    if (!f.xir.trim() || !f.xil.trim() || !f.xiu.trim() || !f.token.trim()) return setErr("Completa los 4 campos");
    setGuardando(true);
    const r = await guardarClaves(rid, f);
    setGuardando(false);
    if (!r.ok) return setErr(r.msg);
    avisar("Conectado. Ahora copia la dirección en Toteat");
    await listo();
  }
  async function soloRecibir() {
    const r = await fetch("/api/panel/ecommerce/pos-orders/config", { method: "POST", headers: J, body: JSON.stringify({ restaurantId: rid }) }).catch(() => null);
    if (!r?.ok) return avisar("No se pudo generar la dirección");
    avisar("Listo. Ahora copia la dirección en Toteat");
    await listo();
  }
  const local = nombreLocal || "[NOMBRE DEL RESTAURANTE]";
  // Mismo texto que ToteatMappingPanel.
  const cuerpo = `Hola,\n\nSoy el administrador del local ${local} (RUT [REEMPLAZAR CON RUT DE LA EMPRESA]) y necesito las credenciales de API de mi cuenta:\n\n- Restaurant ID (xir)\n- Local ID (xil)\n- User ID (xiu)\n- API Token (xapitoken)\n\nQuedo atento. Gracias.`;
  const campo = (k: keyof typeof f, l: string, pw = false) => <div key={k}><span className="tt-lb">{l}</span><input className="tt-in mono" type={pw ? "password" : "text"} value={f[k]} placeholder={pw ? "••••" : "Ej: 1234"} onChange={(e) => setF({ ...f, [k]: e.target.value })} aria-label={l} /></div>;
  return (
    <div className="tt-box tt-set">
      <h3>Conéctalo en 3 pasos</h3>
      <div className="tt-st"><span className="tt-sn">1</span><div><b>Pide tus claves a Toteat</b><small>Restaurant ID, Local ID, User ID y API Token. <button type="button" className="ig-lnk" onClick={() => setCorreo(true)}>Te ayudamos a pedirlas →</button></small></div></div>
      <div className="tt-st"><span className="tt-sn">2</span><div><b>Pégalas aquí</b><div className="tt-g2">{campo("xir", "Restaurant ID (xir)")}{campo("xil", "Local ID (xil)")}{campo("xiu", "User ID (xiu)")}{campo("token", "API Token", true)}</div></div></div>
      <div className="tt-st"><span className="tt-sn">3</span><div><b>Copia la dirección en Toteat</b><small>Para que los pedidos de Toteat lleguen a tu tablero. Te la mostramos al guardar.</small></div></div>
      {err && <p className="q-err" style={{ marginTop: 8 }}>{err}</p>}
      <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", marginTop: 8 }}>
        <Btn kind="pri" disabled={guardando} onClick={conectar}>{guardando ? "Conectando…" : "Guardar y conectar"}</Btn>
        <button type="button" className="tt-lnkb" onClick={soloRecibir}>Solo quiero recibir los pedidos de Toteat</button>
      </div>
      {correo && (
        <Modal title="Pedir tus claves a Toteat" onClose={() => setCorreo(false)}>
          <p>Envía este mensaje a <b>clientes@toteat.com</b>:</p>
          <pre>{cuerpo}</pre>
          <div className="tt-ma">
            <a className="q-btn q-ghost" href={`mailto:clientes@toteat.com?subject=${encodeURIComponent("Solicitud de credenciales API")}&body=${encodeURIComponent(cuerpo)}`}>Abrir mi correo</a>
            <Btn kind="pri" onClick={() => copiar(cuerpo, avisar, "Texto copiado")}>Copiar texto</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}

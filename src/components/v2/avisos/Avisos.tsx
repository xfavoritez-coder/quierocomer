"use client";
// Notificaciones del panel (dueño, dic 2026). Los avisos se calculan en /api/panel/notificaciones (src/lib/notificaciones.ts).
// Leído: apenas alguien abre la campana o la página, todo lo que se mostró queda leído para todo el local
// (haya hecho clic o no). Al abrir se ve resaltado lo nuevo; al cerrar y volver a abrir ya aparece como leído.
// Sin filtros ni etiquetas: los avisos simplemente llegan (dueño, dic 2026).
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Bell, CheckCheck, Settings, X } from "lucide-react";

export type AvisoUI = { id: string; nivel: "urgente" | "aviso" | "info"; icono: string; titulo: string; cuerpo: string; href?: string; cta?: string; at: string; restaurantId: string; leido: boolean; estrellas?: number };
export type Conteo = Record<string, { n: number; urgente: boolean }>;

const hace = (iso: string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "recién";
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  if (d === 1) return "ayer";
  if (d < 7) return `hace ${d} días`;
  return new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" }).replace(".", "");
};

/** Última lista que trajo el conteo, por vista: la campana la muestra al instante mientras trae la fresca. */
const ultima = new Map<string, AvisoUI[]>();

/** Conteo de avisos sin leer por sucursal (selector y campana). Se refresca cada 2 min y al marcar leídos. */
export function useConteo(ids: string[], activo = true) {
  const key = ids.slice(0, 30).join(",");
  const [conteo, setConteo] = useState<Conteo | null>(null);
  const cargar = useCallback(() => {
    if (!key) return;
    fetch(`/api/panel/notificaciones?ids=${encodeURIComponent(key)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).then((d) => {
        if (d?.porLocal) setConteo(d.porLocal);
        if (Array.isArray(d?.items)) ultima.set(key, d.items as AvisoUI[]);
      }).catch(() => {});
  }, [key]);
  useEffect(() => {
    if (!activo) return;
    // La primera carga espera un poco: así la página trae sus propios datos primero (dueño, dic 2026: con varias
    // sucursales la campana competía con Mi suscripción y la página tardaba).
    const t0 = setTimeout(cargar, 2500);
    const iv = setInterval(cargar, 120_000);
    // Al marcar leídas: el número baja al tiro (sin esperar al servidor) y después se confirma con el conteo real.
    const re = (e: Event) => {
      const leidos = (e as CustomEvent<{ ids?: string[] }>).detail?.ids;
      if (leidos?.length) setConteo((c) => (c ? Object.fromEntries(Object.entries(c).map(([k, v]) => [k, leidos.includes(k) ? { n: 0, urgente: false } : v])) : c));
      cargar();
    };
    window.addEventListener("qc:avisos-leidos", re);
    return () => { clearTimeout(t0); clearInterval(iv); window.removeEventListener("qc:avisos-leidos", re); };
  }, [cargar, activo]);
  return conteo;
}

/** Marca como leídas todas las notificaciones de esas sucursales y avisa a la campana y al selector. */
export function marcarTodas(ids: string[]): Promise<boolean> {
  return fetch("/api/panel/notificaciones", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ todos: true, ids }) })
    .then((r) => { if (r.ok) window.dispatchEvent(new CustomEvent("qc:avisos-leidos", { detail: { ids } })); return r.ok; })
    .catch(() => false);
}

/** Carga la lista y marca como leído todo lo que se mostró. Devuelve la lista tal como estaba al abrir (con lo nuevo resaltado). */
export function useLista(ids: string[], abierto: boolean) {
  const key = ids.slice(0, 30).join(",");
  const [items, setItems] = useState<AvisoUI[] | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (!abierto || !key) return;
    let vivo = true;
    setErr(false);
    // Lo marcado como leído se manda una sola vez por apertura.
    let marcado = false;
    // Al abrir: TODO lo de estas sucursales queda leído (se haya mostrado o no, con clic o sin clic).
    const mostrar = (its: AvisoUI[]) => {
      setItems(its);
      if (marcado) return;
      marcado = true;
      marcarTodas(ids.slice(0, 30));
    };
    const previa = ultima.get(key);
    if (previa) mostrar(previa); else setItems(null);
    const ctl = new AbortController();
    const corte = setTimeout(() => ctl.abort(), 25_000);
    fetch(`/api/panel/notificaciones?ids=${encodeURIComponent(key)}&lista=1`, { cache: "no-store", signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => {
        if (!vivo) return;
        const its = (d.items || []) as AvisoUI[];
        ultima.set(key, its);
        // Con la lista previa ya en pantalla, lo nuevo se suma sin perder el resaltado de lo que estaba sin leer.
        if (previa) { const nuevos = new Set(previa.filter((a) => !a.leido).map((a) => a.id)); mostrar(its.map((a) => (nuevos.has(a.id) ? { ...a, leido: false } : a))); }
        else mostrar(its);
      }).catch(() => { if (vivo && !previa) setErr(true); })
      .finally(() => clearTimeout(corte));
    return () => { vivo = false; clearTimeout(corte); ctl.abort(); };
  }, [abierto, key]);
  return { items, err };
}

export function ListaAvisos({ items, err, nombres, max }: { items: AvisoUI[] | null; err: boolean; nombres?: Record<string, string>; max?: number }) {
  if (err) return <p className="qa-vacio">No pudimos cargar tus notificaciones. Intenta de nuevo en un rato.</p>;
  if (!items) return <div className="qa-sk">{[0, 1, 2].map((i) => <div key={i}><i /><span><b /><b /></span></div>)}</div>;
  if (!items.length) return <div className="qa-vacio"><span>🔔</span><b>Todo tranquilo por aquí</b>Cuando pase algo importante en tu local, te avisamos aquí.</div>;
  return (
    <ul className="qa-l">
      {(max ? items.slice(0, max) : items).map((a) => (
        <li key={`${a.restaurantId}:${a.id}`} className={`qa-i${a.leido ? "" : " nuevo"}${a.nivel === "urgente" ? " urg" : ""}`}>
          <span className={`qa-ic ${a.nivel}`} aria-hidden>{a.icono}</span>
          <div className="qa-tx">
            <div className="qa-h"><b>{a.titulo}</b><time>{hace(a.at)}{!a.leido && <i className="qa-dot" aria-label="Nueva" />}</time></div>
            {a.estrellas != null && <Estrellas v={a.estrellas} />}
            <p>{a.cuerpo}</p>
            <div className="qa-f">
              {a.href && <a href={a.href}>{a.cta || "Ver"} <ArrowRight /></a>}
              {nombres?.[a.restaurantId] && <small>{nombres[a.restaurantId]}</small>}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Nota de una valoración en estrellas (relleno parcial para promedios como 4,5). */
function Estrellas({ v }: { v: number }) {
  const n = Math.max(0, Math.min(5, v));
  return <span className="qa-st" aria-label={`${n.toFixed(1).replace(".", ",")} de 5 estrellas`}>
    <span className="qa-st-b" aria-hidden>★★★★★<span className="qa-st-f" style={{ width: `${(n / 5) * 100}%` }}>★★★★★</span></span>
    <b>{n.toFixed(1).replace(".", ",")}</b>
  </span>;
}


/** «Marcar todas como leídas». */
export function BotonLeidas({ ids, onListo }: { ids: string[]; onListo?: () => void }) {
  const [st, setSt] = useState<"" | "busy" | "ok">("");
  return (
    <button type="button" className="qa-mt" disabled={st === "busy"} onClick={async () => { setSt("busy"); const ok = await marcarTodas(ids.slice(0, 30)); setSt(ok ? "ok" : ""); if (ok) onListo?.(); }}>
      <CheckCheck />{st === "ok" ? "Todas leídas" : "Marcar todas como leídas"}
    </button>
  );
}

export function Campana({ ids, nombres, base, modo }: { ids: string[]; nombres?: Record<string, string>; base: string; modo: "escritorio" | "celular" }) {
  const conteo = useConteo(ids);
  const n = conteo ? ids.reduce((s, id) => s + (conteo[id]?.n || 0), 0) : 0;
  const urg = !!conteo && ids.some((id) => conteo[id]?.urgente);
  const [abierto, setAbierto] = useState(false);
  const { items, err } = useLista(ids, abierto);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!abierto) return;
    // En celular la lista va en un portal (fuera de `ref`) y tapa toda la pantalla: no hay «afuera» donde tocar.
    const fuera = (e: MouseEvent) => { if (modo !== "celular" && ref.current && !ref.current.contains(e.target as Node)) setAbierto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAbierto(false); };
    document.addEventListener("mousedown", fuera); document.addEventListener("keydown", esc);
    // En celular la lista tapa la pantalla: el fondo no se mueve mientras está abierta.
    const prev = modo === "celular" ? document.body.style.overflow : null;
    if (prev !== null) document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("mousedown", fuera); document.removeEventListener("keydown", esc); if (prev !== null) document.body.style.overflow = prev; };
  }, [abierto, modo]);
  const badge = n > 0 && <em className={`qa-bd${urg ? " r" : ""}`}>{n > 99 ? "99+" : n}</em>;
  const etiqueta = n ? `Notificaciones: ${n} sin leer` : "Notificaciones";
  // Celular (dueño, dic 2026): antes era un link a /panel/avisos que recargaba toda la página (salía «Cargando»).
  // Ahora abre la lista a pantalla completa sin salir de la página, igual de rápido que el panel de escritorio.
  if (modo === "celular") return (
    <div className="qa-w" ref={ref}>
      <button type="button" className={`qa-bell${abierto ? " on" : ""}`} onClick={() => setAbierto(true)} aria-label={etiqueta} aria-expanded={abierto}><Bell />{badge}</button>
      {/* Portal al body: la barra de arriba tiene backdrop-filter y encerraría al panel fijo dentro de sus 53px. */}
      {abierto && createPortal(
        <div className="qa-sheet" role="dialog" aria-modal="true" aria-label="Notificaciones">
          <div className="qa-sh-h">
            <button type="button" className="qa-sh-x" onClick={() => setAbierto(false)} aria-label="Cerrar"><X /></button>
            <b>Notificaciones</b>
            <a href={`${base}/notificaciones`} className="qa-sh-cfg" aria-label="Configurar"><Settings /></a>
          </div>
          <div className="qa-sh-l"><BotonLeidas ids={ids} /></div>
          <div className="qa-sc"><ListaAvisos items={items} err={err} nombres={ids.length > 1 ? nombres : undefined} /></div>
        </div>, document.body)}
    </div>
  );
  return (
    <div className="qa-w" ref={ref}>
      <button type="button" className={`qa-bell${abierto ? " on" : ""}`} onClick={() => setAbierto((o) => !o)} aria-label={etiqueta} aria-expanded={abierto} title="Notificaciones"><Bell />{badge}</button>
      {abierto && (
        <div className="qa-pop" role="dialog" aria-label="Notificaciones">
          <div className="qa-ph"><b>Notificaciones</b><span className="qa-ph-a"><BotonLeidas ids={ids} />
            <a href={`${base}/notificaciones`} title="Configurar avisos por correo y en este dispositivo" aria-label="Configurar"><Settings /></a></span></div>
          <div className="qa-sc"><ListaAvisos items={items} err={err} nombres={ids.length > 1 ? nombres : undefined} max={12} /></div>
          <a className="qa-all" href={`${base}/avisos`}>Ver todas las notificaciones <ArrowRight /></a>
        </div>
      )}
    </div>
  );
}

export const AVISOS_CSS = `
.qa-w{position:relative}
.qa-bell{position:relative;width:34px;height:34px;border-radius:10px;border:0;background:transparent;color:#57534E;display:inline-grid;place-items:center;cursor:pointer;text-decoration:none;flex:none}
.qa-bell:hover,.qa-bell.on{background:#F3F1EC}.qa-bell svg{width:19px;height:19px}
.qa-bd{position:absolute;top:-3px;right:-4px;font-style:normal;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:#DC2626;color:#fff;font-size:10.5px;font-weight:800;display:grid;place-items:center;border:2px solid #fff;line-height:1}
.qa-bd.r{background:#DC2626}
.qa-pop{position:fixed;z-index:80;top:12px;left:calc(var(--v2-sw,264px) + 10px);width:400px;max-width:calc(100vw - 24px);max-height:calc(100vh - 24px);display:flex;flex-direction:column;background:#fff;border-radius:18px;box-shadow:0 0 0 1px #ECE8E1,0 24px 60px -18px rgba(41,37,36,.35);overflow:hidden;animation:qaIn .16s ease-out}
@keyframes qaIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
.qa-ph{display:flex;align-items:center;justify-content:space-between;padding:16px 18px 12px;border-bottom:1px solid #F0ECE6}.qa-ph b{font-size:15.5px;color:#292524}
.qa-ph-a{display:flex;align-items:center;gap:4px}
.qa-mt{display:inline-flex;align-items:center;gap:5px;border:0;background:none;padding:6px 8px;border-radius:9px;font:600 12.5px inherit;color:#B45309;cursor:pointer;white-space:nowrap}.qa-mt:hover{background:#FFF7E0}.qa-mt:disabled{opacity:.6;cursor:wait}.qa-mt svg{width:15px;height:15px}
.qa-ph a{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;color:#78716C}.qa-ph a:hover{background:#F3F1EC;color:#57534E}.qa-ph svg{width:16px;height:16px}
.qa-sc{overflow-y:auto;flex:1}
.qa-sheet{position:fixed;inset:0;z-index:120;background:#fff;font-family:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;font-size:14px;color:#292524;display:flex;flex-direction:column;animation:qaUp .18s ease-out;padding-bottom:env(safe-area-inset-bottom)}
@keyframes qaUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
.qa-sh-h{display:grid;grid-template-columns:40px 1fr 40px;align-items:center;padding:calc(10px + env(safe-area-inset-top)) 10px 8px;border-bottom:1px solid #F0ECE6}
.qa-sh-h b{text-align:center;font-size:16px;color:#292524}
.qa-sh-x,.qa-sh-cfg{width:40px;height:40px;border:0;background:none;border-radius:11px;display:grid;place-items:center;color:#57534E;cursor:pointer}
.qa-sh-x:active,.qa-sh-cfg:active{background:#F3F1EC}.qa-sh-x svg{width:21px;height:21px}.qa-sh-cfg svg{width:18px;height:18px}
.qa-sh-l{display:flex;justify-content:flex-end;padding:6px 10px;border-bottom:1px solid #F5F2EC}
.qa-sheet .qa-sc{-webkit-overflow-scrolling:touch;overscroll-behavior:contain}.qa-sheet .qa-i{padding:14px 16px}
.qa-all{display:flex;align-items:center;justify-content:center;gap:6px;padding:13px;border-top:1px solid #F0ECE6;font-size:13.5px;font-weight:700;color:#57534E;text-decoration:none}.qa-all:hover{background:#FAF8F5}.qa-all svg{width:15px;height:15px}
.qa-l{list-style:none;margin:0;padding:0}
.qa-i{display:grid;grid-template-columns:36px minmax(0,1fr);gap:12px;padding:14px 18px;border-top:1px solid #F3F0EA}.qa-i:first-child{border-top:0}
.qa-i.nuevo{background:#FFFCF3}.qa-i.nuevo.urg{background:#FFF8F7}
.qa-ic{width:36px;height:36px;border-radius:11px;display:grid;place-items:center;font-size:17px;background:#F5F3EF}
.qa-ic.urgente{background:#FEE2E2}.qa-ic.aviso{background:#FFF1D6}.qa-ic.info{background:#F5F3EF}
.qa-tx{min-width:0}
.qa-h{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.qa-h b{font-size:13.8px;line-height:1.35;color:#292524;font-weight:700}
.qa-h time{flex:none;display:inline-flex;align-items:center;gap:6px;font-size:11.5px;color:#A8A29E;white-space:nowrap;margin-top:1px}
.qa-st{display:inline-flex;align-items:center;gap:6px;margin:3px 0 1px}.qa-st-b{position:relative;display:inline-block;font-size:14px;letter-spacing:1px;line-height:1;color:#E7E5E4}.qa-st-f{position:absolute;left:0;top:0;overflow:hidden;white-space:nowrap;color:#FEAC01}.qa-st b{font-size:12.5px;font-weight:700;color:#57534E}
.qa-dot{width:8px;height:8px;border-radius:50%;background:#FEAC01;display:inline-block}.qa-i.urg .qa-dot{background:#DC2626}
.qa-i p{margin:3px 0 0;font-size:13px;line-height:1.45;color:#78716C;overflow-wrap:anywhere}
.qa-f{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:7px}.qa-f:empty{display:none}
.qa-f a{display:inline-flex;align-items:center;gap:4px;font-size:13px;font-weight:700;color:#A86E00;text-decoration:none}.qa-f a:hover{text-decoration:underline}.qa-f a svg{width:14px;height:14px}
.qa-f small{font-size:11.5px;color:#A8A29E;margin-left:auto;text-align:right}
.qa-vacio{display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;padding:36px 24px;font-size:13px;color:#78716C;margin:0}.qa-vacio span{font-size:26px;margin-bottom:4px}.qa-vacio b{color:#57534E;font-size:14.5px}
.qa-sk>div{display:grid;grid-template-columns:36px 1fr;gap:12px;padding:14px 18px}.qa-sk i{width:36px;height:36px;border-radius:11px;background:#F3F1EC}.qa-sk span{display:flex;flex-direction:column;gap:8px;padding-top:3px}.qa-sk b{height:10px;border-radius:6px;background:#F3F1EC;width:80%}.qa-sk b+b{width:55%}
.qa-sk i,.qa-sk b{animation:qaPulse 1.2s ease-in-out infinite}@keyframes qaPulse{50%{opacity:.5}}
@media(max-width:860px){.qa-pop{left:12px;right:12px;width:auto;top:60px}}
`;

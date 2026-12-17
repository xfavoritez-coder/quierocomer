"use client";
// Tienda online › Navidad (dic 2026): página /navidad para que los clientes reserven su
// pedido de Navidad y lo paguen por adelantado. Aquí el local la enciende, elige qué
// productos entran (toda la carta o algunos), el plato estrella y los días.
// Datos: src/lib/ecommerce/navidad.ts (tabla NavidadConfig). Página: src/app/ecommerce/[slug]/navidad.
import { useEffect, useMemo, useState } from "react";
import { ExternalLink, Search, Check } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { PageHead, Btn, Switch, Seg, Toast, Girando, Pill, V2Styles } from "@/components/v2/ui";
import { NAVIDAD_DIAS_OPCIONES, normNombre, type NavidadConfig } from "@/lib/ecommerce/navidad-shared";

interface Prod { nombre: string; precio: number; foto: string | null; categoria: string; agotado: boolean }
interface Datos { config: NavidadConfig; productos: Prod[]; url: string; sucursales: number; marca: string | null; pagoOnline: boolean; tiendaActiva: boolean }

const clp = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");

export default function Navidad() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || "";
  const [d, setD] = useState<Datos | null>(null);
  const [cfg, setCfg] = useState<NavidadConfig | null>(null);
  const [q, setQ] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!rid) return;
    setD(null); setCfg(null); setError(false);
    fetch(`/api/panel/ecommerce/navidad?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((x: Datos) => { setD(x); setCfg(x.config); }).catch(() => setError(true));
  }, [rid]);

  function aviso(t: string) { setToast(t); setTimeout(() => setToast(null), 2200); }
  const set = (p: Partial<NavidadConfig>) => setCfg((c) => (c ? { ...c, ...p } : c));

  async function guardar() {
    if (!cfg) return;
    if (cfg.productos && cfg.productos.length === 0) { aviso("Elige al menos un producto"); return; }
    setGuardando(true);
    try {
      const r = await fetch("/api/panel/ecommerce/navidad", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, config: cfg }) });
      const x = await r.json();
      if (!r.ok) throw new Error(x.error || "Error");
      setCfg(x.config); setD((o) => (o ? { ...o, config: x.config } : o));
      aviso("Cambios guardados");
    } catch { aviso("No se pudo guardar. Intenta de nuevo."); } finally { setGuardando(false); }
  }

  const elegidos = useMemo(() => new Set((cfg?.productos ?? []).map(normNombre)), [cfg?.productos]);
  const filtrados = (d?.productos ?? []).filter((p) => !q.trim() || normNombre(p.nombre).includes(normNombre(q)) || normNombre(p.categoria).includes(normNombre(q)));
  const grupos = useMemo(() => {
    const m = new Map<string, Prod[]>();
    for (const p of filtrados) { const k = p.categoria || "Otros"; m.set(k, [...(m.get(k) ?? []), p]); }
    return [...m.entries()];
  }, [filtrados]);
  const opcionesEstrella = (d?.productos ?? []).filter((p) => !cfg?.productos || elegidos.has(normNombre(p.nombre)));
  const cambiado = !!d && !!cfg && JSON.stringify(d.config) !== JSON.stringify(cfg);

  function toggle(p: Prod) {
    if (!cfg) return;
    const lista = cfg.productos ?? [];
    const k = normNombre(p.nombre);
    set({ productos: elegidos.has(k) ? lista.filter((x) => normNombre(x) !== k) : [...lista, p.nombre] });
  }
  function toggleGrupo(ps: Prod[], todos: boolean) {
    if (!cfg) return;
    const lista = cfg.productos ?? [];
    const ks = new Set(ps.map((p) => normNombre(p.nombre)));
    set({ productos: todos ? lista.filter((x) => !ks.has(normNombre(x))) : [...lista.filter((x) => !ks.has(normNombre(x))), ...ps.map((p) => p.nombre)] });
  }

  return (
    <div className="q nvp">
      <V2Styles /><style>{CSS}</style>
      <PageHead title="Navidad" lead="Una página especial para que tus clientes reserven su pedido de Navidad y lo paguen por adelantado."
        actions={<>
          {d && cfg?.activa && <a className="q-btn q-ghost" href={d.url} target="_blank" rel="noreferrer"><ExternalLink /> Ver página</a>}
          {cfg && <Btn kind="pri" onClick={guardar} disabled={guardando || !cambiado}>{guardando ? "Guardando…" : "Guardar"}</Btn>}
        </>} />

      {error ? <div className="q-box"><p className="nvp-muted">No pudimos cargar la configuración. Recarga la página.</p></div>
      : !d || !cfg ? <Girando texto="Cargando…" /> : (
        <div className="nvp-col">
          {!d.pagoOnline && (
            <div className="nvp-alerta">Para recibir pedidos de Navidad necesitas un pago online (Webpay, Mercado Pago, Flow o TUU). Sin pago online la página no se muestra.</div>
          )}

          <div className="q-box">
            <Switch on={cfg.activa} onChange={(v) => set({ activa: v })} label="Página de Navidad encendida"
              hint={d.marca && d.sucursales > 1 ? `Es una sola página para las ${d.sucursales} sucursales de ${d.marca}. El cliente elige en cuál retira.` : "Tus clientes eligen día y hora, arman su pedido y pagan al tiro."} />
            <div className="nvp-link">
              <small>Dirección de la página</small>
              <a href={d.url} target="_blank" rel="noreferrer">{d.url.replace(/^https:\/\//, "")}</a>
            </div>
          </div>

          <div className="q-box">
            <h3 className="nvp-h">Días que se pueden reservar</h3>
            <p className="nvp-muted">Las horas salen solas según el horario de tu tienda. Si un día está cerrado, no aparece.</p>
            <div className="nvp-chips">
              {NAVIDAD_DIAS_OPCIONES.map((md) => {
                const on = cfg.dias.includes(md);
                const n = Number(md.slice(3));
                return <button type="button" key={md} className={`nvp-chip${on ? " on" : ""}`} onClick={() => set({ dias: on ? cfg.dias.filter((x) => x !== md) : [...cfg.dias, md].sort() })}>{n} dic{md === "12-24" ? " · Nochebuena" : md === "12-25" ? " · Navidad" : ""}</button>;
              })}
            </div>
          </div>

          <div className="q-box">
            <h3 className="nvp-h">Carta de Navidad</h3>
            <Seg value={cfg.productos ? "algunos" : "todos"} options={[["todos", "Toda la carta"], ["algunos", "Elegir productos"]]}
              onChange={(v) => set({ productos: v === "todos" ? null : (cfg.productos ?? []) })} />
            {cfg.productos && (
              <>
                <div className="nvp-bar">
                  <label className="nvp-buscar"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar producto" /></label>
                  <Pill tone="amber">{cfg.productos.length} elegidos</Pill>
                </div>
                <div className="nvp-lista">
                  {grupos.map(([cat, ps]) => {
                    const todos = ps.every((p) => elegidos.has(normNombre(p.nombre)));
                    return (
                      <div key={cat} className="nvp-grupo">
                        <div className="nvp-gh"><b>{cat}</b><button type="button" onClick={() => toggleGrupo(ps, todos)}>{todos ? "Quitar todos" : "Elegir todos"}</button></div>
                        {ps.map((p) => {
                          const on = elegidos.has(normNombre(p.nombre));
                          return (
                            <button type="button" key={p.nombre} className={`nvp-p${on ? " on" : ""}`} onClick={() => toggle(p)}>
                              <span className="nvp-ck">{on && <Check size={14} />}</span>
                              {p.foto ? <img src={p.foto} alt="" /> : <span className="nvp-ph" />}
                              <span className="nvp-pt"><b>{p.nombre}</b><small>{clp(p.precio)}{p.agotado ? " · agotado hoy" : ""}</small></span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                  {!grupos.length && <p className="nvp-muted">No hay productos que coincidan.</p>}
                </div>
              </>
            )}
          </div>

          <div className="q-box">
            <h3 className="nvp-h">Plato estrella</h3>
            <p className="nvp-muted">Sale grande al inicio, con la corona navideña. Si no eliges, mostramos tu producto destacado o el más contundente.</p>
            <select className="nvp-sel" value={cfg.estrella ?? ""} onChange={(e) => set({ estrella: e.target.value || null })}>
              <option value="">Automático</option>
              {opcionesEstrella.filter((p) => p.foto).map((p) => <option key={p.nombre} value={p.nombre}>{p.nombre}</option>)}
            </select>
          </div>

          <div className="q-box nvp-como">
            <h3 className="nvp-h">Cómo funciona</h3>
            <ol>
              <li>El cliente elige el día y la hora, arma su pedido y paga online.</li>
              <li>El pedido queda pagado y guardado como programado, con la nota «Pedido de Navidad».</li>
              <li>Ese día entra solo a tus pedidos, a la hora que corresponde según tu tiempo de preparación.</li>
            </ol>
          </div>
        </div>
      )}
      <Toast text={toast} />
    </div>
  );
}

const CSS = `
.nvp .nvp-col{display:grid;gap:14px;max-width:760px}
.nvp .nvp-h{font-size:15.5px;font-weight:700;margin:0 0 4px;color:var(--ink)}
.nvp .nvp-muted{font-size:13px;color:var(--mute);margin:0 0 12px}
.nvp .nvp-alerta{background:#FEF2F2;border:1px solid #FBD5D5;color:#991B1B;border-radius:12px;padding:12px 14px;font-size:13.5px}
.nvp .nvp-link{margin-top:12px;padding-top:12px;border-top:1px solid var(--pline,#EEE8DF);display:flex;flex-direction:column;gap:2px;min-width:0}
.nvp .nvp-link small{font-size:12px;color:var(--mute)}
.nvp .nvp-link a{font-size:14px;font-weight:600;color:#A86E00;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nvp .nvp-chips{display:flex;flex-wrap:wrap;gap:8px}
.nvp .nvp-chip{height:36px;padding:0 14px;border-radius:99px;border:1px solid var(--pline,#E5DFD5);background:#fff;font:inherit;font-size:13.5px;font-weight:600;color:var(--ink);cursor:pointer}
.nvp .nvp-chip.on{background:#FFF4D6;border-color:#F7DD9A;color:#A86E00}
.nvp .nvp-bar{display:flex;align-items:center;gap:10px;margin:14px 0 8px}
.nvp .nvp-buscar{flex:1;min-width:0;display:flex;align-items:center;gap:8px;height:40px;border:1px solid var(--pline,#E5DFD5);border-radius:10px;padding:0 12px;color:var(--mute);background:#fff}
.nvp .nvp-buscar input{border:0;outline:0;flex:1;min-width:0;font:inherit;font-size:14px;color:var(--ink);background:transparent;height:100%}
.nvp .nvp-lista{max-height:520px;overflow:auto;margin:0 -6px;padding:0 6px}
.nvp .nvp-grupo{margin-bottom:10px}
.nvp .nvp-gh{display:flex;justify-content:space-between;align-items:center;padding:8px 4px 4px;font-size:13px;color:var(--ink2,#57534E)}
.nvp .nvp-gh button{border:0;background:none;color:#A86E00;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
.nvp .nvp-p{display:flex;align-items:center;gap:10px;width:100%;padding:8px;border:0;background:transparent;border-radius:10px;text-align:left;cursor:pointer;font:inherit;color:var(--ink)}
.nvp .nvp-p:hover{background:#FAF7F2}
.nvp .nvp-ck{width:20px;height:20px;border-radius:6px;border:1.5px solid #D6CFC4;display:grid;place-items:center;flex:none;color:#fff}
.nvp .nvp-p.on .nvp-ck{background:#FEAC01;border-color:#FEAC01}
.nvp .nvp-p img,.nvp .nvp-ph{width:40px;height:40px;border-radius:8px;object-fit:cover;flex:none;background:#F3EFE8}
.nvp .nvp-pt{display:flex;flex-direction:column;min-width:0}
.nvp .nvp-pt b{font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nvp .nvp-pt small{font-size:12.5px;color:var(--mute)}
.nvp .nvp-sel{width:100%;height:42px;border:1px solid var(--pline,#E5DFD5);border-radius:10px;padding:0 10px;font:inherit;font-size:14px;background:#fff;color:var(--ink)}
.nvp .nvp-como ol{margin:6px 0 0;padding-left:18px;display:grid;gap:6px;font-size:13.5px;color:var(--ink2,#57534E)}
`;

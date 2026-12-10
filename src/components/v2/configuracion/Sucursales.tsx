"use client";
// Configuración › Sucursales y marcas v2 (004). Crear sucursales o marcas lo hace el superadmin.
// Dic 2026: aquí se editan los datos de la tienda online de cada sucursal que antes estaban en Tienda online ›
// Configuración › Web y marca (nombre de la sucursal, identificador de marca, sucursal oculta y quién prepara los
// pedidos). Son los mismos campos de ecommerceStoreConfig y se guardan con la misma API (/api/panel/ecommerce/settings);
// Restaurant.brandSlug (el de la columna) no se toca, igual que antes.
// Lee todo de la sesión (/api/panel/me ya trae nombre, sucursal, comuna, brandSlug y quién prepara la tienda).

import { useCallback, useEffect, useState } from "react";
import CargaQC from "@/components/v2/CargaQC";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Btn, Panel, Pill, Toast, V2Styles } from "@/components/v2/ui";

type Local = { id: string; name: string; slug: string; branchName?: string | null; commune?: string | null; logoUrl?: string | null; brandSlug?: string | null; fulfillmentRestaurantId?: string | null; ecommerceEnabled?: boolean; posEnabled?: boolean };

function leerUrl() {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("sucursal");
}

export default function Sucursales() {
  const session = useSessionContext();
  const locales0 = (session?.restaurants || []) as Local[];
  const actual = session?.selectedRestaurantId || null;
  const base = typeof window !== "undefined" && window.location.pathname.startsWith("/admin") ? "/admin" : "/panel";
  const [sel, setSel] = useState<string | null>(leerUrl);
  // Lo guardado en esta pantalla (la sesión no se recarga): se superpone a lo que trae la sesión.
  const [cambios, setCambios] = useState<Record<string, Partial<Local>>>({});
  const [toast, setToast] = useState<string | null>(null);

  const irA = useCallback((v: string | null) => {
    const p = new URLSearchParams(window.location.search);
    if (v) p.set("sucursal", v); else p.delete("sucursal");
    const q = p.toString();
    window.history.pushState(null, "", `${window.location.pathname}${q ? `?${q}` : ""}`);
    setSel(v);
  }, []);
  useEffect(() => { const f = () => setSel(leerUrl()); window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f); }, []);

  const locales = locales0.map((l) => (cambios[l.id] ? { ...l, ...cambios[l.id] } : l));
  // Marca = mismo link de marca (brandSlug) o, si no tiene, mismo nombre.
  const marcas = new Map<string, Local[]>();
  for (const l of locales) {
    const k = l.brandSlug ? `b:${l.brandSlug}` : `n:${l.name.trim().toLowerCase()}`;
    marcas.set(k, [...(marcas.get(k) || []), l]);
  }
  const nombreSuc = (l: Local) => l.branchName || l.commune || (locales.filter((x) => x.name === l.name).length > 1 ? l.slug : "Sucursal principal");
  const preparaPara = (l: Local) => locales.filter((x) => x.id !== l.id && x.fulfillmentRestaurantId === l.id);
  const preparadoPor = (l: Local) => (l.fulfillmentRestaurantId && l.fulfillmentRestaurantId !== l.id ? locales.find((x) => x.id === l.fulfillmentRestaurantId) || null : null);
  const sub = (l: Local) => {
    const p = preparaPara(l), por = preparadoPor(l);
    if (p.length) return `Prepara los pedidos de la tienda de ${p.map((x) => nombreSuc(x)).join(", ")}`;
    if (por) return `Sus pedidos de la tienda los prepara ${nombreSuc(por)}`;
    return l.commune && l.branchName ? l.commune : "Sucursal";
  };
  const det = sel ? locales.find((l) => l.id === sel) || null : null;
  const host = "quierocomer.com";

  return (
    <div className="q">
      <V2Styles />
      <style>{`
.sc-b{max-width:760px}
.q button.sc-r{display:flex;width:100%;text-align:left;align-items:center;gap:12px;padding:13px 18px;border:0;border-top:1px solid #F3F1EC;background:#fff;cursor:pointer;font:inherit;color:var(--ink)}
.q button.sc-r:hover{background:#FAF9F7}.sc-b .q-eb+button.sc-r{border-top:0}
.sc-r>div{flex:1;min-width:0}.sc-r b{display:inline;font-weight:600;font-size:14px}.sc-r small{display:block;color:var(--ink3);font-size:12.5px;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sc-r .q-pill{margin-left:8px;vertical-align:1px}
.sc-pie{color:var(--ink3);font-size:12.5px;margin:4px 2px 40px;max-width:760px;line-height:1.5}
.sc-add{display:flex;gap:14px;align-items:center;padding:16px 18px}.sc-add>div{flex:1;min-width:0}.sc-add b{display:block;font-weight:600;font-size:14px}.sc-add small{display:block;color:var(--ink3);font-size:12.5px;margin-top:2px;line-height:1.45}
.sc-d{display:flex;justify-content:space-between;gap:16px;padding:11px 0;border-top:1px solid #F3F1EC;font-size:14px}.sc-d:first-child{border-top:0}
.sc-d span{color:var(--ink3)}.sc-d b{font-weight:600;text-align:right;min-width:0;overflow-wrap:anywhere}
.sc-ac{display:flex;flex-direction:column;gap:8px;margin-top:18px}
.sc-ed{margin-top:20px;padding-top:16px;border-top:1px solid #EEECE7}
.sc-ed h4{margin:0 0 2px;font-size:14.5px;font-weight:600}
.sc-ed>p{margin:0 0 6px;color:var(--ink3);font-size:12.5px;line-height:1.45}
.sc-ed label.lb{display:block;font-size:12.5px;font-weight:600;color:var(--ink2);margin:12px 0 5px}
.sc-ed input[type=text],.sc-ed select{width:100%;box-sizing:border-box;font:inherit;font-size:14px;padding:10px 12px;border:1px solid #E7E5E0;border-radius:10px;background:#fff;color:var(--ink);outline:none}
.sc-ed input[type=text]:focus,.sc-ed select:focus{border-color:var(--amber);box-shadow:0 0 0 3px var(--amber-tint2)}
.sc-ed .mono{font-family:ui-monospace,Menlo,monospace}
.sc-ed small.h{display:block;color:var(--ink3);font-size:12px;margin-top:5px;line-height:1.45}
.sc-ed .sw{display:flex;align-items:center;gap:12px;justify-content:space-between;margin-top:12px;padding:11px 12px;border:1px solid #EEECE7;border-radius:10px}
.sc-ed .sw b{display:block;font-size:13.5px;font-weight:600}.sc-ed .sw small{display:block;color:var(--ink3);font-size:12px;margin-top:2px;line-height:1.4}
.sc-ed .sw button{border:0;cursor:pointer;padding:0}
.sc-ed .gu{display:flex;justify-content:flex-end;margin-top:14px}
.sc-ed .gu .q-btn{white-space:nowrap}
@media(max-width:640px){.sc-add{flex-direction:column;align-items:stretch}}
`}</style>
      <h1 style={{ margin: "0 0 4px" }}>Sucursales y marcas</h1>
      <p className="q-lead" style={{ margin: "0 0 16px", maxWidth: 640 }}>Tus marcas y sucursales. El selector de arriba del menú sale de aquí.</p>

      {[...marcas.values()].map((ls) => (
        <div className="q-box sc-b" key={ls[0].id}>
          <div className="q-eb">{ls[0].name}</div>
          {ls.map((l) => (
            <button type="button" className="sc-r" key={l.id} onClick={() => irA(l.id)}>
              <div><b>{nombreSuc(l)}</b>{l.id === actual && <Pill tone="amber">Estás aquí</Pill>}<small>{sub(l)}</small></div>
              <span aria-hidden="true">›</span>
            </button>
          ))}
        </div>
      ))}

      <div className="q-box sc-b">
        <div className="sc-add">
          <div><b>¿Abres otra sucursal o una marca nueva?</b><small>Las creamos nosotros para dejarlas conectadas con tu carta, tu equipo y tus pagos. Escríbenos y queda lista el mismo día.</small></div>
          <Btn onClick={() => { window.location.href = `${base}/ayuda`; }}>Escribir a soporte</Btn>
        </div>
      </div>
      <p className="sc-pie">Toca una sucursal para ver sus datos. Ahí mismo cambias su nombre en la tienda online, el identificador de la marca y qué sucursal prepara sus pedidos.</p>

      <Panel open={!!det} onClose={() => irA(null)} title={det ? `${det.name} · ${nombreSuc(det)}` : ""}
        footer={det && det.id !== actual ? <Btn kind="pri" onClick={() => { session?.setSelectedRestaurant(det.id); irA(null); }}>Cambiar a esta sucursal</Btn> : <Btn onClick={() => irA(null)}>Cerrar</Btn>}>
        {det && (
          <div>
            <div className="sc-d"><span>Marca</span><b>{det.name}</b></div>
            <div className="sc-d"><span>Sucursal</span><b>{nombreSuc(det)}</b></div>
            {det.commune && <div className="sc-d"><span>Comuna</span><b>{det.commune}</b></div>}
            <div className="sc-d"><span>Link público</span><b>{host}/{det.slug}</b></div>
            {det.brandSlug && <div className="sc-d"><span>Link de la marca</span><b>{host}/ecommerce/marca/{det.brandSlug}</b></div>}
            {det.ecommerceEnabled && <div className="sc-d"><span>Pedidos de la tienda</span><b>{preparadoPor(det) ? `Los prepara ${nombreSuc(preparadoPor(det)!)}` : preparaPara(det).length ? `Prepara los suyos y los de ${preparaPara(det).map((x) => nombreSuc(x)).join(", ")}` : "Los prepara esta sucursal"}</b></div>}
            {det.ecommerceEnabled && (
              <EditarTienda key={det.id} id={det.id} otros={locales.filter((x) => x.id !== det.id)} nombreSuc={nombreSuc}
                onSaved={(c) => { setCambios((m) => ({ ...m, [det.id]: { ...m[det.id], ...c } })); setToast("Cambios guardados"); setTimeout(() => setToast(null), 2600); }}
                onErr={(t) => { setToast(t); setTimeout(() => setToast(null), 3200); }} />
            )}
            <div className="sc-ac">
              {det.id === actual && <Btn onClick={() => { window.location.href = `${base}/configuracion/general`; }}>Editar datos del local</Btn>}
            </div>
          </div>
        )}
      </Panel>
      <Toast text={toast} />
    </div>
  );
}

type Campos = { branchName: string; brandSlug: string; hiddenBranch: boolean; fulfillmentRestaurantId: string | null };
const limpiarSlug = (v: string) => v.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");

/** Datos de la tienda online de una sucursal (antes en Tienda online › Configuración › Web y marca). Lee y guarda con
 *  /api/panel/ecommerce/settings: al guardar vuelve a leer la configuración y solo cambia estos cuatro campos. */
function EditarTienda({ id, otros, nombreSuc, onSaved, onErr }: { id: string; otros: Local[]; nombreSuc: (l: Local) => string; onSaved: (c: Partial<Local>) => void; onErr: (t: string) => void }) {
  const [ini, setIni] = useState<Campos | null>(null);
  const [f, setF] = useState<Campos | null>(null);
  const [falla, setFalla] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let vivo = true;
    fetch(`/api/panel/ecommerce/settings?restaurantId=${id}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (!vivo) return;
      if (!d?.config) { setFalla(true); return; }
      const c = d.config;
      const v: Campos = { branchName: c.branchName || "", brandSlug: c.brandSlug || "", hiddenBranch: !!c.hiddenBranch, fulfillmentRestaurantId: c.fulfillmentRestaurantId && c.fulfillmentRestaurantId !== id ? c.fulfillmentRestaurantId : null };
      setIni(v); setF(v);
    }).catch(() => { if (vivo) setFalla(true); });
    return () => { vivo = false; };
  }, [id]);
  if (falla) return <div className="sc-ed"><h4>Tienda online</h4><p>No pudimos cargar los datos de la tienda de esta sucursal.</p></div>;
  if (!f || !ini) return <div className="sc-ed"><h4>Tienda online</h4><CargaQC enLinea /></div>;
  const sucio = JSON.stringify(f) !== JSON.stringify(ini);
  const guardar = async () => {
    setBusy(true);
    try {
      const g = await fetch(`/api/panel/ecommerce/settings?restaurantId=${id}`);
      const gd = await g.json().catch(() => null);
      if (!g.ok || !gd?.config) throw new Error(gd?.error || "No se pudo leer la configuración");
      const slug = limpiarSlug(f.brandSlug);
      const cfg = { ...gd.config, branchName: f.branchName.trim() || null, brandSlug: slug || null, hiddenBranch: slug ? f.hiddenBranch : gd.config.hiddenBranch, fulfillmentRestaurantId: f.fulfillmentRestaurantId || null };
      const p = await fetch("/api/panel/ecommerce/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: id, config: cfg }) });
      const pd = await p.json().catch(() => ({}));
      if (!p.ok) throw new Error(pd.error || "No se pudo guardar");
      const v = { ...f, branchName: f.branchName.trim(), brandSlug: slug };
      setIni(v); setF(v);
      onSaved({ branchName: v.branchName || null, fulfillmentRestaurantId: v.fulfillmentRestaurantId });
    } catch (x) { onErr((x as Error).message || "No se pudo guardar"); }
    finally { setBusy(false); }
  };
  return (
    <div className="sc-ed">
      <h4>Tienda online</h4>
      <p>Cómo aparece esta sucursal en tu tienda online.</p>
      <label className="lb" htmlFor="sc-nom">Nombre de esta sucursal</label>
      <input id="sc-nom" type="text" value={f.branchName} placeholder="Ej.: Providencia" maxLength={80} onChange={(e) => setF({ ...f, branchName: e.target.value })} />
      <label className="lb" htmlFor="sc-marca">Identificador de marca</label>
      <input id="sc-marca" type="text" className="mono" value={f.brandSlug} placeholder="hand-roll" autoCapitalize="off" autoCorrect="off" spellCheck={false}
        onChange={(e) => setF({ ...f, brandSlug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-") })} />
      <small className="h">{limpiarSlug(f.brandSlug) ? <>Página de marca: <b>quierocomer.com/ecommerce/marca/{limpiarSlug(f.brandSlug)}</b>. Usa el mismo en todas las sucursales de la marca: el cliente entra y le asignamos la más cercana.</> : "Si tienes varias sucursales, pon el mismo en todas. Déjalo vacío si tienes un solo local."}</small>
      {limpiarSlug(f.brandSlug) && (
        <div className="sw">
          <div><b>Sucursal oculta</b><small>No aparece en el selector, el mapa ni el buscador. Sigue recibiendo pedidos por su link directo.</small></div>
          <button type="button" role="switch" aria-checked={f.hiddenBranch} aria-label="Sucursal oculta" className={`q-swb${f.hiddenBranch ? " on" : ""}`} onClick={() => setF({ ...f, hiddenBranch: !f.hiddenBranch })} />
        </div>
      )}
      {otros.length > 0 && (<>
        <label className="lb" htmlFor="sc-prep">Quién prepara sus pedidos</label>
        <select id="sc-prep" value={f.fulfillmentRestaurantId || ""} onChange={(e) => setF({ ...f, fulfillmentRestaurantId: e.target.value || null })}>
          <option value="">Esta misma sucursal</option>
          {otros.map((o) => <option key={o.id} value={o.id}>{o.name} · {nombreSuc(o)}</option>)}
        </select>
        <small className="h">Si eliges otra, sus pedidos de la tienda llegan al punto de venta de esa sucursal con un distintivo. No afecta las mesas.</small>
      </>)}
      <div className="gu"><Btn kind="pri" onClick={guardar} disabled={!sucio || busy}>{busy ? "Guardando…" : "Guardar cambios"}</Btn></div>
    </div>
  );
}

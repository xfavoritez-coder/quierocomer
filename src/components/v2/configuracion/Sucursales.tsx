"use client";
// Configuración › Sucursales y marcas v2 (004). Por ahora solo consulta: crear sucursales, cambiar la marca o el
// link de marca lo hace el superadmin (el link de marca está en dos lugares, Restaurant.brandSlug y
// ecommerceStoreConfig.brandSlug, y unificarlo queda para cuando exista la pantalla de edición).
// Lee todo de la sesión (/api/panel/me ya trae nombre, sucursal, comuna, brandSlug y quién prepara la tienda).

import { useCallback, useEffect, useState } from "react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Btn, Panel, Pill, V2Styles } from "@/components/v2/ui";

type Local = { id: string; name: string; slug: string; branchName?: string | null; commune?: string | null; logoUrl?: string | null; brandSlug?: string | null; fulfillmentRestaurantId?: string | null; ecommerceEnabled?: boolean; posEnabled?: boolean };

function leerUrl() {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("sucursal");
}

export default function Sucursales() {
  const session = useSessionContext();
  const locales = (session?.restaurants || []) as Local[];
  const actual = session?.selectedRestaurantId || null;
  const base = typeof window !== "undefined" && window.location.pathname.startsWith("/admin") ? "/admin" : "/panel";
  const [sel, setSel] = useState<string | null>(leerUrl);

  const irA = useCallback((v: string | null) => {
    const p = new URLSearchParams(window.location.search);
    if (v) p.set("sucursal", v); else p.delete("sucursal");
    const q = p.toString();
    window.history.pushState(null, "", `${window.location.pathname}${q ? `?${q}` : ""}`);
    setSel(v);
  }, []);
  useEffect(() => { const f = () => setSel(leerUrl()); window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f); }, []);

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
      <p className="sc-pie">Por ahora, el nombre de cada sucursal, el link de la marca y qué sucursal prepara los pedidos de la tienda se cambian en Tienda online › Configuración.</p>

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
            <div className="sc-ac">
              {det.id === actual && <Btn onClick={() => { window.location.href = `${base}/configuracion/general`; }}>Editar datos del local</Btn>}
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}

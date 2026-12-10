"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Warehouse } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { useVistaSucursal } from "@/components/v2/vistaSucursal";
import ResumenTodas from "@/components/v2/inventario/ResumenTodas";

import CargaQC from "@/components/v2/CargaQC";
const F = "var(--font-display)";
const FB = "var(--font-body)";

/**
 * Guard del pilar Bodega. Solo se muestra a restaurantes que el
 * superadmin habilitó (bodegaEnabled). El sidebar ya oculta el menú,
 * esto protege el acceso directo por URL.
 */
export default function BodegaLayout({ children }: { children: React.ReactNode }) {
  const session = useSessionContext();
  const vista = useVistaSucursal();
  const selected = session?.restaurants.find((r) => r.id === session.selectedRestaurantId);
  const enabled = !!(selected as any)?.bodegaEnabled;
  // «Todas las sucursales» / «Todas · marca» (dueño, dic 2026): el inventario se ve igual, eligiendo arriba de qué
  // sucursal es la bodega (sin salir de la vista de todas). Solo las sucursales con Inventario activo.
  const conBodega = vista.tipo === "una" || !session ? [] : session.restaurants.filter((r) => vista.ids.includes(r.id) && (r as any).bodegaEnabled);
  const enVista = vista.tipo !== "una";
  // Resumen con «Todas» (dueño, dic 2026): por defecto muestra todas las bodegas juntas; ?ver=sucursal = una sola.
  const pathname = usePathname();
  const esResumen = /\/bodega\/resumen$/.test(pathname || "");
  const [verUna, setVerUna] = useState(false);
  useEffect(() => {
    const r = () => { try { setVerUna(new URLSearchParams(window.location.search).get("ver") === "sucursal"); } catch {} };
    r(); window.addEventListener("popstate", r); return () => window.removeEventListener("popstate", r);
  }, [pathname]);
  const marcarVer = (una: boolean) => {
    const url = new URL(window.location.href);
    if (una) url.searchParams.set("ver", "sucursal"); else url.searchParams.delete("ver");
    window.history.replaceState(null, "", url.pathname + url.search);
    setVerUna(una);
  };
  useEffect(() => {
    if (!session || !enVista || !conBodega.length) return;
    if (!conBodega.some((r) => r.id === session.selectedRestaurantId)) session.setSelectedRestaurant(conBodega[0].id);
  }, [session, enVista, conBodega]);

  if (!session || session.loading) {
    return (
      <CargaQC enPagina />
    );
  }

  if (enVista && !conBodega.length) {
    return (
      <div style={{ maxWidth: 520, margin: "60px auto", padding: "0 20px", textAlign: "center" }}>
        <h1 style={{ fontFamily: F, fontSize: "1.2rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 10px" }}>Ninguna de estas sucursales tiene Inventario</h1>
        <p style={{ fontFamily: FB, fontSize: "0.9rem", color: "var(--adm-text2)", lineHeight: 1.6, margin: 0 }}>Actívalo en Más módulos para la sucursal que quieras.</p>
      </div>
    );
  }

  if (!enabled) {
    return (
      <div style={{ maxWidth: 520, margin: "60px auto", padding: "0 20px", textAlign: "center" }}>
        <div style={{ width: 64, height: 64, borderRadius: 18, background: "var(--adm-hover)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 20px" }}>
          <Warehouse size={30} color="var(--adm-text3)" />
        </div>
        <h1 style={{ fontFamily: F, fontSize: "1.3rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 10px" }}>
          Bodega no disponible
        </h1>
        <p style={{ fontFamily: FB, fontSize: "0.9rem", color: "var(--adm-text2)", lineHeight: 1.6, margin: 0 }}>
          Este módulo está en beta y aún no está habilitado para tu local. Contáctanos si quieres probarlo.
        </p>
      </div>
    );
  }

  if (enVista && conBodega.length > 1) {
    const todasOn = esResumen && !verUna;
    const elegir = (id: string) => { if (esResumen) marcarVer(true); if (id !== session.selectedRestaurantId) session.setSelectedRestaurant(id); };
    return (
      <>
        <div className="bod-suc" role="group" aria-label="Sucursal del inventario">
          <span>Inventario de</span>
          <div>{esResumen && <button type="button" aria-pressed={todasOn} className={todasOn ? "on" : ""} onClick={() => marcarVer(false)}><b>Todas</b><small>{conBodega.length} sucursales</small></button>}
            {conBodega.map((r) => {
            const on = !todasOn && r.id === session.selectedRestaurantId;
            const comuna = (r as any).commune as string | null | undefined;
            return <button type="button" key={r.id} aria-pressed={on} className={on ? "on" : ""} onClick={() => !on && elegir(r.id)}><b>{r.name}</b>{comuna && <small>{comuna}</small>}</button>;
          })}</div>
          <style>{`.bod-suc{display:flex;align-items:center;gap:10px;margin:0 0 16px;font-family:Inter,system-ui,sans-serif}
.bod-suc>span{flex:none;font-size:12.5px;font-weight:600;color:#78716C}
.bod-suc>div{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:2px}
.bod-suc>div::-webkit-scrollbar{display:none}
.bod-suc button{flex:none;display:flex;flex-direction:column;align-items:flex-start;gap:1px;padding:7px 12px;border:1px solid #E7E5E4!important;background:#fff!important;border-radius:11px;font:inherit;color:#57534E;cursor:pointer;white-space:nowrap}
.bod-suc button b{font-size:13px;font-weight:700}.bod-suc button small{font-size:11.5px;color:#A8A29E}
.bod-suc button.on{border-color:#FEAC01!important;background:#FFFBF0!important;box-shadow:inset 0 0 0 1px #FEAC01}
@media(max-width:640px){.bod-suc{flex-direction:column;align-items:stretch;gap:6px}}`}</style>
        </div>
        {todasOn
          ? <ResumenTodas locales={conBodega.map((r) => ({ id: r.id, name: r.name, commune: (r as any).commune ?? null }))} onElegir={elegir} />
          : <div key={session.selectedRestaurantId}>{children}</div>}
      </>
    );
  }

  return <>{children}</>;
}

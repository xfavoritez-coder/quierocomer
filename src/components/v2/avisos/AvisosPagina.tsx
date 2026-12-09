"use client";
import { useMemo } from "react";
import { Settings } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { useVistaSucursal } from "@/components/v2/vistaSucursal";
import { V2Styles } from "@/components/v2/ui";
import { BotonLeidas, ListaAvisos, useLista, AVISOS_CSS } from "./Avisos";

export default function AvisosPagina() {
  const session = useSessionContext();
  const vista = useVistaSucursal();
  const rid = session?.selectedRestaurantId || null;
  const ids = useMemo(() => (vista && vista.tipo !== "una" ? vista.ids : rid ? [rid] : []), [vista, rid]);
  const nombres = useMemo(() => Object.fromEntries((session?.restaurants || []).map((r: any) => {
    const cfg = r.ecommerceStoreConfig && typeof r.ecommerceStoreConfig === "object" ? r.ecommerceStoreConfig : {};
    const lugar = (typeof cfg.branchName === "string" && cfg.branchName.trim()) || r.branchName || r.commune || "";
    return [r.id, lugar ? `${r.name} · ${lugar}` : r.name];
  })), [session?.restaurants]);
  const { items, err } = useLista(ids, ids.length > 0);
  return (
    <div className="q"><V2Styles />
      <style>{`.qa-pg{max-width:720px}.qa-pg-h{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
        .qa-pg-h a{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:var(--ink3);text-decoration:none;padding:8px 12px;border-radius:10px;background:#fff;box-shadow:0 0 0 1px var(--line);white-space:nowrap}.qa-pg-h a:hover{color:#57534E}.qa-pg-h a svg{width:15px;height:15px}
        .qa-card{background:#fff;border-radius:18px;box-shadow:0 0 0 1px var(--line);overflow:hidden;margin-top:18px}.qa-f a{white-space:nowrap;flex:none}.qa-f small{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        @media(max-width:560px){.qa-pg-h{flex-direction:column;gap:10px}.qa-pg-h a span{display:none}.qa-card{margin-left:-4px;margin-right:-4px}.qa-i{padding:14px 14px}}`}</style>
      <div className="qa-pg">
        <div className="qa-pg-h">
          <div><h1 className="q-h1">Notificaciones</h1><p className="q-lead">Lo importante de {ids.length > 1 ? "tus sucursales" : "tu local"} en los últimos 14 días.</p></div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}><style>{AVISOS_CSS}</style><BotonLeidas ids={ids} />
          <a href="/panel/notificaciones" title="Avisos por correo y en este dispositivo"><Settings /><span>Configurar</span></a></div>
        </div>
        <div className="qa-card"><ListaAvisos items={items} err={err} nombres={ids.length > 1 ? nombres : undefined} /></div>
      </div>
    </div>
  );
}

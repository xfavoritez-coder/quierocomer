"use client";
// Campañas y recuperación: si la sucursal (o todas las de la vista) no tiene el módulo, lleva a su vitrina
// (/panel/mas-modulos/recuperacion-de-clientes), con «Probar 7 días gratis» y «Activar».
// Con varias sucursales (dueño, dic 2026): basta que UNA lo tenga para entrar; las que no lo tienen salen en una
// franja suave arriba, con un botón que abre esa sucursal en la vitrina para probarlo o activarlo.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { useVistaSucursal } from "@/components/v2/vistaSucursal";

export const VITRINA_CAMPANAS = "/panel/mas-modulos/recuperacion-de-clientes";

type R = { id: string; name: string; branchName?: string | null; commune?: string | null; campanasOn?: boolean; ecommerceStoreConfig?: unknown };
const nombre = (r: R) => {
  const cfg = r.ecommerceStoreConfig && typeof r.ecommerceStoreConfig === "object" ? (r.ecommerceStoreConfig as { branchName?: string }) : {};
  const lugar = (cfg.branchName || "").trim() || r.branchName || "";
  return lugar ? `${r.name} · ${lugar}` : r.name;
};

const CSS = `.cm-fr{display:flex;align-items:center;gap:12px;flex-wrap:wrap;background:#FFFBF0;border:1px solid #F7DD9A;border-radius:14px;padding:12px 14px;margin:0 0 18px;font-size:13.5px;color:#57534E;line-height:1.45}
.cm-fr>span{flex:1;min-width:220px}.cm-fr b{color:#292524}
.cm-fr-b{border:0;border-radius:10px;background:#FEAC01;color:#fff;font:700 13px inherit;padding:9px 14px;cursor:pointer;white-space:nowrap}.cm-fr-b:hover{background:#F0A000}
.cm-fr-x{border:0;background:none;color:#A8A29E;font-size:18px;line-height:1;cursor:pointer;padding:4px 6px;border-radius:8px}.cm-fr-x:hover{background:#F5EFE0;color:#57534E}
@media(max-width:560px){.cm-fr{padding:12px}.cm-fr-b{flex:1}}`;

function FranjaSinModulo({ sin, con }: { sin: R[]; con: number }) {
  const router = useRouter();
  const clave = `qc_cm_franja:${sin.map((r) => r.id).join(",")}`;
  const [oculta, setOculta] = useState(true);
  useEffect(() => { try { setOculta(sessionStorage.getItem(clave) === "1"); } catch { setOculta(false); } }, [clave]);
  if (oculta || !sin.length) return null;
  const primera = sin[0];
  const abrir = () => {
    // Abre esa sucursal (el menú cambia a ella) y su vitrina, donde se prueba gratis o se activa.
    window.dispatchEvent(new CustomEvent("qc:elegir-sucursal", { detail: primera.id }));
    router.push(VITRINA_CAMPANAS);
  };
  const nombres = sin.map(nombre);
  const lista = nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
  return (
    <div className="cm-fr" role="note"><style>{CSS}</style>
      <span><b>{lista}</b> {sin.length === 1 ? "no tiene" : "no tienen"} Campañas y recuperación. Aquí ves {con === 1 ? "la sucursal que sí lo tiene" : `las ${con} sucursales que sí lo tienen`}.</span>
      <button type="button" className="cm-fr-b" onClick={abrir}>{sin.length === 1 ? `Probar 7 días gratis en ${primera.name}` : "Probar 7 días gratis"}</button>
      <button type="button" className="cm-fr-x" aria-label="Ocultar" onClick={() => { try { sessionStorage.setItem(clave, "1"); } catch {} setOculta(true); }}>×</button>
    </div>
  );
}

export function ConModulo({ children }: { children: React.ReactNode }) {
  const session = useSessionContext();
  const vista = useVistaSucursal();
  const router = useRouter();
  const ids = vista.tipo !== "una" && vista.ids.length > 1 ? vista.ids : session?.selectedRestaurantId ? [session.selectedRestaurantId] : [];
  const rs = ((session?.restaurants || []) as R[]).filter((r) => ids.includes(r.id));
  // Solo se bloquea cuando se sabe (campanasOn === false); mientras carga, la página se muestra como siempre.
  const sin = rs.length > 0 && rs.every((r) => r.campanasOn === false);
  useEffect(() => { if (sin) router.replace(VITRINA_CAMPANAS); }, [sin, router]);
  if (sin) return null;
  const faltan = rs.length > 1 ? rs.filter((r) => r.campanasOn === false) : [];
  return <>{faltan.length > 0 && <FranjaSinModulo sin={faltan} con={rs.length - faltan.length} />}{children}</>;
}

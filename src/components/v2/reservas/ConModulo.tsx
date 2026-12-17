"use client";
// Reservas: si la sucursal (o todas las de la vista) no tiene el módulo, lleva a su vitrina
// (/panel/mas-modulos/reservas), con «Probar 7 días gratis» y «Activar». Copia de components/v2/campanas/ConModulo.tsx.
// Con varias sucursales: basta que UNA lo tenga para entrar; las que no lo tienen salen en una franja suave arriba,
// con un botón que abre esa sucursal en la vitrina para probarlo o activarlo.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { useVistaSucursal } from "@/components/v2/vistaSucursal";

export const VITRINA_RESERVAS = "/panel/mas-modulos/reservas";

type R = { id: string; name: string; branchName?: string | null; commune?: string | null; reservasOn?: boolean; ecommerceStoreConfig?: unknown };
const nombre = (r: R) => {
  const cfg = r.ecommerceStoreConfig && typeof r.ecommerceStoreConfig === "object" ? (r.ecommerceStoreConfig as { branchName?: string }) : {};
  const lugar = (cfg.branchName || "").trim() || r.branchName || "";
  return lugar ? `${r.name} · ${lugar}` : r.name;
};

const CSS = `.rm-fr{display:flex;align-items:center;gap:6px 12px;flex-wrap:wrap;background:#FFFBF0;border:1px solid #F7DD9A;border-radius:12px;padding:8px 8px 8px 14px;margin:0 0 16px;font-size:13px;color:#57534E;line-height:1.4}
.rm-fr>span{flex:1;min-width:0}.rm-fr b{color:#44403C}
.rm-fr-b{border:0;background:none;color:#A86E00;font:700 13px inherit;padding:0;cursor:pointer;white-space:nowrap;text-decoration:underline;text-underline-offset:2px}
.rm-fr-x{border:0;background:none;color:#A8A29E;font-size:18px;line-height:1;cursor:pointer;padding:4px 6px;border-radius:8px}.rm-fr-x:hover{background:#F5EFE0;color:#57534E}
`;

function FranjaSinModulo({ sin, con }: { sin: R[]; con: number }) {
  const router = useRouter();
  const clave = `qc_rm_franja:${sin.map((r) => r.id).join(",")}`;
  const [oculta, setOculta] = useState(true);
  useEffect(() => { try { setOculta(sessionStorage.getItem(clave) === "1"); } catch { setOculta(false); } }, [clave]);
  if (oculta || !sin.length) return null;
  const primera = sin[0];
  const abrir = () => {
    // Abre esa sucursal (el menú cambia a ella) y su vitrina, donde se prueba gratis o se activa.
    window.dispatchEvent(new CustomEvent("qc:elegir-sucursal", { detail: primera.id }));
    router.push(VITRINA_RESERVAS);
  };
  const nombres = sin.map(nombre);
  const lista = nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
  return (
    <div className="rm-fr" role="note"><style>{CSS}</style>
      <span><b>{lista}</b> {sin.length === 1 ? "no tiene" : "no tienen"} Reservas · ves {con === 1 ? "1 sucursal" : `${con} sucursales`}.</span>
      <button type="button" className="rm-fr-b" onClick={abrir}>Probar gratis</button>
      <button type="button" className="rm-fr-x" aria-label="Ocultar" onClick={() => { try { sessionStorage.setItem(clave, "1"); } catch {} setOculta(true); }}>×</button>
    </div>
  );
}

/** `franja={false}`: la página nombra ella misma las sucursales sin el módulo. */
export function ConModulo({ children, franja = true }: { children: React.ReactNode; franja?: boolean }) {
  const session = useSessionContext();
  const vista = useVistaSucursal();
  const router = useRouter();
  const ids = vista.tipo !== "una" && vista.ids.length > 1 ? vista.ids : session?.selectedRestaurantId ? [session.selectedRestaurantId] : [];
  const rs = ((session?.restaurants || []) as R[]).filter((r) => ids.includes(r.id));
  // Solo se bloquea cuando se sabe (reservasOn === false); mientras carga, la página se muestra como siempre.
  const sin = rs.length > 0 && rs.every((r) => r.reservasOn === false);
  useEffect(() => { if (sin) router.replace(VITRINA_RESERVAS); }, [sin, router]);
  if (sin) return null;
  const faltan = rs.length > 1 ? rs.filter((r) => r.reservasOn === false) : [];
  return <>{franja && faltan.length > 0 && <FranjaSinModulo sin={faltan} con={rs.length - faltan.length} />}{children}</>;
}

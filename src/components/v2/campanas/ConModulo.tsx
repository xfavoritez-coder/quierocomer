"use client";
// Campañas y recuperación: si la sucursal (o todas las de la vista) no tiene el módulo, lleva a su vitrina
// (/panel/mas-modulos/recuperacion-de-clientes), con «Probar 7 días gratis» y «Activar».
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { useVistaSucursal } from "@/components/v2/vistaSucursal";

export const VITRINA_CAMPANAS = "/panel/mas-modulos/recuperacion-de-clientes";

export function ConModulo({ children }: { children: React.ReactNode }) {
  const session = useSessionContext();
  const vista = useVistaSucursal();
  const router = useRouter();
  const ids = vista.tipo !== "una" && vista.ids.length > 1 ? vista.ids : session?.selectedRestaurantId ? [session.selectedRestaurantId] : [];
  const rs = (session?.restaurants || []).filter((r) => ids.includes(r.id));
  // Solo se bloquea cuando se sabe (campanasOn === false); mientras carga, la página se muestra como siempre.
  const sin = rs.length > 0 && rs.every((r) => r.campanasOn === false);
  useEffect(() => { if (sin) router.replace(VITRINA_CAMPANAS); }, [sin, router]);
  return sin ? null : <>{children}</>;
}

"use client";
// Vista de sucursal del diseño nuevo (004 · «La sucursal cambia toda la app»). El selector de arriba del menú
// (AdminLayoutV2) elige entre una sucursal, «Todas · {marca}» o «Todas las sucursales». Una sucursal sigue
// siendo `setSelectedRestaurant` (como siempre); las dos vistas «Todas» se guardan en este navegador
// (`qc_v2_vista`) y se comparten por este contexto con el Punto de venta de la app (PosEmbebido), que en
// esas vistas muestra los pedidos de varias sucursales (el modo «todas» que el POS ya tenía).
import { createContext, useContext } from "react";

export type VistaSucursal =
  | { tipo: "una" }
  | { tipo: "todas"; ids: string[] }
  | { tipo: "marca"; marca: string; ids: string[] };

export const VISTA_KEY = "qc_v2_vista";

const VistaSucursalContext = createContext<VistaSucursal>({ tipo: "una" });
export const VistaSucursalProvider = VistaSucursalContext.Provider;

/** Vista elegida en el menú. Fuera del diseño nuevo siempre es { tipo: "una" }. */
export function useVistaSucursal(): VistaSucursal {
  return useContext(VistaSucursalContext);
}

/** Lee lo guardado: "todas", "marca:<clave>" o "" (una sucursal). */
export function leerVista(): string {
  try { return localStorage.getItem(VISTA_KEY) || ""; } catch { return ""; }
}
export function guardarVista(v: string) {
  try { if (v) localStorage.setItem(VISTA_KEY, v); else localStorage.removeItem(VISTA_KEY); } catch {}
}

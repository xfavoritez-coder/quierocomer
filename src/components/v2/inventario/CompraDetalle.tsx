"use client";
// Inventario › Compras › Detalle (ruta /panel/bodega/compras/[id], deep link / refresco).
// Muestra la lista con el panel de detalle encima. El flujo normal NO entra por esta ruta:
// abrir una factura desde la lista solo cambia ?factura=<id> (sin navegar ni recargar, ver
// Compras.tsx). Esta ruta existe para deep links y para no romper URLs guardadas.
import { use } from "react";
import ComprasV2 from "@/components/v2/inventario/Compras";
import CompraDetallePanel from "@/components/v2/inventario/CompraDetallePanel";

export default function CompraDetalleV2({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  // Cerrar desde un deep link vuelve a la lista (reemplaza la URL para no dejar el /[id] en el historial).
  const cerrar = () => { window.history.replaceState(null, "", "/panel/bodega/compras"); window.location.href = "/panel/bodega/compras"; };
  return (
    <>
      <ComprasV2 />
      <CompraDetallePanel id={id} onClose={cerrar} />
    </>
  );
}

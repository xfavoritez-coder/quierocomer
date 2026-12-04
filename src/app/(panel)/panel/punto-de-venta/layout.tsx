"use client";
// Punto de venta dentro de la app (diseño nuevo, decisión 004). El POS vive en este layout para que
// siga montado (pedidos, sonido, sincronización) al pasar entre sus partes; cada parte tiene su
// dirección: /panel/punto-de-venta[?vista=pedidos|mesas], /historial, /cocina,
// /tiempos?tiempo=delivery|retiro|motoristas y /configuracion?seccion=impresion|pedidos|sonido|mesas.
// Con el diseño actual (v1) estas direcciones llevan al POS de siempre (/pos), que no cambia.
import { Suspense, useEffect } from "react";
import { usePathname } from "next/navigation";
import { pickUi } from "@/components/v2/pick";
import PosEmbebido from "@/components/v2/pos/PosEmbebido";

const AL_POS: Record<string, string> = { historial: "/pos/historial", cocina: "/pos/kds", configuracion: "/pos/config", tiempos: "/pos", agotar: "/pos/carta" };

function PosActual() {
  const pathname = usePathname();
  useEffect(() => {
    const parte = pathname.replace(/^\/panel\/punto-de-venta\/?/, "").split("/")[0];
    window.location.replace(AL_POS[parte] || "/pos");
  }, [pathname]);
  return null;
}

const Elegido = pickUi(PosActual, PosEmbebido);

export default function PuntoDeVentaLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <Elegido />
      {children}
    </Suspense>
  );
}

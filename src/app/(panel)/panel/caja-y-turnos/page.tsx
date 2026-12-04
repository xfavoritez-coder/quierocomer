"use client";
// Punto de venta › Caja y turnos. Diseño nuevo (v2) en el panel; con el diseño actual (v1) lleva a la
// caja del POS de siempre (/pos/caja), que no se toca.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { pickUi } from "@/components/v2/pick";
import CajaV2 from "@/components/v2/caja/Caja";

function CajaActual() {
  const router = useRouter();
  useEffect(() => { router.replace("/pos/caja"); }, [router]);
  return null;
}

export default pickUi(CajaActual, CajaV2);

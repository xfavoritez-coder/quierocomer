"use client";
// Menú digital › Reportes. En el diseño nuevo, la pantalla nueva (Analytics del menú digital rediseñado);
// en el diseño actual esta dirección no existía: lleva al Analytics de siempre.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { pickUi } from "@/components/v2/pick";
import MenuDigitalReportes from "@/components/v2/menudigital/Reportes";

function IrAAnalytics() {
  const router = useRouter();
  useEffect(() => { router.replace("/panel/analytics"); }, [router]);
  return null;
}

export default pickUi(IrAAnalytics, MenuDigitalReportes);

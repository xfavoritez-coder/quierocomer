"use client";
// Encuestas de la tienda online. Diseño nuevo: es la pestaña «Encuesta de satisfacción» de
// Configuración (/panel/ecommerce/configuracion?tab=encuesta). Diseño actual: página propia, igual que antes.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useUiVersion } from "@/lib/admin/uiVersion";
import EncuestaSatisfaccion from "@/components/ecommerce/EncuestaSatisfaccion";

export default function EncuestasPage() {
  const v = useUiVersion();
  const router = useRouter();
  useEffect(() => { if (v === "v2") router.replace("/panel/ecommerce/configuracion?tab=encuesta"); }, [v, router]);
  if (v !== "v1") return null;
  return <EncuestaSatisfaccion />;
}

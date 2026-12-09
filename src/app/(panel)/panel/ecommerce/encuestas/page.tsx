"use client";
// Encuestas de la tienda online. Diseño nuevo: lleva a Tienda online › Encuesta (/panel/ecommerce/encuesta)
// (antes era una pestaña de Configuración). Diseño actual: página propia, igual que antes.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useUiVersion } from "@/lib/admin/uiVersion";
import EncuestaSatisfaccion from "@/components/ecommerce/EncuestaSatisfaccion";

export default function EncuestasPage() {
  const v = useUiVersion();
  const router = useRouter();
  useEffect(() => { if (v === "v2") router.replace("/panel/ecommerce/encuesta"); }, [v, router]);
  if (v !== "v1") return null;
  return <EncuestaSatisfaccion />;
}

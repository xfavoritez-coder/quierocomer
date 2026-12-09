"use client";
// Clientes › Recuperación se movió a Tienda online › Recuperación (dic 2026). Esta dirección queda
// para los links viejos: lleva a la nueva conservando los filtros (?ver=…).
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function RecuperacionMovida() {
  const router = useRouter();
  useEffect(() => { router.replace(`/panel/ecommerce/recuperacion${window.location.search}`); }, [router]);
  return null;
}

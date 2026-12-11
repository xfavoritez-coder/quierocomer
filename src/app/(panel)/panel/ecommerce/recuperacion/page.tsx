"use client";
// Tienda online › Recuperación se movió a Campañas y recuperación › Recuperación (dic 2026). Esta dirección queda
// para los links viejos (correos, avisos): lleva a la nueva conservando los filtros (?ver=…).
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function RecuperacionMovida() {
  const router = useRouter();
  useEffect(() => { router.replace(`/panel/campanas/recuperacion${window.location.search}`); }, [router]);
  return null;
}

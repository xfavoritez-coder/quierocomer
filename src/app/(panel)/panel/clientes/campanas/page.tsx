"use client";
// Clientes › Campañas se movió a Campañas y recuperación (dic 2026). Esta dirección queda para los links viejos:
// las automáticas (?auto=…) van a Automáticas; lo demás (?nueva, ?ver) a Campañas.
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function CampanasMovida() {
  const router = useRouter();
  useEffect(() => {
    const q = window.location.search;
    router.replace(`/panel/campanas/${new URLSearchParams(q).get("auto") ? "automaticas" : "lista"}${q}`);
  }, [router]);
  return null;
}

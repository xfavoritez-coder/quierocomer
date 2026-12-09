"use client";
// Reseñas se movió a Página de links › Reseñas (dueño, dic 2026). Esta dirección queda para los links viejos y lleva a
// la nueva con los mismos filtros. En el diseño actual (v1) muestra Valoraciones, igual que antes.
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { pickUi } from "@/components/v2/pick";
import ValoracionesPage from "../../valoraciones/page";

function ResenasMovidas() {
  const router = useRouter();
  useEffect(() => { router.replace(`/panel/pagina-links/resenas${window.location.search}`); }, [router]);
  return null;
}

export default pickUi(ValoracionesPage, ResenasMovidas);

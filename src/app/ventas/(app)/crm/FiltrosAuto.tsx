"use client";
// Filtros del CRM sin botón «Buscar» (dueño, dic 2026): al cambiar un selector se filtra al tiro y al escribir en el
// buscador se filtra con Enter. Siguen yendo en la dirección (GET), así «atrás» los conserva.
import { useEffect } from "react";

export default function FiltrosAuto() {
  useEffect(() => {
    const f = document.querySelector<HTMLFormElement>("form.crm-filters");
    if (!f) return;
    const enviar = () => { const q = f.querySelector<HTMLInputElement>('input[name="q"]'); if (q && !q.value) q.disabled = true; f.requestSubmit(); if (q) q.disabled = false; };
    const cambio = (e: Event) => { if ((e.target as HTMLElement).tagName === "SELECT") enviar(); };
    f.addEventListener("change", cambio);
    return () => f.removeEventListener("change", cambio);
  }, []);
  return null;
}

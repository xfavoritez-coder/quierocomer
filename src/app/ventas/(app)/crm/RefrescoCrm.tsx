"use client";
// Al volver con «atrás» desde una ficha, Next.js muestra la página guardada en el navegador (así no salta ni pierde
// el scroll), pero con los datos de antes: un estado recién cambiado seguía viéndose viejo en la lista (dueño, dic 2026).
// Cada vez que se guarda algo en una ficha se anota la hora (marcarCambioCrm). Esta pieza va en la lista, el mapa y el
// inicio de /ventas: si la página que se está mostrando se armó antes de ese cambio, la pide de nuevo al servidor.
// Solo pasa cuando hubo un cambio (nada extra en una visita normal) y una sola vez por cambio.
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

const CLAVE = "qc-crm-cambio";

/** Llamar después de guardar algo en una ficha del CRM. */
export function marcarCambioCrm() {
  try { localStorage.setItem(CLAVE, String(Date.now())); } catch { /* sin almacenamiento: no pasa nada */ }
}

/** t: cuándo se armó esta página en el servidor (ms). */
export default function RefrescoCrm({ t }: { t: number }) {
  const router = useRouter(), path = usePathname();
  useEffect(() => {
    const revisar = () => {
      try {
        const c = Number(localStorage.getItem(CLAVE) || 0), k = `${CLAVE}:${path}`;
        if (c > t && sessionStorage.getItem(k) !== String(c)) { sessionStorage.setItem(k, String(c)); router.refresh(); }
      } catch { /* sin almacenamiento */ }
    };
    revisar(); // volvió con «atrás» dentro de la app
    const alMostrar = (e: PageTransitionEvent) => { if (e.persisted) revisar(); }; // Safari la sacó de su caché
    const alVolver = () => { if (document.visibilityState === "visible") revisar(); }; // cambió algo en otra pestaña
    addEventListener("pageshow", alMostrar); document.addEventListener("visibilitychange", alVolver);
    return () => { removeEventListener("pageshow", alMostrar); document.removeEventListener("visibilitychange", alVolver); };
  }, [router, path, t]);
  return null;
}

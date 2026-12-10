"use client";
// Experimento de la portada (/admin/experimento): anota la visita (una por pestaña) y el primer clic en
// «Prueba 7 días gratis» ([data-trial]) o en «sube tu carta» del sitio anterior (evento qc-exp-clic). La variante y el visitante los pone el proxy en cookies (qc_lp, qc_vid);
// el servidor solo cuenta si la cookie calza con la variante que de verdad se está mostrando.
import { useEffect } from "react";

const enviar = (tipo: "visita" | "clic", variante: string) => {
  try { fetch("/api/experimento/evento", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo, variante }), keepalive: true }).catch(() => {}); } catch { /* noop */ }
};

export default function ExpContador({ variante }: { variante: "a" | "b" | "c" | "d" }) {
  useEffect(() => {
    const lp = document.cookie.match(/(?:^|; )qc_lp=([abcd])/)?.[1];
    if (lp !== variante || new URLSearchParams(location.search).has("lp")) return;
    try { if (!sessionStorage.getItem("qc_lp_v")) { sessionStorage.setItem("qc_lp_v", "1"); enviar("visita", variante); } } catch { enviar("visita", variante); }
    let listo = false;
    const clic = (e: MouseEvent) => {
      if (listo || !(e.target as Element | null)?.closest?.("[data-trial]")) return;
      listo = true; enviar("clic", variante);
    };
    // El sitio anterior (d) avisa su clic con un evento propio (su botón abre «sube tu carta», no [data-trial]).
    const propio = () => { if (!listo) { listo = true; enviar("clic", variante); } };
    document.addEventListener("click", clic, true);
    addEventListener("qc-exp-clic", propio);
    return () => { document.removeEventListener("click", clic, true); removeEventListener("qc-exp-clic", propio); };
  }, [variante]);
  return null;
}

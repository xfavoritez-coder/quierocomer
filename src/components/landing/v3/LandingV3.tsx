"use client";
// Monta la landing 2026 (marcado y script generados en contenido.ts). El script corre al montar, así funciona también
// si se llega a «/» navegando dentro de la app (un <Script> con id solo corre una vez por sesión).
import { useEffect } from "react";
import { HTML, JS } from "./contenido";

export default function LandingV3() {
  useEffect(() => {
    const s = document.createElement("script");
    s.textContent = JS;
    document.body.appendChild(s);
    return () => s.remove();
  }, []);
  return <div dangerouslySetInnerHTML={{ __html: HTML }} />;
}

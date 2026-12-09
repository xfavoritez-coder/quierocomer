"use client";
// Interruptor del diseño nuevo (decisión 004). LANZAMIENTO (dueño, 9 dic 2026): el diseño nuevo es el de
// todos por defecto. Solo ve el anterior quien lo elige con «Volver al diseño anterior» (cookie qc_ui=old).
// Los valores viejos de la cookie (v1/v2 de las pruebas) ya no cuentan: todos parten en el nuevo.
// Atajos: /panel?diseno=nuevo y /panel?diseno=anterior.
import { useEffect, useState } from "react";

export type UiVersion = "v1" | "v2";
const COOKIE = "qc_ui";

export function getUiVersion(): UiVersion {
  if (typeof document === "undefined") return "v2";
  return /(?:^|;\s*)qc_ui=old(?:;|$)/.test(document.cookie) ? "v1" : "v2";
}

export function setUiVersion(v: UiVersion) {
  document.cookie = `${COOKIE}=${v === "v1" ? "old" : "v2"}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  document.documentElement.classList.toggle("qc-v2", v === "v2"); // pantalla de carga (ver (panel)/layout.tsx)
}

/** Lee la cookie y atiende ?diseno=nuevo|anterior. Devuelve null hasta montar (evita parpadeo de SSR). */
export function useUiVersion(): UiVersion | null {
  const [v, setV] = useState<UiVersion | null>(null);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("diseno");
    if (p === "nuevo" || p === "anterior") {
      setUiVersion(p === "nuevo" ? "v2" : "v1");
      const u = new URL(window.location.href);
      u.searchParams.delete("diseno");
      window.history.replaceState(null, "", u.pathname + u.search + u.hash);
    }
    setV(getUiVersion());
  }, []);
  return v;
}

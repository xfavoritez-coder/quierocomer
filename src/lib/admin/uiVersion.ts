"use client";
// Interruptor del diseño nuevo (decisión 004). Mientras se migra sección por
// sección, el diseño nuevo se enciende por navegador con la cookie `qc_ui=v2`.
// Para probarlo: abrir /panel?diseno=nuevo (y /panel?diseno=anterior para volver).
// Por defecto TODOS siguen con el diseño actual: nada cambia en producción.
import { useEffect, useState } from "react";

export type UiVersion = "v1" | "v2";
const COOKIE = "qc_ui";

export function getUiVersion(): UiVersion {
  if (typeof document === "undefined") return "v1";
  const m = document.cookie.match(/(?:^|;\s*)qc_ui=(v1|v2)/);
  return (m?.[1] as UiVersion) || "v1";
}

export function setUiVersion(v: UiVersion) {
  document.cookie = `${COOKIE}=${v}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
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

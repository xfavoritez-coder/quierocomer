"use client";
// Barra flotante que aparece cuando el dueño entró al panel "como" un usuario del
// equipo (ver /api/panel/impersonate). Siempre visible, porque el usuario impersonado
// puede no tener acceso a la pantalla de Usuarios para volver.
import { useEffect, useState } from "react";

export default function ImpersonationBar() {
  const [nombre, setNombre] = useState<string | null>(null);
  const [saliendo, setSaliendo] = useState(false);

  useEffect(() => {
    const raw = document.cookie.split("; ").find((c) => c.startsWith("panel_imp_as="));
    if (!raw) return;
    const val = raw.slice("panel_imp_as=".length);
    try { setNombre(decodeURIComponent(val) || null); } catch { setNombre(val || null); }
  }, []);

  if (!nombre) return null;

  const volver = async () => {
    setSaliendo(true);
    try { await fetch("/api/panel/impersonate", { method: "DELETE" }); } catch { /* da igual: igual recargamos */ }
    window.location.href = "/panel";
  };

  return (
    <div
      style={{
        position: "fixed", left: "50%", bottom: 16, transform: "translateX(-50%)",
        zIndex: 2147483000, display: "flex", alignItems: "center", gap: 14,
        maxWidth: "calc(100vw - 24px)", padding: "10px 12px 10px 16px",
        background: "#1C1917", color: "#fff", borderRadius: 999,
        boxShadow: "0 8px 30px rgba(0,0,0,.35)", font: "500 13.5px/1.2 system-ui, -apple-system, sans-serif",
      }}
      role="status"
    >
      <span style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}>
        <span aria-hidden style={{ fontSize: 15 }}>👁</span>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          Estás viendo el panel como <b style={{ fontWeight: 700 }}>{nombre}</b>
        </span>
      </span>
      <button
        type="button"
        onClick={volver}
        disabled={saliendo}
        style={{
          flex: "none", border: 0, cursor: saliendo ? "default" : "pointer",
          background: "#FEAC01", color: "#1C1917", fontWeight: 700, font: "inherit",
          padding: "8px 14px", borderRadius: 999, opacity: saliendo ? 0.6 : 1,
        }}
      >
        {saliendo ? "Volviendo…" : "Volver a mi cuenta"}
      </button>
    </div>
  );
}

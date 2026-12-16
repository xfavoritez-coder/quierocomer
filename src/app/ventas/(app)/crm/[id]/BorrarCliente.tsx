"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { marcarCambioCrm } from "../RefrescoCrm";

// «Borrar cliente», al final de la ficha (dueño, dic 2026). No se borra de la base de datos: queda con estado
// «eliminado», fuera del CRM y del inicio de ventas, guardado aparte en «Borrados» (solo lo ven los administradores).
export default function BorrarCliente({ id, nombre }: { id: string; nombre: string }) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!abierto) return;
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) setAbierto(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [abierto, busy]);

  const borrar = async () => {
    setBusy(true); setError("");
    try {
      const r = await fetch(`/api/ventas/crm/${id}`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo borrar");
      router.push("/ventas/crm");
      marcarCambioCrm(); router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setAbierto(false);
      setBusy(false);
    }
  };

  return (
    <div className="crm-borrar">
      <div style={{ minWidth: 0 }}>
        <b>Borrar del CRM</b>
        <small>Deja de aparecer en la lista y en el inicio de ventas. Queda guardado aparte, no se pierde nada.</small>
        {error && <small style={{ color: "#DC2626" }}>{error}</small>}
      </div>
      <button type="button" className="ventas-btn ghost" onClick={() => setAbierto(true)} style={{ color: "#DC2626", borderColor: "#FECACA", whiteSpace: "nowrap", flexShrink: 0 }}>Borrar cliente</button>
      {abierto && (
        <div role="dialog" aria-modal="true" aria-labelledby="borrar-t" onClick={() => !busy && setAbierto(false)}
          style={{ position: "fixed", inset: 0, zIndex: 100, background: "rgba(28,25,23,.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 18, padding: 22, width: "100%", maxWidth: 410, boxShadow: "0 20px 50px rgba(0,0,0,.18)" }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: "#FEF2F2", color: "#DC2626", display: "grid", placeItems: "center", marginBottom: 12 }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M10 11v6M14 11v6" /></svg>
            </div>
            <h3 id="borrar-t" style={{ margin: 0, fontSize: 18, fontWeight: 800, color: "#44403C", lineHeight: 1.3 }}>¿Seguro que quieres borrar a «{nombre || "este local"}»?</h3>
            <p style={{ margin: "8px 0 0", fontSize: 14, color: "#57534E", lineHeight: 1.5 }}>Deja de aparecer en el CRM y en tu inicio de ventas. No se borra de verdad: queda guardado aparte, junto a los otros locales borrados, con sus notas y su actividad.</p>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 18, flexWrap: "wrap" }}>
              <button type="button" className="ventas-btn ghost" disabled={busy} onClick={() => setAbierto(false)} style={{ whiteSpace: "nowrap" }}>Cancelar</button>
              <button type="button" className="ventas-btn" disabled={busy} onClick={borrar} style={{ background: "#DC2626", color: "#fff", whiteSpace: "nowrap" }}>{busy ? "Borrando…" : "Sí, borrar"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Aviso arriba de la ficha de un local borrado (solo administradores) con «Restaurar al CRM». */
export function RestaurarCliente({ id, cuando }: { id: string; cuando: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const restaurar = async () => {
    setBusy(true); setError("");
    try {
      const r = await fetch(`/api/ventas/crm/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurar: true }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo restaurar");
      router.replace(`/ventas/crm/${id}`);
      marcarCambioCrm(); router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="crm-borrado">
      <div style={{ minWidth: 0 }}>
        <b>Este local está borrado del CRM</b>
        <small>{cuando}No aparece en ninguna lista; solo los administradores lo ven aquí.</small>
        {error && <small style={{ color: "#DC2626" }}>{error}</small>}
      </div>
      <button type="button" className="ventas-btn" disabled={busy} onClick={restaurar} style={{ whiteSpace: "nowrap", flexShrink: 0 }}>{busy ? "Restaurando…" : "Restaurar al CRM"}</button>
    </div>
  );
}

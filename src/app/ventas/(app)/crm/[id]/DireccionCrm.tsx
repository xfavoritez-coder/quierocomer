"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import DireccionInput, { DIR_VACIA, type Direccion } from "@/components/marketplace/DireccionInput";

// Dirección del local en la ficha del CRM: se ve con enlace a Google Maps y se agrega o corrige con el autocompletar
// de Google (guarda texto, latitud y longitud con PATCH /api/ventas/crm/[id]).
export default function DireccionCrm({ id, texto, lat, lng }: { id: string; texto: string; lat: number | null; lng: number | null }) {
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [dir, setDir] = useState<Direccion>({ ...DIR_VACIA, texto, lat, lng });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // Con ubicación, el mapa y «Abrir en Google Maps» van debajo (MapaCrm); solo con texto, «Mapa ↗» busca la dirección.
  const mapa = lat == null && texto ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(texto)}` : "";
  const lnk: React.CSSProperties = { background: "none", border: 0, padding: 0, font: "inherit", fontWeight: 700, color: "var(--brown)", cursor: "pointer", whiteSpace: "nowrap" };

  const guardar = async () => {
    setBusy(true); setErr("");
    try {
      const r = await fetch(`/api/ventas/crm/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: dir }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo guardar");
      setEdit(false);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!edit) {
    return (
      <span>
        {texto ? <>{texto} {mapa ? <a href={mapa} target="_blank" rel="noreferrer" style={{ whiteSpace: "nowrap" }}>Mapa ↗</a> : null} · </> : <span style={{ color: "var(--ink-3)" }}>Sin dirección · </span>}
        <button type="button" style={lnk} onClick={() => { setDir({ ...DIR_VACIA, texto, lat, lng }); setErr(""); setEdit(true); }}>{texto ? "Editar" : "Agregar"}</button>
      </span>
    );
  }
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <DireccionInput value={dir} onChange={setDir} inputClass="ventas-input" inputStyle={{ width: "100%", color: "var(--ink)" }} placeholder="Calle y número, comuna" autoFocus />
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button type="button" className="ventas-btn ghost" disabled={busy} onClick={() => setEdit(false)} style={{ whiteSpace: "nowrap" }}>Cancelar</button>
        <button type="button" className="ventas-btn" disabled={busy || dir.texto.trim().length < 5} onClick={guardar} style={{ whiteSpace: "nowrap" }}>{busy ? "Guardando…" : "Guardar"}</button>
      </div>
      {err ? <p style={{ color: "#DC2626", fontSize: 13, margin: 0 }}>{err}</p> : null}
    </div>
  );
}

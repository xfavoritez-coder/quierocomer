"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { marcarCambioCrm } from "../RefrescoCrm";
import DireccionInput, { DIR_VACIA, type Direccion } from "@/components/marketplace/DireccionInput";
import MapaCrm from "./MapaCrm";

// Bloque «Dirección» de la ficha del CRM: la dirección, su mapa y «Abrir en Google Maps». Se agrega o corrige con el
// autocompletar de Google (guarda texto, latitud y longitud con PATCH /api/ventas/crm/[id]).
export default function DireccionCrm({ id, texto, lat, lng }: { id: string; texto: string; lat: number | null; lng: number | null }) {
  const router = useRouter();
  const [edit, setEdit] = useState(false);
  const [dir, setDir] = useState<Direccion>({ ...DIR_VACIA, texto, lat, lng });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // Solo con texto (sin ubicación): el enlace busca la dirección en Google Maps.
  const buscar = (lat == null || lng == null) && texto ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(texto)}` : "";
  const abrir = () => { setDir({ ...DIR_VACIA, texto, lat, lng }); setErr(""); setEdit(true); };

  const guardar = async () => {
    setBusy(true); setErr("");
    try {
      const r = await fetch(`/api/ventas/crm/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address: dir }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo guardar");
      setEdit(false);
      marcarCambioCrm(); router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cf-dir">
      <div className="cf-sec">
        Dirección
        {!edit && texto && <button type="button" className="cf-lnk" onClick={abrir}>Editar</button>}
      </div>
      {edit ? (
        <div style={{ display: "grid", gap: 8 }}>
          <DireccionInput value={dir} onChange={setDir} inputClass="ventas-input" inputStyle={{ width: "100%", color: "var(--ink)" }} placeholder="Calle y número, comuna" autoFocus />
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
            <button type="button" className="ventas-btn ghost" disabled={busy} onClick={() => setEdit(false)} style={{ whiteSpace: "nowrap", padding: "9px 14px", fontSize: 14 }}>Cancelar</button>
            <button type="button" className="ventas-btn" disabled={busy || dir.texto.trim().length < 5} onClick={guardar} style={{ whiteSpace: "nowrap", padding: "9px 14px", fontSize: 14 }}>{busy ? "Guardando…" : "Guardar"}</button>
          </div>
          {err ? <p style={{ color: "#DC2626", fontSize: 13, margin: 0 }}>{err}</p> : null}
        </div>
      ) : texto ? (
        <>
          <div className="cf-dir-v">{texto}</div>
          {lat != null && lng != null ? <MapaCrm lat={lat} lng={lng} /> : <a className="cf-gmaps" href={buscar} target="_blank" rel="noreferrer">Buscar en Google Maps ↗</a>}
        </>
      ) : (
        <button type="button" className="cf-vacia" onClick={abrir}>
          <span>Sin dirección</span><b>+ Agregar</b>
        </button>
      )}
    </div>
  );
}

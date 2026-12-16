"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { marcarCambioCrm } from "../RefrescoCrm";
import { CRM_ESTADOS } from "@/lib/ventas/crm";

// «martes 16 de diciembre, 13:00»
const lindo = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" })}, ${d.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false })}`;
};

// Notas y mensajes del local (arriba, solo si hay) y debajo el estado (lista desplegable) y una nota nueva.
// La nota puede llevar un seguimiento: se marca «Agendar seguimiento» y recién ahí aparece la fecha; se guarda junto
// con la nota (PATCH /api/ventas/crm/[id] con note + crmFollowUpAt). «Borrar cliente» está al final de la ficha.
export default function CrmAcciones({ id, estado, seguimiento, children }: { id: string; estado: string; seguimiento: string | null; children?: React.ReactNode }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"estado" | "nota" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [actual, setActual] = useState(estado);
  const [conSeg, setConSeg] = useState(false);
  const [fecha, setFecha] = useState("");
  const st = CRM_ESTADOS.find((e) => e.id === actual);
  const pendiente = !!seguimiento && new Date(seguimiento).getTime() > Date.now();

  const guardar = async (cambio: { crmStatus?: string; note?: string; crmFollowUpAt?: string }, que: "estado" | "nota") => {
    setBusy(que); setError(null);
    try {
      const r = await fetch(`/api/ventas/crm/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cambio) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo guardar");
      if (que === "nota") { setNota(""); setConSeg(false); setFecha(""); }
      marcarCambioCrm(); router.refresh();
    } catch (e) {
      setError((e as Error).message);
      if (cambio.crmStatus) setActual(estado);
    } finally {
      setBusy(null);
    }
  };

  const guardarNota = () => {
    if (conSeg && !fecha) { setError("Elige la fecha del seguimiento"); return; }
    if (!nota.trim() && !conSeg) return;
    guardar({ ...(nota.trim() ? { note: nota.trim() } : {}), ...(conSeg && fecha ? { crmFollowUpAt: new Date(fecha).toISOString() } : {}) }, "nota");
  };

  return (
    <div className="crm-card crm-seg">
      {children ? <div className="crm-seg-notas"><h2>Notas y mensajes</h2>{children}</div> : null}

      <label className="crm-seg-est">
        <span>Estado</span>
        <select className="crm-sel" value={actual} disabled={busy === "estado"} style={{ color: st?.color }}
          onChange={(e) => { const v = e.target.value; setActual(v); guardar({ crmStatus: v }, "estado"); }}>
          {!st && <option value={actual}>{actual}</option>}
          {CRM_ESTADOS.map((e) => <option key={e.id} value={e.id} style={{ color: "#57534E" }}>{e.label}</option>)}
        </select>
      </label>

      <form onSubmit={(e) => { e.preventDefault(); guardarNota(); }} style={{ display: "grid", gap: 10 }}>
        <label htmlFor="crm-nota" className="crm-seg-k">Nueva nota</label>
        <textarea id="crm-nota" className="ventas-input" rows={3} maxLength={2000} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Qué conversaron, qué le interesa, cuándo volver a llamar…" style={{ resize: "vertical", color: "var(--ink)" }} />
        <label className="crm-chk">
          <input type="checkbox" checked={conSeg} onChange={(e) => { setConSeg(e.target.checked); setError(null); }} />
          <span>Agendar seguimiento{pendiente && !conSeg ? <em> · ya tiene uno el {lindo(seguimiento!)}</em> : null}</span>
        </label>
        {conSeg && (
          <input className="ventas-input" type="datetime-local" value={fecha} onChange={(e) => { setFecha(e.target.value); setError(null); }} aria-label="Fecha del seguimiento" style={{ color: "var(--ink)" }} autoFocus />
        )}
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button className="ventas-btn" disabled={!!busy || (!nota.trim() && !(conSeg && fecha))} style={{ whiteSpace: "nowrap" }}>{busy === "nota" ? "Guardando…" : "Guardar nota"}</button>
        </div>
      </form>
      {error && <p style={{ color: "#DC2626", fontSize: 14, margin: 0 }}>{error}</p>}
    </div>
  );
}

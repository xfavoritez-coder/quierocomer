"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CRM_ESTADOS } from "@/lib/ventas/crm";

const aInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

// Estado, seguimiento y nueva nota de un local del CRM (PATCH /api/ventas/crm/[id]).
export default function CrmAcciones({ id, estado, seguimiento }: { id: string; estado: string; seguimiento: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [fecha, setFecha] = useState(aInput(seguimiento));

  const guardar = async (cambio: { crmStatus?: string; crmFollowUpAt?: string | null; note?: string }, que: string) => {
    setBusy(que); setError(null);
    try {
      const r = await fetch(`/api/ventas/crm/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cambio) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo guardar");
      if (cambio.note) setNota("");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="crm-card" style={{ display: "grid", gap: 18 }}>
      <div>
        <h2>Estado</h2>
        <div className="crm-estados" role="group" aria-label="Estado del local">
          {CRM_ESTADOS.map((e) => (
            <button key={e.id} type="button" aria-pressed={estado === e.id} disabled={!!busy} style={{ color: e.color }} onClick={() => estado !== e.id && guardar({ crmStatus: e.id }, "estado")}>{e.label}</button>
          ))}
        </div>
      </div>

      <div>
        <h2>Próximo seguimiento</h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input className="ventas-input" type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} style={{ flex: "1 1 200px", width: "auto", color: "var(--ink)" }} aria-label="Fecha de seguimiento" />
          <button type="button" className="ventas-btn" style={{ background: "#FEAC01", color: "#3B2400" }} disabled={!!busy || !fecha || fecha === aInput(seguimiento)} onClick={() => guardar({ crmFollowUpAt: new Date(fecha).toISOString() }, "fecha")}>{busy === "fecha" ? "Guardando…" : "Agendar"}</button>
          {seguimiento && <button type="button" className="ventas-btn ghost" disabled={!!busy} onClick={() => { setFecha(""); guardar({ crmFollowUpAt: null }, "fecha"); }}>Quitar</button>}
        </div>
      </div>

      <form onSubmit={(e) => { e.preventDefault(); if (nota.trim()) guardar({ note: nota.trim() }, "nota"); }}>
        <h2>Nueva nota</h2>
        <textarea className="ventas-input" rows={3} maxLength={2000} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Qué conversaron, qué le interesa, cuándo volver a llamar…" style={{ resize: "vertical", color: "var(--ink)" }} />
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
          <button className="ventas-btn" style={{ background: "#FEAC01", color: "#3B2400" }} disabled={!!busy || !nota.trim()}>{busy === "nota" ? "Guardando…" : "Guardar nota"}</button>
        </div>
      </form>
      {error && <p style={{ color: "#DC2626", fontSize: 14, margin: 0 }}>{error}</p>}
    </div>
  );
}

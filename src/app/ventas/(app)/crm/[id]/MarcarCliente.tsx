"use client";
// Ficha del CRM (dueño, dic 2026): marcar a mano que un local ya es cliente de QuieroComer aunque su plan no
// aparezca pagado en el sistema (ej. Treino). Usa el estado «Cliente QuieroComer» (cliente_qc), así no se agrega
// nada nuevo a la base: con ese estado la ficha y el filtro «Clientes QuieroComer» lo cuentan como cliente.
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function MarcarCliente({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const marcar = async () => {
    setBusy(true); setError(null);
    try {
      const r = await fetch(`/api/ventas/crm/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ crmStatus: "cliente_qc" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo guardar");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div style={{ marginTop: 12 }}>
      <button type="button" className="ventas-btn" onClick={marcar} disabled={busy} style={{ width: "100%", justifyContent: "center", whiteSpace: "nowrap" }}>
        {busy ? "Guardando…" : "Sí es cliente de QuieroComer"}
      </button>
      {error && <p style={{ margin: "6px 0 0", fontSize: 13, color: "#DC2626" }}>{error}</p>}
    </div>
  );
}

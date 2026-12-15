"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { motivoCarta } from "@/lib/ventas/motivo-carta";

// «Reintentar» la carta que no se pudo leer, desde la ficha del CRM (dueño, dic 2026). Usa el mismo conversor que
// «Sube tu carta» y el botón de /admin/funnel (POST /api/subircarta/process). Si sale bien, el dueño recibe el correo
// de siempre con su carta lista.
export default function ReintentarCarta({ id }: { id: string }) {
  const router = useRouter();
  const [estado, setEstado] = useState<"listo" | "procesando" | "error">("listo");
  const [error, setError] = useState("");

  const reintentar = async () => {
    setEstado("procesando"); setError("");
    try {
      const r = await fetch("/api/subircarta/process", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leadId: id }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(motivoCarta(d.error) || `Error ${r.status}`); setEstado("error"); }
      else setEstado("listo");
    } catch {
      setError("Se cortó la conexión; revisa en unos minutos si quedó lista."); setEstado("error");
    }
    router.refresh();
  };

  if (estado === "procesando") return <small className="cf-err" style={{ color: "var(--ink-2)" }}>Leyendo la carta de nuevo… puede tardar unos minutos.</small>;
  return (
    <span style={{ display: "grid", gap: 4, justifyItems: "start" }}>
      {estado === "error" && <small className="cf-err">Volvió a fallar: {error}</small>}
      <button type="button" onClick={reintentar} style={{ background: "none", border: 0, padding: 0, font: "inherit", fontWeight: 700, color: "var(--brown)", cursor: "pointer", whiteSpace: "nowrap" }}>Reintentar ↻</button>
    </span>
  );
}

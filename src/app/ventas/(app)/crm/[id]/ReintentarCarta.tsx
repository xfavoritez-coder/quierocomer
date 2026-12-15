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

  const leyendo = estado === "procesando";
  return (
    <>
      {estado === "error" && <p className="cf-fallo-err">Volvió a fallar: {error}</p>}
      <div className="cf-fallo-acc">
        <button type="button" className="cf-reint" onClick={reintentar} disabled={leyendo}>
          {leyendo ? <span className="cf-spin" aria-hidden="true" /> : <span aria-hidden="true">↻</span>}
          {leyendo ? "Leyendo la carta…" : "Reintentar"}
        </button>
        {leyendo && <small>Puede tardar unos minutos</small>}
      </div>
    </>
  );
}

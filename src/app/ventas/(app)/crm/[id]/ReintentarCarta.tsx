"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { marcarCambioCrm } from "../RefrescoCrm";
import { motivoCarta } from "@/lib/ventas/motivo-carta";

// «Reintentar» la carta que no se pudo leer, desde la ficha del CRM (dueño, dic 2026). Usa el mismo conversor que
// «Sube tu carta» y el botón de /admin/funnel (POST /api/subircarta/process). Si sale bien, el dueño recibe el correo
// de siempre con su carta lista. «Probar con otro link» sirve cuando el dueño dejó un link que no es su carta (su blog,
// Instagram…): se cambia el link (queda anotado el anterior) y se lee al tiro.
export default function ReintentarCarta({ id }: { id: string }) {
  const router = useRouter();
  const [estado, setEstado] = useState<"listo" | "procesando" | "error">("listo");
  const [error, setError] = useState("");
  const [otro, setOtro] = useState<string | null>(null);

  const reintentar = async (link?: string) => {
    setEstado("procesando"); setError("");
    try {
      if (link !== undefined) {
        const c = await fetch(`/api/ventas/crm/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cartaUrl: link }) });
        const cd = await c.json().catch(() => ({}));
        if (!c.ok) { setError(cd.error || `Error ${c.status}`); setEstado("error"); return; }
        setOtro(null);
      }
      const r = await fetch("/api/subircarta/process", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leadId: id }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(motivoCarta(d.error) || `Error ${r.status}`); setEstado("error"); }
      else setEstado("listo");
    } catch {
      setError("Se cortó la conexión; revisa en unos minutos si quedó lista."); setEstado("error");
    }
    marcarCambioCrm(); router.refresh();
  };

  const leyendo = estado === "procesando";
  return (
    <>
      {estado === "error" && <p className="cf-fallo-err">{otro !== null ? error : `Volvió a fallar: ${error}`}</p>}
      {otro !== null && !leyendo ? (
        <form className="cf-otro" onSubmit={(e) => { e.preventDefault(); if (otro.trim()) reintentar(/^https?:\/\//i.test(otro.trim()) ? otro.trim() : `https://${otro.trim()}`); }}>
          <input type="text" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} autoFocus placeholder="Pega el link de su carta o tienda" value={otro} onChange={(e) => setOtro(e.target.value)} />
          <div className="cf-fallo-acc">
            <button type="submit" className="cf-reint" disabled={!otro.trim()}>Leer este link</button>
            <button type="button" className="cf-lnk" onClick={() => { setOtro(null); setError(""); setEstado("listo"); }}>Cancelar</button>
          </div>
        </form>
      ) : (
        <div className="cf-fallo-acc">
          <button type="button" className="cf-reint" onClick={() => reintentar()} disabled={leyendo}>
            {leyendo ? <span className="cf-spin" aria-hidden="true" /> : <span aria-hidden="true">↻</span>}
            {leyendo ? "Leyendo la carta…" : "Reintentar"}
          </button>
          {leyendo ? <small>Puede tardar unos minutos</small> : <button type="button" className="cf-lnk" onClick={() => { setOtro(""); setError(""); setEstado("listo"); }}>Probar con otro link</button>}
        </div>
      )}
    </>
  );
}

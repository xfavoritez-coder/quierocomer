"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

const TANDA = 4;

// «Buscar direcciones en Google» (solo administradores): manda los locales sin ubicación de a pocos a
// /api/ventas/crm/ubicar y muestra el avance. Lo que no aparece se puede agregar a mano desde la ficha.
export default function UbicarGoogle({ ids }: { ids: string[] }) {
  const router = useRouter();
  const [estado, setEstado] = useState<"listo" | "buscando" | "fin">("listo");
  const [hechos, setHechos] = useState(0);
  const [ok, setOk] = useState(0);
  const [error, setError] = useState("");
  const parar = useRef(false);

  const buscar = async () => {
    parar.current = false;
    setEstado("buscando"); setHechos(0); setOk(0); setError("");
    let h = 0, k = 0;
    for (let i = 0; i < ids.length && !parar.current; i += TANDA) {
      const tanda = ids.slice(i, i + TANDA);
      try {
        const r = await fetch("/api/ventas/crm/ubicar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: tanda }) });
        const d = await r.json().catch(() => ({}));
        const res = (d.resultados ?? []) as { ok: boolean }[];
        k += res.filter((x) => x.ok).length;
        if (!r.ok) { setError(d.error || "Google no respondió"); h += res.length; setHechos(h); setOk(k); break; }
        h += tanda.length;
      } catch {
        setError("Se cortó la conexión"); break;
      }
      setHechos(h); setOk(k);
    }
    setEstado("fin");
    router.refresh();
  };

  const total = ids.length;
  const pct = total ? Math.round((hechos / total) * 100) : 0;
  return (
    <div className="crm-ubicar">
      <div style={{ minWidth: 0, flex: "1 1 260px" }}>
        {estado === "listo" && <>
          <b>{total === 1 ? "1 local no tiene" : `${total} locales no tienen`} ubicación en el mapa</b>
          <small>Se buscan en Google: si tienen una dirección escrita se ubica; si no, se busca el local por su nombre y comuna y solo se guarda si el nombre calza.</small>
        </>}
        {estado === "buscando" && <>
          <b>Buscando en Google… {hechos} de {total}</b>
          <small>{ok} {ok === 1 ? "encontrada" : "encontradas"} hasta ahora. Puedes dejar esta pantalla abierta.</small>
          <div className="barra"><i style={{ width: `${pct}%` }} /></div>
        </>}
        {estado === "fin" && <>
          <b>Listo: {ok} {ok === 1 ? "dirección encontrada" : "direcciones encontradas"}</b>
          <small>{error ? `${error}. ` : ""}{hechos - ok > 0 ? `${hechos - ok} no aparecieron en Google: agrégalas a mano desde su ficha (abajo, «Sin ubicación»).` : "Ya quedaron en el mapa."}</small>
        </>}
      </div>
      {estado === "buscando"
        ? <button type="button" className="ventas-btn ghost" onClick={() => { parar.current = true; }} style={{ whiteSpace: "nowrap" }}>Detener</button>
        : estado === "listo" && <button type="button" className="ventas-btn" onClick={buscar} style={{ whiteSpace: "nowrap" }}>Buscar en Google</button>}
    </div>
  );
}

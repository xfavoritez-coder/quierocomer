"use client";
// Sección de /admin/experimento: la valoración propia de QuieroComer (encuesta a quienes pidieron por QuieroComer).
import { useEffect, useState } from "react";

type Op = { local: string; nombreLocal: string; estrellas: number; comentario: string | null; creado: string; correo: boolean };
type Loc = { local: string; nombre: string; n: number; promedio: number; publico: boolean };
type D = { promedio: number | null; total: number; lista: Op[]; locales: Loc[]; minimo: number };
const est = (n: number) => "★".repeat(Math.round(n)) + "☆".repeat(5 - Math.round(n));
const fecha = (s: string) => new Date(s).toLocaleDateString("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" });

export default function ValoracionesQC() {
  const [d, setD] = useState<D | null>(null);
  const [err, setErr] = useState(false);
  const [ver, setVer] = useState(15);
  useEffect(() => { fetch("/api/admin/experimento/valoraciones", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject())).then(setD).catch(() => setErr(true)); }, []);
  return (
    <div className="ex-card">
      <h2>Valoración QuieroComer</h2>
      {err ? <p className="ex-nota">No pudimos cargar las valoraciones.</p> : !d ? <p className="ex-nota">Cargando…</p> : !d.total ? (
        <p className="ex-nota">Todavía no hay opiniones. Llegan cuando alguien pide desde /demo y responde «¿Cómo salió tu pedido?» (en la página o por correo).</p>
      ) : (
        <>
          <p style={{ margin: "0 0 12px", fontSize: 14 }}><b style={{ fontSize: 22 }}>{(d.promedio ?? 0).toFixed(1).replace(".", ",")}</b> <span style={{ color: "#FEAC01" }}>{est(d.promedio ?? 0)}</span> · {d.total} opiniones en total</p>
          <div className="ex-tw"><table className="ex-t">
            <thead><tr><th>Local</th><th>Nota</th><th>Opiniones</th><th>En QuieroComer</th></tr></thead>
            <tbody>{d.locales.map((l) => <tr key={l.local}><td>{l.nombre}</td><td>{l.promedio.toFixed(1).replace(".", ",")} <span style={{ color: "#FEAC01" }}>★</span></td><td>{l.n}</td><td>{l.publico ? "Se muestra" : `Falta${d.minimo - l.n === 1 ? "" : "n"} ${d.minimo - l.n}`}</td></tr>)}</tbody>
          </table></div>
          <h2 style={{ marginTop: 18 }}>Últimas opiniones</h2>
          <div style={{ display: "grid", gap: 0 }}>
            {d.lista.slice(0, ver).map((o, i) => (
              <div key={i} style={{ padding: "10px 0", borderTop: "1px solid #F1EFEA", fontSize: 14 }}>
                <span style={{ color: "#FEAC01" }}>{est(o.estrellas)}</span> <b>{o.nombreLocal}</b> <span style={{ color: "#A8A29E", fontSize: 12.5 }}>· {fecha(o.creado)} · {o.correo ? "por correo" : "en la página"}</span>
                {o.comentario ? <div style={{ marginTop: 3, color: "#57534E" }}>{o.comentario}</div> : null}
              </div>
            ))}
          </div>
          {d.lista.length > ver ? <button className="ex-out" onClick={() => setVer((v) => v + 30)}>Ver más ({d.lista.length - ver})</button> : null}
        </>
      )}
      <p className="ex-nota">Nota propia de QuieroComer: solo la dan quienes pidieron por QuieroComer. El público ve solo las estrellas, desde {d?.minimo ?? 3} opiniones. El local ve su nota y comentarios en Tienda online › Encuestas (sin poder borrar).</p>
    </div>
  );
}

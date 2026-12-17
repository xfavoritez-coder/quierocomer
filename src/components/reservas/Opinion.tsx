"use client";
// «¿Qué te pareció?» (dic 2026): el comensal llega desde las estrellas del correo (?n=1..5). La nota se guarda al
// tiro. Con la nota alta (5★ por defecto, configurable) se le invita a dejar la reseña en Google; con menos, se le
// pide contar qué mejorar y eso queda como reseña interna del local (Reservas › Reseñas), no se publica.
import { useEffect, useRef, useState } from "react";
import type { VistaReserva } from "@/lib/reservas/vista";
import { EstilosReserva, Cabecera, IcoCheck } from "./comun";

const TXT = ["", "Muy mala", "Mala", "Regular", "Buena", "Excelente"];

function Estrella({ on }: { on: boolean }) {
  return <svg viewBox="0 0 24 24" aria-hidden><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4L2.8 9.5l6.4-.8z" fill={on ? "#FEAC01" : "#E7E5E4"} /></svg>;
}

export default function Opinion({ inicial, n }: { inicial: VistaReserva; n: number | null }) {
  const [v, setV] = useState(inicial);
  const [nota, setNota] = useState<number>(n || inicial.nota || 0);
  const [texto, setTexto] = useState(inicial.opinion || "");
  const [google, setGoogle] = useState<string | null>(null);
  const [fase, setFase] = useState<"elegir" | "contar" | "gracias">(n ? "contar" : "elegir");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const hecho = useRef(false);
  const l = v.local;
  const alta = nota >= v.googleDesde && l.google;

  async function guardar(nn: number, opinion?: string) {
    setEnviando(true); setError("");
    try {
      const res = await fetch(`/api/reservas/gestion/${encodeURIComponent(v.token)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: "opinion", nota: nn, ...(opinion != null ? { opinion } : {}) }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setError(j.error || "No pudimos guardar tu opinión."); return false; }
      setV(j); setGoogle(j.google || null);
      return true;
    } catch { setError("Sin conexión. Revisa tu internet e intenta de nuevo."); return false; } finally { setEnviando(false); }
  }

  useEffect(() => {
    if (hecho.current || !n || !v.puedeOpinar) return;
    hecho.current = true;
    void guardar(n);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const elegir = (k: number) => { setNota(k); setFase("contar"); void guardar(k); };
  const enviar = async () => { if (await guardar(nota, texto)) setFase("gracias"); };

  return (
    <div className="rv" style={{ ["--c" as string]: l.color }}>
      <EstilosReserva />
      <div className="rv-caja">
        <Cabecera nombre={l.nombre} sub={l.sucursal} logoUrl={l.logoUrl} />
        <div className="rv-paso" style={{ textAlign: "center" }}>
          {!v.puedeOpinar ? (
            <>
              <h1 className="rv-h">Podrás opinar después de tu visita</h1>
              <a className="rv-btn g" href={`/reserva/${v.token}`}>Ver mi reserva</a>
            </>
          ) : fase === "gracias" ? (
            <div className="rv-ok">
              <div className="rv-ok-c"><IcoCheck /></div>
              <h1 className="rv-h" style={{ margin: 0 }}>¡Gracias por contarnos!</h1>
              <p className="rv-nota">Tu opinión le llega directo al equipo de {l.nombre}. No se publica.</p>
            </div>
          ) : (
            <>
              <h1 className="rv-h">¿Qué te pareció tu visita?</h1>
              <div className="rv-estrellas" role="radiogroup" aria-label="Nota">
                {[1, 2, 3, 4, 5].map((k) => (
                  <button key={k} role="radio" aria-checked={nota === k} aria-label={`${k} ${k === 1 ? "estrella" : "estrellas"}`} onClick={() => elegir(k)}><Estrella on={k <= nota} /></button>
                ))}
              </div>
              <div style={{ minHeight: 22, fontWeight: 700, color: "var(--ink2)" }}>{TXT[nota]}</div>
              {fase === "contar" && nota > 0 && (alta ? (
                <div style={{ marginTop: 12 }}>
                  <p style={{ fontWeight: 700, margin: "0 0 4px" }}>¡Qué bueno que te gustó!</p>
                  <p className="rv-nota" style={{ marginTop: 0 }}>¿Nos ayudas contándolo en Google? Son 30 segundos y nos ayuda muchísimo.</p>
                  {google ? <a className="rv-btn" href={google} target="_blank" rel="noreferrer">Escribir reseña en Google</a>
                    : <button className="rv-btn" disabled>{enviando ? "Un momento…" : "Escribir reseña en Google"}</button>}
                </div>
              ) : (
                <div style={{ marginTop: 12, textAlign: "left" }}>
                  <label className="rv-f" htmlFor="rv-op">{nota >= 4 ? "¿Algo que podríamos hacer mejor?" : "Cuéntanos qué pasó para mejorarlo"}</label>
                  <textarea className="rv-i" id="rv-op" rows={4} maxLength={1500} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="La comida, la atención, los tiempos…" />
                  <button className="rv-btn" disabled={enviando} onClick={enviar}>{enviando ? "Enviando…" : "Enviar"}</button>
                  <p className="rv-nota">Tu opinión le llega solo al equipo de {l.nombre}. No se publica.</p>
                </div>
              ))}
              {error && <p className="rv-error">{error}</p>}
            </>
          )}
        </div>
        <div className="rv-powered">Reservas con QuieroComer</div>
      </div>
    </div>
  );
}

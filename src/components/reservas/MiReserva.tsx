"use client";
// «Mi reserva» (dic 2026): la página del link del correo. El comensal ve su reserva y la confirma, la cambia o la
// cancela sin cuenta. Desde el correo «¿Vienes?»: ?r=si confirma al tiro; ?r=no pregunta antes de cancelar (así un
// antivirus que abre los links no cancela nada).
import { useEffect, useRef, useState } from "react";
import type { VistaReserva } from "@/lib/reservas/vista";
import ReservarApp from "./ReservarApp";
import { EstilosReserva, Cabecera, fechaLarga, linkCalendario, IcoCheck } from "./comun";

const ESTADO: Record<string, { t: string; k: "" | "ok" | "mal" }> = {
  solicitada: { t: "Por aprobar", k: "" }, reservada: { t: "Reservada", k: "ok" }, confirmada: { t: "Confirmada", k: "ok" },
  llego: { t: "Llegaste", k: "ok" }, sentado: { t: "En la mesa", k: "ok" }, termino: { t: "Visita terminada", k: "" },
  no_llego: { t: "No llegaste", k: "mal" }, cancelada: { t: "Cancelada", k: "mal" }, rechazada: { t: "No aceptada", k: "mal" },
};

export default function MiReserva({ inicial, base, r: pedido }: { inicial: VistaReserva; base: string; r: string | null }) {
  const [v, setV] = useState(inicial);
  const [cambiando, setCambiando] = useState(false);
  const [preguntar, setPreguntar] = useState(pedido === "no" && inicial.editable);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const hecho = useRef(false);
  const l = v.local;

  async function accion(a: "si" | "no") {
    setEnviando(true); setError("");
    try {
      const res = await fetch(`/api/reservas/gestion/${encodeURIComponent(v.token)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accion: a }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setError(j.error || "No pudimos guardar tu respuesta."); return; }
      setV(j); setPreguntar(false);
      setMsg(a === "si" ? "¡Gracias por confirmar! Te esperamos." : "Listo, cancelamos tu reserva. Te enviamos la confirmación por correo.");
    } catch { setError("Sin conexión. Revisa tu internet e intenta de nuevo."); } finally { setEnviando(false); }
  }

  useEffect(() => {
    if (hecho.current) return;
    hecho.current = true;
    if (pedido === "si" && inicial.editable && inicial.respuesta !== "si") void accion("si");
    else if (pedido === "si" && inicial.respuesta === "si") setMsg("Ya habías confirmado. ¡Te esperamos!");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (cambiando) {
    return (
      <ReservarApp
        locales={[{ id: l.id, nombre: l.nombre, sucursal: l.sucursal, logoUrl: l.logoUrl, color: l.color, direccion: l.direccion, whatsapp: l.whatsapp, telefono: l.telefono, maxOnline: l.maxOnline, aviso: "", abierta: true, duracion: l.duracion }]}
        marca={null} base={base}
        cambio={{ token: v.token, personas: v.personas, onVolver: () => setCambiando(false), onListo: (n) => { setV(n); setCambiando(false); setMsg("¡Listo! Cambiamos tu reserva y te enviamos la confirmación."); } }}
      />
    );
  }

  const e = ESTADO[v.estado] || { t: v.estado, k: "" as const };
  const activa = ["solicitada", "reservada", "confirmada"].includes(v.estado);
  const contacto = l.whatsapp ? `https://wa.me/${l.whatsapp.replace(/\D/g, "")}` : l.telefono ? `tel:${l.telefono.replace(/[^\d+]/g, "")}` : null;
  const porConfirmar = v.editable && v.pidioConfirmacion && !v.respuesta;

  return (
    <div className="rv" style={{ ["--c" as string]: l.color }}>
      <EstilosReserva />
      <div className="rv-caja">
        <Cabecera nombre={l.nombre} sub={[l.sucursal, l.direccion].filter(Boolean).join(" · ")} logoUrl={l.logoUrl} />
        <div className="rv-paso">
          {msg && (
            <div className="rv-ok" style={{ paddingTop: 4 }}>
              <div className="rv-ok-c"><IcoCheck /></div>
              <p style={{ margin: 0, fontWeight: 700 }}>{msg}</p>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: msg ? 10 : 6 }}>
            <h1 className="rv-h" style={{ margin: 0 }}>Tu reserva</h1>
            <span className={`rv-estado ${e.k}`}>{porConfirmar ? "Falta confirmar" : e.t}</span>
          </div>
          <div className="rv-ficha">
            <b>{fechaLarga(v.fecha)} · {v.hora}</b>
            <span>{v.personas} {v.personas === 1 ? "persona" : "personas"} · a nombre de {v.nombre}</span>
            <small>Código {v.codigo}</small>
          </div>

          {preguntar ? (
            <div style={{ marginTop: 10 }}>
              <p style={{ fontWeight: 700, margin: "10px 0 0" }}>¿Seguro que quieres cancelar?</p>
              <p className="rv-nota" style={{ marginTop: 4 }}>Así liberamos la mesa para otra persona.</p>
              <button className="rv-btn" disabled={enviando} onClick={() => accion("no")}>{enviando ? "Cancelando…" : "Sí, cancelar reserva"}</button>
              <button className="rv-btn g" onClick={() => setPreguntar(false)}>No, mantener</button>
            </div>
          ) : (
            <div className="rv-acc">
              {porConfirmar && <button className="rv-btn" disabled={enviando} onClick={() => accion("si")}>Sí, voy</button>}
              {v.editable && <button className="rv-btn g" onClick={() => { setMsg(""); setCambiando(true); }}>Cambiar día, hora o personas</button>}
              {activa && v.estado !== "solicitada" && <a className="rv-btn g" href={linkCalendario({ fecha: v.fecha, hora: v.hora, duracionMin: v.duracionMin, personas: v.personas }, l)} target="_blank" rel="noreferrer">Agregar a mi calendario</a>}
              {activa && l.mapsUrl && <a className="rv-btn g" href={l.mapsUrl} target="_blank" rel="noreferrer">Cómo llegar</a>}
              {v.puedeOpinar && <a className="rv-btn g" href={`/reserva/${v.token}/opinion`}>{v.nota ? "Cambiar mi opinión" : "¿Qué te pareció?"}</a>}
              {!activa && !v.puedeOpinar && <a className="rv-btn" href={l.urlReservar}>Hacer una nueva reserva</a>}
              {v.editable && <button className="rv-btn g" style={{ color: "#B91C1C" }} onClick={() => { setMsg(""); setPreguntar(true); }}>Cancelar reserva</button>}
            </div>
          )}
          {error && <p className="rv-error">{error}</p>}
          {contacto && <p className="rv-nota" style={{ textAlign: "center" }}>¿Dudas? <a href={contacto} target="_blank" rel="noreferrer">Escríbenos</a></p>}
        </div>
        <div className="rv-powered">Reservas con QuieroComer</div>
      </div>
    </div>
  );
}

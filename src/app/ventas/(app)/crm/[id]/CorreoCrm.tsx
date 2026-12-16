"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { marcarCambioCrm } from "../RefrescoCrm";

// «Correo» de la ficha del CRM (dueño, dic 2026): escribir y enviar un correo al dueño desde ventas@quierocomer.com,
// a mano o partiendo de una plantilla. Las plantillas usan {local} {nombre} {vendedor} {carta}; al elegir una se
// reemplazan con los datos del local para que el vendedor vea exactamente lo que se va a enviar. «Guardar como
// plantilla» hace lo contrario: cambia los datos del local por las variables para que sirva con cualquier local.
type Plantilla = { id: string; nombre: string; asunto: string; cuerpo: string; editable: boolean };
type Props = { id: string; para: string; local: string; nombre: string; vendedor: string; carta: string };

export default function CorreoCrm(p: Props) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button type="button" className="ventas-btn ghost" onClick={() => setAbierto(true)}>Correo</button>
      {abierto && <Redactor {...p} cerrar={() => setAbierto(false)} />}
    </>
  );
}

function Redactor({ id, para, local, nombre, vendedor, carta, cerrar }: Props & { cerrar: () => void }) {
  const router = useRouter();
  const [plantillas, setPlantillas] = useState<Plantilla[] | null>(null);
  const [activa, setActiva] = useState<string | null>(null);
  const [asunto, setAsunto] = useState("");
  const [cuerpo, setCuerpo] = useState("");
  const [estado, setEstado] = useState<"" | "enviando" | "enviado">("");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [guardando, setGuardando] = useState<string | null>(null); // nombre de la plantilla nueva (null = cerrado)
  const [quitar, setQuitar] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const cuerpoRef = useRef<HTMLTextAreaElement>(null);

  const vars: [string, string][] = [["{local}", local], ["{nombre}", nombre || local], ["{vendedor}", vendedor], ["{carta}", carta]];
  const personalizar = (t: string) => {
    let s = carta ? t : t.split("\n").filter((l) => !l.includes("{carta}")).join("\n").replace(/\n{3,}/g, "\n\n");
    for (const [k, v] of vars) s = s.split(k).join(v);
    return s.trim();
  };
  // Al revés: los datos de este local pasan a ser variables (los más largos primero, para no cortar palabras).
  const generalizar = (t: string) => {
    let s = t;
    for (const [k, v] of [...vars].filter(([, v]) => v.trim().length > 1).sort((a, b) => b[1].length - a[1].length)) s = s.split(v).join(k);
    return s;
  };

  useEffect(() => {
    fetch("/api/ventas/correos/plantillas").then((r) => r.json()).then((d) => setPlantillas(d.plantillas || [])).catch(() => setPlantillas([]));
  }, []);

  const escrito = !!(asunto.trim() || cuerpo.trim());
  const salir = () => { if (estado !== "enviando" && !ocupado) cerrar(); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !escrito) salir(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const usar = (pl: Plantilla) => {
    setActiva(pl.id); setQuitar(false); setGuardando(null); setError(""); setAviso("");
    setAsunto(personalizar(pl.asunto)); setCuerpo(personalizar(pl.cuerpo));
    setTimeout(() => cuerpoRef.current?.focus(), 0);
  };
  const actual = plantillas?.find((x) => x.id === activa) || null;

  const pedir = async (url: string, method: string, body?: object) => {
    const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
    return d;
  };

  const enviar = async () => {
    if (!asunto.trim() || !cuerpo.trim()) { setError("Escribe el asunto y el mensaje"); return; }
    setEstado("enviando"); setError(""); setAviso("");
    try {
      await pedir(`/api/ventas/crm/${id}/correo`, "POST", { asunto, cuerpo });
      setEstado("enviado");
      marcarCambioCrm(); router.refresh();
      setTimeout(cerrar, 1400);
    } catch (e) { setError((e as Error).message); setEstado(""); }
  };

  const guardarNueva = async () => {
    const n = (guardando || "").trim();
    if (!n) return;
    setOcupado(true); setError("");
    try {
      const d = await pedir("/api/ventas/correos/plantillas", "POST", { nombre: n, asunto: generalizar(asunto), cuerpo: generalizar(cuerpo) });
      setPlantillas((xs) => [...(xs || []), d.plantilla]); setActiva(d.plantilla.id); setGuardando(null);
      setAviso(`Plantilla «${n}» guardada`);
    } catch (e) { setError((e as Error).message); }
    setOcupado(false);
  };
  const actualizar = async () => {
    if (!actual) return;
    setOcupado(true); setError("");
    const nueva = { nombre: actual.nombre, asunto: generalizar(asunto), cuerpo: generalizar(cuerpo) };
    try {
      await pedir(`/api/ventas/correos/plantillas/${actual.id}`, "PATCH", nueva);
      setPlantillas((xs) => (xs || []).map((x) => (x.id === actual.id ? { ...x, ...nueva } : x)));
      setAviso(`Plantilla «${actual.nombre}» actualizada`);
    } catch (e) { setError((e as Error).message); }
    setOcupado(false);
  };
  const borrar = async () => {
    if (!actual) return;
    setOcupado(true); setError("");
    try {
      await pedir(`/api/ventas/correos/plantillas/${actual.id}`, "DELETE");
      setPlantillas((xs) => (xs || []).filter((x) => x.id !== actual.id)); setActiva(null); setQuitar(false);
      setAviso(`Plantilla «${actual.nombre}» quitada`);
    } catch (e) { setError((e as Error).message); }
    setOcupado(false);
  };

  const enviando = estado === "enviando";
  return (
    <div className="cm-fondo" role="dialog" aria-modal="true" aria-labelledby="cm-t" onClick={() => !escrito && salir()}>
      <div className="cm-caja" onClick={(e) => e.stopPropagation()}>
        <div className="cm-cab">
          <div style={{ minWidth: 0 }}>
            <h3 id="cm-t">Nuevo correo</h3>
            <p>Para <b>{para}</b> · desde ventas@quierocomer.com</p>
          </div>
          <button type="button" className="cm-x" onClick={salir} aria-label="Cerrar">×</button>
        </div>

        {estado === "enviado" ? (
          <div className="cm-ok"><b>Correo enviado</b><span>Quedó guardado en las notas del local.</span></div>
        ) : (
          <>
            <div className="cm-chips" aria-label="Plantillas">
              {plantillas === null ? <span className="cm-cargando">Cargando plantillas…</span>
                : plantillas.length === 0 ? <span className="cm-cargando">Sin plantillas todavía</span>
                : plantillas.map((pl) => (
                  <button key={pl.id} type="button" className={`cm-chip${pl.id === activa ? " on" : ""}`} onClick={() => usar(pl)} disabled={enviando}>{pl.nombre}</button>
                ))}
            </div>

            <label className="cm-campo">
              <span>Asunto</span>
              <input value={asunto} onChange={(e) => setAsunto(e.target.value)} maxLength={200} disabled={enviando} placeholder="Asunto del correo" />
            </label>
            <label className="cm-campo">
              <span>Mensaje</span>
              <textarea ref={cuerpoRef} value={cuerpo} onChange={(e) => setCuerpo(e.target.value)} maxLength={8000} rows={11} disabled={enviando} placeholder={`Hola ${nombre || local}:\n\n…`} />
            </label>

            {guardando !== null ? (
              <form className="cm-guardar" onSubmit={(e) => { e.preventDefault(); guardarNueva(); }}>
                <input autoFocus value={guardando} onChange={(e) => setGuardando(e.target.value)} maxLength={60} placeholder="Nombre de la plantilla" />
                <button type="submit" className="ventas-btn ghost" disabled={ocupado || !guardando.trim()}>{ocupado ? "Guardando…" : "Guardar"}</button>
                <button type="button" className="cf-lnk" onClick={() => setGuardando(null)}>Cancelar</button>
              </form>
            ) : quitar && actual ? (
              <div className="cm-plant">
                <span>¿Quitar «{actual.nombre}»?</span>
                <button type="button" className="cf-lnk cm-rojo" onClick={borrar} disabled={ocupado}>Sí, quitar</button>
                <button type="button" className="cf-lnk" onClick={() => setQuitar(false)}>No</button>
              </div>
            ) : (
              <div className="cm-plant">
                <button type="button" className="cf-lnk" onClick={() => { setGuardando(""); setAviso(""); }} disabled={!asunto.trim() || !cuerpo.trim() || enviando}>Guardar como plantilla</button>
                {actual?.editable && <>
                  <button type="button" className="cf-lnk" onClick={actualizar} disabled={ocupado || enviando}>Actualizar «{actual.nombre}»</button>
                  <button type="button" className="cf-lnk cm-gris" onClick={() => setQuitar(true)} disabled={ocupado || enviando}>Quitar</button>
                </>}
              </div>
            )}

            {(error || aviso) && <p className={error ? "cm-error" : "cm-aviso"}>{error || aviso}</p>}

            <div className="cm-pie">
              <small>Las respuestas llegan a ventas@quierocomer.com</small>
              <div>
                <button type="button" className="ventas-btn ghost" onClick={salir} disabled={enviando}>Cancelar</button>
                <button type="button" className="ventas-btn" onClick={enviar} disabled={enviando || !asunto.trim() || !cuerpo.trim()}>{enviando ? "Enviando…" : "Enviar"}</button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

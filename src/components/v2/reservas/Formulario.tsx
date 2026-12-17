"use client";
// Reservas › nueva reserva (teléfono o sin reserva) y cambiar una existente (día, hora, personas, mesa).
// Las horas muestran si hay lugar y qué mesa elegiría el sistema; el local siempre puede guardar igual.
import { useEffect, useState } from "react";
import { Btn, Field, Panel, Seg, Switch } from "@/components/v2/ui";
import { ahoraChile, api, hoyChile, type FilaReserva, type Salon } from "./base";

type Hora = { hora: string; libre: boolean; mesas?: string[]; mesasNombre: string[] };

export default function Formulario({ rid, abierto, onCerrar, onListo, editar, fechaInicial, salon }: {
  rid: string; abierto: boolean; onCerrar: () => void; onListo: (msg: string) => void; editar?: FilaReserva | null; fechaInicial?: string; salon: Salon | null;
}) {
  const nueva = !editar;
  const [f, setF] = useState(() => ({
    personas: editar?.personas || 2, fecha: editar?.fecha || fechaInicial || hoyChile(), hora: editar?.hora || "",
    nombre: editar?.nombre || "", telefono: editar?.telefono || "", email: editar?.email || "", comentario: editar?.comentario || "",
    notaInterna: editar?.notaInterna || "", origen: "telefono" as "telefono" | "walkin", avisar: true, mesa: "auto",
  }));
  const [horas, setHoras] = useState<Hora[] | null>(null);
  const [fuera, setFuera] = useState(false);
  const [error, setError] = useState("");
  const [forzar, setForzar] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!abierto) return;
    let vivo = true;
    setHoras(null);
    api<{ horas: Hora[]; fuera: boolean }>(`/api/panel/reservas/horas?restaurantId=${rid}&fecha=${f.fecha}&personas=${f.personas}${editar ? `&sin=${editar.id}` : ""}`)
      .then((j) => { if (vivo) { setHoras(j.horas); setFuera(j.fuera); } }).catch(() => vivo && setHoras([]));
    return () => { vivo = false; };
  }, [abierto, rid, f.fecha, f.personas, editar]);

  // Sin reserva (llegó recién): hoy, a la hora actual redondeada.
  useEffect(() => {
    if (nueva && f.origen === "walkin") {
      const [hh, mm] = ahoraChile().split(":").map(Number), r = Math.floor((hh * 60 + mm) / 15) * 15;
      setF((x) => ({ ...x, fecha: hoyChile(), hora: `${String(Math.floor(r / 60)).padStart(2, "0")}:${String(r % 60).padStart(2, "0")}` }));
    }
  }, [nueva, f.origen]);

  const elegida = horas?.find((h) => h.hora === f.hora);
  const opcionesMesa = salon?.mesas || [];
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF((x) => ({ ...x, [k]: v })); setError(""); setForzar(false); };

  async function guardar() {
    if (!f.hora) { setError("Elige la hora."); return; }
    if (nueva && !f.nombre.trim() && f.origen !== "walkin") { setError("Escribe el nombre."); return; }
    setGuardando(true); setError("");
    const mesas = f.mesa === "auto" ? undefined : f.mesa === "sin" ? [] : [f.mesa];
    try {
      if (nueva) {
        await api("/api/panel/reservas", { method: "POST", json: { restaurantId: rid, personas: f.personas, fecha: f.fecha, hora: f.hora, nombre: f.nombre.trim() || "Sin reserva", telefono: f.telefono, email: f.email, comentario: f.comentario, notaInterna: f.notaInterna, origen: f.origen, avisar: f.avisar, forzar, ...(mesas ? { mesas } : {}) } });
        onListo(f.origen === "walkin" ? "Mesa asignada" : "Reserva guardada");
      } else {
        await api(`/api/panel/reservas/${editar!.id}`, { method: "PATCH", json: { restaurantId: rid, forzar, avisar: f.avisar, cambio: { fecha: f.fecha, hora: f.hora, personas: f.personas, nombre: f.nombre, telefono: f.telefono, email: f.email, comentario: f.comentario, notaInterna: f.notaInterna, ...(mesas ? { mesas } : {}) } } });
        onListo("Reserva actualizada");
      }
    } catch (e) {
      const m = (e as Error).message;
      setError(m);
      if (/cupo|libre|ocup|lugar/i.test(m)) setForzar(true);
    } finally { setGuardando(false); }
  }

  return (
    <Panel open={abierto} onClose={onCerrar} title={nueva ? "Nueva reserva" : "Cambiar reserva"}
      footer={<>
        <Btn onClick={onCerrar}>Cancelar</Btn>
        <Btn kind="pri" onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : forzar ? "Guardar igual" : "Guardar"}</Btn>
      </>}>
      {nueva && <div style={{ marginBottom: 14 }}><Seg value={f.origen} options={[["telefono", "Reserva (teléfono, WhatsApp…)"], ["walkin", "Llegó sin reserva"]]} onChange={(v) => set("origen", v)} /></div>}
      <div className="rs-g2">
        <Field label="Personas">
          <div className="fm-st">
            <button type="button" onClick={() => set("personas", Math.max(1, f.personas - 1))} aria-label="Menos">−</button>
            <b>{f.personas}</b>
            <button type="button" onClick={() => set("personas", Math.min(200, f.personas + 1))} aria-label="Más">+</button>
          </div>
        </Field>
        <Field label="Día"><input className="rs-in" type="date" value={f.fecha} onChange={(e) => e.target.value && set("fecha", e.target.value)} /></Field>
      </div>
      <Field label="Hora" hint={fuera ? "Ese día no tiene turnos configurados: se muestran todas las horas." : undefined}>
        {!horas ? <div className="rs-muted">Buscando horas…</div> : (
          <div className="fm-hh">
            {horas.map((h) => (
              <button type="button" key={h.hora} className={`${f.hora === h.hora ? "on" : ""} ${h.libre ? "" : "lleno"}`} onClick={() => set("hora", h.hora)} title={h.libre ? (h.mesasNombre.join(" + ") || "Hay lugar") : "Sin lugar"}>{h.hora}</button>
            ))}
            {!horas.some((h) => h.hora === f.hora) && f.hora && <button type="button" className="on">{f.hora}</button>}
          </div>
        )}
        {elegida && <div className="rs-muted" style={{ marginTop: 6 }}>{elegida.libre ? (elegida.mesasNombre.length ? `El sistema la pondría en ${elegida.mesasNombre.join(" + ")}.` : "Hay lugar a esa hora.") : "A esa hora no queda lugar. Puedes guardarla igual."}</div>}
      </Field>
      {opcionesMesa.length > 0 && (
        <Field label="Mesa">
          <select className="rs-in" value={f.mesa} onChange={(e) => set("mesa", e.target.value)}>
            <option value="auto">{editar?.mesasNombre.length && f.fecha === editar.fecha && f.hora === editar.hora && f.personas === editar.personas ? `Dejar ${editar.mesasNombre.join(" + ")}` : "Elegir sola la mejor mesa"}</option>
            <option value="sin">Sin mesa asignada</option>
            {salon!.sectores.length > 1
              ? salon!.sectores.map((s) => <optgroup key={s.id} label={s.nombre}>{opcionesMesa.filter((m) => m.sectorId === s.id).map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}</optgroup>)
              : opcionesMesa.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
          </select>
        </Field>
      )}
      <Field label="Nombre" opt={f.origen === "walkin"}><input className="rs-in" value={f.nombre} onChange={(e) => set("nombre", e.target.value)} autoComplete="off" /></Field>
      <div className="rs-g2">
        <Field label="Teléfono" opt><input className="rs-in" type="tel" value={f.telefono} onChange={(e) => set("telefono", e.target.value)} placeholder="+56 9" /></Field>
        <Field label="Correo" opt><input className="rs-in" type="email" value={f.email} onChange={(e) => set("email", e.target.value)} /></Field>
      </div>
      <Field label="Comentario del cliente" opt><input className="rs-in" value={f.comentario} onChange={(e) => set("comentario", e.target.value)} placeholder="Cumpleaños, alergias, silla de bebé…" /></Field>
      <Field label="Nota interna" opt hint="Solo la ve el equipo."><input className="rs-in" value={f.notaInterna} onChange={(e) => set("notaInterna", e.target.value)} /></Field>
      {f.email && f.origen !== "walkin" && <Switch on={f.avisar} onChange={(v) => setF((x) => ({ ...x, avisar: v }))} label="Enviarle la confirmación por correo" />}
      {error && <div className="rs-err">{error}</div>}
      <style>{`.fm-st{display:flex;align-items:center;justify-content:space-between;border:1px solid var(--pline);border-radius:10px;padding:3px;height:40px}
.fm-st button{width:34px;height:32px;border-radius:8px;font-size:18px;font-weight:700;color:var(--ink2)}.fm-st button:hover{background:var(--hover)}
.fm-st b{font-size:16px;font-variant-numeric:tabular-nums}
.fm-hh{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:6px;max-height:190px;overflow:auto;padding:2px}
.fm-hh button{border:1px solid var(--pline)!important;border-radius:9px;padding:7px 0;font-weight:700;font-size:13.5px;font-variant-numeric:tabular-nums;background:#fff}
.fm-hh button.lleno{color:#B8B3AA;text-decoration:line-through;background:#FAFAF9}
.fm-hh button.on{background:#FFF4D6!important;border-color:#F7DD9A!important;color:#A86E00;text-decoration:none}`}</style>
    </Panel>
  );
}

"use client";
// Reservas › Hoy (dic 2026). La agenda del día pensada para el celular del garzón: un toque cambia el estado
// (llegó, sentado, terminó, no llegó). Vista en lista o en el plano del salón (mesas del Punto de venta), con las
// mesas que tienen una cuenta abierta en el POS. Se refresca sola cada 30 segundos.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, ExternalLink, MessageCircle, Phone, Plus, StickyNote, Users } from "lucide-react";
import { Btn, Empty, Girando, Panel, Seg, Stats, Toast, V2Styles } from "@/components/v2/ui";
import {
  api, ahoraChile, Chip, fTitulo, min, ORIGEN, personas, PillEstado, RS_CSS, sumar, useRid, waLink,
  type Estado, type FilaReserva, type Salon,
} from "./base";
import Plano, { Leyenda, type InfoMesa, salonVisible } from "./Plano";
import Formulario from "./Formulario";

type Datos = {
  fecha: string; hoy: string; ahora: string; reservas: FilaReserva[];
  cifras: { reservas: number; personas: number; llegaron: number; porLlegar: number; porAprobar: number; noLlegaron: number; canceladas: number; sinConfirmar: number };
  salon: Salon & { ocupadasPos: string[]; usaMesas: boolean };
  config: { noShowMin: number; aprobarManual: boolean; abierta: boolean };
};

const cache = new Map<string, Datos>();
type Filtro = "todas" | "llegar" | "mesa" | "fuera";

export default function Hoy() {
  const rid = useRid();
  const router = useRouter();
  const sp = useSearchParams();
  const [fecha, setFecha] = useState<string | null>(sp.get("fecha"));
  const clave = `${rid}|${fecha || "hoy"}`;
  const [d, setD] = useState<Datos | null>(() => cache.get(clave) || null);
  const [err, setErr] = useState(false);
  const [vista, setVista] = useState<"lista" | "salon">("lista");
  const [turno, setTurno] = useState<"todo" | "alm" | "cena">("todo");
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [sector, setSector] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<FilaReserva | null>(null);
  const [form, setForm] = useState<{ editar: FilaReserva | null } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [ahora, setAhora] = useState(ahoraChile());

  const cargar = useCallback(async (silencio = false) => {
    if (!rid) return;
    try {
      const j = await api<Datos>(`/api/panel/reservas?restaurantId=${rid}${fecha ? `&fecha=${fecha}` : ""}`);
      cache.set(`${rid}|${fecha || "hoy"}`, j); setD(j); setErr(false);
    } catch { if (!silencio) setErr(true); }
  }, [rid, fecha]);

  useEffect(() => { setD(cache.get(clave) || null); void cargar(); }, [clave, cargar]);
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") { void cargar(true); setAhora(ahoraChile()); } }, 30000);
    return () => clearInterval(t);
  }, [cargar]);
  useEffect(() => { if (toast) { const t = setTimeout(() => setToast(null), 2600); return () => clearTimeout(t); } }, [toast]);

  const irA = (f: string | null) => {
    setFecha(f); setFiltro("todas");
    const u = new URL(location.href);
    if (f && d && f !== d.hoy) u.searchParams.set("fecha", f); else u.searchParams.delete("fecha");
    router.replace(u.pathname + u.search, { scroll: false });
  };

  async function estado(r: FilaReserva, e: Estado, avisar = true) {
    if (!rid) return;
    setOcupado(r.id);
    // Cambio al instante en pantalla; si falla se recarga.
    setD((x) => x && { ...x, reservas: x.reservas.map((y) => (y.id === r.id ? { ...y, estado: e } : y)) });
    setAbierta((a) => (a && a.id === r.id ? { ...a, estado: e } : a));
    try {
      await api(`/api/panel/reservas/${r.id}`, { method: "PATCH", json: { restaurantId: rid, estado: e, avisar } });
      void cargar(true);
    } catch (x) { setToast((x as Error).message); void cargar(true); } finally { setOcupado(null); }
  }

  const esHoy = !!d && d.fecha === d.hoy;
  const lista = useMemo(() => {
    if (!d) return [];
    return d.reservas.filter((r) => {
      if (turno === "alm" && r.hora >= "17:00") return false;
      if (turno === "cena" && r.hora < "17:00") return false;
      if (filtro === "llegar") return ["solicitada", "reservada", "confirmada"].includes(r.estado);
      if (filtro === "mesa") return ["llego", "sentado"].includes(r.estado);
      if (filtro === "fuera") return ["no_llego", "cancelada", "rechazada"].includes(r.estado);
      return true;
    });
  }, [d, turno, filtro]);
  const grupos = useMemo(() => {
    const g = new Map<string, FilaReserva[]>();
    for (const r of lista) g.set(r.hora, [...(g.get(r.hora) || []), r]);
    return [...g.entries()];
  }, [lista]);

  // Estado de cada mesa del plano (ahora si es hoy; si no, la primera reserva del día).
  const infoMesa = useCallback((m: Salon["mesas"][number]): InfoMesa => {
    if (!d) return { tono: "libre" };
    const rs = d.reservas.filter((r) => r.mesas.includes(m.id) && !["cancelada", "rechazada", "no_llego"].includes(r.estado));
    const sentada = rs.find((r) => ["llego", "sentado"].includes(r.estado));
    if (sentada) return { tono: "ocupada", linea: sentada.nombre.split(" ")[0], sub: personas(sentada.personas) };
    if (esHoy && d.salon.ocupadasPos.includes(m.id)) return { tono: "pos", linea: "Cuenta abierta", sub: "En el POS" };
    const ref = esHoy ? min(ahora) : 0;
    const prox = rs.filter((r) => ["solicitada", "reservada", "confirmada"].includes(r.estado) && min(r.hora) + 30 >= ref).sort((a, b) => a.hora.localeCompare(b.hora))[0];
    if (prox) return { tono: esHoy && min(prox.hora) - ref <= 120 ? "pronto" : "libre", linea: prox.hora, sub: `${prox.nombre} · ${personas(prox.personas)}` };
    return { tono: "libre" };
  }, [d, esHoy, ahora]);

  if (!rid) return <div className="q"><V2Styles /><Girando /></div>;

  const c = d?.cifras;
  const hayMesas = !!d && d.salon.mesas.length > 0;
  const nTodas = d ? d.reservas.length : 0;
  const nLlegar = d ? d.reservas.filter((r) => ["solicitada", "reservada", "confirmada"].includes(r.estado)).length : 0;
  const nMesa = d ? d.reservas.filter((r) => ["llego", "sentado"].includes(r.estado)).length : 0;
  const nFuera = d ? d.reservas.filter((r) => ["no_llego", "cancelada", "rechazada"].includes(r.estado)).length : 0;

  return (
    <div className="q rh">
      <V2Styles /><style>{RS_CSS + CSS}</style>
      <div className="q-hd">
        <div><h1>Reservas</h1><p className="q-lead">{d && !d.config.abierta ? "Tu página de reservas está en pausa: no entran reservas online." : "Un toque cambia el estado. Se actualiza sola."}</p></div>
        <div className="q-hd-a"><Btn kind="pri" onClick={() => setForm({ editar: null })}><Plus /> <span className="rh-ocl">Nueva reserva</span></Btn></div>
      </div>

      <div className="rh-dia">
        <button className="q-btn q-ghost q-ico" aria-label="Día anterior" onClick={() => d && irA(sumar(d.fecha, -1))}><ChevronLeft /></button>
        <label className="rh-fecha">
          <b>{d ? fTitulo(d.fecha, d.hoy) : "…"}</b>
          <input type="date" value={d?.fecha || ""} onChange={(e) => e.target.value && irA(e.target.value)} aria-label="Elegir día" />
        </label>
        <button className="q-btn q-ghost q-ico" aria-label="Día siguiente" onClick={() => d && irA(sumar(d.fecha, 1))}><ChevronRight /></button>
        {d && !esHoy && <button className="q-link rh-hoy" onClick={() => irA(null)}>Volver a hoy</button>}
      </div>

      {err && !d && <div className="q-err">No se pudieron cargar las reservas. <button className="q-link" onClick={() => cargar()}>Reintentar</button></div>}
      {!d && !err && <Girando />}

      {d && c && (
        <>
          <Stats items={[
            { label: "Reservas", value: c.reservas, sub: `${c.personas} ${c.personas === 1 ? "persona" : "personas"}` },
            { label: esHoy ? "Por llegar" : "Confirmadas", value: esHoy ? c.porLlegar : d.reservas.filter((r) => r.estado === "confirmada").length },
            { label: "Llegaron", value: c.llegaron, tone: c.llegaron ? "up" : undefined },
            { label: "No llegaron", value: c.noLlegaron, tone: c.noLlegaron ? "dn" : undefined },
          ]} />

          {(c.porAprobar > 0 || c.sinConfirmar > 0) && (
            <div className="rh-av">
              {c.porAprobar > 0 && <span><b>{c.porAprobar}</b> {c.porAprobar === 1 ? "reserva espera" : "reservas esperan"} tu aprobación.</span>}
              {c.sinConfirmar > 0 && <span><b>{c.sinConfirmar}</b> no {c.sinConfirmar === 1 ? "respondió" : "respondieron"} «¿Vienes?». Tú decides si les guardas la mesa.</span>}
            </div>
          )}

          <div className="rh-bar">
            <div className="rs-tabs">
              {([["todas", "Todas", nTodas], ["llegar", "Por llegar", nLlegar], ["mesa", "En la mesa", nMesa], ["fuera", "No vinieron", nFuera]] as [Filtro, string, number][]).map(([k, l, n]) => (
                <button key={k} className={`rs-tab${filtro === k ? " on" : ""}`} onClick={() => setFiltro(k)}>{l}<b>{n}</b></button>
              ))}
            </div>
            <div className="rh-bar-d">
              <Seg value={turno} options={[["todo", "Todo el día"], ["alm", "Almuerzo"], ["cena", "Cena"]]} onChange={setTurno} />
              {hayMesas && <Seg value={vista} options={[["lista", "Lista"], ["salon", "Salón"]]} onChange={setVista} />}
            </div>
          </div>

          {vista === "salon" && hayMesas ? (
            <div className="q-box pad">
              {d.salon.sectores.length > 1 && (
                <div className="rs-tabs" style={{ marginBottom: 12 }}>
                  {d.salon.sectores.map((s) => <button key={s.id} className={`rs-tab${salonVisible(d.salon, sector) === s.id ? " on" : ""}`} onClick={() => setSector(s.id)}>{s.nombre}</button>)}
                </div>
              )}
              <Plano salon={d.salon} sector={sector} info={infoMesa} onMesa={(m) => {
                const r = d.reservas.filter((x) => x.mesas.includes(m.id) && !["cancelada", "rechazada"].includes(x.estado)).sort((a, b) => a.hora.localeCompare(b.hora));
                const activa = r.find((x) => ["llego", "sentado"].includes(x.estado)) || r.find((x) => ["solicitada", "reservada", "confirmada"].includes(x.estado) && (!esHoy || min(x.hora) + 30 >= min(ahora))) || r[0];
                if (activa) setAbierta(activa); else setToast(`${m.nombre}: sin reservas ${esHoy ? "hoy" : "ese día"}`);
              }} />
              <div style={{ marginTop: 12 }}><Leyenda tonos={esHoy ? [["libre", "Libre"], ["pronto", "Reservada (próximas 2 h)"], ["ocupada", "En la mesa"], ["pos", "Cuenta abierta en el POS"]] : [["libre", "Libre"], ["ocupada", "En la mesa"]]} /></div>
              {!d.salon.usaMesas && <p className="rs-muted" style={{ marginTop: 10 }}>El sistema todavía no asigna mesas solo. Actívalo en Configuración › Mesas.</p>}
            </div>
          ) : !grupos.length ? (
            <Empty title={filtro === "todas" ? (esHoy ? "Sin reservas para hoy" : "Sin reservas ese día") : "Nada por aquí"} text={filtro === "todas" ? "Las reservas de tu página, y las que anotes, aparecen aquí." : undefined}
              action={filtro === "todas" ? <Btn onClick={() => setForm({ editar: null })}><Plus /> Anotar una reserva</Btn> : undefined} />
          ) : (
            <div className="rh-lista">
              {grupos.map(([hora, rs]) => (
                <div key={hora} className="rh-g">
                  <div className="rh-h"><b>{hora}</b><span>{rs.reduce((a, r) => a + (["cancelada", "rechazada", "no_llego"].includes(r.estado) ? 0 : r.personas), 0)} pers.</span></div>
                  <div className="q-box" style={{ marginBottom: 0 }}>
                    {rs.map((r) => <Tarjeta key={r.id} r={r} esHoy={esHoy} ahora={ahora} noShowMin={d.config.noShowMin} ocupado={ocupado === r.id} onEstado={estado} onAbrir={() => setAbierta(r)} />)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {abierta && rid && (
        <Detalle r={d?.reservas.find((x) => x.id === abierta.id) || abierta} onCerrar={() => setAbierta(null)} onEstado={estado}
          onEditar={(r) => { setAbierta(null); setForm({ editar: r }); }} />
      )}
      {form && rid && (
        <Formulario key={form.editar?.id || "nueva"} rid={rid} abierto salon={d?.salon || null} editar={form.editar} fechaInicial={d?.fecha}
          onCerrar={() => setForm(null)} onListo={(m) => { setForm(null); setToast(m); void cargar(true); }} />
      )}
      <Toast text={toast} />
    </div>
  );
}

function acciones(r: FilaReserva): [Estado, string, boolean][] {
  switch (r.estado) {
    case "solicitada": return [["reservada", "Aceptar", true], ["rechazada", "Rechazar", false]];
    case "reservada": case "confirmada": return [["llego", "Llegó", true], ["no_llego", "No llegó", false]];
    case "llego": return [["sentado", "Sentar", true]];
    case "sentado": return [["termino", "Terminó", false]];
    default: return [["reservada", "Deshacer", false]];
  }
}

function Tarjeta({ r, esHoy, ahora, noShowMin, ocupado, onEstado, onAbrir }: { r: FilaReserva; esHoy: boolean; ahora: string; noShowMin: number; ocupado: boolean; onEstado: (r: FilaReserva, e: Estado) => void; onAbrir: () => void }) {
  const atraso = esHoy && ["reservada", "confirmada"].includes(r.estado) ? min(ahora) - min(r.hora) : 0;
  const fuera = ["cancelada", "rechazada", "no_llego"].includes(r.estado);
  return (
    <div className={`rh-r${fuera ? " fuera" : ""}`}>
      <button className="rh-r-main" onClick={onAbrir}>
        <span className="rh-r-t">
          <b>{r.nombre}</b>
          <span className="rh-r-s">
            <span className="rh-p"><Users /> {r.personas}</span>
            {r.mesasNombre.length > 0 && <span>{r.mesasNombre.join(" + ")}</span>}
            {r.visitas > 0 && <span>{r.visitas === 1 ? "2ª visita" : `${r.visitas + 1}ª visita`}</span>}
            {r.comentario && <span className="rh-com" title={r.comentario}><StickyNote /> {r.comentario}</span>}
          </span>
        </span>
        <span className="rh-r-e">
          {r.estado === "reservada" && r.pidioConfirmacion && !r.respuesta ? <Chip>No confirmó</Chip> : <PillEstado e={r.estado} />}
          {atraso >= 10 && <span className={`rh-atr${noShowMin && atraso >= noShowMin - 5 ? " mal" : ""}`}>{atraso} min tarde</span>}
          {r.noShows > 0 && !fuera && <span className="rh-atr mal">{r.noShows} no-show</span>}
        </span>
      </button>
      <div className="rh-acc">
        {acciones(r).map(([e, t, pri]) => (
          <button key={e} disabled={ocupado} className={`q-btn ${pri ? "q-pri" : "q-ghost"}`} onClick={() => onEstado(r, e)}>{t}</button>
        ))}
      </div>
    </div>
  );
}

function Detalle({ r, onCerrar, onEstado, onEditar }: { r: FilaReserva; onCerrar: () => void; onEstado: (r: FilaReserva, e: Estado, avisar?: boolean) => void; onEditar: (r: FilaReserva) => void }) {
  const [cancelar, setCancelar] = useState(false);
  const [avisar, setAvisar] = useState(true);
  const wa = r.telefono ? waLink(r.telefono) : null;
  const activa = ["solicitada", "reservada", "confirmada", "llego", "sentado"].includes(r.estado);
  return (
    <Panel open onClose={onCerrar} title={r.nombre} lead={<PillEstado e={r.estado} />}
      footer={cancelar ? <>
        <label className="rh-chk"><input type="checkbox" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} disabled={!r.email} /> Avisarle por correo</label>
        <Btn onClick={() => setCancelar(false)}>Volver</Btn>
        <Btn kind="pri" onClick={() => { onEstado(r, "cancelada", avisar && !!r.email); setCancelar(false); }}>Cancelar reserva</Btn>
      </> : <>
        {activa && <button className="q-btn q-danger" onClick={() => setCancelar(true)}>Cancelar reserva</button>}
        <span style={{ flex: 1 }} />
        <Btn onClick={() => onEditar(r)}>Cambiar</Btn>
        {acciones(r).filter(([, , p]) => p).map(([e, t]) => <Btn key={e} kind="pri" onClick={() => onEstado(r, e)}>{t}</Btn>)}
      </>}>
      <div className="rh-dt">
        <div><small>Cuándo</small><b>{r.hora} · {personas(r.personas)}</b></div>
        <div><small>Mesa</small><b>{r.mesasNombre.join(" + ") || "Sin asignar"}</b></div>
        <div><small>Origen</small><b>{ORIGEN[r.origen] || r.origen}</b></div>
        <div><small>Código</small><b style={{ fontFamily: "var(--mono)" }}>{r.codigo}</b></div>
      </div>
      {r.comentario && <div className="rh-nota"><small>Comentario del cliente</small>{r.comentario}</div>}
      {r.notaInterna && <div className="rh-nota int"><small>Nota interna</small>{r.notaInterna}</div>}
      <div className="rh-cont">
        {r.telefono && <a className="q-btn q-ghost" href={`tel:${r.telefono.replace(/[^\d+]/g, "")}`}><Phone /> {r.telefono}</a>}
        {wa && <a className="q-btn q-ghost" href={wa} target="_blank" rel="noreferrer"><MessageCircle /> WhatsApp</a>}
        {r.email && <a className="q-btn q-ghost" href={`mailto:${r.email}`}><ExternalLink /> {r.email}</a>}
      </div>
      <div className="rh-hist">
        <span><b>{r.visitas}</b> {r.visitas === 1 ? "visita" : "visitas"} antes</span>
        <span className={r.noShows ? "mal" : ""}><b>{r.noShows}</b> no llegó</span>
        {r.pidioConfirmacion && <span>{r.respuesta === "si" ? "Confirmó por correo" : r.respuesta === "no" ? "Avisó que no viene" : "No respondió «¿Vienes?»"}</span>}
        {r.nota && <span>Dejó {r.nota}★</span>}
      </div>
    </Panel>
  );
}

const CSS = `
.rh-dia{display:flex;align-items:center;gap:8px;margin:0 0 14px;flex-wrap:wrap}
.rh-fecha{position:relative;display:inline-flex;align-items:center;min-height:38px;padding:0 14px;border-radius:10px;background:#fff;box-shadow:inset 0 0 0 1px var(--pline);cursor:pointer}
.rh-fecha b{font-weight:700;font-size:15px;white-space:nowrap}
.rh-fecha input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%}
.rh-hoy{font-weight:600;font-size:13px}
.rh-av{display:flex;flex-direction:column;gap:4px;background:#FFFBF0;border:1px solid #F7DD9A;border-radius:12px;padding:10px 14px;margin:0 0 14px;font-size:13.5px;color:#57534E}
.rh-av b{color:#A86E00}
.rh-bar{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px}
.rh-bar-d{display:flex;gap:8px;flex-wrap:wrap}
.rh-lista{display:flex;flex-direction:column;gap:14px}
.rh-h{display:flex;align-items:baseline;gap:10px;margin:0 2px 6px}
.rh-h b{font-size:17px;font-weight:800;font-variant-numeric:tabular-nums}
.rh-h span{font-size:12.5px;color:var(--ink3)}
.rh-r{display:flex;align-items:center;gap:10px;padding:10px 12px 10px 16px;border-top:1px solid #F3F1EC}
.rh-r:first-child{border-top:0}
.rh-r.fuera .rh-r-t b{color:var(--ink3);text-decoration:line-through}
.rh-r-main{flex:1;min-width:0;display:flex;align-items:center;gap:10px;text-align:left;padding:2px 0}
.rh-r-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.rh-r-t>b{font-size:15px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rh-r-s{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:12.5px;color:var(--ink3);min-width:0}
.rh-r-s svg{width:13px;height:13px;vertical-align:-2px}
.rh-p{font-weight:700;color:var(--ink2)}
.rh-com{max-width:240px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#A86E00}
.rh-r-e{display:flex;flex-direction:column;align-items:flex-end;gap:3px;flex:none}
.rh-atr{font-size:11.5px;font-weight:600;color:#B45309;white-space:nowrap}.rh-atr.mal{color:#B91C1C}
.rh-acc{display:flex;gap:6px;flex:none}
.rh-acc .q-btn{padding:8px 12px;min-height:38px}
.rh-dt{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:12px}
.rh-dt>div{background:#FAF9F7;border:1px solid var(--line);border-radius:10px;padding:9px 12px;min-width:0}
.rh-dt small,.rh-nota small{display:block;font-size:11.5px;color:var(--ink3);font-weight:600;margin-bottom:2px}
.rh-dt b{font-size:14px;overflow-wrap:anywhere}
.rh-nota{background:#FFFBF0;border:1px solid #F7DD9A;border-radius:10px;padding:9px 12px;margin-bottom:10px;font-size:13.5px}
.rh-nota.int{background:#F5F5F4;border-color:var(--line)}
.rh-cont{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
.rh-cont .q-btn{max-width:100%;overflow:hidden;text-overflow:ellipsis}
.rh-hist{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13px;color:var(--ink3)}
.rh-hist b{color:var(--ink)}.rh-hist .mal b{color:#B91C1C}
.rh-chk{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--ink2);margin-right:auto}
@media (max-width:640px){
  .rh-ocl{display:none}
  .rh-r{flex-wrap:wrap;padding:12px 14px}
  .rh-acc{width:100%}.rh-acc .q-btn{flex:1;justify-content:center}
  .rh-com{max-width:100%}
  .q-stats{grid-template-columns:repeat(2,minmax(0,1fr))!important}
}
`;

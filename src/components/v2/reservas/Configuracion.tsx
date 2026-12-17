"use client";
// Reservas › Configuración (dic 2026). Cinco pestañas: Página, Horarios, Capacidad, Mesas y Correos.
// Mesas: se usan las del salón del POS (no se modifican). Para cada mesa se define si se puede reservar, para
// cuántas personas (mínimo y máximo) y su prioridad; además, combinaciones de mesas que se juntan para grupos.
// Con eso el sistema elige solo la mejor mesa para cada reserva (misma regla que lib/reservas/disponibilidad.ts).
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Btn, Empty, Field, Girando, PageHead, Panel, Seg, Switch, Toast, V2Styles } from "@/components/v2/ui";
import { api, Chip, fCorta, hoyChile, RS_CSS, useRid, type MesaPlano, type Salon } from "./base";
import Plano, { Leyenda, salonVisible, type InfoMesa } from "./Plano";

type Turno = { desde: string; hasta: string };
type MesaCfg = { min: number; max: number; prioridad: number; reservable: boolean };
type Combo = { id: string; mesas: string[]; min: number; max: number; prioridad: number };
type Config = {
  abierta: boolean; turnos: Record<string, Turno[]>; intervalo: 15 | 30; duracionChica: number; duracionGrande: number;
  aforo: number; ritmo: number; maxOnline: number; anticipacionMin: number; diasAdelante: number; aprobarManual: boolean;
  cerrados: string[]; aviso: string; usarMesas: boolean; mesas: Record<string, MesaCfg>; combos: Combo[];
  confirmacion: { activa: boolean; horasAntes: number }; encuesta: { activa: boolean; horasDespues: number; googleDesde: number }; noShowMin: number;
};
type Datos = { config: Config; encendido: boolean; salon: Salon; links: { pagina: string; dominio: string | null }; googleReviewUrl: string | null; email: string | null };
type Tab = "pagina" | "horarios" | "capacidad" | "mesas" | "correos";

const DIAS_LARGOS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0];
const PRIORIDAD: [string, string][] = [["1", "Primero"], ["2", "Normal"], ["3", "Al final"]];
const DURACIONES = [45, 60, 75, 90, 105, 120, 150, 180, 210, 240];
const durTxt = (m: number) => (m % 60 ? `${Math.floor(m / 60) ? `${Math.floor(m / 60)} h ` : ""}${m % 60} min` : `${m / 60} h`);
const nuevoCombo = () => `cb_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Capacidad sugerida para una mesa que aún no se configura (según su forma). */
const sugerida = (m: MesaPlano): MesaCfg => ({ min: 1, max: m.forma === "rect" ? 6 : m.forma === "round" ? 4 : 4, prioridad: 2, reservable: true });

/** Misma regla que el servidor: cabe, prioridad, menos sillas vacías, mesa sola antes que combinación. */
function mejores(c: Config, mesas: MesaPlano[], personas: number) {
  const out: { mesas: string[]; prioridad: number; sobra: number; n: number; max: number }[] = [];
  for (const m of mesas) {
    const k = c.mesas[m.id];
    if (k?.reservable && personas >= k.min && personas <= k.max) out.push({ mesas: [m.id], prioridad: k.prioridad, sobra: k.max - personas, n: 1, max: k.max });
  }
  const ids = new Set(mesas.map((m) => m.id));
  for (const k of c.combos) {
    if (k.mesas.every((id) => ids.has(id) && c.mesas[id]?.reservable) && personas >= k.min && personas <= k.max) out.push({ mesas: k.mesas, prioridad: k.prioridad, sobra: k.max - personas, n: k.mesas.length, max: k.max });
  }
  return out.sort((a, b) => a.prioridad - b.prioridad || a.sobra - b.sobra || a.n - b.n);
}

function Num({ v, on, min = 0, max = 999, w }: { v: number; on: (n: number) => void; min?: number; max?: number; w?: number }) {
  const [t, setT] = useState(String(v));
  useEffect(() => setT(String(v)), [v]);
  return (
    <input className="rs-in rf-num" style={w ? { width: w } : undefined} inputMode="numeric" value={t}
      onChange={(e) => { const s = e.target.value.replace(/\D/g, "").slice(0, 4); setT(s); if (s !== "") on(Math.min(max, Math.max(min, Number(s)))); }}
      onBlur={() => setT(String(v))} />
  );
}

export default function Configuracion() {
  const rid = useRid();
  const [d, setD] = useState<Datos | null>(null);
  const [c, setC] = useState<Config | null>(null);
  const [base, setBase] = useState("");
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<Tab>("pagina");
  const [guardando, setGuardando] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2600); return () => clearTimeout(t); }, [toast]);

  useEffect(() => {
    const h = typeof window !== "undefined" ? window.location.hash.replace("#", "") : "";
    if (["pagina", "horarios", "capacidad", "mesas", "correos"].includes(h)) setTab(h as Tab);
  }, []);

  useEffect(() => {
    if (!rid) return;
    let vivo = true;
    setD(null); setC(null); setErr("");
    api<Datos>(`/api/panel/reservas/config?restaurantId=${rid}`).then((j) => {
      if (!vivo) return;
      setD(j); setC(j.config); setBase(JSON.stringify(j.config));
    }).catch(() => vivo && setErr("No se pudo cargar la configuración."));
    return () => { vivo = false; };
  }, [rid]);

  const cambios = !!c && JSON.stringify(c) !== base;
  useEffect(() => {
    if (!cambios) return;
    const f = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, [cambios]);

  const set = <K extends keyof Config>(k: K, v: Config[K]) => setC((x) => (x ? { ...x, [k]: v } : x));

  const guardar = async () => {
    if (!c || !rid) return;
    setGuardando(true);
    try {
      const j = await api<{ config: Config }>("/api/panel/reservas/config", { method: "PUT", json: { restaurantId: rid, config: c } });
      setC(j.config); setBase(JSON.stringify(j.config)); setToast("Cambios guardados");
    } catch (e) { setToast(e instanceof Error ? e.message : "No se pudo guardar"); }
    setGuardando(false);
  };

  const irTab = (t: Tab) => { setTab(t); try { history.replaceState(null, "", `#${t}`); } catch { /* nada */ } };

  return (
    <div className="q rf">
      <V2Styles /><style>{RS_CSS + CSS}</style>
      <PageHead title="Configuración de reservas" lead="Cómo y cuándo te pueden reservar, tus mesas y los correos que reciben tus clientes." />
      {err && <div className="q-err">{err}</div>}
      {!c && !err && <Girando />}
      {c && d && rid && (
        <>
          <div className="rs-tabs rf-tabs" role="tablist">
            {([["pagina", "Página"], ["horarios", "Horarios"], ["capacidad", "Capacidad"], ["mesas", "Mesas"], ["correos", "Correos"]] as [Tab, string][]).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} className={`rs-tab${tab === k ? " on" : ""}`} onClick={() => irTab(k)}>{l}</button>
            ))}
          </div>
          {tab === "pagina" && <Pagina c={c} set={set} d={d} />}
          {tab === "horarios" && <Horarios c={c} set={set} />}
          {tab === "capacidad" && <Capacidad c={c} set={set} />}
          {tab === "mesas" && <Mesas c={c} set={set} salon={d.salon} />}
          {tab === "correos" && <Correos c={c} set={set} d={d} rid={rid} aviso={setToast} />}
          {cambios && (
            <div className="rf-save">
              <span>Tienes cambios sin guardar</span>
              <div>
                <Btn onClick={() => setC(JSON.parse(base))} disabled={guardando}>Descartar</Btn>
                <Btn kind="pri" onClick={guardar} disabled={guardando}>{guardando ? "Guardando…" : "Guardar cambios"}</Btn>
              </div>
            </div>
          )}
        </>
      )}
      <Toast text={toast} />
    </div>
  );
}

type SetFn = <K extends keyof Config>(k: K, v: Config[K]) => void;

function Seccion({ titulo, texto, children }: { titulo: string; texto?: string; children: React.ReactNode }) {
  return <section className="q-box pad rf-sec"><h2>{titulo}</h2>{texto && <p className="rf-txt">{texto}</p>}{children}</section>;
}

function Copiar({ url }: { url: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="rf-link">
      <a href={url} target="_blank" rel="noreferrer">{url.replace(/^https?:\/\//, "")}</a>
      <Btn onClick={() => { void navigator.clipboard?.writeText(url).then(() => { setOk(true); setTimeout(() => setOk(false), 1600); }).catch(() => {}); }}>{ok ? "Copiado" : "Copiar"}</Btn>
    </div>
  );
}

// ───────────── Página ─────────────
function Pagina({ c, set, d }: { c: Config; set: SetFn; d: Datos }) {
  return (
    <>
      <Seccion titulo="Tu página de reservas" texto="Compártela en Instagram, Google y WhatsApp. Tus clientes eligen personas, día y hora en 4 pasos.">
        <Copiar url={d.links.pagina} />
        {d.links.dominio && <Copiar url={d.links.dominio} />}
        <div style={{ marginTop: 14 }}>
          <Switch on={c.abierta} onChange={(v) => set("abierta", v)} label="Recibir reservas por la página" hint={c.abierta ? "Abierta: cualquiera puede reservar." : "Pausada: la página dice que por ahora no hay reservas en línea. Tú puedes seguir anotando reservas en el panel."} />
        </div>
      </Seccion>
      <Seccion titulo="Aprobación">
        <Switch on={c.aprobarManual} onChange={(v) => set("aprobarManual", v)} label="Aprobar cada reserva a mano" hint={c.aprobarManual ? "Las reservas de la página quedan «Por aprobar» y el cliente recibe la confirmación cuando las aceptas." : "Las reservas se confirman solas si hay espacio."} />
      </Seccion>
      <Seccion titulo="Reglas de la página">
        <div className="rs-g2 rf-g">
          <Field label="Máximo de personas por reserva" hint="Grupos más grandes ven un botón para escribirte.">
            <Num v={c.maxOnline} on={(n) => set("maxOnline", n)} min={1} max={50} />
          </Field>
          <Field label="Anticipación mínima">
            <select className="rs-in" value={c.anticipacionMin} onChange={(e) => set("anticipacionMin", Number(e.target.value))}>
              {[[0, "Sin mínimo"], [30, "30 minutos"], [60, "1 hora"], [120, "2 horas"], [180, "3 horas"], [360, "6 horas"], [720, "12 horas"], [1440, "1 día"], [2880, "2 días"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              {![0, 30, 60, 120, 180, 360, 720, 1440, 2880].includes(c.anticipacionMin) && <option value={c.anticipacionMin}>{c.anticipacionMin} minutos</option>}
            </select>
          </Field>
          <Field label="Se puede reservar hasta">
            <select className="rs-in" value={c.diasAdelante} onChange={(e) => set("diasAdelante", Number(e.target.value))}>
              {[[7, "1 semana antes"], [14, "2 semanas antes"], [30, "1 mes antes"], [60, "2 meses antes"], [90, "3 meses antes"], [180, "6 meses antes"], [365, "1 año antes"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              {![7, 14, 30, 60, 90, 180, 365].includes(c.diasAdelante) && <option value={c.diasAdelante}>{c.diasAdelante} días antes</option>}
            </select>
          </Field>
        </div>
      </Seccion>
      <Seccion titulo="Aviso en la página" texto="Opcional. Sale arriba, antes de elegir. Ej.: «Mesas de terraza sujetas al clima» o «Tolerancia de 15 minutos».">
        <textarea className="rs-in" rows={3} maxLength={300} value={c.aviso} onChange={(e) => set("aviso", e.target.value)} placeholder="Escribe un aviso para tus clientes" />
        <small className="rs-muted rf-cnt">{c.aviso.length}/300</small>
      </Seccion>
    </>
  );
}

// ───────────── Horarios ─────────────
function Horarios({ c, set }: { c: Config; set: SetFn }) {
  const [nuevo, setNuevo] = useState("");
  const hoy = hoyChile();
  const setDia = (d: number, l: Turno[]) => set("turnos", { ...c.turnos, [String(d)]: l });
  const copiar = (d: number) => set("turnos", Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((k) => [String(k), c.turnos[String(d)].map((t) => ({ ...t }))])));
  const cerrados = c.cerrados.filter((f) => f >= hoy);
  return (
    <>
      <Seccion titulo="Horas en que se puede llegar" texto="Por cada día, los turnos en que tus clientes pueden llegar. Ej.: almuerzo de 13:00 a 15:30 y cena de 19:30 a 22:30. Un día sin turnos queda cerrado para reservas.">
        <div className="rf-dias">
          {ORDEN_DIAS.map((d) => {
            const l = c.turnos[String(d)] || [];
            return (
              <div key={d} className="rf-dia">
                <b className="rf-dn">{DIAS_LARGOS[d]}</b>
                <div className="rf-turnos">
                  {!l.length && <span className="rs-muted">Cerrado</span>}
                  {l.map((t, i) => (
                    <div key={i} className="rf-turno">
                      <input type="time" className="rs-in" value={t.desde} step={900} onChange={(e) => setDia(d, l.map((x, j) => (j === i ? { ...x, desde: e.target.value } : x)))} aria-label="Desde" />
                      <span>a</span>
                      <input type="time" className="rs-in" value={t.hasta} step={900} onChange={(e) => setDia(d, l.map((x, j) => (j === i ? { ...x, hasta: e.target.value } : x)))} aria-label="Hasta" />
                      <button className="rf-x" onClick={() => setDia(d, l.filter((_, j) => j !== i))} aria-label="Quitar turno">×</button>
                    </div>
                  ))}
                  {t_invalidos(l) && <small className="rs-err">«Desde» debe ser antes de «hasta».</small>}
                </div>
                <div className="rf-dacc">
                  {l.length < 4 && <Btn kind="link" onClick={() => setDia(d, [...l, l.length ? { desde: "19:30", hasta: "22:30" } : { desde: "13:00", hasta: "15:30" }])}>+ Turno</Btn>}
                  {l.length > 0 && <Btn kind="link" onClick={() => copiar(d)}>Copiar a todos</Btn>}
                </div>
              </div>
            );
          })}
        </div>
        <div style={{ marginTop: 14 }}>
          <Field label="Ofrecer horas cada">
            <Seg value={String(c.intervalo) as "15" | "30"} onChange={(v) => set("intervalo", (v === "30" ? 30 : 15))} options={[["15", "15 minutos"], ["30", "30 minutos"]]} />
          </Field>
        </div>
      </Seccion>
      <Seccion titulo="Días cerrados" texto="Feriados, vacaciones o eventos privados: ese día no se puede reservar por la página.">
        <div className="rf-add">
          <input type="date" className="rs-in" min={hoy} value={nuevo} onChange={(e) => setNuevo(e.target.value)} />
          <Btn disabled={!nuevo || c.cerrados.includes(nuevo)} onClick={() => { set("cerrados", [...c.cerrados, nuevo].sort()); setNuevo(""); }}>Agregar</Btn>
        </div>
        {cerrados.length > 0 && (
          <div className="rf-chips">
            {cerrados.map((f) => (
              <span key={f} className="rf-chip">{fCorta(f)}<button onClick={() => set("cerrados", c.cerrados.filter((x) => x !== f))} aria-label="Quitar">×</button></span>
            ))}
          </div>
        )}
      </Seccion>
    </>
  );
}
const t_invalidos = (l: Turno[]) => l.some((t) => t.desde && t.hasta && t.desde > t.hasta);

// ───────────── Capacidad ─────────────
function Capacidad({ c, set }: { c: Config; set: SetFn }) {
  return (
    <>
      <Seccion titulo="Cuánto dura una mesa" texto="Tiempo que el grupo ocupa la mesa. Se usa para saber cuándo vuelve a quedar libre.">
        <div className="rs-g2 rf-g">
          <Field label="Grupos de 1 o 2 personas">
            <select className="rs-in" value={c.duracionChica} onChange={(e) => set("duracionChica", Number(e.target.value))}>
              {DURACIONES.map((m) => <option key={m} value={m}>{durTxt(m)}</option>)}
              {!DURACIONES.includes(c.duracionChica) && <option value={c.duracionChica}>{durTxt(c.duracionChica)}</option>}
            </select>
          </Field>
          <Field label="Grupos de 3 o más">
            <select className="rs-in" value={c.duracionGrande} onChange={(e) => set("duracionGrande", Number(e.target.value))}>
              {DURACIONES.map((m) => <option key={m} value={m}>{durTxt(m)}</option>)}
              {!DURACIONES.includes(c.duracionGrande) && <option value={c.duracionGrande}>{durTxt(c.duracionGrande)}</option>}
            </select>
          </Field>
        </div>
      </Seccion>
      <Seccion titulo="Cuántas personas recibes" texto={c.usarMesas ? "Estás usando mesas: el espacio lo deciden tus mesas (pestaña Mesas). El aforo queda como tope general." : "Sin mesas, se acepta una reserva mientras el local no pase de este número de personas al mismo tiempo."}>
        <div className="rs-g2 rf-g">
          <Field label="Personas a la vez (aforo para reservas)" hint="Deja espacio para los que llegan sin reservar.">
            <Num v={c.aforo} on={(n) => set("aforo", n)} min={1} max={2000} />
          </Field>
          <Field label="Máximo que llegan en un mismo bloque" hint="Para no saturar la cocina. 0 = sin límite.">
            <Num v={c.ritmo} on={(n) => set("ritmo", n)} min={0} max={500} />
          </Field>
        </div>
      </Seccion>
      <Seccion titulo="Si no llegan">
        <Field label="Marcar «No llegó» solo después de">
          <select className="rs-in" value={c.noShowMin} onChange={(e) => set("noShowMin", Number(e.target.value))} style={{ maxWidth: 320 }}>
            {[[0, "Nunca (lo marco yo)"], [15, "15 minutos de atraso"], [30, "30 minutos de atraso"], [45, "45 minutos de atraso"], [60, "1 hora de atraso"], [90, "1 hora y media de atraso"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            {![0, 15, 30, 45, 60, 90].includes(c.noShowMin) && <option value={c.noShowMin}>{c.noShowMin} minutos</option>}
          </select>
        </Field>
        <p className="rf-txt" style={{ margin: "8px 0 0" }}>Así la mesa se libera y la ficha del cliente cuenta la inasistencia. Siempre puedes deshacerlo.</p>
      </Seccion>
    </>
  );
}

// ───────────── Mesas ─────────────
function Mesas({ c, set, salon }: { c: Config; set: SetFn; salon: Salon }) {
  const [sector, setSector] = useState<string | null>(null);
  const [prueba, setPrueba] = useState(4);
  const [armando, setArmando] = useState<string[] | null>(null);
  const [foco, setFoco] = useState<string | null>(null);
  const mesas = salon.mesas;
  const porId = useMemo(() => new Map(mesas.map((m) => [m.id, m])), [mesas]);
  const nombre = (id: string) => porId.get(id)?.nombre || "?";

  if (!mesas.length) {
    return (
      <Seccion titulo="Mesas del salón">
        <Empty title="Aún no tienes mesas dibujadas" text="Las mesas se crean una sola vez en el POS › Mesas, con sus salones. Reservas usa esas mismas mesas (no las cambia). Mientras tanto, las reservas funcionan con el aforo de la pestaña Capacidad." action={<a className="q-btn q-ghost" href="/pos" target="_blank" rel="noreferrer">Abrir el POS</a>} />
      </Seccion>
    );
  }

  const cfg = (m: MesaPlano) => c.mesas[m.id] || { ...sugerida(m), reservable: false };
  const setMesa = (id: string, v: Partial<MesaCfg>) => {
    const m = porId.get(id)!;
    set("mesas", { ...c.mesas, [id]: { ...(c.mesas[id] || sugerida(m)), ...v } });
  };
  const encender = (on: boolean) => {
    if (on && !Object.keys(c.mesas).length) {
      // Primera vez: todas las mesas reservables con una capacidad sugerida (el dueño la ajusta).
      set("mesas", Object.fromEntries(mesas.map((m) => [m.id, sugerida(m)])));
    }
    set("usarMesas", on);
  };
  const sectores = salon.sectores.length > 1 ? salon.sectores : [];
  const grupos = sectores.length
    ? sectores.map((s) => ({ s, l: mesas.filter((m) => m.sectorId === s.id) })).concat([{ s: { id: "_", nombre: "Sin salón" }, l: mesas.filter((m) => !m.sectorId || !sectores.some((s) => s.id === m.sectorId)) }]).filter((g) => g.l.length)
    : [{ s: null as { id: string; nombre: string } | null, l: mesas }];

  const reservables = mesas.filter((m) => c.mesas[m.id]?.reservable);
  const asientos = reservables.reduce((a, m) => a + (c.mesas[m.id]?.max || 0), 0);
  const res = c.usarMesas ? mejores(c, mesas, prueba) : [];
  const elegida = new Set(res[0]?.mesas || []);

  const info = (m: MesaPlano): InfoMesa => {
    const k = c.mesas[m.id];
    if (armando) return armando.includes(m.id) ? { tono: "elegida", linea: "En la combinación" } : k?.reservable ? { tono: "libre", sub: `${k.min}-${k.max}` } : { tono: "apagada" };
    if (!k?.reservable) return { tono: "apagada", sub: "No se reserva" };
    if (elegida.has(m.id)) return { tono: "elegida", linea: `${prueba} pers.`, sub: `${k.min}-${k.max}` };
    return { tono: foco === m.id ? "pronto" : "libre", sub: `${k.min}-${k.max}${k.prioridad === 1 ? " ★" : ""}` };
  };
  const tocarMesa = (m: MesaPlano) => {
    if (armando) { setArmando(armando.includes(m.id) ? armando.filter((x) => x !== m.id) : [...armando, m.id].slice(0, 8)); return; }
    setFoco(m.id);
    document.getElementById(`rf-m-${m.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const guardarCombo = () => {
    if (!armando || armando.length < 2) return;
    const max = armando.reduce((a, id) => a + (c.mesas[id]?.max || 4), 0);
    set("combos", [...c.combos, { id: nuevoCombo(), mesas: armando, min: Math.max(1, Math.min(...armando.map((id) => c.mesas[id]?.max || 4)) + 1), max, prioridad: 2 }]);
    setArmando(null);
  };
  const setCombo = (id: string, v: Partial<Combo>) => set("combos", c.combos.map((k) => (k.id === id ? { ...k, ...v } : k)));

  return (
    <>
      <Seccion titulo="Asignar mesas automáticamente" texto="Usa las mesas que ya tienes en el POS › Mesas. Cuando alguien reserva, el sistema elige la mejor mesa libre para su grupo: primero tus preferidas, luego la que deja menos sillas vacías, y junta mesas si hace falta.">
        <Switch on={c.usarMesas} onChange={encender} label="Usar mis mesas para las reservas" hint={c.usarMesas ? `${reservables.length} de ${mesas.length} mesas se pueden reservar · ${asientos} asientos` : "Apagado: se reserva solo por aforo (pestaña Capacidad)."} />
      </Seccion>
      {c.usarMesas && (
        <>
          <section className="q-box pad rf-sec">
            <div className="rf-plano-hd">
              <h2>{armando ? "Toca las mesas que se juntan" : "Tu salón"}</h2>
              {sectores.length > 0 && (
                <div className="rs-tabs">
                  {sectores.map((s) => <button key={s.id} className={`rs-tab${salonVisible(salon, sector) === s.id ? " on" : ""}`} onClick={() => setSector(s.id)}>{s.nombre}</button>)}
                </div>
              )}
            </div>
            {!armando && (
              <div className="rf-probar">
                <span>Probar: un grupo de</span>
                <div className="rf-step">
                  <button onClick={() => setPrueba(Math.max(1, prueba - 1))} aria-label="Menos">−</button>
                  <b>{prueba}</b>
                  <button onClick={() => setPrueba(Math.min(60, prueba + 1))} aria-label="Más">+</button>
                </div>
                <span>{prueba === 1 ? "persona" : "personas"} →</span>
                {res[0] ? <Chip>{res[0].mesas.map(nombre).join(" + ")}</Chip> : <Chip tono="dn">No hay mesa para ese grupo</Chip>}
                {res[1] && <small className="rs-muted">si está ocupada: {res[1].mesas.map(nombre).join(" + ")}{res[2] ? `, luego ${res[2].mesas.map(nombre).join(" + ")}` : ""}</small>}
              </div>
            )}
            <Plano salon={salon} sector={sector} info={info} onMesa={tocarMesa} alto={380} />
            <Leyenda tonos={armando ? [["elegida", "En la combinación"], ["libre", "Reservable"], ["apagada", "No se reserva"]] : [["elegida", "La que elegiría"], ["libre", "Reservable"], ["apagada", "No se reserva"]]} />
            {armando && (
              <div className="rf-armar">
                <span>{armando.length ? armando.map(nombre).join(" + ") : "Ninguna mesa elegida"}</span>
                <div><Btn onClick={() => setArmando(null)}>Cancelar</Btn><Btn kind="pri" disabled={armando.length < 2} onClick={guardarCombo}>Crear combinación</Btn></div>
              </div>
            )}
          </section>

          <Seccion titulo="Cada mesa" texto="Para cuántas personas sirve cada mesa y cuáles ofrecer primero. «Primero» son tus preferidas (las que siempre das primero); «Al final» solo se usan si no queda otra.">
            {grupos.map((g) => (
              <div key={g.s?.id || "todas"} className="rf-grupo">
                {g.s && <h3>{g.s.nombre}</h3>}
                <div className="rf-mesas">
                  <div className="rf-mh"><span>Mesa</span><span>Reservable</span><span>Personas</span><span>Prioridad</span></div>
                  {g.l.map((m) => {
                    const k = cfg(m);
                    return (
                      <div key={m.id} id={`rf-m-${m.id}`} className={`rf-mesa${foco === m.id ? " foco" : ""}${k.reservable ? "" : " off"}`}>
                        <b>{m.nombre}</b>
                        <span><button type="button" role="switch" aria-checked={k.reservable} aria-label={`Reservar ${m.nombre}`} className={`q-swb${k.reservable ? " on" : ""}`} onClick={() => setMesa(m.id, { reservable: !k.reservable })} /></span>
                        <span className="rf-rango">
                          <Num v={k.min} on={(n) => setMesa(m.id, { min: n, max: Math.max(n, k.max) })} min={1} max={50} w={52} />
                          <i>a</i>
                          <Num v={k.max} on={(n) => setMesa(m.id, { max: n, min: Math.min(n, k.min) })} min={1} max={60} w={52} />
                        </span>
                        <span>
                          <select className="rs-in rf-pri" value={String(k.prioridad)} disabled={!k.reservable} onChange={(e) => setMesa(m.id, { prioridad: Number(e.target.value) })}>
                            {PRIORIDAD.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                          </select>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </Seccion>

          <Seccion titulo="Mesas que se juntan" texto="Para grupos grandes: qué mesas se pueden juntar y para cuántas personas sirven juntas. Ej.: la 4 + la 5 para 6 a 8 personas.">
            {!c.combos.length && <p className="rs-muted" style={{ margin: "0 0 12px", fontSize: 13.5 }}>Aún no hay combinaciones.</p>}
            <div className="rf-combos">
              {c.combos.map((k) => (
                <div key={k.id} className="rf-combo">
                  <b>{k.mesas.map(nombre).join(" + ")}</b>
                  <span className="rf-rango">
                    <Num v={k.min} on={(n) => setCombo(k.id, { min: n, max: Math.max(n, k.max) })} min={1} max={60} w={52} />
                    <i>a</i>
                    <Num v={k.max} on={(n) => setCombo(k.id, { max: n, min: Math.min(n, k.min) })} min={1} max={80} w={52} />
                    <i>pers.</i>
                  </span>
                  <select className="rs-in rf-pri" value={String(k.prioridad)} onChange={(e) => setCombo(k.id, { prioridad: Number(e.target.value) })}>
                    {PRIORIDAD.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  <button className="rf-x" onClick={() => set("combos", c.combos.filter((x) => x.id !== k.id))} aria-label="Quitar combinación">×</button>
                </div>
              ))}
            </div>
            {!armando && <Btn onClick={() => { setArmando([]); document.querySelector(".rf-plano-hd")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>+ Juntar mesas</Btn>}
          </Seccion>
        </>
      )}
    </>
  );
}

// ───────────── Correos ─────────────
function Correos({ c, set, d, rid, aviso }: { c: Config; set: SetFn; d: Datos; rid: string; aviso: (s: string) => void }) {
  const [ver, setVer] = useState<{ asunto: string; html: string } | null>(null);
  const [mail, setMail] = useState(d.email || "");
  const [enviando, setEnviando] = useState<string | null>(null);
  const abrir = async (prueba: string) => {
    try { setVer(await api<{ asunto: string; html: string }>("/api/panel/reservas/config", { method: "POST", json: { restaurantId: rid, prueba, ver: true } })); }
    catch { aviso("No se pudo abrir la vista previa"); }
  };
  const probar = async (prueba: string) => {
    setEnviando(prueba);
    try { await api("/api/panel/reservas/config", { method: "POST", json: { restaurantId: rid, prueba, email: mail } }); aviso(`Prueba enviada a ${mail}`); }
    catch (e) { aviso(e instanceof Error ? e.message : "No se pudo enviar"); }
    setEnviando(null);
  };
  const acciones = (p: string) => (
    <div className="rf-mail-acc">
      <Btn onClick={() => abrir(p)}>Ver correo</Btn>
      <Btn disabled={!mail || enviando === p} onClick={() => probar(p)}>{enviando === p ? "Enviando…" : "Enviarme una prueba"}</Btn>
    </div>
  );
  return (
    <>
      <Seccion titulo="Confirmación de la reserva" texto="Se envía apenas el cliente reserva, con el resumen, el link para agregarla al calendario y para cambiarla o cancelarla.">
        {acciones("creada")}
      </Seccion>
      <Seccion titulo="«¿Vienes?»" texto="Un recordatorio antes de la reserva con dos botones: «Sí, voy» o «No puedo». Si no puede, la mesa se libera sola. Si no responde, la reserva queda con la marca «No confirmó» y tu equipo decide.">
        <Switch on={c.confirmacion.activa} onChange={(v) => set("confirmacion", { ...c.confirmacion, activa: v })} label="Enviar «¿Vienes?»" />
        {c.confirmacion.activa && (
          <Field label="Enviarlo">
            <select className="rs-in" style={{ maxWidth: 320 }} value={c.confirmacion.horasAntes} onChange={(e) => set("confirmacion", { ...c.confirmacion, horasAntes: Number(e.target.value) })}>
              {[[3, "3 horas antes"], [6, "6 horas antes"], [12, "12 horas antes"], [24, "1 día antes"], [48, "2 días antes"], [72, "3 días antes"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              {![3, 6, 12, 24, 48, 72].includes(c.confirmacion.horasAntes) && <option value={c.confirmacion.horasAntes}>{c.confirmacion.horasAntes} horas antes</option>}
            </select>
          </Field>
        )}
        <small className="rs-muted rf-nota">No se envía de noche: entre 21:30 y 9:00 espera a la mañana.</small>
        {acciones("vienes")}
      </Seccion>
      <Seccion titulo="«¿Qué te pareció?»" texto="Después de la visita le pedimos una nota de 1 a 5 estrellas. Las notas altas se invitan a dejar la reseña en Google; las demás llegan solo a ti, en Reservas › Reseñas, para que puedas mejorar sin que quede público.">
        <Switch on={c.encuesta.activa} onChange={(v) => set("encuesta", { ...c.encuesta, activa: v })} label="Enviar «¿Qué te pareció?»" />
        {c.encuesta.activa && (
          <div className="rs-g2 rf-g">
            <Field label="Enviarlo">
              <select className="rs-in" value={c.encuesta.horasDespues} onChange={(e) => set("encuesta", { ...c.encuesta, horasDespues: Number(e.target.value) })}>
                {[[2, "2 horas después"], [4, "4 horas después"], [18, "Al día siguiente"], [48, "2 días después"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                {![2, 4, 18, 48].includes(c.encuesta.horasDespues) && <option value={c.encuesta.horasDespues}>{c.encuesta.horasDespues} horas después</option>}
              </select>
            </Field>
            <Field label="Invitar a Google desde">
              <Seg value={String(c.encuesta.googleDesde) as "4" | "5"} onChange={(v) => set("encuesta", { ...c.encuesta, googleDesde: Number(v) })} options={[["5", "5 estrellas"], ["4", "4 o 5 estrellas"]]} />
            </Field>
          </div>
        )}
        {!d.googleReviewUrl && (
          <div className="rf-av">Falta tu link de reseñas de Google. Sin él, todas las notas quedan solo para ti. <Link className="q-link" href="/panel/pagina-links/resenas">Agregarlo</Link></div>
        )}
        {acciones("encuesta")}
      </Seccion>
      <Seccion titulo="Correo para las pruebas">
        <input className="rs-in" type="email" style={{ maxWidth: 360 }} value={mail} onChange={(e) => setMail(e.target.value.trim())} placeholder="tu@correo.cl" />
        <small className="rs-muted rf-nota">Los correos salen a nombre de tu local, desde hola@quierocomer.cl. Las pruebas llevan [Prueba] en el asunto.</small>
      </Seccion>
      <Panel open={!!ver} onClose={() => setVer(null)} title="Vista previa" lead={ver?.asunto}>
        {ver && <iframe title="Vista previa del correo" className="rf-prev" srcDoc={ver.html} sandbox="" />}
      </Panel>
    </>
  );
}

const CSS = `
.rf-tabs{margin:0 0 14px}
.rf-sec{margin-bottom:14px}
.rf-sec h2{font-size:15.5px;font-weight:700;margin:0 0 4px;color:var(--ink)}
.rf-txt{margin:0 0 12px;font-size:13.5px;line-height:1.5;color:var(--ink2)}
.rf-g{align-items:start}
.rf-cnt{display:block;text-align:right;font-size:12px;margin-top:4px}
.rf-num{text-align:center;max-width:120px}
.rf-link{display:flex;gap:10px;align-items:center;border:1px solid var(--line);border-radius:12px;padding:8px 8px 8px 14px;margin-bottom:8px;min-width:0}
.rf-link a{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink);font-weight:600;font-size:14px;text-decoration:none}
.rf-dias{display:grid;gap:2px}
.rf-dia{display:grid;grid-template-columns:110px minmax(0,1fr) auto;gap:10px;align-items:start;padding:10px 0;border-top:1px solid #F3F1EC}
.rf-dia:first-child{border-top:0}
.rf-dn{padding-top:9px;font-weight:650}
.rf-turnos{display:flex;flex-direction:column;gap:6px;min-width:0}
.rf-turnos .rs-muted{padding-top:9px;font-size:13.5px}
.rf-turno{display:flex;align-items:center;gap:6px;min-width:0}
.rf-turno .rs-in{width:auto;flex:0 1 120px;min-width:0}
.rf-turno span{color:var(--ink3);font-size:13px}
.rf-x{border:0;background:none;color:var(--ink3);font-size:20px;line-height:1;width:30px;height:30px;border-radius:8px;cursor:pointer;flex:0 0 auto}
.rf-x:hover{background:#F5F5F4;color:#57534E}
.rf-dacc{display:flex;flex-direction:column;align-items:flex-end;gap:2px;padding-top:4px}
.rf-add{display:flex;gap:8px;max-width:360px}
.rf-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.rf-chip{display:inline-flex;align-items:center;gap:4px;background:#FFF4D6;color:#A86E00;border:1px solid #F7DD9A;border-radius:999px;padding:3px 4px 3px 11px;font-size:13px;font-weight:600}
.rf-chip button{border:0;background:none;color:#A86E00;font-size:16px;line-height:1;cursor:pointer;width:22px;height:22px;border-radius:50%}
.rf-chip button:hover{background:#F7DD9A}
.rf-plano-hd{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.rf-plano-hd h2{margin:0}
.rf-probar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;font-size:13.5px;color:var(--ink2)}
.rf-step{display:inline-flex;align-items:center;border:1px solid var(--pline);border-radius:10px;overflow:hidden}
.rf-step button{border:0;background:#fff;width:32px;height:32px;font-size:17px;cursor:pointer;color:#57534E}
.rf-step button:hover{background:#F5F5F4}
.rf-step b{min-width:28px;text-align:center;font-variant-numeric:tabular-nums}
.rf-armar{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px;padding:10px 12px;background:#FFFBF0;border:1px solid #F7DD9A;border-radius:12px;font-size:13.5px;font-weight:600}
.rf-armar div{display:flex;gap:8px}
.rf-grupo+.rf-grupo{margin-top:16px}
.rf-grupo h3{font-size:13px;font-weight:700;color:var(--ink3);text-transform:uppercase;letter-spacing:.04em;margin:0 0 6px}
.rf-mesas{display:grid}
.rf-mh,.rf-mesa{display:grid;grid-template-columns:minmax(0,1fr) 90px 150px 130px;gap:10px;align-items:center}
.rf-mh{font-size:11.5px;font-weight:700;color:var(--ink3);text-transform:uppercase;letter-spacing:.04em;padding:0 8px 6px}
.rf-mesa{padding:7px 8px;border-top:1px solid #F3F1EC;border-radius:10px;scroll-margin:120px}
.rf-mesa.foco{background:#FFFBF0}
.rf-mesa.off b{color:var(--ink3)}
.rf-mesa b{font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rf-rango{display:flex;align-items:center;gap:6px}
.rf-rango i{font-style:normal;color:var(--ink3);font-size:12.5px}
.rf-rango .rs-in{padding:7px 4px}
.rf-pri{padding:7px 8px}
.rf-combos{display:grid;gap:8px;margin-bottom:12px}
.rf-combo{display:grid;grid-template-columns:minmax(0,1fr) auto 130px 30px;gap:10px;align-items:center;border:1px solid var(--line);border-radius:12px;padding:8px 8px 8px 12px}
.rf-combo b{font-weight:650;overflow-wrap:anywhere}
.rf-mail-acc{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
.rf-nota{display:block;margin-top:8px;font-size:12.5px}
.rf-av{margin-top:12px;background:#FFFBF0;border:1px solid #F7DD9A;border-radius:12px;padding:10px 14px;font-size:13.5px;color:#57534E}
.rf-prev{width:100%;height:70vh;border:1px solid var(--line);border-radius:12px;background:#fff}
.rf .q-sw{margin-bottom:6px}
.rf-save{position:sticky;bottom:0;z-index:5;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin:18px -4px 0;padding:12px 14px;background:rgba(255,255,255,.96);backdrop-filter:blur(6px);border:1px solid var(--line);border-radius:14px;box-shadow:0 -4px 18px rgba(28,25,23,.06);font-size:13.5px;color:#A86E00;font-weight:600;border-color:#F7DD9A}
.rf-save div{display:flex;gap:8px;margin-left:auto}
@media (max-width:720px){
  .rf-dia{grid-template-columns:minmax(0,1fr) auto}
  .rf-dn{grid-column:1/-1;padding-top:0}
  .rf-dia .rf-turnos{grid-column:1}
  .rf-mh{display:none}
  .rf-mesa{grid-template-columns:minmax(0,1fr) auto;row-gap:8px;padding:10px 8px}
  .rf-mesa>b{grid-column:1}
  .rf-mesa>span:nth-of-type(1){grid-column:2;grid-row:1;justify-self:end}
  .rf-mesa>span:nth-of-type(2){grid-column:1}
  .rf-mesa>span:nth-of-type(3){grid-column:2}
  .rf-combo{grid-template-columns:minmax(0,1fr) 30px}
  .rf-combo .rf-rango{grid-column:1}
  .rf-combo .rf-pri{grid-column:1;max-width:160px}
  .rf-combo .rf-x{grid-column:2;grid-row:1}
  .rf-save div{width:100%}
  .rf-save div .q-btn{flex:1}
}
`;

"use client";
// Tienda online › Anuncios (dic 2026): cinta arriba de toda la tienda («Hoy 30% dcto con JUEVES30»).
// Datos en ecommerceStoreConfig.anuncios (src/lib/ecommerce/anuncios.ts), por sucursal.
import { useEffect, useState } from "react";
import { Plus, Trash2, ExternalLink, Megaphone } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { PageHead, Btn, Panel, Field, Switch, Pill, Toast, Empty, Girando, V2Styles } from "@/components/v2/ui";
import { Cinta, IconoCinta } from "@/components/ecommerce/CintaAnuncios";
import { COLORES_ANUNCIO, ICONOS_ANUNCIO, anuncioVigente, cuandoSeMuestra, type Anuncio } from "@/lib/ecommerce/anuncios";

const DIAS: [number, string][] = [[1, "L"], [2, "M"], [3, "M"], [4, "J"], [5, "V"], [6, "S"], [0, "D"]];
const NOMBRE_ICONO: Record<string, string> = { regalo: "Regalo", fuego: "Fuego", moto: "Delivery", estrella: "Estrella", megafono: "Megáfono", porcentaje: "Porcentaje", ninguno: "Sin ícono" };

const nuevo = (): Anuncio => ({ id: Math.random().toString(36).slice(2, 10), activo: true, texto: "", codigo: null, color: COLORES_ANUNCIO[0], icono: "regalo", dias: [], desde: null, hasta: null, horaDesde: null, horaHasta: null, link: null, cerrable: true, movimiento: false, donde: "ambos" });

export default function Anuncios() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId || "";
  const [lista, setLista] = useState<Anuncio[] | null>(null);
  const [slug, setSlug] = useState<string | null>(null);
  const [ed, setEd] = useState<Anuncio | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [conHorario, setConHorario] = useState(false);

  useEffect(() => {
    if (!rid) return;
    setLista(null);
    fetch(`/api/panel/ecommerce/anuncios?restaurantId=${rid}`).then((r) => r.json()).then((d) => { setLista(d.anuncios || []); setSlug(d.slug || null); }).catch(() => setLista([]));
  }, [rid]);

  function aviso(t: string) { setToast(t); setTimeout(() => setToast(null), 2200); }

  async function guardar(nueva: Anuncio[], msg: string) {
    setGuardando(true);
    try {
      const r = await fetch("/api/panel/ecommerce/anuncios", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, anuncios: nueva }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Error");
      setLista(d.anuncios);
      aviso(msg);
      return true;
    } catch { aviso("No se pudo guardar. Intenta de nuevo."); return false; } finally { setGuardando(false); }
  }

  function abrir(a: Anuncio) { setEd({ ...a }); setConHorario(!!(a.horaDesde && a.horaHasta)); }

  async function guardarEd() {
    if (!ed || !lista) return;
    if (!ed.texto.trim()) { aviso("Escribe el mensaje del anuncio"); return; }
    const a = conHorario ? { ...ed, horaDesde: ed.horaDesde || "18:00", horaHasta: ed.horaHasta || "20:00" } : { ...ed, horaDesde: null, horaHasta: null };
    const existe = lista.some((x) => x.id === a.id);
    const ok = await guardar(existe ? lista.map((x) => (x.id === a.id ? a : x)) : [...lista, a], existe ? "Anuncio guardado" : "Anuncio creado");
    if (ok) setEd(null);
  }

  async function borrar() {
    if (!ed || !lista) return;
    if (!lista.some((x) => x.id === ed.id)) { setEd(null); return; }
    if (!confirm("¿Borrar este anuncio?")) return;
    const ok = await guardar(lista.filter((x) => x.id !== ed.id), "Anuncio borrado");
    if (ok) setEd(null);
  }

  const set = (p: Partial<Anuncio>) => setEd((e) => (e ? { ...e, ...p } : e));
  const verTienda = slug ? `/ecommerce/${slug}` : null;

  return (
    <div className="q an">
      <V2Styles /><style>{CSS}</style>
      <PageHead title="Anuncios" lead="Una cinta arriba de toda tu tienda para avisar promociones, códigos de descuento o cambios de horario."
        actions={<>
          {verTienda && <a className="q-btn q-ghost" href={verTienda} target="_blank" rel="noreferrer"><ExternalLink /> Ver tienda</a>}
          {lista && lista.length > 0 && lista.length < 10 && <Btn kind="pri" onClick={() => abrir(nuevo())}><Plus /> Nuevo anuncio</Btn>}
        </>} />

      {!lista ? <Girando texto="Cargando anuncios…" /> : lista.length === 0 ? (
        <div className="q-box">
          <div className="an-demo"><Cinta a={{ ...nuevo(), texto: "Hoy 30% de descuento con", codigo: "JUEVES30" }} /></div>
          <Empty title="Aún no tienes anuncios" text="Crea uno y aparecerá arriba de tu tienda. Puedes elegir el color, el ícono y qué días se muestra." action={<Btn kind="pri" onClick={() => abrir(nuevo())}><Plus /> Crear anuncio</Btn>} />
        </div>
      ) : (
        <div className="q-box an-lista">
          {lista.map((a) => {
            const ahora = anuncioVigente(a);
            return (
              <button type="button" key={a.id} className="an-fila" onClick={() => abrir(a)}>
                <span className="an-sq" style={{ background: a.color }}><IconoCinta icono={a.icono} size={15} /></span>
                <span className="an-t"><b>{a.texto}{a.codigo ? ` ${a.codigo}` : ""}</b><small>{cuandoSeMuestra(a)}</small></span>
                {!a.activo ? <Pill>Apagado</Pill> : ahora ? <Pill tone="ok">Visible ahora</Pill> : <Pill tone="amber">Programado</Pill>}
              </button>
            );
          })}
          {lista.length > 1 && <p className="an-nota"><Megaphone size={14} /> Si hay más de un anuncio visible a la vez, van rotando cada 5 segundos.</p>}
        </div>
      )}

      <Panel open={!!ed} onClose={() => setEd(null)} title={ed && lista?.some((x) => x.id === ed.id) ? "Editar anuncio" : "Nuevo anuncio"}
        footer={ed && <>
          {lista?.some((x) => x.id === ed.id) && <Btn kind="danger" onClick={borrar} disabled={guardando}><Trash2 /> Borrar</Btn>}
          <Btn kind="pri" onClick={guardarEd} disabled={guardando} style={{ marginLeft: "auto" }}>{guardando ? "Guardando…" : "Guardar anuncio"}</Btn>
        </>}>
        {ed && <>
          <div className="an-pv"><small>Vista previa</small><Cinta a={{ ...ed, texto: ed.texto || "Tu mensaje aquí" }} /></div>
          <Switch on={ed.activo} onChange={(v) => set({ activo: v })} label="Anuncio encendido" hint="Apágalo para guardarlo sin mostrarlo." />
          <Switch on={ed.movimiento} onChange={(v) => set({ movimiento: v })} label="Texto en movimiento" hint="La cinta pasa como un letrero, de derecha a izquierda." />
          <div className="q-f"><label>¿Dónde se muestra? <small>tienda web, app o ambas</small></label>
            <div className="an-dias">
              {([["ambos", "Web y App"], ["web", "Solo web"], ["app", "Solo app"]] as const).map(([v, l]) => (
                <button type="button" key={v} className={`an-dia${ed.donde === v ? " on" : ""}`} onClick={() => set({ donde: v })}>{l}</button>
              ))}
            </div>
          </div>
          <Field label="Mensaje"><input value={ed.texto} maxLength={140} onChange={(e) => set({ texto: e.target.value })} placeholder="Hoy 30% de descuento con" /></Field>
          <div className="an-g2">
            <Field label="Código de descuento" opt hint="Se muestra en una pastilla. Al tocarla se copia y queda puesto en el pago."><input value={ed.codigo || ""} maxLength={30} onChange={(e) => set({ codigo: e.target.value.toUpperCase().replace(/\s+/g, "") || null })} placeholder="JUEVES30" /></Field>
            <Field label="Al tocar la cinta, ir a" opt hint="Un link, por ejemplo tu Instagram o una página de tu tienda."><input value={ed.link || ""} onChange={(e) => set({ link: e.target.value || null })} placeholder="https://…" /></Field>
          </div>
          <div className="q-f"><label>Color</label>
            <div className="an-cols">
              {COLORES_ANUNCIO.map((c) => <button type="button" key={c} className={`an-col${ed.color === c ? " on" : ""}`} style={{ background: c }} onClick={() => set({ color: c })} aria-label={`Color ${c}`} />)}
              <label className={`an-col an-prop${!COLORES_ANUNCIO.includes(ed.color) ? " on" : ""}`} title="Otro color" style={!COLORES_ANUNCIO.includes(ed.color) ? { background: ed.color } : undefined}>
                <input type="color" value={ed.color} onChange={(e) => set({ color: e.target.value.toUpperCase() })} />
              </label>
            </div>
          </div>
          <div className="q-f"><label>Ícono</label>
            <div className="an-icos">
              {ICONOS_ANUNCIO.map((k) => <button type="button" key={k} title={NOMBRE_ICONO[k]} className={`an-ico${ed.icono === k ? " on" : ""}`} onClick={() => set({ icono: k })}>{k === "ninguno" ? "—" : <IconoCinta icono={k} size={16} />}</button>)}
            </div>
          </div>
          <div className="q-f"><label>¿Qué días se muestra? <small>sin marcar = todos los días</small></label>
            <div className="an-dias">
              {DIAS.map(([d, l]) => <button type="button" key={d} className={`an-dia${ed.dias.includes(d) ? " on" : ""}`} onClick={() => set({ dias: ed.dias.includes(d) ? ed.dias.filter((x) => x !== d) : [...ed.dias, d] })}>{l}</button>)}
            </div>
          </div>
          <div className="an-g2">
            <Field label="Desde" opt><input type="date" value={ed.desde || ""} onChange={(e) => set({ desde: e.target.value || null })} /></Field>
            <Field label="Hasta" opt><input type="date" value={ed.hasta || ""} onChange={(e) => set({ hasta: e.target.value || null })} /></Field>
          </div>
          <Switch on={conHorario} onChange={setConHorario} label="Solo en un horario" hint="Por ejemplo, un happy hour de 18:00 a 20:00." />
          {conHorario && <div className="an-g2">
            <Field label="Desde las"><input type="time" value={ed.horaDesde || "18:00"} onChange={(e) => set({ horaDesde: e.target.value })} /></Field>
            <Field label="Hasta las"><input type="time" value={ed.horaHasta || "20:00"} onChange={(e) => set({ horaHasta: e.target.value })} /></Field>
          </div>}
        </>}
      </Panel>
      <Toast text={toast} />
    </div>
  );
}

const CSS = `
.an .an-demo{border-radius:12px;overflow:hidden;margin-bottom:6px}
.an .an-lista{padding:6px}
.an .an-fila{display:flex;align-items:center;gap:12px;width:100%;padding:12px;border:0;background:transparent;border-radius:12px;text-align:left;cursor:pointer;font:inherit;color:var(--ink)}
.an .an-fila:hover{background:var(--amber-tint2,#FFF6DF)}
.an .an-sq{width:34px;height:34px;border-radius:10px;color:#fff;display:flex;align-items:center;justify-content:center;flex:none}
.an .an-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.an .an-t b{font-size:14.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.an .an-t small{font-size:12.5px;color:var(--mute)}
.an .an-nota{display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--mute);padding:8px 12px 6px;margin:0}
.an-pv{margin-bottom:16px}.an-pv small{display:block;font-size:12px;color:var(--mute);margin-bottom:6px}.an-pv .qca{border-radius:10px;padding-top:9px}
.an-g2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media(max-width:640px){.an-g2{grid-template-columns:1fr;gap:0}}
.an-cols,.an-icos,.an-dias{display:flex;gap:8px;flex-wrap:wrap}
.an-col{width:32px;height:32px;border-radius:9px;border:0;cursor:pointer;position:relative}
.an-col.on{outline:2px solid #FEAC01;outline-offset:2px}
.an-prop{background:conic-gradient(#ef4444,#f59e0b,#22c55e,#06b6d4,#3b82f6,#a855f7,#ef4444);display:block;overflow:hidden}
.an-prop input{opacity:0;position:absolute;inset:0;width:100%;height:100%;cursor:pointer;border:0;padding:0}
.an-ico,.an-dia{min-width:38px;height:36px;border-radius:10px;border:1px solid var(--pline,#E5DFD5);background:#fff;color:var(--ink);display:flex;align-items:center;justify-content:center;font:inherit;font-weight:600;font-size:13.5px;cursor:pointer}
.an-ico.on,.an-dia.on{background:#FFF4D6;border-color:#F7DD9A;color:#A86E00}
`;

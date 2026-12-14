"use client";
// Mi carta › Modificadores v2 (004 · prototipo v53). Misma API que ModifierTemplatesTab:
// GET/POST/PUT/DELETE /api/admin/modifier-templates (mismos cuerpos) y, para Toteat,
// /api/admin/modifier-templates/toteat-available + PUT { importToteatToGroup }.
// Un «modificador» es una plantilla; cada plantilla tiene una o más preguntas (grupos) con sus opciones.
// Dirección: /panel/menus?tab=modificadores [&buscar=] y el editor en &modificador=<id>|nuevo; &traer=toteat.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Search, Utensils, GripVertical, X, Download, ChevronRight } from "lucide-react";
import { DndContext, closestCenter, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy, arrayMove } from "@dnd-kit/sortable";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { Btn, Empty, Panel, Toast, V2Styles, fmt, Girando } from "@/components/v2/ui";
import { Arrastrable, Buscador, Confirmar, EstilosComun, norm, useCarta, useUrl, type CartaCat, type CartaProd } from "./comun";

import CargaQC from "@/components/v2/CargaQC";
type Opt = { id: string; name: string; priceAdjustment: number; isHidden?: boolean; position: number; toteatProductId?: string | null };
type Grp = { id: string; name: string; required: boolean; minSelect: number; maxSelect: number; position: number; showOptionFinalPrice?: boolean; allowRepeat?: boolean; options: Opt[] };
type Tpl = { id: string; name: string; groups: Grp[]; dishes: { id: string; name: string }[] };

const API = "/api/admin/modifier-templates";
// Cada llamada tiene tiempo máximo: si la red o el servidor se cuelgan, el botón no queda pegado en «Guardando…».
async function req(method: string, body: object) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20000);
  try {
    return await fetch(API, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
  } catch {
    throw new Error("La conexión tardó demasiado. Revisa tu internet y vuelve a guardar.");
  } finally { clearTimeout(t); }
}
async function reqJson(method: string, body: object) {
  const r = await req(method, body);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "No se pudo guardar");
  return d;
}
const mas = (n: number) => `${n < 0 ? "−" : "+"}${fmt(Math.abs(n))}`;
const reglaCorta = (g: { required: boolean; minSelect: number; maxSelect: number }) =>
  g.maxSelect <= 1 ? "Elige 1" : g.required && g.minSelect === g.maxSelect ? `Elige ${g.maxSelect}` : `Hasta ${g.maxSelect}`;
const sinToteat = (o: { priceAdjustment: number; toteatProductId?: string | null }) => o.priceAdjustment !== 0 && !o.toteatProductId;

export default function Modificadores() {
  const { selectedRestaurantId: rid, restaurants } = useAdminSession();
  const toteat = !!(restaurants?.find((r) => r.id === rid) as { hasToteat?: boolean } | undefined)?.hasToteat;
  const { cats, prods } = useCarta(rid);
  const { sp, set } = useUrl();
  const [lista, setLista] = useState<Tpl[] | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const avisar = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };

  const cargar = useCallback(async () => {
    if (!rid) return;
    const d = await fetch(`${API}?restaurantId=${rid}`).then((r) => r.json()).catch(() => null);
    setLista(Array.isArray(d) ? d : []);
  }, [rid]);
  useEffect(() => { cargar(); }, [cargar]);

  const buscar = sp?.get("buscar") || "";
  const abierto = sp?.get("modificador") || null;
  const traer = sp?.get("traer") === "toteat";
  const filtrados = useMemo(() => {
    const t = norm(buscar);
    if (!t) return lista || [];
    return (lista || []).filter((m) => norm(m.name).includes(t) || m.groups.some((g) => norm(g.name).includes(t) || g.options.some((o) => norm(o.name).includes(t))));
  }, [lista, buscar]);
  const actual = abierto && abierto !== "nuevo" ? lista?.find((m) => m.id === abierto) || null : null;

  if (!rid) return null;
  return (
    <div className="q">
      <V2Styles /><EstilosComun /><Estilos />
      <div className="mc-hd mo-hd"><div style={{ flex: 1, minWidth: 0 }}><h1>Modificadores</h1>
        <p className="q-lead">Opciones que el cliente elige al pedir: tamaños, extras, salsas, punto de cocción.</p></div>
        <div className="mc-hd-a">{toteat && <Btn onClick={() => set({ traer: "toteat", modificador: null }, true)} title="Traer de Toteat" aria-label="Traer de Toteat"><Download className="mo-mob" /><span className="mo-dsk">Traer de Toteat</span></Btn>}
          <Btn kind="pri" onClick={() => set({ modificador: "nuevo", traer: null }, true)}><Plus />Nuevo</Btn></div></div>

      <div className="mo-bus"><Search /><input value={buscar} placeholder="Buscar modificador u opción…" onChange={(e) => set({ buscar: e.target.value || null })} />
        {buscar && <button type="button" aria-label="Borrar búsqueda" onClick={() => set({ buscar: null })}><X /></button>}</div>

      {!lista && <CargaQC enPagina />}
      {lista && !lista.length && <Empty title="Todavía no tienes modificadores" text="Por ejemplo, «Tamaño» con Normal y Grande (+$2.000), o «Salsas» para elegir hasta 3." action={<Btn kind="pri" onClick={() => set({ modificador: "nuevo" }, true)}><Plus />Crear el primero</Btn>} />}
      {lista && !!lista.length && !filtrados.length && <div className="q-box mc-mut">Ningún modificador u opción coincide con «{buscar}».</div>}

      <div className="mo-grid">{filtrados.map((m) => {
        const g = m.groups[0];
        const opts = m.groups.flatMap((x) => x.options);
        const falta = toteat && opts.some(sinToteat);
        return (
          <div key={m.id} className="mo-card" role="button" tabIndex={0} onClick={() => set({ modificador: m.id }, true)} onKeyDown={(e) => { if (e.key === "Enter") set({ modificador: m.id }, true); }}>
            <div className="mo-t"><b>{m.name}</b>{g && <em className={g.required ? "mo-obl" : "mo-opc"}>{g.required ? "Obligatorio" : "Opcional"}</em>}</div>
            <small className="mo-s">{g ? `${reglaCorta(g)} · ${opts.length} ${opts.length === 1 ? "opción" : "opciones"}` : "Sin opciones todavía"}{m.groups.length > 1 ? ` · ${m.groups.length} preguntas` : ""}</small>
            {!!opts.length && <div className="mo-pills">{opts.slice(0, 8).map((o) => <span key={o.id} className={o.isHidden ? "off" : ""}>{o.name}{o.priceAdjustment !== 0 && <i> {mas(o.priceAdjustment)}</i>}{o.isHidden && " · agotado"}</span>)}
              {opts.length > 8 && <span className="mo-more">+{opts.length - 8}</span>}</div>}
            <div className="mo-pie"><span><Utensils />{m.dishes.length ? `En ${m.dishes.length} plato${m.dishes.length === 1 ? "" : "s"}` : "Sin platos"}</span>{falta && <em>Sin código Toteat</em>}</div>
            <ChevronRight className="mo-ir" aria-hidden />
          </div>);
      })}</div>

      {(abierto === "nuevo" || actual) && <Editor key={abierto!} m={actual} rid={rid} toteat={toteat} cats={cats} prods={prods} onClose={() => set({ modificador: null })}
        onListo={(t) => { avisar(t); cargar(); }} onAbrir={(id) => { cargar().then(() => set({ modificador: id })); }} />}
      {traer && lista && <Traer rid={rid} lista={lista} onClose={() => set({ traer: null })} onListo={(t, id) => { avisar(t); cargar().then(() => set({ traer: null, modificador: id })); }} />}
      <Toast text={toast} />
    </div>
  );
}

// ── Editor ──
type EO = { key: string; id?: string; name: string; precio: string; hay: boolean; toteat: string | null };
type EG = { key: string; id?: string; name: string; required: boolean; min: number; max: number; showFinal: boolean; repetir: boolean; opts: EO[] };
let seq = 0;
const k = () => `n${++seq}`;
const desdeGrupo = (g: Grp): EG => ({ key: g.id, id: g.id, name: g.name, required: g.required, min: g.minSelect, max: g.maxSelect, showFinal: !!g.showOptionFinalPrice, repetir: !!g.allowRepeat,
  opts: g.options.map((o) => ({ key: o.id, id: o.id, name: o.name, precio: o.priceAdjustment ? String(o.priceAdjustment) : "", hay: !o.isHidden, toteat: o.toteatProductId || null })) });
const grupoNuevo = (): EG => ({ key: k(), name: "", required: false, min: 0, max: 1, showFinal: false, repetir: false, opts: [{ key: k(), name: "", precio: "", hay: true, toteat: null }] });
const precioN = (s: string) => Number(String(s).replace(/[^\d-]/g, "")) || 0;
function frase(g: EG) {
  if (g.required) return g.min === g.max ? `Tiene que elegir ${g.max}.` : `Tiene que elegir entre ${g.min} y ${g.max}.`;
  return g.max <= 1 ? "Puede elegir 1, o ninguna." : `Puede elegir hasta ${g.max}, o ninguna.`;
}

function Editor({ m, rid, toteat, cats, prods, onClose, onListo, onAbrir }: { m: Tpl | null; rid: string; toteat: boolean; cats: CartaCat[]; prods: CartaProd[]; onClose: () => void; onListo: (t: string) => void; onAbrir: (id: string) => void }) {
  const [nombre, setNombre] = useState(m?.name || "");
  const [grupos, setGrupos] = useState<EG[]>(m?.groups.length ? m.groups.map(desdeGrupo) : [grupoNuevo()]);
  const [gi, setGi] = useState(0);
  const [platos, setPlatos] = useState<{ id: string; name: string }[]>(m?.dishes || []);
  const [buscando, setBuscando] = useState(false);
  const [borrar, setBorrar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }));

  const g = grupos[Math.min(gi, grupos.length - 1)];
  const setG = (ch: Partial<EG>) => setGrupos((l) => l.map((x) => (x.key === g.key ? { ...x, ...ch } : x)));
  const setO = (key: string, ch: Partial<EO>) => setG({ opts: g.opts.map((o) => (o.key === key ? { ...o, ...ch } : o)) });
  const onDrag = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const a = g.opts.findIndex((o) => o.key === e.active.id), b = g.opts.findIndex((o) => o.key === e.over!.id);
    if (a >= 0 && b >= 0) setG({ opts: arrayMove(g.opts, a, b) });
  };
  const tipo = (obl: boolean) => setG(obl ? { required: true, min: Math.max(1, g.min), max: Math.max(g.max, Math.max(1, g.min)) } : { required: false, min: 0 });

  const limpio = () => grupos.map((x) => ({ ...x, name: x.name.trim() || nombre.trim(), opts: x.opts.filter((o) => o.name.trim()) }));
  function validar(): string | null {
    if (!nombre.trim()) return "Ponle un nombre al modificador";
    for (const x of limpio()) {
      if (!x.opts.length) return `Agrega al menos una opción${grupos.length > 1 ? ` en «${x.name}»` : ""}`;
      if (x.max < 1) return "El máximo tiene que ser 1 o más";
      if (x.required && x.min < 1) return "Si es obligatorio, el mínimo es 1 o más";
      if (x.min > x.max) return "El mínimo no puede ser mayor que el máximo";
    }
    return null;
  }

  /** Crea la plantilla completa (nueva o copia) con las mismas llamadas que la pantalla anterior. */
  async function crear(name: string, conPlatos: boolean) {
    const gs = limpio();
    const t: Tpl = await reqJson("POST", { restaurantId: rid, name, groups: gs.map((x) => ({ name: x.name, required: x.required, minSelect: x.min, maxSelect: x.max, options: x.opts.map((o) => ({ name: o.name.trim(), priceAdjustment: precioN(o.precio) })) })) });
    const extra: Promise<unknown>[] = [];
    gs.forEach((x, i) => {
      const cg = t.groups[i]; if (!cg) return;
      if (x.showFinal) extra.push(reqJson("PUT", { groupId: cg.id, showOptionFinalPrice: true }));
      if (x.repetir) extra.push(reqJson("PUT", { groupId: cg.id, allowRepeat: true }));
      x.opts.forEach((o, j) => { const co = cg.options[j]; if (!co) return; if (!o.hay) extra.push(reqJson("PUT", { optionId: co.id, isHidden: true })); if (o.toteat) extra.push(reqJson("PUT", { optionId: co.id, toteatProductId: o.toteat })); });
    });
    if (conPlatos) platos.forEach((p) => extra.push(reqJson("PUT", { templateId: t.id, assignDishId: p.id })));
    await Promise.all(extra);
    return t;
  }

  async function guardarCambios(orig: Tpl) {
    if (nombre.trim() !== orig.name) await reqJson("PUT", { templateId: orig.id, name: nombre.trim() });
    const gs = limpio();
    const vivos = new Set(gs.map((x) => x.id).filter(Boolean));
    for (const og of orig.groups) if (!vivos.has(og.id)) await reqJson("DELETE", { groupId: og.id });
    const idsGrupos: string[] = [];
    for (const x of gs) {
      let gid = x.id;
      const og = orig.groups.find((y) => y.id === gid);
      if (!gid) {
        const ng: Grp = await reqJson("PUT", { addGroupToTemplate: orig.id, name: x.name, required: x.required, minSelect: x.min, maxSelect: x.max });
        gid = ng.id;
        if (x.showFinal) await reqJson("PUT", { groupId: gid, showOptionFinalPrice: true });
        if (x.repetir) await reqJson("PUT", { groupId: gid, allowRepeat: true });
      } else if (og && (og.name !== x.name || og.required !== x.required || og.minSelect !== x.min || og.maxSelect !== x.max || !!og.showOptionFinalPrice !== x.showFinal)) {
        await reqJson("PUT", { groupId: gid, name: x.name, required: x.required, minSelect: x.min, maxSelect: x.max, showOptionFinalPrice: x.showFinal });
      }
      if (og && !!og.allowRepeat !== x.repetir) await reqJson("PUT", { groupId: gid, allowRepeat: x.repetir });
      idsGrupos.push(gid!);
      const oVivas = new Set(x.opts.map((o) => o.id).filter(Boolean));
      for (const oo of og?.options || []) if (!oVivas.has(oo.id)) await reqJson("DELETE", { optionId: oo.id });
      // Opciones ya existentes que cambiaron (nombre, precio, agotada): se guardan en paralelo, no una por una.
      const cambios: Promise<unknown>[] = [];
      const orden: string[] = [];
      for (const o of x.opts) {
        const precio = precioN(o.precio);
        const codeNow = o.toteat || null;
        if (!o.id) {
          const no: Opt = await reqJson("PUT", { addOptionToGroup: gid, name: o.name.trim(), priceAdjustment: precio, toteatProductId: codeNow });
          o.id = no.id; // si algo falla después, al reintentar no se vuelve a crear (no se duplica)
          if (!o.hay) cambios.push(reqJson("PUT", { optionId: no.id, isHidden: true }));
          orden.push(no.id);
        } else {
          const oo = og?.options.find((y) => y.id === o.id);
          const codePrev = oo?.toteatProductId || null;
          if (oo && (oo.name !== o.name.trim() || oo.priceAdjustment !== precio || !!oo.isHidden !== !o.hay || codePrev !== codeNow)) cambios.push(reqJson("PUT", { optionId: o.id, name: o.name.trim(), priceAdjustment: precio, isHidden: !o.hay, toteatProductId: codeNow }));
          orden.push(o.id);
        }
      }
      await Promise.all(cambios);
      const antes = (og?.options || []).filter((y) => oVivas.has(y.id)).map((y) => y.id);
      if (orden.join() !== antes.join()) await reqJson("PUT", { reorderOptions: { groupId: gid, ids: orden } });
    }
    const antesG = orig.groups.filter((y) => vivos.has(y.id)).map((y) => y.id);
    if (idsGrupos.join() !== antesG.join() && idsGrupos.length > 1) await reqJson("PUT", { reorderGroups: { templateId: orig.id, ids: idsGrupos } });
    const ahora = new Set(platos.map((p) => p.id)), antesP = new Set(orig.dishes.map((p) => p.id));
    await Promise.all([
      ...platos.filter((p) => !antesP.has(p.id)).map((p) => reqJson("PUT", { templateId: orig.id, assignDishId: p.id })),
      ...orig.dishes.filter((p) => !ahora.has(p.id)).map((p) => reqJson("PUT", { templateId: orig.id, unassignDishId: p.id })),
    ]);
  }

  async function guardar() {
    setError(null);
    const e = validar(); if (e) return setError(e);
    setGuardando(true);
    try {
      if (m) { await guardarCambios(m); onListo("Cambios guardados"); onClose(); }
      else { await crear(nombre.trim(), true); onListo("Modificador creado"); onClose(); }
    } catch (x) { setError((x as Error).message); onListo("Algo no se guardó; revisa y vuelve a intentar"); }
    setGuardando(false);
  }
  async function duplicar() {
    const e = validar(); if (e) return setError(e);
    try { const t = await crear(`${nombre.trim()} (copia)`, false); onListo("Copia creada, sin platos"); onAbrir(t.id); } catch (x) { setError((x as Error).message); }
  }
  async function eliminar() {
    try { await reqJson("DELETE", { templateId: m!.id }); onListo("Modificador eliminado"); onClose(); } catch (x) { setError((x as Error).message); setBorrar(false); }
  }

  const agregarCat = (c: CartaCat) => {
    const ya = new Set(platos.map((p) => p.id));
    setPlatos([...platos, ...prods.filter((p) => p.categoryId === c.id && !ya.has(p.id)).map((p) => ({ id: p.id, name: p.name }))]);
    setBuscando(false);
  };
  const sinCodigo = grupos.flatMap((x) => x.opts).filter((o) => o.name.trim() && sinToteat({ priceAdjustment: precioN(o.precio), toteatProductId: o.toteat }));
  const visibles = g.opts.filter((o) => o.name.trim());
  // Con «Mostrar el precio final», la vista previa usa de ejemplo el primer plato que tiene este modificador.
  const ejemplo = platos.map((p) => prods.find((x) => x.id === p.id)).find(Boolean) || prods[0];
  const precioPrev = (n: number) => (g.showFinal && ejemplo ? fmt(ejemplo.price + n) : n ? mas(n) : "");

  return (
    <Panel open onClose={onClose} title={m ? m.name : "Nuevo modificador"}
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" disabled={guardando} onClick={guardar}>{guardando ? "Guardando…" : m ? "Guardar" : "Crear modificador"}</Btn></>}>
      <div className="q-sec">
        <div className="q-f"><label>Nombre</label><input value={nombre} placeholder="Ej: Proteína extra" onChange={(e) => setNombre(e.target.value)} /></div>
        {grupos.length > 1 && <div className="mo-qs">{grupos.map((x, i) => <button key={x.key} type="button" className={i === gi ? "is-on" : ""} onClick={() => setGi(i)}>{x.name.trim() || `Pregunta ${i + 1}`}</button>)}</div>}
        <div className="q-f" style={{ marginBottom: 0 }}><label>Lo que ve el cliente</label><input value={g.name} placeholder={nombre ? `Ej: ¿${nombre}?` : "Ej: ¿Le agregas proteína?"} onChange={(e) => setG({ name: e.target.value })} />
          <small className="q-hint">Aparece en la carta, arriba de las opciones.</small></div>
      </div>

      <div className="q-sec"><h4>¿Cuántas puede elegir?</h4>
        <div className="mc-seg"><button type="button" className={g.required ? "is-on" : ""} onClick={() => tipo(true)}>Obligatorio</button><button type="button" className={!g.required ? "is-on" : ""} onClick={() => tipo(false)}>Opcional</button></div>
        <div className="mo-mm">
          <div className="q-f" style={{ marginBottom: 0 }}><label>Mínimo</label><input inputMode="numeric" value={g.min} disabled={!g.required} onChange={(e) => setG({ min: Number(e.target.value.replace(/\D/g, "")) || 0 })} /></div>
          <div className="q-f" style={{ marginBottom: 0 }}><label>Máximo</label><input inputMode="numeric" value={g.max} onChange={(e) => setG({ max: Number(e.target.value.replace(/\D/g, "")) || 0 })} /></div>
        </div>
        <small className="q-hint">{frase(g)}</small>
        <div className="mc-swr" style={{ borderBottom: 0, marginTop: 10 }}><span>Puede repetir la misma opción<small className="mo-sh">Ej: doble aceituna, o «4 Bavarian y 2 Boston» en una caja de 6. El cliente usa − y + en cada opción.</small></span>
          <button type="button" role="switch" aria-checked={g.repetir} aria-label="Puede repetir la misma opción" className={`q-swb${g.repetir ? " on" : ""}`} onClick={() => setG({ repetir: !g.repetir, ...(!g.repetir && g.max <= 1 ? { max: Math.max(2, g.min) } : {}) })} /></div>
      </div>

      <div className="q-sec"><h4>Opciones</h4>
        <div className="mo-oh cod"><span /><span>Nombre</span><span>Código</span><span>Precio extra</span><span>Estado</span><span /></div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDrag}>
          <SortableContext items={g.opts.map((o) => o.key)} strategy={verticalListSortingStrategy}>
            {g.opts.map((o) => <Arrastrable key={o.key} id={o.key}>{(asa) => (
              <div className="mo-or cod">
                <span className="mc-asa" {...asa} aria-label="Arrastrar para ordenar"><GripVertical /></span>
                <input className="mo-in" value={o.name} placeholder="Ej: Tofu" onChange={(e) => setO(o.key, { name: e.target.value })} />
                <input className="mo-cod" value={o.toteat || ""} placeholder="—" title="Código del producto en el POS externo (Toteat)" aria-label={`Código del POS de ${o.name || "la opción"}`} onChange={(e) => setO(o.key, { toteat: e.target.value.trim() || null })} />
                <span className="mo-pr"><i>+$</i><input inputMode="numeric" value={o.precio ? Number(precioN(o.precio)).toLocaleString("es-CL") : ""} placeholder="0" onChange={(e) => setO(o.key, { precio: e.target.value.replace(/[^\d-]/g, "") })} /></span>
                <button type="button" aria-pressed={!o.hay} title={o.hay ? "Toca para marcarla agotada" : "Toca para volver a ofrecerla"} className={`mo-est${o.hay ? "" : " ago"}`} onClick={() => setO(o.key, { hay: !o.hay })}><i />{o.hay ? "Disponible" : "Agotada"}</button>
                <button type="button" className="mo-x" aria-label={`Quitar ${o.name}`} onClick={() => setG({ opts: g.opts.filter((y) => y.key !== o.key) })}><X /></button>
              </div>)}</Arrastrable>)}
          </SortableContext>
        </DndContext>
        <div className="mc-row" style={{ marginTop: 10 }}><Btn onClick={() => setG({ opts: [...g.opts, { key: k(), name: "", precio: "", hay: true, toteat: null }] })}><Plus />Agregar opción</Btn></div>
        <small className="q-hint">Si se acaba una opción, toca «Disponible» para dejarla «Agotada»: no se borra y la vuelves a activar cuando llegue.</small>
        <small className="q-hint">«Código» es el del producto en tu POS externo (Toteat). Así el pedido llega con el detalle de cada opción. Déjalo vacío si no usas POS externo.</small>
      </div>

      <div className="q-sec"><h4>Así lo ve el cliente</h4>
        <div className="mo-prev">
          <div className="mo-prev-h"><b>{g.name.trim() || nombre.trim() || "Tu pregunta"}</b><small>{g.required ? `Obligatorio · ${g.min === g.max ? `elige ${g.max}` : `elige ${g.min} a ${g.max}`}` : `Opcional · hasta ${g.max}`}</small></div>
          {visibles.map((o, i) => <div key={o.key} className={`mo-prev-r${o.hay ? "" : " off"}`}>{!g.repetir && <i className={g.max <= 1 ? "rad" : "chk"} />}<span>{o.name}</span><em>{o.hay ? precioPrev(precioN(o.precio)) : "Agotado"}</em>{g.repetir && o.hay && <span className="mo-stp" aria-hidden><b>−</b>{i === 0 ? Math.min(2, g.max) : 0}<b>+</b></span>}</div>)}
          {!visibles.length && <p className="mc-mut">Agrega opciones para ver cómo queda.</p>}
        </div>
        {g.showFinal && ejemplo && visibles.length > 0 && <small className="q-hint" style={{ display: "block", marginTop: 6 }}>Precio final de ejemplo con «{ejemplo.name}» ({fmt(ejemplo.price)}). En cada plato se suma a su propio precio.</small>}
        <div className="mc-swr" style={{ borderBottom: 0, marginTop: 6 }}><span>Mostrar el precio final en el menú digital<small className="mo-sh">En vez de «+$1.500», muestra el precio del plato más la opción.</small></span>
          <button type="button" role="switch" aria-checked={g.showFinal} aria-label="Mostrar el precio final" className={`q-swb${g.showFinal ? " on" : ""}`} onClick={() => setG({ showFinal: !g.showFinal })} /></div>
        <div className="mc-row" style={{ marginTop: 4 }}>
          <button type="button" className="mc-lnk" onClick={() => { setGrupos([...grupos, grupoNuevo()]); setGi(grupos.length); }}>+ Agregar otra pregunta a este modificador</button>
          {grupos.length > 1 && <button type="button" className="mc-lnk mo-rojo" onClick={() => { setGrupos(grupos.filter((x) => x.key !== g.key)); setGi(0); }}>Quitar esta pregunta</button>}
        </div>
      </div>

      <div className="q-sec"><h4>Platos que lo usan <small className="mc-opt">{platos.length}</small></h4>
        {platos.map((p) => <div key={p.id} className="mc-it"><b>{p.name}</b><button type="button" className="mc-lnk" onClick={() => setPlatos(platos.filter((x) => x.id !== p.id))}>Quitar</button></div>)}
        {buscando ? <Buscador cats={cats} prods={prods} quitar={new Set(platos.map((p) => p.id))} placeholder="Busca un plato o una categoría" onCerrar={() => setBuscando(false)}
          onCat={agregarCat} onProd={(p) => { setPlatos([...platos, { id: p.id, name: p.name }]); setBuscando(false); }} />
          : <div className="mc-row" style={{ marginTop: 10 }}><Btn onClick={() => setBuscando(true)}><Plus />Agregar platos o una categoría</Btn></div>}
      </div>

      {toteat && <div className="q-sec"><h4>Toteat</h4>
        {!sinCodigo.length ? <div className="mc-ok">✓ Todas las opciones con precio tienen su código de Toteat.</div>
          : <div className="mc-aviso">{sinCodigo.slice(0, 3).map((o) => `«${o.name.trim()}» (${mas(precioN(o.precio))})`).join(", ")}{sinCodigo.length > 3 ? ` y ${sinCodigo.length - 3} más` : ""} {sinCodigo.length === 1 ? "no tiene" : "no tienen"} código de Toteat. Llega a Toteat sin el detalle. Escríbelo en la columna «Código» de cada opción, arriba.</div>}
      </div>}

      {m && <div className="q-sec mc-row"><Btn onClick={duplicar}>Duplicar</Btn><Btn kind="danger" onClick={() => setBorrar(true)}>Eliminar modificador</Btn></div>}
      {error && <p className="q-err">{error}</p>}
      {borrar && <Confirmar titulo={`¿Eliminar «${m!.name}»?`} texto={m!.dishes.length ? `Se quita de ${m!.dishes.length} plato${m!.dishes.length === 1 ? "" : "s"} y se borran sus opciones. Si una opción se acabó, mejor apágala.` : "Se borran sus opciones. Si una opción se acabó, mejor apágala."} si="Eliminar" onSi={eliminar} onNo={() => setBorrar(false)} />}
    </Panel>
  );
}

// ── Traer de Toteat: mismas llamadas que el picker de la pantalla anterior ──
type TItem = { toteatId: string; name: string; price: number; category: string | null };
function Traer({ rid, lista, onClose, onListo }: { rid: string; lista: Tpl[]; onClose: () => void; onListo: (t: string, id: string) => void }) {
  const [items, setItems] = useState<TItem[] | null>(null);
  const [motivo, setMotivo] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [destino, setDestino] = useState(lista[0]?.groups[0] ? `${lista[0].id}|${lista[0].groups[0].id}` : "nuevo");
  const [nuevo, setNuevo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetch(`${API}/toteat-available?restaurantId=${rid}`).then((r) => r.json()).then((d) => { setItems(Array.isArray(d.items) ? d.items : []); setMotivo(d.reason || null); }).catch(() => { setItems([]); setMotivo("toteat-error"); });
  }, [rid]);
  const vis = (items || []).filter((m) => !q || norm(m.name).includes(norm(q)) || norm(m.category || "").includes(norm(q)));
  const todos = vis.length > 0 && vis.every((m) => sel.has(m.toteatId));
  async function traer() {
    setError(null);
    if (!sel.size) return setError("Elige al menos una opción");
    if (destino === "nuevo" && !nuevo.trim()) return setError("Ponle nombre al modificador nuevo");
    setEnviando(true);
    try {
      let tid: string, gid: string;
      if (destino === "nuevo") {
        const t: Tpl = await reqJson("POST", { restaurantId: rid, name: nuevo.trim(), groups: [{ name: nuevo.trim(), required: false, minSelect: 0, maxSelect: 1 }] });
        tid = t.id; gid = t.groups[0].id;
      } else [tid, gid] = destino.split("|");
      const d = await reqJson("PUT", { importToteatToGroup: { groupId: gid, items: (items || []).filter((m) => sel.has(m.toteatId)) } });
      onListo(`${d.created} ${d.created === 1 ? "opción traída" : "opciones traídas"} de Toteat`, tid);
    } catch (x) { setError((x as Error).message); }
    setEnviando(false);
  }
  return (
    <Panel open onClose={onClose} title="Traer de Toteat" lead={<Download className="mo-ic" />}
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" disabled={enviando || !sel.size} onClick={traer}>{enviando ? "Trayendo…" : sel.size ? `Traer ${sel.size}` : "Traer"}</Btn></>}>
      <div className="q-sec"><p className="q-lead" style={{ fontSize: 13.5 }}>Elige modificadores de tu Toteat. Quedan con su código, así llegan a Toteat con el detalle.</p></div>
      <div className="q-sec"><h4>¿A qué modificador?</h4>
        <div className="q-f"><select value={destino} onChange={(e) => setDestino(e.target.value)}>
          {lista.flatMap((t) => t.groups.map((g) => <option key={g.id} value={`${t.id}|${g.id}`}>{t.groups.length > 1 ? `${t.name} › ${g.name}` : t.name}</option>))}
          <option value="nuevo">Un modificador nuevo…</option></select></div>
        {destino === "nuevo" && <div className="q-f" style={{ marginBottom: 0 }}><label>Nombre del modificador nuevo</label><input value={nuevo} placeholder="Ej: Salsas" onChange={(e) => setNuevo(e.target.value)} /></div>}
      </div>
      <div className="q-sec"><h4>Opciones de Toteat</h4>
        {!items && <Girando chico texto="Cargando tu catálogo de Toteat…" />}
        {items && !items.length && <p className="mc-mut">{motivo === "no-credentials" ? "Tu local no tiene Toteat conectado." : motivo === "toteat-error" ? "Toteat no respondió. Intenta de nuevo en un rato." : "No quedan modificadores por traer: todos los de tu Toteat ya están en algún modificador."}</p>}
        {!!items?.length && <>
          <div className="mc-srch mo-tsr"><Search /><input value={q} placeholder="Buscar en Toteat…" onChange={(e) => setQ(e.target.value)} /></div>
          <button type="button" className="mc-lnk" style={{ margin: "10px 0 4px" }} onClick={() => { const s = new Set(sel); vis.forEach((m) => (todos ? s.delete(m.toteatId) : s.add(m.toteatId))); setSel(s); }}>{todos ? "Quitar todos" : `Elegir todos (${vis.length})`}</button>
          {vis.map((m) => { const on = sel.has(m.toteatId); return (
            <label key={m.toteatId} className="mo-ti"><input type="checkbox" checked={on} onChange={() => { const s = new Set(sel); if (on) s.delete(m.toteatId); else s.add(m.toteatId); setSel(s); }} />
              <span><b>{m.name}</b><small>{m.category ? `${m.category} · ` : ""}código {m.toteatId}</small></span>{m.price !== 0 && <em>{mas(m.price)}</em>}</label>); })}
          {!vis.length && <p className="mc-mut">Nada coincide con «{q}».</p>}
        </>}
      </div>
      {error && <p className="q-err">{error}</p>}
    </Panel>
  );
}

function Estilos() {
  return <style>{`
    .mo-bus{display:flex;align-items:center;gap:8px;background:#fff;border:1px solid var(--pline);border-radius:12px;padding:0 12px;margin-bottom:14px}
    .mo-bus svg{width:16px;height:16px;color:var(--ink3);flex:none}
    .q .mo-bus input{flex:1;border:0;outline:none;background:none;font:inherit;font-size:14.5px;padding:11px 0;color:var(--ink);min-width:0}
    .q .mo-bus button{padding:4px;color:var(--ink3)}
    .mo-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px;align-items:start}
    .mo-card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:16px;cursor:pointer;display:flex;flex-direction:column;gap:4px}
    .mo-card:hover{border-color:#D6D3CD;box-shadow:0 2px 10px rgba(28,25,23,.06)}.mo-card:active{background:#FAF9F6}
    .mo-card{position:relative;padding-right:42px;transition:border-color .15s,box-shadow .15s}
    .mo-ir{position:absolute;right:14px;top:50%;transform:translateY(-50%);width:20px;height:20px;color:#A8A29E}
    .mo-card:hover .mo-ir{color:var(--ink)}
    .mo-mob{display:none}
    .mo-t{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.mo-t b{font-size:15.5px}
    .mo-t em{font:600 10px var(--mono);font-style:normal;letter-spacing:.06em;text-transform:uppercase;padding:2px 8px;border-radius:999px}
    .mo-obl{background:#FFF1D1;color:#8A5A00;border:1px solid #F5D9A8}.mo-opc{background:#F1EFEA;color:var(--dark);border:1px solid #E7E4DD}
    .mo-s{color:var(--ink3);font-size:13px}
    .mo-pills{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 4px}
    .mo-pills span{background:#F4F3F0;border-radius:8px;padding:5px 9px;font-size:13px;color:var(--ink)}
    .mo-pills span i{font-style:normal;font-family:var(--mono);font-size:12px;color:var(--ink2)}
    .mo-pills span.off{text-decoration:line-through;color:var(--mute)}.mo-pills span.off i{color:var(--mute)}
    .mo-pills .mo-more{background:none;color:var(--ink3)}
    .mo-pie{display:flex;justify-content:space-between;align-items:center;gap:8px;border-top:1px solid #F1EFEA;margin-top:8px;padding-top:10px;font-size:13px;color:var(--ink3)}
    .mo-pie span{display:inline-flex;align-items:center;gap:6px}.mo-pie svg{width:14px;height:14px}
    .mo-pie em{font-style:normal;font-weight:600;color:#B45309}
    .mo-stp{display:inline-flex;align-items:center;gap:10px;margin-left:10px;font-size:13px;font-weight:700;color:var(--ink)}
    .mo-stp b{display:grid;place-items:center;width:24px;height:24px;border-radius:50%;box-shadow:inset 0 0 0 1.5px #D6D3D1;font-weight:600;color:var(--ink2)}
    .mo-mm{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}
    .mo-qs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
    .q .mo-qs button{padding:6px 12px;border-radius:999px;border:1px solid var(--pline);font-size:13px;font-weight:600;color:var(--ink2);background:#fff}
    .q .mo-qs button.is-on{background:#F1EFEA;border-color:#D6D3CD;color:var(--ink)}
    .mo-oh,.mo-or{display:grid;grid-template-columns:18px 1fr 112px 104px 22px;gap:8px;align-items:center}
    .mo-oh.cod,.mo-or.cod{grid-template-columns:18px 1fr 96px 108px 104px 22px}
    .q .mo-cod{width:100%;font:600 13px var(--mono);padding:10px 8px;border:1px solid var(--pline);border-radius:10px;background:#fff;color:var(--ink);outline:none;min-width:0;text-align:center}
    .q .mo-cod:focus{border-color:var(--amber);box-shadow:0 0 0 4px var(--amber-tint2)}
    .q .mo-cod::placeholder{color:#C9C5BD;font-weight:400}
    .mo-est{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 10px;border-radius:999px;border:0;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;background:#ECFDF3;color:#15803D;box-shadow:inset 0 0 0 1px #BBF7D0;white-space:nowrap}
    .mo-est i{width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
    .mo-est.ago{background:#FEF2F2;color:#B91C1C;box-shadow:inset 0 0 0 1px #FECACA}
    .mo-oh{font-size:12px;font-weight:600;color:var(--ink3);margin-bottom:6px}.mo-oh span:nth-child(3){text-align:right}
    .mo-or{margin-bottom:8px;background:#fff}
    .q .mo-in{width:100%;font:inherit;font-size:14.5px;padding:10px 12px;border:1px solid var(--pline);border-radius:10px;background:#fff;color:var(--ink);outline:none;min-width:0}
    .q .mo-in:focus,.mo-pr:focus-within{border-color:var(--amber);box-shadow:0 0 0 4px var(--amber-tint2)}
    .mo-pr{display:flex;align-items:center;border:1px solid var(--pline);border-radius:10px;padding:0 10px;background:#fff}
    .mo-pr i{font-style:normal;color:var(--ink3);font-family:var(--mono);font-size:12.5px}
    .q .mo-pr input{border:0;outline:none;background:none;width:100%;text-align:right;font:600 14px var(--mono);padding:10px 0;color:var(--ink);min-width:0}
    .q .mo-x{color:#B9B5AC;padding:2px;display:grid;place-items:center}.q .mo-x:hover{color:#B91C1C}.mo-x svg{width:15px;height:15px}
    .mo-prev{border:1px solid var(--line);border-radius:12px;overflow:hidden}
    .mo-prev-h{display:flex;justify-content:space-between;align-items:center;gap:10px;background:#FAF9F7;padding:12px 14px;border-bottom:1px solid var(--line)}
    .mo-prev-h small{color:var(--ink3);font-size:12.5px;white-space:nowrap}
    .mo-prev-r{display:flex;align-items:center;gap:10px;padding:11px 14px;border-top:1px solid #F3F1EC;font-size:14px}
    .mo-prev-h+.mo-prev-r{border-top:0}
    .mo-prev-r i{width:17px;height:17px;border:1.5px solid #CFCBC3;flex:none}.mo-prev-r i.rad{border-radius:50%}.mo-prev-r i.chk{border-radius:5px}
    .mo-prev-r span{flex:1}.mo-prev-r em{font-style:normal;font:600 12.5px var(--mono);color:var(--ink2)}
    .mo-prev-r.off span{text-decoration:line-through;color:var(--mute)}.mo-prev-r.off em{font-family:inherit;color:var(--ink3);font-weight:500}
    .mo-sh{display:block;color:var(--ink3);font-size:12.5px;margin-top:2px}
    .q .mo-rojo{color:#B91C1C}
    .mo-ic{width:18px;height:18px;color:var(--ink3)}
    .mo-tsr{border:1px solid var(--pline);border-radius:10px}
    .mo-ti{display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #F3F1EC;cursor:pointer}
    .mo-ti input{width:17px;height:17px;accent-color:#FEAC01;flex:none}
    .mo-ti span{flex:1;min-width:0;display:flex;flex-direction:column}.mo-ti small{color:var(--ink3);font-size:12.5px}
    .mo-ti em{font-style:normal;font:600 12.5px var(--mono);color:var(--ink2)}
    @media(max-width:760px){.mo-mob{display:inline-block}.mo-dsk{display:none}
      .q .mo-hd{display:grid;grid-template-columns:1fr auto;column-gap:10px;row-gap:4px;align-items:center}
      .mo-hd>div:first-child{display:contents}.mo-hd h1{grid-column:1;grid-row:1;margin:0}
      .mo-hd .q-lead{grid-column:1/-1;grid-row:2}.mo-hd .mc-hd-a{grid-column:2;grid-row:1}
      .mo-card{padding:14px 40px 14px 14px}.mo-grid{gap:10px}
      .mo-grid{grid-template-columns:1fr}.mo-oh,.mo-or{grid-template-columns:16px 1fr 84px 96px 20px;gap:6px}
      .mo-oh.cod,.mo-or.cod{grid-template-columns:14px 1fr 62px 72px 84px 18px;gap:5px}}
  `}</style>;
}

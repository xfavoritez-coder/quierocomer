"use client";
// Mi carta › Categorías v2 (004 «Las demás pestañas de Mi carta»: hace lo mismo que CategoriesManager, en el diseño nuevo).
// Mismas APIs y cuerpos que la pantalla anterior:
//   /api/admin/categories (GET/POST/PUT/DELETE), /api/admin/categories/reorder,
//   /api/admin/dishes/reorder (ordenar productos y moverlos de categoría), POST /api/admin/dishes (agregar rápido),
//   /api/admin/menu-groups (en qué carta va, si usa Multi-carta). Los productos salen de /api/panel/carta.
// Ningún guardado toca los códigos de Toteat: los productos solo cambian de posición o de categoría.
// Dirección: /panel/menus?tab=categorias [&ver=visibles|ocultas] y el editor en &categoria=<id>|nueva.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, GripVertical, ChevronRight, X, Check, Clock, Layers } from "lucide-react";
import { DndContext, closestCenter, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy, arrayMove } from "@dnd-kit/sortable";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { Btn, Empty, Panel, Toast, V2Styles, fmt } from "@/components/v2/ui";
import { Arrastrable, DIAS, EstilosComun, useUrl } from "./comun";

import CargaQC from "@/components/v2/CargaQC";
type Cat = { id: string; name: string; position: number; isActive: boolean; dishType?: string; hideFromEcommerce?: boolean; menuGroupId?: string | null; scheduleDays?: number[]; scheduleStart?: string | null; scheduleEnd?: string | null };
type Prod = { id: string; name: string; price: number; discountPrice: number | null; categoryId: string; position: number; estado: string };
type Grupo = { id: string; name: string; categories: { id: string }[] };

const API = "/api/admin/categories";
async function reqJson(url: string, method: string, body: object) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "No se pudo guardar");
  return d;
}
const TIPOS: [string, string][] = [["food", "Platos de fondo"], ["entry", "Entradas"], ["drink", "Bebestibles"], ["coffee", "Café o té"], ["dessert", "Postres"], ["extra", "Extras"]];
const tipoTxt = (t?: string) => TIPOS.find((x) => x[0] === (t || "food"))?.[1] || "Platos de fondo";
const nProd = (n: number) => `${n} producto${n === 1 ? "" : "s"}`;
/** «Lun a vie · 12:00 a 16:00». scheduleDays usa 0=Dom … 6=Sáb. */
function horarioTxt(c: { scheduleDays?: number[]; scheduleStart?: string | null; scheduleEnd?: string | null }) {
  const d = c.scheduleDays || [];
  if (!d.length) return null;
  const s = [...d].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const k = s.map((x) => (x + 6) % 7).join(",");
  const dias = s.length === 7 ? "Todos los días" : k === "0,1,2,3,4" ? "Lun a vie" : k === "5,6" ? "Sáb y dom" : s.map((x) => DIAS.find((y) => y[0] === x)![1]).join(", ");
  const h = c.scheduleStart && c.scheduleEnd ? ` · ${c.scheduleStart} a ${c.scheduleEnd}` : c.scheduleStart ? ` · desde ${c.scheduleStart}` : c.scheduleEnd ? ` · hasta ${c.scheduleEnd}` : "";
  return dias + h;
}

export default function Categorias() {
  const { selectedRestaurantId: rid } = useAdminSession();
  const { sp, set } = useUrl();
  const [cats, setCats] = useState<Cat[] | null>(null);
  const [prods, setProds] = useState<Prod[]>([]);
  const [tienda, setTienda] = useState(false);
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [selMode, setSelMode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const avisar = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }));

  const cargar = useCallback(async () => {
    if (!rid) return;
    const [c, carta, g] = await Promise.all([
      fetch(`${API}?restaurantId=${rid}`).then((r) => r.json()).catch(() => []),
      fetch(`/api/panel/carta?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch(`/api/admin/menu-groups?restaurantId=${rid}`).then((r) => r.json()).catch(() => []),
    ]);
    setCats(Array.isArray(c) ? c : []);
    setProds(Array.isArray(carta?.productos) ? carta.productos : []);
    setTienda(Array.isArray(carta?.canalesActivos) && carta.canalesActivos.includes("tienda"));
    setGrupos(Array.isArray(g) ? g : []);
  }, [rid]);
  useEffect(() => { cargar(); }, [cargar]);

  const ver = sp?.get("ver") || "todas";
  const abierto = sp?.get("categoria") || null;
  const lista = cats || [];
  const cuenta = { todas: lista.length, visibles: lista.filter((c) => c.isActive).length, ocultas: lista.filter((c) => !c.isActive).length };
  const filtradas = useMemo(() => lista.filter((c) => (ver === "visibles" ? c.isActive : ver === "ocultas" ? !c.isActive : true)), [lista, ver]);
  const porCat = useMemo(() => {
    const m = new Map<string, Prod[]>();
    for (const p of prods) { const a = m.get(p.categoryId) || []; a.push(p); m.set(p.categoryId, a); }
    for (const a of m.values()) a.sort((x, y) => x.position - y.position);
    return m;
  }, [prods]);
  const grupoDe = (id: string) => grupos.find((g) => g.categories.some((c) => c.id === id)) || null;
  const actual = abierto && abierto !== "nueva" ? lista.find((c) => c.id === abierto) || null : null;
  const puedeOrdenar = ver === "todas";

  async function onDrag(e: DragEndEvent) {
    if (!cats || !e.over || e.active.id === e.over.id) return;
    const a = cats.findIndex((c) => c.id === e.active.id), b = cats.findIndex((c) => c.id === e.over!.id);
    const nuevo = arrayMove(cats, a, b);
    setCats(nuevo);
    try { await reqJson(`${API}/reorder`, "POST", { restaurantId: rid, categoryIds: nuevo.map((c) => c.id) }); avisar("Orden guardado"); }
    catch { avisar("No se pudo guardar el orden"); cargar(); }
  }
  async function masivo(campo: "isActive" | "hideFromEcommerce", valor: boolean, ok: string) {
    const ids = [...sel];
    setCats((l) => (l || []).map((c) => (sel.has(c.id) ? { ...c, [campo]: valor } : c)));
    try { await Promise.all(ids.map((id) => reqJson(API, "PUT", { id, [campo]: valor }))); avisar(ok); }
    catch { avisar("Algunas no se guardaron"); cargar(); }
    setSel(new Set()); setSelMode(false);
  }
  const toggleSel = (id: string) => { const s = new Set(sel); if (s.has(id)) s.delete(id); else s.add(id); setSel(s); };
  const todasSel = filtradas.length > 0 && filtradas.every((c) => sel.has(c.id));

  if (!rid) return null;
  return (
    <div className="q">
      <V2Styles /><EstilosComun /><Estilos />
      <div className="mc-hd"><div style={{ flex: 1, minWidth: 0 }}><h1>Categorías</h1>
        <p className="q-lead">Cómo se agrupa tu carta. El orden de aquí es el de tu menú, tu tienda y el punto de venta.</p></div>
        <div className="mc-hd-a"><Btn kind="pri" onClick={() => set({ categoria: "nueva" }, true)}><Plus /><span className="ca-dsk">Nueva categoría</span><span className="ca-mob">Nueva</span></Btn></div></div>

      {!!lista.length && <div className="ca-bar">
        <div className="ca-fil">{([["todas", "Todas"], ["visibles", "Visibles"], ["ocultas", "Ocultas"]] as const).map(([kk, l]) =>
          <button key={kk} type="button" className={ver === kk ? "is-on" : ""} onClick={() => { set({ ver: kk === "todas" ? null : kk }, true); setSel(new Set()); }}>{l}<small>{cuenta[kk]}</small></button>)}</div>
        <button type="button" className="q-btn q-ghost ca-mob" onClick={() => { setSelMode(!selMode); if (selMode) setSel(new Set()); }}>{selMode ? "Listo" : "Seleccionar"}</button>
      </div>}

      {!cats && <CargaQC enPagina />}
      {cats && !cats.length && <Empty title="Todavía no tienes categorías" text="Por ejemplo, «Bowls», «Bebidas» y «Postres». Cada producto va en una." action={<Btn kind="pri" onClick={() => set({ categoria: "nueva" }, true)}><Plus />Crear la primera</Btn>} />}
      {cats && !!cats.length && !filtradas.length && <div className="q-box mc-mut">No hay categorías {ver === "ocultas" ? "ocultas" : "visibles"}.</div>}

      {!!filtradas.length && <div className="ca-lista">
        <div className="ca-th ca-dsk-g">
          <span><input type="checkbox" checked={todasSel} onChange={() => setSel(todasSel ? new Set() : new Set(filtradas.map((c) => c.id)))} aria-label="Seleccionar todas" /></span>
          <span /><span>Categoría</span><span>Productos</span><span>Dónde se ve</span><span />
        </div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDrag}>
          <SortableContext items={filtradas.map((c) => c.id)} strategy={verticalListSortingStrategy}>
            {filtradas.map((c) => {
              const n = porCat.get(c.id)?.length || 0;
              const hor = horarioTxt(c);
              const g = grupos.length ? grupoDe(c.id) : null;
              const abrir = () => (selMode ? toggleSel(c.id) : set({ categoria: c.id }, true));
              return <Arrastrable key={c.id} id={c.id}>{(asa) => (
                <div className={`ca-fila${sel.has(c.id) ? " is-sel" : ""}${c.isActive ? "" : " apag"}${selMode ? " modo" : ""}`} role="button" tabIndex={0} onClick={abrir} onKeyDown={(e) => { if (e.key === "Enter") abrir(); }}>
                  <span className="ca-ck" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" checked={sel.has(c.id)} onChange={() => toggleSel(c.id)} aria-label={`Seleccionar ${c.name}`} /></span>
                  {puedeOrdenar && !selMode ? <span className="mc-asa" {...asa} onClick={(e) => e.stopPropagation()} aria-label="Arrastrar para ordenar"><GripVertical /></span> : <span className="ca-asa0" />}
                  <span className="ca-nom"><b>{c.name}</b><small>{tipoTxt(c.dishType)}<span className="ca-mob-i"> · {nProd(n)}</span></small></span>
                  <span className="ca-n ca-dsk-i">{nProd(n)}</span>
                  <span className="ca-pls">
                    {!c.isActive ? <em className="ca-pl gris">Oculta</em> : <>
                      {tienda && c.hideFromEcommerce && <em className="ca-pl crema">Sin tienda online</em>}
                      {hor && <em className="ca-pl crema"><Clock />{hor}</em>}
                      {g && <em className="ca-pl" title={`Solo en la carta «${g.name}» (Multi-carta)`}><Layers />{g.name}</em>}
                      {!(tienda && c.hideFromEcommerce) && !hor && !g && <span className="ca-todo">En todos tus canales</span>}
                    </>}
                  </span>
                  <span className="ca-acc">
                    <span className="ca-dsk-i"><Btn onClick={(e) => { e.stopPropagation(); set({ categoria: c.id }, true); }}>Editar</Btn></span>
                    {selMode ? <span className={`ca-chk${sel.has(c.id) ? " is-on" : ""}`}>{sel.has(c.id) && <Check />}</span> : <ChevronRight className="ca-mob-i ca-chev" />}
                  </span>
                </div>)}</Arrastrable>;
            })}
          </SortableContext>
        </DndContext>
      </div>}
      {!!filtradas.length && <p className="ca-nota">{puedeOrdenar ? "Arrastra para cambiar el orden. " : ""}Una categoría oculta no se ve en ningún canal, pero sus productos no se borran.</p>}

      {sel.size > 0 && (
        <div className="ca-selb">
          <b>{sel.size} {sel.size === 1 ? "seleccionada" : "seleccionadas"}</b>
          <div className="ca-sela">
            <Btn className="q-sm" onClick={() => masivo("isActive", true, "Visibles en todos tus canales")}>Mostrar</Btn>
            <Btn className="q-sm" onClick={() => masivo("isActive", false, "Ocultas en todos tus canales")}>Ocultar</Btn>
            {tienda && <Btn className="q-sm" onClick={() => masivo("hideFromEcommerce", true, "Ya no se ven en la tienda online")}>Sacar de la tienda</Btn>}
            {tienda && <Btn className="q-sm" onClick={() => masivo("hideFromEcommerce", false, "Se ven en la tienda online")}>Poner en la tienda</Btn>}
          </div>
          <button type="button" className="q-btn q-ghost q-sm q-ico" aria-label="Quitar selección" onClick={() => { setSel(new Set()); setSelMode(false); }}><X /></button>
        </div>
      )}

      {sel.size > 0 && <div className="ca-esp" />}
      {(abierto === "nueva" || actual) && <Editor key={abierto!} c={actual} rid={rid} cats={lista} prods={actual ? porCat.get(actual.id) || [] : []} tienda={tienda} grupos={grupos}
        onClose={() => set({ categoria: null })} onListo={(t) => { avisar(t); cargar(); }} onAbrir={(id) => { cargar().then(() => set({ categoria: id })); }} />}
      <Toast text={toast} />
    </div>
  );
}

// ── Editor (panel lateral, el mismo del editor de producto) ──
function Editor({ c, rid, cats, prods, tienda, grupos, onClose, onListo, onAbrir }: {
  c: Cat | null; rid: string; cats: Cat[]; prods: Prod[]; tienda: boolean; grupos: Grupo[];
  onClose: () => void; onListo: (t: string) => void; onAbrir: (id: string) => void;
}) {
  const grupoIni = c ? grupos.find((g) => g.categories.some((x) => x.id === c.id))?.id || "" : "";
  const [nombre, setNombre] = useState(c?.name || "");
  const [tipo, setTipo] = useState(c?.dishType || "");
  const [visible, setVisible] = useState(c ? c.isActive : true);
  const [enTienda, setEnTienda] = useState(c ? !c.hideFromEcommerce : true);
  const [dias, setDias] = useState<number[]>(c?.scheduleDays || []);
  const [desde, setDesde] = useState(c?.scheduleStart || "");
  const [hasta, setHasta] = useState(c?.scheduleEnd || "");
  const [grupo, setGrupo] = useState(grupoIni);
  const [orden, setOrden] = useState<Prod[]>(prods);
  const [agregando, setAgregando] = useState(false);
  const [nuevoN, setNuevoN] = useState("");
  const [nuevoP, setNuevoP] = useState("");
  const [borrar, setBorrar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }));
  useEffect(() => { setOrden(prods); }, [prods]);

  const conHorario = dias.length > 0;
  const onDrag = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const a = orden.findIndex((p) => p.id === e.active.id), b = orden.findIndex((p) => p.id === e.over!.id);
    if (a >= 0 && b >= 0) setOrden(arrayMove(orden, a, b));
  };

  async function asignarCarta(catId: string, destino: string) {
    // Una categoría va en una sola carta: se saca de la que estaba y se agrega a la nueva (como la pantalla anterior).
    for (const g of grupos) {
      const tiene = g.categories.some((x) => x.id === catId);
      if (tiene && g.id !== destino) await reqJson("/api/admin/menu-groups", "PUT", { id: g.id, categoryIds: g.categories.map((x) => x.id).filter((x) => x !== catId) });
      if (!tiene && g.id === destino) await reqJson("/api/admin/menu-groups", "PUT", { id: g.id, categoryIds: [...g.categories.map((x) => x.id), catId] });
    }
  }

  async function guardar() {
    setError(null);
    if (!nombre.trim()) return setError("Ponle un nombre a la categoría");
    if (conHorario && desde && hasta && desde === hasta) return setError("La hora de inicio y la de término son iguales");
    setGuardando(true);
    try {
      const horario = { scheduleDays: dias, scheduleStart: conHorario ? desde || null : null, scheduleEnd: conHorario ? hasta || null : null };
      if (!c) {
        const nueva: Cat = await reqJson(API, "POST", { restaurantId: rid, name: nombre.trim(), ...(tipo ? { dishType: tipo } : {}) });
        const extra: Record<string, unknown> = {};
        if (!visible) extra.isActive = false;
        if (tienda && !enTienda) extra.hideFromEcommerce = true;
        if (conHorario) Object.assign(extra, horario);
        if (Object.keys(extra).length) await reqJson(API, "PUT", { id: nueva.id, ...extra });
        if (grupo) await asignarCarta(nueva.id, grupo);
        onListo("Categoría creada"); onAbrir(nueva.id);
      } else {
        const ch: Record<string, unknown> = {};
        if (nombre.trim() !== c.name) ch.name = nombre.trim();
        if (tipo && tipo !== (c.dishType || "food")) ch.dishType = tipo;
        if (visible !== c.isActive) ch.isActive = visible;
        if (tienda && enTienda === !!c.hideFromEcommerce) ch.hideFromEcommerce = !enTienda;
        const antes = { d: [...(c.scheduleDays || [])].sort().join(), s: c.scheduleStart || null, e: c.scheduleEnd || null };
        if (antes.d !== [...dias].sort().join() || antes.s !== horario.scheduleStart || antes.e !== horario.scheduleEnd) Object.assign(ch, horario);
        if (Object.keys(ch).length) await reqJson(API, "PUT", { id: c.id, ...ch });
        if (grupo !== grupoIni) await asignarCarta(c.id, grupo);
        if (orden.map((p) => p.id).join() !== prods.map((p) => p.id).join()) await reqJson("/api/admin/dishes/reorder", "POST", { restaurantId: rid, categoryId: c.id, dishIds: orden.map((p) => p.id) });
        onListo("Cambios guardados"); onClose();
      }
    } catch (x) { setError((x as Error).message); }
    setGuardando(false);
  }

  async function agregarProducto() {
    if (!c || !nuevoN.trim()) return;
    const price = Number(nuevoP.replace(/\D/g, "")) || 0;
    try {
      const d = await reqJson("/api/admin/dishes", "POST", { restaurantId: rid, categoryId: c.id, name: nuevoN.trim(), price });
      setOrden([...orden, { id: d.id || `n${Date.now()}`, name: nuevoN.trim(), price, discountPrice: null, categoryId: c.id, position: orden.length, estado: "disponible" }]);
      setNuevoN(""); setNuevoP("");
      onListo(`«${nuevoN.trim()}» agregado. Complétalo en Productos.`);
    } catch (x) { setError((x as Error).message); }
  }

  return (
    <Panel open onClose={onClose} title={c ? c.name : "Nueva categoría"}
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" disabled={guardando} onClick={guardar}>{guardando ? "Guardando…" : c ? "Guardar" : "Crear categoría"}</Btn></>}>
      <div className="q-sec">
        <div className="q-f"><label>Nombre</label><input value={nombre} placeholder="Ej: Bowls" onChange={(e) => setNombre(e.target.value)} /></div>
        <div className="q-f" style={{ marginBottom: 0 }}><label>Tipo de productos</label>
          <select value={tipo || (c ? c.dishType || "food" : "")} onChange={(e) => setTipo(e.target.value)}>
            {!c && <option value="">Lo elegimos por el nombre</option>}
            {TIPOS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <small className="q-hint">Ordena cómo se muestra en tu menú digital.</small></div>
      </div>

      <div className="q-sec"><h4>Dónde se ve</h4>
        <div className="mc-swr"><span>Visible<small className="ca-sh">Si la ocultas, no se ve en ningún canal. Sus productos no se borran.</small></span>
          <button type="button" role="switch" aria-checked={visible} aria-label="Visible" className={`q-swb${visible ? " on" : ""}`} onClick={() => setVisible(!visible)} /></div>
        {tienda && <div className="mc-swr" style={{ borderBottom: 0 }}><span>En la tienda online<small className="ca-sh">Apágalo para venderla solo en el local.</small></span>
          <button type="button" role="switch" aria-checked={enTienda} aria-label="En la tienda online" disabled={!visible} className={`q-swb${enTienda && visible ? " on" : ""}`} onClick={() => setEnTienda(!enTienda)} /></div>}
        {grupos.length > 0 && <div className="q-f" style={{ marginTop: 12, marginBottom: 0 }}><label>Carta</label>
          <select value={grupo} onChange={(e) => setGrupo(e.target.value)}><option value="">En todas las cartas</option>{grupos.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          <small className="q-hint">Si usas Multi-carta, elige en cuál aparece. Va en una sola.</small></div>}
      </div>

      <div className="q-sec"><h4>Horario <small className="mc-opt">opcional</small></h4>
        <div className="mc-dias">{([1, 2, 3, 4, 5, 6, 0] as number[]).map((d) => { const l = DIAS.find((x) => x[0] === d)![1]; return <button key={d} type="button" className={dias.includes(d) ? "is-on" : ""} onClick={() => setDias(dias.includes(d) ? dias.filter((x) => x !== d) : [...dias, d])}>{l}</button>; })}</div>
        {conHorario && <div className="ca-hrs">
          <div className="q-f" style={{ marginBottom: 0 }}><label>Desde</label><input type="time" value={desde} onChange={(e) => setDesde(e.target.value)} /></div>
          <div className="q-f" style={{ marginBottom: 0 }}><label>Hasta</label><input type="time" value={hasta} onChange={(e) => setHasta(e.target.value)} /></div>
        </div>}
        <small className="q-hint">{conHorario ? "Fuera de estos días y horas no aparece en tu menú digital ni en los pedidos online. Usa la hora de Chile." : "Sin días elegidos, se ve siempre. Útil para «Desayunos» o «Menú del día»."}</small>
        {conHorario && <button type="button" className="mc-lnk" style={{ marginTop: 8 }} onClick={() => { setDias([]); setDesde(""); setHasta(""); }}>Quitar horario</button>}
      </div>

      {c && <div className="q-sec"><h4>Productos <small className="mc-opt">{orden.length}</small></h4>
        {!orden.length && <p className="mc-mut" style={{ padding: "0 0 8px" }}>Esta categoría no tiene productos.</p>}
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDrag}>
          <SortableContext items={orden.map((p) => p.id)} strategy={verticalListSortingStrategy}>
            {orden.map((p) => <Arrastrable key={p.id} id={p.id}>{(asa) => (
              <div className="ca-pr">
                <span className="mc-asa" {...asa} aria-label="Arrastrar para ordenar"><GripVertical /></span>
                <a className="ca-prn" href={`/panel/menus?producto=${p.id}`}><b>{p.name}</b>{p.estado !== "disponible" && <small>{p.estado === "oculto" ? "Oculto" : "Agotado"}</small>}</a>
                <span className="ca-prp">{p.discountPrice ? <><s>{fmt(p.price)}</s> {fmt(p.discountPrice)}</> : fmt(p.price)}</span>
              </div>)}</Arrastrable>)}
          </SortableContext>
        </DndContext>
        {agregando ? <div className="ca-add">
          <input autoFocus value={nuevoN} placeholder="Nombre del producto" onChange={(e) => setNuevoN(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") agregarProducto(); }} />
          <span className="ca-addp"><i>$</i><input inputMode="numeric" value={nuevoP ? Number(nuevoP).toLocaleString("es-CL") : ""} placeholder="Precio" onChange={(e) => setNuevoP(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => { if (e.key === "Enter") agregarProducto(); }} /></span>
          <Btn kind="pri" disabled={!nuevoN.trim()} onClick={agregarProducto}>Agregar</Btn>
          <button type="button" className="q-btn q-ghost q-ico" aria-label="Cerrar" onClick={() => setAgregando(false)}><X /></button>
        </div> : <div className="mc-row" style={{ marginTop: 10 }}><Btn onClick={() => setAgregando(true)}><Plus />Agregar producto</Btn></div>}
        <small className="q-hint">Arrastra para ordenarlos. Para cambiar un producto de categoría, ábrelo o usa la selección en Productos.</small>
      </div>}

      {c && <div className="q-sec mc-row"><Btn kind="danger" onClick={() => setBorrar(true)}>Eliminar categoría</Btn></div>}
      {error && <p className="q-err">{error}</p>}
      {borrar && c && <Borrar c={c} cats={cats} prods={orden} onNo={() => setBorrar(false)} onListo={(t) => { onListo(t); onClose(); }} onError={(m) => { setError(m); setBorrar(false); }} />}
    </Panel>
  );
}

/** Eliminar: si tiene productos, primero se mueven a otra categoría (así no se pierde ninguno ni su código de Toteat). */
function Borrar({ c, cats, prods, onNo, onListo, onError }: { c: Cat; cats: Cat[]; prods: Prod[]; onNo: () => void; onListo: (t: string) => void; onError: (m: string) => void }) {
  const otras = cats.filter((x) => x.id !== c.id);
  const [destino, setDestino] = useState(otras[0]?.id || "");
  const [enviando, setEnviando] = useState(false);
  const n = prods.length;
  async function si() {
    setEnviando(true);
    try {
      for (const p of prods) await reqJson("/api/admin/dishes/reorder", "POST", { moveDishId: p.id, toCategoryId: destino });
      await reqJson(API, "DELETE", { id: c.id });
      onListo(n ? `Categoría eliminada; sus productos quedaron en «${otras.find((x) => x.id === destino)?.name}»` : "Categoría eliminada");
    } catch (x) { onError((x as Error).message); }
  }
  return (
    <div className="mc-mod" onMouseDown={(e) => { if (e.target === e.currentTarget) onNo(); }}>
      <div className="mc-modb" role="dialog" aria-modal="true"><h3>¿Eliminar «{c.name}»?</h3>
        {!n ? <p>No tiene productos. Si solo quieres que no se vea, mejor ocúltala.</p>
          : !otras.length ? <p>Tiene {nProd(n)} y no hay otra categoría donde dejarlos. Crea otra primero.</p>
          : <><p>Tiene {nProd(n)}. Los movemos a otra categoría antes de eliminarla, con todos sus datos.</p>
            <div className="q-f"><label>Mover los productos a</label><select value={destino} onChange={(e) => setDestino(e.target.value)}>{otras.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div></>}
        <div className="mc-row" style={{ justifyContent: "flex-end" }}><Btn onClick={onNo}>Cancelar</Btn>
          {(!n || otras.length > 0) && <Btn kind="danger" disabled={enviando} onClick={si}>{enviando ? "Eliminando…" : n ? "Mover y eliminar" : "Eliminar"}</Btn>}</div>
      </div>
    </div>
  );
}

function Estilos() {
  return <style>{`
    .ca-bar{display:flex;align-items:center;gap:10px;margin-bottom:14px}
    .ca-fil{display:flex;gap:6px;flex-wrap:wrap;flex:1;min-width:0}
    .q .ca-fil button{display:inline-flex;align-items:center;gap:6px;padding:7px 14px;border-radius:999px;border:1px solid transparent;font-size:13.5px;font-weight:600;color:var(--ink2)}
    .q .ca-fil button small{font:500 11px var(--mono);color:var(--mute)}
    .q .ca-fil button.is-on{border-color:#FBD786;background:#fff;color:#B45309}.q .ca-fil button.is-on small{color:#B45309}
    .ca-lista{background:#fff;border:1px solid var(--line);border-radius:14px;overflow:hidden}
    .ca-th,.ca-fila{display:grid;grid-template-columns:28px 20px minmax(0,1.3fr) 110px minmax(0,1.6fr) 84px;align-items:center;gap:10px;padding:0 16px}
    .ca-th{font-size:12px;font-weight:600;color:var(--ink3);padding-top:10px;padding-bottom:10px;border-bottom:1px solid var(--line)}
    .ca-th input,.ca-ck input{width:16px;height:16px;accent-color:#FEAC01;cursor:pointer}
    .ca-fila{min-height:60px;padding-top:9px;padding-bottom:9px;border-top:1px solid #F3F1EC;background:#fff;cursor:pointer}
    .ca-fila:first-child,.ca-th+div .ca-fila{border-top:0}
    .ca-fila:hover{background:#FBFAF8}.ca-fila.is-sel,.ca-fila.is-sel:hover{background:var(--amber-tint2)}
    .ca-fila.apag .ca-nom b{color:var(--ink3)}
    .ca-nom{display:flex;flex-direction:column;min-width:0}.ca-nom b{font-size:14.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ca-nom small{color:var(--ink3);font-size:12.5px}
    .ca-n{font-size:13.5px;color:var(--ink2)}
    .ca-pls{display:flex;flex-wrap:wrap;gap:5px;min-width:0}
    .ca-pl{display:inline-flex;align-items:center;gap:4px;font-style:normal;font-size:12px;font-weight:600;padding:3px 9px;border-radius:999px;background:#F4F3F0;color:var(--ink2);white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
    .ca-pl svg{width:12px;height:12px;flex:none}
    .ca-pl.crema{background:#FFF1D1;color:#8A5A00}.ca-pl.gris{background:#F5F4F1;color:#8A847A;border:1px dashed #CFCAC0}
    .ca-todo{font-size:13px;color:var(--ink3)}
    .ca-acc{display:flex;justify-content:flex-end;align-items:center}
    .ca-chev{width:18px;height:18px;color:var(--mute)}
    .ca-asa0{width:18px}
    .ca-chk{width:22px;height:22px;border-radius:7px;border:1.5px solid #CFCBC3;display:grid;place-items:center}.ca-chk.is-on{background:var(--amber);border-color:var(--amber);color:#fff}.ca-chk svg{width:14px;height:14px}
    .ca-nota{font-size:12.5px;color:var(--ink3);margin:10px 2px 0}
    .ca-mob,.ca-mob-i{display:none}
    .ca-selb{position:sticky;bottom:12px;z-index:15;display:flex;align-items:center;gap:12px;background:#fff;border:1px solid var(--line);border-left:4px solid var(--amber);border-radius:12px;padding:10px 12px;box-shadow:0 10px 30px rgba(23,22,15,.12);margin-top:12px}
    .ca-selb>b{white-space:nowrap}.ca-esp{display:none}
    .ca-sela{display:flex;gap:6px;flex:1;min-width:0;overflow-x:auto;scrollbar-width:none}.ca-sela::-webkit-scrollbar{display:none}.ca-sela>*{flex:none}
    .ca-sh{display:block;color:var(--ink3);font-size:12.5px;margin-top:2px}
    .ca-hrs{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:4px 0 6px}
    .ca-pr{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid #F3F1EC;background:#fff}
    .ca-prn{flex:1;min-width:0;display:flex;flex-direction:column;color:var(--ink);text-decoration:none}.ca-prn b{font-size:14px;font-weight:600}.ca-prn:hover b{color:var(--amber-ink);text-decoration:underline}
    .ca-prn small{color:var(--ink3);font-size:12px}
    .ca-prp{font:600 13px var(--mono);color:var(--ink2);white-space:nowrap}.ca-prp s{color:var(--mute);font-weight:500}
    .ca-add{display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap}
    .q .ca-add>input{flex:1;min-width:150px;font:inherit;font-size:14px;padding:9px 12px;border:1px solid var(--pline);border-radius:10px;outline:none}
    .ca-addp{display:inline-flex;align-items:center;gap:2px;border:1px solid var(--pline);border-radius:10px;padding:0 10px;width:110px}
    .ca-addp i{font-style:normal;font:600 13px var(--mono);color:var(--mute)}
    .q .ca-addp input{border:0;outline:0;width:100%;padding:9px 0;font:600 14px var(--mono);text-align:right;background:none}
    .q .ca-add input:focus,.ca-addp:focus-within{border-color:var(--amber)}
    @media(max-width:760px){
      .ca-dsk,.ca-dsk-g,.ca-dsk-i,.ca-ck{display:none}.ca-mob{display:inline}.ca-mob-i{display:inline}
      .ca-fila.modo .ca-ck{display:none}
      .ca-th{display:none}
      .ca-fila{grid-template-columns:20px minmax(0,1fr) 22px;grid-template-areas:"asa nom acc" "asa pls acc";row-gap:6px;padding:12px 14px}
      .ca-fila>.mc-asa,.ca-fila>.ca-asa0{grid-area:asa}.ca-nom{grid-area:nom}.ca-pls{grid-area:pls}.ca-acc{grid-area:acc}
      .ca-todo{display:none}
      .ca-selb{position:fixed;left:0;right:0;bottom:0;border-radius:14px 14px 0 0;margin:0;border-left:0;border-top:3px solid var(--amber);flex-wrap:wrap;row-gap:8px;padding:12px 16px}
      .ca-esp{display:block;height:110px}.ca-selb>b{flex:1}.ca-sela{order:3;flex-basis:100%}
      .ca-fil{flex-wrap:nowrap}.q .ca-fil button{padding:7px 11px}
    }
  `}</style>;
}

"use client";
// Mi carta › Multi-carta v2 (004 · prototipo v53). Misma API que MenuGroupsManager:
// /api/admin/menu-groups (GET/POST/PUT/DELETE), /api/admin/menu-groups/reorder, /api/admin/categories,
// /api/admin/locales/[id] (multiMenuEnabled) y /api/upload para la imagen.
// Una categoría está en una sola carta (Category.menuGroupId): elegirla aquí la saca de la otra.
// Dirección: /panel/menus?tab=multimenu y el editor en &carta=<id>|nueva.
import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, GripVertical, Upload } from "lucide-react";
import { DndContext, closestCenter, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy, arrayMove } from "@dnd-kit/sortable";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { Btn, Empty, Panel, Toast, V2Styles, initials } from "@/components/v2/ui";
import { Arrastrable, Confirmar, EstilosComun, subirImagen, useUrl } from "./comun";

import CargaQC from "@/components/v2/CargaQC";
type Grupo = { id: string; name: string; slug: string; description: string | null; imageUrl: string | null; position: number; isActive: boolean; categories: { id: string; name: string }[] };
type Cat = { id: string; name: string; _count?: { dishes: number } };
type Local = { name: string; logoUrl: string | null; multiMenuEnabled: boolean };

const API = "/api/admin/menu-groups";
async function reqJson(url: string, method: string, body: object) {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "No se pudo guardar");
  return d;
}
const catsTxt = (g: Grupo) => (g.categories.length ? `${g.categories.length} categoría${g.categories.length === 1 ? "" : "s"}: ${g.categories.map((c) => c.name).join(", ")}` : "Sin categorías");
const Img = ({ g, cls }: { g: { name: string; imageUrl: string | null }; cls: string }) => (g.imageUrl ? <span className={cls}><img src={g.imageUrl} alt="" /></span> : <span className={`${cls} ini`}>{g.name.trim().charAt(0).toUpperCase() || "?"}</span>);

export default function MultiCarta() {
  const { selectedRestaurantId: rid } = useAdminSession();
  const { sp, set } = useUrl();
  const [grupos, setGrupos] = useState<Grupo[] | null>(null);
  const [cats, setCats] = useState<Cat[]>([]);
  const [local, setLocal] = useState<Local | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const avisar = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2600); };
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }));

  const cargar = useCallback(async () => {
    if (!rid) return;
    const [g, c, l] = await Promise.all([
      fetch(`${API}?restaurantId=${rid}`).then((r) => r.json()).catch(() => []),
      fetch(`/api/admin/categories?restaurantId=${rid}`).then((r) => r.json()).catch(() => []),
      fetch(`/api/admin/locales/${rid}`).then((r) => r.json()).catch(() => null),
    ]);
    setGrupos(Array.isArray(g) ? g : []);
    setCats(Array.isArray(c) ? c : []);
    setLocal(l && !l.error ? { name: l.name || "", logoUrl: l.logoUrl || null, multiMenuEnabled: !!l.multiMenuEnabled } : { name: "", logoUrl: null, multiMenuEnabled: false });
  }, [rid]);
  useEffect(() => { cargar(); }, [cargar]);

  const abierto = sp?.get("carta") || null;
  const actual = abierto && abierto !== "nueva" ? grupos?.find((g) => g.id === abierto) || null : null;

  async function encender(v: boolean) {
    if (!local) return;
    setLocal({ ...local, multiMenuEnabled: v });
    try { await reqJson(`/api/admin/locales/${rid}`, "PUT", { multiMenuEnabled: v }); avisar(v ? "Al escanear, el cliente elige la carta" : "Al escanear se ve toda la carta junta"); }
    catch { setLocal({ ...local, multiMenuEnabled: !v }); avisar("No se pudo cambiar"); }
  }
  async function onDrag(e: DragEndEvent) {
    if (!grupos || !e.over || e.active.id === e.over.id) return;
    const a = grupos.findIndex((g) => g.id === e.active.id), b = grupos.findIndex((g) => g.id === e.over!.id);
    const nuevo = arrayMove(grupos, a, b);
    setGrupos(nuevo);
    try { await reqJson(`${API}/reorder`, "PUT", { restaurantId: rid, ids: nuevo.map((g) => g.id) }); } catch { avisar("No se pudo guardar el orden"); cargar(); }
  }

  if (!rid) return null;
  const on = !!local?.multiMenuEnabled;
  return (
    <div className="q">
      <V2Styles /><EstilosComun /><Estilos />
      <div className="mc-hd"><div style={{ flex: 1, minWidth: 0 }}><h1>Multi-carta</h1>
        <p className="q-lead">Un solo QR, varias cartas. Al escanear, el cliente elige cuál ver.</p></div>
        <div className="mc-hd-a"><Btn kind="pri" onClick={() => set({ carta: "nueva" }, true)}><Plus />Nueva carta</Btn></div></div>

      <div className="mu-cols">
        <div className="mu-izq">
          {local && <div className={`mu-on${on ? "" : " apag"}`}><span><b>{on ? "Encendida" : "Apagada"}</b><small>{on ? "Al escanear el QR, el cliente elige qué carta ver." : "Al escanear se ve toda la carta junta. Enciéndela para que elijan."}</small></span>
            <button type="button" role="switch" aria-checked={on} aria-label="Multi-carta" className={`q-swb${on ? " on" : ""}`} onClick={() => encender(!on)} /></div>}
          {!grupos && <CargaQC enPagina />}
          {grupos && !grupos.length && <Empty title="Todavía no tienes cartas" text="Por ejemplo, «Almuerzo» con el menú del día y «Carta» con todo lo demás." action={<Btn kind="pri" onClick={() => set({ carta: "nueva" }, true)}><Plus />Crear la primera</Btn>} />}
          {!!grupos?.length && <div className="mu-lista">
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDrag}>
              <SortableContext items={grupos.map((g) => g.id)} strategy={verticalListSortingStrategy}>
                {grupos.map((g) => <Arrastrable key={g.id} id={g.id}>{(asa) => (
                  <div className="mu-fila"><span className="mc-asa" {...asa} aria-label="Arrastrar para ordenar"><GripVertical /></span><Img g={g} cls="mu-img" />
                    <span className="mu-tx"><b>{g.name}</b><small>{[g.description, catsTxt(g)].filter(Boolean).join(" · ")}</small></span>
                    <Btn onClick={() => set({ carta: g.id }, true)}>Editar</Btn></div>)}</Arrastrable>)}
              </SortableContext>
            </DndContext>
            {(() => { const usadas = new Set(grupos.flatMap((g) => g.categories.map((c) => c.id))); const sin = cats.filter((c) => !usadas.has(c.id)); return sin.length > 0 && (
              <div className="mc-aviso" style={{ marginTop: 12 }}><b>{sin.length === 1 ? "1 categoría no está" : `${sin.length} categorías no están`} en ninguna carta</b>: {sin.map((c) => c.name).join(", ")}. {on ? "Tus clientes no la" + (sin.length === 1 ? "" : "s") + " ven: agrégala" + (sin.length === 1 ? "" : "s") + " a una carta con «Editar»." : "Cuando enciendas Multi-carta no se verán: agrégala" + (sin.length === 1 ? "" : "s") + " a una carta."}</div>); })()}
            <p className="mu-nota">Arrastra para cambiar el orden. Si borras una carta, sus categorías no se borran.</p>
          </div>}
        </div>

        {!!grupos?.length && <div className="mu-der"><small className="mu-eb">Así lo ve el cliente</small>
          <div className="mu-cel"><div className="mu-pant">
            {local?.logoUrl ? <img className="mu-logo" src={local.logoUrl} alt="" /> : <span className="mu-logo ini">{initials(local?.name || "")}</span>}
            <p>¿Qué carta quieres ver?</p>
            {grupos.map((g) => <span key={g.id} className="mu-bt"><Img g={g} cls="mu-bt-i" /><b>{g.name}</b></span>)}
          </div></div>
          {!on && <small className="mu-apag">Multi-carta está apagada: hoy el cliente no ve esta pantalla.</small>}
        </div>}
      </div>

      {(abierto === "nueva" || actual) && <Editor key={abierto!} g={actual} rid={rid} grupos={grupos || []} cats={cats} onClose={() => set({ carta: null })}
        onListo={(t) => { avisar(t); cargar(); }} />}
      <Toast text={toast} />
    </div>
  );
}

function Editor({ g, rid, grupos, cats, onClose, onListo }: { g: Grupo | null; rid: string; grupos: Grupo[]; cats: Cat[]; onClose: () => void; onListo: (t: string) => void }) {
  const [nombre, setNombre] = useState(g?.name || "");
  const [desc, setDesc] = useState(g?.description || "");
  const [imagen, setImagen] = useState(g?.imageUrl || "");
  const [sel, setSel] = useState<Set<string>>(new Set(g?.categories.map((c) => c.id) || []));
  const [subiendo, setSubiendo] = useState(false);
  const [borrar, setBorrar] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const enOtra = new Map<string, string>();
  for (const o of grupos) if (o.id !== g?.id) for (const c of o.categories) enOtra.set(c.id, o.name);
  const mueve = [...sel].filter((id) => enOtra.has(id) && !g?.categories.some((c) => c.id === id));
  // Las categorías que ya están en otra carta no se ofrecen (dueño, dic 2026: «deberían ir desapareciendo para que no se
  // repitan»). Quedan a un clic por si se quiere mover una de carta.
  const [verOtras, setVerOtras] = useState(false);
  const libres = cats.filter((c) => sel.has(c.id) || !enOtra.has(c.id));
  const ocultas = cats.filter((c) => !sel.has(c.id) && enOtra.has(c.id));

  async function guardar() {
    setError(null);
    if (!nombre.trim()) return setError("Ponle un nombre a la carta");
    setGuardando(true);
    try {
      const id = g ? g.id : (await reqJson(API, "POST", { restaurantId: rid, name: nombre.trim(), description: desc.trim() || undefined, imageUrl: imagen || null })).id;
      await reqJson(API, "PUT", { id, name: nombre.trim(), description: desc.trim() || null, imageUrl: imagen || null, categoryIds: [...sel] });
      onListo(g ? "Cambios guardados" : "Carta creada"); onClose();
    } catch (x) { setError((x as Error).message); }
    setGuardando(false);
  }
  async function eliminar() {
    try { await reqJson(API, "DELETE", { id: g!.id }); onListo("Carta eliminada; sus categorías siguen en Mi carta"); onClose(); } catch (x) { setError((x as Error).message); setBorrar(false); }
  }
  async function subir(f: File) {
    setSubiendo(true); setError(null);
    try { setImagen(await subirImagen(f)); } catch (x) { setError((x as Error).message); }
    setSubiendo(false);
  }

  return (
    <Panel open onClose={onClose} title={g ? g.name : "Nueva carta"}
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" disabled={guardando || subiendo} onClick={guardar}>{guardando ? "Guardando…" : g ? "Guardar" : "Crear carta"}</Btn></>}>
      <div className="q-sec">
        <div className="q-f"><label>Nombre</label><input value={nombre} placeholder="Ej: Almuerzo" onChange={(e) => setNombre(e.target.value)} /></div>
        <div className="q-f" style={{ marginBottom: 0 }}><label>Descripción <small>opcional</small></label><input value={desc} placeholder="Ej: De lunes a viernes, de 12 a 16 h" onChange={(e) => setDesc(e.target.value)} /></div>
      </div>
      <div className="q-sec"><h4>Imagen <small className="mc-opt">opcional</small></h4>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) subir(f); e.target.value = ""; }} />
        <div className="mu-imgr"><Img g={{ name: nombre || "?", imageUrl: imagen || null }} cls="mu-img grande" />
          <span className="mu-imgtx"><small>{imagen ? "Se ve en el botón de esta carta." : "Sin imagen se muestra la inicial."}</small>
            <span className="mc-row"><Btn onClick={() => fileRef.current?.click()} disabled={subiendo}><Upload />{subiendo ? "Subiendo…" : imagen ? "Cambiar" : "Subir imagen"}</Btn>{imagen && <button type="button" className="mc-lnk" onClick={() => setImagen("")}>Quitar</button>}</span></span></div>
      </div>
      <div className="q-sec"><h4>Categorías que muestra <small className="mc-opt">{sel.size}</small></h4>
        {!cats.length && <p className="mc-mut">No tienes categorías todavía.</p>}
        {!!cats.length && !libres.length && !ocultas.length && <p className="mc-mut">Todas tus categorías ya están en otras cartas.</p>}
        {(verOtras ? cats : libres).map((c) => { const on = sel.has(c.id); const otra = enOtra.get(c.id); return (
          <label key={c.id} className="mu-cat"><input type="checkbox" checked={on} onChange={() => { const s = new Set(sel); if (on) s.delete(c.id); else s.add(c.id); setSel(s); }} />
            <span><b>{c.name}</b>{(c._count || otra) && <small>{c._count ? `${c._count.dishes} producto${c._count.dishes === 1 ? "" : "s"}` : ""}{c._count && otra ? " · " : ""}{otra ? `hoy en «${otra}»` : ""}</small>}</span></label>); })}
        {!!ocultas.length && <button type="button" className="mc-lnk mu-otras" onClick={() => setVerOtras(!verOtras)}>{verOtras ? "Ocultar las que ya están en otras cartas" : `Ver ${ocultas.length} categoría${ocultas.length === 1 ? "" : "s"} que ya está${ocultas.length === 1 ? "" : "n"} en otra carta`}</button>}
        {!!mueve.length && <div className="mc-aviso" style={{ marginTop: 10 }}>Una categoría va en una sola carta: {mueve.length === 1 ? "esa categoría sale" : `esas ${mueve.length} categorías salen`} de {[...new Set(mueve.map((id) => `«${enOtra.get(id)}»`))].join(" y ")} al guardar.</div>}
      </div>
      {g && <div className="q-sec mc-row"><Btn kind="danger" onClick={() => setBorrar(true)}>Eliminar carta</Btn></div>}
      {error && <p className="q-err">{error}</p>}
      {borrar && <Confirmar titulo={`¿Eliminar «${g!.name}»?`} texto="Sus categorías no se borran: siguen en Mi carta y puedes ponerlas en otra carta." si="Eliminar" onSi={eliminar} onNo={() => setBorrar(false)} />}
    </Panel>
  );
}

function Estilos() {
  return <style>{`
    .mu-cols{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:20px;align-items:start}
    .mu-on{display:flex;align-items:center;justify-content:space-between;gap:14px;background:#fff;border:1px solid var(--line);border-radius:14px;padding:12px 16px;margin-bottom:12px}
    .mu-on span{display:flex;flex-direction:column}.mu-on small{color:var(--ink3);font-size:12.5px;margin-top:2px}.mu-on.apag b{color:var(--ink2)}
    .mu-lista{background:#fff;border:1px solid var(--line);border-radius:14px;padding:6px 16px 12px}
    .mu-fila{display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid #F1EFEA;background:#fff}
    .mu-img{width:40px;height:40px;border-radius:10px;overflow:hidden;flex:none;background:#F4F3F0;display:grid;place-items:center}
    .mu-img.grande{width:64px;height:64px;border-radius:12px}
    .mu-img img,.mu-bt-i img{width:100%;height:100%;object-fit:cover;display:block}
    .mu-img.ini,.mu-bt-i.ini{background:#FFF1D1;color:#8A5A00;font-weight:800}
    .mu-tx{flex:1;min-width:0;display:flex;flex-direction:column}.mu-tx b{font-size:15px}.mu-tx small{color:var(--ink3);font-size:13px}
    .mu-nota{font-size:12.5px;color:var(--ink3);margin:12px 0 0}
    .mu-der{display:flex;flex-direction:column;align-items:center;gap:8px;position:sticky;top:16px}
    .mu-eb{font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--ink3)}
    .mu-cel{width:100%;border:8px solid #57534E;border-radius:30px;background:#F7F6F3;padding:22px 14px 26px;min-height:360px}
    .mu-pant{display:flex;flex-direction:column;align-items:center;gap:8px}
    .mu-logo{width:56px;height:56px;border-radius:14px;object-fit:cover}.mu-logo.ini{display:grid;place-items:center;background:#FEAC01;color:#fff;font-weight:800;font-size:17px}
    .mu-pant p{margin:2px 0 6px;font-size:12.5px;color:var(--ink2)}
    .mu-bt{display:flex;align-items:center;gap:10px;width:100%;background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px}
    .mu-bt-i{width:28px;height:28px;border-radius:8px;overflow:hidden;flex:none;display:grid;place-items:center;font-size:12px}.mu-bt b{font-size:14px}
    .mu-apag{font-size:12px;color:var(--ink3);text-align:center}
    .mu-imgr{display:flex;align-items:center;gap:14px}.mu-imgtx{display:flex;flex-direction:column;gap:8px}.mu-imgr small{color:var(--ink3);font-size:12.5px}
    .mu-otras{display:inline-block;margin-top:10px;font-size:13px}
    .mu-cat{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid #F3F1EC;cursor:pointer}
    .mu-cat input{width:17px;height:17px;accent-color:#FEAC01;flex:none}.mu-cat span{display:flex;flex-direction:column}.mu-cat small{color:var(--ink3);font-size:12.5px}
    @media(max-width:900px){.mu-cols{grid-template-columns:1fr}.mu-der{position:static;max-width:320px;margin:0 auto;width:100%}}
  `}</style>;
}

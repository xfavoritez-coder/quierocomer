"use client";
// Mi carta › Productos (diseño nuevo, 004 «Mi carta: diseño aprobado para construir TAL CUAL»).
// Lista liviana /api/panel/carta; el detalle se pide al abrir el editor (/api/panel/carta/[id]).
// Guardar usa la API de siempre (/api/admin/dishes/[id]) para no perder nada de lo que hace hoy.
// Direcciones: ?buscar= ?estado= ?orden= ?categoria= y el editor en ?producto=<id>|nuevo (Atrás lo cierra).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search, Pencil, MoreHorizontal, ChevronDown, ChevronRight, X, Check, Copy, Trash2, Lock, EyeOff, ImagePlus } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, Btn, Empty, Field, Panel, Switch, Toast, V2Styles, fmt } from "@/components/v2/ui";
import { parseIncludes } from "@/lib/ecommerce/includes";
import ImportarCarta, { useImportar } from "@/components/v2/carta/ImportarCarta";
import BienvenidaCarta, { bienvenidaEnUrl, bienvenidaVista } from "@/components/v2/carta/BienvenidaCarta";
import { esSoloCartaEjemplo } from "@/lib/registro/cartaEjemploNombres";

import CargaQC from "@/components/v2/CargaQC";
type Canal = "menu" | "tienda" | "app" | "whatsapp" | "pos" | "uber" | "pedidosya";
// 3 estados (dueño, dic 2026): «Agotado hoy» se quitó y quedó como parte de «Agotado». Lo que llegue como "hoy"
// (soldOutHoy, de antes) se muestra como Agotado; ya no se ofrece en ningún selector.
type Estado = "disponible" | "agotado" | "oculto";
type Prod = { id: string; name: string; foto: string | null; price: number; discountPrice: number | null; categoryId: string; codigo: string | null; updatedAt: string; position: number; tags: string[]; isSpicy: boolean; isGlutenFree: boolean; dishDiet: string; nuevo: boolean; estado: Estado; canales: Record<Canal, boolean>; soloApp?: boolean; canalesSinSoloApp?: Record<Canal, boolean>; precios: { uber: number | null; pedidosya: number | null; app?: number | null } };
type Cat = { id: string; name: string; activa: boolean };
type Data = { colorTienda?: string; canalesActivos: Canal[]; categorias: Cat[]; productos: Prod[] };
type Det = { id: string; name: string; description: string | null; detailedDescription?: string | null; categoryId: string; price: number; discountPrice: number | null; uberEatsPrice: number | null; appPrice?: number | null; photos: string[]; isPhotoReferential: boolean; tags: string[]; newBadge: boolean; isSpicy: boolean; isGlutenFree: boolean; isLactoseFree: boolean; dishDiet: string; ingredients: string | null; toteatProductId: string | null; modifierTemplates: { id: string; name: string; groups: { id: string }[] }[]; sugeridos: { id: string; name: string }[]; translations: { lang: string; isManual: boolean }[]; alergenos: Record<string, string[]>; hermanos?: Hermano[] };
/** El mismo producto en otra sucursal de la marca (mismo nombre). */
type Hermano = { id: string; restaurantId: string; sucursal: string; price: number | null; name: string };

const CL: Record<Canal, string> = { menu: "Menú digital", tienda: "Tienda", app: "App", whatsapp: "WhatsApp", pos: "POS", uber: "Uber", pedidosya: "PedidosYa" };
// App = la app móvil de tu tienda (solo si el local tiene el módulo App). Regla de visibilidad en lib/carta/canales (visibleEnApp).
const CL_LARGO: Record<Canal, string> = { menu: "Menú digital", tienda: "Tienda online", app: "App", whatsapp: "Pedidos Wsp", pos: "Punto de venta", uber: "Uber Eats", pedidosya: "PedidosYa" };
// «Oculto» = el producto apagado en todos lados (Dish.isActive = false, el «ocultar» del panel antiguo).
// Se puede elegir y quitar desde el mismo selector: los otros estados lo vuelven a prender.
const EST: Record<Estado, [string, string, string]> = {
  disponible: ["Disponible", "#16a34a", "Se puede pedir en todos tus canales."],
  agotado: ["Agotado", "#DC2626", "Se ve, pero no se puede pedir hasta que lo repongas."],
  oculto: ["Oculto", "#9a968d", "No se ve en ningún canal."],
};
const ORDEN: [string, string][] = [["categoria", "Categoría"], ["az", "A → Z"], ["precio-asc", "Precio ↑"], ["precio-desc", "Precio ↓"], ["modificado", "Último modificado"]];

function caracts(p: { tags: string[]; isSpicy: boolean; isGlutenFree: boolean; dishDiet: string; nuevo?: boolean; newBadge?: boolean; soloApp?: boolean }): [string, boolean, string?][] {
  // Dieta, sin gluten y picante van como ícono (los mismos del menú digital); el nombre sale al pasar el mouse.
  const r: [string, boolean, string?][] = [];
  if (p.soloApp) r.push(["Solo en la app", true]);
  if (p.nuevo || p.newBadge || p.tags.includes("NEW")) r.push(["Nuevo", true]);
  if (p.dishDiet === "VEGAN") r.push(["Vegano", false, "🌿"]); else if (p.dishDiet === "VEGETARIAN") r.push(["Vegetariano", false, "🥗"]);
  if (p.isGlutenFree) r.push(["Sin gluten", false, "🌾"]);
  if (p.isSpicy) r.push(["Picante", false, "🌶️"]);
  return r;
}

// Íconos (dieta, sin gluten, picante) al lado del nombre: el nombre se corta con «…», los íconos nunca se mueven
// (dueño, dic 2026). Las etiquetas de texto (Destacado, Nuevo, Solo en la app) van debajo.
type ConCaracts = Parameters<typeof caracts>[0];
function iconosDe(p: ConCaracts) {
  const ics = caracts(p).filter(([, , ic]) => ic);
  return ics.length ? <span className="q-nmi">{ics.map(([t, , ic]) => <i key={t} className="q-ic" title={t} aria-label={t}>{ic}</i>)}</span> : null;
}
function pillsDe(p: ConCaracts) {
  const ps = caracts(p).filter(([, , ic]) => !ic);
  return ps.length ? <span className="q-tg">{ps.map(([t, a]) => <em key={t} className={a ? "a" : ""}>{t}</em>)}</span> : null;
}

function setParams(ch: Record<string, string | null>, push = false) {
  const u = new URL(window.location.href);
  for (const [k, v] of Object.entries(ch)) { if (v) u.searchParams.set(k, v); else u.searchParams.delete(k); }
  (push ? window.history.pushState : window.history.replaceState).call(window.history, null, "", u.pathname + u.search);
}

export default function MiCartaV2() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId;
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState(false);
  const [q, setQ] = useState("");
  const [estado, setEstado] = useState("todos");
  const [orden, setOrden] = useState("categoria");
  const [cat, setCat] = useState("todas");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [selMode, setSelMode] = useState(false);
  const [toast, setToastS] = useState<string | null>(null);
  const [menuEst, setMenuEst] = useState<string | null>(null);
  const [menuMas, setMenuMas] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [hoja, setHoja] = useState(false);
  const [mob, setMob] = useState(false);
  useEffect(() => { setMob(window.matchMedia("(max-width:900px)").matches); }, []);
  const tt = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = (t: string) => { setToastS(t); if (tt.current) clearTimeout(tt.current); tt.current = setTimeout(() => setToastS(null), 2600); };

  const load = useCallback(() => {
    if (!rid) return;
    fetch(`/api/panel/carta?restaurantId=${rid}`).then((r) => r.json()).then((d) => { if (d.error) { setErr(true); return; } setData({ ...d, productos: (d.productos || []).map((p: Prod) => ((p.estado as string) === "hoy" ? { ...p, estado: "agotado" } : p)) }); setErr(false);
      // Despierta el servidor de la ficha apenas carga la lista, para que la primera ficha que abran no espere el arranque en frío.
      if (d.productos?.[0]?.id) precargar(d.productos[0].id);
    }).catch(() => setErr(true));
  }, [rid]);
  useEffect(() => { load(); }, [load]);

  const leerUrl = useCallback(() => {
    const s = new URLSearchParams(window.location.search);
    setQ(s.get("buscar") || ""); setEstado(s.get("estado") || "todos"); setOrden(s.get("orden") || "categoria"); setCat(s.get("categoria") || "todas");
    const pid = s.get("producto"); setEditId(pid);
    // Si se entra directo a una ficha (link o recargar), su detalle se pide junto con la lista y no después.
    if (pid) precargar(pid);
  }, []);
  useEffect(() => { leerUrl(); window.addEventListener("popstate", leerUrl); return () => window.removeEventListener("popstate", leerUrl); }, [leerUrl]);

  const canales = data?.canalesActivos || [];
  const prods = data?.productos || [];
  const catName = useMemo(() => new Map((data?.categorias || []).map((c) => [c.id, c.name])), [data]);
  const agotados = prods.filter((p) => p.estado === "agotado").length;
  // Ocultos: misma regla que el filtro «Ocultos» (estado Oculto o apagado en todos los canales).
  const ocultos = prods.filter((p) => p.estado === "oculto" || canales.every((c) => !p.canales[c])).length;
  const catsUsadas = (data?.categorias || []).filter((c) => prods.some((p) => p.categoryId === c.id));

  const filtrados = useMemo(() => {
    const t = q.trim().toLowerCase();
    let l = prods.filter((p) =>
      (!t || p.name.toLowerCase().includes(t) || (p.codigo || "").toLowerCase().includes(t)) &&
      (cat === "todas" || p.categoryId === cat) &&
      (estado === "todos" || (estado === "agotados" ? p.estado === "agotado" : estado === "ocultos" ? canales.every((c) => !p.canales[c]) || p.estado === "oculto" : true)));
    if (orden === "az") l = [...l].sort((a, b) => a.name.localeCompare(b.name, "es"));
    if (orden === "precio-asc") l = [...l].sort((a, b) => a.price - b.price);
    if (orden === "precio-desc") l = [...l].sort((a, b) => b.price - a.price);
    if (orden === "modificado") l = [...l].sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt));
    return l;
  }, [prods, q, cat, estado, orden, canales]);
  const grupos = useMemo(() => {
    if (orden !== "categoria") return [["", filtrados]] as [string, Prod[]][];
    const g: [string, Prod[]][] = [];
    filtrados.forEach((p) => { const last = g[g.length - 1]; if (last && last[0] === p.categoryId) last[1].push(p); else g.push([p.categoryId, [p]]); });
    return g;
  }, [filtrados, orden]);

  const patch = async (ids: string[], body: Record<string, unknown>, ok: string, optimista?: (p: Prod) => Prod) => {
    if (optimista && data) setData({ ...data, productos: data.productos.map((p) => (ids.includes(p.id) ? optimista(p) : p)) });
    const r = await fetch("/api/panel/carta", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, ids, ...body }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { flash(d.error || "No se pudo guardar"); load(); return false; }
    // Canales como quedaron de verdad (soltar «Solo en la app» u «Ocultar de pedidos online» mueve más de un canal).
    if (Array.isArray(d.productos)) {
      const m = new Map<string, { canales: Record<Canal, boolean>; soloApp: boolean }>(d.productos.map((x: { id: string; canales: Record<Canal, boolean>; soloApp: boolean }) => [x.id, x]));
      setData((cur) => cur && { ...cur, productos: cur.productos.map((p) => { const x = m.get(p.id); return x ? { ...p, canales: x.canales, soloApp: x.soloApp } : p; }) });
    }
    flash(ok); if (!optimista && !Array.isArray(d.productos)) load(); return true;
  };
  const toggleCanal = (p: Prod, c: Canal) => {
    const v = !p.canales[c];
    const sale = p.soloApp && v && c !== "app"; // prender otro canal = deja de ser «Solo en la app»
    patch([p.id], { canal: c, visible: v }, `${p.name}: ${v ? "visible" : "oculto"} en ${CL_LARGO[c]}${sale ? " · ya no es solo de la app" : ""}`, (x) => ({ ...x, canales: { ...x.canales, [c]: v } }));
  };
  const cambiarEstado = (ids: string[], e: Estado) => {
    setMenuEst(null);
    const n = ids.length === 1 ? prods.find((p) => p.id === ids[0])?.name : `${ids.length} productos`;
    patch(ids, { estado: e }, `${n}: ${EST[e][0].toLowerCase()}`, (x) => ({ ...x, estado: e }));
  };

  const abrir = (id: string) => { setParams({ producto: id }, true); setEditId(id); };
  const cerrar = () => { setParams({ producto: null }); setEditId(null); };
  const setF = (k: string, v: string, def: string) => { setParams({ [k]: v === def ? null : v }); };

  const toggleSel = (id: string) => { const s = new Set(sel); if (s.has(id)) s.delete(id); else s.add(id); setSel(s); };
  const todosSel = filtrados.length > 0 && filtrados.every((p) => sel.has(p.id));
  const algunoSel = filtrados.some((p) => sel.has(p.id));
  const ids = [...sel];

  const eliminar = async (lista: string[]) => {
    if (!window.confirm(lista.length === 1 ? "¿Eliminar este producto? Se quita de todos tus canales." : `¿Eliminar ${lista.length} productos? Se quitan de todos tus canales.`)) return;
    await Promise.all(lista.map((id) => fetch(`/api/admin/dishes/${id}`, { method: "DELETE" })));
    setSel(new Set()); flash(lista.length === 1 ? "Producto eliminado" : `${lista.length} productos eliminados`); load();
  };
  const duplicar = async (id: string) => {
    setMenuMas(null);
    const r = await fetch(`/api/admin/dishes/${id}/duplicate`, { method: "POST" });
    if (r.ok) { flash("Producto duplicado"); load(); } else flash("No se pudo duplicar");
  };

  const estadoPill = (p: Prod) => {
    const [l, c] = EST[p.estado];
    return (
      <span className="q-estw">
        <button type="button" className="q-est" style={{ ["--c" as string]: c }} onClick={(e) => { e.stopPropagation(); setMenuEst(menuEst === p.id ? null : p.id); }}><i />{l}<ChevronDown /></button>
        {menuEst === p.id && (
          <div className="q-pop" onClick={(e) => e.stopPropagation()}>
            {(Object.keys(EST) as Estado[]).map((k) => (
              <button key={k} type="button" className={p.estado === k ? "on" : ""} onClick={() => cambiarEstado([p.id], k)}>
                <i style={{ background: EST[k][1] }} /><span><b>{EST[k][0]}</b><small>{EST[k][2]}</small></span>{p.estado === k && <Check />}
              </button>
            ))}
          </div>
        )}
      </span>
    );
  };
  const chips = (p: Prod) => (
    <span className="q-chs" onClick={(e) => e.stopPropagation()}>
      {/* Producto «Oculto»: no sale en ningún canal aunque el canal esté encendido. Antes la etiqueta
         seguía verde y parecía que se veía (dic 2026); ahora queda gris y lo explica. */}
      {canales.map((c) => <button key={c} type="button" className={`q-ch${p.canales[c] ? (p.estado === "oculto" ? " on pausa" : " on") : ""}`} title={p.canales[c] && p.estado === "oculto" ? `Encendido en ${CL_LARGO[c]}, pero el producto está Oculto: no se ve en ningún lado hasta que lo pongas Disponible. Clic para apagarlo en ${CL_LARGO[c]}.` : `${p.canales[c] ? "Visible" : "Oculto"} en ${CL_LARGO[c]}${p.soloApp && c !== "app" && !p.canales[c] ? " (es «Solo en la app»: al mostrarlo aquí deja de serlo)" : ""}. Clic para ${p.canales[c] ? "ocultar" : "mostrar"}.`} onClick={() => toggleCanal(p, c)}>{CL[c]}</button>)}
    </span>
  );
  const precio = (p: Prod) => (
    <span className="q-pr">{p.discountPrice ? <><s>{fmt(p.price)}</s> <b>{fmt(p.discountPrice)}</b></> : <b>{fmt(p.price)}</b>}</span>
  );
  const foto0 = (p: Prod, s: number) => p.foto ? <img src={p.foto} alt="" className="q-ft" style={{ width: s, height: s }} loading="lazy" /> : <span className="q-ft q-ft0" style={{ width: s, height: s }}>{p.name.slice(0, 1)}</span>;
  // Destacado (dueño, dic 2026): sello con estrella en la esquina de la foto, en vez de la cápsula «Destacado».
  const foto = (p: Prod, s: number) => p.tags.includes("RECOMMENDED")
    ? <span className="q-fw dst" title="Destacado">{foto0(p, s)}<span className="q-dst" aria-label="Destacado"><svg viewBox="0 0 24 24"><path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z" /></svg></span></span>
    : foto0(p, s);

  const filtroActivo = estado !== "todos";
  const nuevo = () => abrir("nuevo");
  const imp = useImportar();
  // Bienvenida: la primera vez que un local con la carta vacía (o solo con la de ejemplo del registro) entra acá (o con ?bienvenida=1). No se cruza
  // con el recorrido ni con el panel de importar.
  const [bienv, setBienv] = useState(false);
  useEffect(() => {
    if (!data || !rid || imp.open) return;
    const sinCartaPropia = !data.productos.length || esSoloCartaEjemplo(data.productos.map((p) => p.name));
    if (bienvenidaEnUrl() || (sinCartaPropia && !bienvenidaVista(rid) && !document.querySelector(".qt"))) setBienv(true);
  }, [data, rid]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="q" onClick={() => { setMenuEst(null); setMenuMas(null); }}>
      <V2Styles /><Styles />
      <div className="q-hd">
        <div><h1>Productos</h1>
          <p className="q-lead">{prods.length} productos<span className="q-dsk"> · {catsUsadas.length} categorías</span>{agotados > 0 && (estado === "agotados"
            // Mostrando agotados: el mismo lugar sirve para volver a ver todos de un clic.
            ? <> · <span className="q-agon">{agotados} {agotados === 1 ? "agotado" : "agotados"}<button type="button" onClick={() => { setEstado("todos"); setF("estado", "todos", "todos"); }} title="Volver a ver todos">Ver todos ✕</button></span></>
            : <> · <button type="button" className="q-lnkb" onClick={() => { setF("estado", "agotados", "todos"); setEstado("agotados"); }}>{agotados} {agotados === 1 ? "agotado" : "agotados"}</button></>)}
            {/* Acceso rápido a los ocultos (dueño, dic 2026), igual que los agotados. */}
            {ocultos > 0 && (estado === "ocultos"
              ? <> · <span className="q-agon">{ocultos} {ocultos === 1 ? "oculto" : "ocultos"}<button type="button" onClick={() => { setEstado("todos"); setF("estado", "todos", "todos"); }} title="Volver a ver todos">Ver todos ✕</button></span></>
              : <> · <button type="button" className="q-lnkb" onClick={() => { setF("estado", "ocultos", "todos"); setEstado("ocultos"); }}>{ocultos} {ocultos === 1 ? "oculto" : "ocultos"}</button></>)}</p></div>
        <div className="q-hd-a q-hd-uno"><Btn onClick={imp.abrir} className="q-dsk" data-imp-carta>Importar carta</Btn><Btn kind="pri" onClick={nuevo}><Plus /><span className="q-dsk">Nuevo producto</span><span className="q-mob">Nuevo</span></Btn></div>
      </div>

      {bienv && rid && <BienvenidaCarta rid={rid} ejemplo={!!data && data.productos.length > 0} onDone={(m) => { flash(m); load(); }} />}
      <ImportarCarta open={imp.open} onClose={imp.cerrar} restaurantId={rid || null} productos={prods.length} onDone={(m) => { flash(m); load(); }} />
      {err ? <Box><Empty title="No pudimos cargar tu carta" text="Puede ser tu conexión. Tus datos están a salvo." action={<Btn kind="pri" onClick={load}>Reintentar</Btn>} /></Box> : !data ? <CargaQC enPagina /> : (<>
        <div className="q-fb">
          <label className="q-srch"><Search /><input value={q} placeholder={mob ? "Buscar producto" : "Buscar producto o código"} onChange={(e) => { setQ(e.target.value); setParams({ buscar: e.target.value || null }); }} /></label>
          <label className="q-fsel q-dsk"><span>Estado:</span><select value={estado} onChange={(e) => { setEstado(e.target.value); setF("estado", e.target.value, "todos"); }}><option value="todos">Todos</option><option value="agotados">Agotados</option><option value="ocultos">Ocultos</option></select><ChevronDown /></label>
          <label className="q-fsel q-dsk"><span>Ordenar:</span><select value={orden} onChange={(e) => { setOrden(e.target.value); setF("orden", e.target.value, "categoria"); }}>{ORDEN.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><ChevronDown /></label>
          <button type="button" className={`q-btn q-ghost q-mob q-fbt${filtroActivo || orden !== "categoria" ? " dot" : ""}`} onClick={(e) => { e.stopPropagation(); setHoja(true); }} aria-label="Filtros"><SlidersIcon /></button>
          <button type="button" className="q-btn q-ghost q-mob" onClick={() => { setSelMode(!selMode); if (selMode) setSel(new Set()); }}>{selMode ? "Listo" : "Seleccionar"}</button>
        </div>
        <div className="q-cats">
          <button type="button" className={cat === "todas" ? "on" : ""} onClick={() => { setCat("todas"); setF("categoria", "todas", "todas"); }}>Todas <span>{prods.length}</span></button>
          {catsUsadas.map((c) => <button type="button" key={c.id} className={cat === c.id ? "on" : ""} onClick={() => { setCat(c.id); setF("categoria", c.id, "todas"); }}>{c.name} <span>{prods.filter((p) => p.categoryId === c.id).length}</span></button>)}
        </div>
        {filtroActivo && <div className="q-fil">Mostrando: {estado === "agotados" ? "Agotados" : "Ocultos (no se ven en ningún lado)"} · <button type="button" className="q-lnkb" onClick={() => { setEstado("todos"); setF("estado", "todos", "todos"); }}>Quitar filtro ✕</button></div>}

        {!prods.length ? <Box><Empty title="Tu carta está vacía" text="Agrega tu primer producto o importa tu carta desde fotos, un PDF o un link." action={<div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}><Btn onClick={imp.abrir} data-imp-carta>Importar carta</Btn><Btn kind="pri" onClick={nuevo}><Plus />Nuevo producto</Btn></div>} /></Box>
          : !filtrados.length ? <Box><Empty title="No hay productos con este filtro" /></Box> : (<>
          {/* Escritorio: tabla agrupada por categoría */}
          <div className="q-box q-tbl q-dsk-b">
            <table>
              <thead><tr>
                <th className="q-cb"><input type="checkbox" checked={todosSel} ref={(el) => { if (el) el.indeterminate = !todosSel && algunoSel; }} onChange={() => setSel(todosSel ? new Set() : new Set(filtrados.map((p) => p.id)))} aria-label="Seleccionar todos" /></th>
                <th>Producto</th><th>Precio</th><th>Estado</th><th>Se ve en</th><th />
              </tr></thead>
              <tbody>
                {grupos.map(([cid, list]) => [
                  cid ? <tr key={"g" + cid} className="q-gr"><td colSpan={6}>{(catName.get(cid) || "Sin categoría").toUpperCase()} <span>{list.length}</span></td></tr> : null,
                  ...list.map((p) => (
                    <tr key={p.id} className={`q-pr-row${sel.has(p.id) ? " sel" : ""}`} onPointerEnter={() => precargar(p.id)} onClick={() => abrir(p.id)}>
                      <td className="q-cb" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={sel.has(p.id)} onChange={() => toggleSel(p.id)} aria-label={`Seleccionar ${p.name}`} /></td>
                      <td><div className="q-pn">{foto(p, 40)}<span className="q-pnt"><span className="q-nm"><b>{p.name}</b>{iconosDe(p)}</span>{pillsDe(p)}</span></div></td>
                      <td><span className="q-prc">{precio(p)}</span></td>
                      <td onClick={(e) => e.stopPropagation()}>{estadoPill(p)}</td>
                      <td>{chips(p)}</td>
                      <td className="q-acc" onClick={(e) => e.stopPropagation()}>
                        <button type="button" className="q-btn q-ghost q-sm q-ed" onClick={() => abrir(p.id)}><Pencil />Editar</button>
                        <span className="q-estw"><button type="button" className="q-btn q-ghost q-sm q-ico" aria-label="Más" onClick={() => setMenuMas(menuMas === p.id ? null : p.id)}><MoreHorizontal /></button>
                          {menuMas === p.id && <div className="q-pop q-pop-r"><button type="button" onClick={() => abrir(p.id)}><Pencil />Editar</button><button type="button" onClick={() => duplicar(p.id)}><Copy />Duplicar</button><button type="button" className="dn" onClick={() => { setMenuMas(null); eliminar([p.id]); }}><Trash2 />Eliminar</button></div>}</span>
                      </td>
                    </tr>
                  )),
                ])}
              </tbody>
            </table>
          </div>
          {/* Celular: tarjetas */}
          <div className="q-mob-b">
            {grupos.map(([cid, list]) => (
              <div key={"m" + cid}>
                {cid && <div className="q-rgh">{catName.get(cid) || "Sin categoría"} <span>{list.length}</span></div>}
                <Box>{list.map((p) => (
                  <button type="button" key={p.id} className={`q-card${sel.has(p.id) ? " sel" : ""}${p.estado === "oculto" ? " q-cdim" : ""}`} onPointerDown={() => { if (!selMode) precargar(p.id); }} onClick={() => (selMode ? toggleSel(p.id) : abrir(p.id))}>
                    {selMode && <span className={`q-ck${sel.has(p.id) ? " on" : ""}`}>{sel.has(p.id) && <Check />}</span>}
                    {foto(p, 52)}
                    {/* Celular (dueño, dic 2026: «muy apretado»): dos líneas. Nombre y precio arriba; abajo, en una sola
                        línea chica, el estado (si no está disponible), los canales y las etiquetas. */}
                    <span className="q-cb2">
                      <span className="q-c1"><span className="q-nm"><b>{p.name}</b>{iconosDe(p)}</span>{precio(p)}</span>
                      <span className="q-c2">
                        {/* Oculto (dic 2026): que se note y sin «4/4 canales», que daba a entender que se veía. */}
                        {p.estado === "oculto"
                          ? <span className="q-c2o"><EyeOff />Oculto · no se ve en ningún lado</span>
                          : <>{p.estado !== "disponible" && <span className="q-c2e" style={{ ["--c" as string]: EST[p.estado][1] }}><i />{EST[p.estado][0]}</span>}
                            <small>{canales.filter((c) => p.canales[c]).length}/{canales.length} canales</small></>}
                        {caracts(p).filter(([, , ic]) => !ic).map(([t, a]) => <em key={t} className={a ? "a" : ""}>{t}</em>)}
                      </span>
                    </span>
                    <ChevronRight className="q-chev" />
                  </button>
                ))}</Box>
              </div>
            ))}
          </div>
        </>)}
      </>)}

      {ids.length > 0 && (
        <div className="q-selb" onClick={(e) => e.stopPropagation()}>
          <b>{ids.length} {ids.length === 1 ? "seleccionado" : "seleccionados"}</b>
          <div className="q-sela">
            <label className="q-fsel"><select value="" onChange={(e) => { const c = e.target.value as Canal; if (c) patch(ids, { canal: c, visible: true }, `Visibles en ${CL_LARGO[c]}`, (x) => ({ ...x, canales: { ...x.canales, [c]: true } })); }}><option value="">Mostrar en…</option>{canales.map((c) => <option key={c} value={c}>{CL_LARGO[c]}</option>)}</select><ChevronDown /></label>
            <label className="q-fsel"><select value="" onChange={(e) => { const c = e.target.value as Canal; if (c) patch(ids, { canal: c, visible: false }, `Ocultos en ${CL_LARGO[c]}`, (x) => ({ ...x, canales: { ...x.canales, [c]: false } })); }}><option value="">Ocultar en…</option>{canales.map((c) => <option key={c} value={c}>{CL_LARGO[c]}</option>)}</select><ChevronDown /></label>
            <label className="q-fsel"><select value="" onChange={(e) => { const c = e.target.value; if (c) patch(ids, { categoryId: c }, `Movidos a ${catName.get(c)}`); }}><option value="">Cambiar categoría</option>{(data?.categorias || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select><ChevronDown /></label>
            <button type="button" className="q-btn q-ghost q-sm" onClick={() => cambiarEstado(ids, "agotado")}>Agotar</button>
            <button type="button" className="q-btn q-ghost q-sm" onClick={() => cambiarEstado(ids, "disponible")}>Reponer</button>
            <button type="button" className="q-btn q-ghost q-sm q-dnt" onClick={() => eliminar(ids)}>Eliminar</button>
          </div>
          <button type="button" className="q-btn q-ghost q-sm q-ico" aria-label="Quitar selección" onClick={() => { setSel(new Set()); setSelMode(false); }}><X /></button>
        </div>
      )}

      {hoja && (
        <div className="q-ov q-ovh" onClick={() => setHoja(false)}>
          <div className="q-hoja" onClick={(e) => e.stopPropagation()}>
            <h3>Filtros</h3>
            <Field label="Estado"><select value={estado} onChange={(e) => { setEstado(e.target.value); setF("estado", e.target.value, "todos"); }}><option value="todos">Todos</option><option value="agotados">Agotados</option><option value="ocultos">Ocultos</option></select></Field>
            <Field label="Ordenar"><select value={orden} onChange={(e) => { setOrden(e.target.value); setF("orden", e.target.value, "categoria"); }}>{ORDEN.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Btn kind="pri" onClick={() => setHoja(false)} style={{ width: "100%", justifyContent: "center" }}>Ver productos</Btn>
          </div>
        </div>
      )}

      {editId && data && rid && <Editor id={editId} rid={rid} data={data} onClose={cerrar} onSaved={(m) => { flash(m); load(); }} onDup={duplicar} onDel={(id) => eliminar([id]).then(cerrar)} />}
      <Toast text={toast} />
    </div>
  );
}

function SlidersIcon() {
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>;
}

// ── Detalle del producto: caché + precarga (dic 2026, «la ficha tiene que cargar muy rápido») ──
// Se pide al pasar el mouse o apoyar el dedo sobre la fila, así al soltar el clic ya viene en camino o llegó.
// Dura 60 s (si otro equipo lo cambió, al rato se vuelve a pedir) y se borra al guardar.
// Si el servidor no contesta en 8 s se corta y se reintenta una vez sola; si tampoco, se ofrece «Reintentar».
const detCache = new Map<string, { t: number; p: Promise<{ producto?: Det; error?: string }> }>();
function pedirDetalle(id: string, fresco = false) {
  const c = detCache.get(id);
  if (!fresco && c && Date.now() - c.t < 60_000) return c.p;
  const una = (ms: number) => {
    const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), ms);
    return fetch(`/api/panel/carta/${id}`, { signal: ac.signal }).then((r) => r.json()).finally(() => clearTimeout(tm));
  };
  const p = una(8000).catch(() => una(12000));
  p.then((d) => { if (!d?.producto) detCache.delete(id); }, () => detCache.delete(id));
  detCache.set(id, { t: Date.now(), p });
  return p;
}
const precargar = (id: string) => { if (id && id !== "nuevo") pedirDetalle(id).catch(() => {}); };

// ── Editor de producto (panel a la derecha, 640px; pantalla completa en celular) ──
function Editor({ id, rid, data, onClose, onSaved, onDup, onDel }: { id: string; rid: string; data: Data; onClose: () => void; onSaved: (m: string) => void; onDup: (id: string) => void; onDel: (id: string) => void }) {
  const nuevo = id === "nuevo";
  const lista = data.productos.find((p) => p.id === id);
  const [det, setDet] = useState<Det | null>(null);
  const [intento, setIntento] = useState(0);
  const [f, setF] = useState({ name: "", description: "", incluye: [] as ItemIncl[], categoryId: data.categorias[0]?.id || "", price: "", discountPrice: "", uberEatsPrice: "", appPrice: "", photos: [] as string[], isPhotoReferential: false, rec: false, nuevo: false, dishDiet: "OMNIVORE", isSpicy: false, isGlutenFree: false, isLactoseFree: false, ingredients: "" });
  const TODOS: Record<Canal, boolean> = { menu: true, tienda: true, app: true, whatsapp: true, pos: true, uber: true, pedidosya: true };
  const [vis, setVis] = useState<Record<Canal, boolean>>(TODOS);
  // «Solo en la app» (Dish.appOnly): no sale en ningún otro canal. Al quitarlo vuelve a salir donde salía (canalesSinSoloApp).
  const [soloApp, setSoloApp] = useState(false);
  // Estado del producto (dic 2026): antes solo se veía en la tabla de escritorio; en el celular la ficha mostraba los
  // canales encendidos aunque estuviera Oculto (caso Alleria). Se guarda con «Guardar», igual que el resto.
  const estAntes: Estado = lista?.estado || "disponible";
  const [est, setEst] = useState<Estado>(estAntes);
  // Sugeridos elegidos en el panel; null = todavía sin tocar (se usan los que vienen del detalle).
  const [sug, setSug] = useState<{ id: string; name: string }[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const [error, setError] = useState("");
  // «Aplicar también en» (dueño, dic 2026): sucursales marcadas para copiar los cambios. Si la última vez se aplicó a
  // todas, vuelve a venir marcado (se recuerda en este navegador).
  const [aplicar, setAplicar] = useState<Set<string>>(new Set());
  const [copiarPrecio, setCopiarPrecio] = useState(false);
  const hermanos = det?.hermanos || [];
  useEffect(() => {
    if (!hermanos.length) return;
    let todas = false; try { todas = localStorage.getItem("qc_aplicar_suc") === "todas"; } catch {}
    setAplicar(todas ? new Set(hermanos.map((h) => h.id)) : new Set());
  }, [det?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (nuevo) return;
    setDet(null); setError("");
    pedirDetalle(id, intento > 0).then((d) => {
      if (!d.producto) { setError(d.error || "No encontramos este producto"); return; }
      const p: Det = d.producto; setDet(p);
      setF({ name: p.name, description: p.description || "", incluye: parseIncludes(p.detailedDescription).map((x) => ({ t: x.title, d: x.detail })), categoryId: p.categoryId, price: String(p.price ?? ""), discountPrice: p.discountPrice ? String(p.discountPrice) : "", uberEatsPrice: p.uberEatsPrice ? String(p.uberEatsPrice) : "", appPrice: p.appPrice ? String(p.appPrice) : "", photos: p.photos || [], isPhotoReferential: p.isPhotoReferential, rec: p.tags.includes("RECOMMENDED"), nuevo: p.newBadge, dishDiet: p.dishDiet, isSpicy: p.isSpicy, isGlutenFree: p.isGlutenFree, isLactoseFree: p.isLactoseFree, ingredients: p.ingredients || "" });
    }).catch(() => setError("No pudimos cargar el producto. Revisa tu conexión."));
    if (lista) { setVis(lista.canales); setSoloApp(!!lista.soloApp); setEst(lista.estado); }
  }, [id, nuevo, intento]); // eslint-disable-line react-hooks/exhaustive-deps

  const num = (s: string) => { const n = Number(String(s).replace(/[^\d]/g, "")); return s.trim() === "" ? null : n; };
  const subir = async (file: File) => {
    setSubiendo(true);
    const fd = new FormData(); fd.append("file", file, file.name); fd.append("localId", rid); fd.append("dishName", f.name || "plato");
    const r = await fetch("/api/admin/upload-dish-image", { method: "POST", body: fd }).then((x) => x.json()).catch(() => ({}));
    setSubiendo(false);
    if (r.url) setF((x) => ({ ...x, photos: [r.url, ...x.photos].slice(0, 5) })); else setError(r.error || "No se pudo subir la foto");
  };

  const guardar = async () => {
    setError("");
    const price = num(f.price);
    if (!f.name.trim()) return setError("Ponle un nombre al producto");
    if (!price) return setError("Ponle un precio");
    if (!f.categoryId) return setError("Elige una categoría");
    setSaving(true);
    const tags = (det?.tags || []).filter((t) => t !== "RECOMMENDED");
    if (f.rec) tags.push("RECOMMENDED");
    const body = { name: f.name.trim(), description: f.description.trim() || null, detailedDescription: textoIncluye(f.incluye) || null, categoryId: f.categoryId, price, discountPrice: num(f.discountPrice), uberEatsPrice: num(f.uberEatsPrice), ...(tieneApp ? { appPrice: num(f.appPrice) === precioTienda ? null : num(f.appPrice) } : {}), photos: f.photos, isPhotoReferential: f.isPhotoReferential, tags, newBadge: f.nuevo, dishDiet: f.dishDiet, isSpicy: f.isSpicy, isGlutenFree: f.isGlutenFree, isLactoseFree: f.isLactoseFree, ingredients: f.ingredients.trim() || null };
    let dishId = id;
    const r = nuevo
      ? await fetch("/api/admin/dishes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, ...body }) })
      : await fetch(`/api/admin/dishes/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setSaving(false); return setError(d.error || "No se pudo guardar"); }
    if (nuevo) {
      dishId = d.id || d.dish?.id;
      // El POST no guarda todos los campos (oferta, Uber, características): se completan con un PUT.
      if (dishId) await fetch(`/api/admin/dishes/${dishId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    }
    // Canales que cambiaron. Primero «Solo en la app» (mueve varios canales a la vez); la API devuelve cómo quedó cada
    // canal y desde ahí se aplica solo lo que falta.
    const enviar = async (b: Record<string, unknown>): Promise<Record<Canal, boolean> | null> => {
      const x = await fetch("/api/panel/carta", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, ids: [dishId], ...b }) });
      const j = await x.json().catch(() => ({}));
      return x.ok && Array.isArray(j.productos) && j.productos[0] ? j.productos[0].canales : null;
    };
    // Estado: la misma llamada que el selector de la lista (PATCH estado), solo si cambió.
    if (dishId && est !== estAntes) {
      const x = await fetch("/api/panel/carta", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, ids: [dishId], estado: est }) });
      if (!x.ok) { const j = await x.json().catch(() => ({})); setSaving(false); return setError(j.error || "No se pudo cambiar el estado"); }
    }
    let antes: Record<Canal, boolean> = lista?.canales || TODOS;
    if (dishId && tieneApp && soloApp !== !!lista?.soloApp) antes = (await enviar({ soloApp })) || (soloApp ? { ...antes, ...Object.fromEntries(data.canalesActivos.filter((c) => c !== "app").map((c) => [c, false])), app: true } : antes);
    for (const c of data.canalesActivos) {
      if (dishId && vis[c] !== antes[c]) antes = (await enviar({ canal: c, visible: vis[c] })) || { ...antes, [c]: vis[c] };
    }
    // Sugeridos («¿Lo acompañas con…?» del menú digital): se agregan y quitan solo los que cambiaron.
    if (dishId && sug) {
      const antesS = new Set((det?.sugeridos || []).map((x) => x.id));
      const ahoraS = new Set(sug.map((x) => x.id));
      const req = (method: string, suggestedDishId: string) => fetch("/api/admin/dish-suggestions", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dishId, suggestedDishId }) });
      for (const x of antesS) if (!ahoraS.has(x)) await req("DELETE", x);
      for (const x of ahoraS) if (!antesS.has(x)) await req("POST", x);
    }
    // Copiar a las otras sucursales marcadas: solo lo que cambió en esta edición (foto, nombre, descripción, qué incluye,
    // ingredientes, características) y el precio si se pidió. Se usa el mismo guardado de siempre en cada una (permisos,
    // traducción y carta al día). Nunca categoría, estado, dónde se ve, destacado, códigos ni stock.
    let msg = nuevo ? "Producto creado" : "Cambios guardados";
    const elegidas = hermanos.filter((h) => aplicar.has(h.id));
    if (!nuevo && det && elegidas.length) {
      const c: Record<string, unknown> = {};
      if (body.name !== det.name) c.name = body.name;
      if ((body.description || null) !== (det.description || null)) c.description = body.description;
      if ((body.detailedDescription || null) !== (det.detailedDescription || null)) c.detailedDescription = body.detailedDescription;
      if (JSON.stringify(body.photos) !== JSON.stringify(det.photos || [])) { c.photos = body.photos; c.isPhotoReferential = body.isPhotoReferential; }
      if ((body.ingredients || null) !== (det.ingredients || null)) c.ingredients = body.ingredients;
      if (body.newBadge !== det.newBadge) c.newBadge = body.newBadge;
      for (const k of ["dishDiet", "isSpicy", "isGlutenFree", "isLactoseFree"] as const) if (body[k] !== det[k]) c[k] = body[k];
      if (copiarPrecio) { c.price = body.price; c.discountPrice = body.discountPrice; }
      try { localStorage.setItem("qc_aplicar_suc", elegidas.length === hermanos.length ? "todas" : ""); } catch {}
      if (Object.keys(c).length) {
        const rs = await Promise.all(elegidas.map((h) => fetch(`/api/admin/dishes/${h.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c) }).then((x) => x.ok).catch(() => false)));
        elegidas.forEach((h) => detCache.delete(h.id));
        const mal = elegidas.filter((_, i) => !rs[i]).map((h) => h.sucursal);
        if (mal.length) { setSaving(false); detCache.delete(dishId); onSaved(`Guardado aquí, pero no se pudo copiar a ${mal.join(" y ")}`); onClose(); return; }
        msg = `Cambios guardados aquí y en ${elegidas.length === 1 ? elegidas[0].sucursal : `${elegidas.length} sucursales más`}`;
      }
    }
    setSaving(false);
    if (dishId) detCache.delete(dishId);
    onSaved(msg);
    onClose();
  };

  const cargando = !nuevo && !det && !error;
  const titulo = nuevo ? "Nuevo producto" : det?.name || lista?.name || "Producto";
  const alerg = Object.entries(det?.alergenos || {});
  const tieneUber = data.canalesActivos.includes("uber");
  const tieneApp = data.canalesActivos.includes("app");
  const cambiarSoloApp = (v: boolean) => {
    setSoloApp(v);
    if (v) setVis(Object.fromEntries(Object.keys(TODOS).map((c) => [c, c === "app"])) as Record<Canal, boolean>);
    else setVis({ ...(lista?.soloApp ? lista.canalesSinSoloApp || TODOS : lista?.canales || TODOS), app: vis.app });
  };
  const sugeridos = sug ?? det?.sugeridos ?? [];
  const opcionesSug = data.productos.filter((p) => p.id !== id && !sugeridos.some((x) => x.id === p.id));
  const precioTienda = (lista?.precios as { tienda?: number | null } | undefined)?.tienda ?? (Number(f.price) || 0);

  return (
    <Panel open onClose={onClose} title={titulo}
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" disabled={saving || cargando} onClick={guardar}>{saving ? "Guardando…" : nuevo ? "Crear producto" : "Guardar"}</Btn></>}>
      {error && <div className="q-err" style={{ marginTop: 16 }}>{error}{!nuevo && !det && <> <button type="button" className="q-lnkb" onClick={() => setIntento((n) => n + 1)}>Reintentar</button></>}</div>}
      {cargando ? <div className="q-spinw"><span className="q-spin" /></div> : (<>
        {/* Estado y dónde se ve: arriba de todo (dueño, dic 2026: «lo usan mucho, no puede estar tan abajo»). */}
        <div className="q-sec q-vis">
          <h4>Estado</h4>
          <div className="q-estg" role="radiogroup" aria-label="Estado">
            {(Object.keys(EST) as Estado[]).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={est === k} className={est === k ? "on" : ""} onClick={() => setEst(k)}>
                <i style={{ background: EST[k][1] }} />{EST[k][0]}
              </button>
            ))}
          </div>
          {est === "oculto"
            ? <div className="q-ocav"><EyeOff /><span><b>Este producto está oculto</b>No se ve en ningún canal.</span><button type="button" onClick={() => setEst("disponible")}>Mostrar</button></div>
            : <small className="q-hint q-esth">{EST[est][2]}</small>}
          <h4 className="q-vis2">Dónde se ve</h4>
          <div className={`q-g2${est === "oculto" ? " q-vispau" : ""}`}>{data.canalesActivos.map((c) => <span key={c} className={soloApp && c !== "app" ? "q-swoff" : ""} title={soloApp && c !== "app" ? "Es «Solo en la app». Quítalo para mostrarlo aquí." : undefined}><Switch on={vis[c]} onChange={(v) => { if (!(soloApp && c !== "app")) setVis({ ...vis, [c]: v }); }} label={CL_LARGO[c]} /></span>)}</div>
          {est === "oculto" && <small className="q-hint q-esth">Se verá en los canales encendidos cuando lo pongas Disponible.</small>}
          {tieneApp && <div className="q-solo">
            <Switch on={soloApp} onChange={cambiarSoloApp} label="Solo en la app" />
            <small className="q-hint">{soloApp ? (vis.app ? "Solo aparece y se puede pedir desde la app. No sale en el menú digital, la tienda web, WhatsApp, el POS ni Uber." : "Es «Solo en la app» pero está oculto en la app: hoy no sale en ningún lado.") : "Exclusivo de la app: no sale en ningún otro canal. Sirve para premiar a quien descarga tu app."}</small>
          </div>}
        </div>
        {hermanos.length > 0 && <div className="q-sec q-hm">
          <h4>También en otras sucursales</h4>
          <p className="q-hint" style={{ margin: "0 0 10px" }}>Al guardar, copia lo que cambies en foto, nombre, descripción, «qué incluye», ingredientes y características a:</p>
          <div className="q-hm-l">
            {hermanos.map((h) => { const on = aplicar.has(h.id); return (
              <button key={h.id} type="button" aria-pressed={on} className={on ? "on" : ""} onClick={() => setAplicar((a) => { const n = new Set(a); if (n.has(h.id)) n.delete(h.id); else n.add(h.id); return n; })}>
                <i aria-hidden>{on ? <Check size={13} strokeWidth={3} /> : null}</i>{h.sucursal}
              </button>); })}
            {hermanos.length > 1 && <button type="button" className="q-hm-t" onClick={() => setAplicar(aplicar.size === hermanos.length ? new Set() : new Set(hermanos.map((h) => h.id)))}>{aplicar.size === hermanos.length ? "Ninguna" : "Todas"}</button>}
          </div>
          {aplicar.size > 0 && <div className="q-hm-p">
            <Switch on={copiarPrecio} onChange={setCopiarPrecio} label="Copiar también el precio" />
            <small className="q-hint">{(() => { const ps = hermanos.filter((h) => aplicar.has(h.id)); const dist = ps.filter((h) => h.price !== num(f.price)); return dist.length ? `Hoy: ${dist.map((h) => `${h.sucursal} ${h.price != null ? fmt(h.price) : "sin precio"}`).join(" · ")}` : "Hoy tienen el mismo precio."; })()}</small>
          </div>}
          <small className="q-hint">Estado, dónde se ve, categoría, destacado y códigos quedan como están en cada sucursal.</small>
        </div>}
        <div className="q-sec">
          {/* Foto (dueño, dic 2026): un solo recuadro para subir (clic o arrastrar); sin el check «Foto referencial».
              isPhotoReferential se sigue guardando con el valor que ya tenía el producto. */}
          <h4 className="q-vis2" style={{ marginTop: 0 }}>Foto</h4>
          <label className={`q-fz${f.photos[0] ? " con" : ""}${arrastrando ? " drag" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }} onDragLeave={() => setArrastrando(false)}
            onDrop={(e) => { e.preventDefault(); setArrastrando(false); const x = e.dataTransfer.files?.[0]; if (x && x.type.startsWith("image/")) subir(x); }}>
            <input type="file" accept="image/*" hidden disabled={subiendo} onChange={(e) => { const x = e.target.files?.[0]; if (x) subir(x); e.target.value = ""; }} />
            {f.photos[0]
              ? <><img src={f.photos[0]} alt="" />{subiendo && <span className="q-fz-sub">Subiendo…</span>}</>
              : <span className="q-fz-v"><i><ImagePlus size={22} /></i><b>{subiendo ? "Subiendo…" : "Subir foto"}</b><small>Haz clic o arrastra una imagen aquí</small></span>}
          </label>
          {f.photos[0] && <div className="q-fz-acc">
            <label className="q-btn q-ghost q-sm" style={{ cursor: "pointer" }}><ImagePlus size={15} />{subiendo ? "Subiendo…" : "Cambiar foto"}<input type="file" accept="image/*" hidden disabled={subiendo} onChange={(e) => { const x = e.target.files?.[0]; if (x) subir(x); e.target.value = ""; }} /></label>
            <button type="button" className="q-btn q-ghost q-sm" onClick={() => setF({ ...f, photos: f.photos.slice(1) })}><Trash2 size={15} />Quitar</button>
            {f.photos.length > 1 && <small className="q-hint" style={{ margin: 0 }}>{f.photos.length} fotos</small>}
          </div>}
        </div>
        <div className="q-sec">
          <Field label="Nombre"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ej: Bowl Raíz" /></Field>
          <Field label="Descripción" opt><textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Lo que lleva, cómo se sirve" /></Field>
          <Field label="¿Qué incluye?" opt hint="Para promos y combos. Si no es promo o combo, déjalo vacío."><EditorIncluye items={f.incluye} onChange={(incluye) => setF({ ...f, incluye })} /></Field>
          {textoIncluye(f.incluye) && <VistaIncluye nombre={f.name} precio={f.price} oferta={f.discountPrice} desc={f.description} texto={textoIncluye(f.incluye)} color={data.colorTienda || "#e63946"} />}
          <div className="q-g2">
            <Field label="Categoría"><select value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}>{data.categorias.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field label="Código" opt><input value={det?.toteatProductId || ""} readOnly placeholder="—" title="Se cambia en «Códigos en otros sistemas»" /></Field>
          </div>
        </div>
        <div className="q-sec"><h4>Precio</h4>
          <div className="q-g2">
            <Field label="Precio"><input inputMode="numeric" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} placeholder="$" /></Field>
            <Field label="Precio oferta" opt><input inputMode="numeric" value={f.discountPrice} onChange={(e) => setF({ ...f, discountPrice: e.target.value })} placeholder="$" /></Field>
            {tieneApp && <Field label="Precio en la app" opt><input inputMode="numeric" value={f.appPrice} onChange={(e) => setF({ ...f, appPrice: e.target.value })} placeholder={precioTienda ? `Usa ${fmt(precioTienda)}` : "$"} /></Field>}
            {tieneUber && <Field label="Precio en Uber Eats" opt><input inputMode="numeric" value={f.uberEatsPrice} onChange={(e) => setF({ ...f, uberEatsPrice: e.target.value })} placeholder={f.price ? `Usa ${fmt(Number(f.price) || 0)}` : "$"} /></Field>}
          </div>
          {tieneApp && <small className="q-hint">Precio en la app: si lo dejas vacío usa el de la tienda. Si lo pones, en la app manda sobre ofertas y happy hours y el producto sale en «Exclusivo de la APP».</small>}
        </div>
        <div className="q-sec"><h4>Características</h4>
          <div className="q-tgs">
            {([["rec", "Destacado", "⭐"], ["nuevo", "Nuevo", "✨"], ["isSpicy", "Picante", "🌶️"], ["isGlutenFree", "Sin gluten", "🌾"], ["isLactoseFree", "Sin lactosa", "🥛"]] as const).map(([k, l, ic]) => <button key={k} type="button" aria-pressed={!!f[k]} className={f[k] ? "on" : ""} onClick={() => setF({ ...f, [k]: !f[k] })}><i aria-hidden>{ic}</i>{l}</button>)}
            {([["VEGAN", "Vegano", "🌿"], ["VEGETARIAN", "Vegetariano", "🥗"]] as const).map(([k, l, ic]) => <button key={k} type="button" aria-pressed={f.dishDiet === k} className={f.dishDiet === k ? "on" : ""} onClick={() => setF({ ...f, dishDiet: f.dishDiet === k ? "OMNIVORE" : k })}><i aria-hidden>{ic}</i>{l}</button>)}
          </div>
          <small className="q-hint">Se muestran como íconos en tu tienda y en el menú digital.</small>
        </div>
        {alerg.length > 0 && <div className="q-sec"><h4>Alérgenos</h4>
          <div className="q-alg">{alerg.map(([a, ins]) => <span key={a}><b>{a}</b>: por {ins.join(", ")}</span>)}</div>
        </div>}
        <div className="q-sec"><h4>Sugerir con este plato</h4>
          <p className="q-hint" style={{ margin: "0 0 10px" }}>Se ve en tu <b>menú digital</b>: al abrir este plato aparece «¿Lo acompañas con…?» con los que elijas. Hasta 5.</p>
          {sugeridos.length > 0 && <div className="q-sug">{sugeridos.map((x) => { const pr = data.productos.find((p) => p.id === x.id); return <span key={x.id}>{pr?.foto ? <img src={pr.foto} alt="" /> : <i>{x.name.slice(0, 1)}</i>}{x.name}<button type="button" aria-label={`Quitar ${x.name}`} onClick={() => setSug(sugeridos.filter((y) => y.id !== x.id))}><X /></button></span>; })}</div>}
          {sugeridos.length < 5 && opcionesSug.length > 0 && <select className="q-sugsel" value="" onChange={(e) => { const p = data.productos.find((q) => q.id === e.target.value); if (p) setSug([...sugeridos, { id: p.id, name: p.name }]); }}>
            <option value="">+ Agregar plato para sugerir</option>
            {data.categorias.map((c) => { const ps = opcionesSug.filter((p) => p.categoryId === c.id); return ps.length ? <optgroup key={c.id} label={c.name}>{ps.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup> : null; })}
          </select>}
        </div>
        {!nuevo && det && <>
          <div className="q-sec"><h4>Modificadores</h4>
            {det.modifierTemplates.length ? det.modifierTemplates.map((m) => <div key={m.id} className="q-li">{m.name}<small>{m.groups.length} {m.groups.length === 1 ? "grupo" : "grupos"}</small></div>) : <p className="q-hint" style={{ margin: 0 }}>Sin modificadores.</p>}
            <a className="q-lnkb" href="/panel/menus?tab=modificadores">Agregar o cambiar en Modificadores →</a>
          </div>
          <div className="q-sec"><h4>Traducciones</h4>
            {(["en", "pt"] as const).map((l) => { const t = det.translations.find((x) => x.lang === l); return <div key={l} className="q-li">{l === "en" ? "Inglés" : "Portugués"}<small>{t ? (t.isManual ? "Manual" : "Automática · al día") : "Se genera al guardar"}</small></div>; })}
          </div>
          <div className="q-sec q-dz">
            <Btn onClick={() => onDup(id)}><Copy />Duplicar</Btn>
            <Btn kind="danger" onClick={() => onDel(id)}><Trash2 />Eliminar producto</Btn>
          </div>
        </>}
      </>)}
    </Panel>
  );
}

function Styles() {
  return <style>{`
    .q .q-dsk{display:inline}.q .q-mob{display:none}.q-mob-b{display:none}
    .q-agon{display:inline-flex;align-items:center;gap:6px;font-weight:600;color:var(--ink)}.q-agon button{font:inherit;font-size:12.5px!important;font-weight:600!important;color:var(--amber-ink)!important;background:var(--amber-tint)!important;border:0;border-radius:999px!important;padding:2px 10px!important;cursor:pointer}.q-agon button:hover{background:#FFE7AD!important}
    .q-lnkb{background:none;border:0;padding:0;color:#B45309;font:inherit;font-weight:600;cursor:pointer;text-decoration:underline;text-underline-offset:2px}
    .q-tabs{display:flex;gap:4px;border-bottom:1px solid var(--line);margin:0 0 14px;overflow-x:auto;scrollbar-width:none}
    .q-tabs a{padding:9px 12px;font-size:13.5px;font-weight:600;color:var(--ink3);text-decoration:none;border-bottom:2px solid transparent;white-space:nowrap}
    .q-tabs a.on{color:var(--ink);border-bottom-color:var(--amber)}
    .q-fb{display:flex;gap:8px;align-items:center;margin-bottom:10px}
    .q-srch{flex:1;display:flex;align-items:center;gap:8px;background:#fff;border:1px solid var(--pline);border-radius:10px;padding:0 12px;min-width:0}
    .q-srch svg{width:16px;height:16px;color:var(--ink3);flex:none}.q-srch input{border:0;outline:0;padding:9px 0;width:100%;font:inherit;font-size:14px;background:none}
    .q-fsel{position:relative;display:inline-flex;align-items:center;gap:4px;background:#fff;border:1px solid var(--pline);border-radius:10px;padding:0 28px 0 11px;font-size:13.5px;color:var(--ink2);white-space:nowrap}
    .q .q-fsel select{appearance:none;border:0;background:none;box-shadow:none;width:auto;min-width:0;font:inherit;font-weight:600;color:var(--ink);padding:9px 0;margin:0;outline:0;cursor:pointer}.q .q-fsel{flex:none;display:inline-flex;width:auto;margin:0;gap:5px}
    .q-fsel svg{position:absolute;right:9px;width:14px;height:14px;pointer-events:none;color:var(--ink3)}
    .q-fbt{position:relative}.q-fbt.dot:after{content:"";position:absolute;top:6px;right:6px;width:7px;height:7px;border-radius:50%;background:var(--amber)}
    .q-cats{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
    .q-cats button{padding:6px 12px;border-radius:999px;background:#fff;box-shadow:inset 0 0 0 1px var(--pline);font-size:13px;font-weight:600;color:var(--ink2);cursor:pointer;border:0;font-family:inherit;white-space:nowrap}
    .q-cats button span{color:var(--ink3);font-weight:500;margin-left:2px}.q-cats button.on{box-shadow:inset 0 0 0 1.5px var(--amber);color:var(--ink);background:var(--amber-tint2)}
    .q-fil{font-size:13px;color:var(--ink2);margin:-4px 2px 10px}
    .q-tbl{overflow:visible}.q-tbl table{width:100%;border-collapse:collapse;font-size:13.5px}
    .q-tbl th{text-align:left;font-size:12px;font-weight:600;color:var(--ink3);padding:10px 12px;border-bottom:1px solid var(--line)}
    .q-tbl td{padding:9px 12px;border-top:1px solid #F3F1EC;vertical-align:middle}
    .q-cb{width:36px;padding-right:0!important}.q-cb input,.q-tbl input[type=checkbox]{width:16px;height:16px;accent-color:#FEAC01;cursor:pointer}
    .q-gr td{background:#FAF9F7;font-size:11.5px;font-weight:700;letter-spacing:.04em;color:var(--ink2);padding:7px 12px}.q-gr td span{color:var(--ink3);font-weight:500;margin-left:4px}
    .q-pr-row{cursor:pointer}.q-pr-row:hover td{background:#FCFBF9}.q-pr-row.sel td{background:var(--amber-tint2)}
    .q-pr-row:hover .q-pn b{text-decoration:underline;text-decoration-color:#FEAC01;text-underline-offset:3px}
    .q-pn{display:flex;align-items:center;gap:10px;min-width:0}.q-pn b{display:block;font-weight:600}
    .q-pnt{min-width:0;flex:1;display:block}
    .q-nm{display:flex;align-items:center;gap:6px;min-width:0}.q-nm>b{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .q-nmi{flex:none;display:inline-flex;align-items:center;gap:3px}
    .q-ft{border-radius:10px;object-fit:cover;flex:none;background:#F3F1EC}
    .q-fw{position:relative;flex:none;display:inline-flex}.q-fw.dst>.q-ft{box-shadow:0 0 0 2px #fff,0 0 0 4px #F5C451}
    .q-dst{position:absolute;top:-8px;right:-8px;width:22px;height:22px;border-radius:50%;background:#FFF8E6;display:grid;place-items:center;box-shadow:0 0 0 2px #fff,0 2px 6px rgba(168,110,0,.35)}
    .q-dst svg{width:14px;height:14px;fill:#F0A000}.q-ft0{display:grid;place-items:center;color:var(--ink3);font-weight:700}
    .q-tg{display:flex;flex-wrap:wrap;gap:4px;margin-top:3px}.q-tg em{font-style:normal;font-size:11px;font-weight:600;padding:1px 7px;border-radius:999px;background:#F3F1EC;color:var(--ink2)}.q-tg em.a{background:var(--amber-tint);color:#8A5A00}.q-tg .q-ic,.q-c2 .q-ic{font-style:normal;font-size:14px;line-height:1.2;cursor:default}
    .q-prc{display:inline-block;padding:4px 9px;border:1px dashed var(--pline);border-radius:8px;white-space:nowrap}
    .q-pr s{color:var(--ink3);font-weight:500}.q-pr b{font-variant-numeric:tabular-nums}
    .q-estw{position:relative;display:inline-block}
    .q-est{display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:999px;background:#fff;box-shadow:inset 0 0 0 1px var(--pline);font:inherit;font-size:12.5px;font-weight:600;color:var(--ink2);cursor:pointer;border:0;white-space:nowrap}
    .q-est i{width:8px;height:8px;border-radius:50%;background:var(--c)}.q-est svg{width:13px;height:13px;color:var(--ink3)}
    .q-pop{position:absolute;top:calc(100% + 4px);left:0;z-index:20;background:#fff;border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 30px rgba(23,22,15,.12);padding:6px;min-width:240px}
    .q-pop-r{left:auto;right:0;min-width:160px}
    .q-pop button{display:flex;align-items:center;gap:10px;width:100%;padding:8px 10px;border-radius:8px;background:none;border:0;font:inherit;font-size:13.5px;text-align:left;cursor:pointer;color:var(--ink)}
    .q-pop button:hover{background:var(--hover)}.q-pop button i{width:9px;height:9px;border-radius:50%;flex:none}.q-pop button span{flex:1}.q-pop button small{display:block;color:var(--ink3);font-size:12px}
    .q-pop button svg{width:15px;height:15px;color:var(--ink3)}.q-pop button.dn{color:#B91C1C}.q-pop button.dn svg{color:#B91C1C}
    .q-chs{display:flex;flex-wrap:nowrap;gap:4px}
    .q-ch{font:inherit;font-size:11.5px;font-weight:600;padding:3px 8px;white-space:nowrap;border-radius:999px;border:1px dashed #D6D3CD;background:#fff;color:var(--mute);text-decoration:line-through;cursor:pointer}
    .q-ch.on{border:1px solid transparent;background:#ECFDF3;color:#15803D;text-decoration:none}
    .q-ch.on.pausa{background:#F1EFEC;color:#8A857C}
    .q-acc{white-space:nowrap;text-align:right;width:1%}.q-sm{padding:6px 10px;font-size:12.5px}.q-sm svg{width:14px;height:14px}
    .q-ed{opacity:0;transition:opacity .12s}.q-pr-row:hover .q-ed,.q-pr-row:focus-within .q-ed{opacity:1}
    @media(hover:none){.q-ed{opacity:1}}
    .q-ico{padding:6px}.q-dnt{color:#B91C1C}
    .q-selb{position:sticky;bottom:12px;z-index:15;display:flex;align-items:center;gap:12px;background:#fff;border:1px solid var(--line);border-left:4px solid var(--amber);border-radius:12px;padding:10px 12px;box-shadow:0 10px 30px rgba(23,22,15,.12);margin-top:12px}
    .q-sela{display:flex;gap:6px;flex:1;overflow-x:auto;scrollbar-width:none}.q-sela>*{flex:none}
    .q-rgh{font-size:13px;font-weight:700;color:var(--ink2);margin:14px 2px 8px}.q-rgh span{color:var(--ink3);font-weight:500}
    .q-card{display:flex;align-items:center;gap:12px;width:100%;padding:12px 14px;background:none;border:0;border-top:1px solid #F3F1EC;text-align:left;font:inherit;color:var(--ink);cursor:pointer}
    .q-box>.q-card:first-child{border-top:0}.q-card.sel{background:var(--amber-tint2)}
    .q-cb2{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px}
    .q-c1{display:flex;align-items:flex-start;gap:10px}.q-c1>.q-nm{flex:1}.q-c1 .q-nm>b{font-weight:600;font-size:14.5px;line-height:1.3}
    .q-c1 .q-pr{flex:none;font-size:14px;text-align:right;line-height:1.3}.q-c1 .q-pr s{display:block;font-size:11.5px}
    .q-c2{display:flex;align-items:center;flex-wrap:wrap;gap:4px 6px;font-size:11.5px;line-height:1.3}.q-c2 small{color:var(--ink3);font-size:11.5px}
    .q-c2 em{font-style:normal;font-size:11px;font-weight:600;padding:1px 7px;border-radius:999px;background:#F3F1EC;color:var(--ink2)}.q-c2 em.a{background:var(--amber-tint);color:#8A5A00}
    .q-c2e{display:inline-flex;align-items:center;gap:5px;font-weight:700;color:var(--ink2)}.q-c2e i{width:7px;height:7px;border-radius:50%;background:var(--c)}
    .q-ck{width:20px;height:20px;border-radius:6px;box-shadow:inset 0 0 0 1.5px var(--pline);display:grid;place-items:center;flex:none}.q-ck.on{background:#FEAC01;box-shadow:none;color:#fff}.q-ck svg{width:14px;height:14px}
    .q-ovh{align-items:flex-end;justify-content:stretch}
    .q-hoja{background:#fff;width:100%;border-radius:18px 18px 0 0;padding:18px 16px 22px}.q-hoja h3{margin:0 0 12px;font-size:17px}
    .q-fz{display:block;position:relative;cursor:pointer;border:1.5px dashed #E3DED3;border-radius:14px;background:#FBFAF7;transition:border-color .15s,background .15s;overflow:hidden}
    .q-fz:hover,.q-fz.drag{border-color:#FEAC01;background:#FFF8E6}
    .q-fz-v{display:flex;flex-direction:column;align-items:center;gap:4px;padding:26px 16px;text-align:center}
    .q-fz-v i{display:grid;place-items:center;width:44px;height:44px;border-radius:12px;background:#FFF1D1;color:#B77900;margin-bottom:6px}
    .q-fz-v b{font-size:14.5px;color:var(--ink)}.q-fz-v small{font-size:12.5px;color:var(--ink3)}
    .q-fz.con{border-style:solid;border-color:var(--line,#EAE6DD);background:#F3F1EC;width:180px;height:180px}
    .q-fz.con img{width:100%;height:100%;object-fit:cover;display:block}
    .q-fz-sub{position:absolute;inset:0;display:grid;place-items:center;background:rgba(255,255,255,.75);font-weight:700;font-size:13px}
    .q-fz-acc{display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap}.q-fz-acc .q-btn{gap:6px;white-space:nowrap;height:34px;padding:0 12px;font-size:13.5px;font-family:inherit;line-height:1}
    .q-fot{display:flex;gap:14px;align-items:flex-start}.q-fot img,.q-fot .q-ft0{width:84px;height:84px;border-radius:12px;object-fit:cover;background:#F3F1EC;flex:none;font-size:12px}
    .q-fot>div{display:flex;flex-direction:column;gap:6px;align-items:flex-start}
    .q-chk{display:flex;align-items:center;gap:6px;font-size:13.5px;cursor:pointer}.q-chk input{accent-color:#FEAC01;width:16px;height:16px}
    .q-estg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
    .q .q-estg button{font:inherit;font-size:13.5px;font-weight:600;display:flex;align-items:center;justify-content:center;gap:7px;padding:10px 8px;border-radius:12px;border:1px solid var(--line);background:#fff;color:var(--ink2);cursor:pointer;white-space:nowrap}
    .q-estg button i{width:8px;height:8px;border-radius:50%;flex:none}
    .q .q-estg button.on{border-color:#FEAC01;background:#FFF8E6;color:#292524;box-shadow:0 0 0 1px #FEAC01 inset}
    .q-esth{display:block;margin-top:8px}
    .q-ocav{display:flex;align-items:center;gap:10px;margin-top:10px;padding:10px 12px;border-radius:12px;background:#F5F4F1;border:1px solid var(--line);font-size:13px;color:var(--ink2)}
    .q-ocav>svg{width:18px;height:18px;color:var(--mute);flex:none}.q-ocav span{flex:1;min-width:0}.q-ocav b{display:block;color:#292524}
    .q .q-ocav button{font:inherit;font-weight:700;font-size:13px;background:#FEAC01;color:#fff;border:0;border-radius:10px;padding:8px 14px;cursor:pointer;white-space:nowrap}
    .q-vis h4.q-vis2{margin-top:18px}
    .q .q-vispau .q-swb.on{background:#C9C5BF!important}
    .q-cdim .q-ft,.q-cdim img{opacity:.4;filter:grayscale(1)}.q-cdim .q-c1 .q-nm>b,.q-cdim .q-c1 .q-pr,.q-cdim .q-c1 .q-pr b{color:var(--mute)}
    .q-c2o{display:inline-flex;align-items:center;gap:4px;background:#F1EFEC;color:var(--ink2);font-weight:700;border-radius:999px;padding:2px 8px;white-space:nowrap}.q-c2o svg{width:12px;height:12px}
    @media (max-width:560px){.q .q-estg button{padding:10px 4px;gap:6px;font-size:13px}}
    .q-swoff{opacity:.45}.q-swoff .q-swb{cursor:not-allowed}.q-solo{margin-top:12px}.q-solo .q-hint{display:block;margin-top:6px}

    .q-sug{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}
    .q-sug span{display:inline-flex;align-items:center;gap:8px;padding:4px 4px 4px 4px;border-radius:999px;background:#fff;box-shadow:inset 0 0 0 1px var(--pline);font-size:13px;font-weight:600;color:var(--ink2)}
    .q-sug img,.q-sug i{width:26px;height:26px;border-radius:50%;object-fit:cover;flex:none}
    .q-sug i{display:grid;place-items:center;background:var(--amber-tint);color:#8A5A00;font-style:normal;font-size:12px}
    .q-sug button{display:grid;place-items:center;width:24px;height:24px;border:0;border-radius:50%;background:transparent;color:var(--ink3,#78716C);cursor:pointer}
    .q-sug button:hover{background:#F5F5F4}.q-sug button svg{width:14px;height:14px}
    .q-sugsel{width:100%;height:44px;padding:0 12px;border-radius:12px;border:1px dashed #D6D3D1;background:#fff;font:inherit;font-size:14px;color:var(--ink2);cursor:pointer}
    .q-tgs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}
    .q-tgs button{display:inline-flex;align-items:center;gap:6px;padding:7px 12px 7px 9px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--pline);font-weight:600;font-size:13px;color:var(--ink2);background:#fff;border:0;font-family:inherit;cursor:pointer}
    .q-tgs button.on{background:var(--amber-tint);box-shadow:inset 0 0 0 1.5px #FEAC01;color:#8A5A00}
    .q-hm-l{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
    .q-hm-l button{display:inline-flex;align-items:center;gap:7px;padding:7px 13px 7px 8px;border-radius:999px;border:1px solid var(--pline);background:#fff;font:600 13px/1.2 inherit;font-family:inherit;color:#57534E;cursor:pointer;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
    .q-hm-l button i{width:18px;height:18px;border-radius:6px;border:1.5px solid #D6D3D1;display:grid;place-items:center;flex:none;background:#fff;color:#fff}
    .q-hm-l button.on{background:#FFF4D6;border-color:#F7DD9A;color:#A86E00}
    .q-hm-l button.on i{background:#A86E00;border-color:#A86E00}
    .q-hm-l .q-hm-t{border:0;background:none;padding:7px 6px;color:#A86E00;font-weight:700}
    .q-hm-p{display:grid;gap:4px;margin:0 0 8px}
    .q-tgs button i{font-style:normal;font-size:15px;line-height:1;filter:grayscale(1);opacity:.55;transition:filter .15s,opacity .15s}
    .q-tgs button.on i,.q-tgs button:hover i{filter:none;opacity:1}
    .q-alg{display:flex;flex-direction:column;gap:4px;font-size:13px;color:var(--ink2)}
    .q-li{display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid #F3F1EC;font-size:13.5px}.q-li small{color:var(--ink3)}
    .q-sec .q-lnkb{display:inline-block;margin-top:10px;font-size:13px}
    .q-dz{display:flex;gap:8px;flex-wrap:wrap}
    .q-spinw{display:grid;place-items:center;padding:60px 0}.q-spin{width:28px;height:28px;border-radius:50%;border:3px solid var(--amber-tint);border-top-color:#FEAC01;animation:qspin .8s linear infinite}@keyframes qspin{to{transform:rotate(360deg)}}
    /* Celular (dueño, dic 2026, opción A): «+ Nuevo» compacto arriba a la derecha, al lado del título (Importar carta
       es solo de computador, así que no baja a una fila propia a lo ancho). */
    @media(max-width:700px){.q .q-hd>.q-hd-a.q-hd-uno{flex:0 0 auto;margin-left:auto;padding-top:4px}.q .q-hd-a.q-hd-uno>.q-btn:not(.q-ico){flex:none}}
    @media(max-width:900px){
      .q .q-dsk{display:none}.q .q-mob{display:inline-flex}.q-dsk-b{display:none}.q-mob-b{display:block}
      .q-cats{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin:0 -16px 12px;padding:0 16px}
      .q-selb{position:fixed;left:0;right:0;bottom:0;border-radius:14px 14px 0 0;margin:0;border-left:0;border-top:3px solid var(--amber)}
      .q-pan{width:100%!important}
    }
  `}</style>;
}

/** Vista previa de cómo se ve la lista «Incluye» en la tienda, con el color del local. */
function VistaIncluye({ nombre, precio, oferta, desc, texto, color }: { nombre: string; precio: string; oferta: string; desc: string; texto: string; color: string }) {
  const items = parseIncludes(texto);
  const n = (v: string) => Number(String(v).replace(/\D/g, "")) || 0;
  const p = n(oferta) || n(precio);
  return (
    <div style={{ margin: "-4px 0 14px", border: "1px dashed #E2DDD4", borderRadius: 12, padding: 12, background: "#FCFBF9" }}>
      <div style={{ fontSize: 11.5, color: "#8A847D", marginBottom: 8 }}>👁 Así se ve en tu tienda</div>
      <div style={{ fontWeight: 800, fontSize: 14, color: "#3F3B37" }}>{nombre.trim() || "Nombre del producto"}</div>
      {p > 0 && <div style={{ fontWeight: 800, fontSize: 14, color, margin: "2px 0 4px" }}>{fmt(p)}</div>}
      {desc.trim() && <div style={{ fontSize: 12.5, color: "#8A847D", marginBottom: 8, whiteSpace: "pre-line" }}>{desc.trim()}</div>}
      <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: ".08em", color: "#8A847D", margin: "6px 0" }}>INCLUYE</div>
      {items.map((it, i) => (
        <div key={i} style={{ background: "#F5F4F2", borderLeft: `3px solid ${color}`, borderRadius: 9, padding: "7px 10px", fontSize: 12.5, marginBottom: 5, color: "#3F3B37" }}>
          <b style={{ fontWeight: 700 }}>{it.title}</b>{it.detail && <span style={{ display: "block", color: "#8A847D", fontSize: 11.5 }}>{it.detail}</span>}
        </div>
      ))}
    </div>
  );
}

type ItemIncl = { t: string; d: string };

/** Guarda los ítems con el mismo formato que lee la tienda: «Nombre (detalle)», una línea por ítem. */
function textoIncluye(items: ItemIncl[]) {
  return items.map((x) => ({ t: x.t.trim(), d: x.d.trim() })).filter((x) => x.t).map((x) => (x.d ? `${x.t} (${x.d})` : x.t)).join("\n");
}

/** Filas «ítem | detalle | ✕» y «+ Agregar ítem». */
function EditorIncluye({ items, onChange }: { items: ItemIncl[]; onChange: (v: ItemIncl[]) => void }) {
  const set = (i: number, k: keyof ItemIncl, v: string) => onChange(items.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <div>
      {items.map((x, i) => (
        <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
          <input style={{ flex: 1, minWidth: 0 }} value={x.t} placeholder="Ej: 10 Acevichado roll" autoFocus={!x.t && !x.d && i === items.length - 1} onChange={(e) => set(i, "t", e.target.value)} />
          <input style={{ flex: 1, minWidth: 0, color: "#78716C" }} value={x.d} placeholder="Detalle (opcional)" onChange={(e) => set(i, "d", e.target.value)} />
          <button type="button" aria-label="Quitar ítem" title="Quitar" onClick={() => onChange(items.filter((_, j) => j !== i))} style={{ flex: "none", width: 40, border: "1px solid #E7E3DC", borderRadius: 10, background: "#fff", color: "#8A847D", fontSize: 16, cursor: "pointer" }}>✕</button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...items, { t: "", d: "" }])} style={{ border: 0, background: "none", padding: "4px 0", color: "#A86E00", fontWeight: 600, fontSize: 13.5, cursor: "pointer" }}>+ Agregar ítem</button>
    </div>
  );
}

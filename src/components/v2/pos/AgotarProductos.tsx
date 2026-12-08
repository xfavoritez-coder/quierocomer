"use client";
import { Girando } from "@/components/v2/ui";
// Punto de venta › Agotar productos (diseño nuevo, dic 2026). Una sola función: ver toda la carta del
// punto de venta del local y agotar o reponer productos con un toque. Reemplaza a «Tiempos de entrega»
// en el menú (los tiempos ya están en la franja del POS).
// Usa lo mismo que el POS de siempre: la carta de /api/panel/ecommerce/menu?forPos=1 y PUT
// /api/admin/dishes/<id> { soldOut }. Si el local vende además la carta de otra sucursal (carta
// compartida), un selector arriba permite agotar tanto la carta propia como la compartida. El cambio se avisa al
// tomador de pedidos al instante (POS_SOLDOUT_EVENT) y se ve en la tienda y la carta.
// Dirección: /panel/punto-de-venta/agotar[?q=…&ver=agotados&cat=<id>].
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, X, RotateCcw } from "lucide-react";
import type { StorefrontData } from "@/lib/ecommerce/storefront-data";
import { POS_SOLDOUT_EVENT } from "@/app/pos/components/panels/PosCartaPanel";

type Prod = StorefrontData["products"][number];
type Cat = StorefrontData["categories"][number];
// Fila de modificador agrupada POR NOMBRE (unidad operativa): un mismo ingrediente/sabor
// (ej. "Hand Roll Tori") suele ser una opción distinta en varios grupos (1er/2do/3er sabor),
// cada una con su propio id. Se agrupan todas bajo el nombre → se muestra UNA vez y al agotarla
// se agota en todos los grupos donde aparece. `ids` = todas las opciones que comparten el nombre.
type ModItem = { key: string; name: string; ids: string[]; delta: number | null; soldOut: boolean; prods: string[] };
const clp = (n: number) => "$" + Math.round(n || 0).toLocaleString("es-CL");
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

// Marca/repone una opción de modificador en TODOS los productos que la comparten.
function conOpcion(d: { categories: Cat[]; products: Prod[] }, id: string, v: boolean) {
  return {
    ...d,
    products: d.products.map((p) => {
      const gs = p.option_groups ?? [];
      if (!gs.some((g) => (g.values ?? []).some((x) => x.id === id))) return p;
      return { ...p, option_groups: gs.map((g) => ({ ...g, values: (g.values ?? []).map((x) => (x.id === id ? { ...x, is_sold_out: v } : x)) })) };
    }),
  };
}

function leerUrl() {
  if (typeof window === "undefined") return { q: "", soloAgotados: false, cat: null as string | null };
  const sp = new URLSearchParams(window.location.search);
  return { q: sp.get("q") || "", soloAgotados: sp.get("ver") === "agotados", cat: sp.get("cat") };
}
function escribirUrl(o: { q: string; soloAgotados: boolean; cat: string | null }) {
  const u = new URL(window.location.href);
  const set = (k: string, v: string | null) => (v ? u.searchParams.set(k, v) : u.searchParams.delete(k));
  set("q", o.q.trim() || null); set("ver", o.soloAgotados ? "agotados" : null); set("cat", o.cat);
  window.history.replaceState(window.history.state, "", u.pathname + u.search);
}

export default function AgotarProductos({ restaurantId }: { restaurantId: string | null }) {
  const [data, setData] = useState<{ categories: Cat[]; products: Prod[] } | null>(null);
  const [err, setErr] = useState(false);
  const [inicial] = useState(leerUrl);
  const [q, setQ] = useState(inicial.q);
  const [soloAgotados, setSoloAgotados] = useState(inicial.soloAgotados);
  const [cat, setCat] = useState<string | null>(inicial.cat);
  const [modo, setModo] = useState<"productos" | "modificadores">("productos");
  const [modExp, setModExp] = useState<Set<string>>(new Set()); // modificadores con la lista de productos desplegada
  const toggleExp = (key: string) => setModExp((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });
  const [aviso, setAviso] = useState<{ id: string; nombre: string; agotado: boolean; mod?: boolean } | null>(null);
  const [reponiendo, setReponiendo] = useState(false);
  const avisoT = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { escribirUrl({ q, soloAgotados, cat }); }, [q, soloAgotados, cat]);

  // Carta compartida: si el local ADEMÁS vende la carta de otra sucursal del dueño
  // (sellsMenuFromRestaurantId), se puede agotar/reponer tanto la carta PROPIA como la
  // compartida, eligiéndolas con el selector de arriba (igual que el panel de carta del POS).
  const [sharedId, setSharedId] = useState<string | null>(null);
  const [sharedName, setSharedName] = useState("");
  const [selfName, setSelfName] = useState("");
  const [fuenteCarta, setFuenteCarta] = useState<"self" | "shared">("self");
  const effectiveRid = fuenteCarta === "shared" && sharedId ? sharedId : restaurantId;
  const isShared = fuenteCarta === "shared" && !!sharedId;

  useEffect(() => {
    if (!restaurantId) return;
    let vivo = true;
    fetch(`/api/panel/ecommerce/pos-orders/settings?restaurantId=${restaurantId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (!vivo) return; const sid = d?.config?.sellsMenuFromRestaurantId; if (typeof sid === "string" && sid && sid !== restaurantId) setSharedId(sid); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [restaurantId]);

  // Nombre de la marca compartida (para la etiqueta del selector), de una vez.
  useEffect(() => {
    if (!sharedId || !restaurantId) return;
    let vivo = true;
    fetch(`/api/panel/ecommerce/menu?restaurantId=${sharedId}&forRestaurantId=${restaurantId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo) { const n = (d?.tenant as { name?: string } | undefined)?.name; if (n) setSharedName(n); } })
      .catch(() => {});
    return () => { vivo = false; };
  }, [sharedId, restaurantId]);

  const cargar = useCallback(() => {
    if (!effectiveRid) return;
    setErr(false);
    fetch(`/api/panel/ecommerce/menu?restaurantId=${effectiveRid}&forPos=1${isShared ? `&forRestaurantId=${restaurantId}` : ""}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: StorefrontData) => { setData({ categories: d.categories, products: d.products }); const n = d.tenant?.name; if (!isShared && n) setSelfName(n); })
      .catch(() => setErr(true));
  }, [effectiveRid, isShared, restaurantId]);
  useEffect(() => { cargar(); }, [cargar]);

  // Si otro equipo (o el POS) agota algo, se refleja aquí también.
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<{ kind: string; id: string; soldOut: boolean }>).detail;
      if (d?.kind === "product") setData((x) => (x ? { ...x, products: x.products.map((p) => (p.id === d.id ? { ...p, is_sold_out: d.soldOut } : p)) } : x));
      else if (d?.kind === "option") setData((x) => (x ? conOpcion(x, d.id, d.soldOut) : x));
    };
    window.addEventListener(POS_SOLDOUT_EVENT, h);
    return () => window.removeEventListener(POS_SOLDOUT_EVENT, h);
  }, []);

  const poner = (id: string, v: boolean) => setData((x) => (x ? { ...x, products: x.products.map((p) => (p.id === id ? { ...p, is_sold_out: v } : p)) } : x));
  const avisar = (id: string, v: boolean) => window.dispatchEvent(new CustomEvent(POS_SOLDOUT_EVENT, { detail: { kind: "product", id, soldOut: v } }));
  const guardar = async (id: string, v: boolean) => {
    try {
      // Carta compartida: el plato es del local DUEÑO de la carta; forRestaurantId autoriza agotarlo desde este local.
      const r = await fetch(`/api/admin/dishes/${id}${isShared ? `?forRestaurantId=${restaurantId}` : ""}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ soldOut: v }) });
      return r.ok;
    } catch { return false; }
  };

  const cambiar = async (p: Prod, v: boolean, conAviso = true) => {
    poner(p.id, v); avisar(p.id, v);
    if (conAviso) {
      if (avisoT.current) clearTimeout(avisoT.current);
      setAviso({ id: p.id, nombre: p.name, agotado: v });
      avisoT.current = setTimeout(() => setAviso(null), 4500);
    }
    if (!(await guardar(p.id, v))) {
      poner(p.id, !v); avisar(p.id, !v);
      setAviso({ id: "", nombre: p.name, agotado: !v });
    }
  };

  // ── Modificadores (opciones): agotar/reponer una opción (ej. una salsa o un extra) ──
  const ponerMod = (id: string, v: boolean) => setData((x) => (x ? conOpcion(x, id, v) : x));
  const avisarMod = (id: string, v: boolean) => window.dispatchEvent(new CustomEvent(POS_SOLDOUT_EVENT, { detail: { kind: "option", id, soldOut: v } }));
  const guardarMod = async (id: string, v: boolean) => {
    try {
      const r = await fetch(`/api/admin/modifiers/${id}/sold-out${isShared ? `?forRestaurantId=${restaurantId}` : ""}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ soldOut: v }) });
      return r.ok;
    } catch { return false; }
  };
  // Agota/repone un modificador = TODAS las opciones que comparten su nombre (todos los grupos).
  const cambiarMod = async (it: ModItem, v: boolean, conAviso = true) => {
    it.ids.forEach((id) => { ponerMod(id, v); avisarMod(id, v); });
    if (conAviso) {
      if (avisoT.current) clearTimeout(avisoT.current);
      setAviso({ id: it.key, nombre: it.name, agotado: v, mod: true });
      avisoT.current = setTimeout(() => setAviso(null), 4500);
    }
    const res = await Promise.all(it.ids.map(async (id) => ({ id, ok: await guardarMod(id, v) })));
    const fallidos = res.filter((r) => !r.ok);
    if (fallidos.length) {
      fallidos.forEach((r) => { ponerMod(r.id, !v); avisarMod(r.id, !v); });
      setAviso({ id: "", nombre: it.name, agotado: !v, mod: true });
    }
  };

  const productos = data?.products ?? [];
  const agotados = productos.filter((p) => p.is_sold_out);

  // Modificadores: se arman desde los option_groups de la carta ya cargada, AGRUPADOS POR NOMBRE
  // (ej. "Hand Roll Tori" aparece como opción en 1er/2do/3er sabor → se muestra una sola vez).
  // soldOut del grupo = todas sus opciones agotadas; delta = precio solo si es el mismo en todas.
  const modItems = useMemo(() => {
    const m = new Map<string, { name: string; ids: Set<string>; soldIds: Set<string>; deltas: Set<number>; prods: Set<string> }>();
    for (const p of productos) for (const g of (p.option_groups ?? [])) for (const v of (g.values ?? [])) {
      const key = norm(v.name);
      let e = m.get(key);
      if (!e) { e = { name: v.name, ids: new Set(), soldIds: new Set(), deltas: new Set(), prods: new Set() }; m.set(key, e); }
      e.ids.add(v.id); if (v.is_sold_out === true) e.soldIds.add(v.id);
      e.deltas.add(v.price_delta); e.prods.add(p.name);
    }
    return [...m.entries()].map(([key, e]): ModItem => ({
      key, name: e.name, ids: [...e.ids],
      delta: e.deltas.size === 1 ? [...e.deltas][0] : null,
      soldOut: e.ids.size > 0 && e.soldIds.size === e.ids.size,
      prods: [...e.prods].sort((a, b) => a.localeCompare(b, "es")),
    })).sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [productos]);
  const modAgotados = modItems.filter((o) => o.soldOut);
  const hayMods = modItems.length > 0;
  const modoEf = hayMods ? modo : "productos";

  const totalCount = modoEf === "modificadores" ? modItems.length : productos.length;
  const agotadosCount = modoEf === "modificadores" ? modAgotados.length : agotados.length;

  const reponerTodos = async () => {
    if (reponiendo) return;
    if (modoEf === "modificadores") {
      if (!modAgotados.length) return;
      if (!window.confirm(`¿Reponer los ${modAgotados.length} modificadores agotados?`)) return;
      setReponiendo(true);
      await Promise.all(modAgotados.map((o) => cambiarMod(o, false, false)));
      setReponiendo(false);
      setAviso({ id: "", nombre: `${modAgotados.length} modificadores`, agotado: false, mod: true });
      return;
    }
    if (!agotados.length) return;
    if (!window.confirm(`¿Reponer los ${agotados.length} productos agotados?`)) return;
    setReponiendo(true);
    await Promise.all(agotados.map((p) => cambiar(p, false, false)));
    setReponiendo(false);
    setAviso({ id: "", nombre: `${agotados.length} productos`, agotado: false });
  };

  const cats = useMemo(() => (data?.categories ?? []).filter((c) => productos.some((p) => p.category_id === c.id)), [data, productos]);
  const qn = norm(q.trim());
  const visibles = productos.filter((p) => (!soloAgotados || p.is_sold_out) && (!cat || p.category_id === cat) && (!qn || norm(p.name).includes(qn)));
  const grupos = cats.map((c) => ({ c, ps: visibles.filter((p) => p.category_id === c.id) })).filter((g) => g.ps.length);
  const modVisibles = modItems.filter((o) => (!soloAgotados || o.soldOut) && (!qn || norm(o.name).includes(qn)));

  return (
    <div className="pos-scroll ag">
      <style>{CSS}</style>
      <div className="ag-wrap">
        <header className="ag-head">
          <div>
            <h1>Agotar productos</h1>
            <p>{modoEf === "modificadores"
              ? "Toca un modificador (salsa, extra, ingrediente) para agotarlo o reponerlo. Se deshabilita al instante en el punto de venta, la tienda online y la carta."
              : "Toca un producto para agotarlo o reponerlo. Se actualiza al instante en el punto de venta, la tienda online y la carta."}</p>
          </div>
          {agotadosCount > 0 && (
            <button type="button" className="ag-all" onClick={reponerTodos} disabled={reponiendo}>
              <RotateCcw size={15} />{reponiendo ? "Reponiendo…" : `Reponer todos (${agotadosCount})`}
            </button>
          )}
        </header>

        {sharedId && (
          <div className="ag-src" role="tablist" aria-label="Qué carta agotar">
            <button type="button" role="tab" aria-selected={fuenteCarta === "self"} className={fuenteCarta === "self" ? "on" : ""} onClick={() => { if (fuenteCarta !== "self") { setData(null); setFuenteCarta("self"); setCat(null); } }}>{selfName || "Mi carta"}</button>
            <button type="button" role="tab" aria-selected={fuenteCarta === "shared"} className={fuenteCarta === "shared" ? "on" : ""} onClick={() => { if (fuenteCarta !== "shared") { setData(null); setFuenteCarta("shared"); setCat(null); } }}>{sharedName || "Carta compartida"}</button>
          </div>
        )}

        {hayMods && (
          <div className="ag-modos" role="tablist" aria-label="Qué agotar">
            <button type="button" role="tab" aria-selected={modoEf === "productos"} className={modoEf === "productos" ? "on" : ""} onClick={() => setModo("productos")}>Productos</button>
            <button type="button" role="tab" aria-selected={modoEf === "modificadores"} className={modoEf === "modificadores" ? "on" : ""} onClick={() => setModo("modificadores")}>Modificadores{modAgotados.length > 0 && <i>{modAgotados.length}</i>}</button>
          </div>
        )}

        <div className="ag-bar">
          <label className="ag-q">
            <Search size={16} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={modoEf === "modificadores" ? "Buscar modificador" : "Buscar producto"} enterKeyHint="search" />
            {q && <button type="button" aria-label="Borrar búsqueda" onClick={() => setQ("")}><X size={15} /></button>}
          </label>
          <div className="ag-seg" role="tablist">
            <button type="button" role="tab" aria-selected={!soloAgotados} className={!soloAgotados ? "on" : ""} onClick={() => setSoloAgotados(false)}>Todos <span>{totalCount}</span></button>
            <button type="button" role="tab" aria-selected={soloAgotados} className={soloAgotados ? "on" : ""} onClick={() => setSoloAgotados(true)}>Agotados <span className={agotadosCount ? "ag-n" : ""}>{agotadosCount}</span></button>
          </div>
        </div>

        {modoEf === "productos" && cats.length > 1 && (
          <nav className="ag-cats" aria-label="Categorías">
            <button type="button" className={!cat ? "on" : ""} onClick={() => setCat(null)}>Todas</button>
            {cats.map((c) => {
              const n = agotados.filter((p) => p.category_id === c.id).length;
              return <button type="button" key={c.id} className={cat === c.id ? "on" : ""} onClick={() => setCat(cat === c.id ? null : c.id)}>{c.name}{n > 0 && <i>{n}</i>}</button>;
            })}
          </nav>
        )}

        {err ? (
          <div className="ag-empty"><b>No pudimos cargar la carta</b><button type="button" className="ag-retry" onClick={cargar}>Reintentar</button></div>
        ) : !data ? (
          <Girando texto="Cargando tu carta…" />
        ) : modoEf === "modificadores" ? (
          !modVisibles.length ? (
            <div className="ag-empty">
              {soloAgotados && !qn ? <><b>No hay modificadores agotados</b><span>Todas las opciones están disponibles.</span></> : <><b>No encontramos modificadores</b><span>Prueba con otra búsqueda.</span></>}
            </div>
          ) : (
            <section className="ag-sec">
              <div className="ag-grid">
                {modVisibles.map((o) => {
                  const exp = modExp.has(o.key);
                  const precio = o.delta === null ? "Varios precios" : o.delta !== 0 ? `${o.delta > 0 ? "+" : ""}${clp(o.delta)}` : "Incluido";
                  return (
                    <div key={o.key} className={`ag-it ag-mod${o.soldOut ? " off" : ""}`}>
                      <span className="ag-ph"><span>{o.name.slice(0, 1)}</span></span>
                      <span className="ag-tx">
                        <b>{o.name}</b>
                        <small>{precio}{o.prods.length > 0 && <> · <button type="button" className="ag-link" aria-expanded={exp} onClick={() => toggleExp(o.key)}>{exp ? "ocultar" : `en ${o.prods.length} producto${o.prods.length > 1 ? "s" : ""}`} {exp ? "▲" : "▼"}</button></>}</small>
                        {exp && o.prods.length > 0 && <span className="ag-prods">{o.prods.map((n) => <span key={n} className="ag-chip">{n}</span>)}</span>}
                      </span>
                      <button type="button" role="switch" aria-checked={!o.soldOut} aria-label={`${o.soldOut ? "Reponer" : "Agotar"} ${o.name}`} className="ag-swbtn" onClick={() => cambiarMod(o, !o.soldOut)}>
                        {o.soldOut && <span className="ag-st">Agotado</span>}<span className="ag-tg"><span /></span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )
        ) : !grupos.length ? (
          <div className="ag-empty">
            {soloAgotados && !qn ? <><b>No hay productos agotados</b><span>Todo está disponible para vender.</span></> : <><b>No encontramos productos</b><span>Prueba con otra búsqueda o categoría.</span></>}
          </div>
        ) : grupos.map(({ c, ps }) => (
          <section key={c.id} className="ag-sec">
            <h2>{c.name}<small>{ps.length}</small></h2>
            <div className="ag-grid">
              {ps.map((p) => (
                <button type="button" role="switch" aria-checked={!p.is_sold_out} key={p.id} className={`ag-it${p.is_sold_out ? " off" : ""}`} onClick={() => cambiar(p, !p.is_sold_out)}>
                  <span className="ag-ph">{p.image_url ? <img src={p.image_url} alt="" loading="lazy" /> : <span>{p.name.slice(0, 1)}</span>}</span>
                  <span className="ag-tx"><b>{p.name}</b><small>{clp(p.price)}</small></span>
                  <span className="ag-sw">{p.is_sold_out && <span className="ag-st">Agotado</span>}<span className="ag-tg"><span /></span></span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>

      {aviso && (
        <div className="ag-toast" role="status">
          {aviso.id === ""
            ? <span>{aviso.agotado ? `No se pudo guardar «${aviso.nombre}». Inténtalo de nuevo.` : `${aviso.nombre} repuestos`}</span>
            : <><span><b>{aviso.nombre}</b> {aviso.agotado ? "quedó agotado" : "está disponible"}</span>
                <button type="button" onClick={() => {
                  if (aviso.mod) { const o = modItems.find((x) => x.key === aviso.id); if (o) cambiarMod(o, !aviso.agotado, false); }
                  else { const p = productos.find((x) => x.id === aviso.id); if (p) cambiar(p, !aviso.agotado, false); }
                  setAviso(null);
                }}>Deshacer</button></>}
        </div>
      )}
    </div>
  );
}

const CSS = `
.ag{flex:1;min-height:0;overflow-y:auto;background:var(--bg)}
.ag-wrap{max-width:1120px;margin:0 auto;padding:22px 20px 96px}
.ag-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:16px}
.ag-head h1{font-size:22px;font-weight:800;margin:0 0 4px;color:#3F3B36}
.ag-head p{margin:0;color:var(--ink-3);font-size:14px;line-height:1.45;max-width:560px}
.ag-all{flex:none;display:inline-flex;align-items:center;gap:7px;border:1px solid var(--line);background:var(--surface);color:#57534E;border-radius:999px;padding:9px 14px;font:700 13.5px var(--sans);cursor:pointer}
.ag-all:hover{background:var(--sunk)}.ag-all:disabled{opacity:.6;cursor:default}
.ag-src{display:inline-flex;gap:4px;padding:4px;margin:0 0 12px;border-radius:12px;background:rgba(87,83,78,.07);max-width:100%}
.ag-src button{display:inline-flex;align-items:center;border:0;background:none;border-radius:9px;padding:8px 16px;font:700 14px var(--sans);color:var(--ink-3);cursor:pointer;max-width:48vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ag-src button.on{background:var(--surface);color:#3F3B36;box-shadow:0 1px 3px rgba(87,83,78,.14)}
.ag-modos{display:inline-flex;gap:4px;padding:4px;margin:0 0 12px;border-radius:12px;background:rgba(87,83,78,.07)}
.ag-modos button{display:inline-flex;align-items:center;gap:7px;border:0;background:none;border-radius:9px;padding:8px 16px;font:700 14px var(--sans);color:var(--ink-3);cursor:pointer}
.ag-modos button.on{background:var(--surface);color:#3F3B36;box-shadow:0 1px 3px rgba(87,83,78,.14)}
.ag-modos i{font:700 11px var(--mono);font-style:normal;background:#FEE4E2;color:#B42318;border-radius:99px;padding:1px 7px}
.ag-bar{position:sticky;top:0;z-index:3;display:flex;gap:10px;align-items:center;padding:10px 0;margin:-10px 0 4px;background:var(--bg)}
.ag-q{flex:1;display:flex;align-items:center;gap:8px;height:44px;padding:0 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--ink-3)}
.ag-q:focus-within{border-color:var(--amber);box-shadow:0 0 0 3px var(--amber-tint)}
.ag-q input{flex:1;min-width:0;border:0;outline:0;background:none;font:500 15px var(--sans);color:var(--ink)}
.ag-q button{border:0;background:none;color:var(--ink-3);cursor:pointer;display:grid;place-items:center;padding:4px}
.ag-seg{flex:none;display:flex;padding:4px;border-radius:12px;background:rgba(87,83,78,.07)}
.ag-seg button{border:0;background:none;border-radius:9px;padding:8px 12px;font:600 13.5px var(--sans);color:var(--ink-3);cursor:pointer;display:flex;align-items:center;gap:6px}
.ag-seg button.on{background:var(--surface);color:#3F3B36;box-shadow:0 1px 3px rgba(87,83,78,.14)}
.ag-seg span{font:600 12px var(--mono);color:var(--ink-3)}
.ag-seg span.ag-n{background:#D92D20;color:#fff;border-radius:99px;padding:1px 7px}
.ag-cats{display:flex;gap:8px;overflow-x:auto;padding:6px 0 4px;margin-bottom:8px;scrollbar-width:none}
.ag-cats::-webkit-scrollbar{display:none}
.ag-cats button{flex:none;display:flex;align-items:center;gap:6px;border:1px solid var(--line);background:var(--surface);color:var(--ink-2);border-radius:999px;padding:7px 13px;font:600 13px var(--sans);cursor:pointer;white-space:nowrap}
.ag-cats button.on{border-color:#57534E;background:#57534E;color:#fff}
.ag-cats i{font:700 11px var(--mono);font-style:normal;background:#FEE4E2;color:#B42318;border-radius:99px;padding:1px 6px}
.ag-cats button.on i{background:#fff}
.ag-sec{margin-top:18px}
.ag-sec h2{display:flex;align-items:baseline;gap:8px;font-size:13px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--ink-3);margin:0 0 10px}
.ag-sec h2 small{font:500 12px var(--mono);letter-spacing:0}
.ag-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}
.ag-it{display:flex;align-items:center;gap:12px;width:100%;text-align:left;padding:10px 14px 10px 10px;border-radius:14px;border:1px solid var(--line);background:var(--surface);cursor:pointer;font-family:var(--sans);transition:background .15s,border-color .15s;-webkit-tap-highlight-color:transparent}
.ag-it:hover{border-color:var(--line-strong)}
.ag-it:active{transform:scale(.99)}
.ag-ph{flex:none;width:52px;height:52px;border-radius:10px;overflow:hidden;background:var(--sunk);display:grid;place-items:center;color:var(--ink-3);font-weight:800;font-size:18px;position:relative}
.ag-ph img{width:100%;height:100%;object-fit:cover;transition:filter .15s,opacity .15s}
.ag-tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.ag-tx b{font-size:14.5px;font-weight:700;color:#3F3B36;line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ag-tx small{font:500 13px var(--mono);color:var(--ink-3)}
.ag-sw{flex:none;display:flex;align-items:center;gap:9px}
.ag-st{font-size:12.5px;font-weight:700;color:#16794C}
.ag-tg{width:44px;height:26px;border-radius:99px;background:#22A06B;position:relative;transition:background .18s}
.ag-tg span{position:absolute;top:3px;left:21px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.2);transition:left .18s}
.ag-it.off{background:#FFF6F5;border-color:#FDD8D3}
.ag-it.off .ag-ph img{filter:grayscale(1);opacity:.55}
.ag-it.off .ag-tx b{color:#78716C}
.ag-it.off .ag-st{color:#B42318}
.ag-it.off .ag-tg{background:#D6D3D1}
.ag-it.off .ag-tg span{left:3px}
.ag-mod{cursor:default;align-items:flex-start}
.ag-mod .ag-ph{margin-top:0}
.ag-mod .ag-tx{gap:3px}
.ag-link{border:0;background:none;padding:0;margin:0;font:inherit;color:#B45309;font-weight:700;cursor:pointer;text-decoration:underline;text-underline-offset:2px}
.ag-link:hover{color:#92400E}
.ag-prods{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px}
.ag-chip{font:600 11.5px var(--sans);background:var(--sunk);color:var(--ink-2);border:1px solid var(--line);border-radius:7px;padding:2px 7px;line-height:1.3}
.ag-it.off .ag-chip{background:#fff;border-color:#FDD8D3;color:#9A3412}
.ag-swbtn{flex:none;display:flex;align-items:center;gap:9px;border:0;background:none;padding:4px 0 0;cursor:pointer;-webkit-tap-highlight-color:transparent}
.ag-sk{height:74px;border-radius:14px;background:linear-gradient(90deg,var(--sunk),#EFEDE8,var(--sunk));background-size:200% 100%;animation:agsk 1.2s infinite}
@keyframes agsk{to{background-position:-200% 0}}
.ag-empty{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;padding:56px 16px;color:var(--ink-3);font-size:14px}
.ag-empty b{font-size:16px;color:#3F3B36}
.ag-retry{margin-top:8px;border:0;background:#FEAC01;color:#fff;border-radius:999px;padding:9px 16px;font:700 14px var(--sans);cursor:pointer}
.ag-toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:50;display:flex;align-items:center;gap:14px;background:#57534E;color:#fff;border-radius:12px;padding:11px 14px 11px 16px;font:500 14px var(--sans);box-shadow:0 8px 24px rgba(87,83,78,.3);width:max-content;max-width:calc(100vw - 32px)}
.ag-toast b{font-weight:700}
.ag-toast button{border:0;background:none;color:#FFD27A;font:700 14px var(--sans);cursor:pointer;padding:2px 4px}
@media(max-width:700px){
  .ag-wrap{padding:16px 16px 96px}
  .ag-head{flex-direction:column;gap:12px}.ag-head h1{font-size:20px}
  .ag-bar{flex-direction:column;align-items:stretch}
  .ag-q{flex:none}
  .ag-toast{left:16px;right:16px;transform:none;justify-content:space-between;bottom:16px}
  .ag-seg button{flex:1;justify-content:center}
  .ag-grid{grid-template-columns:1fr;gap:8px}
}
`;

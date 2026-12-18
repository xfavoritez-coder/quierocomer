"use client";
// Inventario › Recetas (diseño nuevo, 004 «Inventario: Stock, Recetas y Preparaciones» v54 y «Inventario v55»).
// Pestañas Platos · Preparaciones · Por revisar; editor de la receta del plato, de la preparación y «Producir».
// Datos: /api/panel/bodega/recetas (tablas de la migración 07). Sin la migración responde 409
// «falta-migracion» y aquí se muestra un aviso amable. Costos con src/lib/bodega/recetas.ts.
// El descuento automático por venta todavía no está conectado: la franja lo dice («apagado»).
// Dirección: ?pestana=preparaciones|por-revisar &plato=<id> &preparacion=<id>|nueva &producir=<id>
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, ImagePlus, Loader2, Minus, Plus, Search, X } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, Btn, Empty, PageHead, Panel, Toast, V2Styles, fmt, qty } from "@/components/v2/ui";
import { UNIDAD_LABEL } from "@/lib/bodega/labels";
import CargaQC from "@/components/v2/CargaQC";
import {
  DIAS_PRECIO_VIEJO, IVA, META_MARGEN, convertir, crearCalculadora, lineaPorDefecto, lineaPorDefectoInsumo, unidadesParaInsumo, margen, porcionesPosibles, tonoMargen,
  type LineaCalc, type PrepCalc,
} from "@/lib/bodega/recetas";

type Ins = {
  id: string; nombre: string; categoria: string; familia: string | null; unidadBase: string; activo: boolean;
  ultimoPrecio: number | null; rendimiento: number | null; precioConRendimiento: number | null;
  stockActual: number; fotoUrl: string | null; fechaPrecio: string | null;
  contenidoPorUnidad?: number | null; unidadContenido?: string | null;
};
type Tipo = "ingrediente" | "envase";
type Linea = { insumoId: string; cantidad: number; unidad: string; tipo: Tipo };
type Mod = { optionId: string; insumoId: string; cantidad: number; unidad: string };
type Modo = "receta" | "tal_cual" | "no_descontar" | "combo";
type ParteCombo = { dishId: string; cantidad: number };
type Receta = { dishId: string; modo: Modo; insumoId: string | null; costoEstimado: number | null; lineas: Linea[]; modificadores: Mod[] };
type Prep = { id: string; insumoId: string; rinde: number; lineas: Linea[] };
type Plato = { id: string; nombre: string; precio: number; foto: string | null; activo: boolean; categoriaId: string; categoria: string; catPos: number; pos: number; opciones: { id: string; nombre: string; precioExtra: number }[] };
type Data = { platos: Plato[]; recetas: Receta[]; combos?: Record<string, ParteCombo[]>; preparaciones: Prep[]; insumos: Ins[]; descuentoActivo: boolean };
type Pestana = "platos" | "preparaciones" | "por-revisar";
type Calc = ReturnType<typeof crearCalculadora>;

const u = (x: string) => UNIDAD_LABEL[x] || x.toLowerCase();
const COLS = ["#F6E7CF", "#E3EFDF", "#F3E1DA", "#E4E9F2", "#EFE6F2", "#E8EEE0", "#F4EBD8"];
const col = (s: string) => COLS[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % COLS.length];
// «0,5» y «1.500» (es-CL); «0.5» también se lee como decimal.
const num = (s: string) => {
  const t = String(s).trim().replace(/\s/g, "");
  if (t.includes(",")) return Number(t.replace(/\./g, "").replace(",", "."));
  if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ""));
  return Number(t);
};
const fq = (q: number, un: string) => `${qty(q)} ${u(un)}`;
const plural = (n: number, s: string, p = s + "s") => `${n} ${n === 1 ? s : p}`;
const UNID_PREP: [string, string][] = [["LT", "Litros"], ["KG", "Kilos"], ["UN", "Unidades"], ["GR", "Gramos"], ["ML", "Mililitros"]];
// Suma física de ingredientes para compararla con el rendimiento (merma por evaporación).
// Asumimos 1 g = 1 ml (masa ≈ volumen) para poder sumar sólidos y líquidos juntos; las
// unidades discretas (un, docena) no se mezclan con peso/volumen.
const PESOVOL: Record<string, number> = { GR: 1, ML: 1, KG: 1000, LT: 1000 };
const enMedida = (cant: number, de: string, a: string): number | null =>
  de in PESOVOL && a in PESOVOL ? (cant * PESOVOL[de]) / PESOVOL[a] : convertir(cant, de, a);
const esEnvase = (i: Ins) => /envase|desechable/i.test(i.familia || "") || i.categoria === "DESECHABLE";
const tienePres = (i?: { contenidoPorUnidad?: number | null; unidadContenido?: string | null } | null) => !!(i && i.contenidoPorUnidad && i.contenidoPorUnidad > 0 && i.unidadContenido);
const sinTildes = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const FALTA_MIG = "Recetas todavía no está activada en tu cuenta. Tu stock, compras y mermas siguen funcionando igual.";

// ── Dirección: cada pestaña y cada panel tiene su URL (pushState + popstate) ──
function useUrl() {
  const [sp, setSp] = useState<URLSearchParams>(() => new URLSearchParams());
  useEffect(() => {
    const read = () => {
      const s = new URLSearchParams(window.location.search);
      // Direcciones viejas (v54): ?ver=sin-receta|bajo-meta → pestaña «Por revisar».
      if (s.get("ver") === "sin-receta" || s.get("ver") === "bajo-meta") {
        s.delete("ver"); s.set("pestana", "por-revisar");
        window.history.replaceState(null, "", window.location.pathname + "?" + s.toString());
      }
      setSp(s);
    };
    read(); window.addEventListener("popstate", read); return () => window.removeEventListener("popstate", read);
  }, []);
  const go = useCallback((patch: Record<string, string | null>) => {
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(patch)) { if (v) url.searchParams.set(k, v); else url.searchParams.delete(k); }
    window.history.pushState(null, "", url.pathname + url.search);
    setSp(new URLSearchParams(url.search));
  }, []);
  return [sp, go] as const;
}

function Thumb({ name, foto, prep, size = 40 }: { name: string; foto?: string | null; prep?: boolean; size?: number }) {
  return (
    <span className={`rc2-th${prep ? " is-prep" : ""}${size < 32 ? " is-sm" : ""}`} style={{ width: size, height: size, background: foto ? undefined : col(name) }}>
      {foto && <img src={foto} alt="" />}
    </span>
  );
}
// Muestra el costo como % del precio (100 − margen); el color sigue reflejando la salud del margen (verde = buen margen).
const MgPill = ({ m }: { m: number }) => <span className={`rc2-mg is-${tonoMargen(m)}`}>{100 - m}%</span>;

export default function RecetasV2() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [sp, go] = useUrl();
  const pestana = (["preparaciones", "por-revisar"].includes(sp.get("pestana") || "") ? sp.get("pestana") : "platos") as Pestana;
  const platoSel = sp.get("plato"), prepSel = sp.get("preparacion"), prodSel = sp.get("producir");
  const [data, setData] = useState<Data | null>(null);
  const [estado, setEstado] = useState<"cargando" | "ok" | "falta-migracion" | "error">("cargando");
  const [toast, setToast] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2800); };

  const load = useCallback(async () => {
    if (!restaurantId) return;
    try {
      const r = await fetch(`/api/panel/bodega/recetas?restaurantId=${restaurantId}`);
      const d = await r.json().catch(() => ({}));
      if (r.status === 409 && d?.error === "falta-migracion") { setEstado("falta-migracion"); return; }
      if (!r.ok || !Array.isArray(d?.platos)) { setEstado("error"); return; }
      setData(d); setEstado("ok");
    } catch { setEstado("error"); }
  }, [restaurantId]);
  useEffect(() => { load(); }, [load]);

  const insumos = data?.insumos || [];
  const preps = data?.preparaciones || [];
  const insById = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);
  const prepByIns = useMemo(() => new Map(preps.map((p) => [p.insumoId, p])), [preps]);
  const calc = useMemo(() => crearCalculadora(insumos, preps as PrepCalc[]), [insumos, preps]);
  const recByDish = useMemo(() => new Map((data?.recetas || []).map((r) => [r.dishId, r])), [data]);

  // Costo de un plato según cómo descuenta (un combo suma el costo de sus platos).
  const costoDe = useCallback((dishId: string, prof = 0): { costo: number | null; sinPrecio: boolean } => {
    const r = recByDish.get(dishId);
    if (!r) return { costo: null, sinPrecio: false };
    if (r.modo === "receta") {
      const ing = r.lineas.filter((l) => l.tipo !== "envase");
      if (ing.length) { const c = calc.costoLineas(ing); return { costo: c.valor, sinPrecio: c.sinPrecio }; }
    } else if (r.modo === "tal_cual" && r.insumoId) {
      const c = calc.costoUnit(r.insumoId); return { costo: c.sinPrecio ? null : c.valor, sinPrecio: c.sinPrecio };
    } else if (r.modo === "no_descontar" && r.costoEstimado != null) return { costo: r.costoEstimado, sinPrecio: false };
    else if (r.modo === "combo" && prof === 0) {
      const partes = data?.combos?.[dishId] || [];
      let t = 0, alguno = false, sinPrecio = false;
      for (const x of partes) { const c = costoDe(x.dishId, 1); if (c.costo != null) { t += c.costo * x.cantidad; alguno = true; } else sinPrecio = true; if (c.sinPrecio) sinPrecio = true; }
      return { costo: alguno ? t : null, sinPrecio };
    }
    return { costo: null, sinPrecio: false };
  }, [recByDish, calc, data]);
  // Costo y margen de cada plato según cómo descuenta.
  const resumen = useCallback((p: Plato) => {
    const r = recByDish.get(p.id);
    if (!r) return { r, costo: null as number | null, m: null as number | null, sinPrecio: false };
    const { costo, sinPrecio } = costoDe(p.id);
    return { r, costo, m: costo != null ? margen(p.precio, costo) : null, sinPrecio };
  }, [recByDish, costoDe]);

  const platos = data?.platos || [];
  const t = sinTildes(busca.trim());
  const calza = (...xs: (string | null | undefined)[]) => !t || xs.some((x) => x && sinTildes(x).includes(t));
  const grupos = useMemo(() => {
    const g: { id: string; nombre: string; items: Plato[] }[] = [];
    for (const p of platos) { if (!calza(p.nombre, p.categoria)) continue; const last = g[g.length - 1]; if (last && last.id === p.categoriaId) last.items.push(p); else g.push({ id: p.categoriaId, nombre: p.categoria, items: [p] }); }
    return g;
  }, [platos, t]); // eslint-disable-line react-hooks/exhaustive-deps

  // «Por revisar» (v55): insumo sin precio, precio viejo, plato sin receta, margen bajo la meta.
  const revisar = useMemo(() => {
    const L: { tipo: "Insumo" | "Plato"; id: string; nombre: string; msg: string }[] = [];
    if (!data) return L;
    const usoDe = new Map<string, string[]>();
    const add = (id: string, n: string) => { const a = usoDe.get(id) || []; if (!a.includes(n)) a.push(n); usoDe.set(id, a); };
    for (const p of platos) { const r = recByDish.get(p.id); if (!r) continue;
      if (r.modo === "tal_cual" && r.insumoId) add(r.insumoId, p.nombre);
      if (r.modo === "receta") r.lineas.forEach((l) => add(l.insumoId, p.nombre)); }
    for (const pr of preps) pr.lineas.forEach((l) => add(l.insumoId, insById.get(pr.insumoId)?.nombre || "una preparación"));
    for (const [id, quien] of usoDe) {
      const i = insById.get(id);
      if (!i || prepByIns.has(id)) continue;
      if (calc.costoUnit(id).sinPrecio) L.push({ tipo: "Insumo", id, nombre: i.nombre, msg: `No tiene precio. ${quien.slice(0, 3).join(", ")} ${quien.length > 1 ? "muestran" : "muestra"} un costo más bajo de lo real.` });
      else if (i.fechaPrecio) {
        const dias = Math.floor((Date.now() - new Date(i.fechaPrecio).getTime()) / 864e5);
        if (dias > DIAS_PRECIO_VIEJO) L.push({ tipo: "Insumo", id, nombre: i.nombre, msg: `El último precio es de hace ${dias} días. Revisa si subió.` });
      }
    }
    for (const p of platos) {
      if (!p.activo) continue;
      const s = resumen(p);
      if (!s.r) L.push({ tipo: "Plato", id: p.id, nombre: p.nombre, msg: "Sin receta: sus ventas no bajan el stock." });
      else if (s.m != null && s.m < META_MARGEN && s.r.modo !== "no_descontar") L.push({ tipo: "Plato", id: p.id, nombre: p.nombre, msg: `Margen ${s.m}%, bajo tu meta de ${META_MARGEN}%.` });
    }
    return L;
  }, [data, platos, preps, recByDish, insById, prepByIns, calc, resumen]);

  const platoAbierto = platoSel ? platos.find((p) => p.id === platoSel) || null : null;
  const prepAbierta = prepSel && prepSel !== "nueva" ? preps.find((p) => p.id === prepSel) || null : null;
  const prepProducir = prodSel ? preps.find((p) => p.id === prodSel) || null : null;
  const cerrar = () => go({ plato: null, preparacion: null, producir: null });

  const tabs: [Pestana, string, number][] = [["platos", "Platos", platos.length], ["preparaciones", "Preparaciones", preps.length], ["por-revisar", "Por revisar", revisar.length]];

  return (
    <div className="q rc2">
      <V2Styles />
      <PageHead title="Recetas" lead="Lo que lleva cada plato. Al enviarlo a cocina, se descuenta solo de tu bodega."
        actions={pestana === "preparaciones" && estado === "ok" ? <Btn kind="pri" className="rc2-sm" onClick={() => go({ preparacion: "nueva", plato: null, producir: null })}><Plus />Nueva preparación</Btn> : undefined} />

      {estado === "cargando" ? <CargaQC enPagina />
        : estado === "falta-migracion" ? <Box><Empty title="Recetas viene en camino" text={FALTA_MIG} action={<Btn onClick={() => (window.location.href = "/panel/bodega")}>Ir a Stock</Btn>} /></Box>
        : estado === "error" || !data ? <Box><Empty title="No pudimos cargar las recetas" text="Revisa tu conexión e inténtalo de nuevo." action={<Btn onClick={load}>Reintentar</Btn>} /></Box>
        : (<>
          <div className={`rc2-stat${data.descuentoActivo ? "" : " is-off"}`}><i />
            {data.descuentoActivo
              ? <span><b>Descuento automático activado.</b> <span className="rc2-d">Se descuenta al enviar a cocina; los pedidos online, al aceptarlos.</span></span>
              : <span><b>Descuento automático apagado.</b> Las ventas no bajan el stock. Actívalo en Configurar.</span>}
            <a className="rc2-lnk" href="/panel/bodega/configuracion#descuento-venta">Configurar</a>
          </div>

          <div className="rc2-tabs" role="tablist">
            {tabs.map(([k, l, n]) => (
              <button key={k} role="tab" aria-selected={pestana === k} className={pestana === k ? "is-on" : ""} onClick={() => go({ pestana: k === "platos" ? null : k })}>
                {l} <span className={`rc2-cn${k === "por-revisar" && n ? " is-al" : ""}`}>{n}</span>
              </button>
            ))}
          </div>

          {(pestana === "platos" ? platos.length > 0 : pestana === "preparaciones" ? preps.length > 0 : revisar.length > 0) && (
            <label className="rc2-srch"><Search /><input value={busca} onChange={(e) => setBusca(e.target.value)}
              placeholder={pestana === "platos" ? "Buscar plato o categoría…" : pestana === "preparaciones" ? "Buscar preparación…" : "Buscar…"} aria-label="Buscar" />
              {busca && <button type="button" aria-label="Borrar búsqueda" onClick={() => setBusca("")}><X /></button>}</label>
          )}
          {busca.trim() && (pestana === "platos" ? !grupos.length : pestana === "preparaciones" ? !preps.some((p) => calza(insById.get(p.insumoId)?.nombre)) : revisar.length > 0 && !revisar.some((x) => calza(x.nombre))) && (
            <div className="rc2-list rc2-ok"><b>Sin resultados para «{busca.trim()}»</b><small>Prueba con otra palabra.</small></div>
          )}

          {pestana === "platos" && (!platos.length
            ? <Box><Empty title="Aún no hay platos" text="Agrega tus productos en Mi carta y aquí les pones su receta." action={<Btn onClick={() => (window.location.href = "/panel/menus")}>Ir a Mi carta</Btn>} /></Box>
            : <>
              {grupos.map((g) => (
                <div key={g.id}>
                  <div className="rc2-gh">{g.nombre} <small>{g.items.length}</small></div>
                  <div className="rc2-list">
                    {g.items.map((p) => {
                      const s = resumen(p), r = s.r;
                      const nIng = r ? r.lineas.filter((l) => l.tipo !== "envase").length : 0;
                      const nMod = r ? new Set(r.modificadores.map((m) => m.optionId)).size : 0;
                      const sub = !r ? <em className="rc2-iv">Sin receta · no descuenta</em>
                        : r.modo === "no_descontar" ? "No descuenta de bodega"
                        : r.modo === "tal_cual" ? `Reventa · ${r.insumoId ? insById.get(r.insumoId)?.nombre || "—" : "elige el insumo"}`
                        : r.modo === "combo" ? `Combo · ${(data?.combos?.[p.id] || []).map((x) => (x.cantidad !== 1 ? `${qty(x.cantidad)} ` : "") + (platos.find((y) => y.id === x.dishId)?.nombre || "—")).join(" + ") || "elige los platos"}`
                        : nIng ? plural(nIng, "ingrediente") + (nMod ? ` · ${nMod} con modificadores` : "") : <em className="rc2-iv">Sin ingredientes · no descuenta</em>;
                      return (
                        <button key={p.id} className="rc2-row" onClick={() => go({ plato: p.id, preparacion: null, producir: null })}>
                          <Thumb name={p.nombre} foto={p.foto} />
                          <span className="rc2-nm"><b>{p.nombre}</b><small>{sub}</small></span>
                          <span className="rc2-cst">{s.costo != null && <><small>Costo</small><b>{fmt(s.costo)}</b></>}</span>
                          <span className="rc2-mgc">{s.m != null ? <MgPill m={s.m} /> : !r ? <span className="rc2-lnk">Agregar</span> : null}</span>
                          <ChevronRight className="rc2-chev" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <p className="rc2-hint">Costo como % del precio sin IVA, con el último precio de compra de cada insumo (y lo que se aprovecha de él). Tu meta: {100 - META_MARGEN}%.</p>
            </>)}

          {pestana === "preparaciones" && (!preps.length
            ? <Box><Empty title="Aún no hay preparaciones" text="Una salsa, unos garbanzos cocidos: lo que haces por lote y usas en varios platos."
                action={<Btn kind="pri" onClick={() => go({ preparacion: "nueva" })}><Plus />Nueva preparación</Btn>} /></Box>
            : <>
              <div className="rc2-list" hidden={!!t && !preps.some((p) => calza(insById.get(p.insumoId)?.nombre))}>
                {preps.map((p) => {
                  const i = insById.get(p.insumoId);
                  if (!i || !calza(i.nombre)) return null;
                  const anid = p.lineas.some((l) => prepByIns.has(l.insumoId));
                  const c = calc.costoUnit(p.insumoId);
                  return (
                    <div key={p.id} className="rc2-row rc2-prow" role="button" tabIndex={0} onClick={() => go({ preparacion: p.id, plato: null, producir: null })}
                      onKeyDown={(e) => { if (e.key === "Enter") go({ preparacion: p.id }); }}>
                      <Thumb name={i.nombre} foto={i.fotoUrl} prep />
                      <span className="rc2-nm"><b>{i.nombre}</b><small>Rinde {fq(p.rinde, i.unidadBase)} por lote · {plural(p.lineas.length, "ingrediente")}{anid && <> · <em className="rc2-iv">usa otra preparación</em></>}</small></span>
                      <span className="rc2-cst is-hay"><small>Hay</small><b className={i.stockActual < 0 ? "rc2-dn" : ""}>{fq(i.stockActual, i.unidadBase)}</b></span>
                      <span className="rc2-cst rc2-d"><small>Costo</small><b>{c.sinPrecio ? "—" : `${fmt(c.valor)}/${u(i.unidadBase)}`}</b></span>
                      <Btn className="rc2-sm" onClick={(e) => { e.stopPropagation(); go({ producir: p.id, preparacion: null, plato: null }); }}>Producir</Btn>
                    </div>
                  );
                })}
              </div>
              <p className="rc2-hint">Una preparación se hace por lote (una olla, una bandeja). Puede llevar otra preparación: el hummus usa garbanzos cocidos y salsa tahini. Si cambia el precio de un insumo, se actualizan todas las que lo usan.</p>
            </>)}

          {pestana === "por-revisar" && (revisar.length
            ? <>
              <div className="rc2-list" hidden={!revisar.some((x) => calza(x.nombre))}>
                {revisar.filter((x) => calza(x.nombre)).map((x) => (
                  <button key={x.tipo + x.id} className="rc2-row" onClick={() => x.tipo === "Plato" ? go({ plato: x.id }) : (window.location.href = `/panel/bodega?insumo=${x.id}`)}>
                    <span className={`rc2-tag${x.tipo === "Plato" ? " is-plato" : ""}`}>{x.tipo}</span>
                    <span className="rc2-nm"><b>{x.nombre}</b><small>{x.msg}</small></span>
                    <ChevronRight className="rc2-chev" />
                  </button>
                ))}
              </div>
              <p className="rc2-hint">Se limpia solo: cuando el insumo tiene precio, el plato tiene receta o el margen vuelve a la meta.</p>
            </>
            : <div className="rc2-list rc2-ok"><b>Todo en orden</b><small>No hay insumos sin precio, precios viejos ni platos sin receta.</small></div>)}
        </>)}

      {estado === "ok" && data && restaurantId && platoAbierto && (
        <PanelPlato key={platoAbierto.id} restaurantId={restaurantId} plato={platoAbierto} receta={recByDish.get(platoAbierto.id) || null}
          insumos={insumos} prepByIns={prepByIns} calc={calc} onClose={cerrar}
          platos={platos} partes={data.combos?.[platoAbierto.id] || []} recByDish={recByDish} costoDe={costoDe}
          onSaved={(t) => { say(t); cerrar(); load(); }} />
      )}
      {estado === "ok" && data && restaurantId && (prepSel === "nueva" || prepAbierta) && (
        <PanelPrep key={prepSel || ""} restaurantId={restaurantId} prep={prepAbierta} preps={preps} insumos={insumos} platos={platos} recetas={data.recetas}
          prepByIns={prepByIns} onClose={cerrar} onProducir={(id) => go({ producir: id, preparacion: null })}
          onSaved={(t) => { say(t); cerrar(); load(); }} />
      )}
      {estado === "ok" && data && restaurantId && prepProducir && (
        <PanelProducir key={prepProducir.id} restaurantId={restaurantId} prep={prepProducir} insById={insById} onClose={cerrar}
          onSaved={(t) => { say(t); cerrar(); load(); }} />
      )}
      <Toast text={toast} />
      <RecetasStyles />
    </div>
  );
}

// ── Tabla de líneas con buscador (v55) ──
type Borrador = { insumoId: string; cant: string; unidad: string };

function Lineas({ lineas, setLineas, insById, prepByIns, calc, pie, envase }: {
  lineas: Borrador[]; setLineas: (l: Borrador[]) => void; insById: Map<string, Ins>; prepByIns: Map<string, Prep>; calc: Calc; pie: string; envase?: boolean;
}) {
  if (!lineas.length) return null;
  const total = lineas.reduce((s, l) => s + (calc.costoLinea({ insumoId: l.insumoId, cantidad: num(l.cant) || 0, unidad: l.unidad }) || 0), 0);
  return (
    <>
      <div className="rc2-lh"><span /><span>{envase ? "Envase" : "Insumo o preparación"}</span><span>Cantidad</span><span>Subtotal</span><span /></div>
      {lineas.map((l, j) => {
        const i = insById.get(l.insumoId);
        if (!i) return null;
        const cu = calc.costoUnit(l.insumoId), es = prepByIns.has(l.insumoId);
        const sub = calc.costoLinea({ insumoId: l.insumoId, cantidad: num(l.cant) || 0, unidad: l.unidad });
        return (
          <div key={l.insumoId} className="rc2-ln">
            <Thumb name={i.nombre} foto={i.fotoUrl} prep={es} size={28} />
            <span className="rc2-lnm"><b>{i.nombre}</b><small>{es && <><span className="rc2-pk">Preparación</span> · </>}{cu.sinPrecio ? <span className="rc2-dn">sin precio</span> : `${fmt(cu.valor)}/${u(i.unidadBase)}`}</small></span>
            <label className="rc2-q"><input inputMode="decimal" value={l.cant} aria-label={`Cantidad de ${i.nombre}`}
              onChange={(e) => setLineas(lineas.map((x, k) => (k === j ? { ...x, cant: e.target.value } : x)))} />
              {tienePres(i)
                ? <select className="rc2-uin" aria-label={`Unidad de ${i.nombre}`} value={l.unidad} onChange={(e) => setLineas(lineas.map((x, k) => (k === j ? { ...x, unidad: e.target.value } : x)))}>{unidadesParaInsumo(i).map((x) => <option key={x} value={x}>{u(x)}</option>)}</select>
                : <span>{u(l.unidad)}</span>}</label>
            <span className="rc2-sub">{sub == null ? "—" : fmt(sub)}</span>
            <button type="button" className="rc2-x" aria-label={`Quitar ${i.nombre}`} onClick={() => setLineas(lineas.filter((_, k) => k !== j))}>✕</button>
          </div>
        );
      })}
      <div className="rc2-tot"><span>{pie}</span><b>{fmt(total)}</b></div>
    </>
  );
}

function Buscador({ placeholder, opciones, insById, prepByIns, calc, onPick }: {
  placeholder: string; opciones: Ins[]; insById: Map<string, Ins>; prepByIns: Map<string, Prep>; calc: Calc; onPick: (i: Ins) => void;
}) {
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setQ(""); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, []);
  // En celular, al escribir sube el buscador al borde superior para que las sugerencias no queden bajo el teclado ni el pie del modal.
  const subir = () => {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    setTimeout(() => ref.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 280);
  };
  const t = q.trim().toLowerCase();
  const res = t ? opciones.filter((i) => i.nombre.toLowerCase().includes(t)).slice(0, 6) : [];
  void insById;
  return (
    <div className="rc2-pkr" ref={ref}>
      <label className="rc2-srch"><Search /><input value={q} onChange={(e) => { if (!q && e.target.value) subir(); setQ(e.target.value); }} onFocus={subir} placeholder={placeholder} autoComplete="off" aria-label={placeholder} /></label>
      {t && (
        <div className="rc2-pl">
          {res.length ? res.map((i) => {
            const es = prepByIns.has(i.id), c = calc.costoUnit(i.id);
            return (
              <button type="button" key={i.id} className="rc2-po" onClick={() => { onPick(i); setQ(""); }}>
                <Thumb name={i.nombre} foto={i.fotoUrl} prep={es} size={24} />
                <b>{i.nombre}</b>
                <span className={`rc2-tag${es ? " is-plato" : ""}`}>{es ? "Preparación" : "Insumo"}</span>
                <small>{c.sinPrecio ? "sin precio" : `${fmt(c.valor)}/${u(i.unidadBase)}`}</small>
              </button>
            );
          }) : <small className="rc2-none">No está en tu bodega. <a className="rc2-lnk" href="/panel/bodega?insumo=nuevo">Crear «{q.trim()}» en Stock</a></small>}
        </div>
      )}
    </div>
  );
}

// Buscador de platos para armar un combo (en vez de una lista desplegable larga).
// Busca sin tildes por nombre o categoría; Enter agrega el primero y el foco queda para buscar el siguiente.
function BuscaPlato({ opciones, recByDish, onPick }: { opciones: Plato[]; recByDish: Map<string, Receta>; onPick: (p: Plato) => void }) {
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const inp = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setQ(""); };
    document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h);
  }, []);
  const subir = () => {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    setTimeout(() => ref.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 280);
  };
  const t = sinTildes(q.trim());
  const res = t
    ? opciones.filter((x) => sinTildes(x.nombre).includes(t) || sinTildes(x.categoria || "").includes(t))
        .sort((a, b) => Number(!sinTildes(a.nombre).startsWith(t)) - Number(!sinTildes(b.nombre).startsWith(t))).slice(0, 8)
    : [];
  const elegir = (x: Plato) => { onPick(x); setQ(""); inp.current?.focus(); };
  return (
    <div className="rc2-pkr" ref={ref}>
      <label className="rc2-srch"><Search /><input ref={inp} value={q} placeholder="Buscar plato para agregar…" autoComplete="off" aria-label="Buscar plato para agregar al combo"
        onChange={(e) => { if (!q && e.target.value) subir(); setQ(e.target.value); }} onFocus={subir}
        onKeyDown={(e) => { if (e.key === "Enter" && res[0]) { e.preventDefault(); elegir(res[0]); } else if (e.key === "Escape") setQ(""); }} /></label>
      {t && (
        <div className="rc2-pl">
          {res.length ? res.map((x) => (
            <button type="button" key={x.id} className="rc2-po" onClick={() => elegir(x)}>
              <Thumb name={x.nombre} foto={x.foto} size={24} />
              <b>{x.nombre}</b>
              {!recByDish.get(x.id) && <span className="rc2-tag">Sin receta</span>}
              <small>{fmt(x.precio)}</small>
            </button>
          )) : <small className="rc2-none">No hay platos con «{q.trim()}» en tu carta.</small>}
        </div>
      )}
    </div>
  );
}

const aBorr = (ls: Linea[], tipo: Tipo): Borrador[] => ls.filter((l) => (l.tipo || "ingrediente") === tipo).map((l) => ({ insumoId: l.insumoId, cant: qty(l.cantidad), unidad: l.unidad }));
const deBorr = (ls: Borrador[], tipo: Tipo): Linea[] => ls.map((l) => ({ insumoId: l.insumoId, cantidad: num(l.cant), unidad: l.unidad, tipo })).filter((l) => l.cantidad > 0);
const nuevaLinea = (i: Ins): Borrador => { const d = lineaPorDefectoInsumo(i); return { insumoId: i.id, cant: qty(d.cantidad), unidad: d.unidad }; };

// ── Panel: receta del plato ──
function PanelPlato({ restaurantId, plato, receta, insumos, prepByIns, calc, onClose, onSaved, platos, partes: partes0, recByDish, costoDe }: {
  restaurantId: string; plato: Plato; receta: Receta | null; insumos: Ins[]; prepByIns: Map<string, Prep>; calc: Calc;
  platos: Plato[]; partes: ParteCombo[]; recByDish: Map<string, Receta>; costoDe: (dishId: string) => { costo: number | null; sinPrecio: boolean };
  onClose: () => void; onSaved: (t: string) => void;
}) {
  const insById = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);
  const [modo, setModo] = useState<Modo>(receta?.modo || "receta");
  const [ing, setIng] = useState<Borrador[]>(aBorr(receta?.lineas || [], "ingrediente"));
  const [env, setEnv] = useState<Borrador[]>(aBorr(receta?.lineas || [], "envase"));
  const [mods, setMods] = useState<Mod[]>(receta?.modificadores || []);
  const [talCual, setTalCual] = useState(receta?.insumoId || "");
  const [costoEst, setCostoEst] = useState(receta?.costoEstimado != null ? String(Math.round(receta.costoEstimado)) : "");
  const [nuevoMod, setNuevoMod] = useState<{ optionId: string; insumoId: string; cant: string } | null>(null);
  const [partes, setPartes] = useState<{ dishId: string; cant: string }[]>(partes0.map((x) => ({ dishId: x.dishId, cant: qty(x.cantidad) })));
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);

  const activos = insumos.filter((i) => i.activo);
  // Combo: platos que lo componen (no el mismo ni otro combo).
  const partesL = partes.map((x) => ({ dishId: x.dishId, cantidad: num(x.cant) })).filter((x) => x.cantidad > 0);
  const elegibles = platos.filter((x) => x.id !== plato.id && recByDish.get(x.id)?.modo !== "combo" && !partes.some((y) => y.dishId === x.id));
  const cCombo = partesL.reduce((a, x) => { const k = costoDe(x.dishId); return { t: a.t + (k.costo || 0) * x.cantidad, n: a.n + (k.costo != null ? 1 : 0), falta: a.falta || k.costo == null || k.sinPrecio }; }, { t: 0, n: 0, falta: false });
  const envases = activos.filter(esEnvase);
  const ingL = deBorr(ing, "ingrediente");
  const c = calc.costoLineas(ingL);
  const neto = plato.precio / IVA;
  const costo = modo === "receta" ? (ingL.length ? c.valor : null)
    : modo === "tal_cual" ? (talCual && !calc.costoUnit(talCual).sinPrecio ? calc.costoUnit(talCual).valor : null)
    : modo === "combo" ? (cCombo.n ? cCombo.t : null) : null;
  const m = costo != null ? margen(plato.precio, costo) : null;
  const cEnv = calc.costoLineas(deBorr(env, "envase")).valor;
  const mLlevar = costo != null && env.length ? margen(plato.precio, costo + cEnv) : null;
  const can = modo === "receta" && ingL.length ? porcionesPosibles(ingL, (id) => { const i = insById.get(id); return i ? { stock: i.stockActual, unidadBase: i.unidadBase, contenidoPorUnidad: i.contenidoPorUnidad, unidadContenido: i.unidadContenido } : null; }) : null;
  const opcion = (id: string) => plato.opciones.find((o) => o.id === id)?.nombre || "Opción";
  const tc = talCual ? insById.get(talCual) : null;

  const guardar = async () => {
    setSaving(true); setErr("");
    const r = await fetch(`/api/panel/bodega/recetas/${plato.id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId, modo, insumoId: modo === "tal_cual" ? talCual || null : null, costoEstimado: costoEst ? num(costoEst) : null,
        lineas: [...ingL, ...deBorr(env, "envase")], modificadores: mods, platos: modo === "combo" ? partesL : undefined }),
    }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    setSaving(false);
    if (!r || !r.ok) { setErr(d?.error === "falta-migracion" ? FALTA_MIG : d?.error || "No se pudo guardar"); return; }
    onSaved("Receta guardada");
  };

  const modsSec = (
        <div className="rc2-sec">
          <h4>Con modificadores</h4>
          {!mods.length && !nuevoMod && <small className="rc2-ph rc2-ph0">Si una opción cambia lo que lleva (tamaño grande, proteína extra), agrégala aquí.</small>}
          {/* Una opción puede cambiar varios insumos: se agrupan por opción y el costo
              suma todos sus insumos (base + cada +/−), con el % sobre el precio de la opción. */}
          {Array.from(mods.reduce((map, x, j) => {
            const arr = map.get(x.optionId) || [];
            arr.push({ x, j });
            map.set(x.optionId, arr);
            return map;
          }, new Map<string, { x: Mod; j: number }[]>()).entries()).map(([optionId, items]) => {
            const precioExtra = plato.opciones.find((o) => o.id === optionId)?.precioExtra || 0;
            let delta = 0, algun = false;
            for (const { x } of items) {
              const cl = calc.costoLinea({ insumoId: x.insumoId, cantidad: Math.abs(x.cantidad), unidad: x.unidad });
              if (cl != null) { delta += x.cantidad < 0 ? -cl : cl; algun = true; }
            }
            const totalMod = costo != null && algun ? costo + delta : null;
            const mMod = totalMod != null ? margen(plato.precio + precioExtra, totalMod) : null;
            return (
              <div key={optionId} className="rc2-mblk">
                {items.map(({ x, j }, idx) => {
                  const i = insById.get(x.insumoId);
                  const cl = calc.costoLinea({ insumoId: x.insumoId, cantidad: Math.abs(x.cantidad), unidad: x.unidad });
                  const s = x.cantidad < 0 ? "−" : "+";
                  return (
                    <div key={x.optionId + x.insumoId} className="rc2-r2 rc2-r2nb">
                      <span>{idx === 0 ? <b>{opcion(optionId)}</b> : <small className="rc2-mut">y además</small>}</span>
                      <small>{s}{fq(Math.abs(x.cantidad), x.unidad)} {i?.nombre || ""}{cl != null && <> · <span className="rc2-mono">{s}{fmt(cl)}</span></>}</small>
                      <button type="button" className="rc2-x" aria-label="Quitar" onClick={() => setMods(mods.filter((_, k) => k !== j))}>✕</button>
                    </div>
                  );
                })}
                {totalMod != null && (
                  <div className="rc2-pmg rc2-msum">
                    <span>Costo con esta opción{precioExtra ? <> · cobras {precioExtra > 0 ? "+" : ""}{fmt(precioExtra)}</> : ""}</span>
                    <span className="rc2-msumr"><b className="rc2-mono">{fmt(totalMod)}</b>{mMod != null && <MgPill m={mMod} />}</span>
                  </div>
                )}
              </div>
            );
          })}
          {nuevoMod ? (() => {
            const i = insById.get(nuevoMod.insumoId);
            const un = i ? lineaPorDefectoInsumo(i).unidad : "UN";
            const n = num(nuevoMod.cant);
            return (
              <div className="rc2-nmod">
                <select value={nuevoMod.optionId} onChange={(e) => setNuevoMod({ ...nuevoMod, optionId: e.target.value })} aria-label="Opción">
                  <option value="">Elige la opción</option>{plato.opciones.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
                </select>
                <select value={nuevoMod.insumoId} onChange={(e) => setNuevoMod({ ...nuevoMod, insumoId: e.target.value })} aria-label="Insumo">
                  <option value="">Elige el insumo</option>{activos.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
                </select>
                <label className="rc2-q"><input inputMode="decimal" value={nuevoMod.cant} placeholder="+60 o −1" aria-label="Cantidad" onChange={(e) => setNuevoMod({ ...nuevoMod, cant: e.target.value })} /><span>{u(un)}</span></label>
                <div className="rc2-acts">
                  <Btn className="rc2-sm" onClick={() => setNuevoMod(null)}>Cancelar</Btn>
                  <Btn kind="pri" className="rc2-sm" disabled={!nuevoMod.optionId || !nuevoMod.insumoId || !n}
                    onClick={() => { setMods([...mods.filter((x) => !(x.optionId === nuevoMod.optionId && x.insumoId === nuevoMod.insumoId)), { optionId: nuevoMod.optionId, insumoId: nuevoMod.insumoId, cantidad: n, unidad: un }]); setNuevoMod(null); }}>Agregar</Btn>
                </div>
                <small className="rc2-ph">Escribe en negativo lo que se quita (Sin pan: −1). Si una opción usa varios insumos, agrégala de nuevo eligiendo el otro insumo: se suman en la misma opción.</small>
              </div>
            );
          })() : (
            <Btn className="rc2-sm rc2-add" disabled={!plato.opciones.length} onClick={() => setNuevoMod({ optionId: "", insumoId: "", cant: "" })}><Plus />Agregar opción que cambia la receta</Btn>
          )}
          {!plato.opciones.length && <small className="rc2-ph">Este plato no tiene modificadores en Mi carta.</small>}
        </div>
  );

  return (
    <Panel open onClose={onClose} title={plato.nombre} lead={<Thumb name={plato.nombre} foto={plato.foto} size={36} />}
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" disabled={saving || (modo === "tal_cual" && !talCual) || (modo === "combo" && !partesL.length)} onClick={guardar}>{saving ? "Guardando…" : "Guardar"}</Btn></>}>
      {err && <div className="q-err" style={{ marginTop: 16 }}>{err}</div>}
      {modo !== "no_descontar" && costo != null && (
        <div className="rc2-sec">
          <div className="rc2-st3">
            <div><small>Precio neto <span className="rc2-mut">· sin IVA</span></small><b>{fmt(neto)}</b></div>
            <div><small>Costo neto</small><b>{fmt(costo)}</b></div>
            <div><small>Costo · meta {100 - META_MARGEN}%</small>{m != null && <MgPill m={m} />}</div>
          </div>
          {modo === "receta" && c.sinPrecio && <div className="rc2-warn">Un insumo no tiene precio: el costo real es más alto.</div>}
          {modo === "combo" && cCombo.falta && <div className="rc2-warn">Un plato del combo no tiene receta o le falta un precio: el costo real es más alto.</div>}
        </div>
      )}
      <div className="rc2-sec">
        <h4>¿Cómo se descuenta de bodega?</h4>
        <div className="rc2-seg">
          {([["receta", "Receta"], ["combo", "Combo"], ["tal_cual", "Reventa"], ["no_descontar", "No descontar"]] as [Modo, string][]).map(([k, l]) => (
            <button key={k} type="button" className={modo === k ? "is-on" : ""} onClick={() => setModo(k)}>{l}</button>
          ))}
        </div>
        <small className="rc2-ph">{modo === "receta" ? "Lo que lleva el plato, con cantidades." : modo === "combo" ? "Se arma con otros platos de tu carta: cada venta descuenta la receta de cada uno." : modo === "tal_cual" ? "Se compra y se vende igual (ej: una bebida en lata): descuenta 1 del insumo." : "El plato no tiene receta. Sirve para platos que cambian cada día."}</small>
      </div>

      {modo === "receta" && (<>
        <div className="rc2-sec">
          <h4>Ingredientes <small>por porción</small></h4>
          {!ing.length && <small className="rc2-ph rc2-ph0">Agrega lo que lleva una porción: insumos de tu bodega o preparaciones.</small>}
          <Lineas lineas={ing} setLineas={setIng} insById={insById} prepByIns={prepByIns} calc={calc} pie="Costo por porción" />
          <Buscador placeholder="Agregar insumo o preparación…" opciones={activos} insById={insById} prepByIns={prepByIns} calc={calc}
            onPick={(i) => { if (!ing.some((l) => l.insumoId === i.id)) setIng([...ing, nuevaLinea(i)]); }} />
          <small className="rc2-ph">Si una porción lleva media palta, escribe 0,5.</small>
        </div>
        <div className="rc2-sec">
          <h4>Para llevar <small>envases que se suman</small></h4>
          {!env.length && <small className="rc2-ph rc2-ph0">Agrega el envase, la bolsa o los cubiertos.</small>}
          <Lineas lineas={env} setLineas={setEnv} insById={insById} prepByIns={prepByIns} calc={calc} pie="Envases" envase />
          <Buscador placeholder="Agregar envase…" opciones={envases.length ? envases : activos} insById={insById} prepByIns={prepByIns} calc={calc}
            onPick={(i) => { if (!env.some((l) => l.insumoId === i.id)) setEnv([...env, { insumoId: i.id, cant: "1", unidad: lineaPorDefectoInsumo(i).unidad }]); }} />
          {env.length > 0 && costo != null && <div className="rc2-pmg"><span>Costo para llevar · {fmt(costo + cEnv)}</span>{mLlevar != null && <MgPill m={mLlevar} />}</div>}
          <small className="rc2-ph">Se descuentan solo en pedidos para llevar, Tienda online y delivery.</small>
        </div>
        {modsSec}
        {can && (
          <div className="rc2-sec">
            <h4>Con tu stock de hoy</h4>
            <div className="rc2-can"><b>{can.n}</b><span>{plato.nombre} se pueden preparar.<small>Lo primero que se acaba: {insById.get(can.limitante)?.nombre} (quedan {fq(insById.get(can.limitante)?.stockActual || 0, insById.get(can.limitante)?.unidadBase || "UN")}).</small></span></div>
          </div>
        )}
      </>)}

      {modo === "combo" && (<>
        <div className="rc2-sec">
          <h4>Platos del combo <small>por combo vendido</small></h4>
          {!partes.length && <small className="rc2-ph rc2-ph0">Agrega los platos que trae (ej. Hamburguesa + Papas fritas). Cada uno descuenta su propia receta.</small>}
          {partes.map((x, j) => {
            const pl = platos.find((y) => y.id === x.dishId);
            const r = recByDish.get(x.dishId);
            const k = costoDe(x.dishId);
            return (
              <div key={x.dishId} className="rc2-cb">
                <span className="rc2-lnm"><b>{pl?.nombre || "Plato borrado"}</b><small>{!r ? "Sin receta · no descuenta" : k.costo != null ? `Costo ${fmt(k.costo)} c/u` : r.modo === "no_descontar" ? "No descuenta" : "Sin costo"}</small></span>
                <label className="rc2-q"><input inputMode="decimal" value={x.cant} aria-label={`Cantidad de ${pl?.nombre || "plato"}`} onChange={(e) => setPartes(partes.map((y, i) => (i === j ? { ...y, cant: e.target.value } : y)))} /><span>un</span></label>
                <button type="button" className="rc2-x" aria-label="Quitar" onClick={() => setPartes(partes.filter((_, i) => i !== j))}>✕</button>
              </div>
            );
          })}
          <BuscaPlato opciones={elegibles} recByDish={recByDish} onPick={(x) => setPartes([...partes, { dishId: x.id, cant: "1" }])} />
          <small className="rc2-ph">Los envases se descuentan con la receta de cada plato (solo para llevar). Si el combo trae algo a elección (la bebida), agrégalo abajo como opción.</small>
        </div>
        {modsSec}
      </>)}

      {modo === "tal_cual" && (
        <div className="rc2-sec">
          <h4>¿Qué insumo es?</h4>
          <select className="rc2-sel" value={talCual} onChange={(e) => setTalCual(e.target.value)} aria-label="Insumo que se vende tal cual">
            <option value="">Elige un insumo</option>{activos.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
          </select>
          <small className="rc2-ph">Cada venta descuenta 1 {tc ? u(tc.unidadBase) : "un"}{tc ? `. Quedan ${fq(tc.stockActual, tc.unidadBase)}` : ""}.</small>
        </div>
      )}
      {modo === "no_descontar" && (
        <div className="rc2-sec">
          <label className="rc2-lbl">Costo estimado <small>opcional, para ver el margen</small></label>
          <label className="rc2-q rc2-pre"><span>$</span><input inputMode="numeric" value={costoEst} placeholder="0" onChange={(e) => setCostoEst(e.target.value.replace(/[^\d]/g, ""))} aria-label="Costo estimado" /></label>
        </div>
      )}
      <div className="rc2-sec rc2-sec0"><a className="rc2-lnk" href={`/panel/menus?producto=${plato.id}`}>Ver el producto en Mi carta →</a></div>
    </Panel>
  );
}

// ── Panel: preparación (nueva o editar) ──
function PanelPrep({ restaurantId, prep, preps, insumos, platos, recetas, prepByIns, onClose, onProducir, onSaved }: {
  restaurantId: string; prep: Prep | null; preps: Prep[]; insumos: Ins[]; platos: Plato[]; recetas: Receta[]; prepByIns: Map<string, Prep>;
  onClose: () => void; onProducir: (id: string) => void; onSaved: (t: string) => void;
}) {
  const nueva = !prep;
  const insById = useMemo(() => new Map(insumos.map((i) => [i.id, i])), [insumos]);
  const yo = prep ? insById.get(prep.insumoId) : null;
  const [nombre, setNombre] = useState(yo?.nombre || "");
  const [rinde, setRinde] = useState(prep ? qty(prep.rinde) : "1");
  const [unidad, setUnidad] = useState(yo?.unidadBase || "LT");
  const [ls, setLs] = useState<Borrador[]>(aBorr(prep?.lineas || [], "ingrediente"));
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [fotoUrl, setFotoUrl] = useState<string | null>(yo?.fotoUrl ?? null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const yoId = prep?.insumoId || "__nueva";

  async function subirFoto(file: File) {
    setUploading(true); setErr("");
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("folder", "preparaciones");
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const x = await r.json().catch(() => ({}));
      if (!r.ok || !x.url) setErr(x.error || "No se pudo subir la foto"); else setFotoUrl(x.url);
    } catch { setErr("Error de conexión"); }
    setUploading(false);
  }

  // Calculadora con el borrador en lugar de la preparación guardada (costo en cadena en vivo).
  const calc = useMemo(() => {
    const borr: PrepCalc = { id: prep?.id || "__nueva", insumoId: yoId, rinde: num(rinde) || 0, lineas: deBorr(ls, "ingrediente") as LineaCalc[] };
    const otras = (preps as PrepCalc[]).filter((p) => p.id !== prep?.id);
    const fake = nueva ? [{ id: yoId, nombre, unidadBase: unidad, ultimoPrecio: null, rendimiento: null, precioConRendimiento: null }] : [];
    return crearCalculadora([...insumos, ...fake], [...otras, borr]);
  }, [insumos, preps, prep, ls, rinde, unidad, nombre, nueva, yoId]);
  // El buscador no ofrece esta misma preparación ni otra que ya la usa (evita vueltas infinitas).
  const opciones = insumos.filter((i) => i.activo && i.id !== yoId && !(prepByIns.has(i.id) && calc.usa(i.id, yoId)));
  const cu = calc.costoUnit(yoId);
  // Suma de ingredientes (en la unidad del rendimiento) vs. lo que rinde = merma por evaporación.
  const merma = useMemo(() => {
    const r = num(rinde) || 0;
    let suma = 0, comparables = 0, incompat = 0;
    for (const l of ls) {
      const c = num(l.cant); if (!(c > 0)) continue;
      const v = enMedida(c, l.unidad, unidad);
      if (v == null) { incompat++; continue; }
      suma += v; comparables++;
    }
    const perdida = suma - r;
    return { suma, comparables, incompat, perdida, pct: suma > 0 ? Math.round((perdida / suma) * 100) : 0 };
  }, [ls, unidad, rinde]);
  const usos = useMemo(() => {
    if (!prep) return [];
    const out: { n: string; q: string; prep?: boolean }[] = [];
    for (const r of recetas) {
      const p = platos.find((x) => x.id === r.dishId);
      if (!p) continue;
      if (r.modo === "tal_cual" && r.insumoId === prep.insumoId) out.push({ n: p.nombre, q: "1 por venta" });
      r.lineas.filter((l) => l.insumoId === prep.insumoId).forEach((l) => out.push({ n: p.nombre, q: `${fq(l.cantidad, l.unidad)} por ${l.tipo === "envase" ? "pedido para llevar" : "plato"}` }));
    }
    for (const o of preps) if (o.id !== prep.id) o.lineas.filter((l) => l.insumoId === prep.insumoId).forEach((l) => out.push({ n: insById.get(o.insumoId)?.nombre || "", q: `${fq(l.cantidad, l.unidad)} por lote`, prep: true }));
    return out;
  }, [prep, recetas, platos, preps, insById]);

  const guardar = async () => {
    setSaving(true); setErr("");
    const body = JSON.stringify({ restaurantId, nombre: nombre.trim(), rinde: num(rinde), unidad, lineas: deBorr(ls, "ingrediente"), fotoUrl });
    const r = await fetch(nueva ? "/api/panel/bodega/preparaciones" : `/api/panel/bodega/preparaciones/${prep!.id}`, { method: nueva ? "POST" : "PUT", headers: { "Content-Type": "application/json" }, body }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    setSaving(false);
    if (!r || !r.ok) { setErr(d?.error === "falta-migracion" ? FALTA_MIG : d?.error || "No se pudo guardar"); return; }
    onSaved(nueva ? "Preparación creada" : "Preparación guardada");
  };
  const eliminar = async () => {
    if (!prep || !confirm(`¿Eliminar ${yo?.nombre || "la preparación"}? Su stock queda en el historial.`)) return;
    const r = await fetch(`/api/panel/bodega/preparaciones/${prep.id}?restaurantId=${restaurantId}`, { method: "DELETE" }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) { setErr(d?.error === "falta-migracion" ? FALTA_MIG : d?.error || "No se pudo eliminar"); return; }
    onSaved("Preparación eliminada");
  };

  return (
    <Panel open onClose={onClose} title={nueva ? "Nueva preparación" : yo?.nombre || "Preparación"} lead={nueva ? undefined : <Thumb name={yo?.nombre || ""} foto={fotoUrl} prep size={36} />}
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" disabled={saving || !nombre.trim() || !(num(rinde) > 0)} onClick={guardar}>{saving ? "Guardando…" : nueva ? "Crear preparación" : "Guardar"}</Btn></>}>
      {err && <div className="q-err" style={{ marginTop: 16 }}>{err}</div>}
      <div className="rc2-fotor">
        <button type="button" className="rc2-fotob" onClick={() => fileRef.current?.click()} aria-label="Subir foto">
          {uploading ? <Loader2 className="rc2-spin" /> : fotoUrl ? <img src={fotoUrl} alt="" /> : <ImagePlus />}
        </button>
        <span className="rc2-fnote">Foto de la preparación, opcional.<br />{fotoUrl ? <button type="button" className="rc2-flink" onClick={() => setFotoUrl(null)}>Quitar foto</button> : "Tócala para subirla."}</span>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) subirFoto(x); e.target.value = ""; }} />
      </div>
      <div className="rc2-sec">
        <label className="rc2-lbl rc2-lbl0">Nombre</label>
        <input className="rc2-in" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej: Salsa tahini, Garbanzos cocidos" />
      </div>
      <div className="rc2-sec">
        <h4>Ingredientes <small>por lote</small></h4>
        <Lineas lineas={ls} setLineas={setLs} insById={insById} prepByIns={prepByIns} calc={calc} pie="Costo del lote" />
        <Buscador placeholder="Agregar insumo o preparación…" opciones={opciones} insById={insById} prepByIns={prepByIns} calc={calc}
          onPick={(i) => { if (!ls.some((l) => l.insumoId === i.id)) setLs([...ls, nuevaLinea(i)]); }} />
      </div>
      <div className="rc2-sec">
        <h4>¿Cuánto rinde una preparación?</h4>
        <div className="rc2-g2">
          <div><label className="rc2-lbl rc2-lbl0">Cantidad</label><input className="rc2-in" inputMode="decimal" value={rinde} onChange={(e) => setRinde(e.target.value)} /></div>
          <div><label className="rc2-lbl rc2-lbl0">Unidad</label>
            <select className="rc2-sel" value={unidad} onChange={(e) => setUnidad(e.target.value)}>
              {UNID_PREP.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select></div>
        </div>
        <small className="rc2-ph">Una olla, una bandeja, un lote. Ej: la salsa se hace de a 2 litros.</small>
        {merma.comparables > 0 && num(rinde) > 0 && (
          <div className="rc2-mermabox">
            <div className="rc2-pmg"><span>Suma de ingredientes{merma.incompat > 0 && <small className="rc2-mut"> · {merma.incompat} en otra unidad, sin sumar</small>}</span><b className="rc2-mono">{fq(merma.suma, unidad)}</b></div>
            {merma.perdida > 1e-6
              ? <div className="rc2-pmg"><span>💧 Merma por evaporación</span><b className="rc2-mono rc2-dn">−{fq(merma.perdida, unidad)} · {merma.pct}%</b></div>
              : <div className="rc2-pmg"><span className="rc2-mut">Sin merma: el rendimiento cubre los ingredientes{merma.incompat > 0 ? " comparables" : ""}</span><b /></div>}
          </div>
        )}
        {ls.length > 0 && num(rinde) > 0 && (
          <div className="rc2-pmg"><span>Rinde {fq(num(rinde), unidad)} · costo por {u(unidad)}</span><b className="rc2-mono">{cu.sinPrecio ? "—" : fmt(cu.valor)}</b></div>
        )}
      </div>
      {!nueva && (<>
        <div className="rc2-sec">
          <h4>Se usa en</h4>
          {usos.length ? usos.map((x, k) => (
            <div key={k} className="rc2-r2"><span><b>{x.n}</b>{x.prep && <small className="rc2-mut"> · preparación</small>}</span><small>{x.q}</small></div>
          )) : <small className="rc2-ph rc2-ph0">Todavía no está en ningún plato.</small>}
        </div>
        <div className="rc2-sec rc2-acts">
          <Btn className="rc2-sm" onClick={() => onProducir(prep!.id)}>Producir</Btn>
          <Btn className="rc2-sm rc2-dz" onClick={eliminar}>Eliminar preparación</Btn>
        </div>
      </>)}
    </Panel>
  );
}

// ── Panel: producir una preparación ──
function PanelProducir({ restaurantId, prep, insById, onClose, onSaved }: {
  restaurantId: string; prep: Prep; insById: Map<string, Ins>; onClose: () => void; onSaved: (t: string) => void;
}) {
  const [n, setN] = useState(1);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const yo = insById.get(prep.insumoId);
  const filas = prep.lineas.map((l) => {
    const i = insById.get(l.insumoId);
    const q = i ? convertir(l.cantidad * n, l.unidad, i.unidadBase) : null;
    return { l, i, q, ok: !!i && q != null && i.stockActual >= q };
  });
  const producir = async () => {
    setSaving(true); setErr("");
    const r = await fetch(`/api/panel/bodega/preparaciones/${prep.id}/producir`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, tandas: n }) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    setSaving(false);
    if (!r || !r.ok) { setErr(d?.error === "falta-migracion" ? FALTA_MIG : d?.error || "No se pudo producir"); return; }
    onSaved(`Listo: ${fq(prep.rinde * n, yo?.unidadBase || "UN")} más de ${(yo?.nombre || "").toLowerCase()}`);
  };
  if (!yo) return null;
  return (
    <Panel open onClose={onClose} title={`Producir ${yo.nombre}`}>
      {err && <div className="q-err" style={{ marginTop: 16 }}>{err}</div>}
      <div className="rc2-pq">
        <span>¿Cuántos lotes?</span>
        <div className="rc2-stp">
          <button type="button" aria-label="Menos" disabled={n <= 1} onClick={() => setN(Math.max(1, n - 1))}><Minus /></button>
          <b>{n}</b>
          <button type="button" aria-label="Más" onClick={() => setN(Math.min(99, n + 1))}><Plus /></button>
        </div>
      </div>
      <div className="rc2-pqres">Vas a tener <b>{fq(prep.rinde * n, yo.unidadBase)}</b> más de {yo.nombre.toLowerCase()} <small>(hoy hay {fq(yo.stockActual, yo.unidadBase)})</small></div>
      <div className="rc2-eb">Se descuenta de tu bodega</div>
      {filas.map(({ l, i, q, ok }) => (
        <div key={l.insumoId} className="rc2-r2">
          <span><b>{i?.nombre || "—"}</b></span>
          <span className={`rc2-mono${ok ? "" : " rc2-dn"}`}>−{fq(l.cantidad * n, l.unidad)} <small>{ok && i && q != null ? `· quedan ${fq(i.stockActual - q, i.unidadBase)}` : "· no alcanza"}</small></span>
        </div>
      ))}
      {filas.some((f) => !f.ok) && <small className="rc2-ph">Si algo no alcanza, se descuenta lo que hay. Corrígelo después con una compra o un conteo.</small>}
      <div className="rc2-acts rc2-pqa">
        <Btn onClick={onClose}>Cancelar</Btn>
        <Btn kind="pri" disabled={saving || !prep.lineas.length} onClick={producir}>{saving ? "Produciendo…" : `Producir ${plural(n, "lote")}`}</Btn>
      </div>
    </Panel>
  );
}

function RecetasStyles() {
  return <style>{`
.rc2{--mono:'JetBrains Mono',ui-monospace,monospace}
.rc2 .q-hd{align-items:flex-end;margin-bottom:14px}
.rc2 .q-hd .q-lead{font-size:15px}
.rc2-sm{padding:7px 12px!important;font-size:13px!important;border-radius:9px!important}
.rc2-stat{display:flex;align-items:center;gap:10px;padding:10px 14px;border:1px solid #EFEDE8;border-radius:12px;background:#fff;font-size:13.5px;color:var(--ink2);margin-bottom:8px}
.rc2-stat>i{width:8px;height:8px;border-radius:50%;background:#22C55E;box-shadow:0 0 0 3px #DCFCE7;flex:none}
.rc2-stat.is-off>i{background:var(--amber);box-shadow:0 0 0 3px var(--amber-tint)}
.rc2-stat>span{flex:1;min-width:0}.rc2-stat b{color:var(--ink)}
.rc2-lnk{color:var(--amber-ink)!important;font-weight:600;text-decoration:underline!important;text-underline-offset:2px;white-space:nowrap}
.rc2-srch{display:flex;align-items:center;gap:8px;background:#fff;border:1px solid var(--pline);border-radius:10px;padding:0 12px;margin:-4px 0 12px}
.rc2-srch>svg{width:16px;height:16px;color:var(--ink3);flex:none}.rc2-srch input{flex:1;min-width:0;border:0;outline:0;font:inherit;font-size:16px;padding:10px 0;background:none;color:var(--ink)}
.rc2-srch:focus-within{border-color:var(--amber);box-shadow:0 0 0 4px var(--amber-tint2)}
.rc2 .rc2-srch button{display:inline-flex;color:var(--ink3);padding:4px}.rc2-srch button svg{width:15px;height:15px}
.rc2-tabs{display:flex;gap:4px;border-bottom:1px solid var(--pline);margin-bottom:16px;overflow-x:auto;scrollbar-width:none}
.rc2 .rc2-tabs button{padding:10px 12px;font-weight:600;color:var(--ink3);border-bottom:2px solid transparent!important;margin-bottom:-1px;white-space:nowrap;font-size:14.5px}
.rc2 .rc2-tabs button.is-on{color:var(--ink);border-bottom-color:var(--amber)!important}
.rc2-cn{font:600 11px var(--mono);opacity:.6;margin-left:2px}
.rc2-cn.is-al{opacity:1;color:#DC2626}
.rc2-gh{font-size:13px;font-weight:700;color:var(--ink2);margin:16px 2px 6px}.rc2-gh small{font:600 11px var(--mono);color:var(--ink3);margin-left:4px}
.rc2-list{background:#fff;border:1px solid var(--pline);border-radius:14px;overflow:hidden}
.rc2-row{display:flex;align-items:center;gap:14px;width:100%;text-align:left;padding:12px 16px;border-top:1px solid #F3F1EC!important;background:#fff;cursor:pointer}
.rc2-list>.rc2-row:first-child{border-top:0!important}
.rc2-row:hover{background:#FCFBF9}
.rc2-fotor{display:flex;align-items:center;gap:12px;margin:16px 0 6px}
.rc2-fotob{width:64px;height:64px;border-radius:12px;border:1px dashed var(--pline);background:#FAF9F7;display:grid;place-items:center;overflow:hidden;flex:none;color:var(--mute);cursor:pointer}
.rc2-fotob img{width:100%;height:100%;object-fit:cover}.rc2-fotob svg{width:22px;height:22px}
.rc2-fnote{font-size:13px;color:var(--ink3);line-height:1.5}
.rc2-flink{background:none;border:0;padding:0;color:var(--amber);font:inherit;font-weight:600;cursor:pointer}
.rc2-spin{animation:rc2spin 1s linear infinite}@keyframes rc2spin{to{transform:rotate(360deg)}}
.rc2-th{border-radius:10px;flex:none;position:relative;box-shadow:inset 0 0 0 1px rgba(41,37,36,.06);display:block}
.rc2-th img{width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block}
.rc2-th.is-sm{border-radius:7px}
.rc2-th.is-prep::after{content:"";position:absolute;right:-4px;bottom:-4px;width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 0 0 2px #fff,inset 0 0 0 4px var(--amber)}
.rc2-th.is-sm.is-prep::after{right:-3px;bottom:-3px;width:11px;height:11px;box-shadow:0 0 0 2px #fff,inset 0 0 0 3px var(--amber)}
.rc2-nm{flex:1;min-width:0;display:flex;flex-direction:column}
.rc2-nm b{font-weight:600;font-size:14.5px}.rc2-nm small{color:var(--ink3);font-size:12.5px;margin-top:1px}
.rc2-iv{font-style:normal;color:#8A5A00;font-weight:600}
.rc2-cst{width:96px;text-align:right;flex:none;display:flex;flex-direction:column;align-items:flex-end}
.rc2-cst small{font-size:11.5px;color:var(--ink3)}.rc2-cst b{font:700 13.5px var(--mono);white-space:nowrap}
.rc2-prow .rc2-cst{width:auto;min-width:70px}
.rc2-mgc{width:70px;text-align:right;flex:none}
.rc2-mg{font:700 12px var(--mono);padding:3px 8px;border-radius:99px;display:inline-block}
.rc2-mg.is-ok{background:#DCFCE7;color:#15803D}.rc2-mg.is-mid{background:var(--amber-tint);color:#8A5A00}.rc2-mg.is-low{background:#FEE2E2;color:#B91C1C}
.rc2-chev{width:16px;height:16px;color:#C9C4B8;flex:none}
.rc2-tag{flex:none;font-size:11.5px;font-weight:700;padding:3px 8px;border-radius:99px;background:#F3F1EC;color:var(--ink2);min-width:68px;text-align:center}
.rc2-tag.is-plato{background:var(--amber-tint);color:#8A5A00}
.rc2-hint{font-size:12.5px;color:var(--ink3);margin:6px 2px 0;line-height:1.5}
.rc2-ok{padding:22px 16px;text-align:center;display:flex;flex-direction:column;gap:4px}.rc2-ok small{color:var(--ink3)}
.rc2-dn{color:#B91C1C!important}
.rc2-mono{font-family:var(--mono)}
.rc2-sec{padding:16px 0;border-bottom:1px solid #EFEDE8}
.rc2-sec0{border-bottom:0}
.rc2-sec h4{margin:0 0 10px;font-size:14px;font-weight:700}
.rc2-sec h4 small{font-weight:500;font-size:12px;color:var(--ink3);margin-left:4px}
.rc2-st3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.rc2-st3>div{background:#FAF9F7;border:1px solid #EFEDE8;border-radius:12px;padding:10px 12px;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:4px}
.rc2-st3 small{font-size:12px;font-weight:600;color:var(--ink3)}.rc2-st3 b{font:700 14px var(--mono);white-space:nowrap}
.rc2-warn{margin-top:10px;background:var(--amber-tint2);border-radius:10px;padding:9px 12px;font-size:13px;color:#6B4600}
.rc2-seg{display:grid;grid-template-columns:repeat(4,1fr);background:#F3F1EC;border-radius:11px;padding:3px;gap:3px}
.rc2 .rc2-seg button{padding:8px 6px;border-radius:9px;font-weight:600;font-size:13px;color:var(--ink2);white-space:nowrap}
.rc2-seg button.is-on{background:#fff;color:var(--ink);box-shadow:0 1px 2px rgba(41,37,36,.12),0 0 0 1px #E7E4DD}
.rc2-ph{display:block;color:var(--ink3);font-size:12px;margin-top:6px;line-height:1.45}
.rc2-ph0{margin:0 0 10px}
.rc2-lh,.rc2-ln{display:grid;grid-template-columns:28px minmax(0,1fr) 136px 64px 24px;gap:8px;align-items:center}
.rc2-lh{font-size:11.5px;font-weight:600;color:var(--ink3);margin-bottom:6px}
.rc2-lh>span:nth-child(4){text-align:right}
.rc2-ln{padding:6px 0;border-bottom:1px dashed #EFEDE8}
.rc2-lnm{min-width:0}.rc2-lnm b{display:block;font-weight:600;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rc2-lnm small{display:block;font-size:12px;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rc2-pk{color:#8A5A00;font-weight:600}
.rc2-q{display:flex;align-items:center;border:1px solid var(--pline);border-radius:10px;background:#fff;padding:0 10px 0 0;height:40px}
.rc2-q input{flex:1;min-width:0;width:100%;border:0;outline:0;background:none;font:600 14px var(--mono);text-align:right;padding:0 6px 0 10px;color:var(--ink)}
.rc2-q span{font:600 12.5px var(--mono);color:var(--ink3)}
.rc2-q:focus-within{border-color:var(--amber);box-shadow:0 0 0 3px var(--amber-tint2)}
.rc2-uin{border:0;outline:0;background:none;font:600 12.5px var(--mono);color:var(--ink3);padding:0;max-width:56px}
.rc2-pre{padding:0 0 0 12px}.rc2-pre input{text-align:left}
.rc2-sub{font:600 12.5px var(--mono);color:var(--ink2);text-align:right}
.rc2-x{font-size:12.5px;font-weight:600;color:var(--ink3)!important;padding:2px 6px!important;border-radius:6px}
.rc2-x:hover{background:var(--hover)!important}
.rc2-tot{display:flex;justify-content:space-between;align-items:center;padding:10px 32px 2px 36px;font-size:13.5px;font-weight:700}
.rc2-tot b{font-family:var(--mono)}
.rc2-pkr{scroll-margin-top:12px;position:relative;margin-top:12px}
.rc2-srch{display:flex;align-items:center;gap:8px;height:44px;padding:0 12px;border:1px solid var(--pline);border-radius:10px;background:#fff;color:var(--mute)}
.rc2-srch svg{width:17px;height:17px;flex:none}
.rc2-srch input{flex:1;min-width:0;border:0;outline:0;background:none;font:inherit;font-size:14.5px;color:var(--ink)}
.rc2-srch:focus-within{border-color:var(--amber);box-shadow:0 0 0 3px var(--amber-tint2)}
.rc2-pl{margin-top:6px;border:1px solid var(--pline);border-radius:12px;background:#fff;box-shadow:0 8px 24px rgba(41,37,36,.08);padding:4px;overflow:hidden}
.rc2-po{display:flex;align-items:center;gap:10px;width:100%;padding:8px 10px;border-radius:9px;text-align:left}
.rc2-po:hover{background:#FAF9F7}
.rc2-po b{flex:1;min-width:0;font-weight:600;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rc2-po .rc2-tag{min-width:0}
.rc2-po small{font:600 12px var(--mono);color:var(--ink3);white-space:nowrap}
.rc2-none{display:block;padding:8px 10px;color:var(--ink3);font-size:12.5px}
.rc2-pmg{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:12px;font-size:13px;color:var(--ink2)}
.rc2-cb{display:grid;grid-template-columns:minmax(0,1fr) 92px auto;align-items:center;gap:8px;padding:8px 0;border-bottom:1px dashed #EFEDE8}
.rc2-mblk{border-bottom:1px dashed #EFEDE8}
.rc2-msum{margin-top:0;padding-bottom:9px;font-size:12px;color:var(--ink3)}
.rc2-msumr{display:flex;align-items:center;gap:8px}
.rc2-r2{display:flex;align-items:baseline;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px dashed #EFEDE8;font-size:13.5px}
.rc2-r2nb{border-bottom:0;padding-bottom:2px}
.rc2-r2>span{min-width:0}.rc2-r2 b{font-weight:600}
.rc2-r2>small{font-size:12px;color:var(--ink3);text-align:right;margin-left:auto}
.rc2-r2 small small{font-size:11.5px}
.rc2-mut{color:var(--ink3);font-size:12px;font-weight:500}
.rc2-add{margin-top:10px}
.rc2-nmod{display:grid;grid-template-columns:1fr 1fr 120px;gap:8px;margin-top:10px;align-items:center}
.rc2-nmod select,.rc2-sel{width:100%;font:inherit;font-size:14px;font-weight:600;padding:0 12px;height:42px;border:1px solid var(--pline);border-radius:10px;background:#fff;color:var(--ink);outline:none}
.rc2-nmod .rc2-acts,.rc2-nmod .rc2-ph{grid-column:1/-1}
.rc2-acts{display:flex;gap:8px;flex-wrap:wrap}
.rc2-dz{color:#B91C1C!important}
.rc2-can{display:flex;align-items:center;gap:14px;background:#FAF9F7;border:1px solid #EFEDE8;border-radius:12px;padding:12px 14px}
.rc2-can>b{font:700 24px var(--mono)}
.rc2-can span{font-size:13.5px;color:var(--ink2)}.rc2-can small{display:block;color:var(--ink3);margin-top:2px}
.rc2-lbl{display:block;font-size:12.5px;font-weight:600;color:var(--ink2);margin:10px 0 5px}.rc2-lbl0{margin-top:0}
.rc2-lbl small{font-weight:500;color:var(--mute)}
.rc2-in{width:100%;font:inherit;font-size:14px;padding:0 12px;height:42px;border:1px solid var(--pline);border-radius:10px;background:#fff;outline:none;color:var(--ink)}
.rc2-in:focus,.rc2-sel:focus,.rc2-nmod select:focus{border-color:var(--amber);box-shadow:0 0 0 3px var(--amber-tint2)}
.rc2-g2{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.rc2-pq{display:flex;align-items:center;justify-content:space-between;gap:12px;font-weight:600;margin-top:14px}
.rc2-stp{display:flex;align-items:center;border:1px solid var(--pline);border-radius:12px;overflow:hidden}
.rc2-stp button{width:44px;height:40px;display:grid;place-items:center}.rc2-stp button:hover{background:#F5F4F1!important}
.rc2-stp button:disabled{opacity:.4}
.rc2-stp svg{width:16px;height:16px}
.rc2-stp b{min-width:30px;text-align:center;font:700 15px var(--mono)}
.rc2-pqres{margin-top:12px;background:#F0FDF4;border-radius:10px;padding:10px 12px;font-size:13.5px;color:#166534}.rc2-pqres small{font-size:12px}
.rc2-eb{font:600 11px var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--ink3);margin:18px 0 4px}
.rc2-pqa{margin-top:16px}
.rc2 .q-pan-b{padding-top:0}
@media(max-width:700px){
 .rc2 .q-hd{flex-direction:row;align-items:flex-end}.rc2 .q-hd-a{width:auto}
 .rc2 .q-hd .q-lead{font-size:14.5px}
 .rc2-d{display:none}
 .rc2-row{padding:12px 14px;gap:12px}
 .rc2-row:not(.rc2-prow) .rc2-cst{display:none}
 .rc2-mgc{width:auto}
 .rc2-tag{min-width:0}
 .rc2-lh{display:none}
 .rc2-ln{grid-template-columns:28px minmax(0,1fr) 120px 22px}
 .rc2-sub{display:none}
 .rc2-tot{padding:10px 30px 2px 36px}
 .rc2 .rc2-seg button{font-size:11.5px;padding:8px 2px;letter-spacing:-.1px}
 .rc2-po small{display:none}
 .rc2-nmod{grid-template-columns:1fr}
}
`}</style>;
}

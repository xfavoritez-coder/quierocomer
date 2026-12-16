"use client";
// Inventario › Stock (diseño nuevo, 004 «Inventario: Stock, Recetas y Preparaciones» v54/v55).
// Usa solo las APIs existentes: /api/panel/bodega/insumos (+ [id], movimiento, movimientos, lotes),
// /api/panel/bodega/familias (mínimo de la familia) y /api/panel/bodega/config (IVA, ingreso manual).
// Direcciones: ?ver=bajo-el-minimo|sin-familia|inactivos · ?buscar= · ?insumo=<id>|nuevo · &accion=ingreso|retiro|ajustar.
// «Alcanza» sale de /api/panel/bodega/alcanza (solo lee movimientos de consumo; si falla, no se muestra).
// «Se usa en» depende de las recetas guardadas (migración 07): se ve en Inventario › Recetas.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search, ImagePlus, Loader2 } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, Btn, Empty, Field, PageHead, Panel, Pill, Seg, Stats, Switch, Toast, V2Styles, fmt, initials, qty, Girando } from "@/components/v2/ui";
import { CATEGORIA_LABEL, CATEGORIA_ORDER, UNIDADES, UNIDAD_LABEL, UNIDAD_NOMBRE } from "@/lib/bodega/labels";
import { MERMA_MOTIVOS } from "@/lib/bodega/mermas";

import CargaQC from "@/components/v2/CargaQC";
type Lote = { id: string; fecha: string; precioUnitario: number; cantidadInicial: number; cantidadRestante: number };
type Insumo = {
  id: string; nombre: string; categoria: string; unidadBase: string; ultimoPrecio: number | null; rendimiento: number | null;
  precioConRendimiento: number | null; familia: string | null; stockActual: number; valorStock: number; precioConIva: number | null;
  fotoUrl: string | null; esCritico: boolean; activo?: boolean; lotes?: Lote[];
  contenidoPorUnidad?: number | null; unidadContenido?: string | null;
};
type FamCfg = { stockMinimo: number; cantidadSolicitar: number; proveedorId: string | null; proveedorNombre: string | null };
type Familia = { familia: string; sumStock: number; insumos: number; unidad: string; config: FamCfg | null };
type Mov = { id: string; tipo: string; motivo: string | null; cantidad: number; costoTotal: number | null; nota: string | null; fecha: string };
// «Últimos movimientos» de la ficha del insumo: se piden al pasar el mouse o tocar la fila (antes de abrir), solo los 5
// que se muestran, y quedan en memoria; al abrir de nuevo el mismo insumo salen al instante.
const cacheMovs = new Map<string, Mov[]>();
const enCurso = new Map<string, Promise<Mov[]>>();
function precargarMovs(restaurantId: string, id: string, forzar = false): Promise<Mov[]> {
  if (!forzar && cacheMovs.has(id)) return Promise.resolve(cacheMovs.get(id)!);
  if (!forzar && enCurso.has(id)) return enCurso.get(id)!;
  const p = fetch(`/api/panel/bodega/insumos/${id}/movimientos?restaurantId=${restaurantId}&limit=5`).then((r) => r.json())
    .then((x) => { const m: Mov[] = (x.movimientos || []).slice(0, 5); cacheMovs.set(id, m); return m; })
    .finally(() => enCurso.delete(id));
  enCurso.set(id, p);
  return p;
}
type Ver = "todo" | "bajo-el-minimo" | "sin-familia" | "inactivos";
type Accion = "ingreso" | "retiro" | "ajustar";

const u = (x: string) => UNIDAD_LABEL[x] || x.toLowerCase();
// Nombre del producto, con su unidad entre paréntesis si la config lo pide (ej: "Arroz Sushi (Kilo)").
// Nombre con la unidad y/o la presentación entre paréntesis, según la config. Ej: "Azúcar (Unidad · 5 g)".
const nombreUn = (nombre: string, unidadBase: string, onUn: boolean, it?: { contenidoPorUnidad?: number | null; unidadContenido?: string | null } | null, onPres?: boolean) => {
  const partes: string[] = [];
  if (onUn) partes.push(UNIDAD_NOMBRE[unidadBase] || UNIDAD_LABEL[unidadBase] || unidadBase);
  if (onPres && it && it.contenidoPorUnidad && it.contenidoPorUnidad > 0 && it.unidadContenido) partes.push(`${qty(it.contenidoPorUnidad)} ${u(it.unidadContenido)}`);
  return partes.length ? `${nombre} (${partes.join(" · ")})` : nombre;
};
// Unidades discretas (se cuentan por pieza): admiten «presentación» (contenido en peso/volumen o en piezas).
const DISCRETAS = ["UN", "DOCENA", "PAQUETE", "CAJA", "BANDEJA", "ATADO"];
// Unidades que puede tener el «contenido» de una presentación: peso, volumen o conteo.
const CONTENIDO = ["GR", "KG", "ML", "LT", "UN", "DOCENA"];
// Opciones de contenido para una base: se excluye la dimensión de la base (el puente convierte
// entre dimensiones distintas: 1 caja = 100 un, 1 sobre = 5 g). Así «un» no admite «un».
const DIM_UN = ["UN", "DOCENA"];
const opcionesContenido = (base: string) => {
  const misma = DIM_UN.includes(base) ? DIM_UN : ["GR", "KG"].includes(base) ? ["GR", "KG"] : ["ML", "LT"].includes(base) ? ["ML", "LT"] : [];
  return CONTENIDO.filter((x) => !misma.includes(x));
};
const tienePres = (it?: { contenidoPorUnidad?: number | null; unidadContenido?: string | null } | null) => !!(it && it.contenidoPorUnidad && it.contenidoPorUnidad > 0 && it.unidadContenido);
// Precio por la medida grande de la presentación: por kilo (peso), por litro (volumen) o por unidad (conteo).
const MEDIDA_GRANDE: Record<string, { factor: number; label: string }> = {
  GR: { factor: 1 / 1000, label: "kg" }, KG: { factor: 1, label: "kg" },
  ML: { factor: 1 / 1000, label: "L" }, LT: { factor: 1, label: "L" },
  UN: { factor: 1, label: "un" }, DOCENA: { factor: 12, label: "un" },
};
const precioPorMedida = (precioUn: number | null, contenido?: number | null, unidadContenido?: string | null) => {
  const m = unidadContenido ? MEDIDA_GRANDE[unidadContenido] : undefined;
  if (!m || precioUn == null || !(contenido && contenido > 0)) return null;
  const enMedida = contenido * m.factor; // contenido en kg, L o un
  // Pesos enteros (CLP): el valor derivado de la presentación nunca lleva decimales.
  return enMedida > 0 ? { valor: Math.round(precioUn / enMedida), label: m.label } : null;
};
// Aviso de unidad: un contenido menor a 1 g/ml casi siempre es un kilo o litro escrito en la unidad chica
// (ej: «0,9 g» queriendo decir 900 g = 0,9 kg), y dispara el precio por kilo.
const sospechaUnidad = (contenido: number, unidadContenido: string) =>
  contenido > 0 && contenido < 1 && (unidadContenido === "GR" || unidadContenido === "ML")
    ? `¿Seguro? ${qty(contenido)} ${u(unidadContenido)} es muy poco. Si querías decir ${qty(contenido * 1000)} ${u(unidadContenido)}, elige ${unidadContenido === "GR" ? "Kilo (kg)" : "Litro (L)"} o escribe ${qty(contenido * 1000)}.`
    : null;
// Acepta coma decimal (es-CL): «0,9» → «0.9». Antes la coma se borraba y «0,9» quedaba como «09».
const decimalInput = (v: string) => v.replace(",", ".").replace(/[^\d.]/g, "");
const COLS = ["#F6E7CF", "#E3EFDF", "#F3E1DA", "#E4E9F2", "#EFE6F2", "#E8EEE0", "#F4EBD8"];
const col = (s: string) => COLS[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % COLS.length];
const MOTIVO: Record<string, string> = { consumo: "Consumo", merma: "Merma", ajuste: "Ajuste", otro: "Otro", venta: "Venta", produccion: "Producción", devolucion: "Devolución al proveedor" };
const fechaCorta = (s: string) => new Date(s).toLocaleDateString("es-CL", { day: "numeric", month: "short" });

function useParams() {
  const read = () => (typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search));
  const [sp, setSp] = useState<URLSearchParams>(() => new URLSearchParams());
  useEffect(() => {
    const r = () => setSp(read());
    r(); window.addEventListener("popstate", r); return () => window.removeEventListener("popstate", r);
  }, []);
  const set = useCallback((patch: Record<string, string | null>) => {
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(patch)) { if (v) url.searchParams.set(k, v); else url.searchParams.delete(k); }
    window.history.replaceState(null, "", url.pathname + url.search);
    setSp(new URLSearchParams(url.search));
  }, []);
  return [sp, set] as const;
}

function Thumb({ it, size = 40 }: { it: { nombre: string; fotoUrl: string | null }; size?: number }) {
  return it.fotoUrl
    ? <img className="q-ith" src={it.fotoUrl} alt="" style={{ width: size, height: size }} />
    : <span className="q-ith" style={{ width: size, height: size, background: col(it.nombre) }}>{initials(it.nombre)}</span>;
}

export default function StockV2() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [sp, setSp] = useParams();
  const ver = (["bajo-el-minimo", "sin-familia", "inactivos"].includes(sp.get("ver") || "") ? sp.get("ver") : "todo") as Ver;
  const buscar = sp.get("buscar") || "";
  const cat = sp.get("cat") || "";
  const sel = sp.get("insumo");
  const accion = (sp.get("accion") as Accion | null) || null;

  const [insumos, setInsumos] = useState<Insumo[] | null>(null);
  const [inactivos, setInactivos] = useState<Insumo[] | null>(null);
  const [familias, setFamilias] = useState<Familia[]>([]);
  const [cfg, setCfg] = useState({ ingresoManual: true, conIva: true, unidadEnNombre: false, presentacionEnNombre: false, ingresoConIva: false, galeria: false, camposObligatorios: false, rendBodega: false, retiroMotivos: [] as string[] });
  const [toast, setToast] = useState<string | null>(null);
  const [alc, setAlc] = useState<Record<string, AlcanzaInfo>>({});
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2800); };
  const f = cfg.conIva ? 1 : 1 / 1.19;
  // Precio por unidad/kg a mostrar: con rendimiento aplicado (costo real) si está activado en Configuración.
  const precioBase = (it: { precioConIva: number | null; rendimiento: number | null }): number | null =>
    it.precioConIva == null ? null : (cfg.rendBodega && it.rendimiento && it.rendimiento > 0 ? it.precioConIva / (it.rendimiento / 100) : it.precioConIva);

  const load = useCallback(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/insumos?restaurantId=${restaurantId}`).then((r) => r.json()).then((d) => setInsumos(d.insumos || [])).catch(() => setInsumos([]));
    fetch(`/api/panel/bodega/familias?restaurantId=${restaurantId}`).then((r) => r.json()).then((d) => setFamilias(d.familias || [])).catch(() => {});
  }, [restaurantId]);
  const loadInactivos = useCallback(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/insumos?restaurantId=${restaurantId}&estado=inactivos`).then((r) => r.json()).then((d) => setInactivos(d.insumos || [])).catch(() => setInactivos([]));
  }, [restaurantId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/alcanza?restaurantId=${restaurantId}`).then((r) => (r.ok ? r.json() : null)).then((d: { alcance?: Record<string, AlcanzaInfo> } | null) => setAlc(d?.alcance || {})).catch(() => {});
  }, [restaurantId, insumos]);
  useEffect(() => { if (ver === "inactivos" && inactivos === null) loadInactivos(); }, [ver, inactivos, loadInactivos]);
  useEffect(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/config?restaurantId=${restaurantId}`).then((r) => r.json())
      .then((d) => setCfg({ ingresoManual: d.ingresoManualEnabled !== false, conIva: d.mostrarPreciosConIva !== false, unidadEnNombre: d.mostrarUnidadEnNombre === true, presentacionEnNombre: d.mostrarPresentacionEnNombre === true, ingresoConIva: d.ingresoConIva === true, galeria: d.mostrarVistaGaleria === true, camposObligatorios: d.camposObligatorios === true, rendBodega: d.precioConRendimientoEnBodega === true, retiroMotivos: Array.isArray(d.retiroMotivos) ? d.retiroMotivos : [] })).catch(() => {});
  }, [restaurantId]);
  const reloadAll = () => { load(); if (inactivos !== null) loadInactivos(); };

  const famMap = useMemo(() => new Map(familias.map((x) => [x.familia, x])), [familias]);
  const minOf = (it: Insumo) => { const fm = it.familia ? famMap.get(it.familia) : undefined; return fm?.config ? fm : null; };
  const isLow = (it: Insumo) => { const fm = minOf(it); return !!fm && fm.sumStock <= fm.config!.stockMinimo; };

  const activos = insumos || [];
  const base = ver === "inactivos" ? inactivos || [] : activos;
  const sinFam = (it: Insumo) => !(it.familia && it.familia.trim());
  const nBajo = activos.filter(isLow).length;
  const nSinFam = activos.filter(sinFam).length;
  const valor = activos.reduce((s, it) => s + (it.valorStock || 0), 0);

  // Items que pasan el filtro de vista + búsqueda (antes de filtrar por categoría).
  const visBase = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    return base.filter((it) => (ver !== "bajo-el-minimo" || isLow(it)) && (ver !== "sin-familia" || sinFam(it)) && (!q || it.nombre.toLowerCase().includes(q) || (it.familia || "").toLowerCase().includes(q)));
  }, [base, buscar, ver, famMap]); // eslint-disable-line react-hooks/exhaustive-deps

  // Chips de categoría: las categorías presentes en lo visible, en orden, con su conteo.
  const catChips = useMemo(() => {
    const cnt: Record<string, number> = {};
    visBase.forEach((it) => { cnt[it.categoria] = (cnt[it.categoria] || 0) + 1; });
    const cats = [...CATEGORIA_ORDER.filter((c) => cnt[c]), ...Object.keys(cnt).filter((c) => !CATEGORIA_ORDER.includes(c))];
    return cats.map((c) => [c, `${CATEGORIA_LABEL[c] || c} · ${cnt[c]}`] as [string, string]);
  }, [visBase]);

  // Categoría elegida, válida solo si sigue existiendo entre lo visible; si no, "todas".
  const catSel = cat && catChips.some(([c]) => c === cat) ? cat : "";

  const grupos = useMemo(() => {
    const g: Record<string, Insumo[]> = {};
    visBase.forEach((it) => { if (!catSel || it.categoria === catSel) (g[it.categoria] ||= []).push(it); });
    const cats = [...CATEGORIA_ORDER.filter((c) => g[c]), ...Object.keys(g).filter((c) => !CATEGORIA_ORDER.includes(c))];
    return cats.map((c) => ({ c, items: g[c].sort((a, b) => Number(isLow(b)) - Number(isLow(a)) || a.nombre.localeCompare(b.nombre)), total: g[c].reduce((s, it) => s + (it.valorStock || 0), 0) }));
  }, [visBase, catSel]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = sel && sel !== "nuevo" ? [...activos, ...(inactivos || [])].find((x) => x.id === sel) || null : null;
  const open = sel === "nuevo" || !!current;
  const close = () => setSp({ insumo: null, accion: null });
  const nombresFam = useMemo(() => Array.from(new Set([...familias.map((x) => x.familia), ...activos.map((i) => i.familia).filter(Boolean) as string[]])).sort(), [familias, activos]);

  return (
    <div className="q">
      <V2Styles />
      <PageHead title="Bodega" lead="Lo que tienes en stock. Súbelo con tus compras y ajústalo con un conteo."
        actions={<>
          <Btn className="q-only-d" onClick={() => (window.location.href = "/panel/bodega/conteo")}>Ajustar por conteo</Btn>
          <Btn kind="pri" onClick={() => (window.location.href = "/panel/bodega/compras/nueva")}><Plus />Registrar compra</Btn>
        </>} />

      {insumos === null ? <CargaQC enPagina /> : !activos.length && ver !== "inactivos" ? (
        <Box><Empty title="Aún no hay insumos" text="Agrega tu primer insumo o registra una compra: el stock sube solo."
          action={<Btn kind="pri" onClick={() => setSp({ insumo: "nuevo" })}><Plus />Nuevo insumo</Btn>} /></Box>
      ) : (<>
        <Stats items={[
          { label: "Valor en bodega", value: fmt(valor * f), sub: cfg.conIva ? "con IVA, al precio de compra" : "sin IVA, al precio de compra" },
          { label: "Insumos bajo el mínimo", value: nBajo, tone: nBajo ? "dn" : undefined, sub: nBajo ? <a className="q-link" href="/panel/bodega/por-comprar">van a Por comprar</a> : "van a Por comprar" },
          { label: "Insumos", value: activos.length, sub: `en ${new Set(activos.map((i) => i.categoria)).size} categorías` },
        ]} />
        <div className="q-sbar">
          <label className="q-srch"><Search /><input value={buscar} onChange={(e) => setSp({ buscar: e.target.value || null })} placeholder="Buscar insumo o familia…" aria-label="Buscar insumo" /></label>
          <Btn onClick={() => setSp({ insumo: "nuevo" })} aria-label="Nuevo insumo"><Plus /><span className="q-hide-m">Nuevo insumo</span></Btn>
        </div>
        <div className="q-filrow">
          <div className="q-sfil"><Seg value={ver} onChange={(v) => setSp({ ver: v === "todo" ? null : v, cat: null })}
            options={[["todo", `Todo · ${activos.length}`], ["bajo-el-minimo", `Bajo el mínimo · ${nBajo}`], ["sin-familia", `Sin familia · ${nSinFam}`], ["inactivos", "Inactivos"]]} /></div>
          {catChips.length > 1 && (
            <label className="q-catsel">
              <select value={catSel} onChange={(e) => setSp({ cat: e.target.value || null })} aria-label="Filtrar por categoría">
                <option value="">Todas las categorías · {visBase.length}</option>
                {catChips.map(([c, l]) => <option key={c} value={c}>{l}</option>)}
              </select>
            </label>
          )}
        </div>

        {ver === "inactivos" && inactivos === null ? <Girando chico /> : !grupos.length ? (
          <Box><Empty title={buscar ? `Sin resultados para «${buscar}»` : ver === "inactivos" ? "No hay insumos inactivos" : ver === "sin-familia" ? "Todos tienen familia" : "Nada bajo el mínimo"}
            text={buscar ? undefined : ver === "inactivos" ? "Todos tus insumos están activos." : ver === "sin-familia" ? "Cada insumo está asignado a una familia." : "Todo lo que tiene mínimo está sobre él."} /></Box>
        ) : grupos.map((g) => (
          <div key={g.c}>
            <div className="q-rgh"><span>{CATEGORIA_LABEL[g.c] || g.c}</span><span>{g.items.length} · {fmt(g.total * f)}</span></div>
            {cfg.galeria ? (
              <div className="q-grid">{g.items.map((it) => {
                const fm = minOf(it), lw = isLow(it);
                const ref = fm ? fm.sumStock : it.stockActual, mn = fm?.config?.stockMinimo ?? null;
                const top = Math.max(mn || 0, ref) * 1.25 || 1;
                return (
                  <button key={it.id} className="q-card" onPointerEnter={() => { if (restaurantId) precargarMovs(restaurantId, it.id).catch(() => {}); }} onPointerDown={() => { if (restaurantId) precargarMovs(restaurantId, it.id).catch(() => {}); }} onClick={() => setSp({ insumo: it.id, accion: null })}>
                    <span className="q-cth"><Thumb it={it} size={52} />{it.esCritico && <span className="q-crit" title="Es crítico">★</span>}</span>
                    <b className="q-cnm">{nombreUn(it.nombre, it.unidadBase, cfg.unidadEnNombre, it, cfg.presentacionEnNombre)}</b>
                    <small className="q-cfam">{it.familia || "Sin familia"}{ver === "inactivos" ? " · inactivo" : ""}</small>
                    <span className="q-cql"><b className={lw ? "q-dn" : ""}>Quedan {qty(it.stockActual)} {u(it.unidadBase)}</b>{alcTxt(alc[it.id]) ? <small className={alcBajo(alc[it.id]) ? "q-dn" : ""}>{alcTxt(alc[it.id])}</small> : mn != null ? <small>mín. {fm && fm.insumos > 1 ? "familia " : ""}{qty(mn)}</small> : <small>sin mínimo</small>}</span>
                    {mn != null && <span className={`q-ibar${lw ? " lo" : ""}`}><i style={{ width: `${Math.min(100, (Math.max(0, ref) / top) * 100)}%` }} /><u style={{ left: `${(mn / top) * 100}%` }} /></span>}
                    <span className="q-cpr"><b>{fmt((it.valorStock || 0) * f)}</b><small>{(() => { const pb = precioBase(it); return pb != null ? `${fmt(pb * f)}/${u(it.unidadBase)}` : "sin precio"; })()}</small></span>
                    {(() => { const pb = precioBase(it); const ppm = tienePres(it) ? precioPorMedida(pb != null ? pb * f : null, it.contenidoPorUnidad, it.unidadContenido) : null; return ppm && <small className="q-cpm">{fmt(ppm.valor)}/{ppm.label}</small>; })()}
                  </button>
                );
              })}</div>
            ) : (
            <Box>{g.items.map((it) => {
              const fm = minOf(it), lw = isLow(it);
              const ref = fm ? fm.sumStock : it.stockActual, mn = fm?.config?.stockMinimo ?? null;
              const top = Math.max(mn || 0, ref) * 1.25 || 1;
              return (
                <button key={it.id} className="q-irow" onPointerEnter={() => { if (restaurantId) precargarMovs(restaurantId, it.id).catch(() => {}); }} onPointerDown={() => { if (restaurantId) precargarMovs(restaurantId, it.id).catch(() => {}); }} onClick={() => setSp({ insumo: it.id, accion: null })}>
                  <Thumb it={it} />
                  <span className="q-inm"><b>{nombreUn(it.nombre, it.unidadBase, cfg.unidadEnNombre, it, cfg.presentacionEnNombre)}{it.esCritico && <span className="q-crit" title="Es crítico">★</span>}</b>
                    <small>{it.familia || "Sin familia"}{ver === "inactivos" ? " · inactivo" : ""}</small></span>
                  <span className="q-ibw">
                    <span className="q-ibl"><b className={lw ? "q-dn" : ""}>Quedan {qty(it.stockActual)} {u(it.unidadBase)}</b>{alcTxt(alc[it.id]) ? <small className={alcBajo(alc[it.id]) ? "q-dn" : ""}>{alcTxt(alc[it.id])}</small> : mn != null ? <small>mín. {fm && fm.insumos > 1 ? "familia " : ""}{qty(mn)}</small> : <small>sin mínimo</small>}</span>
                    {mn != null && <span className={`q-ibar${lw ? " lo" : ""}`}><i style={{ width: `${Math.min(100, (Math.max(0, ref) / top) * 100)}%` }} /><u style={{ left: `${(mn / top) * 100}%` }} /></span>}
                  </span>
                  <span className="q-iq"><b>{fmt((it.valorStock || 0) * f)}</b><small>{(() => { const pb = precioBase(it); return pb != null ? `${fmt(pb * f)}/${u(it.unidadBase)}` : "sin precio"; })()}</small></span>
                </button>
              );
            })}</Box>
            )}
          </div>
        ))}
      </>)}

      {open && restaurantId && (
        <InsumoPanel key={sel || ""} restaurantId={restaurantId} it={current} accion={accion} setAccion={(a) => setSp({ accion: a })}
          fam={current ? minOf(current) : null} alcanza={current ? alc[current.id] : undefined} lw={current ? isLow(current) : false} familias={nombresFam} famInfo={famMap} cfg={cfg}
          onClose={close} onSaved={(msg, nuevoId) => { say(msg); reloadAll(); if (nuevoId) close(); }}
          onGone={(msg) => { say(msg); close(); reloadAll(); }} onErr={say} />
      )}
      <Toast text={toast} />
      <StockStyles />
    </div>
  );
}

type AlcanzaInfo = { dias: number | null; estado: "ok" | "sin-datos" | "sin-consumo"; consumoDiario: number };
function alcTxt(a?: AlcanzaInfo) {
  if (!a) return "";
  if (a.estado === "sin-datos") return "— · sin datos aún";
  if (a.estado === "sin-consumo" || a.dias == null) return "";
  if (a.dias <= 0) return "Hoy · se acaba";
  return `${Math.round(a.dias)} ${Math.round(a.dias) === 1 ? "día" : "días"} · alcanza`;
}
const alcBajo = (a?: AlcanzaInfo) => !!a && a.estado === "ok" && a.dias != null && a.dias <= 2;

function InsumoPanel({ restaurantId, it, accion, setAccion, fam, lw, familias, famInfo, cfg, onClose, onSaved, onGone, onErr, alcanza }: {
  alcanza?: AlcanzaInfo;
  restaurantId: string; it: Insumo | null; accion: Accion | null; setAccion: (a: Accion | null) => void; fam: Familia | null; lw: boolean;
  familias: string[]; famInfo: Map<string, Familia>; cfg: { ingresoManual: boolean; conIva: boolean; unidadEnNombre: boolean; presentacionEnNombre: boolean; ingresoConIva: boolean; camposObligatorios: boolean; retiroMotivos: string[] }; onClose: () => void;
  onSaved: (msg: string, nuevoId?: string) => void; onGone: (msg: string) => void; onErr: (msg: string) => void;
}) {
  const nuevo = !it;
  const pf = cfg.conIva ? 1 : 1 / 1.19;
  const [d, setD] = useState({
    nombre: it?.nombre ?? "", categoria: it?.categoria ?? "ABARROTE", unidad: it?.unidadBase ?? "UN",
    precio: it?.ultimoPrecio != null ? String(cfg.ingresoConIva ? Math.round(it.ultimoPrecio * 1.19) : it.ultimoPrecio) : "", rend: it?.rendimiento != null ? String(it.rendimiento) : "100",
    familia: it?.familia ?? "", fotoUrl: it?.fotoUrl ?? null as string | null, activo: it?.activo ?? true,
    esCritico: it?.esCritico ?? false,
    minimo: fam?.config ? String(fam.config.stockMinimo) : "",
    contenido: it?.contenidoPorUnidad != null ? String(it.contenidoPorUnidad) : "",
    unidadContenido: it?.unidadContenido ?? "GR",
  });
  const [famNueva, setFamNueva] = useState(false);
  const [datosOpen, setDatosOpen] = useState(nuevo);
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [delErr, setDelErr] = useState("");
  const [uploading, setUploading] = useState(false);
  const [movs, setMovs] = useState<Mov[] | null>(() => (it ? cacheMovs.get(it.id) ?? null : null));
  const [lotes, setLotes] = useState<Lote[]>(it?.lotes ?? []);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof typeof d, v: any) => setD((x) => ({ ...x, [k]: v }));
  // Elegir una familia EXISTENTE trae su mínimo ya definido (es de la familia, no del insumo);
  // así no se vuelve a pedir al reusar una familia. Sin config (familia nueva / sin mínimo) → vacío.
  const pickFamilia = (v: string) => { const cf = famInfo.get(v)?.config; setD((x) => ({ ...x, familia: v, minimo: cf ? String(cf.stockMinimo) : "" })); };
  const famCfgSel = famInfo.get(d.familia.trim())?.config ?? null;

  // Movimiento
  const [mq, setMq] = useState("");
  const [mPrecio, setMPrecio] = useState("");
  const [mClase, setMClase] = useState<"merma" | "retiro">("retiro");
  const [mMotivo, setMMotivo] = useState("VENCIDO");
  const [mRetiro, setMRetiro] = useState(cfg.retiroMotivos[0] || "");
  const [mNota, setMNota] = useState("");
  const [mUnidad, setMUnidad] = useState(it?.unidadBase || "UN");
  const [moving, setMoving] = useState(false);
  useEffect(() => { setMq(accion === "ajustar" && it ? qty(it.stockActual).replace(/\./g, "") : ""); setMPrecio(""); setMNota(""); setMUnidad(it?.unidadBase || "UN"); setMRetiro(cfg.retiroMotivos[0] || ""); }, [accion]); // eslint-disable-line react-hooks/exhaustive-deps
  // Si la config llega después de montar (o cambia), deja el primer motivo preseleccionado.
  useEffect(() => { setMRetiro((prev) => (cfg.retiroMotivos.includes(prev) ? prev : (cfg.retiroMotivos[0] || ""))); }, [cfg.retiroMotivos]);

  const loadMovs = useCallback(() => {
    if (!it) return;
    // Primero lo que ya está (precargado al tocar la fila) y, si ya se había mostrado antes, se refresca por detrás.
    const tenia = cacheMovs.has(it.id);
    precargarMovs(restaurantId, it.id).then((m) => { setMovs(m); if (tenia) precargarMovs(restaurantId, it.id, true).then(setMovs).catch(() => {}); }).catch(() => setMovs((m) => m ?? []));
    fetch(`/api/panel/bodega/insumos/${it.id}/lotes?restaurantId=${restaurantId}`).then((r) => r.json()).then((x) => { if (x?.lotes) setLotes(x.lotes); }).catch(() => {});
  }, [it?.id, restaurantId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadMovs(); }, [loadMovs]);

  const precioNum = parseFloat(d.precio), rendNum = parseFloat(d.rend);
  // Si el ingreso es con IVA, el precio neto (para costos y recetas) es ÷ 1,19.
  const precioMostradoInicial = it?.ultimoPrecio != null ? String(cfg.ingresoConIva ? Math.round(it.ultimoPrecio * 1.19) : it.ultimoPrecio) : "";
  const precioNeto = cfg.ingresoConIva && Number.isFinite(precioNum)
    ? (d.precio === precioMostradoInicial && it?.ultimoPrecio != null ? it.ultimoPrecio : precioNum / 1.19)
    : precioNum;
  const conRend = Number.isFinite(precioNeto) && Number.isFinite(rendNum) && rendNum > 0 ? precioNeto / (rendNum / 100) : null;
  const un = u(it?.unidadBase ?? d.unidad);

  async function subirFoto(file: File) {
    setUploading(true);
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("folder", "insumos");
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const x = await r.json().catch(() => ({}));
      if (!r.ok || !x.url) setErr(x.error || "No se pudo subir la foto"); else set("fotoUrl", x.url);
    } catch { setErr("Error de conexión"); }
    setUploading(false);
  }

  async function guardar() {
    if (!d.nombre.trim()) { setErr("Escribe el nombre del insumo."); setDatosOpen(true); return; }
    if (!Number.isFinite(precioNum) || precioNum < 0) { setErr("El precio es obligatorio."); setDatosOpen(true); return; }
    if (!Number.isFinite(rendNum) || rendNum <= 0) { setErr("El aprovechamiento es obligatorio."); setDatosOpen(true); return; }
    // Config "Campos no opcionales obligatorios al crear": exige familia al crear un insumo nuevo.
    if (nuevo && cfg.camposObligatorios && !d.familia.trim()) { setErr("La familia es obligatoria. Elige una o crea una nueva."); setDatosOpen(true); return; }
    setSaving(true); setErr("");
    const conPres = DISCRETAS.includes(d.unidad);
    const payload = {
      restaurantId, nombre: d.nombre, categoria: d.categoria, unidadBase: d.unidad, ultimoPrecio: cfg.ingresoConIva ? String(precioNeto) : d.precio, rendimiento: d.rend, familia: d.familia, fotoUrl: d.fotoUrl,
      contenidoPorUnidad: conPres && d.contenido ? d.contenido : "",
      unidadContenido: conPres && d.contenido ? d.unidadContenido : "",
      esCritico: d.esCritico,
      ...(nuevo ? {} : { activo: d.activo }),
    };
    const r = await fetch(nuevo ? "/api/panel/bodega/insumos" : `/api/panel/bodega/insumos/${it!.id}`, { method: nuevo ? "POST" : "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) { setSaving(false); setErr(x.error || "No se pudo guardar."); return; }
    // Mínimo: es de la familia (FamiliaConfig), compartido entre sus insumos. Se guarda solo si
    // CAMBIÓ respecto al de la familia (así reusar una familia NO lo reescribe) y preservando la
    // cantidad a pedir y el proveedor ya configurados (antes se perdían al crear un insumo nuevo).
    const fm = d.familia.trim();
    const cExist = famInfo.get(fm)?.config ?? (fam?.familia === fm ? fam?.config ?? null : null);
    const minPrev = cExist ? String(cExist.stockMinimo) : "";
    if (fm && d.minimo !== "" && d.minimo !== minPrev) {
      await fetch("/api/panel/bodega/familias", { method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId, familia: fm, stockMinimo: d.minimo, cantidadSolicitar: cExist?.cantidadSolicitar ?? 0, proveedorId: cExist?.proveedorId ?? null }) }).catch(() => {});
    }
    setSaving(false);
    if (nuevo) { onSaved("Insumo agregado", x.insumo?.id); return; }
    if (d.activo !== (it!.activo ?? true)) { onGone(d.activo ? "Insumo activado" : "Insumo desactivado. Lo ves en «Inactivos»"); return; }
    setDatosOpen(false); onSaved("Insumo guardado");
  }

  async function eliminar() {
    if (!it || !confirm(`¿Eliminar «${it.nombre}»? Deja de aparecer en Stock (queda en «Inactivos»).`)) return;
    const r = await fetch(`/api/panel/bodega/insumos/${it.id}?restaurantId=${restaurantId}`, { method: "DELETE" });
    const x = await r.json().catch(() => ({}));
    if (!r.ok) { setErr(x.error || "No se pudo eliminar."); return; }
    onGone("Insumo eliminado");
  }

  async function eliminarDefinitivo() {
    if (!it || !confirm(`¿Eliminar «${it.nombre}» DEFINITIVAMENTE del inventario? Se borra el producto por completo y no se puede deshacer.`)) return;
    setDeleting(true); setDelErr("");
    const r = await fetch(`/api/panel/bodega/insumos/${it.id}?restaurantId=${restaurantId}&hard=1`, { method: "DELETE" });
    const x = await r.json().catch(() => ({}));
    setDeleting(false);
    if (!r.ok) {
      setDelErr(x.error === "tiene-historial" ? (x.mensaje || "No se puede borrar definitivamente: el insumo tiene historial. Usa «Eliminar» para ocultarlo.") : (x.error || "No se pudo eliminar."));
      return;
    }
    onGone("Insumo eliminado definitivamente");
  }

  async function mover() {
    if (!it || !accion) return;
    const n = Number(mq.replace(",", "."));
    if (!Number.isFinite(n) || n < 0 || (accion !== "ajustar" && n <= 0)) { onErr("Cantidad inválida"); return; }
    let body: any;
    if (accion === "ajustar") {
      const dif = Math.round((n - it.stockActual) * 1000) / 1000;
      if (!dif) { setAccion(null); onErr("No hay diferencia con el sistema"); return; }
      body = dif > 0 ? { tipo: "ingreso", cantidad: dif } : { tipo: "retiro", cantidad: -dif, motivo: "ajuste" };
    } else if (accion === "ingreso") {
      body = { tipo: "ingreso", cantidad: n, ...(mPrecio && parseFloat(mPrecio) >= 0 ? { precioConIva: mPrecio } : {}) };
    } else {
      body = mClase === "merma" ? { tipo: "retiro", cantidad: n, motivo: "merma", mermaMotivo: mMotivo } : { tipo: "retiro", cantidad: n, motivo: mRetiro };
      if (tienePres(it) && mUnidad !== it!.unidadBase) body.unidad = mUnidad; // consumo en gramos/ml según presentación
    }
    if (mNota.trim()) body.nota = mNota.trim();
    setMoving(true);
    const r = await fetch(`/api/panel/bodega/insumos/${it.id}/movimiento`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, ...body }) });
    const x = await r.json().catch(() => ({}));
    setMoving(false);
    if (!r.ok) { onErr(x.error || "No se pudo registrar"); return; }
    const costo = x.costoConsumido != null ? ` · costo ${fmt(x.costoConsumido)}` : "";
    setAccion(null); loadMovs();
    onSaved(accion === "ajustar" ? "Stock ajustado" : accion === "ingreso" ? "Ingreso registrado" : (mClase === "merma" ? "Merma registrada" : "Retiro registrado") + costo);
  }

  const T: Record<Accion, [string, string, string]> = {
    ingreso: ["Ingreso", "Entra a la bodega sin factura. Si tienes la boleta, mejor regístrala en Compras.", "Agregar"],
    retiro: ["Retiro o merma", "Sale de la bodega del lote más antiguo primero y queda registrado con su motivo y su costo.", "Registrar"],
    ajustar: ["Ajustar", "Escribe cuánto hay realmente. La diferencia queda registrada como ajuste.", "Ajustar"],
  };

  const movForm = it && accion && (
    <div className="q-sec q-mov">
      <h4>{T[accion][0]}</h4>
      <p className="q-note" style={{ margin: "-6px 0 12px" }}>{T[accion][1]}{accion === "ingreso" && <> <a className="q-link" href="/panel/bodega/compras/nueva">Registrar compra</a></>}</p>
      {accion === "retiro" && (<>
        <div style={{ marginBottom: 12 }}><Seg value={mClase} onChange={setMClase} options={[["retiro", "Retiro"], ["merma", "Merma"]]} /></div>
        {mClase === "merma"
          ? <div className="q-tgs">{MERMA_MOTIVOS.map(([k, l]) => <button key={k} type="button" className={mMotivo === k ? "on" : ""} onClick={() => setMMotivo(k)}>{l}</button>)}</div>
          : cfg.retiroMotivos.length
            ? <div className="q-tgs">{cfg.retiroMotivos.map((m) => <button key={m} type="button" className={mRetiro === m ? "on" : ""} onClick={() => setMRetiro(m)}>{m}</button>)}</div>
            : <p className="q-note" style={{ margin: "-4px 0 10px" }}>Se registra como retiro sin motivo. Agrega motivos (ej: Venta, Colación) en <a className="q-link" href="/panel/bodega/configuracion#retiro-motivos">Configuración</a>.</p>}
      </>)}
      <div className="q-g2">
        <Field label={accion === "ajustar" ? "¿Cuánto hay?" : "Cantidad"}><div className="q-cin"><input inputMode="decimal" autoFocus value={mq} onChange={(e) => setMq(e.target.value)} placeholder="0" />
          {accion === "retiro" && tienePres(it) ? <select className="q-uin" value={mUnidad} onChange={(e) => setMUnidad(e.target.value)}>{[it!.unidadBase, it!.unidadContenido!].map((x) => <option key={x} value={x}>{u(x)}</option>)}</select> : <em>{un}</em>}
        </div></Field>
        {accion === "ingreso" ? <Field label={`Precio por ${un}`} opt hint="Con IVA. Si lo dejas vacío, usa el último precio."><input inputMode="decimal" value={mPrecio} onChange={(e) => setMPrecio(e.target.value.replace(/[^\d.,]/g, "").replace(",", "."))} placeholder="$" /></Field>
          : accion === "ajustar" ? <Field label="Según el sistema"><div className="q-mval">{qty(it.stockActual)} {un}</div></Field> : <div />}
      </div>
      <Field label="Nota" opt><input value={mNota} onChange={(e) => setMNota(e.target.value)} placeholder="Ej: llegó dañado" /></Field>
      <div className="q-mova"><Btn onClick={() => setAccion(null)}>Volver</Btn><Btn kind="pri" disabled={moving} onClick={mover}>{moving ? "Guardando…" : T[accion][2]}</Btn></div>
    </div>
  );

  const datos = (
    <>
      <div className="q-fotor">
        <button type="button" className="q-fotob" onClick={() => fileRef.current?.click()} aria-label="Subir foto">
          {uploading ? <Loader2 className="q-spin" /> : d.fotoUrl ? <img src={d.fotoUrl} alt="" /> : <ImagePlus />}
        </button>
        <span className="q-note" style={{ margin: 0 }}>Foto del insumo, opcional.<br />{d.fotoUrl ? <button type="button" className="q-btn q-link" onClick={() => set("fotoUrl", null)}>Quitar foto</button> : "Tócala para subirla."}</span>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) subirFoto(x); }} />
      </div>
      <Field label="Nombre"><input value={d.nombre} onChange={(e) => set("nombre", e.target.value)} placeholder="Ej: Aceite 5 litros" /></Field>
      <div className="q-g2">
        <Field label="Categoría"><select value={d.categoria} onChange={(e) => set("categoria", e.target.value)}>{CATEGORIA_ORDER.map((c) => <option key={c} value={c}>{CATEGORIA_LABEL[c]}</option>)}</select></Field>
        <Field label="Unidad"><select value={d.unidad} onChange={(e) => set("unidad", e.target.value)}>{UNIDADES.map((x) => <option key={x} value={x}>{UNIDAD_NOMBRE[x]} ({UNIDAD_LABEL[x]})</option>)}</select></Field>
      </div>
      <div className="q-g2">
        <Field label={`Precio por ${u(d.unidad)}`} hint={cfg.ingresoConIva ? "Con IVA, el último que pagaste. Se guarda neto para los costos." : "Sin IVA, el último que pagaste."}><input inputMode="decimal" value={d.precio} onChange={(e) => set("precio", e.target.value.replace(/[^\d.]/g, ""))} placeholder="$" /></Field>
        <Field label="Se aprovecha" hint="Lo que queda después de pelar o limpiar."><div className="q-cin"><input inputMode="decimal" value={d.rend} onChange={(e) => set("rend", e.target.value.replace(/[^\d.]/g, ""))} placeholder="100" /><em>%</em></div></Field>
      </div>
      <div className="q-hhex"><span>Costo real para recetas</span><b>{conRend != null ? `${fmt(conRend)}/${u(d.unidad)}` : "—"}</b></div>
      <Field label="Familia" hint="Agrupa variantes que se compran juntas (ej: «Aceite»). El mínimo y el pedido son de la familia.">
        {famNueva
          ? <div className="q-frow"><input autoFocus value={d.familia} onChange={(e) => set("familia", e.target.value)} placeholder="Nombre de la familia nueva" /><Btn type="button" onClick={() => { setFamNueva(false); pickFamilia(it?.familia ?? ""); }}>Cancelar</Btn></div>
          : <div className="q-frow"><select value={d.familia} onChange={(e) => pickFamilia(e.target.value)}><option value="">Sin familia</option>{familias.map((x) => <option key={x} value={x}>{x}</option>)}</select><Btn type="button" onClick={() => { setFamNueva(true); setD((x) => ({ ...x, familia: x.nombre.trim(), minimo: "" })); }}><Plus />Nueva</Btn></div>}
      </Field>
      {d.familia.trim() && (
        <Field label={`Stock mínimo de la familia «${d.familia.trim()}»`} opt
          hint={famCfgSel
            ? "Ya definido para esta familia (es compartido por todos sus insumos). Cámbialo solo si quieres actualizarlo para toda la familia."
            : "Cuando la familia llega a este mínimo, aparece en Por comprar."}>
          <div className="q-cin"><input inputMode="decimal" value={d.minimo} onChange={(e) => set("minimo", e.target.value.replace(/[^\d.]/g, ""))} placeholder="0" /><em>{u(d.unidad)}</em></div>
        </Field>
      )}
      {DISCRETAS.includes(d.unidad) && (
        <Field label="Presentación" opt hint="Cuánto contiene 1 unidad, para usar este producto en gramos, ml o unidades dentro de recetas y retiros. Ej: 1 sobre = 5 g · 1 caja = 100 un. Déjalo vacío si no aplica.">
          <div className="q-presrow">
            <span>1 {u(d.unidad)} =</span>
            <input inputMode="decimal" value={d.contenido} onChange={(e) => set("contenido", decimalInput(e.target.value))} placeholder="0" />
            <select value={d.unidadContenido} onChange={(e) => set("unidadContenido", e.target.value)}>{opcionesContenido(d.unidad).map((x) => <option key={x} value={x}>{UNIDAD_NOMBRE[x]} ({UNIDAD_LABEL[x]})</option>)}</select>
          </div>
          {(() => {
            const c = parseFloat(d.contenido);
            if (!(c > 0)) return null;
            const aviso = sospechaUnidad(c, d.unidadContenido);
            const pUn = Number.isFinite(precioNum) ? precioNum : null;
            const ppm = precioPorMedida(pUn, c, d.unidadContenido);
            return <>
              {ppm && <p className="q-note" style={{ margin: "6px 0 0" }}>Queda a <b>{fmt(ppm.valor)}/{ppm.label}</b> ({cfg.ingresoConIva ? "con" : "sin"} IVA).</p>}
              {aviso && <div className="q-iwarn" style={{ marginTop: 6 }}>{aviso}</div>}
            </>;
          })()}
        </Field>
      )}
      <div className="q-swwrap"><Switch on={d.esCritico} onChange={(v) => set("esCritico", v)} label="Crítico para el conteo ★" hint="Márcalo para contarlo seguido en el conteo físico: insumos caros o de mucho movimiento." /></div>
      {!nuevo && <div className="q-swwrap"><Switch on={d.activo} onChange={(v) => set("activo", v)} label="Activo" hint="Un insumo desactivado no aparece en Stock; lo ves en «Inactivos»." /></div>}
      {!nuevo && (
        <div className="q-danger">
          <button type="button" className="q-btn q-del2" disabled={deleting} onClick={eliminarDefinitivo}>{deleting ? "Eliminando…" : "Eliminar definitivamente"}</button>
          {delErr && <div className="q-err" style={{ margin: 0 }}>{delErr}</div>}
          <span className="q-note" style={{ margin: 0 }}>Borra el producto y todo su registro del inventario. Solo funciona si nunca se usó (sin movimientos, compras ni recetas). No se puede deshacer. Para ocultar un producto con historial, usa «Eliminar».</span>
        </div>
      )}
    </>
  );

  if (nuevo) return (
    <Panel open onClose={onClose} title="Nuevo insumo"
      footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn kind="pri" disabled={saving || uploading} onClick={guardar}>{saving ? "Guardando…" : "Agregar insumo"}</Btn></>}>
      {err && <div className="q-err" style={{ marginTop: 16 }}>{err}</div>}
      <div className="q-sec">{datos}</div>
    </Panel>
  );

  const x = it!;
  const mn = fam?.config?.stockMinimo;
  return (
    <Panel open onClose={onClose} title={nombreUn(x.nombre, x.unidadBase, cfg.unidadEnNombre, x, cfg.presentacionEnNombre)} lead={<Thumb it={x} size={36} />}
      footer={<>
        <Btn kind="danger" style={{ marginRight: "auto" }} onClick={eliminar}>Eliminar</Btn>
        {datosOpen ? <><Btn onClick={() => setDatosOpen(false)}>Cancelar</Btn><Btn kind="pri" disabled={saving || uploading} onClick={guardar}>{saving ? "Guardando…" : "Guardar"}</Btn></>
          : <Btn onClick={onClose}>Cerrar</Btn>}
      </>}>
      {err && <div className="q-err" style={{ marginTop: 16 }}>{err}</div>}
      <div className="q-sec q-ipan">
        <Stats items={[
          { label: "Hay", value: `${qty(x.stockActual)} ${un}`, tone: lw ? "dn" : undefined },
          { label: "Mínimo", value: mn != null ? `${qty(mn)} ${un}` : "—", sub: fam && fam.insumos > 1 ? `familia: hay ${qty(fam.sumStock)}` : undefined },
          { label: `Precio ${cfg.conIva ? "con" : "sin"} IVA`, value: x.precioConIva != null ? fmt(x.precioConIva * pf) : "—", sub: `por ${un}, promedio` },
          { label: "En bodega", value: fmt((x.valorStock || 0) * pf) },
        ]} />
        {(() => { const ppm = tienePres(x) ? precioPorMedida(x.precioConIva != null ? x.precioConIva * pf : null, x.contenidoPorUnidad, x.unidadContenido) : null; return ppm && (
          <div className="q-hhex" style={{ margin: "12px 0 0" }}><span>Precio por {ppm.label === "kg" ? "kilo" : ppm.label === "L" ? "litro" : "unidad"} {cfg.conIva ? "con" : "sin"} IVA</span><b>{fmt(ppm.valor)}/{ppm.label}</b></div>
        ); })()}
        {alcTxt(alcanza) && <p className={`q-note${alcBajo(alcanza) ? " q-dn" : ""}`} style={{ margin: "10px 0 0" }}>{alcanza?.estado === "sin-datos" ? "Alcanza: sin datos aún. Se calcula con lo que usas en los próximos días" : alcanza?.dias != null && alcanza.dias <= 0 ? "Se acaba hoy" : `Alcanza para ${Math.round(alcanza?.dias || 0)} ${Math.round(alcanza?.dias || 0) === 1 ? "día" : "días"}`}{alcanza?.estado === "ok" && alcanza.consumoDiario > 0 ? ` (usas ~${qty(alcanza.consumoDiario)} ${un} por día abierto)` : ""}</p>}
        {lw && <div className="q-iwarn">Está bajo el mínimo. Ya aparece en <a className="q-link" href="/panel/bodega/por-comprar">Por comprar →</a></div>}
        {x.activo === false && <div className="q-iwarn">Este insumo está desactivado. Actívalo en «Datos del insumo».</div>}
        {!accion && (
          <div className="q-iacts">
            {cfg.ingresoManual && <Btn onClick={() => setAccion("ingreso")}><Plus />Ingreso</Btn>}
            <Btn onClick={() => setAccion("retiro")}>Retiro o merma</Btn>
            <Btn onClick={() => setAccion("ajustar")}>Ajustar</Btn>
          </div>
        )}
        {!cfg.ingresoManual && !accion && <p className="q-note">El ingreso manual está apagado: el stock entra con las compras.</p>}
      </div>
      {movForm}
      <div className="q-sec"><h4>Últimos movimientos</h4>
        {movs === null ? <Girando chico /> : !movs.length ? <p className="q-note" style={{ margin: 0 }}>Aún no hay movimientos.</p> : movs.map((m) => {
          const ent = m.tipo === "ingreso";
          return (
            <div key={m.id} className="q-imv">
              <span className={`q-imt ${ent ? "q-in" : "q-out"}`}>{ent ? "+" : "−"}</span>
              <span className="q-row-t"><b>{ent ? "Ingreso" : MOTIVO[m.motivo || ""] || m.motivo || "Retiro"}</b><small>{[fechaCorta(m.fecha), m.nota, m.costoTotal ? fmt(m.costoTotal) : ""].filter(Boolean).join(" · ")}</small></span>
              <b className={ent ? "q-up" : ""}>{ent ? "+" : "−"}{qty(Math.abs(m.cantidad))} {un}</b>
            </div>
          );
        })}
        <a className="q-link q-more" href={`/panel/bodega/insumo/${x.id}`}>Ver todos los movimientos, facturas y precios →</a>
      </div>
      {lotes.length > 0 && <div className="q-sec"><h4>Lotes <small className="q-sm">sale primero el más antiguo</small></h4>
        {lotes.map((l) => (
          <div key={l.id} className="q-imv"><span className="q-row-t"><b>{fechaCorta(l.fecha)}</b><small>{fmt(l.precioUnitario * pf)}/{un}</small></span><b>{qty(l.cantidadRestante)} {un}</b></div>
        ))}
      </div>}
      <div className="q-sec">
        <button type="button" className="q-dsum" aria-expanded={datosOpen} onClick={() => setDatosOpen(!datosOpen)}><h4>Datos del insumo</h4><span>{datosOpen ? "Ocultar" : "Editar"}</span></button>
        {datosOpen ? datos : (
          <p className="q-note" style={{ margin: 0 }}>{[CATEGORIA_LABEL[x.categoria] || x.categoria, x.familia ? `familia ${x.familia}` : "sin familia", x.ultimoPrecio != null ? `${fmt(x.ultimoPrecio)}/${un} sin IVA` : "", x.rendimiento != null ? `se aprovecha ${qty(x.rendimiento)}%` : "", x.precioConRendimiento != null ? `costo real ${fmt(x.precioConRendimiento)}/${un}` : ""].filter(Boolean).join(" · ")}
            {x.esCritico && <> · <Pill tone="amber">Crítico</Pill></>}</p>
        )}
      </div>
    </Panel>
  );
}

function StockStyles() {
  return <style>{`
    .q-rgh{display:flex;justify-content:space-between;gap:10px;font-size:13px;font-weight:700;color:var(--ink2);margin:16px 2px 8px}.q-rgh span:last-child{font-weight:600;color:var(--ink3);font-variant-numeric:tabular-nums}
    .q-sbar{display:flex;gap:8px;margin-bottom:10px}
    .q-srch{flex:1;display:flex;align-items:center;gap:8px;background:#fff;border:1px solid var(--pline);border-radius:10px;padding:0 12px}
    .q-srch svg{width:16px;height:16px;color:var(--mute);flex:none}.q-srch input{flex:1;min-width:0;border:0;outline:0;font:inherit;font-size:14.5px;padding:10px 0;background:none;color:var(--ink)}
    .q-srch:focus-within{border-color:var(--amber);box-shadow:0 0 0 4px var(--amber-tint2)}
    .q-sfil{margin-bottom:4px;overflow-x:auto;scrollbar-width:none}
    .q-filrow{display:flex;align-items:center;gap:10px;margin-bottom:4px}
    .q-filrow .q-sfil{margin-bottom:0;min-width:0}
    .q-catsel{display:inline-flex;flex:none;max-width:100%}
    .q-catsel select{font:inherit;font-size:14px;font-weight:600;color:var(--ink);max-width:100%;padding:9px 34px 9px 13px;border:1px solid var(--pline);border-radius:10px;background:#fff url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2378716C' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'><polyline points='6 9 12 15 18 9'/></svg>") no-repeat right 12px center;-webkit-appearance:none;appearance:none;cursor:pointer;outline:none}
    .q-catsel select:focus{border-color:var(--amber);box-shadow:0 0 0 4px var(--amber-tint2)}
    .q-ith{border-radius:10px;flex:none;display:grid;place-items:center;font-weight:800;font-size:12px;color:#57534E;object-fit:cover;box-shadow:inset 0 0 0 1px rgba(41,37,36,.06)}
    .q-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(212px,1fr));gap:14px}
    .q-grid .q-card{display:flex;flex-direction:column;align-items:flex-start;gap:3px;width:100%;text-align:left;background:#fff;border:1px solid #E7E2D8;border-radius:14px;padding:14px 14px 13px;box-shadow:0 1px 2px rgba(41,37,36,.05),0 2px 6px rgba(41,37,36,.04);transition:box-shadow .15s,transform .15s,border-color .15s}
    .q-grid .q-card:hover{border-color:#DcD5C7;box-shadow:0 8px 20px rgba(41,37,36,.1);transform:translateY(-2px)}
    .q-cth{position:relative;margin-bottom:9px}.q-cth .q-ith{width:52px;height:52px;border-radius:12px}.q-cth .q-crit{position:absolute;top:-5px;right:-9px}
    .q-cnm{font-size:14.5px;font-weight:600;line-height:1.25}
    .q-cfam{color:var(--ink3);font-size:12.5px}
    .q-cql{display:flex;flex-direction:column;margin-top:8px;font-size:13px}.q-cql b{font-weight:600}.q-cql small{color:var(--ink3);margin-top:1px}
    .q-card .q-ibar{width:100%;margin-top:8px}
    .q-cpr{display:flex;justify-content:space-between;align-items:baseline;width:100%;gap:8px;margin-top:auto;padding-top:11px;border-top:1px solid #F3F1EC;font-variant-numeric:tabular-nums}.q-cpr b{font-weight:600}.q-cpr small{color:var(--ink3);font-size:12px}
    .q-cpm{width:100%;text-align:right;color:var(--ink3);font-size:11px;margin-top:2px;font-variant-numeric:tabular-nums}
    .q-irow{display:flex;align-items:center;gap:14px;width:100%;text-align:left;padding:12px 16px;border-top:1px solid #F3F1EC;background:#fff}
    .q-box>.q-irow:first-child{border-top:0}.q-irow:hover{background:#FCFBF9}
    .q-inm{flex:1;min-width:0;display:flex;flex-direction:column}.q-inm b{font-size:14.5px;font-weight:600}.q-inm small{color:var(--ink3);font-size:12.5px;margin-top:1px}
    .q-crit{color:var(--amber-ink);margin-left:5px}
    .q-ibw{width:200px;flex:none;display:flex;flex-direction:column;gap:6px}
    .q-ibl{display:flex;justify-content:space-between;gap:8px;font-size:12.5px}.q-ibl b{font-weight:600}.q-ibl small{color:var(--ink3);white-space:nowrap}
    .q-ibar{position:relative;height:6px;border-radius:99px;background:#F1EFEA}.q-ibar i{position:absolute;left:0;top:0;bottom:0;border-radius:99px;background:#86C49A}.q-ibar.lo i{background:#E8806E}
    .q-ibar u{position:absolute;top:-4px;width:2px;height:14px;border-radius:2px;background:#78716C;margin-left:-1px}
    .q-iq{width:104px;text-align:right;flex:none;display:flex;flex-direction:column}.q-iq b{font-variant-numeric:tabular-nums;font-weight:600}.q-iq small{font-size:12px;color:var(--ink3)}
    .q-iwarn{background:#FFF1D1;color:#8A5A00;border-radius:10px;padding:10px 12px;font-size:13px;margin-top:10px}
    .q-iacts{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}
    .q-mov{background:var(--amber-tint2);margin:0 -20px;padding:18px 20px!important}
    .q-mova{display:flex;justify-content:flex-end;gap:8px}
    .q-tgs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}
    .q-tgs button{padding:7px 12px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff;font-weight:600;font-size:13px;color:var(--ink2)}
    .q-tgs button.on{background:var(--amber-tint);box-shadow:inset 0 0 0 1px #FBD786;color:#8A5A00}
    .q-cin{display:flex;align-items:center;gap:6px}.q-cin em{font-style:normal;font-size:12.5px;color:var(--ink3);min-width:20px}
    .q-mval{padding:10px 12px;border-radius:10px;background:#FAF9F7;border:1px solid #F3F1EC;font-weight:700;font-variant-numeric:tabular-nums}
    .q-imv{display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid #F3F1EC}.q-sec h4+.q-imv{border-top:0}
    .q-imv>b{font-variant-numeric:tabular-nums;white-space:nowrap}
    .q-imt{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;font-weight:800;flex:none}.q-imt.q-in{background:#ECFDF3;color:#15803D}.q-imt.q-out{background:#F5F5F4;color:var(--dark)}
    .q-more{display:inline-block;margin-top:10px;font-size:13px}
    .q-sm{font-weight:500;color:var(--ink3);font-size:12.5px;margin-left:4px}
    .q-dsum{display:flex;align-items:center;justify-content:space-between;width:100%;margin-bottom:6px}.q-dsum h4{margin:0!important}.q-dsum span{color:var(--amber-ink);font-weight:600;font-size:13px;text-decoration:underline;text-underline-offset:3px}
    .q-fotor{display:flex;align-items:center;gap:12px;margin:12px 0 14px}
    .q-fotob{width:64px;height:64px;border-radius:12px;border:1px dashed var(--pline)!important;background:#FAF9F7!important;display:grid;place-items:center;overflow:hidden;flex:none;color:var(--mute)}
    .q-fotob img{width:100%;height:100%;object-fit:cover}.q-fotob svg{width:22px;height:22px}
    .q-spin{animation:qspin 1s linear infinite}@keyframes qspin{to{transform:rotate(360deg)}}
    .q-hhex{display:flex;justify-content:space-between;align-items:center;gap:10px;background:#FAF9F7;border:1px solid #F3F1EC;border-radius:10px;padding:10px 12px;margin:-2px 0 14px;font-size:13.5px}.q-hhex b{font-variant-numeric:tabular-nums}
    .q-frow{display:flex;gap:8px}.q-frow>input,.q-frow>select{flex:1;min-width:0}
    .q-swwrap .q-sw{padding:12px 0 0}
    .q-presrow{display:flex;align-items:center;gap:8px}.q-presrow span{white-space:nowrap;color:var(--ink2);font-size:13.5px;font-weight:600}.q-presrow input{width:88px;flex:none}.q-presrow select{flex:1;min-width:0}
    .q-uin.q-uin{font:inherit;font-size:13px;border:1px solid var(--pline);border-radius:8px;background:#fff;padding:6px 30px 6px 10px;color:var(--ink2);appearance:none;-webkit-appearance:none;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238a837a' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 10px center;cursor:pointer}
    .q-danger{margin-top:16px;padding-top:14px;border-top:1px solid #F3F1EC;display:flex;flex-direction:column;gap:6px}
    .q-del2{align-self:flex-start;color:#B42318;font-weight:600;font-size:13px;text-decoration:underline;text-underline-offset:3px}
    .q-del2:disabled{opacity:.6}
    .q-ipan .q-stats{grid-template-columns:repeat(4,minmax(0,1fr))!important}
    .q-ipan .q-stats b{font-size:17px}
    @media(max-width:700px){
      .q-only-d{display:none!important}
      .q-hd-a .q-pri{flex:1;justify-content:center}
      .q-irow{display:grid;grid-template-columns:40px 1fr auto;column-gap:12px;row-gap:8px;padding:12px 14px}
      .q-irow .q-ith{grid-row:1/3}
      .q-ibw{grid-column:2/4;grid-row:2;width:auto}
      .q-iq{width:auto}
      .q-sbar .q-btn{padding:9px 11px}.q-hide-m{display:none}
      .q-filrow{flex-direction:column;align-items:stretch;gap:8px}
      .q-catsel{width:100%}.q-catsel select{width:100%}
      .q-ipan .q-stats{grid-template-columns:1fr 1fr!important}
      .q-iacts .q-btn{flex:1;justify-content:center}
      .q-rgh{margin-top:14px}
    }
  `}</style>;
}

"use client";
// Menú digital › Reportes (diseño nuevo). Lleva al diseño nuevo todo lo útil del Analytics antiguo del /panel
// (src/components/admin/pages/analyticsPage.tsx): visitas, platos, visitas una por una, visitantes, búsquedas,
// Genio y llamadas al garzón. Mismo patrón que Reportes (004 «Reportes: diseño aprobado…»): cabecera, pastillas,
// filtros en una línea, 4 tarjetas → gráfico → cuadros → tabla deslizable.
// Datos: /api/panel/menu-digital/reportes (nueva, solo lectura) y /api/admin/analytics/carta-vs-caja (Toteat, la de siempre).
// Direcciones: ?pestana= · ?periodo= · ?desde=&hasta= · ?comparar= (Resumen) · ?orden=&dir= · ?ver= (Búsquedas)
//              · ?pagina=&solo=1&visitante=&visita= (Visitas) · ?filtros=1 (hoja en celular).
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft, ChevronRight, Clock, SlidersHorizontal, X } from "lucide-react";
import { useAdminSession } from "@/lib/admin/useAdminSession";
import { Av, Btn, Panel, Pill, Stats, Toast, V2Styles, initials } from "@/components/v2/ui";
import {
  Barras, BarrasH, COMPARAR, Caja, Delta, PERIODOS, SinDatos, compararDefecto, diaCorto, diaSem, hoyCL, num, ordenTabla, rango, rangoComparar, useJson,
  type Rango,
} from "@/components/v2/reportes/comun";
import { Cargando, Exportar, RpStyles, exportarCsv, useParams } from "@/components/v2/reportes/Reportes";
import { Embudo, RpOtrosStyles } from "@/components/v2/reportes/Pestanas";

import CargaQC from "@/components/v2/CargaQC";
type Ctx = {
  rid: string; r: Rango; cmp: { from: string; to: string } | null; cmpNombre: string | null; hoy: string; toteat: boolean;
  sp: URLSearchParams; setSp: (p: Record<string, string | null>) => void; ir: (p: string) => void;
};

const TABS: [string, string, string][] = [
  ["resumen", "Resumen", "Cuántos abren tu menú digital y qué hacen ahí."],
  ["platos", "Platos", "Qué platos abren, cuánto rato los miran y cuáles nadie ve."],
  ["visitas", "Visitas", "Cada visita al menú, una por una: qué miró, cuánto rato y si llamó al garzón."],
  ["visitantes", "Visitantes", "Quiénes te visitan: cuándo llegan, si vuelven y qué comen."],
  ["busquedas", "Búsquedas", "Qué buscan en tu menú y qué no encuentran."],
  ["genio", "Genio", "Cuántos usan el Genio para elegir y qué cambia cuando lo usan."],
  ["garzon", "Llamadas al garzón", "Cuántas veces llaman al garzón, desde qué mesa y cuánto se demoran en ir."],
];

// ── Formato ──
const pc = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const segTxt = (s: number | null | undefined) => (s == null ? "—" : s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ""}`);
const msTxt = (ms: number | null | undefined) => (ms == null ? "—" : segTxt(Math.round(ms / 1000)));
/** "YYYY-MM-DD HH:MM:SS" (hora de Chile) → «Lun 3 · 14:05». */
const cuando = (t: string | null | undefined, conDia = true) => (t ? `${conDia ? diaSem(t.slice(0, 10)) + " · " : ""}${t.slice(11, 16)}` : "—");
const DIETA: Record<string, string> = { OMNIVORE: "Come de todo", CARNIVORE: "Come de todo", VEGETARIAN: "Vegetariano", VEGAN: "Vegano", PESCETARIAN: "Pescetariano" };
const dieta = (k: string) => DIETA[k.toUpperCase()] || k.charAt(0).toUpperCase() + k.slice(1);
const RESTR: Record<string, string> = { _spicy: "Sin picante", spicy: "Sin picante", soja: "Sin soya", soya: "Sin soya" };
const restr = (k: string) => RESTR[k.toLowerCase()] || (/^sin /i.test(k) ? k : `Sin ${k.toLowerCase()}`);
const IDIOMA: Record<string, string> = { es: "Español", en: "Inglés", pt: "Portugués", fr: "Francés", de: "Alemán", it: "Italiano", zh: "Chino" };
const DISPOSITIVO: Record<string, string> = { mobile: "Celular", tablet: "Tablet", desktop: "Computador", unknown: "Otro" };

// ── Tipos de /api/panel/menu-digital/reportes ──
type K = { visitantes: number; visitas: number; duracionMs: number; platosPorVisita: number; volvieron: number; registrados: number; cumpleanos: number; miraron: number; genio: number };
type ResumenR = { actual: K & { conCuenta: number; llamadas: number }; comparar: K | null; serie: { k: string; visitas: number; visitantes: number }[]; serieComparar: { k: string; visitas: number }[] | null; horas: number[]; top: { name: string; visitas: number }[] };
type PlatosR = {
  visitas: number;
  filas: { id: string; name: string; categoria: string | null; activo: boolean; nuevo: boolean; aperturas: number; visitas: number; pct: number; promMs: number | null }[];
  categorias: { name: string; totalMs: number; pct: number }[];
  porHorario: { key: string; label: string; hint: string; name: string; photo: string | null; count: number; sales: number }[];
  salud: { total: number; healthScore: number; withoutPhoto: Salud; withoutDescription: Salud; weakDescription: Salud; withoutPrice: Salud } | null;
};
type Salud = { count: number; samples: { id: string; name: string }[] };
type Cruce = {
  summary: { totalDishes: number; mappedDishes: number; totalOpens: number; totalSales: number; orphanCount: number };
  insights: { fantasmas: CruceFila[]; sospechosos: CruceFila[]; estrellas: CruceFila[] };
  rows: CruceFila[]; orphans: { toteatId: string; name: string; sales: number }[];
};
type CruceFila = { dishId: string; name: string; opens: number; sales: number; conversionPct: number | null; avgDetailMs: number; mapped: boolean };
type Visita = {
  id: string; guestId: string; nombre: string | null; anon: string; hora: string | null; duracionMs: number | null; vista: string | null; dispositivo: string | null; idioma: string | null;
  qr: boolean; mesa: string | null; diasQueVino: number; sospechosa: boolean; platos: { name: string; ms: number }[]; categorias: { name: string; ms: number }[];
  genio: "completo" | "abrio" | null; cumpleanos: boolean; busquedas: string[]; llamadas: { mesa: string | null; hora: string | null; seg: number | null }[];
};
type VisitasR = { total: number; pagina: number; paginas: number; filas: Visita[] };
type VisitantesR = {
  visitantes: number; visitas: number; volvieron: number; registrados: number; cumpleanos: number; miraron: number; visitasPorPersona: number;
  momentos: { key: string; label: string; hint: string; count: number }[];
  llegada: { qrScans: number; direct: number; devices: { name: string; count: number }[] };
  dietas: { diets: { key: string; label: string; count: number }[]; totalDietGuests: number; restrictions: { name: string; label: string; count: number }[] };
  idiomas: { code: string; count: number }[];
};
type GenioM = { avgDishesViewed: number; avgDurationMs: number; conversionRate: number; returnRate: number; sessionCount: number };
type GenioR = {
  withGenio: GenioM; withoutGenio: GenioM; funnel: { starts: number; dietMarked: number; completed: number; completionRate: number; dietRate: number };
  dietDistribution: { type: string; count: number }[]; restrictionsList: { name: string; count: number }[]; recomendaciones: { mostradas: number; tocadas: number }; favoritos: number;
};
type BusqR = { total: number; sinResultado: number; distintas: number; filas: { query: string; veces: number; sinResultado: number; personas: number; ultima: string | null }[] };
type GarzonR = {
  total: number; atendidas: number; promSeg: number | null; serie: { k: string; n: number; sin: number }[]; horas: number[];
  mesas: { mesa: string; llamadas: number; sinAtender: number; promSeg: number | null }[]; recientes: { id: string; mesa: string | null; hora: string | null; seg: number | null }[];
};

function url(c: Ctx, que: string, extra?: Record<string, string>) {
  const q = new URLSearchParams({ restaurantId: c.rid, que, from: c.r.from, to: c.r.to, ...(extra || {}) });
  return `/api/panel/menu-digital/reportes?${q}`;
}

export default function MenuDigitalReportes() {
  const { selectedRestaurantId: rid, restaurants } = useAdminSession();
  const rest = restaurants?.find((x) => x.id === rid) as { hasToteat?: boolean } | undefined;
  const [sp, setSp] = useParams();
  const [movil, setMovil] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    const m = window.matchMedia("(max-width:700px)"); const r = () => setMovil(m.matches);
    r(); m.addEventListener("change", r); return () => m.removeEventListener("change", r);
  }, []);

  const periodo = PERIODOS.some((p) => p[0] === sp.get("periodo")) ? (sp.get("periodo") as string) : "esta-semana";
  const r = useMemo(() => rango(periodo, sp.get("desde"), sp.get("hasta")), [periodo, sp]);
  const cmpKey = COMPARAR.some((c) => c[0] === sp.get("comparar")) ? (sp.get("comparar") as string) : compararDefecto(periodo);
  const cmp = useMemo(() => rangoComparar(r, cmpKey), [r, cmpKey]);
  const cmpNombre = cmpKey === "nada" ? null : (COMPARAR.find((c) => c[0] === cmpKey) as [string, string])[1];
  const pestana = TABS.some((t) => t[0] === sp.get("pestana")) ? (sp.get("pestana") as string) : "resumen";
  const tab = TABS.find((t) => t[0] === pestana) as [string, string, string];
  const conComparar = pestana === "resumen";

  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => { tabsRef.current?.querySelector<HTMLElement>(".on")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [pestana]);

  // Al cambiar de pestaña se limpian los filtros propios de cada una (orden, página, visita…); el período se mantiene.
  const ir = (p: string) => setSp({ pestana: p === "resumen" ? null : p, orden: null, dir: null, ver: null, pagina: null, solo: null, visitante: null, visita: null });
  const ctx: Ctx | null = rid ? { rid, r, cmp, cmpNombre, hoy: hoyCL(), toteat: !!rest?.hasToteat, sp, setSp, ir } : null;
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2800); };
  const filtrosActivos = !!sp.get("comparar") && sp.get("comparar") !== compararDefecto(periodo);

  return (
    <div className="q q-rp q-md">
      <V2Styles /><RpStyles /><RpOtrosStyles /><MdStyles />
      <div className="q-rp-eb">Menú digital · Reportes</div>
      <h1>{tab[1]}</h1>
      <p className="q-lead">{tab[2]}</p>
      <div className="q-rp-tabs" ref={tabsRef}>
        {TABS.map(([k, l]) => <button key={k} className={k === pestana ? "on" : ""} onClick={() => ir(k)}>{l}</button>)}
      </div>

      <div className="q-rp-bar">
        <label className="q-rp-sel per">
          <Clock /><b>{r.nombre}</b><span className="q-rp-dt">{r.fechas}</span><ChevronDown />
          <select value={periodo} onChange={(e) => {
            const v = e.target.value;
            if (v === "personalizado") setSp({ periodo: v, desde: r.from, hasta: r.to, comparar: null, pagina: null });
            else setSp({ periodo: v === "esta-semana" ? null : v, desde: null, hasta: null, comparar: null, pagina: null });
          }} aria-label="Período">{PERIODOS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        {!movil && conComparar && (
          <label className="q-rp-sel">
            <span>{cmpNombre ? `vs ${cmpNombre}` : "Sin comparar"}</span><ChevronDown />
            <select value={cmpKey} onChange={(e) => setSp({ comparar: e.target.value === compararDefecto(periodo) ? null : e.target.value })} aria-label="Comparar con">
              {COMPARAR.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
        )}
        {!movil && <span className="q-rp-sp" />}
        {movil && conComparar && <button className="q-rp-ic" onClick={() => setSp({ filtros: "1" })} aria-label="Comparar con"><SlidersHorizontal />{filtrosActivos && <i />}</button>}
        <Exportar movil={movil} onCsv={() => exportarCsv(`menu-digital-${pestana}`, r, say)} />
      </div>
      {periodo === "personalizado" && (
        <div className="q-rp-cus">
          <label>Desde<input type="date" value={r.from} max={r.to} onChange={(e) => e.target.value && setSp({ desde: e.target.value, pagina: null })} /></label>
          <label>Hasta<input type="date" value={r.to} min={r.from} onChange={(e) => e.target.value && setSp({ hasta: e.target.value, pagina: null })} /></label>
        </div>
      )}
      {movil && conComparar && <div className="q-rp-cmpm">{cmpNombre ? `Comparando con ${cmpNombre.toLowerCase()}` : "Sin comparar"}</div>}

      {!ctx ? <CargaQC enPagina />
        : pestana === "platos" ? <PlatosTab c={ctx} />
        : pestana === "visitas" ? <VisitasTab c={ctx} />
        : pestana === "visitantes" ? <VisitantesTab c={ctx} />
        : pestana === "busquedas" ? <BusquedasTab c={ctx} />
        : pestana === "genio" ? <GenioTab c={ctx} />
        : pestana === "garzon" ? <GarzonTab c={ctx} />
        : <ResumenTab c={ctx} />}

      {movil && conComparar && sp.get("filtros") === "1" && (
        <div className="q-ov q-rp-sheet" onMouseDown={(e) => { if (e.target === e.currentTarget) setSp({ filtros: null }); }}>
          <div className="q-rp-sh" role="dialog" aria-modal="true" aria-label="Comparar con">
            <div className="q-rp-shh"><b>Comparar con</b><button className="q-btn q-ghost q-ico" onClick={() => setSp({ filtros: null })} aria-label="Cerrar"><X /></button></div>
            <div className="q-rp-opts">{COMPARAR.map(([k, l]) => <button key={k} className={cmpKey === k ? "on" : ""} onClick={() => setSp({ comparar: k === compararDefecto(periodo) ? null : k })}>{l}</button>)}</div>
            <div className="q-rp-shf"><Btn kind="pri" onClick={() => setSp({ filtros: null })}>Ver reporte</Btn></div>
          </div>
        </div>
      )}
      <Toast text={toast} />
    </div>
  );
}

/** Eje del gráfico: por día (o por hora si el período es un solo día). */
function etiqueta(c: Ctx, k: string, n: number) {
  if (c.r.from === c.r.to) return { label: `${k}h`, titulo: `${k}:00`, futuro: c.r.from === c.hoy && Number(k) > Number(new Date().toLocaleString("en-US", { timeZone: "America/Santiago", hour: "numeric", hour12: false })) };
  return { label: n > 7 ? String(Number(k.slice(8))) : diaSem(k), titulo: diaSem(k), futuro: k > c.hoy };
}
/** Horas con datos (de la primera a la última); si no hay, de 12 a 23. */
function rangoHoras(h: number[]) {
  const con = h.map((v, i) => (v ? i : -1)).filter((i) => i >= 0);
  if (!con.length) return { desde: 12, hasta: 23 };
  return { desde: Math.min(...con), hasta: Math.max(...con) };
}
function BarrasHoras({ horas, aria, que }: { horas: number[]; aria: string; que: [string, string] }) {
  const { desde, hasta } = rangoHoras(horas);
  const total = horas.reduce((a, b) => a + b, 0);
  if (!total) return <SinDatos t={`Sin ${que[1]} en este período`} txt="Prueba con un período más largo." />;
  const pico = horas.indexOf(Math.max(...horas));
  return (<>
    <p className="q-rp-sub">Lo más fuerte: <b>{pico}:00 a {pico + 1}:00</b> · {num(horas[pico])} {horas[pico] === 1 ? que[0] : que[1]}</p>
    <Barras aria={aria} alto={170} data={horas.slice(desde, hasta + 1).map((v, i) => ({ k: String(desde + i), label: `${desde + i}`, v, tip: <><b>{desde + i}:00 a {desde + i + 1}:00</b><br />{num(v)} {v === 1 ? que[0] : que[1]}</> }))} />
  </>);
}

// ── Resumen ─────────────────────────────────────────────────────────────
function ResumenTab({ c }: { c: Ctx }) {
  const extra: Record<string, string> = c.cmp ? { cfrom: c.cmp.from, cto: c.cmp.to } : {};
  const { data, error } = useJson<ResumenR>(url(c, "resumen", extra));
  if (!data) return <Cargando error={error} />;
  const a = data.actual, b = data.comparar;
  const cn = c.cmpNombre?.toLowerCase();
  const unDia = c.r.from === c.r.to;
  return (<>
    <div className="q-rp-k4"><Stats items={[
      { label: "Visitantes", value: num(a.visitantes), sub: <Delta a={a.visitantes} b={b?.visitantes} sufijo={cn ? ` vs ${cn}` : ""} /> },
      { label: "Visitas al menú", value: num(a.visitas), sub: b ? <Delta a={a.visitas} b={b.visitas} /> : a.visitantes ? `${(Math.round((a.visitas / a.visitantes) * 10) / 10).toLocaleString("es-CL")} por persona` : "—" },
      { label: "Tiempo en el menú", value: msTxt(a.duracionMs || null), sub: <Delta a={a.duracionMs} b={b?.duracionMs} /> },
      { label: "Pidieron en la mesa", value: num(a.conCuenta), sub: a.visitas ? `${pc(a.conCuenta, a.visitas)}% de las visitas` : "—" },
    ]} /></div>
    <Caja t={unDia ? "Visitas por hora" : "Visitas por día"} extra={<span className="q-rp-lg"><span><i />{c.r.nombre}</span>{data.serieComparar && <span><i className="b" />{c.cmpNombre}</span>}</span>}>
      <p className="q-rp-sub">Cada vez que alguien abre tu menú digital · <span className="q-rp-hd">pasa el mouse para ver el detalle</span><span className="q-rp-hm">toca una barra para ver el detalle</span></p>
      {!a.visitas && !b?.visitas ? <SinDatos t="Nadie abrió tu menú en este período" txt="Las visitas se cuentan cuando alguien escanea el QR de una mesa o abre el link de tu menú digital." /> :
        <Barras aria="Visitas al menú digital" data={(unDia ? data.serie.filter((_, i) => { const h = rangoHoras(data.horas); return i >= h.desde && i <= h.hasta; }) : data.serie).map((p) => {
          const e = etiqueta(c, p.k, data.serie.length);
          const cv = data.serieComparar?.[data.serie.indexOf(p)]?.visitas ?? null;
          return {
            k: p.k, label: e.label, sub: p.k === c.hoy ? "hoy" : undefined, v: e.futuro ? null : p.visitas, c: cv,
            tip: <><b>{e.titulo} · {num(p.visitas)} {p.visitas === 1 ? "visita" : "visitas"}</b><br />{num(p.visitantes)} {p.visitantes === 1 ? "persona" : "personas"}{cv != null ? ` · ${cn} ${num(cv)}` : ""}</>,
          };
        })} />}
    </Caja>
    <div className="q-rp-g2">
      <Caja t="De la visita a dejar sus datos">
        {!a.visitantes ? <SinDatos t="Sin visitantes en este período" txt="Aparecen apenas alguien abre tu menú." /> :
          <Embudo pasos={[{ l: "Abrieron el menú", n: a.visitantes }, { l: "Abrieron un plato", n: a.miraron }, { l: "Dejaron sus datos", n: a.registrados }]}
            nota="Personas distintas. «Dejaron sus datos» = se registraron o guardaron su cumpleaños en el menú." />}
      </Caja>
      <Caja t="Más datos del período">
        <div className="q-rp-kv">
          <div><span><b>Volvieron otro día</b><small>Ya habían abierto tu menú antes</small></span><strong>{num(a.volvieron)}{a.visitantes ? <small className="q-md-pc"> · {pc(a.volvieron, a.visitantes)}%</small> : null}</strong></div>
          <div><span><b>Guardaron su cumpleaños</b><small>Para mandarles un saludo</small></span><strong>{num(a.cumpleanos)}</strong></div>
          <div><span><b>Usaron el Genio</b><small>El asistente que recomienda según su dieta</small></span><strong>{num(a.genio)}</strong></div>
          <div><span><b>Platos que abre cada visita</b><small>En promedio</small></span><strong>{a.platosPorVisita.toLocaleString("es-CL")}</strong></div>
          <div><span><b>Llamadas al garzón</b><small>Desde el botón del menú</small></span><strong>{num(a.llamadas)}</strong></div>
        </div>
      </Caja>
    </div>
    <div className="q-rp-g2">
      <Caja t="A qué hora abren tu menú"><BarrasHoras horas={data.horas} aria="Visitas por hora del día" que={["visita", "visitas"]} /></Caja>
      <Caja t="Lo más mirado" extra={<button className="q-rp-ver" onClick={() => c.ir("platos")}>Ver platos →</button>}>
        <BarrasH fmtV={(n) => `${num(n)} ${n === 1 ? "visita" : "visitas"}`} rows={data.top.map((t) => ({ k: t.name, label: t.name, v: t.visitas }))} vacio="Nadie abrió un plato en este período" />
      </Caja>
    </div>
  </>);
}

// ── Platos ──────────────────────────────────────────────────────────────
function PlatosTab({ c }: { c: Ctx }) {
  const { data, error } = useJson<PlatosR>(url(c, "platos"));
  const cruce = useJson<Cruce>(c.toteat ? `/api/admin/analytics/carta-vs-caja?${new URLSearchParams({ restaurantId: c.rid, from: c.r.from, to: c.r.to })}` : null);
  const x = cruce.data && cruce.data.summary?.mappedDishes > 0 ? cruce.data : null;
  const ventas = useMemo(() => new Map((x?.rows || []).filter((f) => f.mapped).map((f) => [f.dishId, f.sales])), [x]);
  if (!data) return <Cargando error={error} />;
  const base = data.filas.map((f) => ({ ...f, ventas: ventas.has(f.id) ? (ventas.get(f.id) as number) : null }));
  const o = ordenTabla(c, base, {
    plato: { v: (f) => f.name, txt: true }, categoria: { v: (f) => f.categoria, txt: true }, visitas: { v: (f) => f.visitas }, pct: { v: (f) => f.pct },
    aperturas: { v: (f) => f.aperturas }, tiempo: { v: (f) => f.promMs }, ventas: { v: (f) => f.ventas }, sepiden: { v: (f) => (f.ventas != null && f.aperturas ? f.ventas / f.aperturas : null) },
  }, "visitas");
  const abiertos = base.filter((f) => f.visitas > 0);
  const top = [...abiertos].sort((p, q) => q.visitas - p.visitas)[0];
  const lento = [...abiertos].filter((f) => (f.promMs || 0) >= 1000 && f.aperturas >= 2).sort((p, q) => (q.promMs || 0) - (p.promMs || 0))[0];
  const nadie = base.filter((f) => f.activo && !f.nuevo && f.visitas === 0);
  const s = data.salud;
  return (<>
    <div className="q-rp-k4"><Stats items={[
      { label: "Platos abiertos", value: `${num(abiertos.length)} de ${num(base.filter((f) => f.activo).length)}`, sub: data.visitas ? `en ${num(data.visitas)} visitas` : "Sin visitas" },
      { label: "El más mirado", value: <span className="q-rp-kt">{top?.name || "—"}</span>, sub: top ? `${num(top.visitas)} visitas · ${top.pct.toLocaleString("es-CL")}%` : "Nadie abrió un plato" },
      { label: "Más rato mirando", value: <span className="q-rp-kt">{lento?.name || "—"}</span>, sub: lento ? `${msTxt(lento.promMs)} en promedio` : "—" },
      { label: "Nadie lo abrió", value: num(nadie.length), tone: nadie.length ? "warn" : undefined, sub: nadie.length ? "platos con más de 7 días" : "Todos tuvieron visitas" },
    ]} /></div>

    {data.porHorario.length > 0 && (
      <Caja t="El plato estrella de cada momento del día">
        <p className="q-rp-sub">El que más abren en cada horario{x ? " y cuántos se vendieron" : ""}.</p>
        <div className="q-md-hor">{data.porHorario.map((p) => (
          <div key={p.key}>
            <small>{p.label} <em>{p.hint} h</em></small>
            {p.photo ? <img src={p.photo} alt="" /> : <span className="q-md-ph">{initials(p.name)}</span>}
            <b>{p.name}</b>
            <span>{num(p.count)} visitas{p.sales > 0 ? ` · ${num(p.sales)} vendidos` : ""}</span>
          </div>
        ))}</div>
      </Caja>
    )}

    <Caja t="Todos los platos" className="q-rp-tw" extra={<span className="q-rp-sw">Desliza →</span>}>
      {!base.length ? <SinDatos t="Tu carta no tiene platos" txt="Agrega platos en Mi carta y aparecerán aquí." accion={<Link className="q-rp-ver" href="/panel/menus">Ir a Mi carta →</Link>} /> : (
        <div className="q-rp-sc"><table className="q-rp-t">
          <thead><tr>{o.th("plato", "Plato", "fx")}{o.th("categoria", "Categoría", "fx")}{o.th("visitas", "Visitas que lo abren")}{o.th("pct", "% de las visitas")}{o.th("aperturas", "Veces abierto")}{o.th("tiempo", "Tiempo mirando")}
            {x && o.th("ventas", "Vendidos")}{x && o.th("sepiden", "Se piden")}</tr></thead>
          <tbody>{o.filas.slice(0, 300).map((f) => (
            <tr key={f.id}><td className="fx"><b>{f.name}</b>{!f.activo && <small>oculto</small>}{f.nuevo && <small>nuevo</small>}</td><td className="fx q-md-cat">{f.categoria || "—"}</td>
              <td>{f.visitas ? num(f.visitas) : <span className="q-md-0">0</span>}</td><td>{f.pct ? `${f.pct.toLocaleString("es-CL")}%` : "—"}</td><td>{num(f.aperturas)}</td><td>{msTxt(f.promMs)}</td>
              {x && <td>{f.ventas == null ? "—" : num(f.ventas)}</td>}{x && <td>{f.ventas != null && f.aperturas ? `${pc(f.ventas, f.aperturas)}%` : "—"}</td>}</tr>
          ))}</tbody>
        </table></div>
      )}
    </Caja>
    <p className="q-rp-nota">«Visitas que lo abren» cuenta cada visita una sola vez aunque abra el plato varias veces. «Tiempo mirando» es el promedio con el plato abierto.{x ? " «Se piden» = de cada 100 veces que lo abren, cuántos se venden (ventas de Toteat; puede pasar de 100% si lo piden directo al garzón)." : ""}</p>

    <div className="q-rp-g2">
      <Caja t="Dónde se quedan más rato">
        <BarrasH fmtV={(n) => `${n}%`} rows={data.categorias.slice(0, 8).map((k) => ({ k: k.name, label: k.name, v: k.pct, sub: msTxt(k.totalMs) + " en total" }))} vacio="Sin datos de categorías en este período" />
      </Caja>
      <Caja t="Qué le falta a tu carta" extra={<Link className="q-rp-ver" href="/panel/menus">Ir a Mi carta →</Link>}>
        {!s ? <p className="q-rp-vac">Sin datos.</p> : (<>
          <p className="q-rp-sub">Carta completa al <b>{s.healthScore}%</b> · {num(s.total)} platos visibles</p>
          <div className="q-rp-kv">
            {([["Sin foto", s.withoutPhoto, "Los platos con foto se abren más"], ["Sin descripción", s.withoutDescription, "Cuenta qué lleva y cómo se sirve"], ["Descripción muy corta", s.weakDescription, "Menos de 20 letras"], ["Sin precio", s.withoutPrice, "Se ven con $0"]] as [string, Salud, string][]).map(([l, v, h]) => (
              <div key={l}><span><b>{l}</b><small>{v.count ? v.samples.map((p) => p.name).join(", ") + (v.count > v.samples.length ? "…" : "") : h}</small></span><strong className={v.count ? "q-warn" : "q-up"}>{v.count ? num(v.count) : "✓"}</strong></div>
            ))}
          </div>
        </>)}
      </Caja>
    </div>

    {x && (<>
      <Caja t="Carta vs caja (Toteat)">
        <p className="q-rp-sub">{num(x.summary.mappedDishes)} de {num(x.summary.totalDishes)} platos conectados a la caja · {num(x.summary.totalOpens)} veces abiertos · {num(x.summary.totalSales)} vendidos</p>
        <div className="q-rp-g2 q-md-in">
          <div><div className="q-md-st up">Los abren y los piden</div><ListaCruce filas={x.insights.estrellas} vacio="Todavía ningún plato se abre y se pide lo suficiente." /></div>
          <div><div className="q-md-st dn">Los abren y casi nadie los pide</div><ListaCruce filas={x.insights.fantasmas} vacio="Ningún plato muy abierto se queda sin vender." /></div>
        </div>
      </Caja>
      <div className="q-rp-g2">
        <Caja t="Sin conectar a la caja">
          <p className="q-rp-sub">Platos que abren harto pero no sabemos si se venden: conéctalos en Integraciones › Toteat.</p>
          {x.insights.sospechosos.length ? <div className="q-rp-kv">{x.insights.sospechosos.map((f) => <div key={f.dishId}><span><b>{f.name}</b>{f.avgDetailMs > 0 && <small>{msTxt(f.avgDetailMs)} mirando</small>}</span><strong>{num(f.opens)} veces</strong></div>)}</div> : <p className="q-rp-vac">Todos los platos que abren están conectados.</p>}
        </Caja>
        <Caja t="Vendidos fuera de la carta">
          <p className="q-rp-sub">Se vendieron en caja pero no están en tu menú digital (combos, extras, delivery…).</p>
          {x.orphans.length ? <div className="q-rp-pills">{x.orphans.slice(0, 24).map((p) => <span key={p.toteatId}>{p.name} <b>×{num(p.sales)}</b></span>)}</div> : <p className="q-rp-vac">Nada vendido fuera de la carta.</p>}
        </Caja>
      </div>
    </>)}
  </>);
}
function ListaCruce({ filas, vacio }: { filas: CruceFila[]; vacio: string }) {
  if (!filas.length) return <p className="q-rp-vac" style={{ margin: "4px 0 0" }}>{vacio}</p>;
  return <div className="q-rp-kv" style={{ padding: 0 }}>{filas.map((f) => (
    <div key={f.dishId}><span><b>{f.name}</b><small>{num(f.opens)} veces abierto · {num(f.sales)} vendidos</small></span><strong>{f.conversionPct ?? 0}%</strong></div>
  ))}</div>;
}

// ── Visitas (una por una) ───────────────────────────────────────────────
function VisitasTab({ c }: { c: Ctx }) {
  const pagina = Math.max(1, parseInt(c.sp.get("pagina") || "1", 10) || 1);
  const solo = c.sp.get("solo") === "1";
  const visitante = c.sp.get("visitante");
  const extra: Record<string, string> = { pagina: String(pagina) };
  if (solo) extra.solo = "1";
  if (visitante) extra.visitante = visitante;
  const { data, error } = useJson<VisitasR>(url(c, "visitas", extra));
  const [ultimo, setUltimo] = useState<VisitasR | null>(null);
  useEffect(() => { if (data) setUltimo(data); }, [data]);
  const d = data || ultimo;
  if (!d) return <Cargando error={error} />;
  const o = ordenTabla(c, d.filas, {
    hora: { v: (v) => (v.hora ? Number(v.hora.replace(/\D/g, "")) : null) }, quien: { v: (v) => v.nombre || "~" + v.anon, txt: true }, duracion: { v: (v) => v.duracionMs },
    platos: { v: (v) => v.platos.length }, garzon: { v: (v) => v.llamadas.length }, dias: { v: (v) => v.diasQueVino },
  }, "hora");
  const filas = o.filas;
  const sel = d.filas.find((v) => v.id === c.sp.get("visita")) || null;
  const nombreVisitante = visitante ? (d.filas[0]?.nombre || `Visitante ${d.filas[0]?.anon || ""}`) : null;
  return (<>
    {visitante && (
      <div className="q-md-ban"><span>Viendo todas las visitas de <b>{nombreVisitante}</b></span><Btn onClick={() => c.setSp({ visitante: null, pagina: null, visita: null })}>Ver todas</Btn></div>
    )}
    <div className="q-md-vh">
      <span>{num(d.total)} {d.total === 1 ? "visita" : "visitas"}{d.paginas > 1 ? ` · página ${d.pagina} de ${d.paginas}` : ""}{!data && " · cargando…"}</span>
      {!visitante && <label className="q-md-chk"><input type="checkbox" checked={solo} onChange={(e) => c.setSp({ solo: e.target.checked ? "1" : null, pagina: null })} />Solo con actividad</label>}
    </div>
    <Caja t="Visitas al menú" className="q-rp-tw" extra={<span className="q-rp-sw">Desliza →</span>}>
      {!d.filas.length ? <SinDatos t={solo ? "Ninguna visita con actividad" : "Nadie abrió tu menú en este período"} txt={solo ? "Quita «Solo con actividad» para ver también las visitas cortas." : "Prueba con un período más largo."} /> : (
        <div className="q-rp-sc"><table className="q-rp-t q-md-vt">
          <thead><tr>{o.th("hora", "Cuándo", "fx")}{o.th("quien", "Visitante", "fx")}{o.th("duracion", "Duración")}{o.th("platos", "Platos abiertos")}<th>Genio</th>{o.th("garzon", "Garzón")}{o.th("dias", "Días que vino")}<th className="fx">Por dónde</th></tr></thead>
          <tbody>{filas.map((v) => (
            <tr key={v.id} onClick={() => c.setSp({ visita: v.id })} className={v.sospechosa ? "sus" : ""}>
              <td className="fx"><b>{v.hora ? diaSem(v.hora.slice(0, 10)) : "—"}</b> <small>{v.hora?.slice(11, 16)}</small></td>
              <td className="fx"><button className="q-md-who" onClick={(e) => { e.stopPropagation(); c.setSp({ visita: v.id }); }}>{v.nombre || `Visitante ${v.anon}`}</button>{v.sospechosa && <small>sospechosa</small>}</td>
              <td>{msTxt(v.duracionMs)}</td><td>{v.platos.length || <span className="q-md-0">0</span>}</td>
              <td>{v.genio === "completo" ? "✓ Completo" : v.genio === "abrio" ? "Lo abrió" : "—"}</td>
              <td>{v.llamadas.length || "—"}</td><td>{v.diasQueVino > 1 ? `${v.diasQueVino} días` : "Primera vez"}</td>
              <td className="fx q-md-cat">{[v.qr ? `QR${v.mesa ? " " + v.mesa : ""}` : "Link", v.dispositivo ? DISPOSITIVO[v.dispositivo] || v.dispositivo : null].filter(Boolean).join(" · ")}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </Caja>
    {d.paginas > 1 && (
      <div className="q-md-pag">
        <Btn disabled={pagina <= 1} onClick={() => c.setSp({ pagina: pagina - 1 <= 1 ? null : String(pagina - 1), orden: null, dir: null })}><ChevronLeft />Más nuevas</Btn>
        <span>{pagina} / {d.paginas}</span>
        <Btn disabled={pagina >= d.paginas} onClick={() => c.setSp({ pagina: String(pagina + 1), orden: null, dir: null })}>Más antiguas<ChevronRight /></Btn>
      </div>
    )}
    <p className="q-rp-nota">Ordenar por columna ordena la página que estás viendo. «Sospechosa» = muy corta y sin actividad (bots, pruebas o un escaneo por error).</p>
    <Panel open={!!sel} onClose={() => c.setSp({ visita: null })} title={sel ? sel.nombre || `Visitante ${sel.anon}` : ""} lead={sel ? <Av text={sel.nombre ? initials(sel.nombre) : "?"} /> : undefined}
      footer={sel && !visitante ? <Btn kind="pri" onClick={() => c.setSp({ visitante: sel.guestId, visita: null, pagina: null, solo: null, orden: null, dir: null })}>Ver todas sus visitas</Btn> : undefined}>
      {sel && <DetalleVisita v={sel} />}
    </Panel>
  </>);
}
function DetalleVisita({ v }: { v: Visita }) {
  return (<>
    <div className="q-sec">
      <div className="q-md-tags">
        <Pill tone="amber">{cuando(v.hora)}</Pill>
        {v.diasQueVino > 1 ? <Pill tone="ok">Vino {v.diasQueVino} días</Pill> : <Pill>Primera vez</Pill>}
        <Pill>{v.qr ? `Escaneó el QR${v.mesa ? ` · ${v.mesa}` : ""}` : "Entró por el link"}</Pill>
        {v.dispositivo && <Pill>{DISPOSITIVO[v.dispositivo] || v.dispositivo}</Pill>}
        {v.idioma && <Pill>{IDIOMA[v.idioma] || v.idioma.toUpperCase()}</Pill>}
        {v.cumpleanos && <Pill tone="ok">Guardó su cumpleaños</Pill>}
        {v.genio && <Pill tone={v.genio === "completo" ? "ok" : "warn"}>{v.genio === "completo" ? "Completó el Genio" : "Abrió el Genio"}</Pill>}
        {v.sospechosa && <Pill tone="dn">Sospechosa</Pill>}
      </div>
      <Stats items={[{ label: "Duración", value: msTxt(v.duracionMs) }, { label: "Platos", value: num(v.platos.length) }, { label: "Garzón", value: num(v.llamadas.length) }]} />
    </div>
    <div className="q-sec"><h4>Platos que abrió</h4>
      {v.platos.length ? <div className="q-rp-kv" style={{ padding: 0 }}>{v.platos.map((p, i) => <div key={i}><span><b>{p.name}</b></span><strong>{msTxt(p.ms)}</strong></div>)}</div> : <p className="q-rp-vac" style={{ margin: 0 }}>No abrió ningún plato.</p>}
    </div>
    {v.categorias.length > 0 && <div className="q-sec"><h4>Categorías que recorrió</h4><div className="q-rp-pills" style={{ padding: 0 }}>{v.categorias.map((k, i) => <span key={i}>{k.name}{k.ms > 1000 && <b>{msTxt(k.ms)}</b>}</span>)}</div></div>}
    {v.busquedas.length > 0 && <div className="q-sec"><h4>Lo que buscó</h4><div className="q-rp-pills" style={{ padding: 0 }}>{v.busquedas.map((q, i) => <span key={i}>«{q}»</span>)}</div></div>}
    {v.llamadas.length > 0 && <div className="q-sec"><h4>Llamó al garzón</h4><div className="q-rp-kv" style={{ padding: 0 }}>{v.llamadas.map((l, i) => <div key={i}><span><b>{l.mesa || "Sin mesa"}</b><small>{cuando(l.hora, false)}</small></span><strong className={l.seg == null ? "q-dn" : ""}>{l.seg == null ? "Sin atender" : `fue en ${segTxt(l.seg)}`}</strong></div>)}</div></div>}
  </>);
}

// ── Visitantes ──────────────────────────────────────────────────────────
function VisitantesTab({ c }: { c: Ctx }) {
  const { data: d, error } = useJson<VisitantesR>(url(c, "visitantes"));
  if (!d) return <Cargando error={error} />;
  const totalLlegada = d.llegada.qrScans + d.llegada.direct;
  return (<>
    <div className="q-rp-k4"><Stats items={[
      { label: "Visitantes", value: num(d.visitantes), sub: d.visitantes ? `${d.visitasPorPersona.toLocaleString("es-CL")} visitas por persona` : "—" },
      { label: "Volvieron otro día", value: num(d.volvieron), sub: d.visitantes ? `${pc(d.volvieron, d.visitantes)}% de los visitantes` : "—" },
      { label: "Dejaron sus datos", value: num(d.registrados), sub: d.visitantes ? `${pc(d.registrados, d.visitantes)}% de los visitantes` : "—" },
      { label: "Guardaron su cumpleaños", value: num(d.cumpleanos), sub: <Link className="q-rp-ver" href="/panel/clientes">Ver clientes →</Link> },
    ]} /></div>
    <div className="q-rp-g2">
      <Caja t="Cuántos vuelven">
        {!d.visitantes ? <SinDatos t="Sin visitantes en este período" txt="Aparecen apenas alguien abre tu menú." /> :
          <Embudo pasos={[{ l: "Visitantes", n: d.visitantes }, { l: "Volvieron otro día", n: d.volvieron }, { l: "Dejaron sus datos", n: d.registrados }]} />}
      </Caja>
      <Caja t="Cuándo llegan">
        {!d.momentos.some((m) => m.count) ? <p className="q-rp-vac">Sin visitas en este período.</p> :
          <Barras aria="Visitas por momento del día" alto={150} data={d.momentos.map((m) => ({ k: m.key, label: m.label, sub: m.hint, v: m.count, tip: <><b>{m.label} ({m.hint} h)</b><br />{num(m.count)} visitas</> }))} />}
      </Caja>
    </div>
    <div className="q-rp-g2">
      <Caja t="Cómo llegan">
        <BarrasH fmtV={(n) => `${pc(n, totalLlegada)}%`} rows={totalLlegada ? [{ k: "qr", label: "Escaneando el QR", v: d.llegada.qrScans, sub: `${num(d.llegada.qrScans)} visitas` }, { k: "link", label: "Con el link", v: d.llegada.direct, sub: `${num(d.llegada.direct)} visitas` }] : []} />
        <div className="q-md-sep" />
        <BarrasH fmtV={num} rows={d.llegada.devices.map((x) => ({ k: x.name, label: DISPOSITIVO[x.name] || x.name, v: x.count }))} vacio="Sin datos de dispositivo" />
      </Caja>
      <Caja t="En qué idioma leen tu carta">
        <BarrasH fmtV={num} rows={d.idiomas.map((x) => ({ k: x.code, label: IDIOMA[x.code] || x.code.toUpperCase(), v: x.count }))} vacio="Sin datos de idioma" />
      </Caja>
    </div>
    <div className="q-rp-g2">
      <Caja t="Qué comen">
        <p className="q-rp-sub">{d.dietas.totalDietGuests ? `${num(d.dietas.totalDietGuests)} personas contaron su dieta` : "Lo cuentan en el Genio o al registrarse"}</p>
        <BarrasH fmtV={num} rows={d.dietas.diets.map((x) => ({ k: x.key, label: DIETA[x.key] || x.label, v: x.count }))} vacio="Nadie contó su dieta en este período" />
      </Caja>
      <Caja t="Qué no pueden comer">
        <BarrasH fmtV={num} rows={d.dietas.restrictions.map((x) => ({ k: x.name, label: x.label || restr(x.name), v: x.count }))} vacio="Nadie marcó restricciones en este período" />
        <p className="q-rp-sub" style={{ marginTop: 8 }}>Ideas para marcar platos o agregar filtros en tu menú.</p>
      </Caja>
    </div>
  </>);
}

// ── Búsquedas ───────────────────────────────────────────────────────────
function BusquedasTab({ c }: { c: Ctx }) {
  const { data: d, error } = useJson<BusqR>(url(c, "busquedas"));
  if (!d) return <Cargando error={error} />;
  const ver = c.sp.get("ver") === "sin-resultado" ? "sin-resultado" : "todas";
  const base = ver === "sin-resultado" ? d.filas.filter((f) => f.sinResultado > 0) : d.filas;
  const o = ordenTabla(c, base, {
    busqueda: { v: (f) => f.query, txt: true }, veces: { v: (f) => f.veces }, personas: { v: (f) => f.personas }, sin: { v: (f) => f.sinResultado }, ultima: { v: (f) => f.ultima },
  }, "veces");
  const nada = [...d.filas].filter((f) => f.sinResultado > 0).sort((a, b) => b.sinResultado - a.sinResultado).slice(0, 12);
  return (<>
    <div className="q-rp-k3"><Stats items={[
      { label: "Búsquedas", value: num(d.total), sub: `${num(d.distintas)} palabras distintas` },
      { label: "Sin resultado", value: num(d.sinResultado), tone: d.sinResultado ? "warn" : undefined, sub: d.total ? `${pc(d.sinResultado, d.total)}% de las búsquedas` : "—" },
      { label: "La más buscada", value: <span className="q-rp-kt">{d.filas[0] ? `«${d.filas[0].query}»` : "—"}</span>, sub: d.filas[0] ? `${num(d.filas[0].veces)} veces · ${num(d.filas[0].personas)} personas` : "Nadie buscó" },
    ]} /></div>
    <Caja t="Lo que buscan y no encuentran">
      {nada.length ? (<>
        <div className="q-rp-pills">{nada.map((s) => <span key={s.query}>«{s.query}» <b>{s.sinResultado}</b></span>)}</div>
        <p className="q-rp-sub" style={{ marginTop: 10 }}>Ideas para agregar a la carta o a los filtros.</p>
      </>) : <p className="q-rp-vac">{d.total ? "Todas las búsquedas encontraron algo." : "Nadie buscó en tu menú en este período."}</p>}
    </Caja>
    <Caja t="Todas las búsquedas" className="q-rp-tw" extra={<span className="q-rp-ser">{([["todas", "Todas"], ["sin-resultado", "Sin resultado"]] as const).map(([k, l]) => <button key={k} className={ver === k ? "on" : ""} onClick={() => c.setSp({ ver: k === "todas" ? null : k })}>{l}</button>)}</span>}>
      {!base.length ? <SinDatos t={ver === "sin-resultado" ? "Ninguna búsqueda sin resultado" : "Nadie buscó en este período"} txt="Las búsquedas se cuentan cuando alguien escribe en el buscador de tu menú digital." /> : (<>
        <div className="q-rp-sc"><table className="q-rp-t">
          <thead><tr>{o.th("busqueda", "Búsqueda", "fx")}{o.th("veces", "Veces")}{o.th("personas", "Personas")}{o.th("sin", "Sin resultado")}{o.th("ultima", "Última vez")}</tr></thead>
          <tbody>{o.filas.map((f) => (
            <tr key={f.query}><td className="fx"><b>«{f.query}»</b></td><td>{num(f.veces)}</td><td>{num(f.personas)}</td><td>{f.sinResultado ? <span className="q-warn">{num(f.sinResultado)}</span> : "—"}</td><td>{f.ultima ? `${diaCorto(f.ultima.slice(0, 10))} · ${f.ultima.slice(11, 16)}` : "—"}</td></tr>
          ))}</tbody>
        </table></div>
      </>)}
    </Caja>
  </>);
}

// ── Genio ───────────────────────────────────────────────────────────────
function GenioTab({ c }: { c: Ctx }) {
  const { data: g, error } = useJson<GenioR>(url(c, "genio"));
  if (!g) return <Cargando error={error} />;
  const f = g.funnel, rc = g.recomendaciones;
  const con = g.withGenio, sin = g.withoutGenio;
  const filas: [string, (m: GenioM) => string, (m: GenioM) => number][] = [
    ["Platos que abre", (m) => m.avgDishesViewed.toLocaleString("es-CL"), (m) => m.avgDishesViewed],
    ["Tiempo en el menú", (m) => msTxt(m.avgDurationMs), (m) => m.avgDurationMs],
    ["Dejan sus datos", (m) => `${m.conversionRate}%`, (m) => m.conversionRate],
    ["Vuelven otro día", (m) => `${m.returnRate}%`, (m) => m.returnRate],
  ];
  return (<>
    <div className="q-rp-k4"><Stats items={[
      { label: "Abrieron el Genio", value: num(f.starts), sub: con.sessionCount + sin.sessionCount ? `${pc(con.sessionCount, con.sessionCount + sin.sessionCount)}% de las visitas` : "—" },
      { label: "Contaron su dieta", value: num(f.dietMarked), sub: f.starts ? `${f.dietRate}% de los que lo abrieron` : "—" },
      { label: "Lo terminaron", value: num(f.completed), sub: f.starts ? `${f.completionRate}% de los que lo abrieron` : "—" },
      { label: "Recomendaciones tocadas", value: num(rc.tocadas), sub: rc.mostradas ? `${pc(rc.tocadas, rc.mostradas)}% de ${num(rc.mostradas)} mostradas` : "Sin recomendaciones" },
    ]} /></div>
    <div className="q-rp-g2">
      <Caja t="Del Genio a la recomendación">
        {!f.starts ? <SinDatos t="Nadie abrió el Genio en este período" txt="El Genio aparece en tu menú digital y recomienda platos según la dieta y los gustos de cada persona." /> :
          <Embudo pasos={[{ l: "Abrieron el Genio", n: f.starts }, { l: "Contaron su dieta", n: f.dietMarked }, { l: "Lo terminaron", n: f.completed }]} />}
      </Caja>
      <Caja t="Con Genio vs sin Genio">
        {!con.sessionCount ? <p className="q-rp-vac">Cuando alguien use el Genio, aquí ves si mira más platos y vuelve más.</p> : (
          <div className="q-md-vs">
            <div className="h"><span /><b>Con Genio</b><b>Sin Genio</b></div>
            {filas.map(([l, t, v]) => <div key={l}><span>{l}</span><b className={v(con) > v(sin) ? "q-up" : ""}>{t(con)}</b><b>{t(sin)}</b></div>)}
            <div className="n"><span>Visitas</span><b>{num(con.sessionCount)}</b><b>{num(sin.sessionCount)}</b></div>
          </div>
        )}
      </Caja>
    </div>
    <div className="q-rp-g2">
      <Caja t="Qué dieta marcan"><BarrasH fmtV={num} rows={g.dietDistribution.map((x) => ({ k: x.type, label: dieta(x.type), v: x.count }))} vacio="Nadie terminó el Genio en este período" /></Caja>
      <Caja t="Qué no pueden comer"><BarrasH fmtV={num} rows={g.restrictionsList.slice(0, 8).map((x) => ({ k: x.name, label: restr(x.name), v: x.count }))} vacio="Nadie marcó restricciones en este período" /></Caja>
    </div>
    <p className="q-rp-nota">Dieta y restricciones de quienes terminaron el Genio en el período. {g.favoritos ? `Además, marcaron ${num(g.favoritos)} ${g.favoritos === 1 ? "plato" : "platos"} como favorito.` : ""}</p>
  </>);
}

// ── Llamadas al garzón ──────────────────────────────────────────────────
function GarzonTab({ c }: { c: Ctx }) {
  const { data: d, error } = useJson<GarzonR>(url(c, "garzon"));
  if (!d) return <Cargando error={error} />;
  const o = ordenTabla(c, d.mesas, {
    mesa: { v: (m) => m.mesa, txt: true }, llamadas: { v: (m) => m.llamadas }, sin: { v: (m) => m.sinAtender }, resp: { v: (m) => m.promSeg },
  }, "llamadas");
  const unDia = c.r.from === c.r.to;
  const sin = d.total - d.atendidas;
  return (<>
    <div className="q-rp-k4"><Stats items={[
      { label: "Llamadas", value: num(d.total) },
      { label: "Atendidas", value: d.total ? `${pc(d.atendidas, d.total)}%` : "—", tone: d.total && pc(d.atendidas, d.total) < 80 ? "warn" : undefined, sub: `${num(d.atendidas)} de ${num(d.total)}` },
      { label: "Tiempo en ir a la mesa", value: segTxt(d.promSeg), tone: d.promSeg != null && d.promSeg > 180 ? "warn" : undefined, sub: "promedio de las atendidas" },
      { label: "Sin atender", value: num(sin), tone: sin ? "dn" : undefined, sub: "nadie las marcó como atendidas" },
    ]} /></div>
    <Caja t={unDia ? "Llamadas por hora" : "Llamadas por día"}>
      {!d.total ? <SinDatos t="Nadie llamó al garzón en este período" txt="Las llamadas llegan cuando un cliente toca «Llamar al garzón» en el menú digital." accion={<Link className="q-rp-ver" href="/panel/garzon">Ir a Llamar al garzón →</Link>} /> :
        <Barras aria="Llamadas al garzón" data={(unDia ? d.serie.filter((_, i) => { const h = rangoHoras(d.horas); return i >= h.desde && i <= h.hasta; }) : d.serie).map((p) => {
          const e = etiqueta(c, p.k, d.serie.length);
          return { k: p.k, label: e.label, sub: p.k === c.hoy ? "hoy" : undefined, v: e.futuro ? null : p.n, tip: <><b>{e.titulo} · {num(p.n)} {p.n === 1 ? "llamada" : "llamadas"}</b>{p.sin ? <><br />{num(p.sin)} sin atender</> : null}</> };
        })} />}
    </Caja>
    <div className="q-rp-g2">
      <Caja t="A qué hora llaman"><BarrasHoras horas={d.horas} aria="Llamadas por hora del día" que={["llamada", "llamadas"]} /></Caja>
      <Caja t="Mesas que más llaman" className="q-rp-tw" extra={<span className="q-rp-sw">Desliza →</span>}>
        {!d.mesas.length ? <p className="q-rp-vac" style={{ marginBottom: 14 }}>Sin llamadas en este período.</p> : (
          <div className="q-rp-sc"><table className="q-rp-t">
            <thead><tr>{o.th("mesa", "Mesa", "fx")}{o.th("llamadas", "Llamadas")}{o.th("sin", "Sin atender")}{o.th("resp", "Tiempo en ir")}</tr></thead>
            <tbody>{o.filas.slice(0, 50).map((m) => (
              <tr key={m.mesa}><td className="fx"><b>{m.mesa}</b></td><td>{num(m.llamadas)}</td><td>{m.sinAtender ? <span className="q-dn">{num(m.sinAtender)}</span> : "—"}</td><td>{segTxt(m.promSeg)}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </Caja>
    </div>
    {d.recientes.length > 0 && (
      <Caja t="Últimas llamadas" extra={<Link className="q-rp-ver" href="/panel/garzon">Ver en vivo →</Link>}>
        <div className="q-rp-kv">{d.recientes.slice(0, 12).map((l) => (
          <div key={l.id}><span><b>{l.mesa || "Sin mesa"}</b><small>{cuando(l.hora)}</small></span><strong className={l.seg == null ? "q-dn" : ""}>{l.seg == null ? "Sin atender" : `fue en ${segTxt(l.seg)}`}</strong></div>
        ))}</div>
      </Caja>
    )}
  </>);
}

function MdStyles() {
  return <style>{`
    .q-md .q-rp-t tbody tr:hover td{background:#FCFBF9}
    .q-md .q-rp-t td.fx small{margin-left:6px;font-size:11.5px;color:var(--mute)}
    .q-md-cat{color:var(--ink3)}
    .q-md-0{color:var(--mute)}
    .q-md-pc{font-weight:500;color:var(--ink3);font-size:12.5px}
    .q-md-hor{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;padding:2px 18px 0}
    .q-md-hor>div{display:flex;flex-direction:column;align-items:center;text-align:center;gap:5px;padding:12px 10px;border-radius:12px;background:#FAF9F7;border:1px solid var(--line);min-width:0}
    .q-md-hor small{font-size:12px;font-weight:700;color:var(--ink2)}.q-md-hor small em{font-style:normal;font-weight:500;color:var(--mute)}
    .q-md-hor img,.q-md-ph{width:56px;height:56px;border-radius:12px;object-fit:cover}
    .q-md-ph{display:grid;place-items:center;background:var(--amber-tint2);color:#8A5A00;font-weight:800}
    .q-md-hor b{font-size:13.5px;line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;max-width:100%}
    .q-md-hor span{font-size:12px;color:var(--ink3)}
    .q-md-in{padding:0 18px;gap:20px}.q-md-in>div{min-width:0}
    .q-md-st{font:600 11px var(--mono);letter-spacing:.06em;text-transform:uppercase;margin:4px 0 2px}.q-md-st.up{color:#15803D}.q-md-st.dn{color:#B91C1C}
    .q-md-sep{height:1px;background:var(--line);margin:8px 18px}
    .q-md-vs{display:flex;flex-direction:column;padding:0 18px}
    .q-md-vs>div{display:grid;grid-template-columns:1fr 96px 96px;gap:10px;align-items:center;padding:9px 0;border-top:1px solid #F3F1EC;font-size:13.5px}
    .q-md-vs>div.h{border-top:0;padding-top:2px;font:600 11px var(--mono);letter-spacing:.05em;text-transform:uppercase;color:var(--mute)}
    .q-md-vs>div>b{text-align:right;font-variant-numeric:tabular-nums}.q-md-vs>div.h>b{font-weight:600}
    .q-md-vs>div.n{color:var(--ink3);font-size:12.5px}.q-md-vs>div.n>b{font-weight:500}
    .q-md-ban{display:flex;align-items:center;justify-content:space-between;gap:12px;background:var(--amber-tint2);border:1px solid #F3DDB4;border-radius:12px;padding:10px 14px;margin-bottom:12px;font-size:13.5px}
    .q-md-vh{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:0 2px 10px;font-size:13px;color:var(--ink3)}
    .q-md-chk{display:inline-flex;align-items:center;gap:7px;font-weight:600;color:var(--ink2);cursor:pointer}
    .q-md-chk input{accent-color:var(--amber);width:16px;height:16px}
    .q-md-vt tbody tr{cursor:pointer}
    .q-md-vt tr.sus td{color:var(--mute)}
    .q-md-who{all:unset;cursor:pointer;font-weight:600;color:var(--ink)}
    .q-md-who:hover{text-decoration:underline;text-underline-offset:3px}
    .q-md-who:focus-visible{outline:2px solid var(--amber);outline-offset:2px;border-radius:4px}
    .q-md-pag{display:flex;align-items:center;justify-content:center;gap:12px;margin:0 0 10px;font-size:13px;color:var(--ink3)}
    .q-md-pag .q-btn:disabled{opacity:.45;cursor:default}
    .q-md-tags{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}
    .q-md .q-pan .q-rp-kv>div{padding:9px 0}
    .q-md .q-pan .q-stats>div:nth-child(3):last-child{grid-column:auto}
    .q-md .q-rp-t td.fx:first-child{white-space:normal;min-width:150px;max-width:300px}
    @media(max-width:700px){
      .q-md-hor{grid-template-columns:repeat(2,minmax(0,1fr));padding:2px 14px 0}
      .q-md-in{grid-template-columns:1fr;gap:10px}
      .q-md-vs>div{grid-template-columns:1fr 78px 78px}
      .q-md-ban{flex-direction:column;align-items:flex-start}
      .q-md .q-rp-t td.fx:first-child{max-width:180px}
    }
  `}</style>;
}

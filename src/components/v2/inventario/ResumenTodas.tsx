"use client";
// Inventario › Resumen con «Todas las sucursales» (dueño, dic 2026): una fila por bodega para comparar de un vistazo
// (costo de lo vendido vs meta, consumo, valor en bodega y alertas). Usa el mismo /api/panel/bodega/resumen de cada
// sucursal; las sucursales que comparten bodega salen en una sola fila (no se cuentan dos veces).
import { useEffect, useState } from "react";
import { AlertTriangle, ChevronRight, Plus } from "lucide-react";
import { Box, Btn, Empty, PageHead, Seg, Stats, V2Styles, fmt } from "@/components/v2/ui";
import CargaQC from "@/components/v2/CargaQC";

type Local = { id: string; name: string; commune?: string | null };
type Periodo = "hoy" | "semana" | "mes";
type Kpis = { valorBodega?: number; consumo: number; consumoAntes: number; ventas: number; ventasConReceta: number; cobertura: number | null; foodCost: number | null; metaFoodCost: number; pedidos: number };
type Resp = { bodegaId?: string; kpis: Kpis; alertas: { tono: string; titulo: string }[]; conStock: boolean; descuentoAuto: boolean };
type Fila = { bodegaId: string; locales: Local[]; r: Resp };

const PER: Record<Periodo, string> = { hoy: "hoy", semana: "en los últimos 7 días", mes: "en los últimos 30 días" };
const pctTxt = (n: number) => (Math.round(n * 1000) / 10).toLocaleString("es-CL") + "%";

function leerPeriodo(): Periodo {
  try { const p = new URLSearchParams(window.location.search).get("periodo"); return p === "hoy" || p === "mes" ? p : "semana"; } catch { return "semana"; }
}

export default function ResumenTodas({ locales, onElegir }: { locales: Local[]; onElegir: (id: string) => void }) {
  const [periodo, setPeriodo] = useState<Periodo>("semana");
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [fallaron, setFallaron] = useState(0);
  useEffect(() => { setPeriodo(leerPeriodo()); }, []);
  const key = locales.map((l) => l.id).join(",");

  useEffect(() => {
    let vivo = true;
    setFilas(null);
    Promise.all(locales.map((l) => fetch(`/api/panel/bodega/resumen?restaurantId=${l.id}&periodo=${periodo}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d: Resp | null) => ({ l, d }))))
      .then((res) => {
        if (!vivo) return;
        const porBodega = new Map<string, Fila>();
        let malos = 0;
        for (const { l, d } of res) {
          if (!d?.kpis) { malos++; continue; }
          const k = d.bodegaId || l.id;
          const f = porBodega.get(k);
          if (f) f.locales.push(l); else porBodega.set(k, { bodegaId: k, locales: [l], r: d });
        }
        setFallaron(malos);
        setFilas([...porBodega.values()].sort((a, b) => b.r.kpis.consumo - a.r.kpis.consumo));
      });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, periodo]);

  const cambiarPeriodo = (v: Periodo) => {
    const url = new URL(window.location.href);
    if (v === "semana") url.searchParams.delete("periodo"); else url.searchParams.set("periodo", v);
    window.history.replaceState(null, "", url.pathname + url.search);
    setPeriodo(v);
  };

  const head = <PageHead title="Resumen" lead="Todas tus sucursales juntas: cuánto gasta cada una según lo que vende, lo que tiene en bodega y lo que necesita atención."
    actions={<Btn kind="pri" onClick={() => (window.location.href = "/panel/bodega/compras/nueva")}><Plus />Registrar compra</Btn>} />;
  const filtro = <div className="q-rfil"><Seg value={periodo} onChange={cambiarPeriodo} options={[["hoy", "Hoy"], ["semana", "7 días"], ["mes", "30 días"]]} /></div>;
  if (!filas) return <div className="q"><V2Styles /><style>{CSS}</style>{head}{filtro}<CargaQC enPagina /></div>;
  if (!filas.length) return <div className="q"><V2Styles /><style>{CSS}</style>{head}{filtro}<Box><Empty title="No se pudo cargar el resumen" text="Vuelve a intentarlo en un momento." /></Box></div>;

  // Totales: el costo de lo vendido se pondera por las ventas con receta de cada bodega.
  const consumo = filas.reduce((s, f) => s + f.r.kpis.consumo, 0);
  const consumoAntes = filas.reduce((s, f) => s + f.r.kpis.consumoAntes, 0);
  const valor = filas.reduce((s, f) => s + (f.r.kpis.valorBodega || 0), 0);
  const conFc = filas.filter((f) => f.r.kpis.foodCost != null && f.r.kpis.ventasConReceta > 0);
  const vcr = conFc.reduce((s, f) => s + f.r.kpis.ventasConReceta, 0);
  const fc = vcr > 0 ? conFc.reduce((s, f) => s + f.r.kpis.foodCost! * f.r.kpis.ventasConReceta, 0) / vcr : null;
  const meta = filas[0].r.kpis.metaFoodCost;
  const tono = (x: number | null) => (x == null ? undefined : x > meta + 0.02 ? "dn" : x > meta ? "warn" : "up") as "dn" | "warn" | "up" | undefined;
  const alertas = (f: Fila) => f.r.alertas.filter((a) => a.tono !== "mute");
  const nAl = filas.reduce((s, f) => s + alertas(f).length, 0);
  const tr = consumoAntes > 0 ? Math.round(((consumo - consumoAntes) / consumoAntes) * 100) : null;

  return (
    <div className="q">
      <V2Styles /><style>{CSS}</style>
      {head}
      {filtro}
      <Stats items={[
        { label: "Consumo según ventas", value: fmt(consumo), sub: `sin IVA · ${tr == null ? PER[periodo] : `${tr > 0 ? "+" : ""}${tr}% vs el período anterior`}` },
        { label: "Costo de lo vendido", value: fc == null ? "—" : pctTxt(fc), tone: tono(fc), sub: `todas juntas · meta ${Math.round(meta * 100)}%` },
        { label: "Valor en bodega", value: fmt(valor), sub: "con IVA, al precio de compra (igual que Bodega)" },
        { label: "Alertas", value: nAl, tone: nAl ? "dn" : undefined, sub: nAl ? "toca una sucursal para verlas" : "todo en orden" },
      ]} />
      <Box>
        <div className="q-tt-h"><span>Sucursal</span><span>Costo de lo vendido</span><span>Consumo sin IVA</span><span>En bodega con IVA</span><span>Alertas</span><span /></div>
        {filas.map((f) => {
          const k = f.r.kpis, al = alertas(f);
          return (
            <button type="button" key={f.bodegaId} className="q-tt" onClick={() => onElegir(f.locales[0].id)}>
              <span className="q-tt-n">
                <b>{f.locales.map((l) => l.name).filter((n, i, a) => a.indexOf(n) === i).join(" + ")}</b>
                <small>{f.locales.map((l) => l.commune).filter(Boolean).join(" + ") || "—"}{f.locales.length > 1 ? " · bodega compartida" : ""}</small>
              </span>
              <span className={`q-tt-v ${tono(k.foodCost) || ""}`}><em>Costo</em>{k.foodCost == null ? "—" : pctTxt(k.foodCost)}</span>
              <span className="q-tt-v"><em>Consumo sin IVA</em>{fmt(k.consumo)}</span>
              <span className="q-tt-v"><em>Bodega con IVA</em>{f.r.conStock ? fmt(k.valorBodega || 0) : "sin compras"}</span>
              <span className={`q-tt-a${al.length ? " on" : ""}`}>{al.length ? <><AlertTriangle />{al.length}<small>{al[0].titulo}</small></> : "Todo en orden"}</span>
              <ChevronRight className="q-tt-c" />
            </button>
          );
        })}
      </Box>
      {fallaron > 0 && <p className="q-tt-nota">No pudimos cargar {fallaron === 1 ? "una sucursal" : `${fallaron} sucursales`}. Vuelve a intentarlo en un momento.</p>}
    </div>
  );
}

const CSS = `
.q-rfil{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}
.q-tt-h,.q-tt{display:grid;grid-template-columns:minmax(0,1.6fr) 1fr .9fr .9fr minmax(0,1.3fr) 16px;gap:12px;align-items:center;padding:12px 18px}
.q-tt-h{padding-top:2px;padding-bottom:8px;font-size:11.5px;font-weight:600;color:var(--ink3);text-transform:uppercase;letter-spacing:.03em;border-bottom:1px solid #F3F1EC}
.q-tt{width:100%;text-align:left;border:0;border-bottom:1px solid #F3F1EC;background:none;font:inherit;color:var(--ink2);cursor:pointer}
.q-tt:last-child{border-bottom:0}.q-tt:hover{background:#FFFBF0}
.q-tt-n{display:flex;flex-direction:column;min-width:0}.q-tt-n b{font-size:14px;color:var(--ink);font-weight:700}.q-tt-n small{font-size:12px;color:var(--ink3)}
.q-tt-v{font-weight:700;color:var(--ink);font-size:14px}.q-tt-v em{display:none}
.q-tt-v.up{color:#15803D}.q-tt-v.warn{color:#B45309}.q-tt-v.dn{color:#B42318}
.q-tt-a{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--ink3);min-width:0}
.q-tt-a.on{color:#B42318;font-weight:700}.q-tt-a svg{width:15px;height:15px;flex:none}
.q-tt-a small{font-weight:500;color:var(--ink3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.q-tt-c{width:16px;height:16px;color:var(--ink3)}
.q-tt-nota{font-size:13px;color:var(--ink3);margin:10px 2px}
@media(max-width:760px){
  .q-tt-h{display:none}
  .q-tt{grid-template-columns:1fr 1fr 1fr 16px;row-gap:8px}
  .q-tt-n{grid-column:1/4}.q-tt-c{grid-column:4;grid-row:1}
  .q-tt-v{display:flex;flex-direction:column;font-size:13.5px}.q-tt-v em{display:block;font-style:normal;font-size:11px;font-weight:500;color:var(--ink3)}
  .q-tt-a{grid-column:1/5}
}
`;

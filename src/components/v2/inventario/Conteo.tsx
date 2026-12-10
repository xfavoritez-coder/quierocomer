"use client";
// Inventario › Conteo físico (diseño nuevo, 004 «Inventario v61»).
// Pasos con su propia dirección: lista → ?paso=contar → ?paso=diferencias; detalle ?conteo=<id>.
// Conteo ciego según la configuración. Lo contado se guarda solo en el navegador (borrador).
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Package } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, Btn, Empty, PageHead, Panel, Row, Seg, Stats, Toast, V2Styles, fmt, qty, Girando } from "@/components/v2/ui";
import { CATEGORIA_LABEL, CATEGORIA_ORDER, UNIDAD_LABEL } from "@/lib/bodega/labels";

import CargaQC from "@/components/v2/CargaQC";
type Insumo = { id: string; nombre: string; categoria: string; familia: string | null; unidadBase: string; stockActual: number; precioConIva: number | null; ultimoPrecio: number | null };
type ConteoLite = { id: string; fecha: string; tipo: string; contadoPor: string | null; diferencia: number | null; _count: { lineas: number }; conDiferencia: number };
type ConteoDet = { id: string; fecha: string; tipo: string; contadoPor: string | null; diferencia: number | null; fotoUrl: string | null; lineas: { cantidad: number; stockSistema: number | null; valorizado: number | null; unidad: string; insumo: { id: string; nombre: string } }[] };

type FilaTR = { insumoId: string; nombre: string; unidad: string; inicio: number; compras: number; final: number; real: number; mermas: number; teorico: number; dif: number; valor: number; sinPrecio: boolean };
type TR = { desde: string; dias: number; filas: FilaTR[]; total: { real: number; teorico: number; mermas: number; dif: number }; sinVentas: boolean };

const TIPO: Record<string, string> = { SEMANAL: "Semanal", APERTURA: "Apertura", CIERRE_MES: "Cierre de mes" };
const u = (x: string) => UNIDAD_LABEL[x] || x.toLowerCase();
const precio = (i: Insumo) => i.precioConIva ?? (i.ultimoPrecio != null ? i.ultimoPrecio * 1.19 : 0);
const fecha = (s: string) => { const t = new Date(s).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long" }); return t[0].toUpperCase() + t.slice(1); };
const signo = (n: number) => (n < 0 ? "−" : "+") + fmt(Math.abs(n)).replace("−", "");

function useParam(key: string): [string | null, (v: string | null) => void] {
  const [v, setV] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setV(new URLSearchParams(window.location.search).get(key));
    read(); window.addEventListener("popstate", read); return () => window.removeEventListener("popstate", read);
  }, [key]);
  const set = useCallback((n: string | null) => {
    const url = new URL(window.location.href);
    if (n) url.searchParams.set(key, n); else url.searchParams.delete(key);
    window.history.pushState(null, "", url.pathname + url.search);
    setV(n);
  }, [key]);
  return [v, set];
}

export default function ConteoV2() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [paso, setPaso] = useParam("paso");
  const [detId, setDetId] = useParam("conteo");
  const [insumos, setInsumos] = useState<Insumo[] | null>(null);
  const [hist, setHist] = useState<ConteoLite[] | null>(null);
  const [cfg, setCfg] = useState<{ conteoCiego: boolean; recordatorioConteo: string | null } | null>(null);
  const [det, setDet] = useState<ConteoDet | null>(null);
  const [tr, setTr] = useState<TR | null | undefined>(undefined);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [tipo, setTipo] = useState<"SEMANAL" | "APERTURA" | "CIERRE_MES">("SEMANAL");
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const say = (t: string) => { setToast(t); setTimeout(() => setToast(null), 2800); };
  const KEY = `qc_conteo_borrador_${restaurantId}`;

  const load = useCallback(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/bodega/insumos?restaurantId=${restaurantId}`).then((r) => r.json()).then((d) => setInsumos(d.insumos || [])).catch(() => setInsumos([]));
    fetch(`/api/panel/bodega/conteo?restaurantId=${restaurantId}`).then((r) => r.json()).then((d) => setHist(d.conteos || [])).catch(() => setHist([]));
    fetch(`/api/panel/bodega/config?restaurantId=${restaurantId}`).then((r) => r.json()).then(setCfg).catch(() => setCfg({ conteoCiego: true, recordatorioConteo: null }));
  }, [restaurantId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { try { const s = localStorage.getItem(KEY); if (s) setVals(JSON.parse(s)); } catch {} }, [KEY]);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(vals)); } catch {} }, [KEY, vals]);
  useEffect(() => {
    if (!detId || !restaurantId) { setDet(null); return; }
    fetch(`/api/panel/bodega/conteo?restaurantId=${restaurantId}&id=${detId}`).then((r) => r.json()).then((d) => setDet(d.conteo || null)).catch(() => setDet(null));
    setTr(undefined);
    fetch(`/api/panel/bodega/conteo?restaurantId=${restaurantId}&id=${detId}&teorico=1`).then((r) => r.json()).then((d) => setTr(d.teoricoReal || null)).catch(() => setTr(null));
  }, [detId, restaurantId]);

  const num = (s?: string) => { if (s == null || s.trim() === "") return null; const n = Number(s.replace(",", ".")); return Number.isFinite(n) && n >= 0 ? n : null; };
  const grupos = useMemo(() => {
    const g: Record<string, Insumo[]> = {};
    (insumos || []).forEach((i) => { (g[i.categoria] ||= []).push(i); });
    return CATEGORIA_ORDER.filter((c) => g[c]).map((c) => [c, g[c]] as [string, Insumo[]]).concat(Object.keys(g).filter((c) => !CATEGORIA_ORDER.includes(c)).map((c) => [c, g[c]] as [string, Insumo[]]));
  }, [insumos]);
  const total = insumos?.length || 0;
  const contados = (insumos || []).filter((i) => num(vals[i.id]) != null).length;
  const difs = useMemo(() => (insumos || []).map((i) => { const c = num(vals[i.id]); return c == null ? null : { i, c, d: c - i.stockActual, v: (c - i.stockActual) * precio(i) }; })
    .filter((x): x is { i: Insumo; c: number; d: number; v: number } => !!x && Math.abs(x.d) > 1e-6).sort((a, b) => a.v - b.v), [insumos, vals]);
  const totalDif = difs.reduce((s, x) => s + x.v, 0);
  const valorBodega = (insumos || []).reduce((s, i) => s + Math.max(0, i.stockActual) * precio(i), 0);

  const confirmar = async () => {
    setSaving(true);
    const items = (insumos || []).map((i) => ({ insumoId: i.id, stockReal: num(vals[i.id]) })).filter((x) => x.stockReal != null);
    const r = await fetch("/api/panel/bodega/conteo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, items, tipo }) });
    const d = await r.json().catch(() => ({}));
    setSaving(false);
    if (!r.ok) { say(d.error || "No se pudo confirmar el conteo"); return; }
    setVals({}); try { localStorage.removeItem(KEY); } catch {}
    setPaso(null); load(); say("Listo. El stock quedó como lo contaste");
  };

  // ── Contar
  if (paso === "contar") {
    const ciego = cfg?.conteoCiego !== false;
    return (
      <div className="q">
        <V2Styles /><Styles />
        <div className="q-ctbar">
          <Btn onClick={() => setPaso(null)}><ChevronLeft />Salir</Btn>
          <div className="q-ctpr"><b>{contados} de {total} contados</b><span className="q-ctpb"><i style={{ width: `${total ? (contados / total) * 100 : 0}%` }} /></span></div>
        </div>
        <PageHead title="Conteo de hoy" lead={ciego ? "Anota lo que ves en la bodega. No te mostramos cuánto debería haber, para que el conteo sea honesto." : "Anota lo que ves en la bodega. Al lado ves lo que dice el sistema."} />
        {insumos === null ? <CargaQC enPagina /> : !total ? <Box><Empty title="No hay insumos para contar" text="Agrégalos en Stock." /></Box> : grupos.map(([cat, list]) => (
          <div key={cat}>
            <div className="q-rgh">{CATEGORIA_LABEL[cat] || cat}</div>
            <Box>{list.map((i) => {
              const has = num(vals[i.id]) != null;
              return (
                <div key={i.id} className={`q-ctrow${has ? " ok" : ""}`}>
                  <span className="q-row-t"><b>{i.nombre}</b><small>{ciego ? `en ${u(i.unidadBase)}` : `Sistema: ${qty(i.stockActual)} ${u(i.unidadBase)}`}</small></span>
                  <span className="q-ctin"><input inputMode="decimal" placeholder="—" value={vals[i.id] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [i.id]: e.target.value }))} aria-label={`Cantidad de ${i.nombre}`} /><em>{u(i.unidadBase)}</em></span>
                </div>
              );
            })}</Box>
          </div>
        ))}
        <div className="q-ctfoot"><span>{total - contados ? `Faltan ${total - contados}: si no los cuentas, quedan como están.` : "Contaste todo."}</span>
          <Btn kind="pri" disabled={!contados} onClick={() => setPaso("diferencias")}>Ver diferencias<ChevronRight /></Btn></div>
      </div>
    );
  }

  // ── Diferencias
  if (paso === "diferencias") {
    return (
      <div className="q">
        <V2Styles /><Styles />
        <div className="q-ctbar"><Btn onClick={() => setPaso("contar")}><ChevronLeft />Volver a contar</Btn></div>
        <PageHead title="Diferencias" lead="Lo que contaste contra lo que decía el sistema. Al confirmar, el stock queda como lo contaste." />
        <Stats items={[
          { label: "Diferencia total", value: signo(totalDif), tone: totalDif < 0 ? "dn" : undefined },
          { label: "Con diferencia", value: <>{difs.length} <small className="q-of">de {contados}</small></> },
          { label: "Sin contar", value: <>{total - contados} <small className="q-of">quedan igual</small></> },
        ]} />
        {difs.length ? <Box>{difs.map(({ i, c, d, v }) => (
          <div key={i.id} className="q-ctrow">
            <span className="q-row-t"><b>{i.nombre}</b><small>Sistema {qty(i.stockActual)} {u(i.unidadBase)} · contaste {qty(c)} {u(i.unidadBase)}</small></span>
            <span className={`q-ctd ${d < 0 ? "dn" : "up"}`}>{d < 0 ? "−" : "+"}{qty(Math.abs(d))} {u(i.unidadBase)}</span>
            <b className={`q-ctv${v < 0 ? " q-dn" : ""}`}>{signo(v)}</b>
          </div>
        ))}</Box> : <Box><Empty title="No hay diferencias" text="Todo lo que contaste calza con el sistema." /></Box>}
        <div className="q-box q-ctcf">
          <div><label>Tipo de conteo</label><Seg value={tipo} onChange={setTipo} options={[["SEMANAL", "Semanal"], ["APERTURA", "Apertura"], ["CIERRE_MES", "Cierre de mes"]]} /></div>
          <Btn kind="pri" disabled={saving} onClick={confirmar}>{saving ? "Ajustando…" : "Confirmar y ajustar el stock"}</Btn>
        </div>
        <p className="q-note">Si falta algo que se echó a perder, regístralo en <a className="q-link" href="/panel/bodega/mermas">Mermas</a> para saber por qué se pierde. Los ajustes por conteo no cambian el consumo promedio de «Alcanza para».</p>
      </div>
    );
  }

  // ── Lista
  const ult = hist?.[0];
  const REC: Record<string, string> = { diario: "Cada día", lunes: "Cada lunes", quincena: "Cada 15 días", fin_mes: "A fin de mes" };
  return (
    <div className="q">
      <V2Styles /><Styles />
      <PageHead title="Conteo físico" lead="Cuenta lo que hay de verdad en bodega. Se corrige el stock y ves dónde se pierde."
        actions={<Btn kind="pri" onClick={() => setPaso("contar")}><Package />{contados ? "Seguir contando" : "Empezar conteo"}</Btn>} />
      {hist === null ? <CargaQC enPagina /> : !ult ? (
        <Box><Empty title="Aún no has hecho un conteo" text="Contar una vez a la semana te muestra dónde se pierde stock." action={<Btn kind="pri" onClick={() => setPaso("contar")}>Empezar conteo</Btn>} /></Box>
      ) : (<>
        <div className="q-box q-ctlast">
          <div><small>Último conteo</small><b>{fecha(ult.fecha)}</b><span>{[TIPO[ult.tipo], ult.contadoPor, `${ult._count.lineas} insumos`].filter(Boolean).join(" · ")}</span></div>
          <div><small>Diferencia</small><b className={(ult.diferencia || 0) < 0 ? "q-dn" : ""}>{signo(ult.diferencia || 0)}</b><span>{valorBodega ? `${((Math.abs(ult.diferencia || 0) / valorBodega) * 100).toFixed(1).replace(".", ",")}% de lo que hay en bodega` : ""}</span></div>
          <div><small>Recordatorio</small><b>{REC[cfg?.recordatorioConteo || ""] || "Sin recordatorio"}</b><span><a className="q-link" href="/panel/bodega/configuracion">Cambiar</a></span></div>
        </div>
        <div className="q-rgh">Conteos anteriores</div>
        <Box>{hist.map((c) => (
          <Row key={c.id} onClick={() => setDetId(c.id)} lead={<span className="q-av">{new Date(c.fecha).getDate()}</span>}
            title={fecha(c.fecha)} sub={[TIPO[c.tipo], c.contadoPor, `${c._count.lineas} insumos`, `${c.conDiferencia} con diferencia`].filter(Boolean).join(" · ")}
            right={<><b className={(c.diferencia || 0) < 0 ? "q-dn" : ""}>{signo(c.diferencia || 0)}</b><small>diferencia</small></>} />
        ))}</Box>
      </>)}
      <Panel open={!!detId} onClose={() => setDetId(null)} title={det ? `Conteo del ${fecha(det.fecha).toLowerCase()}` : "Conteo"}
        footer={<Btn onClick={() => setDetId(null)}>Cerrar</Btn>}>
        {!det ? <Girando /> : (<>
          <div className="q-sec"><Stats items={[{ label: "Tipo", value: TIPO[det.tipo] }, { label: "Contó", value: det.contadoPor || "—" }, { label: "Diferencia", value: signo(det.diferencia || 0), tone: (det.diferencia || 0) < 0 ? "dn" : undefined }]} /></div>
          <div className="q-sec"><h4>Con diferencia</h4>
            {det.lineas.filter((l) => (l.valorizado || 0) !== 0).sort((a, b) => (a.valorizado || 0) - (b.valorizado || 0)).map((l) => (
              <div key={l.insumo.id} className="q-cpl"><span><b>{l.insumo.nombre}</b><small>Sistema {qty(l.stockSistema || 0)} {u(l.unidad)} · contó {qty(l.cantidad)} {u(l.unidad)}</small></span><b className={(l.valorizado || 0) < 0 ? "q-dn" : ""}>{signo(l.valorizado || 0)}</b></div>
            ))}
            <p className="q-note">Los otros {det.lineas.filter((l) => !l.valorizado).length} insumos estaban igual.</p>
          </div>
          <TeoricoReal tr={tr} />
        </>)}
      </Panel>
      <Toast text={toast} />
    </div>
  );
}

// Teórico vs real: lo que salió de verdad de la bodega desde el conteo anterior contra lo que explican ventas y mermas.
function TeoricoReal({ tr }: { tr: TR | null | undefined }) {
  const [todos, setTodos] = useState(false);
  if (tr === undefined) return <div className="q-sec"><h4>Teórico vs real</h4><Girando /></div>;
  if (!tr) return <div className="q-sec"><h4>Teórico vs real</h4><p className="q-note">Se calcula desde tu segundo conteo, con los insumos que contaste las dos veces: compara lo que usaste de verdad con lo que debió usarse según tus ventas y recetas.</p></div>;
  const faltan = tr.filas.filter((f) => f.dif > 1e-6);
  const lista = todos ? tr.filas : faltan.slice(0, 8);
  return (
    <div className="q-sec"><h4>Teórico vs real</h4>
      <p className="q-note" style={{ marginTop: 0 }}>Desde el conteo del {new Date(tr.desde).toLocaleDateString("es-CL", { day: "numeric", month: "long" })} ({tr.dias} {tr.dias === 1 ? "día" : "días"}). Uso real = lo que tenías + lo que compraste − lo que contaste ahora.</p>
      <Stats items={[
        { label: "Usaste de verdad", value: fmt(tr.total.real) },
        { label: "Según ventas", value: fmt(tr.total.teorico) },
        { label: "Mermas anotadas", value: fmt(tr.total.mermas) },
        { label: "Sin explicar", value: tr.total.dif > 0 ? fmt(tr.total.dif) : fmt(0), tone: tr.total.dif > 0 ? "dn" : undefined },
      ]} />
      {tr.sinVentas && <p className="q-note">No hubo ventas con receta en este período: el teórico queda en cero.</p>}
      {lista.map((f) => (
        <div key={f.insumoId} className="q-cpl"><span><b>{f.nombre}</b><small>Usaste {qty(f.real)} {u(f.unidad)} · según ventas {qty(f.teorico)}{f.mermas ? ` · mermas ${qty(f.mermas)}` : ""} {u(f.unidad)}</small></span>
          <b className={f.dif > 1e-6 ? "q-dn" : ""}>{f.dif > 1e-6 ? `+${qty(f.dif)} ${u(f.unidad)}` : "Calza"}{f.dif > 1e-6 && f.valor > 0 ? <small style={{ display: "block", textAlign: "right", fontWeight: 600 }}>{fmt(f.valor)}</small> : null}</b></div>
      ))}
      {!faltan.length && !todos && <p className="q-note">Nada sin explicar: lo que usaste calza con tus ventas y mermas.</p>}
      {tr.filas.length > lista.length || todos ? <button type="button" className="q-link" style={{ marginTop: 8, background: "none", border: 0, padding: 0, cursor: "pointer" }} onClick={() => setTodos(!todos)}>{todos ? "Ver solo lo que falta" : `Ver los ${tr.filas.length} insumos`}</button> : null}
    </div>
  );
}

function Styles() {
  return <style>{`
    .q-rgh{font-size:13px;font-weight:700;color:var(--ink2);margin:16px 2px 8px}
    .q-ctbar{display:flex;align-items:center;gap:12px;margin-bottom:14px;flex-wrap:wrap}
    .q-ctpr{flex:1;min-width:160px;display:flex;flex-direction:column;gap:6px}.q-ctpr b{font-size:13px}
    .q-ctpb{height:6px;border-radius:9px;background:#ECEAE5;overflow:hidden}.q-ctpb i{display:block;height:100%;background:var(--amber);border-radius:9px}
    .q-ctrow{display:flex;align-items:center;gap:12px;padding:10px 16px;border-top:1px solid #F3F1EC}.q-box>.q-ctrow:first-child{border-top:0}
    .q-ctin{display:flex;align-items:center;gap:6px;flex:none}
    .q-ctin input{width:88px;text-align:right;font:inherit;font-size:15px;padding:9px 10px;border:1px solid var(--pline);border-radius:10px;outline:none;font-variant-numeric:tabular-nums}
    .q-ctin input:focus{border-color:var(--amber);box-shadow:0 0 0 4px var(--amber-tint2)}
    .q-ctrow.ok .q-ctin input{border-color:#A7D7B5;background:#F3FBF5}
    .q-ctin em{font-style:normal;font-size:12px;color:var(--ink3);width:28px}
    .q-ctd{font-size:12.5px;font-weight:700;padding:3px 8px;border-radius:999px;flex:none}.q-ctd.dn{background:#FEF2F2;color:#B91C1C}.q-ctd.up{background:#F0FDF4;color:#15803D}
    .q-ctv{width:96px;text-align:right;font-variant-numeric:tabular-nums;flex:none}
    .q-ctfoot{position:sticky;bottom:12px;display:flex;align-items:center;gap:12px;justify-content:space-between;background:#fff;border:1px solid var(--pline);border-radius:14px;padding:12px 14px;margin-top:16px;box-shadow:0 -6px 20px rgba(41,37,36,.06)}
    .q-ctfoot span{font-size:13px;color:var(--ink3)}
    .q-ctcf{display:flex;align-items:flex-end;justify-content:space-between;gap:14px;flex-wrap:wrap;padding:14px 16px;margin-top:4px}
    .q-ctcf label{display:block;font-size:12.5px;font-weight:600;color:var(--ink3);margin-bottom:6px}
    .q-stats .q-of{display:inline;font-size:12px;color:var(--ink3);font-weight:500}
    .q-ctlast{display:grid;grid-template-columns:repeat(3,1fr)}
    .q-ctlast>div{padding:16px 18px;display:flex;flex-direction:column;gap:3px;border-left:1px solid #F3F1EC}.q-ctlast>div:first-child{border-left:0}
    .q-ctlast small{font-size:12px;color:var(--ink3);font-weight:600}.q-ctlast b{font-size:17px}.q-ctlast span{font-size:12.5px;color:var(--ink3)}
    .q-cpl{display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid #F3F1EC}.q-cpl>span{flex:1;display:flex;flex-direction:column}.q-cpl small{font-size:12px;color:var(--ink3)}
    @media(max-width:700px){.q-ctlast{grid-template-columns:1fr}.q-ctlast>div{border-left:0;border-top:1px solid #F3F1EC}.q-ctlast>div:first-child{border-top:0}
      .q-ctfoot{flex-direction:column;align-items:stretch}.q-ctfoot .q-btn,.q-ctcf .q-btn{justify-content:center;width:100%}
      .q-ctrow{flex-wrap:wrap}.q-ctv{width:auto}.q-ctin input{width:72px}}
  `}</style>;
}

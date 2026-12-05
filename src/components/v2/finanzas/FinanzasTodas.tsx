"use client";
// Finanzas › Flujo de caja en la vista «Todas las sucursales» / «Todas · {marca}» (diseño nuevo).
// Suma las sucursales de la vista que tienen Finanzas: totales, cada sucursal y cada categoría.
// Solo lectura: registrar movimientos, conciliar y configurar se hace en cada sucursal.
// URL propia: ?periodo=anual&anio=2026 (año) o ?mes=2026-12 (mes; sin nada = el mes actual).
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, Empty, Girando, PageHead, Seg, Stats, V2Styles, fmt } from "@/components/v2/ui";

type Cat = { tipo: "INCOME" | "EXPENSE"; grupo: string | null; nombre: string; icono: string | null; total: number; porSucursal: Record<string, number> };
type Datos = {
  ingresos: number; egresos: number; agentes: number; resultado: number;
  sucursales: { id: string; ingresos: number; egresos: number; agentes: number; resultado: number }[];
  categorias: Cat[];
  meses?: { mes: number; ingresos: number; egresos: number; resultado: number }[];
};
type R = { id: string; name: string; branchName?: string | null; commune?: string | null; finanzasOn?: boolean };

const MES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const hoy = () => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1 }; };
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const mesTxt = (y: number, m: number) => `${MESES[m - 1]} ${y}`;
const signo = (n: number) => (n < 0 ? "−" : "") + fmt(Math.abs(n));
const margen = (r: number, i: number) => (i > 0 ? Math.round((r / i) * 100) : null);

export default function FinanzasTodas({ ids, titulo }: { ids: string[]; titulo: string }) {
  const session = useSessionContext();
  const rs = (session?.restaurants || []) as unknown as R[];
  // Solo las sucursales de la vista con Finanzas activo.
  const con = useMemo(() => rs.filter((r) => ids.includes(r.id) && r.finanzasOn), [rs, ids]);
  const sin = useMemo(() => rs.filter((r) => ids.includes(r.id) && !r.finanzasOn), [rs, ids]);
  const nombres = useMemo(() => {
    const variasMarcas = new Set(con.map((x) => x.name.trim().toLowerCase())).size > 1;
    const lugar = (x: R) => (x.branchName || x.commune || "").toString();
    return Object.fromEntries(con.map((x) => [x.id, variasMarcas || !lugar(x) ? [x.name, lugar(x)].filter(Boolean).join(" · ") : lugar(x)])) as Record<string, string>;
  }, [con]);

  const [anual, setAnual] = useState(false);
  const [y, setY] = useState(hoy().y);
  const [m, setM] = useState(hoy().m);
  // Lee y escribe la URL (cada vista con su dirección).
  useEffect(() => {
    const leer = () => {
      const sp = new URLSearchParams(window.location.search);
      const a = sp.get("periodo") === "anual";
      setAnual(a);
      const mes = sp.get("mes"), anio = sp.get("anio");
      if (!a && mes && /^\d{4}-\d{2}$/.test(mes)) { setY(+mes.slice(0, 4)); setM(+mes.slice(5)); }
      else if (a && anio && /^\d{4}$/.test(anio)) setY(+anio);
      else { setY(hoy().y); setM(hoy().m); }
    };
    leer();
    window.addEventListener("popstate", leer);
    return () => window.removeEventListener("popstate", leer);
  }, []);
  const ir = (a: boolean, yy: number, mm: number) => {
    setAnual(a); setY(yy); setM(mm);
    const u = new URL(window.location.href);
    u.searchParams.delete("periodo"); u.searchParams.delete("mes"); u.searchParams.delete("anio");
    const h = hoy();
    if (a) { u.searchParams.set("periodo", "anual"); if (yy !== h.y) u.searchParams.set("anio", String(yy)); }
    else if (yy !== h.y || mm !== h.m) u.searchParams.set("mes", `${yy}-${String(mm).padStart(2, "0")}`);
    window.history.pushState(null, "", u.pathname + u.search);
  };
  const prev = () => (anual ? ir(true, y - 1, m) : m === 1 ? ir(false, y - 1, 12) : ir(false, y, m - 1));
  const next = () => (anual ? ir(true, y + 1, m) : m === 12 ? ir(false, y + 1, 1) : ir(false, y, m + 1));

  const [d, setD] = useState<Datos | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const idsKey = con.map((r) => r.id).join(",");
  useEffect(() => {
    if (!idsKey) { setCargando(false); return; }
    let vivo = true;
    setCargando(true); setError(false);
    const per = anual ? `year=${y}` : `month=${y}-${String(m).padStart(2, "0")}`;
    fetch(`/api/panel/finanzas-v2?ids=${idsKey}&${per}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((x) => { if (vivo) { setD(x); setCargando(false); } })
      .catch(() => { if (vivo) { setError(true); setCargando(false); } });
    return () => { vivo = false; };
  }, [idsKey, anual, y, m]);

  const lead = `${titulo} (${con.length}) · Solo lectura: los movimientos se registran en cada sucursal`;
  if (!con.length) {
    return <div className="q"><V2Styles /><PageHead title="Flujo de caja" lead={titulo} />
      <Empty title="Ninguna sucursal de esta vista tiene Finanzas" text="Actívalo en Más módulos para ver aquí el flujo de caja de todas juntas." /></div>;
  }

  const ing = (d?.categorias || []).filter((c) => c.tipo === "INCOME");
  const egr = (d?.categorias || []).filter((c) => c.tipo === "EXPENSE");
  const mg = d ? margen(d.resultado, d.ingresos) : null;
  const maxSuc = Math.max(1, ...(d?.sucursales || []).map((s) => Math.max(s.ingresos, s.egresos)));
  const maxMes = Math.max(1, ...(d?.meses || []).map((x) => Math.max(x.ingresos, x.egresos)));

  return (
    <div className="q"><V2Styles /><style>{CSS}</style>
      <PageHead title="Flujo de caja" lead={lead} />
      <div className="qf-bar">
        <Seg value={anual ? "anual" : "mes"} options={[["mes", "Mensual"], ["anual", "Resumen anual"]]} onChange={(v) => ir(v === "anual", y, m)} />
        <div className="qf-nav">
          <button type="button" onClick={prev} aria-label={anual ? "Año anterior" : "Mes anterior"}><ChevronLeft /></button>
          <b>{anual ? y : mesTxt(y, m)}</b>
          <button type="button" onClick={next} aria-label={anual ? "Año siguiente" : "Mes siguiente"}><ChevronRight /></button>
        </div>
      </div>

      {cargando && !d ? <Girando texto="Sumando tus sucursales…" /> : error ? (
        <Empty title="No pudimos cargar el flujo de caja" text="Revisa tu conexión e intenta de nuevo." />
      ) : d && (
        <div className={cargando ? "qf-dim" : undefined}>
          <Stats items={[
            { label: "Ingresos", value: fmt(d.ingresos), tone: d.ingresos ? "up" : undefined },
            { label: "Egresos", value: fmt(d.egresos), tone: d.egresos ? "dn" : undefined, sub: d.agentes > 0 ? `incluye ${fmt(d.agentes)} de agentes sin justificar` : undefined },
            { label: d.resultado >= 0 ? "Utilidad" : "Pérdida", value: signo(d.resultado), tone: d.resultado > 0 ? "up" : d.resultado < 0 ? "dn" : undefined, sub: mg != null ? `margen ${mg}%` : undefined },
          ]} />

          <Box title="Por sucursal">
            <div className="qf-suc">
              <div className="qf-sh"><span>Sucursal</span><span>Ingresos</span><span>Egresos</span><span>Resultado</span></div>
              {[...d.sucursales].sort((a, b) => b.resultado - a.resultado).map((s) => {
                const sm = margen(s.resultado, s.ingresos);
                return (
                  <div key={s.id} className="qf-sr">
                    <span className="qf-sn"><b>{nombres[s.id] || "Sucursal"}</b>
                      <span className="qf-b2"><i className="in" style={{ width: `${(s.ingresos / maxSuc) * 100}%` }} /><i className="eg" style={{ width: `${(s.egresos / maxSuc) * 100}%` }} /></span></span>
                    <span className={`qf-v${s.ingresos ? " qf-in" : " qf-0"}`}><small>Ingresos</small>{fmt(s.ingresos)}</span>
                    <span className={`qf-v${s.egresos ? " qf-eg" : " qf-0"}`}><small>Egresos</small>{fmt(s.egresos)}</span>
                    <span className={`qf-v qf-re ${s.resultado >= 0 ? "up" : "dn"}`}><small>Resultado</small>{signo(s.resultado)}{sm != null && <em>{sm}%</em>}</span>
                  </div>
                );
              })}
            </div>
          </Box>

          {anual && d.meses && (
            <Box title={`Mes a mes · ${y}`}>
              <div className="qf-mes" role="img" aria-label="Ingresos y egresos de cada mes">
                {d.meses.map((x) => (
                  <div key={x.mes} title={`${MES[x.mes - 1]}: ingresos ${fmt(x.ingresos)} · egresos ${fmt(x.egresos)} · resultado ${signo(x.resultado)}`}>
                    <span className="qf-mc"><i className="in" style={{ height: `${(x.ingresos / maxMes) * 100}%` }} /><i className="eg" style={{ height: `${(x.egresos / maxMes) * 100}%` }} /></span>
                    <small>{MES[x.mes - 1]}</small>
                  </div>
                ))}
              </div>
              <p className="qf-ley"><span><i className="in" />Ingresos</span><span><i className="eg" />Egresos</span></p>
            </Box>
          )}

          <div className="qf-2">
            <Categorias titulo="Ingresos por categoría" filas={ing} total={d.ingresos} nombres={nombres} tono="in" />
            <Categorias titulo="Egresos por categoría" filas={egr} total={d.egresos - d.agentes} nombres={nombres} tono="eg" extra={d.agentes > 0 ? ["Retiros de agentes sin justificar", d.agentes] : null} />
          </div>
        </div>
      )}
      {sin.length > 0 && <p className="qf-nota">No incluye {sin.map((r) => r.branchName || r.name).join(", ")}: {sin.length === 1 ? "no tiene" : "no tienen"} Finanzas activo.</p>}
    </div>
  );
}

function Categorias({ titulo, filas, total, nombres, tono, extra }: { titulo: string; filas: Cat[]; total: number; nombres: Record<string, string>; tono: "in" | "eg"; extra?: [string, number] | null }) {
  const [abierta, setAbierta] = useState<string | null>(null);
  const t = total + (extra ? extra[1] : 0);
  return (
    <Box title={titulo}>
      {!filas.length && !extra ? <p className="qf-vacio">Sin movimientos en este período.</p> : (
        <div className="qf-cat">
          {filas.map((c) => {
            const k = `${c.grupo}|${c.nombre}`;
            const suc = Object.entries(c.porSucursal).sort((a, b) => b[1] - a[1]);
            return (
              <div key={k}>
                <button type="button" className="qf-cr" onClick={() => setAbierta(abierta === k ? null : k)} aria-expanded={abierta === k}>
                  <span className="qf-cn"><b>{c.icono ? `${c.icono} ` : ""}{c.nombre}</b>{c.grupo && <small>{c.grupo}</small>}</span>
                  <span className="qf-cv"><b>{fmt(c.total)}</b><small>{t > 0 ? `${Math.round((c.total / t) * 100)}%` : ""}</small></span>
                  <span className={`qf-cb ${tono}`}><i style={{ width: `${t > 0 ? (c.total / t) * 100 : 0}%` }} /></span>
                </button>
                {abierta === k && (
                  <div className="qf-cs">{suc.map(([id, v]) => <span key={id}><span>{nombres[id] || "Sucursal"}</span><b>{fmt(v)}</b></span>)}</div>
                )}
              </div>
            );
          })}
          {extra && (
            <div><div className="qf-cr qf-cx">
              <span className="qf-cn"><b>⚠️ {extra[0]}</b><small>Ya salieron del banco</small></span>
              <span className="qf-cv"><b>{fmt(extra[1])}</b><small>{t > 0 ? `${Math.round((extra[1] / t) * 100)}%` : ""}</small></span>
              <span className="qf-cb eg"><i style={{ width: `${t > 0 ? (extra[1] / t) * 100 : 0}%` }} /></span>
            </div></div>
          )}
        </div>
      )}
    </Box>
  );
}

const CSS = `
.qf-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:4px 0 16px}
.qf-nav{display:flex;align-items:center;gap:8px}
.qf-nav b{min-width:150px;text-align:center;font-size:15px}
.qf-nav button{width:34px;height:34px;border-radius:50%;border:1px solid var(--line);background:#fff;display:grid;place-items:center;cursor:pointer;color:var(--ink)}
.qf-nav button:hover{background:#FAF9F7}.qf-nav svg{width:16px;height:16px}
.qf-dim{opacity:.55;transition:opacity .2s}
.q-stats .q-up{color:#15803d}.q-stats .q-dn{color:#DC2626}
.qf-suc{padding:0 18px 10px}
.qf-sh,.qf-sr{display:grid;grid-template-columns:minmax(0,1.4fr) repeat(3,minmax(0,1fr));gap:14px;align-items:center}
.qf-sh{padding:2px 0 8px;font-size:11.5px;font-weight:600;color:var(--ink3);text-transform:uppercase;letter-spacing:.04em}.qf-sh span:not(:first-child){text-align:right}
.qf-sr{padding:11px 0;border-top:1px solid #F3F1EC}
.qf-sn b{display:block;font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.qf-b2{display:grid;gap:3px;margin-top:6px}.qf-b2 i{display:block;height:4px;border-radius:3px}
.qf-b2 i.in,.qf-mc i.in,.qf-ley i.in{background:#16a34a}.qf-b2 i.eg,.qf-mc i.eg,.qf-ley i.eg{background:#F87171}
.qf-v{text-align:right;font-size:14px;font-weight:600;font-variant-numeric:tabular-nums}.qf-v small{display:none}
.qf-0{color:var(--ink3)}.qf-in{color:#15803d}.qf-eg{color:#B91C1C}.qf-re.up{color:var(--ink)}.qf-re.dn{color:#DC2626}
.qf-re em{display:block;font-style:normal;font-size:12px;font-weight:500;color:var(--ink3)}
.qf-mes{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:8px;height:190px;padding:6px 18px 4px;align-items:end}
.qf-mes>div{display:flex;flex-direction:column;align-items:center;gap:6px;height:100%}
.qf-mc{flex:1;width:100%;display:flex;align-items:flex-end;justify-content:center;gap:3px;border-bottom:1px solid #ECEAE5}
.qf-mc i{width:38%;max-width:14px;border-radius:4px 4px 0 0;min-height:1px}
.qf-mes small{font-size:11px;color:var(--ink3)}
.qf-ley{display:flex;gap:14px;margin:4px 18px 14px;font-size:12px;color:var(--ink3)}.qf-ley span{display:inline-flex;align-items:center;gap:6px}.qf-ley i{width:10px;height:10px;border-radius:3px;display:inline-block}
.qf-2{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px}.qf-2 .q-box{margin:0}
.qf-cat{padding:0 10px 10px}
.qf-cr{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto auto;gap:6px 12px;width:100%;padding:10px 8px;border:0;border-top:1px solid #F3F1EC;background:none;text-align:left;font:inherit;color:inherit;cursor:pointer;border-radius:8px}
.qf-cat>div:first-child .qf-cr{border-top:0}
button.qf-cr:hover{background:#FAF9F7}.qf-cx{cursor:default}
.qf-cn b{display:block;font-size:13.5px;font-weight:600}.qf-cn small{font-size:11.5px;color:var(--ink3)}
.qf-cv{text-align:right}.qf-cv b{display:block;font-size:13.5px;font-variant-numeric:tabular-nums}.qf-cv small{font-size:11.5px;color:var(--ink3)}
.qf-cb{grid-column:1/-1;height:4px;border-radius:3px;background:#F3F1EC;overflow:hidden}.qf-cb i{display:block;height:100%;border-radius:3px}
.qf-cb.in i{background:#16a34a}.qf-cb.eg i{background:#F87171}
.qf-cs{display:grid;gap:4px;margin:0 8px 8px;padding:8px 12px;border-radius:10px;background:#FAF9F7;font-size:12.5px}
.qf-cs>span{display:flex;justify-content:space-between;gap:10px}.qf-cs span span{color:var(--ink2)}.qf-cs b{font-variant-numeric:tabular-nums}
.qf-vacio{margin:0 18px 16px;color:var(--ink3);font-size:13px}
.qf-nota{margin:14px 2px 0;font-size:12.5px;color:var(--ink3)}
@media(max-width:760px){
 .qf-2{grid-template-columns:minmax(0,1fr)}
 .qf-sh{display:none}
 .qf-sr{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:8px}
 .qf-sn{grid-column:1/-1}
 .qf-v{text-align:left}.qf-v small{display:block;font-size:11px;font-weight:500;color:var(--ink3)}
 .qf-mes{gap:4px;padding:6px 12px 4px}
}
`;

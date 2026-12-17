"use client";
// Reservas › Calendario (dic 2026): semana (reservas de cada día) y mes (cuántas reservas y personas por día).
// Tocar un día abre su agenda en «Hoy».
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Girando, Seg, V2Styles } from "@/components/v2/ui";
import { api, DIAS_CORTOS, dow, hoyChile, PillEstado, RS_CSS, sumar, useRid, type Estado } from "./base";

type Dia = { reservas: number; personas: number; porAprobar: number; canceladas: number; noLlegaron: number; cerrado: boolean };
type Datos = { desde: string; hasta: string; hoy: string; dias: Record<string, Dia>; lista: { id: string; fecha: string; hora: string; nombre: string; personas: number; estado: Estado }[]; aforo: number };
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const lunes = (f: string) => sumar(f, -((dow(f) + 6) % 7));
const finMes = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const ymd = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

export default function Calendario() {
  const rid = useRid();
  const hoy = useMemo(hoyChile, []);
  const [modo, setModo] = useState<"semana" | "mes">("semana");
  const [ancla, setAncla] = useState(hoy);
  const [d, setD] = useState<Datos | null>(null);
  const [err, setErr] = useState(false);

  const rango = useMemo(() => {
    if (modo === "semana") { const l = lunes(ancla); return { desde: l, hasta: sumar(l, 6) }; }
    const [y, m] = ancla.split("-").map(Number);
    const ini = ymd(y, m - 1, 1), fin = ymd(y, m - 1, finMes(y, m - 1));
    return { desde: lunes(ini), hasta: sumar(lunes(fin), 6) };
  }, [modo, ancla]);

  useEffect(() => {
    if (!rid) return;
    let vivo = true;
    setErr(false);
    api<Datos>(`/api/panel/reservas/calendario?restaurantId=${rid}&desde=${rango.desde}&hasta=${rango.hasta}`)
      .then((j) => vivo && setD(j)).catch(() => vivo && setErr(true));
    return () => { vivo = false; };
  }, [rid, rango]);

  const mover = (k: number) => {
    if (modo === "semana") setAncla(sumar(ancla, 7 * k));
    else { const [y, m] = ancla.split("-").map(Number); const t = new Date(Date.UTC(y, m - 1 + k, 1)); setAncla(t.toISOString().slice(0, 10)); }
  };
  const [ay, am] = ancla.split("-").map(Number);
  const titulo = modo === "mes" ? `${MESES[am - 1]} ${ay}` : (() => {
    const a = new Date(`${rango.desde}T12:00:00Z`), b = new Date(`${rango.hasta}T12:00:00Z`);
    return a.getUTCMonth() === b.getUTCMonth() ? `${a.getUTCDate()} al ${b.getUTCDate()} de ${MESES[b.getUTCMonth()].toLowerCase()}` : `${a.getUTCDate()} ${MESES[a.getUTCMonth()].slice(0, 3).toLowerCase()} al ${b.getUTCDate()} ${MESES[b.getUTCMonth()].slice(0, 3).toLowerCase()}`;
  })();
  const listos = d && d.desde === rango.desde && d.hasta === rango.hasta ? d : null;
  const tot = listos ? Object.entries(listos.dias).filter(([f]) => modo === "semana" || f.slice(0, 7) === ancla.slice(0, 7)).reduce((a, [, x]) => ({ r: a.r + x.reservas, p: a.p + x.personas }), { r: 0, p: 0 }) : null;
  const maxP = listos ? Math.max(1, ...Object.values(listos.dias).map((x) => x.personas)) : 1;

  return (
    <div className="q rc">
      <V2Styles /><style>{RS_CSS + CSS}</style>
      <div className="q-hd">
        <div><h1>Calendario</h1><p className="q-lead">{tot ? `${tot.r} ${tot.r === 1 ? "reserva" : "reservas"} · ${tot.p} ${tot.p === 1 ? "persona" : "personas"}` : "Tus reservas por semana y por mes."}</p></div>
      </div>
      <div className="rc-bar">
        <div className="rc-nav">
          <button className="q-btn q-ghost q-ico" aria-label="Anterior" onClick={() => mover(-1)}><ChevronLeft /></button>
          <b>{titulo}</b>
          <button className="q-btn q-ghost q-ico" aria-label="Siguiente" onClick={() => mover(1)}><ChevronRight /></button>
          {!(hoy >= rango.desde && hoy <= rango.hasta && (modo === "semana" || hoy.slice(0, 7) === ancla.slice(0, 7))) && <button className="q-link" onClick={() => setAncla(hoy)}>Hoy</button>}
        </div>
        <Seg value={modo} options={[["semana", "Semana"], ["mes", "Mes"]]} onChange={setModo} />
      </div>
      {err && <div className="q-err">No se pudo cargar el calendario.</div>}
      {!listos && !err && <Girando />}
      {listos && modo === "semana" && (
        <div className="rc-sem">
          {Array.from({ length: 7 }, (_, i) => sumar(listos.desde, i)).map((f) => {
            const x = listos.dias[f], rs = listos.lista.filter((r) => r.fecha === f);
            return (
              <Link key={f} href={`/panel/reservas?fecha=${f}`} className={`rc-col${f === hoy ? " hoy" : ""}${x?.cerrado ? " cerr" : ""}`}>
                <div className="rc-col-h"><span>{DIAS_CORTOS[dow(f)]}</span><b>{Number(f.slice(8))}</b>{x && x.reservas > 0 && <em>{x.personas} pers.</em>}</div>
                {x?.porAprobar ? <span className="rs-chip rs-chip-suave" style={{ alignSelf: "flex-start" }}>{x.porAprobar} por aprobar</span> : null}
                {rs.length ? rs.slice(0, 12).map((r) => (
                  <div key={r.id} className="rc-res"><b>{r.hora}</b><span>{r.nombre}</span><small>{r.personas}</small>{r.estado === "solicitada" && <PillEstado e={r.estado} />}</div>
                )) : <small className="rc-nada">{x?.cerrado ? "Cerrado" : "Sin reservas"}</small>}
                {rs.length > 12 && <small className="rc-nada">y {rs.length - 12} más</small>}
              </Link>
            );
          })}
        </div>
      )}
      {listos && modo === "mes" && (
        <div className="rc-mes">
          {DIAS_CORTOS.slice(1).concat(DIAS_CORTOS[0]).map((n) => <span key={n} className="rc-dn">{n}</span>)}
          {Array.from({ length: Math.round((+new Date(`${listos.hasta}T12:00:00Z`) - +new Date(`${listos.desde}T12:00:00Z`)) / 864e5) + 1 }, (_, i) => sumar(listos.desde, i)).map((f) => {
            const x = listos.dias[f], otro = f.slice(0, 7) !== ancla.slice(0, 7);
            const k = x ? x.personas / maxP : 0;
            return (
              <Link key={f} href={`/panel/reservas?fecha=${f}`} className={`rc-c${otro ? " otro" : ""}${f === hoy ? " hoy" : ""}${x?.cerrado ? " cerr" : ""}`}
                style={x && x.personas && !otro ? { background: `rgba(254,172,1,${0.08 + k * 0.32})` } : undefined}>
                <b>{Number(f.slice(8))}</b>
                {x && x.reservas > 0 && !otro && <span><strong>{x.reservas}</strong><i> res.</i></span>}
                {x && x.personas > 0 && !otro && <small>{x.personas} pers.</small>}
                {x?.porAprobar && !otro ? <em /> : null}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

const CSS = `
.rc-bar{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px}
.rc-nav{display:flex;align-items:center;gap:8px}
.rc-nav b{font-size:15.5px;font-weight:700;min-width:0}
.rc-sem{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px}
.rc-col{display:flex;flex-direction:column;gap:6px;background:#fff;border:1px solid var(--line);border-radius:14px;padding:10px;min-height:220px;text-decoration:none;color:inherit;min-width:0}
.rc-col:hover{border-color:#F7DD9A}
.rc-col.hoy{box-shadow:inset 0 0 0 2px #F7DD9A}
.rc-col.cerr{background:#FAFAF9}
.rc-col-h{display:flex;align-items:baseline;gap:6px;margin-bottom:2px}
.rc-col-h span{font-size:12px;color:var(--ink3);font-weight:600}
.rc-col-h b{font-size:18px;font-weight:800}
.rc-col-h em{margin-left:auto;font-style:normal;font-size:11.5px;color:#A86E00;font-weight:600;white-space:nowrap}
.rc-res{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:6px;align-items:center;font-size:12.5px;background:#FAF9F7;border-radius:8px;padding:5px 7px}
.rc-res b{font-variant-numeric:tabular-nums}
.rc-res span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rc-res small{color:var(--ink3);font-weight:600}
.rc-res .rs-chip{grid-column:1/-1;justify-self:start}
.rc-nada{color:var(--mute);font-size:12px}
.rc-mes{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
.rc-dn{font-size:12px;color:var(--ink3);font-weight:600;text-align:center;padding:2px 0}
.rc-c{position:relative;display:flex;flex-direction:column;gap:1px;min-height:84px;padding:8px;border-radius:12px;border:1px solid var(--line);background:#fff;text-decoration:none;color:inherit;min-width:0;overflow:hidden}
.rc-c:hover{border-color:#F7DD9A}
.rc-c.otro{opacity:.4}
.rc-c.hoy{box-shadow:inset 0 0 0 2px #FEAC01}
.rc-c.cerr{background:repeating-linear-gradient(135deg,#FAFAF9 0 6px,#F3F1EC 6px 7px)}
.rc-c b{font-size:13px;font-weight:700}
.rc-c span{font-size:15px;color:var(--ink)}.rc-c span strong{font-weight:800}.rc-c span i{font-style:normal;font-size:11.5px;color:var(--ink2)}
.rc-c small{font-size:11.5px;color:var(--ink2)}
.rc-c em{position:absolute;top:8px;right:8px;width:8px;height:8px;border-radius:50%;background:#FEAC01}
@media (max-width:900px){.rc-sem{grid-template-columns:minmax(0,1fr)}.rc-col{min-height:0}}
@media (max-width:640px){.rc-c{min-height:62px;padding:6px}.rc-c span i,.rc-c small{display:none}.rc-c span{font-size:14px}}
`;

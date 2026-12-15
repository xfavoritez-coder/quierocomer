"use client";
// /admin/experimento: experimento de la portada de quierocomer.com (dueño, dic 2026).
// Cuatro landings compiten por registros de la prueba de 7 días. El reparto es automático (muestreo de Thompson,
// src/lib/experimento/landing.ts): la que va ganando recibe más visitantes nuevos. Aquí se ve cómo va, se activa o
// pausa, y se puede fijar una ganadora para que todos la vean.
import { useCallback, useEffect, useState } from "react";
import FotosAntojos from "./FotosAntojos";
import ValoracionesQC from "./ValoracionesQC";

type V = "a" | "b" | "c" | "d";
type Stat = { variante: V; visitas: number; clics: number; registros: number };
type Data = {
  config: { activo: boolean; fijo: V | null; iniciadoAt: string | null; pausadas?: V[] };
  stats: Stat[]; prob: Record<V, number>; pesos: Record<V, number>; ganadora: V | null;
  dias: { dia: string; variante: V; visitas: number; registros: number }[];
  nombres: Record<V, string>; rutas: Record<V, string>; minimo: number;
};

const COLOR: Record<V, string> = { a: "#78716C", b: "#E09A00", c: "#16794C", d: "#2563EB" };
const LETRA: Record<V, string> = { a: "A", b: "B", c: "C", d: "D" };
const pct = (n: number, d = 1) => `${(n * 100).toLocaleString("es-CL", { maximumFractionDigits: d, minimumFractionDigits: d })}%`;
const num = (n: number) => n.toLocaleString("es-CL");
const fecha = (s: string) => new Date(s).toLocaleDateString("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" });

export default function ExperimentoPage() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [confirmar, setConfirmar] = useState<{ t: string; x: string; ok: string; f: () => Promise<void> } | null>(null);

  const cargar = useCallback(() => {
    setErr(false);
    fetch("/api/admin/experimento", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject())).then(setD).catch(() => setErr(true));
  }, []);
  useEffect(() => { cargar(); const t = setInterval(cargar, 60_000); return () => clearInterval(t); }, [cargar]);

  const cambiar = async (b: { activo?: boolean; fijo?: V | null; pausar?: V; si?: boolean }) => {
    setGuardando(true);
    await fetch("/api/admin/experimento", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }).catch(() => {});
    setGuardando(false); setConfirmar(null); cargar();
  };

  if (err) return <div className="ex"><Estilos /><div className="ex-card"><p>No pudimos cargar el experimento.</p><button className="ex-b2" onClick={cargar}>Reintentar</button></div></div>;
  if (!d) return <div className="ex"><Estilos /><div className="ex-card ex-sk" /></div>;

  const { config: c, prob, pesos, ganadora: gan } = d;
  const pausadas = c.pausadas || [];
  // Las pausadas no compiten: van en su propia sección y no suman a los totales.
  const stats = d.stats.filter((x) => !pausadas.includes(x.variante));
  const fuera = d.stats.filter((x) => pausadas.includes(x.variante));
  const parejo = stats.length ? `${Math.round(100 / stats.length)}% cada una` : "";
  const totV = stats.reduce((s, x) => s + x.visitas, 0), totR = stats.reduce((s, x) => s + x.registros, 0);
  const aprendiendo = stats.some((x) => x.visitas < d.minimo);
  const lider = [...stats].sort((x, y) => prob[y.variante] - prob[x.variante])[0];
  const estado = !c.activo ? ["Pausado", "#78716C", "#F2F1EE"] : c.fijo ? ["Ganadora fijada", "#16794C", "#E7F6EC"] : ["Activo", "#A86E00", "#FFF3DA"];

  // Últimos 14 días: registros por día y variante.
  const dias = Array.from(new Set(d.dias.map((x) => x.dia))).slice(-14);
  const reg = (dia: string, v: V) => d.dias.find((x) => x.dia === dia && x.variante === v)?.registros ?? 0;
  const vis = (dia: string, v: V) => d.dias.find((x) => x.dia === dia && x.variante === v)?.visitas ?? 0;

  return (
    <div className="ex"><Estilos />
      <div className="ex-hd">
        <div>
          <h1>Experimento de la portada</h1>
          <p>{stats.length} portadas compiten por quién consigue más registros (prueba de 7 días; en el sitio anterior, la carta subida con sus datos). La que va ganando se muestra más, sola.</p>
        </div>
        <span className="ex-st" style={{ color: estado[1], background: estado[2] }}><i style={{ background: estado[1] }} />{estado[0]}</span>
      </div>

      {/* Resumen y controles */}
      <div className="ex-card ex-top">
        <div className="ex-kpi"><span>Visitantes</span><b>{num(totV)}</b></div>
        <div className="ex-kpi"><span>Registros</span><b>{num(totR)}</b></div>
        <div className="ex-kpi"><span>Tasa de registro</span><b>{totV ? pct(totR / totV) : "—"}</b></div>
        <div className="ex-kpi"><span>Desde</span><b>{c.iniciadoAt ? fecha(c.iniciadoAt) : "Sin iniciar"}</b></div>
        <div className="ex-acc">
          {c.activo
            ? <button className="ex-b2" disabled={guardando} onClick={() => setConfirmar({ t: "¿Pausar el experimento?", x: "Todos los visitantes verán la portada actual (A). Los datos se guardan y puedes retomarlo cuando quieras.", ok: "Pausar", f: () => cambiar({ activo: false }) })}>Pausar</button>
            : <button className="ex-b1" disabled={guardando} onClick={() => setConfirmar({ t: "¿Activar el experimento?", x: `Los visitantes nuevos de quierocomer.com empezarán a ver una de las ${stats.length} portadas. Al principio se reparten parejo (${parejo}); cuando cada una tenga ${d.minimo} visitantes, la que va ganando se muestra más.`, ok: "Activar", f: () => cambiar({ activo: true }) })}>Activar experimento</button>}
        </div>
      </div>

      {/* Aviso de estado */}
      {c.activo && c.fijo ? <div className="ex-msg ok"><b>{d.nombres[c.fijo]}</b> está fijada: todos los visitantes la ven. <button className="ex-lnk" onClick={() => cambiar({ fijo: null })}>Volver a repartir</button></div>
        : gan ? <div className="ex-msg ok">🏆 <b>{d.nombres[gan]}</b> ganó: tiene {pct(prob[gan], 0)} de probabilidad de ser la mejor. <button className="ex-lnk" onClick={() => setConfirmar({ t: `¿Fijar «${d.nombres[gan]}» como ganadora?`, x: "Todos los visitantes verán esa portada.", ok: "Fijar ganadora", f: () => cambiar({ fijo: gan }) })}>Fijarla para todos</button></div>
        : c.activo && aprendiendo ? <div className="ex-msg">Aprendiendo: se reparte parejo ({parejo}) hasta que cada portada tenga {d.minimo} visitantes.</div>
        : c.activo && totR > 0 ? <div className="ex-msg">Va adelante <b>{d.nombres[lider.variante]}</b> ({pct(prob[lider.variante], 0)} de probabilidad de ser la mejor). Hay ganadora cuando una pasa el 95% con al menos 20 registros.</div>
        : !c.activo ? <div className="ex-msg">El experimento está pausado: todos ven la portada actual. Revisa cada variante con «Ver» antes de activarlo.</div> : null}

      {/* Variantes */}
      <div className="ex-vs">
        {stats.map((s) => {
          const v = s.variante, tasa = s.visitas ? s.registros / s.visitas : 0;
          const vista = v === "a" ? "/?lp=a" : `/?lp=${v}`;
          return (
            <div key={v} className={`ex-card ex-v${gan === v || c.fijo === v ? " win" : ""}`}>
              <div className="ex-vh">
                <span className="ex-lt" style={{ background: COLOR[v] }}>{LETRA[v]}</span>
                <b>{d.nombres[v]}</b>
                <a className="ex-ver" href={vista} target="_blank" rel="noopener">Ver ↗</a>
              </div>
              <div className="ex-big"><b>{s.visitas ? pct(tasa) : "—"}</b><span>se registra</span></div>
              <dl className="ex-dl">
                <div><dt>Visitantes</dt><dd>{num(s.visitas)}</dd></div>
                <div><dt>{v === "d" ? "Clic en «Sube tu carta»" : "Clic en «Prueba gratis»"}</dt><dd>{num(s.clics)}{s.visitas ? <small> · {pct(s.clics / s.visitas, 0)}</small> : null}</dd></div>
                <div><dt>Registros</dt><dd>{num(s.registros)}</dd></div>
              </dl>
              <div className="ex-bar"><span>Probabilidad de ser la mejor</span><b>{pct(prob[v], 0)}</b><i><em style={{ width: pct(prob[v], 1), background: COLOR[v] }} /></i></div>
              <div className="ex-bar"><span>Visitantes nuevos que recibe ahora</span><b>{c.activo ? pct(pesos[v], 0) : v === "a" ? "100%" : "0%"}</b><i><em style={{ width: c.activo ? pct(pesos[v], 1) : v === "a" ? "100%" : "0%", background: "#D6D3D1" }} /></i></div>
              <div className="ex-vbt">
                {c.activo && c.fijo !== v && <button className="ex-fix" onClick={() => setConfirmar({ t: `¿Fijar «${d.nombres[v]}» para todos?`, x: "Todos los visitantes verán esa portada hasta que vuelvas a repartir.", ok: "Fijar", f: () => cambiar({ fijo: v }) })}>Fijar para todos</button>}
                {stats.length > 1 && c.fijo !== v && <button className="ex-out" onClick={() => setConfirmar({ t: `¿Sacar «${d.nombres[v]}» del experimento?`, x: "Deja de recibir visitantes nuevos y no cuenta para elegir la mejor. Su página se sigue viendo con su link y sus datos quedan guardados; puedes volver a meterla cuando quieras.", ok: "Sacar del experimento", f: () => cambiar({ pausar: v, si: true }) })}>Sacar del experimento</button>}
              </div>
            </div>
          );
        })}
      </div>

      {/* Fuera del experimento: se ven con su link, no reciben visitantes */}
      {fuera.length > 0 && <div className="ex-card ex-fuera">
        <h2>Fuera del experimento</h2>
        <p className="ex-nota" style={{ marginTop: 0 }}>No reciben visitantes nuevos ni cuentan para elegir la mejor. Su página se sigue viendo con su link.</p>
        {fuera.map((s) => (
          <div key={s.variante} className="ex-fr">
            <span className="ex-lt" style={{ background: "#A8A29E" }}>{LETRA[s.variante]}</span>
            <div className="ex-frn"><b>{d.nombres[s.variante]}</b><small>{num(s.visitas)} visitantes · {num(s.registros)} registros antes de sacarla</small></div>
            <a className="ex-ver" href={`/?lp=${s.variante}`} target="_blank" rel="noopener">Ver ↗</a>
            <button className="ex-b2" disabled={guardando} onClick={() => cambiar({ pausar: s.variante, si: false })}>Volver al experimento</button>
          </div>
        ))}
      </div>}

      {/* Por día */}
      <div className="ex-card">
        <h2>Últimos días</h2>
        {dias.length ? (
          <div className="ex-tw"><table className="ex-t">
            <thead><tr><th>Día</th>{stats.map((s) => <th key={s.variante} colSpan={2}><span className="ex-dot" style={{ background: COLOR[s.variante] }} />{LETRA[s.variante]}</th>)}</tr>
              <tr className="sub"><th />{stats.map((s) => [<th key={s.variante + "v"}>Visitas</th>, <th key={s.variante + "r"}>Registros</th>])}</tr></thead>
            <tbody>{[...dias].reverse().map((dia) => <tr key={dia}><td>{new Date(dia + "T12:00:00").toLocaleDateString("es-CL", { weekday: "short", day: "numeric", month: "short" })}</td>{stats.map((s) => [<td key={s.variante + "v"}>{num(vis(dia, s.variante))}</td>, <td key={s.variante + "r"} className="r">{num(reg(dia, s.variante))}</td>])}</tr>)}</tbody>
          </table></div>
        ) : <p className="ex-nota">Todavía no hay visitas. Aparecen aquí cuando actives el experimento.</p>}
        <p className="ex-nota">Cuenta una visita por persona (cookie de 60 días) y un registro cuando completa el formulario de la prueba de 7 días. Los buscadores siempre ven la portada actual.</p>
      </div>

      <div style={{ marginTop: 16 }}><FotosAntojos /></div>
      <div style={{ marginTop: 16 }}><ValoracionesQC /></div>

      {confirmar && <div className="ex-cap" onClick={() => !guardando && setConfirmar(null)}>
        <div className="ex-mod" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
          <h3>{confirmar.t}</h3><p>{confirmar.x}</p>
          <div className="ex-mf"><button className="ex-b2" onClick={() => setConfirmar(null)} disabled={guardando}>Cancelar</button><button className="ex-b1" onClick={confirmar.f} disabled={guardando}>{guardando ? "Guardando…" : confirmar.ok}</button></div>
        </div>
      </div>}
    </div>
  );
}

function Estilos() {
  return <style>{`
.ex{max-width:1120px;margin:0 auto;padding:8px 0 40px;color:#292524;font-family:var(--font-body),Inter,system-ui,sans-serif}
.ex *{box-sizing:border-box}
.ex-vbt{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:auto}
.ex-out{border:0;background:none;color:#78716C;font:inherit;font-size:13px;font-weight:600;cursor:pointer;padding:8px 4px;text-decoration:underline;text-underline-offset:2px}.ex-out:hover{color:#B91C1C}
.ex-fuera h2{margin:0 0 4px}
.ex-fr{display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid #F1EFEA;flex-wrap:wrap}
.ex-frn{flex:1;min-width:180px}.ex-frn b{display:block;font-size:14.5px}.ex-frn small{color:#78716C;font-size:12.5px}
.ex-hd{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:18px}
.ex-hd h1{font-size:26px;font-weight:800;letter-spacing:-.03em;margin:0}
.ex-hd p{margin:6px 0 0;color:#78716C;font-size:14.5px;max-width:620px;line-height:1.45}
.ex-st{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border-radius:999px;font-size:13px;font-weight:700;white-space:nowrap}
.ex-st i{width:7px;height:7px;border-radius:50%}
.ex-card{background:#fff;border:1px solid #E7E5E4;border-radius:18px;padding:20px;box-shadow:0 10px 28px -22px rgba(41,37,36,.35)}
.ex-sk{height:240px;background:linear-gradient(90deg,#F5F5F4,#FAFAF9,#F5F5F4);background-size:200% 100%;animation:ex-sk 1.2s infinite}
@keyframes ex-sk{to{background-position:-200% 0}}
.ex-card h2{font-size:17px;margin:0 0 14px;letter-spacing:-.02em}
.ex-top{display:flex;align-items:center;gap:28px;flex-wrap:wrap}
.ex-kpi span{display:block;font-size:12.5px;color:#78716C;font-weight:600}
.ex-kpi b{display:block;font-size:22px;letter-spacing:-.03em;margin-top:2px;font-variant-numeric:tabular-nums}
.ex-acc{margin-left:auto}
.ex-b1,.ex-b2,.ex-fix{border:0;border-radius:999px;padding:10px 18px;font-weight:700;font-size:14px;cursor:pointer;white-space:nowrap;font-family:inherit}
.ex-b1{background:#FEAC01;color:#fff}.ex-b1:hover{filter:brightness(.96)}
.ex-b2{background:#F2F1EE;color:#57534E}.ex-b2:hover{background:#E7E5E4}
.ex-b1:disabled,.ex-b2:disabled{opacity:.6;cursor:default}
.ex-msg{margin:14px 0;padding:12px 16px;border-radius:14px;background:#FFF8E6;border:1px solid #FDE3A7;font-size:14px;color:#57534E;line-height:1.45}
.ex-msg.ok{background:#EEF8F1;border-color:#C9EBD4}
.ex-lnk{border:0;background:none;color:#A86E00;font-weight:700;cursor:pointer;text-decoration:underline;text-underline-offset:3px;font-size:14px;padding:0 0 0 6px;font-family:inherit}
.ex-vs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin:14px 0}
@media (max-width:1180px){.ex-vs{grid-template-columns:repeat(2,minmax(0,1fr))}}
.ex-v{display:flex;flex-direction:column;gap:14px}
.ex-v.win{border-color:#16794C;box-shadow:0 0 0 1px #16794C,0 14px 30px -20px rgba(22,121,76,.5)}
.ex-vh{display:flex;align-items:center;gap:10px}
.ex-vh b{font-size:15.5px;letter-spacing:-.02em;flex:1;min-width:0}
.ex-lt{width:28px;height:28px;border-radius:9px;color:#fff;display:grid;place-items:center;font-weight:800;font-size:14px;flex:none}
.ex-ver{font-size:13px;font-weight:700;color:#A86E00;white-space:nowrap}
.ex-big b{font-size:36px;letter-spacing:-.04em;font-variant-numeric:tabular-nums}.ex-big span{font-size:13px;color:#78716C;margin-left:8px}
.ex-dl{margin:0;display:grid;gap:8px}
.ex-dl div{display:flex;justify-content:space-between;font-size:14px;gap:10px}.ex-dl dt{color:#78716C}.ex-dl dd{margin:0;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}.ex-dl small{color:#A8A29E;font-weight:600}
.ex-bar{display:grid;grid-template-columns:1fr auto;gap:6px 10px;font-size:13px}.ex-bar span{color:#78716C}.ex-bar b{font-variant-numeric:tabular-nums}
.ex-bar i{grid-column:1/-1;height:6px;border-radius:6px;background:#F2F1EE;overflow:hidden}.ex-bar em{display:block;height:100%;border-radius:6px;transition:width .5s}
.ex-fix{background:#F2F1EE;color:#57534E;font-size:13px;padding:8px 14px;align-self:flex-start;margin-top:auto}
.ex-tw{overflow-x:auto}
.ex-t{width:100%;border-collapse:collapse;font-size:13.5px;font-variant-numeric:tabular-nums}
.ex-t th,.ex-t td{padding:8px 10px;text-align:right;border-bottom:1px solid #F2F1EE;white-space:nowrap}
.ex-t th:first-child,.ex-t td:first-child{text-align:left}
.ex-t thead th{font-weight:700;color:#57534E}.ex-t tr.sub th{font-weight:600;color:#A8A29E;font-size:12px}
.ex-t td.r{font-weight:700}
.ex-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px}
.ex-nota{font-size:13px;color:#A8A29E;margin:12px 0 0;line-height:1.45}
.ex-cap{position:fixed;inset:0;z-index:100;background:rgba(41,37,36,.45);display:grid;place-items:center;padding:16px}
.ex-mod{background:#fff;border-radius:20px;padding:24px;max-width:440px;width:100%;box-shadow:0 30px 60px -20px rgba(0,0,0,.35)}
.ex-mod h3{margin:0;font-size:19px;letter-spacing:-.02em}.ex-mod p{margin:10px 0 0;color:#57534E;font-size:14.5px;line-height:1.5}
.ex-mf{display:flex;gap:10px;justify-content:flex-end;margin-top:20px}
@media (max-width:860px){
 .ex-vs{grid-template-columns:minmax(0,1fr)}
 .ex-hd{flex-direction:column}
 .ex-top{gap:16px 24px}.ex-acc{margin-left:0;width:100%}.ex-acc button{width:100%}
 .ex-mf button{flex:1}
}
`}</style>;
}

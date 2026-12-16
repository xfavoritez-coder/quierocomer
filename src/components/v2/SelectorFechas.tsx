"use client";
// Selector de fechas (dueño, dic 2026: «como lo tiene Meta»): un botón con el período y sus fechas que abre
// atajos (Hoy, Ayer, Esta semana, …, Últimos 30 días) y un calendario para marcar un día o un rango.
// · Los atajos se aplican al tiro (un toque). El rango marcado a mano se aplica con «Aplicar».
// · Computador: se abre bajo el botón, con dos meses. Celular: ventana centrada, con un mes.
// · Los días futuros no se pueden marcar. Lo usan Inicio y Reportes.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const MES_L = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const DSEM = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const D = (s: string) => new Date(s + "T12:00:00Z");
const ymd = (d: Date) => d.toISOString().slice(0, 10);
export const sfMasD = (s: string, n: number) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return ymd(d); };
export const sfDias = (a: string, b: string) => Math.round((D(b).getTime() - D(a).getTime()) / 864e5) + 1;
const ultimoDia = (y: number, m0: number) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();

/** Atajos: [clave, nombre]. «|» es una línea separadora. */
export type SfAtajo = [string, string];
export const SF_ATAJOS: SfAtajo[] = [
  ["hoy", "Hoy"], ["ayer", "Ayer"], ["esta-semana", "Esta semana"], ["semana-pasada", "Semana pasada"],
  ["este-mes", "Este mes"], ["mes-pasado", "Mes pasado"], ["|", ""],
  ["ultimos-7", "Últimos 7 días"], ["ultimos-14", "Últimos 14 días"], ["ultimos-30", "Últimos 30 días"],
];

/** Fechas de cada atajo. Semanas de lunes a domingo; «Esta semana» y «Este mes» van hasta hoy. */
export function sfRangoAtajo(k: string, hoy: string): { from: string; to: string } | null {
  const lun = sfMasD(hoy, -((D(hoy).getUTCDay() + 6) % 7));
  const [y, m] = hoy.split("-").map(Number);
  const pY = m === 1 ? y - 1 : y, pM = m === 1 ? 12 : m - 1, pMes = `${pY}-${String(pM).padStart(2, "0")}`;
  switch (k) {
    case "hoy": return { from: hoy, to: hoy };
    case "ayer": return { from: sfMasD(hoy, -1), to: sfMasD(hoy, -1) };
    case "esta-semana": return { from: lun, to: hoy };
    case "semana-pasada": return { from: sfMasD(lun, -7), to: sfMasD(lun, -1) };
    case "este-mes": return { from: `${hoy.slice(0, 7)}-01`, to: hoy };
    case "mes-pasado": return { from: `${pMes}-01`, to: `${pMes}-${String(ultimoDia(pY, pM - 1)).padStart(2, "0")}` };
    case "ultimos-7": return { from: sfMasD(hoy, -6), to: hoy };
    case "ultimos-14": return { from: sfMasD(hoy, -13), to: hoy };
    case "ultimos-30": return { from: sfMasD(hoy, -29), to: hoy };
  }
  return null;
}

/** «16 dic», «3 – 16 dic», «28 nov – 3 dic»; con el año si no es el año en curso. */
export function sfTexto(a: string, b: string, hoy: string, conDia = false): string {
  const da = D(a), db = D(b), anio = hoy.slice(0, 4);
  const ya = a.slice(0, 4) !== anio ? ` ${a.slice(0, 4)}` : "", yb = b.slice(0, 4) !== anio ? ` ${b.slice(0, 4)}` : "";
  if (a === b) return `${conDia ? DSEM[da.getUTCDay()] + " " : ""}${da.getUTCDate()} ${MES[da.getUTCMonth()]}${yb}`;
  if (a.slice(0, 7) === b.slice(0, 7)) return `${da.getUTCDate()} – ${db.getUTCDate()} ${MES[db.getUTCMonth()]}${yb}`;
  return `${da.getUTCDate()} ${MES[da.getUTCMonth()]}${a.slice(0, 4) !== b.slice(0, 4) ? ya : ""} – ${db.getUTCDate()} ${MES[db.getUTCMonth()]}${yb}`;
}

const Chev = ({ d = "M6 9l6 6 6-6" }: { d?: string }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);

export default function SelectorFechas({
  k, from, to, hoy, onCambio, atajos = SF_ATAJOS, maxDias = 366, nota, etiqueta, icono, className, claseBoton, claseFechas, titulo = "Elige las fechas", aria = "Período",
}: {
  /** Clave del atajo elegido, o «personalizado». */
  k: string;
  from: string;
  to: string;
  /** Hoy (YYYY-MM-DD, hora de Chile): los días después no se pueden marcar. */
  hoy: string;
  onCambio: (k: string, from: string, to: string) => void;
  atajos?: SfAtajo[];
  maxDias?: number;
  /** Texto chico bajo el rango marcado (p. ej. con qué se compara). */
  nota?: (from: string, to: string) => string | null;
  /** Nombre en el botón (por defecto, el del atajo o «Personalizado»). */
  etiqueta?: string;
  icono?: ReactNode;
  className?: string;
  claseBoton?: string;
  claseFechas?: string;
  titulo?: string;
  aria?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const [a, setA] = useState<string | null>(null);
  const [b, setB] = useState<string | null>(null);
  const [h, setH] = useState<string | null>(null);
  const [mes, setMes] = useState(hoy.slice(0, 7)); // mes de la derecha (o el único, en celular)
  const raiz = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  // Computador: si abajo no cabe, abre hacia arriba; y no se sale por la derecha.
  const [pos, setPos] = useState({ arriba: false, dx: 0 });
  const hasta = to > hoy ? hoy : to;
  const nombre = etiqueta || atajos.find((x) => x[0] === k)?.[1] || (from === hasta ? "Un día" : "Personalizado");
  const fechas = sfTexto(from, hasta, hoy, from === hasta);

  const abrir = () => {
    setA(from); setB(hasta); setH(null); setMes(hasta.slice(0, 7)); setPos({ arriba: false, dx: 0 }); setAbierto(true);
  };
  const cerrar = () => setAbierto(false);
  useEffect(() => {
    if (!abierto) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") cerrar(); };
    const onDown = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (raiz.current && !raiz.current.contains(t)) cerrar();
    };
    document.addEventListener("keydown", onKey); document.addEventListener("mousedown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, [abierto]);

  useLayoutEffect(() => {
    if (!abierto) return;
    const el = pop.current, r0 = raiz.current;
    if (!el || !r0 || window.matchMedia("(max-width:760px)").matches) return;
    const t = r0.getBoundingClientRect(), hP = el.offsetHeight, wP = el.offsetWidth;
    const abajo = window.innerHeight - t.bottom - 8, encima = t.top - 8;
    const arriba = abajo < hP + 12 && encima > abajo;
    const sobra = t.left + wP - (document.documentElement.clientWidth - 16);
    const dx = sobra > 0 ? -Math.min(sobra, Math.max(0, t.left - 16)) : 0;
    if (arriba || dx) setPos({ arriba, dx });
    // Si no cabe ni arriba ni abajo, se mueve la página lo justo para verlo entero.
    if ((arriba ? encima : abajo) < hP + 12) requestAnimationFrame(() => el.scrollIntoView({ block: "nearest" }));
  }, [abierto]);

  const elegirAtajo = (kk: string) => {
    const r = sfRangoAtajo(kk, hoy);
    if (!r) return;
    cerrar(); onCambio(kk, r.from, r.to);
  };
  const tocarDia = (d: string) => {
    if (!a || b) { setA(d); setB(null); return; }
    if (d < a) { setB(a); setA(d); } else setB(d);
  };
  const aplicar = () => {
    if (!a) return;
    const f = a, t = b || a;
    // Si el rango marcado es igual a un atajo, se guarda como ese atajo (se lee mejor: «Ayer», «Últimos 7 días»).
    const igual = atajos.find(([kk]) => { const r = sfRangoAtajo(kk, hoy); return r && r.from === f && r.to === t; });
    cerrar(); onCambio(igual ? igual[0] : "personalizado", f, t);
  };

  // Atajo resaltado: el que coincide con lo marcado (mientras se marca a mano, ninguno).
  const marcado = a && b ? atajos.find(([kk]) => { const r = sfRangoAtajo(kk, hoy); return r && r.from === a && r.to === b; })?.[0] ?? null : a ? null : k;

  // Vista previa del rango mientras se elige el segundo día (computador: al pasar el mouse).
  const ini = a && !b && h ? (h < a ? h : a) : a;
  const fin = a && !b && h ? (h < a ? a : h) : b || a;
  const limite = (d: string) => d > hoy || (!!a && !b && Math.abs(sfDias(a, d)) > maxDias);

  const mesMas = (ym: string, n: number) => { const [y, m] = ym.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return ymd(d).slice(0, 7); };
  const mesIzq = mesMas(mes, -1);
  const puedeAdelante = mes < hoy.slice(0, 7);
  const cal = (ym: string, lado: "izq" | "der") => {
    const [y, m] = ym.split("-").map(Number);
    const off = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, n = ultimoDia(y, m - 1);
    const celdas: ReactNode[] = [];
    for (let i = 0; i < off; i++) celdas.push(<span key={"v" + i} className="sf-d" />);
    for (let d = 1; d <= n; d++) {
      const s = `${ym}-${String(d).padStart(2, "0")}`;
      const off2 = limite(s);
      const enR = ini && fin && s >= ini && s <= fin;
      const cls = ["sf-d", enR && s > ini! && s < fin! ? "in" : "", enR && s === ini ? "ini" : "", enR && s === fin ? "fin" : "", s === hoy ? "hoy" : ""].filter(Boolean).join(" ");
      celdas.push(
        <span key={s} className={cls}>
          <button type="button" disabled={off2} aria-pressed={!!enR} aria-label={`${d} de ${MES_L[m - 1].toLowerCase()}`}
            onClick={() => tocarDia(s)} onMouseEnter={() => setH(s)}>{d}</button>
        </span>,
      );
    }
    return (
      <div className={`sf-cal sf-${lado}`}>
        <div className="sf-calh">
          <button type="button" className="sf-nav sf-prev" onClick={() => setMes(mesMas(mes, -1))} aria-label="Mes anterior"><Chev d="M15 6l-6 6 6 6" /></button>
          <b>{MES_L[m - 1]} {y}</b>
          <button type="button" className="sf-nav sf-next" onClick={() => setMes(mesMas(mes, 1))} disabled={!puedeAdelante} aria-label="Mes siguiente"><Chev d="M9 6l6 6-6 6" /></button>
        </div>
        <div className="sf-dow">{["L", "M", "M", "J", "V", "S", "D"].map((x, i) => <span key={i}>{x}</span>)}</div>
        <div className="sf-days" onMouseLeave={() => setH(null)}>{celdas}</div>
      </div>
    );
  };
  const conAtajos = atajos.length > 0;
  const nDias = ini && fin ? sfDias(ini, fin) : 0;
  const notaTxt = a && nota ? nota(a, b || a) : null;

  return (
    <div className={`sf${className ? " " + className : ""}`} ref={raiz}>
      <style>{CSS}</style>
      <button type="button" className={claseBoton || "sf-b"} aria-haspopup="dialog" aria-expanded={abierto} aria-label={`${aria}: ${nombre}, ${fechas}. Cambiar`} onClick={() => (abierto ? cerrar() : abrir())}>
        {icono}<b>{nombre}</b><span className={claseFechas || "sf-dt"}>{fechas}</span><Chev />
      </button>
      {abierto && (
        <>
          <div className="sf-scr" onClick={cerrar} aria-hidden />
          <div ref={pop} className={`sf-pop${conAtajos ? "" : " sin"}`} role="dialog" aria-label={titulo}
            style={pos.arriba || pos.dx ? { ...(pos.arriba ? { top: "auto", bottom: "calc(100% + 8px)" } : {}), ...(pos.dx ? { left: pos.dx } : {}) } : undefined}>
            <div className="sf-mh"><b>{titulo}</b><button type="button" className="sf-x" onClick={cerrar} aria-label="Cerrar"><Chev d="M6 6l12 12M18 6L6 18" /></button></div>
            <div className="sf-body">
              {conAtajos && (
                <div className="sf-at">
                  {atajos.map(([kk, l], i) => kk === "|" ? <hr key={"s" + i} /> : (
                    <button key={kk} type="button" className={kk === marcado ? "on" : ""} onClick={() => elegirAtajo(kk)}>{l}</button>
                  ))}
                </div>
              )}
              <div className="sf-cals">{cal(mesIzq, "izq")}{cal(mes, "der")}</div>
            </div>
            <div className="sf-ft">
              <div className="sf-sel">
                {ini && fin ? <><b>{sfTexto(ini, fin, hoy)}{ini.slice(0, 4) === hoy.slice(0, 4) ? ` ${hoy.slice(0, 4)}` : ""}</b> · {nDias} {nDias === 1 ? "día" : "días"}</> : <b>Marca el primer día</b>}
                {a && !b ? <small>Marca el día final, o aplica solo este día</small> : notaTxt ? <small>{notaTxt}</small> : null}
              </div>
              <button type="button" className="sf-btn g" onClick={cerrar}>Cancelar</button>
              <button type="button" className="sf-btn a" onClick={aplicar} disabled={!a}>Aplicar</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const CSS = `
.sf{position:relative;display:inline-flex;min-width:0}
.sf-b{display:inline-flex;align-items:center;gap:9px;min-width:0;max-width:100%;border:1px solid #E7E5E0;background:#fff;border-radius:999px;padding:7px 12px 7px 15px;font:inherit;font-size:13.5px;color:#4C4A44;cursor:pointer;white-space:nowrap;transition:border-color .15s,box-shadow .15s}
.sf-b:hover{border-color:#D6D3D1}
.sf-b[aria-expanded="true"]{border-color:#F7DD9A;box-shadow:0 0 0 3px #FFF4D6}
.sf-b:focus-visible{outline:2px solid #FEAC01;outline-offset:1px}
.sf-b b{font-weight:700;color:#17160F}
.sf-dt{color:#6B675F;overflow:hidden;text-overflow:ellipsis;min-width:0}
.sf-b svg{flex:none;color:#9a968d}
.sf-scr{display:none}
.sf-pop{position:absolute;top:calc(100% + 8px);left:0;z-index:80;background:#fff;border:1px solid #ECEAE5;border-radius:16px;box-shadow:0 18px 50px rgba(68,64,60,.16),0 2px 6px rgba(68,64,60,.06);display:flex;flex-direction:column;width:max-content;max-width:calc(100vw - 32px);text-align:left;font-size:14px;color:#17160F;cursor:default}
.sf-mh{display:none}
.sf-body{display:flex}
.sf-at{width:190px;flex:none;border-right:1px solid #ECEAE5;padding:12px 10px;display:flex;flex-direction:column;gap:2px}
.sf-at button{border:1px solid transparent;background:none;text-align:left;font:inherit;font-size:14px;color:#4C4A44;padding:8px 12px;border-radius:9px;cursor:pointer;white-space:nowrap}
.sf-at button:hover{background:#F7F6F3}
.sf-at button.on{background:#FFF4D6;color:#A86E00;border-color:#F7DD9A;font-weight:600}
.sf-at hr{border:0;border-top:1px solid #ECEAE5;margin:6px 4px}
.sf-cals{display:flex;gap:26px;padding:14px 20px 8px}
.sf-cal{width:252px}
.sf-calh{display:flex;align-items:center;justify-content:space-between;height:32px;margin-bottom:6px}
.sf-calh b{font-size:14.5px;font-weight:600}
.sf-nav{width:30px;height:30px;border-radius:8px;border:1px solid #ECEAE5;background:#fff;display:grid;place-items:center;color:#4C4A44;cursor:pointer;padding:0}
.sf-nav:disabled{opacity:.35;cursor:default}
.sf-izq .sf-next,.sf-der .sf-prev{visibility:hidden}
.sf-dow,.sf-days{display:grid;grid-template-columns:repeat(7,1fr)}
.sf-dow span{font-size:11.5px;font-weight:600;color:#9a968d;text-align:center;padding:4px 0 6px}
.sf-d{height:36px;display:grid;place-items:center;position:relative}
.sf-d button{width:34px;height:34px;border-radius:999px;border:0;background:none;font:inherit;font-size:13.5px;color:#17160F;cursor:pointer;position:relative;z-index:1;padding:0;font-variant-numeric:tabular-nums}
.sf-d button:hover:not(:disabled){background:#F4F3F0}
.sf-d button:disabled{color:#CFCBC4;cursor:default}
.sf-d.in{background:#FFF8E8}
.sf-d.ini{background:linear-gradient(90deg,transparent 50%,#FFF8E8 50%)}
.sf-d.fin{background:linear-gradient(90deg,#FFF8E8 50%,transparent 50%)}
.sf-d.ini.fin{background:none}
.sf-d.ini button,.sf-d.fin button{background:#FFF4D6;box-shadow:inset 0 0 0 1.5px #F2C960;color:#A86E00;font-weight:700}
.sf-d.hoy button::after{content:"";position:absolute;bottom:4px;left:50%;width:4px;height:4px;margin-left:-2px;border-radius:50%;background:#A86E00}
.sf-ft{display:flex;align-items:center;gap:12px;border-top:1px solid #ECEAE5;padding:12px 14px 12px 20px}
.sf-sel{margin-right:auto;font-size:13.5px;color:#4C4A44;min-width:0}
.sf-sel b{font-weight:600;color:#17160F}
.sf-sel small{display:block;font-size:12.5px;color:#6B675F;margin-top:2px}
.sf-btn{font:inherit;font-size:14px;font-weight:600;border-radius:10px;padding:9px 18px;cursor:pointer;white-space:nowrap}
.sf-btn.g{border:1px solid #E2DFD8;background:#fff;color:#4C4A44}
.sf-btn.a{border:0;background:#FEAC01;color:#fff}
.sf-btn.a:disabled{opacity:.5;cursor:default}
.sf-x{width:32px;height:32px;border-radius:999px;border:0;background:#F4F3F0;display:grid;place-items:center;color:#4C4A44;cursor:pointer;padding:0}
@media (max-width:760px){
  .sf-scr{display:block;position:fixed;inset:0;z-index:1000;background:rgba(68,64,60,.34)}
  .sf-pop{position:fixed;top:50%;left:16px;right:16px;transform:translateY(-50%);z-index:1001;width:auto;max-width:none;max-height:calc(100dvh - 32px);overflow:auto;border-radius:18px;box-shadow:0 24px 60px rgba(68,64,60,.24)}
  .sf-mh{display:flex;align-items:center;justify-content:space-between;padding:14px 14px 2px 16px}
  .sf-mh b{font-size:16px;font-weight:700}
  .sf-body{flex-direction:column}
  .sf-at{width:auto;border-right:0;border-bottom:1px solid #ECEAE5;flex-direction:row;flex-wrap:wrap;gap:7px;padding:10px 16px 14px}
  .sf-at hr{display:none}
  .sf-at button{border:1px solid #E7E5E0;font-size:13px;font-weight:600;color:#78716C;padding:6px 12px;border-radius:999px}
  .sf-at button.on{border-color:#F7DD9A}
  .sf-cals{padding:10px 16px 4px}
  .sf-izq{display:none}
  .sf-cal{width:100%}
  .sf-der .sf-prev{visibility:visible}
  .sf-d{height:40px}
  .sf-d button{width:38px;height:38px}
  .sf-ft{flex-wrap:wrap;padding:12px 16px 16px;gap:10px}
  .sf-sel{width:100%}
  .sf-btn{flex:1}
}
@media (prefers-reduced-motion:no-preference){.sf-pop{animation:sfIn .14s ease-out}@keyframes sfIn{from{opacity:0;margin-top:-4px}to{opacity:1;margin-top:0}}}
`;

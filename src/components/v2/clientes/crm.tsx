"use client";
// Piezas compartidas de Clientes › Recuperación, Satisfacción y reseñas y Mensajes de cumpleaños (004 «Clientes v56»).
// Estilos copiados del prototipo (rstat, kc/k, rflow, rgrid3, ccats, irow, rmot, rtl, snum, swk…) con prefijo `cr-`.
import { useCallback, useEffect, useState } from "react";

const DIA = 864e5;
export const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
export const MESES_L = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const AVC = ["#F5E1C8", "#E3EBD5", "#E6DDF0", "#DCE8F0", "#F2DCD5", "#EFE6CC"];

/** Dirección de la página: cada pestaña, filtro y panel vive en ?params (Atrás vuelve a lo anterior). */
export function useUrl() {
  const [sp, setSp] = useState<URLSearchParams>(() => new URLSearchParams());
  useEffect(() => {
    const r = () => setSp(new URLSearchParams(window.location.search));
    r(); window.addEventListener("popstate", r); return () => window.removeEventListener("popstate", r);
  }, []);
  const set = useCallback((patch: Record<string, string | null>, replace = false) => {
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(patch)) { if (v) url.searchParams.set(k, v); else url.searchParams.delete(k); }
    const dest = url.pathname + url.search;
    if (dest === window.location.pathname + window.location.search) return;
    if (replace) window.history.replaceState(null, "", dest); else window.history.pushState(null, "", dest);
    setSp(new URLSearchParams(url.search));
  }, []);
  return [sp, set] as const;
}

/** Al cambiar de pestaña o filtro la lista puede quedar más corta y la página «salta» hacia arriba (dueño, dic 2026).
 *  Se fija el alto actual de la pantalla como mínimo, así el scroll queda donde estaba. */
export function fijarAlto(el: Element | null) {
  const r = el?.closest(".q") as HTMLElement | null;
  if (r) r.style.minHeight = `${r.offsetHeight}px`;
}

export function useMovil(px = 700) {
  const [m, setM] = useState(false);
  useEffect(() => {
    const q = window.matchMedia(`(max-width:${px}px)`); const r = () => setM(q.matches);
    r(); q.addEventListener("change", r); return () => q.removeEventListener("change", r);
  }, [px]);
  return m;
}

export const fechaCorta = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return `${d.getDate()} ${MESES[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? " " + d.getFullYear() : ""}`;
};
const hhmm = (d: Date) => d.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Santiago" });
/** «hace 2 h», «hoy 13:10», «ayer», «2 dic». */
export const cuando = (iso: string) => {
  const d = new Date(iso); const ms = Date.now() - d.getTime();
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  if (ms >= 0 && ms < 6 * 36e5) { const h = Math.floor(ms / 36e5); return h < 1 ? `hace ${Math.max(1, Math.floor(ms / 6e4))} min` : `hace ${h} h`; }
  if (d >= d0) return `hoy ${hhmm(d)}`;
  if (d.getTime() >= d0.getTime() - DIA) return "ayer";
  return fechaCorta(iso);
};
/** Cuándo sale un envío: «hoy 07:50», «mañana 07:50», «el 9 dic». */
export const sale = (iso: string) => {
  const d = new Date(iso); const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const dias = Math.floor((d.getTime() - d0.getTime()) / DIA);
  if (dias <= 0) return `hoy ${hhmm(d)}`;
  if (dias === 1) return `mañana ${hhmm(d)}`;
  return `el ${fechaCorta(iso)}`;
};
export const n1 = (v: number) => v.toFixed(1).replace(".", ",");

export const Stars = ({ v, of = 5 }: { v: number; of?: number }) => (
  <span className="cr-stars" aria-label={`${v} de ${of} estrellas`}>{"★".repeat(Math.max(0, Math.round(v)))}<i>{"★".repeat(Math.max(0, of - Math.round(v)))}</i></span>
);
export const SNum = ({ n }: { n: number | null }) => (
  <span className={`cr-snum${n == null ? " na" : n <= 2 ? " lo" : n === 3 ? " mid" : ""}`}>{n ?? "–"}<i>★</i></span>
);
export const Avi = ({ nombre, i, neutro }: { nombre: string; i: number; neutro?: boolean }) => (
  <span className="cr-avi" style={neutro ? { background: "#F1EFEA", color: "#57534E" } : { background: AVC[i % AVC.length] }}>{nombre.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "?"}</span>
);

export function Kpis({ items }: { items: { c: string; label: string; value: React.ReactNode; sub: React.ReactNode }[] }) {
  return (
    <div className="cr-kc">
      {items.map((k) => <div key={k.label} className="cr-k" style={{ ["--c" as string]: k.c }}><small>{k.label}</small><b>{k.value}</b><em>{k.sub}</em></div>)}
    </div>
  );
}

/** Paginador numerado: «‹ 1 2 3 … 9 ›» y «21–40 de 120». `pagina` empieza en 1. */
export function Paginador({ pagina, total, porPagina, onPagina }: { pagina: number; total: number; porPagina: number; onPagina: (p: number) => void }) {
  const paginas = Math.ceil(total / porPagina);
  if (paginas <= 1) return null;
  const p = Math.min(Math.max(1, pagina), paginas);
  const nums: (number | "…")[] = [];
  for (let i = 1; i <= paginas; i++) {
    if (i === 1 || i === paginas || Math.abs(i - p) <= 1) nums.push(i);
    else if (nums[nums.length - 1] !== "…") nums.push("…");
  }
  return (
    <nav className="cr-pag" aria-label="Páginas">
      <small>{((p - 1) * porPagina + 1).toLocaleString("es-CL")}–{Math.min(p * porPagina, total).toLocaleString("es-CL")} de {total.toLocaleString("es-CL")}</small>
      <span>
        <button type="button" disabled={p === 1} onClick={() => onPagina(p - 1)} aria-label="Página anterior">‹</button>
        {nums.map((n, i) => n === "…" ? <i key={`e${i}`}>…</i>
          : <button type="button" key={n} className={n === p ? "on" : ""} aria-current={n === p ? "page" : undefined} onClick={() => onPagina(n)}>{n}</button>)}
        <button type="button" disabled={p === paginas} onClick={() => onPagina(p + 1)} aria-label="Página siguiente">›</button>
      </span>
    </nav>
  );
}

export function Franja({ on, children, accion, onAccion, extra }: { on: boolean; children: React.ReactNode; accion?: string; onAccion?: () => void; extra?: React.ReactNode }) {
  return <div className={`cr-stat${on ? "" : " off"}`}><i /><span>{children}</span>{accion && onAccion && <button className="cr-lnk" onClick={onAccion}>{accion}</button>}{extra}</div>;
}

export function Seg<T extends string | number>({ value, options, onChange, cols }: { value: T; options: [T, string][]; onChange: (v: T) => void; cols?: number }) {
  return (
    <div className="cr-seg" style={cols ? { gridTemplateColumns: `repeat(${cols},1fr)` } : undefined}>
      {options.map(([k, l]) => <button type="button" key={String(k)} className={value === k ? "is-on" : ""} onClick={() => onChange(k)}>{l}</button>)}
    </div>
  );
}

export function Interruptor({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="cr-sw2">
      <span>{label}{hint && <small>{hint}</small>}</span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} className={`cr-sw${on ? " is-on" : ""}`} onClick={() => onChange(!on)} />
    </label>
  );
}

export function CrmStyles() { return <style>{CSS}</style>; }

/** Fila de una valoración (dueño, dic 2026): la MISMA en Inicio › Últimas valoraciones y en Clientes › Satisfacción.
 *  Estrellas amarillas, nombre, sucursal y fecha, y el comentario. Trae su propio estilo (no depende de CrmStyles). */
export function ValoracionFila({ nombre, nota, comentario, lugar, fecha, onClick, extra }: {
  nombre: string; nota: number | null; comentario: string | null; lugar?: string | null; fecha: string; onClick?: () => void; extra?: React.ReactNode;
}) {
  const n = nota == null ? null : Math.max(0, Math.min(5, Math.round(nota)));
  const cuerpo = (<>
    <span className="vf-h">
      <b className="vf-n">{nombre || "Anónimo"}</b>
      {n != null && <span className="vf-s" aria-label={`${n} de 5 estrellas`}>{"★".repeat(n)}<i>{"★".repeat(5 - n)}</i></span>}
      <span className="vf-d">{lugar ? `${lugar} · ` : ""}{cuando(fecha)}</span>
    </span>
    {comentario ? <span className="vf-t">«{comentario}»</span> : <span className="vf-t vf-mu">Sin comentario</span>}
    {extra}
  </>);
  return onClick
    ? <button type="button" className={`vf${n != null && n <= 2 ? " vf-lo" : ""}`} onClick={onClick}>{cuerpo}<svg className="vf-ch" viewBox="0 0 24 24" aria-hidden><path d="m9 18 6-6-6-6" /></svg></button>
    : <div className={`vf vf-st${n != null && n <= 2 ? " vf-lo" : ""}`}>{cuerpo}</div>;
}
export const VF_CSS = `
.vf-list{display:flex;flex-direction:column;gap:8px}
.vf{position:relative;display:block;width:100%;text-align:left;font:inherit;color:inherit;padding:12px 40px 12px 14px!important;border:1px solid #ECE9E2!important;border-radius:12px!important;background:#fff!important;box-shadow:none!important;min-height:0!important;transition:border-color .15s,background .15s,box-shadow .15s,transform .15s}
button.vf{cursor:pointer}
button.vf:hover{border-color:#FEAC01!important;background:#FFFCF2!important;box-shadow:0 4px 14px rgba(254,172,1,.12)!important;transform:translateY(-1px)}
.vf-st{padding-right:14px!important}
.vf-h{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.vf-n{font-weight:600;font-size:14px;color:#292524}
.vf-s{font-size:14px;color:#FEAC01;letter-spacing:1px;line-height:1}.vf-s i{font-style:normal;color:#E7E5E4}
.vf-d{margin-left:auto;font-size:12px;color:#78716C;white-space:nowrap}
.vf-t{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;margin-top:4px;font-size:13.5px;color:#57534E;line-height:1.45}
.vf-mu{color:#A8A29E;font-style:italic}
.vf-nu{display:flex;align-items:center;gap:8px;margin-top:8px}
.vf-ch{position:absolute;right:14px;top:50%;width:16px;height:16px;margin-top:-8px;fill:none;stroke:#C9C4B8;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;transition:stroke .15s,transform .15s}
button.vf:hover .vf-ch{stroke:#E09A00;transform:translateX(2px)}
@media(max-width:560px){.vf-d{margin-left:0;width:100%}}
`;
export function VfStyles() { return <style>{VF_CSS}</style>; }

const CSS = `
.cr{--pline:#E2DFD8}
.cr-skl{display:grid;gap:10px}.cr-skl i{display:block;height:14px;border-radius:6px;background:linear-gradient(90deg,#F3F1EC,#FAF9F6,#F3F1EC);background-size:200% 100%;animation:crSk 1.2s linear infinite}.cr-skl i:nth-child(2n){width:70%}
@keyframes crSk{to{background-position:-200% 0}}
.cr-its{list-style:none;margin:6px 0 0;padding:0}.cr-its li{display:flex;gap:10px;align-items:flex-start;padding:9px 0;border-top:1px dashed #ECE9E2;font-size:13.5px}
.cr-its .q{color:#A8A29E;font-weight:600;min-width:24px}.cr-its .n{flex:1;min-width:0;color:#44403C}.cr-its .n small{display:block;font-size:12px;color:#A8A29E;margin-top:2px}.cr-its b{color:#44403C;font-weight:600;white-space:nowrap}
.cr-tot{border-top:1px solid #ECE9E2;margin-top:4px;padding-top:8px;display:grid;gap:4px;font-size:13px;color:#78716C}.cr-tot div{display:flex;justify-content:space-between}.cr-tot .t{font-size:15px;font-weight:700;color:#292524;margin-top:2px}
.cr-kv{display:grid;gap:8px;margin-top:14px;background:#FAF9F6;border-radius:12px;padding:12px 14px}.cr-kv div{display:flex;justify-content:space-between;gap:14px;font-size:13px}.cr-kv span{color:#A8A29E;flex:none}.cr-kv b{color:#44403C;font-weight:500;text-align:right;min-width:0;overflow-wrap:anywhere}.cr-kv a{color:inherit}
.cr-link{display:inline-flex;align-items:center;gap:4px;margin-top:10px;font-size:13px;font-weight:600;color:#B45309;text-decoration:none}
.cr-link:hover{text-decoration:underline}
.cr .cr-hd{margin-bottom:14px}
.cr .cr-tnd{display:flex;align-items:flex-start;gap:7px;margin:8px 0 0;font-size:12.5px;line-height:1.45;color:#78716C}
.cr .cr-tnd svg{width:14px;height:14px;flex-shrink:0;margin-top:2px;color:#A8A29E}
.cr .cr-tnd.is-sin{margin-top:10px;padding:9px 12px;border-radius:10px;background:#FFF4D6;border:1px solid #F7DD9A;color:#7A5200;font-size:13px;max-width:760px}
.cr .cr-tnd.is-sin svg{color:#A86E00}
.cr .cr-tnd.is-sin b{color:#5C3F00}
.cr .cr-tnd.is-sin button{background:none;border:0;padding:0;font:inherit;font-weight:700;color:#A86E00;text-decoration:underline;text-underline-offset:2px;cursor:pointer;white-space:nowrap}
.cr .cr-hd h1{font-size:26px;margin:0 0 4px}
.cr .cr-hd p{color:var(--ink2);margin:0;max-width:720px;line-height:1.5}
.cr-stat .cr-sw{flex:none;margin-left:4px}
.cr-cfm-ov{position:fixed;inset:0;z-index:140;background:rgba(15,15,16,.4);display:grid;place-items:center;padding:16px;font-family:Inter,system-ui,sans-serif}
.cr-cfm{width:min(420px,100%);background:#fff;border-radius:18px;padding:22px;box-shadow:0 30px 80px rgba(41,37,36,.3)}
.cr-cfm>b{display:block;font-size:17px;color:#57534E}.cr-cfm p{margin:8px 0 18px;color:#78716C;font-size:14px;line-height:1.5}
.cr-cfm>div{display:flex;justify-content:flex-end;gap:8px}
.cr-ttl{display:flex;align-items:center;flex-wrap:wrap;gap:6px 12px;margin-bottom:4px}.cr .cr-hd .cr-ttl h1{margin:0}.cr-ttl .cr-como{margin-left:0}
.cr-stat{display:flex;align-items:center;gap:10px;padding:10px 14px;border:1px solid #EFEDE8;border-radius:12px;background:#fff;font-size:13.5px;color:var(--ink2);margin-bottom:8px}
.cr-stat>span{flex:1;min-width:0}.cr-stat b{color:var(--ink)}
.cr-stat>span>small{display:block;color:#78716C;font-size:12.5px;line-height:1.4;margin-top:1px}.cr-stat:has(>span>small:not(.cr-only-d))>i{align-self:flex-start;margin-top:6px}
.cr-stat>i{width:8px;height:8px;border-radius:50%;background:#22C55E;box-shadow:0 0 0 3px #DCFCE7;flex:none}
.cr-stat.off>i{background:#D97706;box-shadow:0 0 0 3px var(--amber-tint)}
.cr-lnk{color:var(--amber-ink)!important;font-weight:600!important;text-decoration:underline;text-underline-offset:2px;flex:none;padding:0}
.cr-kc{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin:12px 0}
.cr-k{background:#fff;border:1px solid var(--pline);border-radius:14px;padding:14px 16px;border-top:3px solid var(--c,#7c3aed);min-width:0}
.cr-k small{display:block;font:600 10.5px var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--ink3)}
.cr-k b{display:block;font-size:22px;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:700;font-variant-numeric:tabular-nums}
.cr-k b .kof{font-size:14px;color:var(--ink3);font-weight:600}
.cr-k em{display:block;font-style:normal;font-size:12px;color:var(--ink3);margin-top:2px}
.cr-flow{display:flex;align-items:stretch;gap:8px;margin-bottom:14px;flex-wrap:wrap}
.cr-flow>span{flex:1 1 150px;min-width:0;padding:4px 2px}
.cr-flow b{display:block;font-size:13.5px}.cr-flow small{display:block;font-size:12px;color:var(--ink3);margin-top:1px}
.cr-flow>i{font-style:normal;color:#C9C4B8;align-self:center;font-size:16px}
.cr-back{width:38px;height:38px;border-radius:10px!important;border:1px solid var(--line)!important;background:#fff!important;display:grid;place-items:center;cursor:pointer;padding:0!important;color:#57534E;box-shadow:none!important;flex:none}.cr-back svg{width:18px;height:18px}.cr-back:hover{background:#FAF8F4!important}
.cr-nav{display:grid;border:1px solid var(--line,#ECEAE5);border-radius:14px;overflow:hidden;background:#fff}
.cr-nav button{display:flex!important;align-items:center;gap:12px;width:100%;text-align:left;border:0!important;border-radius:0!important;background:#fff!important;padding:13px 14px!important;cursor:pointer;font:inherit;color:inherit;box-shadow:none!important;transition:background .15s;-webkit-tap-highlight-color:transparent}
.cr-nav button+button{border-top:1px solid var(--line,#ECEAE5)!important}
@media (hover:hover){.cr-nav button:hover{background:#FAFAF9!important}}
.cr-nav button:active{background:#F5F5F4!important}
.cr-nav button>svg{width:18px;height:18px;color:#A8A29E;flex:none}
.cr-nav-i{width:20px;display:grid;place-items:center;flex:none;color:#78716C}.cr-nav-i svg{width:18px;height:18px}
.cr-nav-t{flex:1;min-width:0}.cr-nav-t b{display:block;font-size:14.5px;font-weight:600;color:#44403C}.cr-nav-t small{display:block;font-size:12.5px;color:#A8A29E;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:1px}
.cr-mf-h{display:flex;align-items:center;gap:10px;margin-bottom:10px}.cr-mf-s{font-weight:700;color:#A86E00;font-size:13.5px}.cr-mf-s small{color:var(--ink3);font-weight:500}
.cr-mf-c{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:13.5px;color:var(--ink2);margin-bottom:14px}.cr-mf-c span{display:inline-flex;align-items:center;gap:6px}.cr-mf-c svg{width:14px;height:14px;color:var(--ink3)}.cr-mf-c a{color:inherit}
.cr-mf-k{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.cr-mf-k div{background:#FAF8F4;border-radius:12px;padding:10px 12px}.cr-mf-k small{display:block;font-size:11.5px;color:var(--ink3)}.cr-mf-k b{font-size:15px}
.cr-mf-t{display:flex;flex-wrap:wrap;gap:6px}.cr-mf-t span{font-size:12.5px;background:#F5F3EF;border-radius:999px;padding:4px 10px;color:var(--ink2)}
.cr-mf-e{list-style:none;margin:0;padding:0}.cr-mf-e li{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-top:1px solid #F3F1EC}.cr-mf-e li:first-child{border-top:0}.cr-mf-e b{display:block;font-size:13.5px;font-weight:600}.cr-mf-e small{display:block;font-size:12px;color:var(--ink3)}.cr-mf-e li>small{flex:none}
@media(max-width:560px){.cr-mf-k{grid-template-columns:repeat(2,1fr)}}
.cm-ops{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.cm-ops button{display:flex!important;gap:10px;align-items:flex-start;text-align:left;border:1px solid var(--line)!important;background:#fff!important;border-radius:14px!important;padding:12px!important;cursor:pointer;font:inherit;color:inherit;box-shadow:none!important}
.cm-ops button:hover{border-color:#FED680!important}.cm-ops button.on{border-color:#FEAC01!important;background:#FFF8E6!important;box-shadow:0 0 0 1px #FEAC01!important}
.cm-i{font-size:20px;line-height:1}.cm-ops b{display:block;font-size:14px}.cm-ops small{display:block;font-size:12px;color:var(--ink3);line-height:1.4;margin-top:2px}
.cm-op{font-weight:500;color:var(--ink3);font-size:12.5px}
.cm-pcts{display:flex;flex-wrap:wrap;gap:6px}
.cm-pcts button{border:1px solid var(--line)!important;background:#fff!important;border-radius:999px!important;padding:6px 14px!important;font:inherit;font-size:13.5px!important;font-weight:600;color:var(--ink2);cursor:pointer;box-shadow:none!important;min-height:0!important}
.cm-pcts button.on{background:#FFF4D6!important;border-color:#FEAC01!important;color:#57534E}
.cm-n{margin:8px 0 0;font-size:12.5px;color:var(--ink3)}
.cm-ta{width:100%;margin-top:8px;resize:vertical;font:inherit;line-height:1.5}
.cm-err{margin:8px 0 0;color:#B91C1C;font-size:13px}
.cm-prev{margin:0 0 12px;padding:9px 12px;border-radius:10px;background:#FFF8E6;font-size:13px;color:#7A5200}
.cm-pv{border:1px solid var(--line);border-radius:14px;overflow:hidden;background:#f5f5f5}
.cm-pvh{background:#fff;padding:10px 14px;border-bottom:1px solid var(--line)}.cm-pvh small{display:block;font-size:12px;color:var(--ink3)}.cm-pvh b{font-size:14px}
.cm-pv iframe{display:block;width:100%;height:560px;border:0;background:#f5f5f5}
.cm-ok{display:flex;gap:12px;align-items:flex-start}.cm-ok>span{flex:none;width:34px;height:34px;border-radius:50%;background:#ECFDF3;color:#15803D;display:grid;place-items:center;font-weight:800}
.cm-ok b{font-size:15px}.cm-ok p{margin:6px 0 0;font-size:13.5px;color:var(--ink2);line-height:1.5}
@media(max-width:560px){.cm-ops{grid-template-columns:1fr}}
.cr-como{display:inline-flex!important;align-items:center;gap:5px;border:1px solid #FDDD8C!important;background:#FFF6DD!important;padding:3px 11px 3px 8px!important;min-height:0!important;border-radius:999px!important;font:inherit;font-size:13px!important;font-weight:600;color:#8A5A00!important;cursor:pointer;white-space:nowrap;box-shadow:none!important;margin-left:4px;vertical-align:1px;transition:background .15s}
.cr-como:hover{background:#FFECB3!important;border-color:#FEAC01!important}.cr-como svg{width:15px;height:15px;color:#E09A00}
.cr-nm small .cr-cod,.cr-cod{display:inline!important;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;font-weight:600;background:#FFF4D6;color:#7A5200;border-radius:4px;padding:1px 5px;letter-spacing:.02em}
.cr-ord{display:flex;align-items:center;gap:6px;padding:10px 16px;flex-wrap:wrap;font-size:12px;color:var(--ink3)}
.cr-ord button{display:inline-flex!important;align-items:center;gap:3px;border:1px solid var(--line)!important;background:#fff!important;border-radius:999px!important;padding:3px 10px!important;min-height:0!important;font-family:inherit;font-size:12px!important;font-weight:500;color:var(--ink2);cursor:pointer;box-shadow:none!important}
.cr-ord button.on{background:#FFF4D6!important;border-color:#FEAC01!important;color:#57534E;font-weight:600}.cr-ord svg{width:12px;height:12px}
.cr-cf-l{margin:4px 0 18px;color:var(--ink2)}
.cr-cf{list-style:none;margin:0;padding:0;position:relative}
.cr-cf li{display:flex;gap:14px;position:relative;padding-bottom:18px}
.cr-cf li:not(:last-child)::before{content:"";position:absolute;left:21px;top:46px;bottom:4px;border-left:2px dashed #E7E3DA}
.cr-cf-i{flex:none;width:44px;height:44px;border-radius:14px;display:grid;place-items:center;background:color-mix(in srgb,var(--t) 13%,#fff);color:var(--t)}
.cr-cf-i svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.cr-cf small{display:block;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--t)}
.cr-cf li>div>b{display:block;font-size:15px;margin:1px 0 3px}.cr-cf p b{font-weight:700}.cr-cf p{margin:0;font-size:13.5px;color:var(--ink2);line-height:1.5}
.cr-cf-r{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:4px 0 14px;padding:14px;border-radius:12px;background:#FAF8F4}
.cr-cf-r div{text-align:center}.cr-cf-r b{display:block;font-size:18px}.cr-cf-r small{font-size:12px;color:var(--ink3)}
.cr-cf-n{margin:0;font-size:12.5px;color:var(--ink3);line-height:1.5}
.cr-grid{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;align-items:start}
.cr-grid>*{min-width:0}
.cr-grid.cr-g1{grid-template-columns:minmax(0,1fr)}
.cr-why{margin:0 0 16px;padding:18px 20px}
.cr-why-h{display:flex;align-items:flex-end;justify-content:space-between;gap:8px 16px;flex-wrap:wrap;margin-bottom:6px}
.cr-why-h h2{margin:0;font-size:17px;font-weight:700;color:var(--ink);letter-spacing:-.01em}
.cr-why-h small{display:block;font-size:12.5px;color:var(--ink3);margin-top:2px}
.cr-why-top{font-size:13px;color:#8A5A00;background:#FFF6DD;border:1px solid #FDDD8C;border-radius:999px;padding:4px 12px}
.cr-why-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 28px}
.cr-why .cr-mb{font-size:13.5px;margin-top:10px}.cr-why .cr-mb i{height:8px}.cr-why .cr-mb u{background:#FEAC01}
.cr-why .cr-mb em{font:500 12px Inter,system-ui,sans-serif;font-style:normal;color:var(--ink3)}
@media(max-width:700px){.cr-why-g{grid-template-columns:1fr}.cr-why{padding:16px}}
.cr-pag{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:12px 2px 0}
.cr-pag small{font-size:12.5px;color:var(--ink3)}
.cr-pag span{display:flex;align-items:center;gap:4px}
.cr .cr-pag button{min-width:34px;height:34px;padding:0 8px;border-radius:9px;border:1px solid var(--line);background:#fff;font:600 13px var(--sans,inherit);color:var(--ink2);cursor:pointer}
.cr .cr-pag button:hover:not(:disabled){border-color:#E9A548;color:var(--amber-ink)}
.cr .cr-pag button.on{background:var(--amber);border-color:var(--amber);color:#fff}
.cr .cr-pag button:disabled{opacity:.4;cursor:default}
.cr-pag i{font-style:normal;color:var(--mute);padding:0 2px}
.cr-cats{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:0 0 12px;padding:2px 2px 2px 2px}.cr-cats::-webkit-scrollbar{display:none}
.cr .cr-cats button{flex:none;display:flex;align-items:center;gap:6px;padding:6px 12px;border-radius:99px;font-weight:600;font-size:13px;color:var(--ink2);border:1px solid transparent}
.cr .cr-cats button span{font:600 11px var(--mono);color:var(--mute)}
.cr .cr-cats button.is-on{background:#fff;border-color:var(--amber);color:var(--amber-ink);box-shadow:0 0 0 3px var(--amber-tint2)}
.cr-box{background:#fff;border:1px solid var(--pline);border-radius:14px;padding:16px}
.cr-list{background:#fff;border:1px solid var(--pline);border-radius:14px;overflow:hidden}
.cr-row{display:flex;align-items:center;gap:14px;width:100%;text-align:left;padding:12px 16px;border-top:1px solid #F3F1EC;background:#fff}
.cr-row:first-child{border-top:0}
button.cr-row{cursor:pointer}button.cr-row:hover{background:#FCFBF9}
.cr-row>svg.cr-chev{width:16px;height:16px;color:#C9C4B8;flex:none}
.cr-avi{width:40px;height:40px;border-radius:50%;flex:none;display:grid;place-items:center;font-weight:700;font-size:13.5px;color:var(--ink2)}
.cr-nm{flex:1;min-width:0}.cr-nm b{display:block;font-size:14.5px;font-weight:600}
.cr-nm>small{display:block;color:var(--ink3);font-size:13px;margin-top:1px;line-height:1.4}
.cr-nm em.mu{color:var(--ink3)}
.cr-cst{width:96px;text-align:right;flex:none}.cr-cst small{display:block;font-size:11.5px;color:var(--ink3)}.cr-cst b{font-size:13.5px;font-weight:600}
.cr-rs{display:flex;flex-direction:column;align-items:flex-end;gap:4px;flex:none;min-width:96px}.cr-rs b{font:600 13.5px var(--mono)}
.cr-pp{font:700 10px var(--mono);letter-spacing:.04em;text-transform:uppercase;padding:2px 8px;border-radius:99px;white-space:nowrap;display:inline-block}
.cr-pp.ok{background:#DCFCE7;color:#15803D}
.cr-pp.pay{border:1px solid #F7D3A1;color:#B45309;background:#fff}
.cr-pp.anon{border:1px solid #E7E4DD;color:#78716C;background:#F5F4F1}
.cr-pp.new{background:#DCFCE7;color:#15803D}
.cr-mot{padding:14px 16px}
.cr-eb{font:600 11px var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--ink3);margin:22px 0 10px}
.cr-mot>.cr-eb:first-child{margin-top:0}
.cr-mot>small{display:block;margin-bottom:8px;font-size:12px;color:var(--ink3)}
.cr-mb{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;margin-top:9px;font-size:13px}
.cr-mb>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cr-mb b{font:600 12.5px var(--mono)}
.cr-mb i{grid-column:1/3;height:6px;background:#F1EFEA;border-radius:99px;overflow:hidden}
.cr-mb u{display:block;height:100%;background:#F4C58C;border-radius:99px}.cr-mb u.st{background:#F7C948}
.cr-swk{display:flex;align-items:flex-end;gap:6px;height:84px;margin-top:4px}
.cr-swk span{flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:3px;min-width:0}
.cr-swk i{width:100%;background:#F7C948;border-radius:4px 4px 0 0;min-height:3px}
.cr-swk i.na{background:#F1EFEA}
.cr-swk span:last-child i{background:#E0A800}
.cr-swk small{font-size:10.5px;color:var(--ink3)}
.cr-hint{display:block;color:var(--ink3);font-size:12px;margin:6px 2px 0;line-height:1.5}
.cr-mu{color:var(--ink3);font-size:12.5px}
.cr-stars{color:#F59E0B;letter-spacing:1px;white-space:nowrap}.cr-stars i{font-style:normal;color:#E7E5E4}
.cr-snum{width:40px;height:40px;border-radius:12px;flex:none;display:grid;place-items:center;grid-auto-flow:column;gap:1px;font-weight:700;font-size:15px;background:#ECFDF3;color:#166534}
.cr-snum i{font-style:normal;font-size:11px}
.cr-snum.lo{background:#FEECEC;color:#B91C1C}.cr-snum.mid{background:var(--amber-tint2);color:#6B4600}.cr-snum.na{background:#F5F4F1;color:var(--ink3)}
.cr-tabs{display:flex;gap:4px;border-bottom:1px solid var(--pline);margin:12px 0;overflow-x:auto;scrollbar-width:none}.cr-tabs::-webkit-scrollbar{display:none}
.cr .cr-tabs button{padding:10px 12px;font-weight:600;color:var(--ink3);border-bottom:2px solid transparent;margin-bottom:-1px;white-space:nowrap;font-size:14.5px}
.cr .cr-tabs button.is-on{color:var(--ink);border-bottom-color:var(--amber)}
.cr .cr-tabs .cn{font:600 11px var(--mono);opacity:.6;margin-left:4px}
.cr .cr-tabs .cn.al{opacity:1;background:#FEE2E2;color:#B91C1C;border-radius:99px;padding:1px 6px}
.cr-seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;background:#F3F1EC;border-radius:11px;padding:3px;gap:3px}
.cr .cr-seg button{padding:8px 6px;border-radius:8px;font-size:13px;font-weight:600;color:var(--ink2);white-space:nowrap;min-width:0;overflow:hidden;text-overflow:ellipsis}
.cr .cr-seg button.is-on{background:#fff;color:var(--ink);box-shadow:0 1px 2px rgba(0,0,0,.08)}
.cr-sw2{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:8px 0;font-size:13.5px;font-weight:500;color:var(--ink);border-bottom:1px dashed #EFEDE8;cursor:pointer}
.cr-sw2>span{min-width:0}.cr-sw2 small{display:block;color:var(--ink3);font-size:12px;margin-top:2px;font-weight:400}
.cr-sw{width:34px;height:20px;border-radius:99px;background:#D6D3D1!important;position:relative;transition:background .15s;flex:none}
.cr-sw::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:99px;background:#fff;transition:transform .15s;box-shadow:0 1px 2px rgba(0,0,0,.2)}
.cr-sw.is-on{background:#16A34A!important}.cr-sw.is-on::after{transform:translateX(14px)}
.cr-pes{padding:16px 0;border-bottom:1px solid #EFEDE8}.cr-pes:last-child{border-bottom:0}
.cr-pes h4{margin:0 0 10px;font-size:14px;font-weight:700}
.cr-pes h4 small{font:500 12px Inter,system-ui,sans-serif;color:var(--ink3);margin-left:6px}
.cr-pes label.lb{display:block;font-size:12.5px;font-weight:600;color:var(--ink2);margin:10px 0 5px}
.cr-pes input,.cr-pes textarea,.cr-in{width:100%;font:inherit;font-size:14px;padding:10px 12px;border:1px solid var(--pline);border-radius:10px;background:#fff;outline:none;resize:vertical;color:var(--ink)}
.cr-pes input:focus,.cr-pes textarea:focus,.cr-in:focus{border-color:var(--amber);box-shadow:0 0 0 3px var(--amber-tint2)}
.cr-ist{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.cr-ist>div{background:#FAF9F7;border:1px solid #EFEDE8;border-radius:12px;padding:10px 12px;min-width:0}
.cr-ist small{display:block;font-size:11.5px;font-weight:600;color:var(--ink3);margin-bottom:3px}
.cr-ist b{font-size:16px;white-space:nowrap;font-weight:700}
.cr-tl{display:flex;gap:12px;position:relative;padding-bottom:14px}
.cr-tl:not(:last-child)::before{content:"";position:absolute;left:5px;top:16px;bottom:0;width:2px;background:#EFEDE8}
.cr-tl>i{width:12px;height:12px;border-radius:50%;border:2px solid #D6D3CC;background:#fff;flex:none;margin-top:3px}
.cr-tl.ok>i{border-color:#86C49A;background:#DCFCE7}
.cr-tl>div{flex:1;min-width:0}.cr-tl b{display:block;font-size:14px;font-weight:700}.cr-tl small{display:block;color:var(--ink3);font-size:12.5px;margin-top:1px}
.cr-tq{margin-top:8px;background:#FAF9F7;border:1px solid #EFEDE8;border-radius:12px;padding:10px 12px;font-size:13px;color:var(--ink2)}
.cr-tq p{margin:6px 0 0;font-style:italic}
.cr .cr-tq b{display:inline;font-size:13px}
.cr-p2{display:flex;align-items:baseline;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px dashed #EFEDE8;font-size:13.5px}
.cr-p2>span{min-width:0}.cr-p2 small{color:var(--ink3)}.cr-p2:last-child{border-bottom:0}
.cr-quote{font-size:15px;line-height:1.5;color:var(--ink);font-style:italic}
.cr-warn{background:var(--amber-tint2);border-radius:10px;padding:9px 12px;font-size:13px;color:#6B4600;line-height:1.5}
.cr-sqr{display:flex;align-items:center;gap:8px;margin-bottom:6px}.cr-sqr input{flex:1;min-width:0}
.cr-x{font-size:12.5px;font-weight:600;color:var(--ink3)!important;padding:2px 6px!important;border-radius:6px}.cr-x:hover{color:#B91C1C!important;background:#FEF2F2!important}
.cr-prev{background:#FAF9F7;border:1px solid #EFEDE8;border-radius:14px;padding:16px;font-size:13.5px}
.cr-prev>b{font-size:15px;display:block}.cr-prev p{color:var(--ink2);margin:6px 0 10px}
.cr-prq{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 0;border-top:1px dashed #E7E5E0}.cr-prq .cr-stars{font-size:17px}
.cr-prev>small{display:block;color:var(--ink3);margin-top:8px}
.cr-sm{padding:7px 11px!important;font-size:13px!important}
.cr-nud{font-style:normal;font-size:11px;font-weight:700;background:var(--amber-tint2);color:#6B4600;padding:2px 7px;border-radius:99px;margin-left:6px;vertical-align:1px}
.cr-err{background:#FEF2F2;color:#B91C1C;border-radius:10px;padding:10px 12px;font-size:13px;margin-bottom:12px}
.cr-empty{padding:28px 16px;text-align:center;color:var(--ink3);font-size:13.5px}.cr-empty b{display:block;color:var(--ink);font-size:15px;margin-bottom:4px}
.cr .q-pan-h .cr-avi,.cr .q-pan-h .cr-snum{width:36px;height:36px}
.cr .q-pan-b{padding-top:0}
@media(max-width:900px){.cr-grid{grid-template-columns:1fr}.cr-flow>i{display:none}.cr-flow>span{flex:1 1 40%}}
@media(max-width:700px){
 .cr .cr-hd h1{font-size:24px}
 .cr-only-d{display:none!important}
 .cr-kc .cr-k:nth-child(3):last-child{grid-column:1/-1}
 .cr-kc{grid-template-columns:1fr 1fr}
 .cr-k{padding:12px 13px}
 .cr-row{gap:12px;padding:12px 14px}
 .cr-rs{min-width:0}
 .cr-tabs{gap:8px}
 .cr .cr-seg button{font-size:12.5px;padding:8px 3px}
}
`;

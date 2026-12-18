"use client";
// Kit de piezas del diseño nuevo (decisión 004 · prototipo app-unificada).
// Todo lo nuevo se arma con estas piezas para que se vea igual en todas partes.
// Reglas: nada negro (#57534E), fondo ámbar = texto blanco, poca info por pantalla,
// panel lateral solo para detalle/edición.
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X, ChevronRight, ArrowRight } from "lucide-react";
import CargaQC from "./CargaQC";

export const fmt = (n: number | null | undefined) =>
  n == null || isNaN(n as number) ? "—" : (n < 0 ? "−" : "") + "$" + Math.round(Math.abs(n)).toLocaleString("es-CL");
export const qty = (n: number) => (Math.round(n * 100) / 100).toLocaleString("es-CL");
export const initials = (s?: string | null) => (s || "?").split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
export const slugify = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function PageHead({ title, lead, actions }: { title: string; lead?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="q-hd">
      <div><h1>{title}</h1>{lead && <p className="q-lead">{lead}</p>}</div>
      {actions && <div className="q-hd-a">{actions}</div>}
    </div>
  );
}

export function Btn({ kind = "ghost", children, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "pri" | "ghost" | "danger" | "link" }) {
  return <button {...p} className={`q-btn q-${kind}${p.className ? " " + p.className : ""}`}>{children}</button>;
}

export function Stats({ items }: { items: { label: string; value: React.ReactNode; tone?: "dn" | "warn" | "up"; sub?: React.ReactNode }[] }) {
  return (
    <div className="q-stats" style={{ gridTemplateColumns: `repeat(${items.length},minmax(0,1fr))` }}>
      {items.map((s, i) => (
        <div key={i}><small>{s.label}</small><b className={s.tone ? "q-" + s.tone : ""}>{s.value}</b>{s.sub && <em>{s.sub}</em>}</div>
      ))}
    </div>
  );
}

/** `mas`: pie con link al reporte completo («Ver reporte completo →»), pegado abajo de la caja. */
export function Box({ children, className, title, style, mas }: { children: React.ReactNode; className?: string; title?: string; style?: React.CSSProperties; mas?: { href: string; label?: string } }) {
  return <div className={`q-box${mas ? " q-bxm" : ""}${className ? " " + className : ""}`} style={style}>{title && <div className="q-eb">{title}</div>}{children}{mas && <a className="q-bxf" href={mas.href}>{mas.label || "Ver reporte completo"} <ArrowRight /></a>}</div>;
}

export function Row({ onClick, lead, title, sub, right, chev = true }: { onClick?: () => void; lead?: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode; chev?: boolean }) {
  const Tag: any = onClick ? "button" : "div";
  return (
    <Tag className={`q-row${onClick ? " q-click" : ""}`} onClick={onClick}>
      {lead}
      <span className="q-row-t"><b>{title}</b>{sub && <small>{sub}</small>}</span>
      {right && <span className="q-row-r">{right}</span>}
      {onClick && chev && <ChevronRight className="q-chev" />}
    </Tag>
  );
}

export const Av = ({ text }: { text: string }) => <span className="q-av">{text}</span>;
export const Pill = ({ tone = "mute", children }: { tone?: "ok" | "warn" | "dn" | "mute" | "amber"; children: React.ReactNode }) => <span className={`q-pill q-pill-${tone}`}>{children}</span>;

export function Switch({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="q-sw">
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <button type="button" role="switch" aria-checked={on} aria-label={label} className={`q-swb${on ? " on" : ""}`} onClick={() => onChange(!on)} />
    </label>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div className="q-seg">{options.map(([k, l]) => <button type="button" key={k} className={value === k ? "on" : ""} onClick={() => onChange(k)}>{l}</button>)}</div>;
}

export function Field({ label, opt, children, hint }: { label: string; opt?: boolean; children: React.ReactNode; hint?: string }) {
  return <div className="q-f"><label>{label}{opt && <small> opcional</small>}</label>{children}{hint && <small className="q-hint">{hint}</small>}</div>;
}

/** Panel lateral (detalle o edición). */
/** `portal`: se dibuja directo en <body> (dentro de un .q), por si la pantalla que lo abre tiene animación o capas
 *  que lo dejan detrás de la barra de arriba en el celular (se perdían el título, Volver y Cerrar). */
export function Panel({ open, onClose, title, lead, children, footer, portal }: { open: boolean; onClose: () => void; title: React.ReactNode; lead?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; portal?: boolean | string }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  const el = (
    <div className="q-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="q-pan" role="dialog" aria-modal="true">
        <div className="q-pan-h">{lead}<h3>{title}</h3><button className="q-btn q-ghost q-ico" onClick={onClose} aria-label="Cerrar"><X /></button></div>
        <div className="q-pan-b">{children}</div>
        {footer && <div className="q-pan-f">{footer}</div>}
      </div>
    </div>
  );
  if (portal && typeof document !== "undefined") return createPortal(<div className={typeof portal === "string" ? `q ${portal}` : "q"}>{el}</div>, document.body);
  return el;
}

export function Empty({ title, text, action }: { title: string; text?: string; action?: React.ReactNode }) {
  return <div className="q-empty"><b>{title}</b>{text && <p>{text}</p>}{action}</div>;
}

/** Carga dentro de una sección: circulito ámbar girando y un texto corto. `chico`: en línea, para paneles y listas. */
export function Girando({ texto = "Cargando…", chico = false }: { texto?: string; chico?: boolean }) {
  // Carga de sección = loader QC (logo + barrita ámbar). El spinner queda solo para cargas chicas dentro de un bloque.
  if (!chico) return <CargaQC enLinea texto={texto} />;
  return <div className="q-gir chico" role="status" aria-busy="true"><i aria-hidden="true" /><span>{texto}</span></div>;
}

export function Toast({ text }: { text: string | null }) {
  return text ? <div className="q-toast" role="status">{text}</div> : null;
}

/** Estilos del kit. Se inyecta una vez por página. */
export function V2Styles() { return <style>{CSS}</style>; }

const CSS = `
.q-gir{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;min-height:220px;padding:24px;color:var(--ink3);font-size:13.5px;font-weight:500}
.q-gir i{width:30px;height:30px;border-radius:50%;border:3px solid #F1E6CF;border-top-color:#FEAC01;animation:qgir .75s linear infinite}
.q-gir.chico{flex-direction:row;min-height:0;padding:14px 0;justify-content:flex-start;gap:10px}.q-gir.chico i{width:18px;height:18px;border-width:2.5px}
@keyframes qgir{to{transform:rotate(360deg)}}
/* iPhone hace zoom al tocar un campo con letra menor a 16px: en pantallas táctiles todos los campos van a 16px */
@media (hover:none) and (pointer:coarse){input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),select,textarea{font-size:16px!important}}
@media (prefers-reduced-motion:reduce){.q-gir i{animation-duration:2s}}

.q{--amber:#FEAC01;--amber-press:#EE9C00;--amber-ink:#A86E00;--amber-tint:#FFF1D1;--amber-tint2:#FFF8E8;--line:#ECEAE5;--pline:#E2DFD8;--hover:#F4F3F0;--ink:#17160F;--ink2:#4C4A44;--ink3:#6B675F;--mute:#9a968d;--dark:#57534E;--mono:'JetBrains Mono',ui-monospace,monospace;
 font-family:Inter,system-ui,sans-serif;color:var(--ink);font-size:14px}
.q *{box-sizing:border-box}
.q button{font:inherit;cursor:pointer;border:0;background:none;color:inherit}
.q input{text-overflow:ellipsis}
.q h1{font-size:26px;font-weight:800;letter-spacing:-.03em;margin:0 0 4px;color:var(--ink)}
.q-lead{color:var(--ink3);margin:0;line-height:1.5}
.q-hd{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:18px}
.q-hd-a{display:flex;gap:8px;flex:none}
.q-btn{display:inline-flex;align-items:center;gap:7px;padding:9px 14px;border-radius:10px;font-weight:600!important;font-size:14px;white-space:nowrap;transition:background .12s}
.q-btn svg{width:16px;height:16px}
.q-pri{background:var(--amber)!important;color:#fff!important}.q-pri:hover{background:var(--amber-press)!important}.q-pri:disabled{opacity:.6}
.q-ghost{background:#fff!important;box-shadow:inset 0 0 0 1px var(--pline);color:var(--ink2)!important}.q-ghost:hover{background:var(--hover)!important}
.q-danger{color:#B91C1C!important;padding-left:0;padding-right:0;text-decoration:underline;text-underline-offset:3px}
.q-link{color:var(--amber-ink)!important;padding:0;text-decoration:underline;text-underline-offset:3px}
.q-ico{padding:7px}
.q-stats{display:grid;gap:10px;margin-bottom:14px}
.q-stats>div{background:#FAF9F7;border:1px solid var(--line);border-radius:12px;padding:12px 14px;min-width:0}
.q-stats small{display:block;font-size:12px;font-weight:600;color:var(--ink3)}
.q-stats b{display:block;font-size:20px;font-weight:700;margin-top:4px;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.q-stats em{display:block;font-style:normal;font-size:12px;color:var(--ink3);margin-top:2px}
.q-dn{color:#B91C1C!important}.q-warn{color:#B45309!important}.q-up{color:#15803D!important}
.q-box{background:#fff;border:1px solid var(--line);border-radius:14px;overflow:hidden;margin-bottom:12px}
.q-box.pad{padding:16px 18px}
.q-eb{font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--mute);padding:14px 18px 4px}
.q-row{display:flex;align-items:center;gap:12px;width:100%;padding:12px 16px;border-top:1px solid #F3F1EC;text-align:left;background:#fff}
.q-box>.q-row:first-child,.q-eb+.q-row{border-top:0}
.q-click:hover{background:#FCFBF9}
.q-row-t{flex:1;min-width:0;display:flex;flex-direction:column}
.q-row-t b{font-weight:600;font-size:14.5px}.q-row-t small{color:var(--ink3);font-size:12.5px;margin-top:1px}
.q-row-r{display:flex;flex-direction:column;align-items:flex-end;text-align:right;flex:none}
.q-row-r b{font-variant-numeric:tabular-nums}.q-row-r small{font-size:11.5px;color:var(--ink3)}
.q-chev{width:16px;height:16px;color:var(--mute);flex:none}
.q-av{width:40px;height:40px;border-radius:12px;background:var(--amber-tint2);color:#8A5A00;display:grid;place-items:center;font-weight:800;font-size:13.5px;flex:none}
.q-pill{display:inline-flex;align-items:center;font-size:12px;font-weight:600;padding:3px 9px;border-radius:999px;white-space:nowrap}
.q-pill-ok{background:#ECFDF3;color:#15803D}.q-pill-warn{background:#FFF1D1;color:#B45309}.q-pill-dn{background:#FEF2F2;color:#B91C1C}.q-pill-mute{background:#F5F5F4;color:var(--dark)}.q-pill-amber{background:var(--amber);color:#fff}
.q-sw{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:12px 18px;border-top:1px solid #F3F1EC;cursor:pointer}
.q-eb+.q-sw{border-top:0}
.q-sw b{display:block;font-weight:600}.q-sw small{display:block;color:var(--ink3);font-size:12.5px;margin-top:2px;line-height:1.45}
.q-swb{width:38px;height:22px;border-radius:99px;background:#D6D3CD!important;position:relative;flex:none;transition:background .15s}
.q-swb::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.2);transition:left .15s}
.q-swb.on{background:#16A34A!important}.q-swb.on::after{left:19px}
.q-seg{display:inline-flex;background:#F3F1EC;border-radius:10px;padding:3px;gap:2px}
.q-seg button{padding:7px 13px;border-radius:8px;font-weight:600;color:var(--ink3)}
.q-seg button.on{background:#fff;color:var(--ink);box-shadow:0 1px 2px rgba(0,0,0,.08)}
.q-f{margin-bottom:12px}
.q-f label{display:block;font-size:13px;font-weight:600;margin-bottom:6px;color:var(--ink)}
.q-f label small{font-weight:500;color:var(--mute)}
.q-f input,.q-f select,.q-f textarea{width:100%;font:inherit;font-size:14.5px;padding:10px 12px;border:1px solid var(--pline);border-radius:10px;background:#fff;color:var(--ink);outline:none}
.q-f input:focus,.q-f select:focus,.q-f textarea:focus{border-color:var(--amber);box-shadow:0 0 0 4px var(--amber-tint2)}
.q-hint{display:block;color:var(--ink3);font-size:12.5px;margin-top:6px}
.q-g2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.q-ov{position:fixed;inset:0;background:rgba(23,22,15,.32);z-index:120;display:flex;justify-content:flex-end}
.q-pan{width:min(640px,100%);height:100%;background:#fff;display:flex;flex-direction:column;box-shadow:-20px 0 50px rgba(23,22,15,.18);animation:qin .2s ease-out}
@keyframes qin{from{transform:translateX(30px);opacity:.4}}
.q-pan-h{display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid var(--line)}
.q-pan-h h3{flex:1;margin:0;font-size:18px;font-weight:700;letter-spacing:-.01em}
.q-pan-b{flex:1;overflow:auto;padding:4px 20px 20px}
.q-sec{padding:18px 0;border-top:1px solid var(--line)}.q-pan-b>.q-sec:first-child{border-top:0}
.q-sec h4{margin:0 0 12px;font-size:15px;font-weight:700}
.q-pan-f{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:14px 20px;border-top:1px solid var(--line)}
.q-empty{text-align:center;padding:48px 20px;color:var(--ink3)}.q-empty b{display:block;color:var(--ink);font-size:16px;margin-bottom:6px}.q-empty p{margin:0 0 16px}
.q-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:var(--dark);color:#fff;padding:11px 18px;border-radius:12px;font-weight:600;z-index:200;box-shadow:0 12px 30px rgba(0,0,0,.2)}
.q-note{font-size:12.5px;color:var(--ink3);margin:6px 2px 0;line-height:1.5}
.q-err{background:#FEF2F2;color:#B91C1C;border-radius:10px;padding:10px 12px;font-size:13px;margin-bottom:12px}
@media(max-width:700px){
 /* Celular: título a la izquierda y botones a la derecha, a la misma altura (si no caben, bajan alineados a la derecha). */
 .q-hd{flex-wrap:wrap;gap:10px 12px}.q-hd>div:first-child{flex:1 1 160px;min-width:0}.q-hd-a{margin-left:auto;padding-top:4px}
 /* Dos o más botones: bajan a una fila propia a lo ancho, repartidos parejo (no quedan sueltos a la derecha ni se cortan). */
 .q-hd>.q-hd-a:has(>:nth-child(2)),.q-hd>.q-hd-a:has(>.q-hd-a>:nth-child(2)){flex:1 1 100%;margin-left:0;padding-top:0}
 .q-hd-a>.q-hd-a{flex:1 1 100%}
 .q-hd-a:has(>:nth-child(2)){flex-wrap:wrap}
 .q-hd-a:has(>:nth-child(2))>.q-btn:not(.q-ico){flex:1 1 auto;justify-content:center}
 .q-stats{grid-template-columns:1fr 1fr!important}
 .q-stats>div:nth-child(3):last-child{grid-column:1/-1}
 .q-pan .q-stats{grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:6px}.q-pan .q-stats>div{padding:10px}.q-pan .q-stats b{font-size:15px}
 .q-g2{grid-template-columns:1fr}
 .q-pan-f{flex-wrap:wrap}.q-pan-f .q-pri{flex:1;justify-content:center}
}
`;

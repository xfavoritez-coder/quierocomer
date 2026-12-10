"use client";
// Caja y turnos v2: piezas compartidas (dirección, fechas, pastillas, modal, aviso y estilos).
import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { v4 as uuidv4 } from "uuid";
import { fmt } from "@/components/v2/ui";

export type Mov = { id: string; tipo: "retiro" | "ingreso"; monto: number; motivo: string | null; por: string | null; at: string };
export type CajaH = {
  id: string; shiftId: string | null; openedAt: string; openedBy: string | null; closedAt: string | null; closedBy: string | null;
  initialAmount: number; countedAmounts: Record<string, number> | null; expectedAmounts: Record<string, number> | null;
  difference: number | null; totalSales: number | null; totalTips: number | null; closedAccounts: number | null; note: string | null; isOpen: boolean;
  movimientos?: Mov[];
};

export const METODOS: Record<string, string> = { efectivo: "Efectivo", debito: "Débito", credito: "Crédito", transferencia: "Transferencia", app_pago: "App de pago", webpay: "Webpay" };
export const metodo = (k: string) => METODOS[k] ?? k;

/** Nombre de quien abrió o cerró. El POS guarda «pos»: ese no es un nombre. */
export const quien = (by?: string | null) => (by && !["pos", "import", "pos-garzon"].includes(by) ? by : null);

const TZ = "America/Santiago";
const DSEM = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
export const hora = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: TZ }) : "--:--");
const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** «Hoy · mié 3 dic» o «Mar 2 dic». */
export function dia(iso: string) {
  const d = new Date(iso), k = ymd(d), [y, m, dd] = k.split("-").map(Number);
  const wd = DSEM[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()];
  const txt = `${wd} ${dd} ${MES[m - 1]}`;
  return k === ymd(new Date()) ? `Hoy · ${txt}` : cap(txt);
}
/** « · 2 dic» si no es de hoy (para turnos que cruzan la medianoche). */
export const diaSiNoHoy = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (ymd(d) === ymd(new Date())) return "";
  const [, m, dd] = ymd(d).split("-").map(Number);
  return ` del ${dd} ${MES[m - 1]}`;
};

/** Pastilla de diferencia de una caja o turno (prototipo `.pp`). */
export function PillDif({ d }: { d: number | null | undefined }) {
  if (d == null) return <span className="cj-pp cj-pp-anon">En curso</span>;
  if (d === 0) return <span className="cj-pp cj-pp-ok">Cuadró</span>;
  return d < 0 ? <span className="cj-pp cj-pp-lost">Faltó {fmt(-d)}</span> : <span className="cj-pp cj-pp-pay">Sobró {fmt(d)}</span>;
}

/** Parámetros de la dirección (cada vista, filtro y panel tiene su URL). */
export function useDireccion() {
  const leer = () => (typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search));
  const [sp, setSp] = useState<URLSearchParams>(leer);
  useEffect(() => { const h = () => setSp(leer()); h(); window.addEventListener("popstate", h); return () => window.removeEventListener("popstate", h); }, []);
  const ir = useCallback((params: Record<string, string | null>, push = true) => {
    const u = new URL(window.location.href);
    for (const [k, v] of Object.entries(params)) (v ? u.searchParams.set(k, v) : u.searchParams.delete(k));
    (push ? window.history.pushState : window.history.replaceState).call(window.history, null, "", u.pathname + u.search);
    setSp(new URLSearchParams(u.search));
  }, []);
  return { sp, ir };
}

/** Aviso blanco con borde ámbar a la izquierda (004: nada negro). */
export function useAviso() {
  const [txt, setTxt] = useState<string | null>(null);
  const avisar = useCallback((t: string, ms = 3200) => { setTxt(t); window.setTimeout(() => setTxt((x) => (x === t ? null : x)), ms); }, []);
  return { avisar, aviso: txt ? <div className="cj-toast" role="status">{txt}</div> : null };
}

/** Modal centrado (prototipo `.ov .box`). */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  return (
    <div className="cj-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cj-box" role="dialog" aria-modal="true" aria-label={title}>
        <div className="cj-box-h"><h3>{title}</h3><button className="cj-x" onClick={onClose} aria-label="Cerrar"><X /></button></div>
        {children}
      </div>
    </div>
  );
}

export const soloDigitos = (s: string) => s.replace(/\D/g, "").slice(0, 10);
export const conPuntos = (s: string) => (s ? Number(s).toLocaleString("es-CL") : "");

/** Recibo de un cierre ya guardado (como «Reimprimir» del historial del POS). */
export function reciboGuardado(c: CajaH, restaurantName?: string) {
  const ini = c.initialAmount || 0, exp = c.expectedAmounts || {}, cnt = c.countedAmounts || {};
  const ventaDe = (m: string) => (m === "efectivo" ? Math.max(0, (exp[m] || 0) - ini - (c.movimientos || []).reduce((s, x) => s + (x.tipo === "ingreso" ? x.monto : -x.monto), 0)) : exp[m] || 0);
  const metodos = Object.keys(exp).map((m) => ({ label: metodo(m), amount: ventaDe(m), count: 0 })).filter((x) => x.amount > 0);
  const esperadoEf = exp.efectivo || 0;
  const neto = (c.movimientos || []).reduce((s, m) => s + (m.tipo === "ingreso" ? m.monto : -m.monto), 0);
  return {
    jobId: "cierre_" + uuidv4(), restaurantName, date: c.closedAt ? new Date(c.closedAt).toLocaleDateString("es-CL") : "",
    openedAt: hora(c.openedAt), closedAt: hora(c.closedAt), closedAccounts: c.closedAccounts ?? 0, methods: metodos,
    totalTips: c.totalTips ?? 0, totalSales: c.totalSales ?? metodos.reduce((s, x) => s + x.amount, 0), opening: ini,
    cashSales: Math.max(0, esperadoEf - ini - neto),
    movimientos: (c.movimientos || []).map((m) => ({ tipo: m.tipo, monto: m.monto, motivo: m.motivo })),
    expectedCash: esperadoEf, countedCash: cnt.efectivo ?? esperadoEf, difference: c.difference ?? 0, note: c.note || undefined,
  };
}

/** Estilos de Caja y turnos (valores copiados del CSS del prototipo, bloque «Caja y turnos»). */
export function Estilos() { return <style>{CSS}</style>; }
const CSS = `
.cj{max-width:980px;--green:#16A34A}
.cj .mono{font-family:var(--mono);font-variant-numeric:tabular-nums}
.cj-hd{display:flex;align-items:center;gap:10px;margin-bottom:16px}
.cj-bk{width:40px;height:30px;border:1px solid var(--pline)!important;border-radius:9px;background:#fff!important;display:grid;place-items:center;color:var(--ink2)!important;flex:none}
.cj-bk svg{width:16px;height:16px}
.cj-hd h2{margin:0;font-size:18px;font-weight:700;color:var(--ink3);letter-spacing:-.02em}
.cj-tabs{display:flex;gap:4px;border-bottom:1px solid var(--pline);margin-bottom:16px;overflow-x:auto;scrollbar-width:none}
.cj-tabs button{padding:10px 12px;font-weight:600;color:var(--ink3)!important;border-bottom:2px solid transparent!important;margin-bottom:-1px;white-space:nowrap}
.cj-tabs button.is-on{color:var(--ink)!important;border-bottom-color:var(--amber)!important}
.cj-b2{background:#fff;border:1px solid var(--pline);border-radius:14px;padding:16px}
.cj-mu{color:var(--ink3);font-size:12.5px}small.cj-mu{display:block}
.cj-eb{font:600 11px var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--ink3);margin:0 0 10px}
.cj-lnk{color:var(--amber-ink)!important;font-weight:600;text-decoration:underline!important;text-underline-offset:2px;padding:0}
.cj-lnk.cj-gris{color:var(--ink3)!important}
.cj-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.cj .q-btn.cj-sm{padding:5px 10px;font-size:12.5px;border-radius:9px}
/* Pasos: indicador de progreso, no botones */
.cj-prog{margin:2px 0 16px}
.cj-pt{display:none;align-items:baseline;gap:8px;margin-bottom:8px}.cj-pt span{font:600 11px var(--mono);letter-spacing:.05em;text-transform:uppercase;color:var(--ink3)}.cj-pt b{font-size:14px}
.cj-pb{display:flex;gap:4px}.cj-pb i{flex:1;height:4px;border-radius:99px;background:#E7E5E0}.cj-pb i.is-d{background:var(--green)}.cj-pb i.is-now{background:var(--amber)}
.cj-pl{display:flex;margin-top:6px}.cj-pl span{flex:1;font-size:12px;color:var(--ink3)}.cj-pl span.is-d{color:#15803D}.cj-pl span.is-now{color:var(--ink);font-weight:600}
/* Sin turno */
.cj-big{display:flex;align-items:center;gap:14px;border-color:var(--amber);background:var(--amber-tint2)}.cj-big b{font-size:16px}.cj-big p{margin:4px 0 0;color:var(--ink2);font-size:14px}
.cj-bi{width:42px;height:42px;border-radius:12px;background:#FFF4D6;color:#A86E00;box-shadow:inset 0 0 0 1px #F7DD9A;display:grid;place-items:center;flex:none}.cj-bi svg{width:22px;height:22px}
.cj-last{margin-top:12px}
.cj-lrow{display:flex;align-items:center;gap:12px;padding:4px 0}.cj-lrow b{font-size:14.5px}.cj-lrow .mono{font:700 14px var(--mono)}
.cj-last .cj-lnk{font-size:13px;margin-top:6px;display:inline-block}
/* Turno abierto */
.cj-turn{display:flex;align-items:center;gap:12px;background:#fff;border:1px solid var(--pline);border-radius:14px;padding:10px 14px;margin-bottom:12px}.cj-turn b{font-size:14px}.cj-turn small{display:block;color:var(--ink3);font-size:12.5px}
.cj-dot{width:10px;height:10px;border-radius:50%;background:var(--green);box-shadow:0 0 0 4px #DCFCE7;flex:none}
.cj-open{max-width:480px}.cj-open h3,.cj-close h3{margin:0 0 4px;font-size:17px;font-weight:700}
.cj-open>label,.cj-close>label:not(.cj-prt){display:block;font-weight:500;margin-top:16px;margin-bottom:4px}
.cj-in{display:flex;align-items:center;border:1.5px solid var(--pline);border-radius:12px;background:#FAF9F7;padding:0 14px}.cj-in span{font:700 20px var(--mono);color:var(--ink3)}
.cj-in input{border:0;background:none;font:700 22px var(--mono);text-align:right;height:52px;padding:0 0 0 8px;margin:0;width:100%;min-width:0;color:var(--ink);outline:none}
.cj-in:focus-within{border-color:var(--amber);box-shadow:0 0 0 3px var(--amber-tint2)}
.cj-tgs{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.cj-tg{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:600;padding:5px 11px;border-radius:99px;border:1px solid var(--pline)!important;background:#fff!important;color:var(--ink2)!important}
.cj-tg.is-on{background:var(--amber-tint)!important;border-color:#FBD786!important;color:var(--amber-ink)!important}
/* Caja cerrada, falta el turno */
.cj-done{display:flex;align-items:center;gap:14px;border-color:#BBF7D0;background:#F0FDF4;margin-bottom:12px}.cj-done b{font-size:15px}.cj-done p{margin:4px 0 0;color:var(--ink2);font-size:13.5px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.cj-ok{width:34px;height:34px;border-radius:50%;background:var(--green);color:#fff;display:grid;place-items:center;font-weight:800;flex:none}.cj-ok svg{width:18px;height:18px}
/* Caja abierta */
.cj-lay{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:14px;align-items:start}
.cj-h1{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.cj-h1 b{font-size:14.5px}
.cj-v{margin:12px 0 4px}.cj-v small{display:block;color:var(--ink3);font-size:12.5px}.cj-v b{display:block;font:700 30px var(--mono);letter-spacing:-.02em;margin:2px 0}.cj-v .cj-mu{font-size:13px}
.cj-det{margin-top:10px;border-top:1px solid #EFEDE8;padding-top:10px}
.cj-det summary,.cj-det2 summary{cursor:pointer;font-weight:600;font-size:13.5px;color:var(--amber-ink)}
.cj-det2 summary{font-size:13px;margin-top:6px}.cj-det2 textarea{width:100%;margin-top:8px;font:14px Inter,system-ui;padding:10px 12px;border:1px solid var(--pline);border-radius:10px;background:#fff;outline:none;resize:vertical;color:var(--ink)}
.cj-det2 textarea:focus{border-color:var(--amber);box-shadow:0 0 0 3px var(--amber-tint2)}
.cj-g2{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:10px}
.cj-ln{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:7px 0;font-size:13.5px;color:var(--ink2);border-top:1px solid #F3F1EC}.cj-ln:first-of-type{border-top:0}
.cj-ln small{display:block;color:var(--ink3);font-size:11.5px;font-weight:400}.cj-ln b{font:600 13.5px var(--mono);color:var(--ink);white-space:nowrap}
.cj-ln.cj-tot{color:var(--ink);font-weight:700;border-top:1px solid var(--pline)}.cj-ln.cj-tot b{font-weight:700;font-size:15px}
.cj-warn{display:flex;align-items:center;gap:12px;background:var(--amber-tint2);border:1px solid #FBD786;border-radius:14px;padding:10px 14px;margin-top:12px}
.cj-warn>svg{color:var(--amber-ink);flex:none;width:18px;height:18px}.cj-warn b{font-size:14px;color:#6B4600}.cj-warn small{display:block;color:var(--ink2);font-size:12.5px}
.cj-close{position:sticky;top:12px;border-color:var(--amber)}
.cj-exp{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-top:10px;padding:12px;background:#FAF9F7;border-radius:12px}.cj-exp span{color:var(--ink2);font-size:13.5px}.cj-exp b{font:700 20px var(--mono)}
.cj-ciego{font-size:13.5px;margin:4px 0 0;color:var(--ink3);line-height:1.5}
.cj-links{display:flex;justify-content:space-between;gap:10px;margin-top:8px}.cj-links .cj-lnk{font-size:13px;white-space:nowrap}
.cj-bills{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0 4px}
.cj-bl{display:flex;align-items:center;gap:6px;font:600 12px var(--mono);color:var(--ink2)}.cj-bl span{flex:1;text-align:right}
.cj-bl input{width:56px;height:34px;padding:0 8px;text-align:right;font:500 13px var(--mono);border:1px solid var(--pline);border-radius:8px;background:#fff;outline:none;color:var(--ink)}
.cj-bl input:focus{border-color:var(--amber)}
.cj-dif{margin-top:10px;border-radius:10px;padding:10px 12px;font-weight:700;text-align:center}.cj-dif.is-ok{background:#DCFCE7;color:#15803D}.cj-dif.is-neg{background:#FEE2E2;color:#B91C1C}.cj-dif.is-pos{background:var(--amber-tint);color:#6B4600}
.cj-prt{display:flex;align-items:center;justify-content:center;gap:7px;margin-top:10px;font-size:13px;color:var(--ink2);cursor:pointer}
.cj-prt input{width:15px;height:15px;accent-color:var(--amber)}
.cj-sin{margin:8px 0 0;font-size:12.5px;color:var(--ink3);text-align:center}
.cj-go{display:none!important}
/* Pastillas de diferencia (prototipo .pp) */
.cj-pp{font:700 10px var(--mono);letter-spacing:.04em;text-transform:uppercase;padding:2px 8px;border-radius:99px;white-space:nowrap}
.cj-pp-ok{background:#DCFCE7;color:#15803D}.cj-pp-pay{border:1px solid #F7D3A1;color:#A86E00;background:#fff}
.cj-pp-lost{border:1px solid #FECACA;color:#B91C1C;background:#FEF2F2}.cj-pp-anon{border:1px solid #E7E4DD;color:#78716C;background:#F5F4F1}
/* Historial */
.cj-fbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px;position:relative}
.cj-fp{display:flex;align-items:center;gap:6px;border:1px solid var(--pline)!important;border-radius:99px;padding:5px 11px;font-weight:600;font-size:13px;background:#fff!important;white-space:nowrap;color:var(--ink)!important}
.cj-fp svg{width:13px;height:13px}.cj-fp.is-on{background:var(--amber-tint2)!important;border-color:#F2D5A8!important}
.cj-fp .cj-rdt{color:var(--amber-ink);font-weight:500;opacity:.85}
.cj-menu{position:absolute;top:38px;left:0;z-index:30;background:#fff;border:1px solid var(--pline);border-radius:12px;box-shadow:0 12px 30px rgba(23,22,15,.12);padding:6px;min-width:220px}
.cj-menu button{display:flex;justify-content:space-between;width:100%;padding:9px 10px;border-radius:8px;text-align:left;font-weight:500}
.cj-menu button:hover{background:var(--hover)}.cj-menu button.is-on{color:var(--amber-ink);font-weight:600}
.cj-kc{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:12px}
.cj-k{background:#fff;border:1px solid var(--pline);border-radius:14px;padding:14px 16px;border-top:3px solid var(--c,#7c3aed);min-width:0}
.cj-k small{font:600 10.5px var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--ink3)}
.cj-k b{display:block;font-size:22px;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cj-k em{font-style:normal;font-size:12px;color:var(--ink3)}
.cj-hl{display:flex;flex-direction:column;gap:8px}
.cj-ht{padding:0;overflow:hidden}.cj-ht.is-open{border-color:#D6D3D1}
.cj-hr{display:flex;align-items:center;gap:12px;width:100%;padding:14px 16px!important;text-align:left}.cj-hr:hover{background:#FBFAF8!important}.cj-hr b{font-size:14.5px}.cj-hr .mono{font:700 14px var(--mono)}
.cj-hm{display:flex;align-items:center;gap:10px;flex:none}
.cj-chev{transition:transform .2s;color:var(--ink3);width:16px;height:16px;flex:none}.cj-ht.is-open .cj-chev{transform:rotate(180deg)}
.cj-hb{border-top:1px solid #EFEDE8;padding:4px 16px 14px;background:#FCFBF9}
.cj-xc{padding:12px 0;border-top:1px dashed #E7E5E0}.cj-xc:first-child{border-top:0}
.cj-xch{display:flex;align-items:center;gap:6px 10px;flex-wrap:wrap}.cj-xch b{font-size:14.5px}.cj-xch small{flex:1;min-width:0}
.cj-hg{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:10px}.cj-hg div{background:#fff;border:1px solid #EFEDE8;border-radius:10px;padding:8px 10px;min-width:0}
.cj-hg small{display:block;color:var(--ink3);font-size:11.5px}.cj-hg b{font:700 14px var(--mono)}
.cj-note{background:#FAF9F7;border-radius:10px;padding:10px 12px;font-size:13px;color:var(--ink2);margin:10px 0 0}
.cj-sp{flex:1}
/* Modal y aviso */
.cj-ov{position:fixed;inset:0;z-index:130;background:rgba(23,22,15,.4);display:grid;place-items:start center;padding:9vh 16px 16px;overflow-y:auto}
.cj-box{width:min(540px,100%);background:#fff;border-radius:18px;box-shadow:0 24px 60px rgba(23,22,15,.25);padding:20px}
.cj-box-h{display:flex;align-items:center;gap:8px;margin-bottom:8px}.cj-box-h h3{margin:0;font-size:19px;flex:1;font-weight:700}
.cj-x{width:40px;height:34px;border:1px solid var(--pline)!important;border-radius:9px;display:grid;place-items:center;color:var(--ink2)!important;background:#fff!important}.cj-x svg{width:18px;height:18px}
.cj-box p{color:var(--ink2);margin:0 0 12px;line-height:1.5}
.cj-box .cj-ln b.cj-n{font-family:Inter,system-ui;font-size:14px;font-weight:700}
.cj-box>label{display:block;font-weight:500;margin:12px 0 4px}
.cj-box>input{width:100%;font:inherit;font-size:14px;padding:10px 12px;border:1px solid var(--pline);border-radius:10px;background:#fff;outline:none;color:var(--ink)}
.cj-box>input:focus{border-color:var(--amber);box-shadow:0 0 0 3px var(--amber-tint2)}
.cj-box .cj-acts{justify-content:flex-start}
.cj-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#fff;color:var(--ink);border:1px solid var(--pline);border-left:4px solid var(--amber);padding:11px 16px;border-radius:12px;font-weight:600;z-index:200;box-shadow:0 12px 30px rgba(23,22,15,.16);max-width:calc(100vw - 32px)}
.cj-load{color:var(--ink3)}
@media(max-width:900px){.cj-lay{grid-template-columns:1fr}.cj-close{position:static}}
@media(max-width:600px){
 .cj-pt{display:flex}.cj-pl{display:none}.cj-v b{font-size:26px}
 .cj-big{flex-direction:column;align-items:stretch}.cj-big .q-btn{justify-content:center;height:46px}
 .cj-g2{grid-template-columns:1fr;gap:14px}
 .cj-hg{grid-template-columns:1fr 1fr}.cj-hr{align-items:flex-start}.cj-hr>div{flex:1;min-width:0}.cj-hm{flex-direction:column;align-items:flex-end;gap:4px}
 .cj-go{display:flex!important;width:100%;justify-content:center;margin-top:10px;height:46px}
 .cj-turn .q-btn{flex:none}.cj-done{align-items:flex-start}
 .cj-fbar .cj-fp{height:44px;border-radius:10px;padding:0 12px}.cj-fbar .cj-fp.cj-per{flex:1 1 100%}.cj-fbar .cj-fp.cj-sol{flex:1 1 100%}.cj-fbar .cj-exp-b,.cj-fbar .cj-sp{display:none}.cj-rdt{display:none}
 .cj-kc{grid-template-columns:1fr 1fr}.cj-k b{font-size:20px}
 .cj-box .cj-acts .q-btn{flex:1;justify-content:center}
 .cj-lrow{flex-wrap:wrap}
}
`;

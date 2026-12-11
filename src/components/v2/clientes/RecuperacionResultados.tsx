"use client";
// Tienda online › Recuperación · Resultados (renovado dic 2026, prototipo aprobado por el dueño).
// Arriba lo que importa: la venta recuperada grande y el recorrido en una línea (contactados → cupón → volvieron).
// Debajo, sutil, cuántos siguieron comprando. Luego «Últimos recuperados» (3 tarjetas + «Ver todos» en modal
// centrado) y «¿Por qué se van?» junto a las respuestas de la encuesta.
// Todo cortado por el período elegido (?periodo=7d|30d|mes|mes-pasado; sin nada = desde siempre), salvo
// «Últimos recuperados», que siempre muestra a los más nuevos.
// Mismos datos que la lista (/api/panel/recuperacion-v2), así los números nunca chocan.
//   · Contactados = primer correo (encuesta o cupón) dentro del período.
//   · Volvieron / venta recuperada = el pedido con que volvieron cayó dentro del período.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronRight, Search } from "lucide-react";
import { fmt } from "@/components/v2/ui";
import { addD, diaCorto, hoyCL, num } from "@/components/v2/reportes/comun";
import { Avi } from "./crm";

export type FilaRes = {
  id: string; nombre: string; email?: string; sucursal?: string | null; sinVenir: number | null;
  estado: "recuperada" | "en-espera" | "no-volvio" | "proximo";
  contacto?: string | null;
  encuesta: { paso: "enviada" | "abierta" | "respondida" | "cola"; fecha: string | null; motivo: string | null } | null;
  cupon: { codigo?: string | null; paso: "enviado" | "abierto" | "usado" | "cola"; fecha: string | null } | null;
  volvio: { fecha: string; canal: string; en?: string | null; monto: number; descuento: number; despues: { n: number; monto: number } } | null;
};

export const PERIODOS_REC: [string, string][] = [["todo", "Siempre"], ["7d", "7 días"], ["30d", "30 días"], ["mes", "Este mes"], ["mes-pasado", "Mes pasado"]];
const EYEBROW: Record<string, string> = { todo: "desde el primer correo", "7d": "últimos 7 días", "30d": "últimos 30 días", mes: "este mes", "mes-pasado": "mes pasado" };

const ymdCL = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const pc = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// «hace 6 min», «hace 3 h», «ayer», «8 dic».
export function haceCuanto(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (min < 1) return "recién";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  const hoy = hoyCL(), d = ymdCL(iso);
  if (d === hoy) return `hace ${h} h`;
  if (d === addD(hoy, -1)) return "ayer";
  return diaCorto(d);
}

function rangoDe(periodo: string, filas: FilaRes[]): { from: string; to: string } {
  const hoy = hoyCL();
  if (periodo === "7d") return { from: addD(hoy, -6), to: hoy };
  if (periodo === "30d") return { from: addD(hoy, -29), to: hoy };
  if (periodo === "mes") return { from: hoy.slice(0, 8) + "01", to: hoy };
  if (periodo === "mes-pasado") { const fin = addD(hoy.slice(0, 8) + "01", -1); return { from: fin.slice(0, 8) + "01", to: fin }; }
  // Desde siempre: desde el primer correo (o la primera vuelta) registrado.
  let min = hoy;
  for (const f of filas) for (const d of [f.contacto, f.volvio?.fecha]) if (d) { const y = ymdCL(d); if (y < min) min = y; }
  return { from: min, to: hoy };
}

export function RecuperacionResultados({ filas, periodo, onPeriodo, onAbrir, lado, multi }: {
  filas: FilaRes[]; periodo: string; onPeriodo: (p: string) => void; onAbrir: (id: string) => void; lado?: React.ReactNode; multi?: boolean;
}) {
  const [todos, setTodos] = useState(false);
  const { from, to } = rangoDe(periodo, filas);
  const en = (iso?: string | null) => { if (!iso) return false; const d = ymdCL(iso); return d >= from && d <= to; };
  const hechas = filas.filter((f) => f.estado !== "proximo");
  const contactados = hechas.filter((f) => en(f.contacto));
  const volvieron = hechas.filter((f) => f.volvio && en(f.volvio.fecha));
  const venta = volvieron.reduce((s, f) => s + f.volvio!.monto, 0);
  const descuento = volvieron.reduce((s, f) => s + (f.volvio!.descuento || 0), 0);
  const siguieron = volvieron.filter((f) => f.volvio!.despues.n > 0);
  const despuesMonto = siguieron.reduce((s, f) => s + f.volvio!.despues.monto, 0);
  const cupones = contactados.filter((f) => f.cupon && f.cupon.paso !== "cola").length;
  const volvContactados = contactados.filter((f) => f.estado === "recuperada").length;

  // Los recuperados, del más nuevo al más viejo (sin cortar por período: «últimos» siempre son los últimos).
  const recuperados = useMemo(() => filas.filter((f) => f.volvio).sort((a, b) => new Date(b.volvio!.fecha).getTime() - new Date(a.volvio!.fecha).getTime()), [filas]);

  const motivos = new Map<string, number>();
  for (const f of hechas) if (f.encuesta?.paso === "respondida" && f.encuesta.motivo && en(f.encuesta.fecha)) motivos.set(f.encuesta.motivo, (motivos.get(f.encuesta.motivo) || 0) + 1);
  const mot = [...motivos].sort((a, b) => b[1] - a[1]);
  const totMot = mot.reduce((s, [, n]) => s + n, 0);

  return (
    <div className="crr">
      <style>{CSS}</style>
      <div className="crr-per" role="tablist" aria-label="Período">
        {PERIODOS_REC.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={periodo === k} className={periodo === k ? "on" : ""} onClick={() => onPeriodo(k)}>{l}</button>
        ))}
      </div>

      <div className="crr-hero">
        <span className="crr-eb">Venta recuperada · {EYEBROW[periodo] || ""}{periodo !== "todo" ? <em> ({diaCorto(from)} – {diaCorto(to)})</em> : null}</span>
        <b className="crr-big">{fmt(venta)}</b>
        <span className="crr-sub">{volvieron.length ? <>en el pedido con que volvieron{descuento ? <> · {fmt(descuento)} en descuentos</> : null}</> : "Nadie volvió en este período. El cupón no vence: muchos vuelven semanas después."}</span>
        <div className="crr-fl">
          <div><b>{num(contactados.length)}</b><small>contactados</small></div><i aria-hidden>→</i>
          <div><b>{num(cupones)}</b><small>recibieron cupón</small></div><i aria-hidden>→</i>
          <div><b className="ok">{num(volvContactados)}</b><small>volvieron{contactados.length ? ` · ${pc(volvContactados, contactados.length)}%` : ""}</small></div>
        </div>
        {volvieron.length > 0 && (
          <p className="crr-sig"><b>{num(siguieron.length)} de {num(volvieron.length)}</b> siguieron comprando después de volver{despuesMonto ? <> · <b>{fmt(despuesMonto)}</b> más en pedidos nuevos</> : null}</p>
        )}
      </div>

      <div className="crr-box">
        <div className="crr-h3"><h3>Últimos recuperados</h3>{recuperados.length > 3 && <button type="button" className="crr-lnk" onClick={() => setTodos(true)}>Ver todos ({num(recuperados.length)}) →</button>}</div>
        {recuperados.length ? (
          <div className="crr-ult">
            {recuperados.slice(0, 3).map((r) => (
              <button key={r.id} type="button" className="crr-u" onClick={() => onAbrir(r.id)}>
                <span className="crr-uh"><Avi nombre={r.nombre} i={0} neutro /><span><b>{r.nombre}</b><small>{haceCuanto(r.volvio!.fecha)}{(r.volvio!.en || (multi && r.sucursal)) ? ` · ${r.volvio!.en || r.sucursal}` : ""}</small></span></span>
                <span className="crr-um"><span>{r.sinVenir != null ? `Volvió tras ${r.sinVenir} días` : "Volvió"}{r.cupon?.paso === "usado" && r.cupon.codigo ? <> · <span className="cr-cod">{r.cupon.codigo}</span></> : null}</span><b>{fmt(r.volvio!.monto)}</b></span>
              </button>
            ))}
          </div>
        ) : <p className="crr-vacio">Todavía nadie vuelve. Cuando un cliente compre después del correo, aparece aquí.</p>}
      </div>

      <div className="crr-g2">
        <div className="crr-box">
          <div className="crr-h3"><h3>¿Por qué se van?</h3><small>{totMot.toLocaleString("es-CL")} {totMot === 1 ? "respuesta" : "respuestas"}</small></div>
          {mot.length ? mot.map(([m, n]) => (
            <div key={m} className="crr-mb" title={`${m}: ${n} ${n === 1 ? "respuesta" : "respuestas"}`}>
              <div><span>{m}</span><em>{n} · {pc(n, totMot)}%</em></div><i><u style={{ width: `${(n / mot[0][1]) * 100}%` }} /></i>
            </div>
          )) : <p className="crr-vacio">Cuando respondan la encuesta, aquí ves los motivos.</p>}
        </div>
        {lado}
      </div>

      {todos && <TodosRecuperados filas={recuperados} multi={multi} onClose={() => setTodos(false)} onAbrir={onAbrir} />}
    </div>
  );
}

// Modal centrado con todos los recuperados: buscador y de a 20 («Ver más»).
function TodosRecuperados({ filas, multi, onClose, onAbrir }: { filas: FilaRes[]; multi?: boolean; onClose: () => void; onAbrir: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [max, setMax] = useState(20);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".q-pan")) onClose(); };
    window.addEventListener("keydown", h);
    const o = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", h); document.body.style.overflow = o; };
  }, [onClose]);
  const t = norm(q.trim());
  const lista = t ? filas.filter((f) => norm(`${f.nombre} ${f.email || ""} ${f.cupon?.codigo || ""}`).includes(t)) : filas;
  const total = lista.reduce((s, f) => s + f.volvio!.monto, 0);
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="q cr crr-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <style>{CSS}</style>
      <div className="crr-m" role="dialog" aria-modal="true" aria-label="Clientes recuperados">
        <div className="crr-mh">
          <div><h2>Clientes recuperados</h2><small>{num(lista.length)} {lista.length === 1 ? "cliente" : "clientes"} · {fmt(total)} en el pedido con que volvieron</small></div>
          <button type="button" className="crr-x" onClick={onClose} aria-label="Cerrar">×</button>
        </div>
        <label className="crr-bus"><Search /><input value={q} onChange={(e) => { setQ(e.target.value); setMax(20); }} placeholder="Buscar por nombre, correo o cupón" aria-label="Buscar recuperado" /></label>
        <div className="crr-msc">
          {lista.length ? lista.slice(0, max).map((r) => (
            <button key={r.id} type="button" className="crr-mr" onClick={() => onAbrir(r.id)}>
              <Avi nombre={r.nombre} i={0} neutro />
              <span className="crr-mn"><b>{r.nombre}</b><small>{haceCuanto(r.volvio!.fecha)}{(r.volvio!.en || (multi && r.sucursal)) ? ` · ${r.volvio!.en || r.sucursal}` : ""}{r.sinVenir != null ? ` · tras ${r.sinVenir} días` : ""}{r.cupon?.paso === "usado" && r.cupon.codigo ? <> · <span className="cr-cod">{r.cupon.codigo}</span></> : null}</small></span>
              <span className="crr-mm"><b>{fmt(r.volvio!.monto)}</b>{r.volvio!.despues.n > 0 && <small>+{r.volvio!.despues.n} después</small>}</span>
              <ChevronRight className="crr-chev" />
            </button>
          )) : <p className="crr-vacio" style={{ padding: "24px 4px", textAlign: "center" }}>Nadie coincide con «{q.trim()}».</p>}
          {lista.length > max && <button type="button" className="cr-mas" onClick={() => setMax((m) => m + 20)}>Ver más ({num(lista.length - max)})</button>}
        </div>
      </div>
    </div>, document.body);
}

const CSS = `
.crr{margin:4px 0 18px}
.cr-lt{margin:18px 0 10px;font-size:19px;font-weight:800;letter-spacing:-.02em;color:var(--ink)}
.crr-per{display:flex;gap:7px;overflow-x:auto;scrollbar-width:none;margin:2px 0 12px;padding:1px}.crr-per::-webkit-scrollbar{display:none}
.q .crr-per button{flex:none;white-space:nowrap;padding:6px 14px;border-radius:999px;border:1px solid #E7E5E0;background:#fff;font-size:13px;font-weight:600;color:#78716C}
.q .crr-per button:hover{border-color:#D6D3D1}
.q .crr-per button.on{background:#FFF4D6;color:#A86E00;border-color:#F7DD9A}
.crr-hero{border-radius:22px;border:1px solid #EFE7D6;background:radial-gradient(120% 90% at 0% 0%,#FBEFD6 0%,#FCF6EA 40%,#fff 78%);padding:18px 20px}
.crr-eb{display:block;font-size:11.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#A8A29E}
.crr-eb em{font-style:normal;font-weight:600;letter-spacing:0;text-transform:none}
.crr-big{display:block;font-size:40px;font-weight:800;letter-spacing:-.03em;color:#292524;margin:4px 0 2px;line-height:1.1}
.crr-sub{display:block;font-size:13px;color:#A8A29E}
.crr-fl{display:flex;align-items:center;gap:8px;margin-top:14px;flex-wrap:wrap}
.crr-fl>div{background:rgba(255,255,255,.85);border:1px solid #EEEAE3;border-radius:14px;padding:9px 12px;min-width:0}
.crr-fl b{display:block;font-size:18px;color:#292524;font-weight:700}.crr-fl b.ok{color:#15803d}
.crr-fl small{font-size:11.5px;color:#78716C;white-space:nowrap}.crr-fl i{font-style:normal;color:#D6D3D1;font-size:16px}
.crr-sig{margin:12px 0 0;font-size:13px;color:#A8A29E;line-height:1.45}.crr-sig b{color:#57534E;font-weight:600}
.crr-box{background:#fff;border:1px solid #EEECE7;border-radius:18px;padding:14px 16px;margin-top:12px;min-width:0}
.crr-h3{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-bottom:10px}
.crr-h3 h3{margin:0;font-size:15px;font-weight:700;color:#292524;letter-spacing:-.01em}
.crr-h3 small{font-size:12px;color:#A8A29E;white-space:nowrap}
.q .crr-lnk{font-size:12.5px;font-weight:600;color:#A86E00;white-space:nowrap}.q .crr-lnk:hover{text-decoration:underline}
.crr-ult{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.q .crr-u{display:block;text-align:left;border:1px solid #EEECE7;border-radius:14px;padding:11px 12px;background:#FCFBF9;min-width:0;transition:border-color .15s,background .15s}
.q .crr-u:hover{border-color:#E2DFD8;background:#fff}
.crr-uh{display:flex;align-items:center;gap:9px;min-width:0}.crr-uh>span:last-child{min-width:0}
.crr-u .cr-avi,.crr-mr .cr-avi{width:32px;height:32px;font-size:11.5px}
.crr-uh b{display:block;font-size:13.5px;color:#292524;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.crr-uh small{display:block;font-size:11.5px;color:#A8A29E;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.crr-um{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:9px;font-size:12.5px;color:#78716C}
.crr-um>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.crr-um b{flex:none;color:#15803d;font:600 13px var(--mono)}
.crr-g2{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start}
.crr-mb{margin:9px 0}.crr-mb>div{display:flex;justify-content:space-between;gap:8px;font-size:13px}
.crr-mb span{color:#57534E;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.crr-mb em{font-style:normal;color:#A8A29E;white-space:nowrap}
.crr-mb i{display:block;height:6px;border-radius:9px;background:#F3F1EC;margin-top:5px;overflow:hidden}.crr-mb u{display:block;height:100%;border-radius:9px;background:#F0B03A}
.crr-vacio{margin:6px 0 0;font-size:13px;color:var(--ink3);line-height:1.5}
.crr-ov{position:fixed;inset:0;z-index:1000;background:rgba(41,37,36,.45);backdrop-filter:blur(3px);display:grid;place-items:center;padding:max(16px,env(safe-area-inset-top)) 16px max(16px,env(safe-area-inset-bottom))}
.crr-m{width:min(620px,100%);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);display:flex;flex-direction:column;overflow:hidden;background:#fff;border-radius:22px;box-shadow:0 30px 80px rgba(41,37,36,.28)}
.crr-mh{flex:none;display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:18px 20px 10px}
.crr-mh h2{margin:0;font-size:18px;font-weight:800;letter-spacing:-.02em;color:#292524}.crr-mh small{display:block;font-size:12.5px;color:#A8A29E;margin-top:2px}
.q .crr-x{flex:none;width:34px;height:34px;border-radius:50%;background:#F5F4F1;color:#57534E;font-size:22px;line-height:1}.q .crr-x:hover{background:#ECEAE5}
.crr-bus{flex:none;display:flex;align-items:center;gap:8px;margin:0 20px 8px;padding:0 12px;height:40px;border:1px solid #E7E5E0;border-radius:12px;background:#fff}
.crr-bus:focus-within{border-color:#F7DD9A;box-shadow:0 0 0 3px #FFF8E8}
.crr-bus svg{width:16px;height:16px;color:#A8A29E;flex:none}.crr-bus input{flex:1;min-width:0;border:0;outline:0;background:none;font:inherit;font-size:14px;color:#292524}
.crr-msc{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:0 8px 10px}
.q .crr-mr{display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:10px 12px;border-radius:12px}
.q .crr-mr:hover{background:#FAF9F7}
.crr-mn{flex:1;min-width:0}.crr-mn b{display:block;font-size:14px;color:#292524;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.crr-mn small{display:block;font-size:12px;color:#A8A29E;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.crr-mm{flex:none;text-align:right}.crr-mm b{display:block;font:600 13.5px var(--mono);color:#15803d}.crr-mm small{font-size:11.5px;color:#A8A29E}
.crr-chev{width:16px;height:16px;color:#C9C4B8;flex:none}
@media (max-width:760px){
 .crr-g2{grid-template-columns:1fr}
 .crr-big{font-size:34px}
 .crr-hero{padding:16px}
 .crr-fl{flex-wrap:nowrap;gap:6px}.crr-fl>div{flex:1;padding:8px 10px}.crr-fl i{display:none}
 .crr-ult{grid-template-columns:none;grid-auto-flow:column;grid-auto-columns:80%;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding:0 16px;scrollbar-width:none;margin:0 -16px;padding:0 16px}
 .crr-ult::-webkit-scrollbar{display:none}.crr-u{scroll-snap-align:start}
 .crr-mh{padding:16px 16px 8px}.crr-bus{margin:0 16px 8px}.crr-msc{padding:0 4px 8px}
}
`;

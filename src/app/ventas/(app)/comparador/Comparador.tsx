"use client";
// Comparador de /ventas: con un solo dato (cuánto vende el local al mes) muestra cuánto pagaría con QuieroComer
// y con cada sistema de la competencia, por el mismo paquete: caja, tienda online y boletas.
// Nuestros precios salen del catálogo (/admin/planes); los de la competencia, de la config del equipo.
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePrecios } from "@/lib/precios/usePrecios";
import { modulo, producto } from "@/lib/precios/catalogo";
import { limpiarCmp, type ConfigCmp, type ProveedorCmp } from "@/lib/ventas/comparador";
import { clp } from "@/lib/ventas/cotizacion";

const corto = (n: number) => (n >= 1e6 ? "$" + (n / 1e6).toLocaleString("es-CL", { maximumFractionDigits: 1 }) + "M" : "$" + Math.round(n / 1e3) + "k");
const num = (s: string) => Number(String(s).replace(/[^\d,]/g, "").replace(",", ".")) || 0;
const pc = (n: number) => String(n).replace(".", ",") + "%";
const lista = (a: string[]) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " y " + a[a.length - 1]);

const COL: Record<string, string> = { qc: "#FEAC01", fudo: "#57534E", toteat: "#0E7490", justo: "#7E5BA6", mercat: "#A8A29E" };
const PRESETS = [5e6, 10e6, 20e6, 40e6];
const RMIN = 1e6, RMAX = 60e6;
const PRESETS_ON = [1e6, 3e6, 6e6, 12e6];
const RO_MIN = 0, RO_MAX = 30e6;
/** Tope de pedidos al mes de cada plan de tienda (el último no tiene tope). */
const TOPE_TIENDA: Record<string, number> = { "tienda-pequeno": 100, "tienda-crecer": 500 };

type Fila = { k: string; n: string; esQc: boolean; total: number; fijo: number; cv: number; co: number; minimo: number; bruto: number; lineaFija: string; falta: string[]; pv: number; po: number };

/** Nuestro costo por el paquete: plan Avanzado (trae boletas) + el plan de tienda que corresponde a los pedidos. */
function costoQc(ventas: number, cfg: ConfigCmp, online: number) {
  void ventas;
  const pos = producto("pos").planes.find((p) => p.id === "avanzado") ?? producto("pos").planes[0];
  const pedidos = online / Math.max(1, cfg.ticket);
  const tiendas = producto("tienda").planes;
  const t = tiendas.find((p) => pedidos <= (TOPE_TIENDA[p.id] ?? Infinity)) ?? tiendas[tiendas.length - 1];
  const bol = pos.inc.includes("boletas") ? 0 : modulo("boletas")?.p ?? 0;
  return { total: pos.p + t.p + bol, pos, tienda: t, bol };
}

function costoProv(p: ProveedorCmp, ventas: number, cfg: ConfigCmp, online: number) {
  const m = p.uf ? cfg.uf : 1;
  const fijo = ((p.plan ?? 0) + (p.tienda ?? 0) + (p.boletas ?? 0)) * m + (p.tiendaUf ?? 0) * cfg.uf;
  const cv = (ventas * (p.pv ?? 0)) / 100, co = (online * (p.po ?? 0)) / 100;
  // Si el porcentaje no alcanza el mínimo del mes, se cobra el mínimo.
  const minimo = p.min != null && cv + co < p.min ? p.min : 0;
  return { fijo, cv: minimo ? 0 : cv, co: minimo ? 0 : co, minimo, bruto: cv + co, total: fijo + (minimo || cv + co) };
}
const tienePrecio = (p: ProveedorCmp) => p.plan != null || p.tienda != null || (p.tiendaUf ?? 0) > 0;

export default function Comparador({ inicial, esAdmin }: { inicial: ConfigCmp; esAdmin: boolean }) {
  const vp = usePrecios();
  const [cfg, setCfg] = useState<ConfigCmp>(inicial);
  const [ventas, setVentas] = useState(20_000_000);
  const [texto, setTexto] = useState("20.000.000");
  const defOnline = Math.round((20_000_000 * inicial.online) / 100);
  const [onlineV, setOnlineV] = useState(defOnline);
  const [textoOnline, setTextoOnline] = useState(defOnline ? defOnline.toLocaleString("es-CL") : "");
  const [hoja, setHoja] = useState(false);

  // La venta online es un dato independiente: lo que entra por internet (su tienda y/o apps).
  const online = Math.max(0, onlineV);

  const activos = useMemo(() => cfg.proveedores.filter(tienePrecio), [cfg]);

  const filas = useMemo<Fila[]>(() => {
    void vp;
    const q = costoQc(ventas, cfg, online);
    const qc: Fila = { k: "qc", n: "QuieroComer", esQc: true, total: q.total, fijo: q.total, cv: 0, co: 0, minimo: 0, bruto: 0, lineaFija: `Plan ${q.pos.n}${q.bol ? "" : " (con boletas)"} + ${q.tienda.n}`, falta: [], pv: 0, po: 0 };
    const otros = activos.map((p): Fila => {
      const c = costoProv(p, ventas, cfg, online);
      const tieneTienda = p.tienda != null || (p.tiendaUf ?? 0) > 0;
      const falta = [!tieneTienda ? "tienda online" : "", p.boletas == null ? "boletas" : ""].filter(Boolean);
      const lineaFija = (p.tiendaUf ?? 0) > 0
        ? (p.plan ? "Plan + tienda (Mercat)" : "Tienda online (Mercat)")
        : p.plan != null && p.tienda != null ? "Plan y tienda" : p.plan == null && p.tienda != null ? "Tienda online" : "Plan";
      return { k: p.k, n: p.n, esQc: false, ...c, lineaFija, falta, pv: p.pv ?? 0, po: p.po ?? 0 };
    }).sort((a, b) => a.total - b.total);
    return [qc, ...otros];
  }, [ventas, online, cfg, activos, vp]);

  const qc = filas[0], otros = filas.slice(1);
  const apps = (online * cfg.apps) / 100;

  const setV = (v: number) => { const n = Math.max(0, Math.round(v)); setVentas(n); setTexto(n ? n.toLocaleString("es-CL") : ""); };
  const setO = (v: number) => { const n = Math.max(0, Math.round(v)); setOnlineV(n); setTextoOnline(n ? n.toLocaleString("es-CL") : ""); };

  function enviarWsp() {
    const t = [
      `Comparación para un local que vende ${clp(ventas)} al mes (caja, tienda online y boletas, valores netos):`, "",
      `QuieroComer: ${clp(qc.total)} al mes, sin comisión por venta`,
      ...otros.map((x) => `${x.n}: ${clp(x.total)} al mes${x.cv + x.co + x.minimo ? ` (incluye ${clp(x.cv + x.co + x.minimo)} de comisión)` : ""}`), "",
      ...otros.filter((x) => x.total > qc.total).map((x) => `Ahorro al año con QuieroComer vs ${x.n}: ${clp((x.total - qc.total) * 12)}`),
    ].join("\n");
    window.open("https://wa.me/?text=" + encodeURIComponent(t), "_blank", "noopener");
  }

  const pct = ((Math.min(RMAX, Math.max(RMIN, ventas)) - RMIN) / (RMAX - RMIN)) * 100;
  const pctO = ((Math.min(RO_MAX, Math.max(RO_MIN, online)) - RO_MIN) / (RO_MAX - RO_MIN)) * 100;

  return (
    <div className="vx cp">
      <div className="cp-hd">
        <div>
          <h1>Comparador de precios</h1>
          <p>Escribe cuánto vende el local y muéstrale cuánto pagaría con cada sistema.</p>
        </div>
        <button type="button" className="cp-ghost" onClick={() => setHoja(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></svg>Editar precios
        </button>
      </div>

      <div className="cp-lay">
        <section className="cp-card cp-in">
          <label htmlFor="cp-v">¿Cuánto vende el local al mes?</label>
          <div className="cp-amt">
            <span>$</span>
            <input id="cp-v" inputMode="numeric" autoComplete="off" value={texto}
              onChange={(e) => { const n = num(e.target.value); setTexto(n ? n.toLocaleString("es-CL") : ""); setVentas(n); }} />
          </div>
          <input className="cp-rng" type="range" min={RMIN} max={RMAX} step={500000} aria-label="Ajustar ventas"
            value={Math.min(RMAX, Math.max(RMIN, ventas))} style={{ ["--p" as string]: pct + "%" }}
            onChange={(e) => setV(+e.target.value)} />
          <div className="cp-chips">
            {PRESETS.map((v) => <button key={v} type="button" className="cp-chip" aria-pressed={v === ventas} onClick={() => setV(v)}>{corto(v)}</button>)}
          </div>
          <div className="cp-sub">
            <label htmlFor="cp-o">¿Cuánto de eso vende en su tienda online?</label>
            <div className="cp-amt cp-amt-sm">
              <span>$</span>
              <input id="cp-o" inputMode="numeric" autoComplete="off" value={textoOnline}
                onChange={(e) => { const n = num(e.target.value); setTextoOnline(n ? n.toLocaleString("es-CL") : ""); setOnlineV(n); }} />
            </div>
            <input className="cp-rng" type="range" min={RO_MIN} max={RO_MAX} step={250000} aria-label="Ajustar venta online"
              value={Math.min(RO_MAX, Math.max(RO_MIN, online))} style={{ ["--p" as string]: pctO + "%" }}
              onChange={(e) => setO(+e.target.value)} />
            <div className="cp-chips">
              {PRESETS_ON.map((v) => <button key={v} type="button" className="cp-chip" aria-pressed={v === online} onClick={() => setO(v)}>{corto(v)}</button>)}
            </div>
            <p className="cp-subhint">Lo que entra por internet (su tienda y/o las apps). Dato aparte del total: los sistemas con comisión online la cobran sobre este monto.</p>
          </div>
        </section>

        <aside className="cp-side">
          <div className="cp-card cp-bill">
            <div className="t"><h3>Con QuieroComer</h3><p>Caja, tienda online y boletas</p></div>
            <div className="cp-tot">
              <div className="lb">Paga</div>
              <div className="big"><b>{clp(qc.total)}</b><span>al mes + IVA</span></div>
              <span className="zero">0% de comisión por venta</span>
              {otros.length > 0 && (
                <div className="ah">
                  <div className="lb">Ahorra al año</div>
                  {otros.map((x) => {
                    const d = (x.total - qc.total) * 12;
                    return d > 0
                      ? <div key={x.k} className="rw g"><span>vs {x.n}</span><b>{clp(d)}</b></div>
                      : <div key={x.k} className="rw r"><span>vs {x.n}</span><b>{x.n} sale {clp(-d)} menos</b></div>;
                  })}
                </div>
              )}
              <button type="button" className="cp-go" onClick={enviarWsp}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z" /></svg>
                Enviar por WhatsApp
              </button>
              <p className="nota">Le llega el resumen con estos números.</p>
            </div>
          </div>
        </aside>

        <section className="cp-pv">
          <div className="cp-st"><h2>Cuánto pagaría con cada uno</h2><span>al mes</span></div>
          <div className="cp-pvs">
            {filas.map((x) => {
              const d = x.total - qc.total;
              return (
                <article key={x.k} className={"cp-p" + (x.esQc ? " qc" : "")}>
                  <div className="h">
                    <div className="lg">{x.esQc ? /* eslint-disable-next-line @next/next/no-img-element */ <img src="/logo.png" alt="" /> : <span style={{ color: COL[x.k] }}>{x.n[0]}</span>}</div>
                    <b>{x.n}</b>
                    {x.esQc ? <span className="pill qc">Sin comisión</span> : d > 0 ? <span className="pill mas">+{clp(d)}</span> : <span className="pill menos">−{clp(-d)}</span>}
                  </div>
                  <div className="pr">{clp(x.total)}<small>/mes</small></div>
                  <div className="ln">
                    {(x.esQc || x.fijo > 0) && <div><span>{x.lineaFija}</span><span>{clp(x.fijo)}</span></div>}
                    {x.cv > 0 && <div className="c"><span>{pc(x.pv)} de toda la venta</span><span>{clp(x.cv)}</span></div>}
                    {x.co > 0 && <div className="c"><span>{pc(x.po)} de la venta online</span><span>{clp(x.co)}</span></div>}
                    {x.minimo > 0 && <div className="c"><span>Mínimo mensual (el {[x.pv ? pc(x.pv) : "", x.po ? `${pc(x.po)} online` : ""].filter(Boolean).join(" + ")} daría {clp(x.bruto)})</span><span>{clp(x.minimo)}</span></div>}
                    {x.cv + x.co + x.minimo === 0 && <div className="ok"><span>Comisión por venta</span><span>$0</span></div>}
                    {x.falta.length > 0 && <div className="z"><span>Sin precio de {lista(x.falta)}</span></div>}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="cp-card cp-ch">
          <h2>Si el local vende más</h2>
          <p>El que cobra un porcentaje sube con cada venta. Arrastra sobre el gráfico para probar.</p>
          <Grafico cfg={cfg} activos={activos} ventas={ventas} online={online} onVentas={setV} vp={vp} />
        </section>

        <section className="cp-apw">
          <div className="cp-apps">
            <div>
              <div className="lb">Apps de delivery</div>
              <div className="big">{clp(apps)} <small>al mes</small></div>
              <p>es lo que se llevan las apps si lo que vende por internet ({clp(online)}) pasa por ellas, con {pc(cfg.apps)} de comisión. En su tienda QuieroComer el cliente pide directo y la plata llega entera.</p>
            </div>
            <div className="vs"><small>Comisiones de apps al año</small><b>{clp(apps * 12)}</b><hr /><small>En su tienda QuieroComer</small><b className="g">$0</b></div>
          </div>
          <p className="cp-sup">
            Venta online: {clp(online)} (dato aparte del total).
            Supuestos: ticket promedio de {clp(cfg.ticket)}, UF {cfg.uf.toLocaleString("es-CL")}, comisión de apps {pc(cfg.apps)} (se cambian en Editar precios).
            Todos con caja, tienda online y boletas, valores netos.
          </p>
        </section>
      </div>

      {hoja && createPortal(<HojaPrecios cfg={cfg} esAdmin={esAdmin} onCambio={setCfg} onCerrar={() => setHoja(false)} />, document.body)}
    </div>
  );
}

/** Costo al mes de cada sistema según las ventas. Se arrastra encima para cambiar el monto. */
function Grafico({ cfg, activos, ventas, online, onVentas, vp }: { cfg: ConfigCmp; activos: ProveedorCmp[]; ventas: number; online: number; onVentas: (v: number) => void; vp: number }) {
  const caja = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = caja.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(300, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = W < 520 ? 240 : 290, L = 2, R = W < 520 ? 88 : 100, T = 30, B = 22;
  const xm = Math.max(40e6, Math.ceil((ventas * 1.4) / 1e7) * 1e7);

  const series = useMemo(() => {
    void vp;
    const s = [{ k: "qc", n: "QuieroComer", f: (v: number) => costoQc(v, cfg, online).total }, ...activos.map((p) => ({ k: p.k, n: p.n, f: (v: number) => costoProv(p, v, cfg, online).total }))];
    return s.map((x) => ({ ...x, a: Array.from({ length: 201 }, (_, i) => { const v = (xm * i) / 200; return [v, x.f(v)] as [number, number]; }) }));
  }, [cfg, activos, xm, online, vp]);

  const ym = Math.max(1, ...series.map((s) => s.a[s.a.length - 1][1])) * 1.08;
  const X = (v: number) => L + (v / xm) * (W - L - R), Y = (c: number) => T + (1 - c / ym) * (H - T - B);
  const labs = series.map((s) => ({ k: s.k, n: s.n, y: Y(s.a[s.a.length - 1][1]) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < labs.length; i++) if (labs[i].y - labs[i - 1].y < 16) labs[i].y = labs[i - 1].y + 16;
  const x = X(Math.min(ventas, xm)), bx = Math.min(Math.max(x, L + 40), W - R - 40);

  const mover = (e: React.PointerEvent) => {
    const b = e.currentTarget.getBoundingClientRect();
    const f = ((e.clientX - b.left) / b.width) * W;
    const v = Math.max(0, Math.min(1, (f - L) / (W - L - R))) * xm;
    onVentas(Math.max(500000, Math.round(v / 500000) * 500000));
  };

  return (
    <>
      <div className="cp-chw" ref={caja}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); mover(e); }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) mover(e); }}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Costo al mes de cada sistema según las ventas">
          {[1, 2, 3].map((i) => { const c = (ym * i) / 4; return <g key={i}><line x1={L} x2={W - R} y1={Y(c)} y2={Y(c)} stroke="#F3F1EC" /><text x={L} y={Y(c) - 5}>{corto(c)}</text></g>; })}
          {[0, 1, 2, 3, 4].map((i) => <text key={i} x={X((xm * i) / 4)} y={H - 4} textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"}>{i ? corto((xm * i) / 4) : "$0"}</text>)}
          <line x1={L} x2={W - R} y1={Y(0)} y2={Y(0)} stroke="#ECE8E1" />
          {series.slice().reverse().map((s) => (
            <path key={s.k} d={s.a.map(([v, c], i) => `${i ? "L" : "M"}${X(v).toFixed(1)},${Y(c).toFixed(1)}`).join("")}
              fill="none" stroke={COL[s.k]} strokeWidth={s.k === "qc" ? 3.5 : 2.25} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {labs.map((l) => <text key={l.k} className="nl" x={W - R + 10} y={l.y + 4} style={{ fill: l.k === "qc" ? "#A86E00" : COL[l.k] }}>{l.n}</text>)}
          <line x1={x} x2={x} y1={T} y2={Y(0)} stroke="#A8A29E" strokeDasharray="3 4" />
          {series.map((s) => <circle key={s.k} cx={x} cy={Y(s.f(ventas))} r={5.5} fill={COL[s.k]} stroke="#fff" strokeWidth={2.5} />)}
          <rect x={bx - 40} y={T - 26} width={80} height={22} rx={11} fill="#FFF4D6" stroke="#F7DD9A" />
          <text x={bx} y={T - 11} textAnchor="middle" style={{ fill: "#A86E00", fontWeight: 600 }}>{corto(ventas)}</text>
        </svg>
      </div>
      <div className="cp-leg">{series.map((s) => <span key={s.k}><i style={{ background: COL[s.k] }} />{s.n}</span>)}</div>
    </>
  );
}

const CAMPOS: { f: "plan" | "tienda" | "tiendaUf" | "boletas" | "pv" | "po" | "min"; n: string }[] = [
  { f: "plan", n: "Plan caja" }, { f: "tienda", n: "Tienda online" }, { f: "tiendaUf", n: "Tienda online UF" }, { f: "boletas", n: "Boletas" }, { f: "pv", n: "% de toda la venta" }, { f: "po", n: "% venta online" }, { f: "min", n: "Mínimo del %" },
];
const txt = (v: number | null, dec: boolean) => (v == null ? "" : dec ? String(v).replace(".", ",") : v.toLocaleString("es-CL"));

/** Hoja para editar los precios de la competencia y los supuestos. Un admin los guarda para todo el equipo. */
function HojaPrecios({ cfg, esAdmin, onCambio, onCerrar }: { cfg: ConfigCmp; esAdmin: boolean; onCambio: (c: ConfigCmp) => void; onCerrar: () => void }) {
  const [estado, setEstado] = useState<"" | "guardando" | "ok" | "error">("");
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    document.addEventListener("keydown", k);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [onCerrar]);

  const gen = (k: "uf" | "ticket" | "online" | "apps", s: string) => { const n = num(s); if (n > 0 || k === "online" || k === "apps") onCambio({ ...cfg, [k]: n }); setEstado(""); };
  const prov = (pk: string, f: (typeof CAMPOS)[number]["f"], s: string) => {
    onCambio({ ...cfg, proveedores: cfg.proveedores.map((p) => (p.k === pk ? { ...p, [f]: s.trim() === "" ? null : num(s) } : p)) });
    setEstado("");
  };

  async function guardar() {
    setEstado("guardando");
    try {
      const r = await fetch("/api/ventas/comparador", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cfg) });
      if (!r.ok) throw new Error();
      const j = await r.json();
      onCambio(limpiarCmp(j.config));
      setEstado("ok");
    } catch { setEstado("error"); }
  }

  return (
    <div className="cp-ov" role="dialog" aria-modal="true" aria-labelledby="cp-sh-t" onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="cp-sh">
        <h4 id="cp-sh-t">Precios para comparar</h4>
        <p className="s">
          {esAdmin ? "Al guardar quedan para todo el equipo." : "Puedes cambiarlos para probar. Solo un administrador los guarda para todo el equipo."}
          {" "}Deja vacío lo que un sistema no ofrece o no sabemos. Valores netos, al mes. «Mínimo del %»: si el porcentaje da menos, se cobra ese mínimo (en pesos).
        </p>
        <div className="gen">
          <label>Valor UF<input inputMode="decimal" defaultValue={txt(cfg.uf, false)} onChange={(e) => gen("uf", e.target.value)} /></label>
          <label>Ticket promedio<input inputMode="numeric" defaultValue={txt(cfg.ticket, false)} onChange={(e) => gen("ticket", e.target.value)} /></label>
          <label>% online inicial<input inputMode="decimal" defaultValue={txt(cfg.online, true)} onChange={(e) => gen("online", e.target.value)} /></label>
          <label>Comisión apps %<input inputMode="decimal" defaultValue={txt(cfg.apps, true)} onChange={(e) => gen("apps", e.target.value)} /></label>
        </div>
        <div className="tw">
          <table>
            <thead><tr><th />{CAMPOS.map((c) => <th key={c.f}>{c.n}</th>)}</tr></thead>
            <tbody>
              {cfg.proveedores.map((p) => (
                <tr key={p.k}>
                  <td>{p.n}{p.uf && <small> UF</small>}</td>
                  {CAMPOS.map((c) => (
                    <td key={c.f}><input inputMode="decimal" placeholder="—" aria-label={`${p.n} ${c.n}`} defaultValue={txt(p[c.f] ?? null, (!!p.uf && c.f !== "min") || c.f === "pv" || c.f === "po" || c.f === "tiendaUf")} onChange={(e) => prov(p.k, c.f, e.target.value)} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="s qc">QuieroComer usa los precios de /admin/planes: plan Avanzado (trae boletas) y el plan de tienda que calza con los pedidos al mes.</p>
        <div className="acc">
          {esAdmin && <button type="button" className="cp-go" onClick={guardar} disabled={estado === "guardando"}>{estado === "guardando" ? "Guardando…" : estado === "ok" ? "Guardado" : "Guardar para el equipo"}</button>}
          <button type="button" className={esAdmin ? "cp-ghost" : "cp-go"} onClick={onCerrar}>{esAdmin ? "Cerrar" : "Listo"}</button>
        </div>
        {estado === "error" && <p className="err">No se pudo guardar. Intenta de nuevo.</p>}
      </div>
    </div>
  );
}

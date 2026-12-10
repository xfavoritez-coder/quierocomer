"use client";
// «Cómo funciona» (variante C de la landing, dueño dic 2026 · opción B): eliges por dónde llega el pedido y ves
// qué partes de tu restaurante se mueven solas. Las líneas se dibujan midiendo las tarjetas (SVG), sin librerías.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

const sv = (d: React.ReactNode) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const I = {
  qr: sv(<><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3M21 14v7h-7" /></>),
  tienda: sv(<path d="M3 9 5 4h14l2 5M4 9v11h16V9M9 20v-6h6v6" />),
  moto: sv(<><circle cx="6" cy="17" r="3" /><circle cx="18" cy="17" r="3" /><path d="M9 17h6l-3-7h4l2 7M5 10h4" /></>),
  mesa: sv(<path d="M3 10h18M6 10v10M18 10v10M8 6h8" />),
  caja: sv(<><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M7 20h10M12 16v4" /></>),
  coc: sv(<path d="M12 3c2 3 5 4.5 5 9a5 5 0 0 1-10 0c0-2.2 1-3.6 2.2-4.6.3 1.6 1 2.6 2 3-.4-2.5 0-4.8.8-7.4z" />),
  bod: sv(<><path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="m3 8 9 5 9-5M12 13v8" /></>),
  cli: sv(<><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" /></>),
  rep: sv(<><path d="M3 3v18h18" /><path d="m7 14 4-4 3 3 5-6" /></>),
  local: sv(<><path d="M3 10.5 12 4l9 6.5" /><path d="M5 9.5V20h14V9.5" /><path d="M10 20v-5h4v5" /></>),
};

type D = "caja" | "coc" | "bod" | "cli" | "rep";
const DESTINOS: { k: D; n: string; s: string }[] = [
  { k: "caja", n: "Caja", s: "Cobro y boleta" },
  { k: "coc", n: "Cocina", s: "La comanda llega sola" },
  { k: "bod", n: "Bodega", s: "Descuenta los insumos" },
  { k: "cli", n: "Clientes", s: "Puntos y campañas" },
  { k: "rep", n: "Reportes", s: "Ventas y márgenes" },
];
const CANALES: { k: keyof typeof I; n: string; s: string; va: D[]; res: React.ReactNode }[] = [
  { k: "qr", n: "Carta QR", s: "En la mesa", va: ["caja", "coc", "bod", "cli", "rep"], res: <>El cliente pide desde la mesa: <b>la comanda sale a cocina</b> y la cuenta queda lista en la caja.</> },
  { k: "tienda", n: "Tienda online", s: "Retiro o delivery", va: ["caja", "coc", "bod", "cli", "rep"], res: <>Pide en tu tienda con <b>0% de comisión</b>: entra a la caja, cocina lo prepara y el cliente suma puntos.</> },
  { k: "moto", n: "Apps de delivery", s: "Uber Eats y PedidosYa", va: ["caja", "coc", "bod", "rep"], res: <>Los pedidos de las apps <b>entran a tu caja</b>, sin una tablet por cada app.</> },
  { k: "mesa", n: "Garzón en mesa", s: "Desde el POS", va: ["caja", "coc", "bod", "rep"], res: <>El garzón toma el pedido en el POS y <b>cocina lo recibe al tiro</b>. Nadie corre a la cocina.</> },
];

type Ln = { d: string; on: boolean; sal: boolean };

export default function ComoFunciona() {
  const [act, setAct] = useState(1);
  const [auto, setAuto] = useState(true);
  const mapa = useRef<HTMLDivElement>(null);
  const hub = useRef<HTMLDivElement>(null);
  const izq = useRef<(HTMLDivElement | null)[]>([]);
  const der = useRef<(HTMLDivElement | null)[]>([]);
  const [lns, setLns] = useState<Ln[]>([]);
  const [tam, setTam] = useState({ w: 0, h: 0 });

  // Rota sola hasta que el visitante elige; solo mientras la sección se ve (no gasta nada fuera de pantalla).
  useEffect(() => {
    if (!auto || !mapa.current) return;
    let t: ReturnType<typeof setInterval> | null = null;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !t) t = setInterval(() => setAct((a) => (a + 1) % CANALES.length), 3200);
      if (!e.isIntersecting && t) { clearInterval(t); t = null; }
    }, { threshold: 0.3 });
    io.observe(mapa.current);
    return () => { io.disconnect(); if (t) clearInterval(t); };
  }, [auto]);

  const dibujar = useCallback(() => {
    const m = mapa.current, h = hub.current;
    if (!m || !h) return;
    const r0 = m.getBoundingClientRect();
    if (r0.width < 700) { setLns([]); return; } // en celular no hay columnas a los lados
    const rh = h.getBoundingClientRect();
    const cx = rh.left - r0.left + rh.width / 2, cy = rh.top - r0.top + rh.height / 2, rad = rh.width / 2;
    const out: Ln[] = [];
    izq.current.forEach((el, i) => {
      if (!el) return; const r = el.getBoundingClientRect();
      const x = r.right - r0.left, y = r.top - r0.top + r.height / 2, ex = cx - rad * 0.92, ey = cy + (y - cy) * 0.25;
      out.push({ d: `M${x} ${y} C${x + (ex - x) * 0.55} ${y}, ${ex - (ex - x) * 0.45} ${ey}, ${ex} ${ey}`, on: i === act, sal: false });
    });
    der.current.forEach((el, i) => {
      if (!el) return; const r = el.getBoundingClientRect();
      const x = r.left - r0.left, y = r.top - r0.top + r.height / 2, sx = cx + rad * 0.92, sy = cy + (y - cy) * 0.25;
      out.push({ d: `M${sx} ${sy} C${sx + (x - sx) * 0.45} ${sy}, ${x - (x - sx) * 0.55} ${y}, ${x} ${y}`, on: CANALES[act].va.includes(DESTINOS[i].k), sal: true });
    });
    setTam({ w: r0.width, h: r0.height });
    setLns(out);
  }, [act]);
  useLayoutEffect(() => { dibujar(); }, [dibujar]);
  useEffect(() => {
    if (!mapa.current) return;
    const ro = new ResizeObserver(() => dibujar());
    ro.observe(mapa.current);
    return () => ro.disconnect();
  }, [dibujar]);

  const elegir = (i: number) => { setAuto(false); setAct(i); };
  const c = CANALES[act];

  return (
    <div className="lcf">
      <div className="lcf-chips" role="tablist" aria-label="Por dónde llega el pedido">
        {CANALES.map((x, i) => (
          <button key={x.k} type="button" role="tab" aria-selected={i === act} className={i === act ? "on" : ""} onClick={() => elegir(i)}>{I[x.k]}{x.n}</button>
        ))}
      </div>
      <div className="lcf-map" ref={mapa}>
        {lns.length > 0 && (
          <svg className="lcf-ln" width={tam.w} height={tam.h} aria-hidden="true">
            {lns.map((l, i) => <path key={i} d={l.d} className={`${l.on ? "on" : ""}${l.sal ? " sal" : ""}`} />)}
          </svg>
        )}
        <div className="lcf-col lcf-izq">
          {CANALES.map((x, i) => (
            <div key={x.k} ref={(el) => { izq.current[i] = el; }} className={`lcf-nd${i === act ? " on" : ""}`} onClick={() => elegir(i)}>
              <span className="lcf-ic">{I[x.k]}</span><span><b>{x.n}</b><small>{x.s}</small></span>
            </div>
          ))}
        </div>
        <div className="lcf-hub">
          <div className="lcf-core" ref={hub}>
            <i className="lcf-ola" /><i className="lcf-ola d2" />
            <span className="lcf-cic">{I.local}</span>
            <b>Tu restaurante</b>
            <small>con QuieroComer</small>
          </div>
        </div>
        <div className="lcf-col lcf-der">
          {DESTINOS.map((d, i) => (
            <div key={d.k} ref={(el) => { der.current[i] = el; }} className={`lcf-nd${c.va.includes(d.k) ? " on" : ""}`}>
              <span className="lcf-ic">{I[d.k]}</span><span><b>{d.n}</b><small>{d.s}</small></span>
              {c.va.includes(d.k) && <em className="lcf-ok" aria-hidden="true">✓</em>}
            </div>
          ))}
        </div>
      </div>
      <p className="lcf-res" key={act}>{c.res}</p>
    </div>
  );
}

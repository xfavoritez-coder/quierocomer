"use client";
// «Una venta. Todo conectado.»: el ecosistema como una red. QuieroComer al centro y cada módulo conectado;
// por las líneas viajan pulsos y, cada pocos segundos, se ilumina el recorrido de un pedido real (de la tienda
// a la cocina, la bodega, el cliente y los reportes). Al pasar el mouse por un módulo se ven sus conexiones.
import { useEffect, useMemo, useRef, useState } from "react";

type Nodo = { id: string; t: string; d: string; ic: React.ReactNode };

const sv = (c: React.ReactNode) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{c}</svg>;

const NODOS: Nodo[] = [
  { id: "pos", t: "Punto de venta", d: "Mesas, mesón, delivery y retiro en una pantalla", ic: sv(<><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>) },
  { id: "cocina", t: "Cocina", d: "La comanda llega sola, con su tiempo", ic: sv(<><path d="M6 13.9A4 4 0 1 1 9 6.1a5 5 0 0 1 6 0 4 4 0 1 1 3 7.8V20H6z" /><path d="M6 17h12" /></>) },
  { id: "bodega", t: "Bodega", d: "Cada venta descuenta sus insumos", ic: sv(<><path d="M21 8l-9-5-9 5v8l9 5 9-5z" /><path d="M3 8l9 5 9-5M12 13v8" /></>) },
  { id: "reportes", t: "Reportes y finanzas", d: "Ventas, margen y caja al día", ic: sv(<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>) },
  { id: "marketing", t: "Marketing", d: "Encuestas y cupones automáticos", ic: sv(<><path d="M3 11l15-6v14L3 13z" /><path d="M7 12.5V18a2 2 0 0 0 4 0v-3.5" /></>) },
  { id: "clientes", t: "Fidelización", d: "Sellos en Apple y Google Wallet", ic: sv(<><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z" /></>) },
  { id: "whatsapp", t: "WhatsApp", d: "Pedidos por chat, sin anotar a mano", ic: sv(<><path d="M20.5 11.6a8.5 8.5 0 0 1-12.6 7.4L3.5 20.5l1.5-4.3A8.5 8.5 0 1 1 20.5 11.6z" /></>) },
  { id: "delivery", t: "Apps de delivery", d: "Uber Eats, PedidosYa y Rappi", ic: sv(<><circle cx="6" cy="17" r="3" /><circle cx="18" cy="17" r="3" /><path d="M9 17h6l-2.5-7H8M15 6h3l3 11" /></>) },
  { id: "tienda", t: "Tienda online", d: "Tu canal propio, 0% de comisión", ic: sv(<><path d="M3 9l1.5-5h15L21 9" /><path d="M4 9v11h16V9M3 9h18M9 20v-6h6v6" /></>) },
  { id: "carta", t: "Carta QR", d: "Con fotos, idiomas y garzón a un toque", ic: sv(<><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3" /></>) },
];

// Conexiones entre módulos (además de todas con el centro): lo que de verdad se pasa datos.
const CRUCES: [string, string][] = [
  ["tienda", "pos"], ["carta", "pos"], ["delivery", "pos"], ["whatsapp", "pos"], ["pos", "cocina"], ["pos", "bodega"],
  ["cocina", "bodega"], ["pos", "reportes"], ["bodega", "reportes"], ["clientes", "marketing"], ["tienda", "clientes"],
  ["pos", "clientes"], ["marketing", "whatsapp"], ["carta", "clientes"], ["reportes", "marketing"],
];

// El recorrido de un pedido.
const HISTORIA: [id: string, corto: string, texto: string][] = [
  ["tienda", "Tienda", "Camila pide una Diavola en tu tienda online"],
  ["pos", "Caja", "El pedido entra solo a tu punto de venta"],
  ["cocina", "Cocina", "La comanda aparece en la pantalla de cocina"],
  ["bodega", "Bodega", "Se descuentan la harina y la mozzarella"],
  ["clientes", "Sellos", "Camila suma un sello en su tarjeta"],
  ["marketing", "Marketing", "Si deja de venir, le llega un cupón para volver"],
  ["reportes", "Reportes", "Y tú lo ves todo en tus reportes, al instante"],
];
const PASO_MS = 2800;

type Lay = { W: number; H: number; cx: number; cy: number; rx: number; ry: number };
const ANCHO: Lay = { W: 1000, H: 640, cx: 500, cy: 320, rx: 410, ry: 245 };
const ALTO: Lay = { W: 600, H: 900, cx: 300, cy: 450, rx: 215, ry: 360 };

function posiciones(l: Lay) {
  const m: Record<string, { x: number; y: number }> = {};
  NODOS.forEach((n, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / NODOS.length;
    m[n.id] = { x: l.cx + l.rx * Math.cos(a), y: l.cy + l.ry * Math.sin(a) };
  });
  return m;
}
// Curva suave entre dos puntos (se arquea hacia el centro para que parezca una red).
function curva(a: { x: number; y: number }, b: { x: number; y: number }, l: Lay, k = 0.35) {
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const qx = mx + (l.cx - mx) * k, qy = my + (l.cy - my) * k;
  return `M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${qx.toFixed(1)},${qy.toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
}

function Red({ l, activo, foco, clase }: { l: Lay; activo: string | null; foco: string | null; clase: string }) {
  const p = useMemo(() => posiciones(l), [l]);
  const ver = foco || activo;
  const conecta = (a: string, b: string) => !!ver && (a === ver || b === ver);
  return (
    <svg className={`eco-svg ${clase}`} viewBox={`0 0 ${l.W} ${l.H}`} aria-hidden="true">
      <defs>
        <radialGradient id={`eco-g-${clase}`} cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#FEAC01" stopOpacity=".28" /><stop offset="1" stopColor="#FEAC01" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx={l.cx} cy={l.cy} rx={l.rx * 0.62} ry={l.ry * 0.62} fill={`url(#eco-g-${clase})`} />
      <ellipse className="eco-orb" cx={l.cx} cy={l.cy} rx={l.rx} ry={l.ry} />
      <ellipse className="eco-orb" cx={l.cx} cy={l.cy} rx={l.rx * 0.55} ry={l.ry * 0.55} />
      {CRUCES.map(([a, b]) => <path key={a + b} className={`eco-x${conecta(a, b) ? " on" : ""}`} d={curva(p[a], p[b], l)} />)}
      {NODOS.map((n, i) => {
        const d = `M${l.cx},${l.cy} L${p[n.id].x.toFixed(1)},${p[n.id].y.toFixed(1)}`;
        const on = ver === n.id;
        return (
          <g key={n.id}>
            <path id={`eco-${clase}-${n.id}`} className={`eco-l${on ? " on" : ""}`} d={d} />
            <circle className="eco-p" r={on ? 4.5 : 3}>
              <animateMotion dur={`${2.6 + (i % 4) * 0.7}s`} begin={`${(i * 0.37).toFixed(2)}s`} repeatCount="indefinite" keyPoints={i % 2 ? "0;1" : "1;0"} keyTimes="0;1" calcMode="linear"><mpath href={`#eco-${clase}-${n.id}`} /></animateMotion>
            </circle>
          </g>
        );
      })}
    </svg>
  );
}

export default function Ecosistema() {
  const [paso, setPaso] = useState(0);
  const [foco, setFoco] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.25 });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || foco || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setPaso((s) => (s + 1) % HISTORIA.length), PASO_MS);
    return () => clearInterval(t);
  }, [visible, foco]);

  const activo = HISTORIA[paso][0];
  const ver = foco || activo;
  const hechos = new Set(HISTORIA.slice(0, paso + 1).map(([id]) => id));
  const pa = posiciones(ANCHO), pm = posiciones(ALTO);
  const nodo = NODOS.find((n) => n.id === ver)!;

  return (
    <div className="eco" ref={ref}>
      <div className="eco-map">
        <Red l={ANCHO} activo={activo} foco={foco} clase="eco-a" />
        <Red l={ALTO} activo={activo} foco={foco} clase="eco-m" />
        <div className="eco-hub" aria-hidden="true">
          <i /><i />
          {/* Al centro está el restaurante; QuieroComer es lo que conecta todo (solo su logo, chico, abajo). */}
          <svg className="eco-hub-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16l1 5H3z" /><path d="M8 4 7.5 9M12 4v5M16 4l.5 5" /><path d="M4.5 9v11h15V9" /><rect x="7" y="12.5" width="5" height="4" rx=".6" /><path d="M14.5 20v-7.5h2.5V20" /></svg>
          <b>Tu restaurante</b>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="eco-hub-q" src="/lp/logo.png" alt="QuieroComer" width={16} height={16} />
        </div>
        {NODOS.map((n) => (
          <button
            key={n.id} type="button"
            className={`eco-n${ver === n.id ? " on" : ""}${!foco && hechos.has(n.id) ? " ok" : ""}`}
            style={{ ["--x" as string]: `${(pa[n.id].x / ANCHO.W) * 100}%`, ["--y" as string]: `${(pa[n.id].y / ANCHO.H) * 100}%`, ["--mx" as string]: `${(pm[n.id].x / ALTO.W) * 100}%`, ["--my" as string]: `${(pm[n.id].y / ALTO.H) * 100}%` }}
            onMouseEnter={() => setFoco(n.id)} onMouseLeave={() => setFoco(null)}
            onFocus={() => setFoco(n.id)} onBlur={() => setFoco(null)}
            onClick={() => { const k = HISTORIA.findIndex(([id]) => id === n.id); if (k >= 0) setPaso(k); }}
            aria-label={`${n.t}: ${n.d}`}
          >
            <span className="eco-ic">{n.ic}</span>
            <span className="eco-t">{n.t}</span>
          </button>
        ))}
      </div>
      {/* La historia del pedido: cada módulo va pasando, con su barra que se llena como una historia. */}
      <div className={`eco-hist${foco ? " pausa" : ""}`}>
        <p className="eco-frase" aria-live="polite" key={foco || paso}>
          {foco ? <><b>{nodo.t}.</b> {nodo.d}</> : HISTORIA[paso][2]}
        </p>
        <ol className="eco-pasos" style={{ ["--ms" as string]: `${PASO_MS}ms` }}>
          {HISTORIA.map(([id, corto], i) => {
            const n = NODOS.find((x) => x.id === id)!;
            return (
              <li key={id} className={i < paso ? "eco-hecho" : i === paso ? "eco-ahora" : ""}>
                <button type="button" onClick={() => setPaso(i)} aria-label={`Paso ${i + 1}: ${corto}`}>
                  <i className="eco-bar"><b key={i === paso ? paso : "x"} /></i>
                  <span className="eco-pi">{n.ic}</span>
                  <span className="eco-pt">{corto}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

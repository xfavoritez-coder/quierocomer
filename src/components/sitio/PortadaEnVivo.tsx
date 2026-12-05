"use client";
// Portada: el panel real pasando en un notebook, con avisos que van llegando y la carta en un teléfono encima.
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import { TelReal } from "./Telefono";

const LIVE: [img: string, nombre: string, aviso: [ic: string, fondo: string, t: string, s: string]][] = [
  ["s-inicio", "Inicio", ["📈", "#E7F6EC", "Ventas de hoy: $1.284.000", "12% más que el sábado pasado"]],
  ["s-pedidos", "Pedidos", ["🛵", "#FFF3DA", "Nuevo pedido · Tienda online", "Delivery · 2 productos · $18.900"]],
  ["s-mesas", "Mesas", ["🔔", "#FDECEC", "Mesa 7 llamó al garzón", "Desde la carta digital"]],
  ["s-cocina", "Cocina", ["🍳", "#EAF1FD", "Pedido #1042 listo", "Avisamos al garzón"]],
  ["s-reportes", "Reportes", ["💡", "#F1ECFB", "Jueves fue tu mejor día", "Diavola: el plato más pedido"]],
  ["s-pos", "Todo junto", ["✅", "#E7F6EC", "Caja cuadrada", "Efectivo y tarjeta al día"]],
];
const RD = 2600;
const TEL = ["c-base", "c-en", "c-garzon"];

export default function PortadaEnVivo() {
  const [cur, setCur] = useState(0);
  const [vuelta, setVuelta] = useState(0); // reinicia la barrita del botón activo
  const [avisos, setAvisos] = useState<{ k: number; i: number; out?: boolean }[]>([]);
  const [tel, setTel] = useState(0);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const k = useRef(0);
  const quieto = useRef(false);

  function ir(i: number, usuario = false) {
    setCur(i); setVuelta((v) => v + 1);
    const key = ++k.current;
    setAvisos((a) => [{ k: key, i }, ...a.map((x, j) => (j >= 1 ? { ...x, out: true } : x))].slice(0, 3));
    if (i % 2 === 0) setTel((p) => (p + 1) % TEL.length);
    if (t.current) clearTimeout(t.current);
    if (!quieto.current) t.current = setTimeout(() => ir((i + 1) % LIVE.length), usuario ? RD * 2 : RD);
  }

  useEffect(() => {
    quieto.current = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const s = setTimeout(() => ir(0), 400);
    return () => { clearTimeout(s); if (t.current) clearTimeout(t.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <div className="comp">
        <div className="lap">
          <div className="scr">
            <div className="live" aria-label="El panel de QuieroComer por dentro">
              {LIVE.map(([img, n], i) => (
                <img key={img} src={`/lp/${img}.jpg`} alt={`Panel: ${n}`} className={i === cur ? "on" : ""} width={1188} height={860} fetchPriority={i === 0 ? "high" : "low"} loading={i === 0 ? "eager" : "lazy"} decoding="async" />
              ))}
            </div>
          </div>
          <div className="base" />
        </div>
        <div className="toasts" aria-hidden="true">
          {avisos.map(({ k: key, i, out }) => {
            const [ic, bg, tt, s] = LIVE[i][2];
            return (
              <div key={key} className={`toast${out ? " out" : ""}`}>
                <span className="ic" style={{ background: bg }}>{ic}</span>
                <span><b>{tt}</b><small>{s}</small></span>
                <em>ahora</em>
              </div>
            );
          })}
        </div>
        <TelReal vistas={TEL} activa={tel} />
      </div>
      <div className="rail" role="tablist" aria-label="Partes del panel" style={{ "--rd": `${RD}ms` } as React.CSSProperties}>
        {LIVE.map(([, n], i) => (
          <button key={n} role="tab" aria-selected={i === cur} className={i === cur ? "on" : ""} onClick={() => ir(i, true)}>
            {n}<i key={i === cur ? vuelta : 0} />
          </button>
        ))}
      </div>
    </>
  );
}

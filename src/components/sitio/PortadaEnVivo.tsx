"use client";
// Portada: el panel real pasando en un notebook y la carta en un teléfono encima (sin avisos flotantes: tapaban el panel).
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import { TelReal } from "./Telefono";

const LIVE: [img: string, nombre: string][] = [
  ["s-inicio", "Inicio"],
  ["s-pedidos", "Pedidos"],
  ["s-mesas", "Mesas"],
  ["s-cocina", "Cocina"],
  ["s-reportes", "Reportes"],
  ["s-pos", "Todo junto"],
];
const RD = 2600;
const TEL = ["c-base", "c-en", "c-garzon"];

export default function PortadaEnVivo() {
  const [cur, setCur] = useState(0);
  const [vuelta, setVuelta] = useState(0); // reinicia la barrita del botón activo
  const [tel, setTel] = useState(0);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quieto = useRef(false);

  function ir(i: number, usuario = false) {
    setCur(i); setVuelta((v) => v + 1);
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

"use client";
// Gráfico "por hora" de los tiempos que el local muestra a sus clientes: Delivery, Retiro y
// el tiempo para solicitar Motoristas. Datos del endpoint /tiempos-historial (derivados del
// log que se registra SOLO al cambiar el valor → sin polling). Línea escalón por serie.
// Se usa en Inicio (/panel) y en la pestaña "Tiempos de entrega" de Reportes.
import { useEffect, useState } from "react";

type Serie = {
  day: string; hours: number[];
  delivery: (number | null)[]; retiro: (number | null)[]; motoristas: (number | null)[];
  current: { d: number | null; r: number | null; m: number | null }; hasLog: boolean;
};

const SERIES = [
  { k: "delivery", label: "Delivery", color: "#F59E0B", cur: "d" },
  { k: "retiro", label: "Retiro", color: "#3B82F6", cur: "r" },
  { k: "motoristas", label: "Motoristas", color: "#16A34A", cur: "m" },
] as const;

const hLabel = (h: number) => `${h}:00`;

// Rellena nulos arrastrando el último valor conocido (hacia adelante y luego hacia atrás).
function fill(a: (number | null)[]): (number | null)[] {
  const out = a.slice();
  let last: number | null = null;
  for (let i = 0; i < out.length; i++) { if (out[i] != null) last = out[i]; else out[i] = last; }
  last = null;
  for (let i = out.length - 1; i >= 0; i--) { if (out[i] != null) last = out[i]; else out[i] = last; }
  return out;
}

export default function TiemposPorHora({ rid, day, nowHour = null, alto = 240 }: { rid: string; day?: string; nowHour?: number | null; alto?: number }) {
  const [d, setD] = useState<Serie | null | "err">(null);
  useEffect(() => {
    if (!rid) return;
    let vivo = true; setD(null);
    const qs = `restaurantId=${rid}${day ? `&day=${day}` : ""}`;
    fetch(`/api/panel/ecommerce/tiempos-historial?${qs}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => vivo && setD(j))
      .catch(() => vivo && setD("err"));
    return () => { vivo = false; };
  }, [rid, day]);

  if (d === null) return <div style={{ height: alto, borderRadius: 12, background: "linear-gradient(90deg,#F5F3EE,#EFEDE8,#F5F3EE)", backgroundSize: "200% 100%", animation: "tph 1.2s infinite" }}><style>{"@keyframes tph{to{background-position:-200% 0}}"}</style></div>;
  if (d === "err") return <p style={{ color: "var(--ink3,#8a857c)", fontSize: 13.5, textAlign: "center", padding: 28 }}>No pudimos cargar el historial de tiempos.</p>;

  const hours = d.hours;
  const data = { delivery: fill(d.delivery), retiro: fill(d.retiro), motoristas: fill(d.motoristas) };
  const allVals = [...data.delivery, ...data.retiro, ...data.motoristas].filter((x): x is number => x != null);
  const rawMax = allVals.length ? Math.max(...allVals) : 60;
  const maxV = Math.max(30, Math.ceil((rawMax * 1.15) / 10) * 10);

  // Geometría del SVG (se escala con el contenedor vía viewBox).
  const W = 720, H = alto, padL = 34, padR = 14, padT = 14, padB = 26;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const n = hours.length;
  const X = (i: number) => (n <= 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW);
  const Y = (v: number) => padT + (1 - v / maxV) * plotH;

  const stepPath = (ys: (number | null)[]) => {
    let p = ""; let started = false;
    for (let i = 0; i < ys.length; i++) {
      const v = ys[i]; if (v == null) continue;
      const x = X(i), y = Y(v);
      if (!started) { p = `M ${x.toFixed(1)} ${y.toFixed(1)}`; started = true; }
      else p += ` H ${x.toFixed(1)} V ${y.toFixed(1)}`;
    }
    return p;
  };

  const yTicks = [0, Math.round(maxV / 2), maxV];
  const everyOther = n > 10;
  const nowIdx = nowHour != null ? hours.indexOf(nowHour) : -1;

  return (
    <div>
      {/* Leyenda + valor actual */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center", padding: "0 2px 10px" }}>
        {SERIES.map((s) => {
          const cur = d.current[s.cur as "d" | "r" | "m"];
          return (
            <span key={s.k} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, color: "var(--ink2,#57534e)" }}>
              <span style={{ width: 11, height: 3, borderRadius: 2, background: s.color, flexShrink: 0 }} />
              {s.label}<b style={{ color: "var(--ink,#3f3b36)", fontWeight: 800 }}>{cur != null ? `${cur}m` : "—"}</b>
            </span>
          );
        })}
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", overflow: "visible" }} role="img" aria-label="Tiempos por hora">
        {/* Rejilla + eje Y */}
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={padL} y1={Y(t)} x2={W - padR} y2={Y(t)} stroke="#EEEBE4" strokeWidth={1} />
            <text x={padL - 6} y={Y(t) + 3.5} textAnchor="end" fontSize={10.5} fill="#A8A29E" fontFamily="var(--mono,monospace)">{t}</text>
          </g>
        ))}
        {/* Guía "ahora" */}
        {nowIdx >= 0 && (
          <g>
            <line x1={X(nowIdx)} y1={padT} x2={X(nowIdx)} y2={padT + plotH} stroke="#D6D3D1" strokeWidth={1} strokeDasharray="3 3" />
            <text x={X(nowIdx)} y={padT - 3} textAnchor="middle" fontSize={9.5} fontWeight={700} fill="#A8A29E">ahora</text>
          </g>
        )}
        {/* Eje X */}
        {hours.map((h, i) => (everyOther && i % 2 !== 0 ? null : (
          <text key={h} x={X(i)} y={H - 8} textAnchor="middle" fontSize={10.5} fill="#A8A29E" fontFamily="var(--mono,monospace)">{hLabel(h)}</text>
        )))}
        {/* Series (escalón) */}
        {SERIES.map((s) => (
          <path key={s.k} d={stepPath(data[s.k as "delivery" | "retiro" | "motoristas"])} fill="none" stroke={s.color} strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {/* Puntos */}
        {SERIES.map((s) => data[s.k as "delivery" | "retiro" | "motoristas"].map((v, i) => (v == null ? null : (
          <circle key={`${s.k}-${i}`} cx={X(i)} cy={Y(v)} r={2.6} fill="#fff" stroke={s.color} strokeWidth={1.6} />
        ))))}
      </svg>

      {!d.hasLog && (
        <p style={{ color: "var(--ink3,#8a857c)", fontSize: 12, textAlign: "center", margin: "8px 0 0" }}>
          Aún no hay cambios registrados: la línea muestra el valor actual. En cuanto ajustes un tiempo, verás cómo varió durante el día.
        </p>
      )}
    </div>
  );
}

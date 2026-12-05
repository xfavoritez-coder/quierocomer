"use client";
// Gráfico "por hora" de los tiempos que el local muestra a sus clientes: Delivery, Retiro y
// el tiempo para solicitar Motoristas. Datos del endpoint /tiempos-historial (derivados del
// log que se registra SOLO al cambiar el valor → sin polling). Línea escalón por serie, con
// el valor en minutos rotulado sobre cada bloque. El eje X cubre el horario de atención del
// local (o 10→ actual por defecto). Se usa en Inicio (/panel) y en Reportes.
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

// Tramos de valor constante (bloques): cada uno es [s..e] con el mismo valor v.
function runs(ys: (number | null)[]): { s: number; e: number; v: number }[] {
  const out: { s: number; e: number; v: number }[] = [];
  let i = 0;
  while (i < ys.length) {
    const v = ys[i];
    if (v == null) { i++; continue; }
    let j = i;
    while (j + 1 < ys.length && ys[j + 1] === v) j++;
    out.push({ s: i, e: j, v });
    i = j + 1;
  }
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

  if (d === null) return <div style={{ height: alto, borderRadius: 14, background: "linear-gradient(90deg,#F5F3EE,#EFEDE8,#F5F3EE)", backgroundSize: "200% 100%", animation: "tph 1.2s infinite" }}><style>{"@keyframes tph{to{background-position:-200% 0}}"}</style></div>;
  if (d === "err") return <p style={{ color: "var(--ink3,#8a857c)", fontSize: 13.5, textAlign: "center", padding: 28 }}>No pudimos cargar el historial de tiempos.</p>;

  const hours = d.hours;
  const data = { delivery: fill(d.delivery), retiro: fill(d.retiro), motoristas: fill(d.motoristas) };
  const allVals = [...data.delivery, ...data.retiro, ...data.motoristas].filter((x): x is number => x != null);
  const rawMax = allVals.length ? Math.max(...allVals) : 60;
  const maxV = Math.max(30, Math.ceil((rawMax * 1.2) / 10) * 10);

  // Geometría del SVG (se escala con el contenedor vía viewBox).
  const W = 720, H = alto, padL = 32, padR = 16, padT = 24, padB = 28;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const n = hours.length;
  const X = (i: number) => (n <= 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW);
  const Y = (v: number) => padT + (1 - v / maxV) * plotH;
  const baseY = Y(0);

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

  // Área (escalón) cerrada a la base, para el degradado sutil bajo cada línea.
  const stepArea = (ys: (number | null)[]) => {
    const idx = ys.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0);
    if (!idx.length) return "";
    let p = `M ${X(idx[0]).toFixed(1)} ${baseY.toFixed(1)} L ${X(idx[0]).toFixed(1)} ${Y(ys[idx[0]]!).toFixed(1)}`;
    for (let k = 1; k < idx.length; k++) {
      const i = idx[k];
      p += ` H ${X(i).toFixed(1)} V ${Y(ys[i]!).toFixed(1)}`;
    }
    p += ` L ${X(idx[idx.length - 1]).toFixed(1)} ${baseY.toFixed(1)} Z`;
    return p;
  };

  const yTicks = [0, Math.round(maxV / 2), maxV];
  const everyOther = n > 10;
  const nowIdx = nowHour != null ? hours.indexOf(nowHour) : -1;

  return (
    <div>
      {/* Leyenda + valor actual */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center", padding: "0 2px 12px" }}>
        {SERIES.map((s) => {
          const cur = d.current[s.cur as "d" | "r" | "m"];
          return (
            <span key={s.k} style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, fontWeight: 600, color: "var(--ink2,#57534e)" }}>
              <span style={{ width: 12, height: 12, borderRadius: 4, background: s.color, flexShrink: 0, boxShadow: `0 0 0 3px ${s.color}22` }} />
              {s.label}<b style={{ color: "var(--ink,#3f3b36)", fontWeight: 800 }}>{cur != null ? `${cur} min` : "—"}</b>
            </span>
          );
        })}
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block", overflow: "visible" }} role="img" aria-label="Tiempos por hora">
        <defs>
          {SERIES.map((s) => (
            <linearGradient key={s.k} id={`tph-grad-${s.k}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={0.16} />
              <stop offset="100%" stopColor={s.color} stopOpacity={0} />
            </linearGradient>
          ))}
          <filter id="tph-shadow" x="-10%" y="-20%" width="120%" height="140%">
            <feDropShadow dx="0" dy="1.2" stdDeviation="1.4" floodColor="#000" floodOpacity="0.12" />
          </filter>
        </defs>

        {/* Rejilla + eje Y */}
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={padL} y1={Y(t)} x2={W - padR} y2={Y(t)} stroke="#ECE9E2" strokeWidth={1} strokeDasharray={t === 0 ? undefined : "2 4"} />
            <text x={padL - 7} y={Y(t) + 3.5} textAnchor="end" fontSize={10.5} fill="#A8A29E" fontFamily="var(--mono,monospace)">{t}</text>
          </g>
        ))}

        {/* Guía "ahora" */}
        {nowIdx >= 0 && (
          <g>
            <line x1={X(nowIdx)} y1={padT - 4} x2={X(nowIdx)} y2={baseY} stroke="#CFCBC4" strokeWidth={1} strokeDasharray="3 3" />
            <text x={X(nowIdx)} y={padT - 10} textAnchor="middle" fontSize={9.5} fontWeight={800} fill="#A8A29E" letterSpacing={0.3}>AHORA</text>
          </g>
        )}

        {/* Eje X (horas) */}
        {hours.map((h, i) => (everyOther && i % 2 !== 0 && i !== n - 1 ? null : (
          <text key={h} x={X(i)} y={H - 9} textAnchor="middle" fontSize={10.5} fill="#A8A29E" fontFamily="var(--mono,monospace)">{hLabel(h)}</text>
        )))}

        {/* Área degradada bajo cada serie */}
        {SERIES.map((s) => (
          <path key={`a-${s.k}`} d={stepArea(data[s.k as "delivery" | "retiro" | "motoristas"])} fill={`url(#tph-grad-${s.k})`} stroke="none" />
        ))}

        {/* Series (escalón) */}
        {SERIES.map((s) => (
          <path key={s.k} d={stepPath(data[s.k as "delivery" | "retiro" | "motoristas"])} fill="none" stroke={s.color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" filter="url(#tph-shadow)" />
        ))}

        {/* Puntos en los vértices (inicio de cada bloque) */}
        {SERIES.map((s) => runs(data[s.k as "delivery" | "retiro" | "motoristas"]).map((r) => (
          <circle key={`${s.k}-p-${r.s}`} cx={X(r.s)} cy={Y(r.v)} r={3} fill="#fff" stroke={s.color} strokeWidth={2} />
        )))}

        {/* Valor (min) rotulado sobre cada bloque. Motoristas (suele ir más abajo) se
            rotula BAJO su línea cuando hay espacio, para no chocar con las otras series. */}
        {SERIES.map((s) => runs(data[s.k as "delivery" | "retiro" | "motoristas"]).map((r) => {
          const cx = (X(r.s) + X(r.e)) / 2;
          const txt = `${r.v}`;
          const w = txt.length * 7 + 12;
          const below = s.k === "motoristas" && Y(r.v) + 16 < baseY - 2;
          const cy = below ? Y(r.v) + 15 : Y(r.v) - 13;
          return (
            <g key={`${s.k}-lbl-${r.s}`}>
              <rect x={cx - w / 2} y={cy - 9} width={w} height={16} rx={8} fill="#fff" stroke={s.color} strokeWidth={1} opacity={0.96} />
              <text x={cx} y={cy + 3} textAnchor="middle" fontSize={10.5} fontWeight={800} fill={s.color}>{txt}</text>
            </g>
          );
        }))}
      </svg>

      {!d.hasLog && (
        <p style={{ color: "var(--ink3,#8a857c)", fontSize: 12, textAlign: "center", margin: "8px 0 0" }}>
          Aún no hay cambios registrados: la línea muestra el valor actual. En cuanto ajustes un tiempo, verás cómo varió durante el día.
        </p>
      )}
    </div>
  );
}

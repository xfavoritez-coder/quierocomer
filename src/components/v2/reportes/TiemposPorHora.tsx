"use client";
// Gráfico "por hora" de los tiempos que el local muestra a sus clientes: Delivery, Retiro y
// el tiempo para solicitar Motoristas. Datos del endpoint /tiempos-historial (derivados del
// log que se registra SOLO al cambiar el valor → sin polling). Línea de tiempo: una fila por
// serie, con un tramo por cada valor (p.ej. «60 min» de 12:00 a 15:00), en HTML para que no se
// agrande con el ancho de la caja. El eje X cubre el horario de atención del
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

  if (d === null) return <div style={{ height: Math.min(alto, 170), borderRadius: 14, background: "linear-gradient(90deg,#F5F3EE,#EFEDE8,#F5F3EE)", backgroundSize: "200% 100%", animation: "tph 1.2s infinite" }}><style>{"@keyframes tph{to{background-position:-200% 0}}"}</style></div>;
  if (d === "err") return <p style={{ color: "var(--ink3,#8a857c)", fontSize: 13.5, textAlign: "center", padding: 28 }}>No pudimos cargar el historial de tiempos.</p>;

  const hours = d.hours;
  const n = hours.length;
  const data = { delivery: fill(d.delivery), retiro: fill(d.retiro), motoristas: fill(d.motoristas) };
  const nowIdx = nowHour != null ? hours.indexOf(nowHour) : -1;
  // Cada hora es una casilla: el tramo [s..e] ocupa (e - s + 1) casillas. Todo en HTML con %,
  // así no se agranda ni se deforma con el ancho de la caja.
  const pct = (k: number) => `${(k / Math.max(n, 1)) * 100}%`;
  const cada = n > 12 ? 3 : n > 7 ? 2 : 1;
  const finH = (e: number) => hLabel(e + 1 < n ? hours[e + 1] : (hours[e] + 1) % 24);

  return (
    <div className="tph">
      <style>{`
        .tph{padding:6px 18px 4px}
        .tph-row{display:grid;grid-template-columns:150px 1fr;gap:12px;align-items:center;margin-bottom:10px}
        .tph-lb{display:flex;flex-direction:column;gap:1px;font-size:12.5px;font-weight:600;color:var(--ink2,#57534e)}
        .tph-lb span{display:inline-flex;align-items:center;gap:7px}
        .tph-lb i{width:10px;height:10px;border-radius:3px;flex-shrink:0}
        .tph-lb small{font-size:11.5px;font-weight:500;color:var(--ink3,#8a857c);padding-left:17px}
        .tph-tr{position:relative;height:38px;border-radius:10px;background:#F5F3EE}
        .tph-sg{position:absolute;top:0;bottom:0;display:flex;align-items:center;justify-content:center;border-radius:10px;font-size:13px;font-weight:700;color:#57534E;white-space:nowrap;overflow:hidden;box-shadow:inset 0 0 0 2px #fff}
        .tph-sg b{font-weight:800}
        .tph-now{position:absolute;top:-6px;bottom:-6px;width:0;border-left:2px dashed #A8A29E;pointer-events:none}
        .tph-ax{position:relative;height:18px;margin-left:162px;font-size:11px;color:#A8A29E;font-variant-numeric:tabular-nums}
        .tph-ax span{position:absolute;transform:translateX(-50%)}
        .tph-ax span:first-child{transform:none}
        .tph-ax em{position:absolute;transform:translateX(-50%);font-style:normal;font-weight:800;color:#57534E;letter-spacing:.3px;top:-2px;font-size:10px}
        @media (max-width:640px){.tph-row{grid-template-columns:1fr;gap:6px}.tph-ax{margin-left:0}}
      `}</style>
      {SERIES.map((s) => {
        const ys = data[s.k as "delivery" | "retiro" | "motoristas"];
        const rs = runs(ys);
        const cur = d.current[s.cur as "d" | "r" | "m"];
        const cambios = Math.max(0, rs.length - 1);
        return (
          <div key={s.k} className="tph-row">
            <div className="tph-lb">
              <span><i style={{ background: s.color }} />{s.label}</span>
              <small>{cur != null ? `ahora ${cur} min` : "sin dato"}{cambios ? ` · ${cambios} ${cambios === 1 ? "cambio" : "cambios"}` : ""}</small>
            </div>
            <div className="tph-tr">
              {rs.map((r, idx) => (
                <div key={r.s} className="tph-sg" title={`${s.label}: ${r.v} min de ${hLabel(hours[r.s])} a ${finH(r.e)}`}
                  style={{ left: pct(r.s), width: pct(r.e - r.s + 1), background: `${s.color}${idx % 2 ? "33" : "24"}` }}>
                  <span><b>{r.v}</b>{(r.e - r.s + 1) / Math.max(n, 1) > 0.12 ? " min" : ""}</span>
                </div>
              ))}
              {nowIdx >= 0 && <div className="tph-now" style={{ left: pct(nowIdx + 0.5) }} />}
            </div>
          </div>
        );
      })}
      <div className="tph-ax">
        {hours.map((h, i) => (i % cada === 0 ? <span key={h} style={{ left: pct(i) }}>{hLabel(h)}</span> : null))}
        {nowIdx >= 0 && <em style={{ left: pct(nowIdx + 0.5), top: 14 }}>AHORA</em>}
      </div>

      {!d.hasLog && (
        <p style={{ color: "var(--ink3,#8a857c)", fontSize: 12, textAlign: "center", margin: "8px 0 0" }}>
          Aún no hay cambios registrados: cada fila muestra el valor actual. En cuanto ajustes un tiempo, verás cómo varió durante el día.
        </p>
      )}
    </div>
  );
}

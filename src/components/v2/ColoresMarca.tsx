"use client";
// Selector de color + modo claro/oscuro (dic 2026). Lo usan la Página de links (su propio diseño) y
// Menú digital › Diseño (el de la carta QR y la tarjeta de loyalty). Antes vivía en Configuración › Mi restaurante.
import { useEffect, useState } from "react";

export const COLORES_MARCA: { value: string | null; label: string; color: string }[] = [
  { value: null, label: "Ámbar", color: "#F4A623" }, { value: "#ef4444", label: "Rojo", color: "#ef4444" },
  { value: "#22c55e", label: "Verde", color: "#22c55e" }, { value: "#3b82f6", label: "Azul", color: "#3b82f6" },
  { value: "#a855f7", label: "Morado", color: "#a855f7" }, { value: "#ec4899", label: "Rosa", color: "#ec4899" },
];

export function ColoresMarca({ color, modo, onColor, onModo, labelColor = "Color", labelModo = "Modo", hint }: {
  color: string | null; modo: "LIGHT" | "DARK";
  onColor: (c: string | null) => void; onModo: (m: "LIGHT" | "DARK") => void;
  labelColor?: string; labelModo?: string; hint?: string;
}) {
  const c = (color || "#F4A623").toLowerCase();
  const es = (o: { color: string }) => o.color.toLowerCase() === c;
  const propio = !COLORES_MARCA.some(es);
  const [otro, setOtro] = useState(propio ? color! : "#F4A623");
  useEffect(() => { if (propio) setOtro(color!); }, [color, propio]);
  return (
    <div className="cm">
      <div><div className="cm-l">{labelColor}</div>
        <div className="cm-cols">
          {COLORES_MARCA.map((o) => (
            <button key={o.label} type="button" title={o.label} className={`cm-dot${es(o) ? " is-on" : ""}`} style={{ background: o.color }} onClick={() => onColor(o.value)} />
          ))}
          <label className={`cm-dot cm-cus${propio ? " is-on" : ""}`} style={propio ? { background: otro } : undefined} title="Otro color">
            <input type="color" value={otro} onChange={(e) => setOtro(e.target.value)} onBlur={() => onColor(otro)} />
          </label>
        </div>
        {hint && <small className="cm-h">{hint}</small>}
      </div>
      <div><div className="cm-l">{labelModo}</div>
        <div className="cm-seg">{([["LIGHT", "Claro"], ["DARK", "Oscuro"]] as const).map(([v, l]) => (
          <button key={v} type="button" className={modo === v ? "is-on" : ""} onClick={() => onModo(v)}>{l}</button>
        ))}</div>
      </div>
      <style>{`
        .cm{display:grid;gap:16px}
        .cm-l{font-size:13.5px;font-weight:600;color:var(--ink,#57534E);margin-bottom:8px}
        .cm-h{display:block;margin-top:8px;font-size:12.5px;color:var(--ink3,#8A847D)}
        .cm-cols{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
        .cm .cm-dot{position:relative;flex:none;display:block;width:32px;height:32px;margin:0;padding:0;border-radius:50%;border:0;box-shadow:inset 0 0 0 1px rgba(0,0,0,.08);cursor:pointer;box-sizing:border-box}
        .cm .cm-dot.is-on{box-shadow:0 0 0 2px #fff,0 0 0 4px #57534E}
        .cm .cm-cus{background-image:conic-gradient(from 0deg,#ef4444,#f59e0b,#22c55e,#3b82f6,#a855f7,#ec4899,#ef4444);overflow:hidden}
        .cm .cm-cus.is-on{background-image:none}
        .cm-cus input{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%;border:0;padding:0;margin:0}
        .cm-seg{display:inline-flex;gap:2px;padding:3px;border-radius:10px;background:#F0EEEB}
        .cm .cm-seg button{margin:0;padding:7px 14px;border-radius:8px;border:0;background:none;box-shadow:none;font:inherit;font-size:13.5px;font-weight:600;color:#78716C;cursor:pointer}
        .cm .cm-seg button.is-on{background:#fff;color:#57534E;box-shadow:0 1px 2px rgba(0,0,0,.08)}
      `}</style>
    </div>
  );
}

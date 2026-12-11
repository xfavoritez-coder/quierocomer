"use client";
// Código de 6 dígitos en 6 casillas (login de la tienda, dueño dic 2026). Es UN solo input invisible encima de las
// casillas: así funciona igual pegar el código, el autocompletar del celular (one-time-code) y borrar. Al completar
// los 6 dígitos entra solo (onCompleto).
import { useRef, useState } from "react";

export default function CodigoCasillas({ value, onChange, onCompleto, color, autoFocus = true, oscuro = false }: {
  value: string; onChange: (v: string) => void; onCompleto?: (v: string) => void; color: string; autoFocus?: boolean; oscuro?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [foco, setFoco] = useState(false);
  const activo = Math.min(value.length, 5);
  return (
    <div className="relative w-full" onClick={() => ref.current?.focus()}>
      <div className="grid grid-cols-6 gap-2" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => {
          const on = foco && i === activo;
          return (
            <span key={i} className="h-12 rounded-xl flex items-center justify-center text-[20px] font-extrabold transition-colors"
              style={{
                border: `1.5px solid ${on ? color : value[i] ? (oscuro ? "rgba(255,255,255,.35)" : "#D6D3D1") : (oscuro ? "rgba(255,255,255,.15)" : "#E7E5E4")}`,
                background: oscuro ? "rgba(255,255,255,.05)" : "#fff", color: oscuro ? "#fff" : "#292524",
                boxShadow: on ? `0 0 0 3px ${color}22` : "none",
              }}>
              {value[i] || (on ? <span className="w-[2px] h-5 animate-pulse" style={{ background: color }} /> : "")}
            </span>
          );
        })}
      </div>
      <input
        ref={ref} value={value} autoFocus={autoFocus} inputMode="numeric" autoComplete="one-time-code" maxLength={6}
        aria-label="Código de 6 dígitos"
        onFocus={() => setFoco(true)} onBlur={() => setFoco(false)}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, "").slice(0, 6);
          onChange(v);
          if (v.length === 6 && value.length !== 6) onCompleto?.(v);
        }}
        className="absolute inset-0 w-full h-full opacity-0 cursor-text"
        style={{ fontSize: 16, caretColor: "transparent" }}
      />
    </div>
  );
}

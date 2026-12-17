"use client";
// «Mis gustos» de /demo (dueño, dic 2026): un cuestionario corto tipo Pinterest para armar el inicio de cada persona.
//  1. ¿Qué te gusta comer? Fotos de comidas reales de QuieroComer; elige 3 o más.
//  2. ¿Cómo te gusta? Lo dulce y lo picante.
//  3. ¿Cómo comes? Como de todo, vegetariano o vegano.
// Se guarda en el navegador y, si inició sesión, en su cuenta (lo maneja MarketplaceDemo). Se puede cambiar cuando
// quiera desde «Mis gustos» (menú y cuenta).
import { useState } from "react";
import type { Dieta, Gustos, Nivel } from "@/lib/marketplace/gustos";

export type OpcionGusto = { k: string; n: string; im: string };

const MIN = 3;
const DULCE: [Nivel, string][] = [[0, "Poco"], [1, "Normal"], [2, "Me encanta"]];
const PICANTE: [Nivel, string][] = [[0, "Nada"], [1, "Un poco"], [2, "Mucho"]];
const DIETAS: [Dieta, string, string][] = [
  ["todo", "Como de todo", "Carnes, pescados y todo lo demás"],
  ["vegetariano", "Vegetariano", "Sin carnes ni pescados"],
  ["vegano", "Vegano", "Nada de origen animal"],
];

const Check = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
);

export default function GustosDemo({ opciones, inicial, onListo, onOmitir }: {
  opciones: OpcionGusto[];
  inicial: Gustos | null;
  onListo: (g: Gustos) => void;
  /** Solo la primera vez (sin gustos guardados): «Ahora no». */
  onOmitir?: () => void;
}) {
  const [paso, setPaso] = useState(0);
  const [tipos, setTipos] = useState<string[]>(() => (inicial?.tipos || []).filter((k) => opciones.some((o) => o.k === k)));
  const [dulce, setDulce] = useState<Nivel>(inicial?.dulce ?? 1);
  const [picante, setPicante] = useState<Nivel>(inicial?.picante ?? 1);
  const [dieta, setDieta] = useState<Dieta>(inicial?.dieta ?? "todo");
  const tog = (k: string) => setTipos((t) => (t.includes(k) ? t.filter((x) => x !== k) : [...t, k]));
  const listo = () => onListo({ v: 1, tipos, platos: [], dulce, picante, dieta, t: Date.now() });
  const falta = Math.max(0, MIN - tipos.length);

  return (
    <div className="gu">
      <div className="gu-pg" aria-hidden="true">{[0, 1, 2].map((i) => <span key={i} className={i <= paso ? "on" : ""} />)}</div>
      {paso === 0 ? (
        <>
          <h2>¿Qué te gusta comer?</h2>
          <p>Elige {MIN} o más y armamos tu inicio con lo que te gusta.</p>
          <div className="gu-gr">
            {opciones.map((o) => {
              const on = tipos.includes(o.k);
              return (
                <button type="button" key={o.k} className={`gu-op${on ? " on" : ""}`} aria-pressed={on} onClick={() => tog(o.k)}>
                  <img src={o.im} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
                  <span className="gu-n">{o.n}</span>
                  {on ? <span className="gu-ck"><Check /></span> : null}
                </button>
              );
            })}
          </div>
        </>
      ) : paso === 1 ? (
        <>
          <h2>¿Cómo te gusta?</h2>
          <p>Así te mostramos más de lo que disfrutas y menos de lo que no.</p>
          <h3>Lo dulce</h3>
          <div className="gu-sg" role="radiogroup" aria-label="Lo dulce">
            {DULCE.map(([v, t]) => <button type="button" key={v} role="radio" aria-checked={dulce === v} className={dulce === v ? "on" : ""} onClick={() => setDulce(v)}>{t}</button>)}
          </div>
          <h3>Lo picante</h3>
          <div className="gu-sg" role="radiogroup" aria-label="Lo picante">
            {PICANTE.map(([v, t]) => <button type="button" key={v} role="radio" aria-checked={picante === v} className={picante === v ? "on" : ""} onClick={() => setPicante(v)}>{t}</button>)}
          </div>
        </>
      ) : (
        <>
          <h2>¿Cómo comes?</h2>
          <p>Si eres vegetariano o vegano, te mostramos primero lo que puedes comer.</p>
          <div className="gu-dt" role="radiogroup" aria-label="Cómo comes">
            {DIETAS.map(([v, t, s]) => (
              <button type="button" key={v} role="radio" aria-checked={dieta === v} className={dieta === v ? "on" : ""} onClick={() => setDieta(v)}>
                <span><b>{t}</b><small>{s}</small></span>
                <i aria-hidden="true">{dieta === v ? <Check /> : null}</i>
              </button>
            ))}
          </div>
        </>
      )}
      <div className="gu-ft">
        {paso > 0 ? <button type="button" className="gh" onClick={() => setPaso((p) => p - 1)}>Atrás</button>
          : onOmitir ? <button type="button" className="gh" onClick={onOmitir}>Ahora no</button> : <span />}
        {paso < 2 ? (
          <button type="button" className="btn" disabled={paso === 0 && falta > 0} onClick={() => setPaso((p) => p + 1)}>
            {paso === 0 && falta > 0 ? `Elige ${falta} más` : "Siguiente"}
          </button>
        ) : <button type="button" className="btn" onClick={listo}>Listo</button>}
      </div>
    </div>
  );
}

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
const DIETAS: [Dieta, string][] = [
  ["todo", "Como de todo"],
  ["vegetariano", "Vegetariano"],
  ["vegano", "Vegano"],
];

const Check = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>
);
// Ícono de cada forma de comer (sin emojis): cubiertos, hoja y brote.
const IcoDieta = ({ v }: { v: Dieta }) => {
  const p = v === "todo" ? <><path d="m16 2-2.3 2.3a3 3 0 0 0 0 4.2l1.8 1.8a3 3 0 0 0 4.2 0L22 8" /><path d="M15 15 3.3 3.3a4.2 4.2 0 0 0 0 6l7.3 7.3c.7.7 2 .7 2.8 0L15 15Zm0 0 7 7" /><path d="m2.1 21.8 6.4-6.3" /><path d="m19 5-7 7" /></>
    : v === "vegetariano" ? <><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" /><path d="M2 21c0-3 1.85-5.36 5.08-6" /></>
    : <><path d="M7 20h10" /><path d="M10 20c5.5-2.5.8-6.4 3-10" /><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8Z" /><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2Z" /></>;
  return <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p}</svg>;
};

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
            {DIETAS.map(([v, t]) => (
              <button type="button" key={v} role="radio" aria-checked={dieta === v} className={dieta === v ? "on" : ""} onClick={() => setDieta(v)}>
                <span className="gu-dic" aria-hidden="true"><IcoDieta v={v} /></span>
                <b>{t}</b>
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

"use client";
// Calculadora de /ventas: el vendedor arma con el cliente su combinación (producto + plan, módulos, mensual o anual)
// y ve el total final neto y con IVA. Mismo catálogo y misma cuenta que quierocomer.com/precios y Mi suscripción.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { IVA, MODULOS_CAT, PAGOS_UNICOS, PRODUCTOS_CAT, calcular, modulo, type ProductoId, type Seleccion } from "@/lib/precios/catalogo";
import { clp, paramsDeSeleccion } from "@/lib/ventas/cotizacion";

const IC: Record<ProductoId | "cart", React.ReactNode> = {
  pos: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z" /><path d="M9 8h6M9 12h6M9 16h3" /></svg>,
  tienda: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8h12l-1 12H7z" /><path d="M9 8a3 3 0 0 1 6 0" /></svg>,
  carta: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" /></svg>,
  loyalty: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M5 12v8h14v-8M12 8v12M12 8S10 3 7.5 4.5 9 8 12 8zM12 8s2-5 4.5-3.5S15 8 12 8z" /></svg>,
  cart: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M2.5 3.5h3l2.4 11.2a2 2 0 0 0 2 1.6h7.6a2 2 0 0 0 1.9-1.5L21 8H6.3" /></svg>,
};

const PRESETS: [string, Seleccion["planes"]][] = [
  ["Local + online", { pos: "basico", tienda: "tienda-pequeno" }],
  ["POS Avanzado + Tienda 500", { pos: "avanzado", tienda: "tienda-crecer" }],
  ["Los cuatro", { pos: "basico", tienda: "tienda-pequeno", carta: "carta-inteligente", loyalty: "loyalty" }],
  ["Todo de todo", { pos: "premium", tienda: "tienda-alto", carta: "carta-inteligente", loyalty: "loyalty" }],
];

export default function Calculadora({ inicial }: { inicial: Seleccion }) {
  const [sel, setSel] = useState<Seleccion>(inicial);
  const c = useMemo(() => calcular(sel), [sel]);
  const qs = paramsDeSeleccion(sel);

  // Cada combinación con su URL (sin recargar ni ensuciar el historial).
  useEffect(() => {
    const url = `/ventas/calculadora${qs ? `?${qs}` : ""}${window.location.hash}`;
    if (url !== window.location.pathname + window.location.search + window.location.hash) window.history.replaceState(window.history.state, "", url);
  }, [qs]);

  const elegirPlan = (k: ProductoId, id: string) => setSel((s) => {
    const planes = { ...s.planes };
    if (planes[k] === id) delete planes[k]; else planes[k] = id;
    return { ...s, planes };
  });
  const toggleMod = (id: string) => setSel((s) => ({ ...s, modulos: s.modulos.includes(id) ? s.modulos.filter((x) => x !== id) : [...s.modulos, id] }));
  const setAnual = (anual: boolean) => setSel((s) => ({ ...s, anual }));
  const preset = (planes: Seleccion["planes"]) => setSel((s) => ({ ...s, planes: { ...planes }, modulos: [] }));
  const limpiar = () => setSel({ planes: {}, modulos: [], anual: sel.anual });

  const count = c.lineas.length + c.mods.length + (c.yrB ? 1 : 0);
  const antes = c.ahorro > 0 ? c.total + c.ahorro : 0;
  const conIva = (sel.anual ? c.total * 12 + c.yr : c.total) * (1 + IVA);
  const ivaMonto = (sel.anual ? c.total * 12 + c.yr : c.total) * IVA;
  const conPagado = c.lineas.filter((l) => l.p > 0).length;

  return (
    <div className="vx vc">
      <header className="vc-hd">
        <div>
          <h1>Calculadora</h1>
          <p>Arma con el cliente su plan: elige producto y nivel, suma módulos y mira el total al tiro. Juntando productos: 2 → −10%, 3 → −15%, los 4 → −20%. Pagando el año, −20% más.</p>
        </div>
        <div className="vc-presets">
          <span>Ejemplos:</span>
          {PRESETS.map(([n, p]) => <button key={n} type="button" className="vc-chip" onClick={() => preset(p)}>{n}</button>)}
          {count > 0 && <button type="button" className="vc-chip ghost" onClick={limpiar}>Limpiar</button>}
        </div>
      </header>

      <div className="vc-layout">
        <div>
          {PRODUCTOS_CAT.map((pr) => (
            <section key={pr.k} className="vc-prod" aria-labelledby={`vc-h-${pr.k}`}>
              <div className="vc-ph">
                <span className="vc-pi" aria-hidden="true">{IC[pr.k]}</span>
                <div><h2 id={`vc-h-${pr.k}`}>{pr.n}</h2><p>{pr.d}</p></div>
                {sel.planes[pr.k] && <button type="button" className="vc-none" onClick={() => elegirPlan(pr.k, sel.planes[pr.k]!)}>Quitar</button>}
              </div>
              <div className="vc-plans" style={{ "--n": pr.planes.length } as React.CSSProperties}>
                {pr.planes.map((pl, ix) => {
                  const nuevos = pl.inc.filter((i) => !(pr.planes[ix - 1]?.inc || []).includes(i));
                  const on = sel.planes[pr.k] === pl.id;
                  const ah = pl.ref ? pl.ref - pl.p : 0;
                  return (
                    <button key={pl.id} type="button" className="vc-plan" aria-pressed={on} onClick={() => elegirPlan(pr.k, pl.id)}>
                      <span className="vc-sel" aria-hidden="true" />
                      <span className="vc-pt"><b>{pl.n}</b>{pl.tag && <span className={`vc-tag${pl.suave ? " s" : ""}`}>{pl.tag}</span>}</span>
                      <span className="vc-for">{pl.para}</span>
                      <span className="vc-pr">{clp(pl.p)}{pl.p > 0 && <small> /mes</small>}</span>
                      <span className="vc-ref">{ah > 0 && <><s>{clp(pl.ref)}</s><em>ahorras {clp(ah)}</em></>}</span>
                      <ul className="vc-feat">
                        {pl.f.map((t) => <li key={t}>{t}</li>)}
                        {nuevos.map((i) => <li key={i} className="x">{modulo(i)!.n}</li>)}
                      </ul>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}

          <section className="vc-extras" aria-labelledby="vc-h-ex">
            <h2 id="vc-h-ex">Módulos adicionales</h2>
            <p>Toca un módulo para sumarlo o quitarlo. Los que ya vienen en el plan aparecen con check.</p>
            <div className="vc-eg">
              {MODULOS_CAT.map((m) => {
                const inc = c.incluidos.has(m.id);
                const on = inc || sel.modulos.includes(m.id);
                return (
                  <button key={m.id} type="button" className={`vc-ex${inc ? " inc" : ""}`} aria-pressed={on} aria-disabled={inc || undefined} onClick={() => !inc && toggleMod(m.id)}>
                    {inc ? <span className="vc-ck" aria-hidden="true" /> : <span className="vc-sw" aria-hidden="true" />}
                    <span className="vc-p">
                      {inc ? <span className="i"><s>{clp(m.p)}</s> Incluido</span>
                        : m.anual ? (sel.anual ? <span className="g"><s>{clp(m.p)}</s> Gratis</span> : <>{clp(m.p)}<small> /año</small></>)
                        : <>{clp(m.p)}<small> /mes</small></>}
                    </span>
                    <span className="vc-t">
                      <b>{m.n}</b><span>{m.w}</span>
                      {m.anual && !inc && <em className={`vc-fr${sel.anual ? " on" : ""}`}>{sel.anual ? "✓ Gratis con el pago anual" : "Gratis pagando el año"}</em>}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="vc-once"><span>Pagos únicos o por uso:</span>{PAGOS_UNICOS.map(([n, v]) => <span key={n}><b>{n}</b> {v}</span>)}</div>
          </section>
        </div>

        <aside className="vc-aside" id="cuenta">
          <div className="vc-bill">
            <div className="vc-bt">
              <h3>La cuenta</h3>
              <p>Se actualiza con lo que elijas.</p>
              <div className="vc-per" role="group" aria-label="Forma de pago">
                <button type="button" className={sel.anual ? "" : "on"} aria-pressed={!sel.anual} onClick={() => setAnual(false)}>Mensual</button>
                <button type="button" className={sel.anual ? "on" : ""} aria-pressed={sel.anual} onClick={() => setAnual(true)}>Anual <em>−20%</em></button>
              </div>
            </div>
            <div className="vc-lines">
              {c.lineas.length ? c.lineas.map((l) => (
                <div key={l.k} className="vc-ln"><span>{l.n}{l.s && <small>{l.s}</small>}</span><span>{clp(l.p)}</span></div>
              )) : <p className="vc-empty">Aún no eliges ningún plan.</p>}
              {c.mods.map((m) => <div key={m.id} className="vc-ln"><span>Módulo · {m.n}</span><span>{clp(m.p)}</span></div>)}
              {c.yrB > 0 && (sel.anual
                ? <div className="vc-ln"><span>Módulo · Dominio .cl propio<small>Gratis por pagar el año</small></span><span className="gr"><s>{clp(c.yrB)}</s> Gratis</span></div>
                : <div className="vc-ln"><span>Módulo · Dominio .cl propio<small>Se cobra una vez al año · <em className="hint">gratis si paga anual</em></small></span><span>{clp(c.yr)}<small>al año</small></span></div>)}
              {(c.pct > 0 || c.anu > 0) && <div className="vc-ln sub"><span>Subtotal{c.yr ? " mensual" : ""}</span><span>{clp(c.sumP + c.sumE)}</span></div>}
              {c.pct > 0 && <div className="vc-ln dc"><span>Descuento por {c.n} productos ({c.pct}%)</span><span>−{clp(c.desc)}</span></div>}
              {c.anu > 0 && <div className="vc-ln dc"><span>Pago anual · 20% de descuento</span><span>−{clp(c.anu * 12)}<small>al año</small></span></div>}
              {!c.pct && conPagado === 1 && <p className="vc-empty">Suma otro producto y obtiene 10% de descuento.</p>}
            </div>
            <div className="vc-tot">
              <div className="t1">
                <span className="lb">{sel.anual ? "Equivale al mes" : "Paga al mes"}</span>
                {antes > 0 && <span className="was"><s>{clp(antes)}</s><b>−{Math.round((c.ahorro / antes) * 100)}%</b></span>}
              </div>
              <div className="t2"><span className="big">{clp(c.total)}</span><span className="neto">neto<br />+ IVA</span></div>
              <div className="cv">
                <span className="cl"><b>{sel.anual ? "Total con IVA · pago anual" : "Total con IVA · al mes"}</b><small>Incluye {clp(ivaMonto)} de IVA (19%){sel.anual && c.yr ? " · con dominio" : ""}</small></span>
                <span className="cm">{clp(conIva)}</span>
              </div>
              {c.yr > 0 && !sel.anual && <div className="yr"><span>Dominio .cl · una vez al año, con IVA</span><b>{clp(c.yr * (1 + IVA))}</b></div>}
              {c.ahorro > 0 && <div className="yr"><span>Ahorro frente a contratar todo por separado</span><b>{clp(c.ahorro)} al mes</b></div>}
              <Link href={`/ventas/nuevo${qs ? `?${qs}` : ""}`} className="vc-go" aria-disabled={!count} onClick={(e) => { if (!count) e.preventDefault(); }}>
                Seguir con este cliente
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </Link>
              <p className="seg">7 días gratis · sin permanencia · precios + IVA</p>
            </div>
          </div>
        </aside>
      </div>

      {/* Celular: barra fija con el total; lleva a la cuenta completa (#cuenta). */}
      <a href="#cuenta" className="vc-mbar">
        <span className="mi" aria-hidden="true">{IC.cart}<i>{count}</i></span>
        <span className="mt"><b>{clp(c.total)} <small>/mes + IVA{sel.anual ? " · anual" : ""}</small></b><span>{clp(conIva)} con IVA{sel.anual ? " al año" : ""}</span></span>
        <span className="go">Ver cuenta</span>
      </a>
    </div>
  );
}

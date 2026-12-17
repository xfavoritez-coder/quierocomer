"use client";
// Calculadora de /ventas: el vendedor arma con el cliente su combinación (producto + plan, módulos, mensual o anual)
// y ve el total final neto y con IVA. Mismo catálogo y misma cuenta que quierocomer.com/precios y Mi suscripción.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePrecios } from "@/lib/precios/usePrecios";
import { dctoMulti, detalleModulo, IVA, minimoMulti, MODULOS_CAT, pagosUnicos, PRODUCTOS_CAT, TRAMOS_MULTI, calcular, modulo, type ProductoId, type Seleccion } from "@/lib/precios/catalogo";
import { clp, paramsDeSeleccion } from "@/lib/ventas/cotizacion";

const IC: Record<ProductoId, React.ReactNode> = {
  pos: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z" /><path d="M9 8h6M9 12h6M9 16h3" /></svg>,
  tienda: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 8h12l-1 12H7z" /><path d="M9 8a3 3 0 0 1 6 0" /></svg>,
  carta: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" /></svg>,
  loyalty: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M5 12v8h14v-8M12 8v12M12 8S10 3 7.5 4.5 9 8 12 8zM12 8s2-5 4.5-3.5S15 8 12 8z" /></svg>,
};


type Vendedor = { name: string; email: string } | null;

/** Número de la propuesta: mes, día y hora (sirve para nombrarla al conversar con el cliente). */
function numeroPropuesta(): string {
  const d = new Date(), z = (n: number) => String(n).padStart(2, "0");
  return `${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`;
}
/** Qué trae cada plan, para la propuesta en PDF: lo del plan + los módulos que incluye. */
function descLinea(k: ProductoId, planId: string | undefined, inc: string[]): string {
  const pl = PRODUCTOS_CAT.find((p) => p.k === k)?.planes.find((x) => x.id === planId);
  return [...(pl?.f || []), ...inc].join(" · ");
}

export default function Calculadora({ inicial, vendedor = null }: { inicial: Seleccion; vendedor?: Vendedor }) {
  const [sel, setSel] = useState<Seleccion>(inicial);
  const vp = usePrecios(); // precios de /admin/planes
  const c = useMemo(() => { void vp; return calcular(sel); }, [sel, vp]);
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
  const limpiar = () => setSel({ planes: {}, modulos: [], anual: sel.anual });

  const count = c.lineas.length + c.mods.length + (c.yrB ? 1 : 0);
  // Multisucursal (dueño, dic 2026): misma regla que el cobro (lib/billing/multisucursal.ts). Se gana con el pago
  // mensual, cuando cada sucursal paga al menos el mínimo de /admin/planes; el % sale de los tramos de /admin/planes.
  const [suc, setSuc] = useState(1);
  const minimo = minimoMulti();
  const califica = !sel.anual && suc >= 2 && c.mes >= minimo;
  const pctM = califica ? dctoMulti(suc) : 0;
  const mm = Math.round((c.mes * pctM) / 100); // descuento por sucursal
  const porLocal = c.total - mm;
  const totalMes = porLocal * suc; // lo que paga al mes por todas (en anual: equivalente al mes)
  const antes = c.ahorro > 0 || mm > 0 ? (c.total + c.ahorro) * suc : 0;
  const ahorroTot = antes ? antes - totalMes : 0;
  const base = sel.anual ? totalMes * 12 + c.yr * suc : totalMes;
  const conIva = base * (1 + IVA);
  const ivaMonto = base * IVA;
  const conPagado = c.lineas.filter((l) => l.p > 0).length;

  // Celular (dueño, dic 2026): la cuenta vive en una barra fija abajo con el total; la flecha la abre como hoja.
  const [hoja, setHoja] = useState(false);
  useEffect(() => {
    if (!hoja) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setHoja(false); };
    window.addEventListener("keydown", esc);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", esc); };
  }, [hoja]);
  // Propuesta en PDF: hoja tamaño carta que se imprime con «Guardar como PDF» del navegador.
  const [pdf, setPdf] = useState(false);
  const [local, setLocal] = useState("");
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);
  const descargarPdf = () => {
    setPdf(false); setHoja(false);
    const t = document.title;
    document.title = `Propuesta QuieroComer${local.trim() ? ` · ${local.trim()}` : ""}`;
    setTimeout(() => { window.print(); document.title = t; }, 60);
  };

  return (
    <div className="vx vc">
      <header className="vc-hd" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <h1>Calculadora</h1>
        {count > 0 && <button type="button" className="vc-chip ghost" onClick={limpiar}>Limpiar</button>}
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
                      <b>{m.n}</b><span>{detalleModulo(m)}</span>
                      {m.anual && !inc && <em className={`vc-fr${sel.anual ? " on" : ""}`}>{sel.anual ? "✓ Gratis con el pago anual" : "Gratis pagando el año"}</em>}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="vc-once"><span>Pagos únicos o por uso:</span>{pagosUnicos().map(([n, v]) => <span key={n}><b>{n}</b> {v}</span>)}</div>
          </section>
        </div>

        <aside className={`vc-aside${hoja ? " on" : ""}`} id="cuenta">
          <button type="button" className="vc-mb" aria-expanded={hoja} aria-controls="vc-bill" onClick={() => setHoja((v) => !v)}>
            <span className="mt">
              <small>{sel.anual ? "Equivale al mes" : "Paga al mes"}{suc > 1 ? ` · ${suc} sucursales` : ""}</small>
              <b>{clp(totalMes)} <em>neto</em></b>
              <span>{clp(conIva)} con IVA{sel.anual ? " · pago anual" : ""}</span>
            </span>
            <span className="ar" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M6 15l6-6 6 6" /></svg></span>
            <span className="sr">{hoja ? "Cerrar la cuenta" : "Ver la cuenta completa"}</span>
          </button>
          <div className="vc-bill" id="vc-bill">
            <div className="vc-bt">
              <h3>La cuenta</h3>
              <p>Se actualiza con lo que elijas.</p>
              <div className="vc-per" role="group" aria-label="Forma de pago">
                <button type="button" className={sel.anual ? "" : "on"} aria-pressed={!sel.anual} onClick={() => setAnual(false)}>Mensual</button>
                <button type="button" className={sel.anual ? "on" : ""} aria-pressed={sel.anual} onClick={() => setAnual(true)}>Anual <em>−20%</em></button>
              </div>
              <div className="vc-suc">
                <span><b>Sucursales</b><small>{TRAMOS_MULTI.map(([d, h, p]) => `${h == null ? `${d}+` : d === h ? d : `${d}-${h}`}: −${p}%`).join(" · ")}</small></span>
                <span className="st">
                  <button type="button" aria-label="Una sucursal menos" disabled={suc <= 1} onClick={() => setSuc((n) => Math.max(1, n - 1))}>−</button>
                  <b>{suc}</b>
                  <button type="button" aria-label="Una sucursal más" onClick={() => setSuc((n) => Math.min(50, n + 1))}>+</button>
                </span>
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
              {suc > 1 && <>
                <div className="vc-ln sub"><span>Por sucursal{sel.anual ? " (equivale al mes)" : ""}</span><span>{clp(c.total)}</span></div>
                {pctM > 0 && <div className="vc-ln dc"><span>Descuento multisucursal · {suc} sucursales ({pctM}%)</span><span>−{clp(mm)}<small>c/u</small></span></div>}
                <div className="vc-ln sub"><span>× {suc} sucursales</span><span>{clp(totalMes)}</span></div>
                {sel.anual && <p className="vc-empty">El descuento multisucursal es para el pago mensual.</p>}
                {!sel.anual && suc >= 2 && c.mes < minimo && <p className="vc-empty">Para el descuento multisucursal cada sucursal debe pagar al menos {clp(minimo)} al mes.</p>}
              </>}
            </div>
            <div className="vc-tot">
              <div className="t1">
                <span className="lb">{sel.anual ? "Equivale al mes" : "Paga al mes"}{suc > 1 ? ` · ${suc} sucursales` : ""}</span>
                {antes > 0 && <span className="was"><s>{clp(antes)}</s><b>−{Math.round((ahorroTot / antes) * 100)}%</b></span>}
              </div>
              <div className="t2"><span className="big">{clp(totalMes)}</span><span className="neto">neto<br />+ IVA</span></div>
              <div className="cv">
                <span className="cl"><b>{sel.anual ? "Total con IVA · pago anual" : "Total con IVA · al mes"}</b><small>Incluye {clp(ivaMonto)} de IVA (19%){sel.anual && c.yr ? " · con dominio" : ""}</small></span>
                <span className="cm">{clp(conIva)}</span>
              </div>
              {c.yr > 0 && !sel.anual && <div className="yr"><span>Dominio .cl · una vez al año, con IVA{suc > 1 ? ` · ${suc} sucursales` : ""}</span><b>{clp(c.yr * suc * (1 + IVA))}</b></div>}
              {ahorroTot > 0 && <div className="yr"><span>Ahorro frente a contratar todo por separado</span><b>{clp(ahorroTot)} al mes</b></div>}
              <Link href={`/ventas/nuevo${qs ? `?${qs}` : ""}`} className="vc-go" aria-disabled={!count} onClick={(e) => { if (!count) e.preventDefault(); }}>
                Seguir con este cliente
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </Link>
              <button type="button" className="vc-pdf" disabled={!count} onClick={() => setPdf(true)}>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M12 12v6M9.5 15.5 12 18l2.5-2.5" /></svg>
                Descargar propuesta en PDF
              </button>
              <p className="seg">7 días gratis · sin permanencia · precios + IVA</p>
            </div>
          </div>
        </aside>
      </div>
      {hoja && <div className="vc-veil" onClick={() => setHoja(false)} aria-hidden="true" />}

      {pdf && (
        <div className="vc-dlg" role="dialog" aria-modal="true" aria-labelledby="vc-dlg-t" onClick={(e) => { if (e.target === e.currentTarget) setPdf(false); }}>
          <form className="vc-dlg-b" onSubmit={(e) => { e.preventDefault(); descargarPdf(); }}>
            <h3 id="vc-dlg-t">Propuesta en PDF</h3>
            <p>Se descarga una hoja con lo que elegiste, los descuentos y el total con IVA.</p>
            <label><span>Nombre del local <small>(opcional)</small></span><input autoFocus value={local} onChange={(e) => setLocal(e.target.value)} placeholder="Ej: Sushi Providencia" maxLength={60} /></label>
            <div className="bt">
              <button type="button" className="no" onClick={() => setPdf(false)}>Cancelar</button>
              <button type="submit" className="si">Descargar PDF</button>
            </div>
            <small className="tip">En la ventana que se abre, elige «Guardar como PDF».</small>
          </form>
        </div>
      )}

      {montado && createPortal(
        <div className="vc-print" aria-hidden="true">
          <div className="vp-hd">
            <div className="vp-lg">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/logo.png" alt="" />QuieroComer</div>
            <div className="vp-r"><b>PROPUESTA COMERCIAL</b>N.º {numeroPropuesta()} · {new Date().toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" })}</div>
          </div>
          <h1>Tu sistema para vender más</h1>
          <p className="vp-para">{local.trim() ? <>Preparada para <b>{local.trim()}</b> · </> : null}{suc} sucursal{suc > 1 ? "es" : ""} · pago {sel.anual ? "anual" : "mensual"}</p>
          <table>
            <thead><tr><th>PRODUCTO</th><th>AL MES</th></tr></thead>
            <tbody>
              {c.lineas.map((l) => <tr key={l.k}><td><b>{l.n}</b><small>{descLinea(l.k, sel.planes[l.k] ?? undefined, l.inc)}</small></td><td className="p">{clp(l.p)}</td></tr>)}
              {c.mods.map((m) => <tr key={m.id}><td><b>Módulo · {m.n}</b><small>{detalleModulo(m)}</small></td><td className="p">{clp(m.p)}</td></tr>)}
              {(c.pct > 0 || c.anu > 0) && <tr className="sub"><td>Subtotal</td><td className="p">{clp(c.sumP + c.sumE)}</td></tr>}
              {c.pct > 0 && <tr className="dc"><td>Descuento por contratar {c.n} productos ({c.pct}%)</td><td className="p">−{clp(c.desc)}</td></tr>}
              {c.anu > 0 && <tr className="dc"><td>Pago anual · 20% de descuento</td><td className="p">−{clp(c.anu)}</td></tr>}
              {suc > 1 && <tr className="sub"><td>Por sucursal</td><td className="p">{clp(c.total)}</td></tr>}
              {pctM > 0 && <tr className="dc"><td>Descuento multisucursal · {suc} sucursales ({pctM}%)</td><td className="p">−{clp(mm)} c/u</td></tr>}
              {suc > 1 && <tr className="sub"><td>× {suc} sucursales</td><td className="p">{clp(totalMes)}</td></tr>}
              {c.yrB > 0 && <tr><td><b>Dominio .cl propio</b><small>{sel.anual ? "Gratis por pagar el año" : "Se cobra una vez al año"}</small></td><td className="p">{sel.anual ? "Gratis" : `${clp(c.yr * suc)} al año`}</td></tr>}
            </tbody>
          </table>
          <div className="vp-tot">
            <div className="ln"><span>{sel.anual ? "Total neto (equivale al mes)" : "Total neto al mes"}</span><b>{clp(totalMes)}</b></div>
            {sel.anual && <div className="ln"><span>Total neto del año</span><b>{clp(base)}</b></div>}
            <div className="ln"><span>IVA (19%)</span><b>{clp(ivaMonto)}</b></div>
            <div className="big"><span>{sel.anual ? "Total del año" : "Total al mes"}</span><b>{clp(conIva)}</b></div>
            {ahorroTot > 0 && <div className="ah">Ahorras {clp(ahorroTot)} al mes frente a contratar todo por separado</div>}
          </div>
          <div className="vp-inc">
            <div><b>7 días gratis</b><span>Pruebas todo antes de pagar el primer mes.</span></div>
            <div><b>Sin permanencia</b><span>Puedes cambiar de plan o terminar cuando quieras.</span></div>
            <div><b>Todo conectado</b><span>Carta, pedidos, caja y clientes en un solo sistema.</span></div>
          </div>
          <div className="vp-ft">
            <div className="v">{vendedor ? <>Tu ejecutivo<b>{vendedor.name} · QuieroComer</b>{vendedor.email}</> : <>QuieroComer<b>ventas@quierocomer.com</b></>}</div>
            <div className="w">quierocomer.com</div>
          </div>
        </div>,
        document.body,
      )}

    </div>
  );
}

"use client";
// Pestañas de precios con su propia URL: /precios?ver=punto-de-venta | tienda-online | carta-y-loyalty | modulos
// y la forma de pago: &pago=anual muestra los precios con 20% de descuento (pagando el año).
// Pestañas y Mensual/Anual son links de verdad (<a href>): si en algún navegador (iPad) el toque no llega al
// código, el link igual abre /precios?ver=… y la pestaña se lee de la URL. Normalmente el toque cambia la pestaña
// al instante sin recargar y solo anota la URL (dic 2026). La página sigue siendo estática (rápida).
// Solo muestra los precios (no es carrito). Datos: src/lib/precios/catalogo.ts, el mismo catálogo de Mi suscripción.
import { useState, type MouseEvent } from "react";
import { useSearchParams } from "next/navigation";
import { clp } from "@/components/sitio/datos";
import { usePrecios } from "@/lib/precios/usePrecios";
import { detalleModulo, DCTO_ANUAL, MODULOS_CAT, pagosUnicos, PRODUCTOS_CAT, modulo, producto, type Producto } from "@/lib/precios/catalogo";

const TABS = [
  ["punto-de-venta", "Punto de venta"],
  ["tienda-online", "Tienda online"],
  ["carta-y-loyalty", "Carta y Loyalty"],
  ["modulos", "Módulos adicionales"],
] as const;
type Tab = (typeof TABS)[number][0];
const urlDe = (t: Tab, a: boolean) => `/precios?ver=${t}${a ? "&pago=anual" : ""}`;

const anualDe = (n: number) => Math.round(n * (1 - DCTO_ANUAL));

function Planes({ pr, titulo, anual }: { pr: Producto; titulo?: boolean; anual: boolean }) {
  return (
    <div className="pr-prod">
      {titulo && <div className="pr-ph"><h2>{pr.n}</h2><p>{pr.d}</p></div>}
      <div className={`prices n${pr.planes.length}`}>
        {pr.planes.map((x, ix) => {
          const nuevos = x.inc.filter((i) => !(pr.planes[ix - 1]?.inc || []).includes(i));
          const destacado = x.tag === "Recomendado";
          return (
            <div key={x.id} className={`pc${destacado ? " r" : ""}`}>
              {x.tag && <span className={`rec${x.suave ? " s" : ""}`}>{x.tag}</span>}
              <h3>{x.n}</h3>
              <p>{x.para}</p>
              <div className="v">{x.p ? clp(anual ? anualDe(x.p) : x.p) : "Gratis"} {x.p > 0 && <small>/mes</small>}</div>
              <div className="d">{!x.p ? "Para siempre" : anual ? <><s>{clp(x.p)}</s> · {clp(anualDe(x.p) * 12)} al año + IVA</> : "+ IVA"}</div>
              {x.ref > x.p && <div className="pr-ref"><s>{clp(x.ref)}</s><em>Ahorras {clp(x.ref - (anual ? anualDe(x.p) : x.p))} al mes</em></div>}
              <a className={`btn${destacado ? "" : " gh"}`} href="#prueba-gratis" data-trial>{x.p ? "Prueba 7 días gratis" : "Crear mi carta gratis"}</a>
              <ul>
                {x.f.map((t, i) => <li key={t} className={i === 0 && t.startsWith("Todo") ? "hi" : ""}>{t}</li>)}
                {nuevos.map((i) => <li key={i} className="pr-li-mod">{modulo(i)!.n} <i className="pr-mt">incluido</i></li>)}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Modulos({ anual }: { anual: boolean }) {
  const enPlanes = (id: string) => PRODUCTOS_CAT.flatMap((pr) => pr.planes.filter((x) => x.inc.includes(id as never)).map((x) => x.n));
  return (
    <>
      <div className="addons">
        {MODULOS_CAT.map((m) => {
          const pl = enPlanes(m.id);
          return (
            <div className="ad" key={m.id}>
              <b>{m.n}</b>
              <span>{detalleModulo(m)}</span>
              {pl.length > 0 && <div className="pr-tags"><i className="pr-inc">Incluido en {pl.length > 1 ? pl.slice(0, -1).join(", ") + " y " + pl[pl.length - 1] : pl[0]}</i></div>}
              {<em>{anual && !m.anual && <s>{clp(m.p)}</s>}{clp(anual && !m.anual ? anualDe(m.p) : m.p)} <small>{m.anual ? "al año + IVA" : "/mes + IVA"}</small></em>}
            </div>
          );
        })}
      </div>
      <div className="pr-once"><span>Pagos únicos o por uso</span>{pagosUnicos().map(([n, v]) => <span key={n}><b>{n}</b> {v}</span>)}</div>
    </>
  );
}

export default function Tabla() {
  usePrecios();
  const sp = useSearchParams();
  const v = sp.get("ver");
  const ver: Tab = TABS.some(([k]) => k === v) ? (v as Tab) : "punto-de-venta";
  const pago = sp.get("pago") === "anual";
  const [tab, setTab] = useState<Tab>(ver);
  const [anual, setAnual] = useState(pago);
  // Toque normal: cambia en el acto y anota la URL. Con Ctrl/Cmd o clic del medio se deja abrir en otra pestaña.
  const ir = (e: MouseEvent, t: Tab, a: boolean) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    setTab(t);
    setAnual(a);
    try { window.history.replaceState(window.history.state, "", urlDe(t, a)); } catch {}
  };
  return (
    <>
      <div className="ptabs" role="tablist" aria-label="Productos">
        {TABS.map(([k, n]) => (
          <a key={k} href={urlDe(k, anual)} role="tab" aria-selected={k === tab} className={k === tab ? "on" : ""} onClick={(e) => ir(e, k, anual)}>{n}</a>
        ))}
      </div>
      <div className="pr-per">
        <a href={urlDe(tab, false)} className={anual ? "" : "on"} onClick={(e) => ir(e, tab, false)}>Mensual</a>
        <a href={urlDe(tab, !anual)} role="switch" aria-checked={anual} aria-label="Pago anual" className="pr-sw" onClick={(e) => ir(e, tab, !anual)}><i /></a>
        <a href={urlDe(tab, true)} className={anual ? "on" : ""} onClick={(e) => ir(e, tab, true)}>Anual</a>
        <em className={anual ? "on" : ""}>Ahorra 20%</em>
      </div>
      <div role="tabpanel">
        {tab === "punto-de-venta" && <Planes pr={producto("pos")} anual={anual} />}
        {tab === "tienda-online" && <><Planes pr={producto("tienda")} anual={anual} /><p className="pnote">Todos los planes con 0% de comisión por pedido; cambian los pedidos al mes y los módulos incluidos.</p></>}
        {tab === "carta-y-loyalty" && <><Planes pr={producto("carta")} titulo anual={anual} /><Planes pr={producto("loyalty")} titulo anual={anual} /></>}
        {tab === "modulos" && <Modulos anual={anual} />}
      </div>
    </>
  );
}

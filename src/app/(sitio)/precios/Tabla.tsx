"use client";
// Pestañas de precios con su propia URL: /precios?ver=punto-de-venta | tienda-online | carta-y-loyalty | modulos
// y la forma de pago: &pago=anual muestra los precios con 20% de descuento (pagando el año).
// Solo muestra los precios (no es carrito). Datos: src/lib/precios/catalogo.ts, el mismo catálogo de Mi suscripción.
import { useRouter, useSearchParams } from "next/navigation";
import { clp } from "@/components/sitio/datos";
import { DCTO_ANUAL, MODULOS_CAT, PAGOS_UNICOS, PRODUCTOS_CAT, modulo, producto, type Producto } from "@/lib/precios/catalogo";

const TABS = [
  ["punto-de-venta", "Punto de venta"],
  ["tienda-online", "Tienda online"],
  ["carta-y-loyalty", "Carta y Loyalty"],
  ["modulos", "Módulos adicionales"],
] as const;
type Tab = (typeof TABS)[number][0];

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
              <span>{m.w}</span>
              {(pl.length > 0 || m.anual) && <div className="pr-tags">{pl.length > 0 && <i className="pr-inc">Incluido en {pl.length > 1 ? pl.slice(0, -1).join(", ") + " y " + pl[pl.length - 1] : pl[0]}</i>}{m.anual && <i className="pr-inc g">Gratis pagando anual</i>}</div>}
              {m.anual && anual ? <em className="pr-gr"><s>{clp(m.p)}</s> Gratis <small>pagando el año</small></em>
                : <em>{anual && !m.anual && <s>{clp(m.p)}</s>}{clp(anual && !m.anual ? anualDe(m.p) : m.p)} <small>{m.anual ? "al año + IVA" : "/mes + IVA"}</small></em>}
            </div>
          );
        })}
      </div>
      <div className="pr-once"><span>Pagos únicos o por uso</span>{PAGOS_UNICOS.map(([n, v]) => <span key={n}><b>{n}</b> {v}</span>)}</div>
    </>
  );
}

export default function Tabla() {
  const sp = useSearchParams();
  const router = useRouter();
  const v = sp.get("ver");
  const tab: Tab = TABS.some(([k]) => k === v) ? (v as Tab) : "punto-de-venta";
  const anual = sp.get("pago") === "anual";
  const ir = (t: Tab, a: boolean) => router.replace(`/precios?ver=${t}${a ? "&pago=anual" : ""}`, { scroll: false });
  return (
    <>
      <div className="ptabs" role="tablist" aria-label="Productos">
        {TABS.map(([k, n]) => (
          <button key={k} role="tab" aria-selected={k === tab} className={k === tab ? "on" : ""} onClick={() => ir(k, anual)}>{n}</button>
        ))}
      </div>
      <div className="pr-per" role="group" aria-label="Forma de pago">
        <button type="button" aria-pressed={!anual} className={anual ? "" : "on"} onClick={() => ir(tab, false)}>Mensual</button>
        <button type="button" aria-pressed={anual} className={anual ? "on" : ""} onClick={() => ir(tab, true)}>Anual <em>−20%</em></button>
      </div>
      {anual && <p className="pr-pn">Pagando el año completo: 20% de descuento y tu dominio .cl gratis.</p>}
      <div role="tabpanel">
        {tab === "punto-de-venta" && <Planes pr={producto("pos")} anual={anual} />}
        {tab === "tienda-online" && <><Planes pr={producto("tienda")} anual={anual} /><p className="pnote">Todos los planes con 0% de comisión por pedido; cambian los pedidos al mes y los módulos incluidos.</p></>}
        {tab === "carta-y-loyalty" && <><Planes pr={producto("carta")} titulo anual={anual} /><Planes pr={producto("loyalty")} titulo anual={anual} /></>}
        {tab === "modulos" && <Modulos anual={anual} />}
      </div>
    </>
  );
}

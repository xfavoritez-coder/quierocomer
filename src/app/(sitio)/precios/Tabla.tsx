"use client";
// Pestañas de precios con su propia URL: /precios?ver=punto-de-venta | tienda-online | carta-y-loyalty | modulos
// Solo muestra los precios (no es carrito). Datos: src/lib/precios/catalogo.ts, el mismo catálogo de Mi suscripción.
import { useRouter, useSearchParams } from "next/navigation";
import { clp } from "@/components/sitio/datos";
import { COMBOS, MODULOS_CAT, PAGOS_UNICOS, PRODUCTOS_CAT, modulo, producto, type Producto } from "@/lib/precios/catalogo";

const TABS = [
  ["punto-de-venta", "Punto de venta"],
  ["tienda-online", "Tienda online"],
  ["carta-y-loyalty", "Carta y Loyalty"],
  ["modulos", "Módulos adicionales"],
] as const;
type Tab = (typeof TABS)[number][0];

function Planes({ pr, titulo }: { pr: Producto; titulo?: boolean }) {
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
              <div className="v">{x.p ? clp(x.p) : "Gratis"} {x.p > 0 && <small>/mes</small>}</div>
              <div className="d">{x.p ? "+ IVA" : "Para siempre"}</div>
              {x.ref > x.p && <div className="pr-ref"><s>{clp(x.ref)}</s><em>Ahorras {clp(x.ref - x.p)} al mes</em></div>}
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

/** Ahorros: combos por juntar productos, pago anual y dominio gratis. */
function Ahorros() {
  return (
    <div className="pr-ah">
      <div className="pr-ah-c">
        <b>Junta productos y ahorra</b>
        <span>Punto de venta, tienda online, carta inteligente y loyalty.</span>
        <div className="pr-cb">{COMBOS.map(([n, p]) => <div key={n}><strong>−{p}%</strong><small>{n === 4 ? "los 4" : `${n} productos`}</small></div>)}</div>
      </div>
      <div className="pr-ah-c">
        <b>Paga el año y ahorra 20%</b>
        <span>Un solo pago al año con 20% de descuento sobre tu total, y tu <strong>dominio .cl gratis</strong>.</span>
        <div className="pr-cb"><div><strong>−20%</strong><small>pago anual</small></div><div><strong>Gratis</strong><small>dominio .cl</small></div></div>
      </div>
    </div>
  );
}

function Modulos() {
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
              <em>{clp(m.p)} <small>{m.anual ? "al año + IVA" : "/mes + IVA"}</small></em>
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
  return (
    <>
      <div className="ptabs" role="tablist" aria-label="Productos">
        {TABS.map(([k, n]) => (
          <button key={k} role="tab" aria-selected={k === tab} className={k === tab ? "on" : ""} onClick={() => router.replace(`/precios?ver=${k}`, { scroll: false })}>{n}</button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === "punto-de-venta" && <Planes pr={producto("pos")} />}
        {tab === "tienda-online" && <><Planes pr={producto("tienda")} /><p className="pnote">Todos los planes con 0% de comisión por pedido; cambian los pedidos al mes y los módulos incluidos.</p></>}
        {tab === "carta-y-loyalty" && <><Planes pr={producto("carta")} titulo /><Planes pr={producto("loyalty")} titulo /></>}
        {tab === "modulos" && <Modulos />}
      </div>
      <Ahorros />
    </>
  );
}

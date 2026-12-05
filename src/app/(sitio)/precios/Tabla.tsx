"use client";
// Pestañas de precios con su propia URL: /precios?ver=punto-de-venta | tienda-online | modulos
import { useRouter, useSearchParams } from "next/navigation";
import { MODULOS, PLANES_POS, PLANES_TIENDA, clp, type Plan } from "@/components/sitio/datos";

const TABS = [
  ["punto-de-venta", "Punto de venta"],
  ["tienda-online", "Tienda online"],
  ["modulos", "Menú digital y módulos"],
] as const;
type Tab = (typeof TABS)[number][0];

function Planes({ planes }: { planes: Plan[] }) {
  return (
    <div className="prices">
      {planes.map((x) => (
        <div key={x.n} className={`pc${x.r ? " r" : ""}`}>
          {x.r && <span className="rec">Recomendado</span>}
          <h3>{x.n}</h3>
          <p>{x.d}</p>
          <div className="v">{clp(x.p)} <small>/mes</small></div>
          <div className="d">+ IVA</div>
          <a className={`btn${x.r ? "" : " gh"}`} href="#prueba-gratis" data-trial>Prueba 7 días gratis</a>
          <ul>{x.f.map((t, i) => <li key={t} className={i === 0 && t.startsWith("Todo") ? "hi" : ""}>{t}</li>)}</ul>
        </div>
      ))}
    </div>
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
        {tab === "punto-de-venta" && <Planes planes={PLANES_POS} />}
        {tab === "tienda-online" && <><Planes planes={PLANES_TIENDA} /><p className="pnote">Todos los planes con 0% de comisión y las mismas funciones; cambian los pedidos al mes.</p></>}
        {tab === "modulos" && (
          <div className="addons">
            {MODULOS.map(([n, p, d]) => <div className="ad" key={n}><b>{n}</b><span>{d}</span><em>{clp(p)} <small>/mes + IVA</small></em></div>)}
          </div>
        )}
      </div>
    </>
  );
}

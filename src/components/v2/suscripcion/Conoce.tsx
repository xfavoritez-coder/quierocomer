"use client";
// «Ver qué incluye» de Mi suscripción: abre, sin salir de la página, la misma vitrina de activación del
// producto o módulo (con SU local y SUS productos). El botón de la vitrina no activa nada aquí: suma el
// módulo a la selección o lleva a los planes del producto. URL propia: ?conoce=<id del catálogo>.
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Check, ChefHat, Globe, X } from "lucide-react";
import { MODULOS_CAT, PRODUCTOS_CAT, modulo } from "@/lib/precios/catalogo";
import { modBySlug, type ModId } from "@/components/v2/modulos/catalogo";
import { Vitrina, VITRINA_CSS, type Elegir } from "@/components/v2/modulos/Vitrina";
import { useModulos } from "@/components/v2/modulos/useModulos";

const $ = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");

/** Id del catálogo de precios → ficha de «Más módulos». */
const FICHA: Record<string, ModId> = {
  pos: "punto-de-venta", tienda: "tienda-online", carta: "menu-digital", loyalty: "loyalty",
  whatsapp: "pedidos-whatsapp", app: "app", repartidores: "repartidores", inventario: "inventario", finanzas: "finanzas",
  boletas: "boletas-electronicas", mesas: "mesas", apps: "apps-de-delivery", recuperacion: "recuperacion-de-clientes",
};
/** Los que no tienen ficha en «Más módulos». */
const EXTRA: Record<string, { icon: typeof ChefHat; promesa: string; pitch: string; ben: [string, string, string][]; donde?: string }> = {
  kds: {
    icon: ChefHat, promesa: "Tu cocina, sin papeles", pitch: "Los pedidos aparecen en una pantalla en la cocina, en orden y con su tiempo de espera.", donde: "Punto de venta › Cocina",
    ben: [["🖥️", "Todo en una pantalla", "Los pedidos del local, la tienda y las apps llegan a la misma pantalla."], ["⏱️", "Ves cuánto llevan", "Cada pedido muestra cuánto tiempo lleva esperando."], ["✅", "Listo con un toque", "La cocina lo marca listo y el local sabe que puede entregarlo."]],
  },
  dominio: {
    icon: Globe, promesa: "Tu tienda en tu propio .cl", pitch: "Tu tienda online en turestaurante.cl, con el registro y la renovación incluidos.", donde: "Tienda online",
    ben: [["🌐", "Tu propia dirección", "Tus clientes te encuentran en turestaurante.cl, sin links largos."], ["🔒", "Seguro y listo", "Con candado de seguridad. Nosotros lo configuramos."], ["🔁", "Renovación incluida", "No te preocupas de pagarlo ni de que venza."]],
  },
};

export const tieneConoce = (id: string) => !!FICHA[id] || !!EXTRA[id];

export default function Conoce({ id, onClose, elegir }: { id: string; onClose: () => void; elegir?: Elegir }) {
  const { local, sub, prods } = useModulos(true);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    window.addEventListener("keydown", h);
    return () => { window.removeEventListener("keydown", h); document.body.style.overflow = prev; };
  }, [onClose]);

  const m = FICHA[id] ? modBySlug(FICHA[id]) : undefined;
  const ex = EXTRA[id];
  const cat = modulo(id);
  const prod = PRODUCTOS_CAT.find((p) => p.k === id);
  const nombre = prod?.n || cat?.n || m?.nombre || "";

  let cuerpo: React.ReactNode = null;
  if (m?.vitrina) {
    cuerpo = <Vitrina m={m} local={local} sub={sub} prods={prods} canAct enPlan={false} elegir={elegir} />;
  } else if (m || ex) {
    const Icon = m?.icon || ex!.icon;
    const ben = m?.ben || ex!.ben;
    const precio = cat ? `${$(cat.p)}${cat.anual ? " al año" : "/mes"} + IVA` : null;
    cuerpo = (
      <div className="vt">
        <section className="vt-hero">
          <div className="vt-badge"><Icon />{nombre}</div>
          <h1 className="vt-h">{m?.promesa || ex!.promesa}</h1>
          <p className="vt-sub">{m?.pitch || ex!.pitch}</p>
          {elegir && <div className="vt-cta"><button type="button" className={`q-btn ${elegir.listo ? "q-ghost" : "q-pri"} vt-xl`} onClick={elegir.on}>{elegir.listo && <Check />}{elegir.label}</button></div>}
          {precio && !elegir && <p className="vt-fine"><b>{precio}</b> · <span className="vt-nw">se suma a tu plan · sin permanencia</span></p>}
        </section>
        <h2 className="vt-st">Lo que trae</h2>
        <p className="vt-sd">{(m?.donde || ex?.donde) ? <>Lo encuentras en <b>{m?.donde || ex?.donde}</b>, conectado con lo que ya usas.</> : "Conectado con lo que ya usas."}</p>
        <div className="vt-feats">{ben.map(([e, a, b]) => <div key={a} className="vt-f"><div className="vt-fi">{e}</div><h3>{a}</h3><p>{b}</p></div>)}</div>
        <div style={{ height: 28 }} />
      </div>
    );
  }

  // Al body: dentro de Mi suscripción hay contenedores (container-type) que atrapan el position:fixed.
  return createPortal(
    <div className="q cn-q"><div className="cn-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <style>{VITRINA_CSS + CSS}</style>
      <div className="cn" role="dialog" aria-modal="true" aria-label={nombre}>
        <button type="button" className="cn-x" onClick={onClose} aria-label="Cerrar"><X /></button>
        <div className="cn-b">{cuerpo}</div>
      </div>
    </div></div>,
    document.body,
  );
}

/** Para el texto del botón de un módulo: «Sumar a mi plan · $X/mes». */
export const precioModulo = (id: string) => { const c = MODULOS_CAT.find((x) => x.id === id); return c ? `${$(c.p)}${c.anual ? "/año" : "/mes"}` : ""; };

const CSS = `
.q.cn-q{position:static;min-height:0;padding:0;background:none}
.cn-ov{position:fixed;inset:0;z-index:130;background:rgba(41,37,36,.45);backdrop-filter:blur(3px);display:flex;justify-content:center;align-items:flex-start;padding:28px 16px;overflow:hidden;animation:cnF .18s ease}
.cn{position:relative;width:100%;max-width:1100px;max-height:calc(100dvh - 56px);overflow-y:auto;overscroll-behavior:contain;background:linear-gradient(180deg,#FFF8E6 0,#FFFDF8 340px,#FFFDF8 100%);border-radius:26px;box-shadow:0 30px 80px -20px rgba(60,40,0,.35);padding:12px 28px 8px;animation:cnU .26s cubic-bezier(.2,.8,.2,1)}
.q .cn-x{position:sticky;top:4px;float:right;margin-right:-14px;z-index:3;width:40px;height:40px;border-radius:50%;border:0;background:#fff;box-shadow:0 0 0 1px var(--pline),0 4px 12px -4px rgba(0,0,0,.15);display:grid;place-items:center;cursor:pointer;color:#57534E}
.cn-x svg{width:20px;height:20px}
.cn-b{clear:both;margin-top:-40px}
@keyframes cnF{from{opacity:0}}@keyframes cnU{from{opacity:0;transform:translateY(18px) scale(.985)}}
@media(max-width:640px){.cn-ov{padding:10px 0 0}.cn{max-height:calc(100dvh - 64px);border-radius:22px 22px 0 0;padding:10px 16px 8px}.q .cn-x{margin-right:-6px}}
`;

"use client";
// «Una venta. Todo conectado.»: un mismo pedido recorre la tienda, el punto de venta, la cocina, la bodega,
// el perfil del cliente con su sello y la campaña para que vuelva. Al hacer scroll se enciende cada paso.
import { useEffect, useRef, useState } from "react";

const PASOS: { t: string; d: string }[] = [
  { t: "Camila pide en tu tienda online.", d: "Desde tu propia página, con su celular. Paga con Webpay y no pagas comisión." },
  { t: "El pedido llega solo al punto de venta.", d: "Sin tablets de apps ni pedidos que se pierden. Aparece junto a las mesas y el mesón." },
  { t: "La cocina recibe la comanda.", d: "En la pantalla de cocina o impresa, con su tiempo. Cuando está listo, avisa." },
  { t: "Se descuenta de tu bodega.", d: "Cada plato descuenta sus insumos según la receta. Sabes qué te queda sin contar." },
  { t: "Camila suma un sello y queda en su perfil.", d: "Sus pedidos, su frecuencia y su tarjeta de sellos, en un mismo lugar." },
  { t: "Y si deja de venir, la ayudamos a volver.", d: "Si una clienta frecuente deja de pedir, le preguntamos por qué y le enviamos un cupón para que vuelva. Automático." },
];

function Tarjeta({ i }: { i: number }) {
  switch (i) {
    case 0: return (
      <div className="cx cx-ped">
        <div className="cx-h"><b>Nuevo pedido</b><span className="cx-pill verde">Pagado</span></div>
        <div className="cx-sub">#1042 · Delivery · Camila R.</div>
        <div className="cx-li"><span>2 × Diavola</span><span>$32.600</span></div>
        <div className="cx-li"><span>1 × Cannoli di Pistacho</span><span>$9.900</span></div>
        <div className="cx-li"><span>Envío</span><span>$1.990</span></div>
        <div className="cx-li tot"><span>Total · Webpay</span><span>$44.490</span></div>
      </div>
    );
    case 1: return (
      <div className="cx">
        <div className="cx-h"><b>Pedidos</b><span className="cx-sub">Hoy</span></div>
        <div className="cx-row hi"><span className="cx-n">#1042</span><span>Delivery · Camila</span><span className="cx-pill am">Nuevo</span></div>
        <div className="cx-row"><span className="cx-n">Mesa 4</span><span>3 productos</span><span className="cx-t">12 min</span></div>
        <div className="cx-row"><span className="cx-n">#1041</span><span>Retiro · Diego M.</span><span className="cx-t">Listo</span></div>
      </div>
    );
    case 2: return (
      <div className="cx cx-kds">
        <div className="cx-h"><b>Cocina · #1042</b><span className="cx-t">00:02</span></div>
        <div className="cx-k"><b>2</b> Diavola</div>
        <div className="cx-k"><b>1</b> Cannoli di Pistacho <small>Para llevar</small></div>
        <div className="cx-btn">Marcar listo</div>
      </div>
    );
    case 3: return (
      <div className="cx">
        <div className="cx-h"><b>Bodega</b><span className="cx-sub">Descontado por receta</span></div>
        <div className="cx-row"><span>Bollo de masa</span><span className="cx-st"><s>48</s> 46 un</span></div>
        <div className="cx-row"><span>Mozzarella Fior di Latte</span><span className="cx-st"><s>12,4</s> 12,2 kg</span></div>
        <div className="cx-row"><span>Salame picante</span><span className="cx-st"><s>3,1</s> 3,0 kg</span></div>
      </div>
    );
    case 4: return (
      <div className="cx">
        <div className="cx-cli"><span className="cx-av">CR</span><span><b>Camila Rojas</b><small>8 pedidos · pide cada 9 días</small></span></div>
        <div className="cx-sellos" aria-label="8 de 10 sellos">{Array.from({ length: 10 }, (_, k) => <i key={k} className={k < 7 ? "on" : k === 7 ? "on nuevo" : ""} />)}</div>
        <div className="cx-sub">8 de 10 · Al completar: postre de regalo</div>
      </div>
    );
    default: return (
      <div className="cx">
        <div className="cx-h"><b>Recuperación de clientes</b><span className="cx-sw" aria-label="Activado"><i /></span></div>
        <div className="cx-sub">Cuando una clienta frecuente deja de pedir:</div>
        <div className="cx-mail"><b>Te extrañamos, Camila</b><span>15% en tu próximo pedido · código VUELVE15</span></div>
      </div>
    );
  }
}

export default function Conectado() {
  const [act, setAct] = useState(0);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setAct(Number((e.target as HTMLElement).dataset.i)); }), { rootMargin: "-45% 0px -45% 0px" });
    refs.current.forEach((r) => r && io.observe(r));
    return () => io.disconnect();
  }, []);
  return (
    <div className="cnx">
      <ol className="cnx-pasos">
        {PASOS.map((p, i) => (
          <li key={i}>
            <div className={`cnx-p${i === act ? " on" : ""}${i < act ? " ya" : ""}`} data-i={i} ref={(el) => { refs.current[i] = el; }}>
              <span className="cnx-num">{i + 1}</span>
              <h3>{p.t}</h3>
              <p>{p.d}</p>
              <div className="cnx-m"><Tarjeta i={i} /></div>
            </div>
          </li>
        ))}
      </ol>
      <div className="cnx-esc" aria-hidden="true">
        <div className="cnx-tab">
          {PASOS.map((_, i) => (
            <div key={i} className={`cnx-c c${i}${i === act ? " on" : ""}${i < act ? " ya" : ""}`}><span className="cnx-cn">{i + 1}</span><Tarjeta i={i} /></div>
          ))}
          <svg className="cnx-lin" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d="M25 16 L75 16 L75 50 L25 50 L25 84 L75 84" pathLength={5} style={{ strokeDashoffset: 5 - act }} />
          </svg>
        </div>
      </div>
    </div>
  );
}

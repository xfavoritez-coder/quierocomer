// Experimento de la portada · variante B «Por dueños de restaurante» (dueño, dic 2026).
// Se muestra en quierocomer.com/ a una parte de los visitantes (src/proxy.ts); aquí no se indexa.
// Idea: arriba, al tiro, el ecosistema (la red que conecta todo) con el mensaje de dueño a dueño; después la noche de
// un restaurante contada desde adentro (dolor → cómo se resuelve), el producto y un manifiesto.
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import Ecosistema from "@/components/sitio/Ecosistema";
import { PosPestanas, Revelar } from "@/components/sitio/Interactivos";
import { TiendaVitrina, RecuperacionVitrina } from "@/components/sitio/Vitrinas";
import Modulos from "@/components/sitio/Modulos";
import { Cierre } from "@/components/sitio/Pie";
import { FAQ, WHATSAPP_URL } from "@/components/sitio/datos";
import ExpContador from "@/components/sitio/ExpContador";
import { BarraPrueba, Check, Flecha, Logos } from "@/components/sitio/lp/Comun";
import "@/components/sitio/lp/lp.css";

export const metadata: Metadata = {
  title: "QuieroComer — Hecho por dueños de restaurante, para dueños de restaurante",
  description: "Carta digital, punto de venta, tienda online y fidelización conectados. Hecho por gente que tiene restaurantes. Prueba 7 días gratis.",
  robots: { index: false, follow: true },
  alternates: { canonical: "https://quierocomer.com" },
};

// La noche de un restaurante: lo que pasa y lo que cambia.
const NOCHE: [hora: string, dolor: string, antes: string, ahora: string][] = [
  ["20:47", "El local se llena", "Comandas a gritos, papelitos y un pedido que se perdió entre la caja y la cocina.", "Cada pedido entra a la misma pantalla y llega solo a la cocina, con su tiempo."],
  ["21:30", "Se acaba el salmón", "Lo sigues vendiendo en la tienda y en las apps, y después hay que llamar a pedir disculpas.", "Lo marcas agotado una vez y desaparece de la carta, la tienda y las apps al instante."],
  ["22:15", "Llegan los pedidos de delivery", "La app se queda con hasta un 30% de cada pedido, y el cliente queda siendo de ella.", "Tu tienda propia con 0% de comisión. El pedido es tuyo y el cliente también."],
  ["00:10", "Cierras la caja", "Calculadora, cuaderno y una diferencia que nadie sabe explicar.", "Efectivo, tarjeta y propinas cuadrados por turno, en segundos."],
];

export default function VarianteB() {
  return (
    <div className="lpb">
      <Revelar />
      <ExpContador variante="b" />

      {/* Portada: el ecosistema arriba, de dueño a dueño */}
      <section className="lpb-hero eco-sec dkz" aria-labelledby="b-t">
        <div className="w">
          <div className="lpb-hd c">
            <span className="lpb-pill"><i aria-hidden="true" />Hecho en Chile por dueños de restaurante</span>
            <h1 id="b-t" className="h1">Creado por dueños de restaurante. <em>Para dueños de restaurante.</em></h1>
            <p className="lead mx">Sabemos lo que es la hora punta, la caja que no cuadra y el cliente que no volvió. Por eso en QuieroComer todo está conectado: entra un pedido y caja, cocina, bodega y clientes se mueven solos.</p>
            <div className="ctas"><a className="btn lg" href="#prueba-gratis" data-trial>Prueba 7 días gratis</a><a className="lnk" href="#noche">Mira una noche con QuieroComer</a></div>
            <div className="fine">Todo activado · Sin tarjeta · Sin permanencia</div>
          </div>
          <Ecosistema />
        </div>
      </section>

      <Logos texto="Dueños que ya trabajan con QuieroComer" />

      {/* Una noche en tu restaurante */}
      <section className="sec g" id="noche" aria-labelledby="noche-t">
        <div className="w">
          <div className="c" data-rv>
            <div className="k">Una noche cualquiera</div>
            <h2 id="noche-t" className="h2 mx" style={{ maxWidth: 820, marginTop: 10 }}>Lo vivimos. Por eso lo arreglamos.</h2>
            <p className="lead mx" style={{ maxWidth: 620, marginTop: 18 }}>No lo diseñamos en una oficina. Lo hicimos pensando en un viernes a las nueve de la noche, con el local lleno.</p>
          </div>
          <ol className="lpb-noche">
            {NOCHE.map(([h, t, antes, ahora]) => (
              <li key={h} data-rv>
                <div className="lpb-h"><b>{h}</b><span>{t}</span></div>
                <p className="lpb-antes">{antes}</p>
                <p className="lpb-ahora"><i><Check /></i>{ahora}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Punto de venta */}
      <section className="sec arena" id="pos" aria-labelledby="pos-t">
        <div className="w">
          <div className="c" data-rv>
            <div className="k">Punto de venta</div>
            <h2 id="pos-t" className="h2 mx" style={{ maxWidth: 820, marginTop: 10 }}>Una pantalla para todo el local.</h2>
            <p className="lead mx" style={{ maxWidth: 640, marginTop: 18 }}>Mesas, mesón, delivery y retiro juntos. Funciona en el computador, la tablet o el celular que ya tienes.</p>
          </div>
          <PosPestanas />
        </div>
      </section>

      {/* Tienda */}
      <section className="sec" id="tienda" aria-labelledby="tienda-t">
        <div className="w">
          <div className="lpb-big" data-rv>
            <div className="lpb-num">0<span>%</span></div>
            <div>
              <div className="k">Tienda online</div>
              <h2 id="tienda-t" className="h2" style={{ marginTop: 10 }}>de comisión. Cada peso es tuyo.</h2>
              <p className="lead" style={{ marginTop: 16 }}>Tus clientes piden en tu página, pagan con Webpay o Mercado Pago y el pedido llega a tu caja. Sin intermediarios.</p>
            </div>
          </div>
          <TiendaVitrina />
        </div>
      </section>

      {/* Que vuelvan */}
      <section className="sec crema" id="vuelvan" aria-labelledby="vuelvan-t">
        <div className="w row">
          <div className="rt" data-rv>
            <div className="k">Clientes que vuelven</div>
            <h2 id="vuelvan-t" className="h2" style={{ marginTop: 10 }}>El cliente que no volvió, ahora vuelve.</h2>
            <p className="lead">Ves quién dejó de venir y le llega un cupón solo. Sellos en Apple y Google Wallet, encuestas y avisos, sin que tengas que acordarte de nada.</p>
            <ul className="lpb-ok">
              <li><i><Check /></i>Ficha de cada cliente con lo que pide</li>
              <li><i><Check /></i>Cupón automático para que vuelva</li>
              <li><i><Check /></i>Ves cuánta plata volvió gracias a eso</li>
            </ul>
          </div>
          <div data-rv><RecuperacionVitrina /></div>
        </div>
      </section>

      {/* Manifiesto */}
      <section className="lpb-man" aria-labelledby="man-t">
        <div className="lpb-man-f"><Image src="/lp/cocinero.jpg" alt="Cocinero preparando un plato en la cocina de un restaurante" fill sizes="(max-width: 860px) 100vw, 50vw" /></div>
        <div className="lpb-man-t" data-rv>
          <span className="lpb-q" aria-hidden="true">“</span>
          <h2 id="man-t" className="h3">No somos una empresa de tecnología tratando de entender la gastronomía. Somos gente de restaurante que hizo la herramienta que siempre quiso tener.</h2>
          <p>Por eso lo configuras tú mismo, sin instaladores, y por eso funciona a las nueve de la noche con el local lleno.</p>
          <a className="btn" href="#prueba-gratis" data-trial>Pruébalo con tu local<Flecha /></a>
        </div>
      </section>

      {/* Módulos */}
      <section className="sec" id="modulos" aria-labelledby="mod-t">
        <div className="w">
          <h2 id="mod-t" className="h2" data-rv>Empieza con lo que necesitas. Suma el resto después.</h2>
          <p className="lead" style={{ maxWidth: 620, marginTop: 16 }} data-rv>Todo vive en el mismo panel. Activas un módulo y queda conectado con lo que ya tienes.</p>
          <div data-rv><Modulos /></div>
        </div>
      </section>

      {/* Precios y preguntas */}
      <section className="sec g" aria-labelledby="pre-t">
        <div className="w pq">
          <div data-rv>
            <h2 id="pre-t" className="h2">Precios de restaurante, no de banco.</h2>
            <p className="lead" style={{ marginTop: 16 }}>Paga solo lo que usas. Mes a mes, más IVA, sin permanencia.</p>
            <div className="pq-l">
              <Link href="/precios?ver=punto-de-venta"><span>Punto de venta</span><b>desde $19.900</b></Link>
              <Link href="/precios?ver=tienda-online"><span>Tienda online</span><b>desde $19.900</b></Link>
              <Link href="/precios?ver=carta-y-loyalty"><span>Carta QR</span><b>gratis</b></Link>
              <Link href="/precios?ver=carta-y-loyalty"><span>Loyalty</span><b>$19.900</b></Link>
            </div>
            <div className="pq-a"><Link className="btn" href="/precios">Ver todos los precios</Link><a className="lnk" href={WHATSAPP_URL} target="_blank" rel="noopener">Habla con nosotros por WhatsApp</a></div>
          </div>
          <div className="faq" data-rv>
            <h3 className="faq-t">Preguntas frecuentes</h3>
            {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
          </div>
        </div>
      </section>

      <Cierre />
      <BarraPrueba />
    </div>
  );
}

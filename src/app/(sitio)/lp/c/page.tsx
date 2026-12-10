// Experimento de la portada · variante C «StoryBrand» (dueño, dic 2026).
// Se muestra en quierocomer.com/ a una parte de los visitantes (src/proxy.ts); aquí no se indexa.
//
// Ordenada según el marco SB7 de «Building a StoryBrand» (Donald Miller): el héroe es el dueño, no QuieroComer.
//   1. Encabezado que pasa la «prueba del gruñido»: en 5 segundos se sabe qué es, cómo te mejora la vida y qué hacer.
//      Llamado directo (Prueba 7 días gratis) + llamado de transición (ver cómo funciona).
//   2. Lo que está en juego: el problema externo, el interno y el filosófico (el villano: el desorden y las comisiones).
//   3. Propuesta de valor: tres resultados concretos.
//   4. La guía: empatía («también tenemos restaurantes») y autoridad (locales reales, lo que se conecta).
//   5. El plan: tres pasos simples.
//   6. Éxito vs fracaso: cómo se ve tu local con y sin.
//   7. Precios y preguntas (el «cajón») y el llamado final.
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import PortadaEnVivo from "@/components/sitio/PortadaEnVivo";
import { PosPestanas, Revelar } from "@/components/sitio/Interactivos";
import { Cierre } from "@/components/sitio/Pie";
import { FAQ, WHATSAPP_URL } from "@/components/sitio/datos";
import ExpContador from "@/components/sitio/ExpContador";
import ComoFunciona from "@/components/sitio/lp/ComoFunciona";
import { BarraPrueba, Check, Equis, Flecha, Logos } from "@/components/sitio/lp/Comun";
import "@/components/sitio/lp/lp.css";

export const metadata: Metadata = {
  title: "QuieroComer — Vende más y trabaja con calma en tu restaurante",
  description: "Carta, caja, tienda online y clientes en un solo sistema. Deja de apagar incendios y vuelve a disfrutar tu local. Prueba 7 días gratis.",
  robots: { index: false, follow: true },
  alternates: { canonical: "https://quierocomer.com" },
};

const ic = (c: React.ReactNode) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{c}</svg>;

const PROBLEMAS: [titulo: string, texto: string][] = [
  ["Las apps se llevan tu plata", "Hasta un 30% de cada pedido de delivery, y el cliente queda siendo de ellas."],
  ["Todo está en lugares distintos", "La caja por un lado, la carta por otro, los pedidos en WhatsApp y el stock en un cuaderno."],
  ["Los clientes no vuelven", "Vienen una vez, les gusta, y nunca más sabes de ellos."],
];

const VALOR: [icono: React.ReactNode, titulo: string, texto: string][] = [
  [ic(<><path d="M3 17l6-6 4 4 8-8" /><path d="M14 7h7v7" /></>), "Vende más", "Tu propia tienda online sin comisión, una carta QR que vende y cupones que traen de vuelta a quien dejó de venir."],
  [ic(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>), "Recupera tus horas", "Un pedido entra una vez y llega solo a la caja, la cocina y la bodega. Nadie pasa datos a mano."],
  [ic(<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>), "Decide con números", "Ventas, platos estrella, márgenes y caja al día, desde el celular, estés donde estés."],
];

const PASOS: [titulo: string, texto: string][] = [
  ["Deja tus datos", "Toma un minuto. Sin tarjeta."],
  ["Entra a tu panel", "Te llega el acceso al correo, con todo activado y una carta de ejemplo."],
  ["Empieza a vender", "Tu QR, tu tienda y tu caja funcionando el mismo día."],
];

const SIN = ["Pagas comisión por cada pedido", "Anotas pedidos a mano y se pierden", "La caja no cuadra al cierre", "No sabes qué plato te deja plata", "El cliente que no vuelve, se olvida"];
const CON = ["Tu tienda propia con 0% de comisión", "Cada pedido llega solo a la cocina", "La caja cuadra sola por turno", "Ves el margen de cada plato", "Un cupón automático lo trae de vuelta"];

export default function VarianteC() {
  return (
    <div className="lpc">
      <Revelar />
      <ExpContador variante="c" />

      {/* 1. Encabezado: prueba del gruñido */}
      <section className="lpc-hero" aria-labelledby="c-t">
        <div className="w lpc-hero-in">
          <div className="lpc-hero-t">
            <span className="lpc-ey">Software para restaurantes, cafés y dark kitchens</span>
            <h1 id="c-t" className="h1">Vende más. <em>Trabaja con calma.</em></h1>
            <p className="lead">Carta, caja, tienda online y clientes en un solo sistema, para que dejes de apagar incendios y vuelvas a disfrutar tu restaurante.</p>
            <div className="lpc-ctas">
              <a className="btn lg" href="#prueba-gratis" data-trial>Prueba 7 días gratis</a>
              <a className="btn lg gh" href="#como">Cómo funciona</a>
            </div>
            <ul className="lpc-fine"><li><Check />Sin tarjeta</li><li><Check />Todo activado</li><li><Check />Sin permanencia</li></ul>
          </div>
          <div className="lpc-hero-v"><PortadaEnVivo /></div>
        </div>
      </section>

      <Logos />

      {/* 2. Lo que está en juego */}
      <section className="sec lpc-stakes" aria-labelledby="st-t">
        <div className="w">
          <div className="c" data-rv>
            <div className="k">Lo que está en juego</div>
            <h2 id="st-t" className="h2 mx" style={{ maxWidth: 860, marginTop: 10 }}>Hoy tu restaurante te maneja a ti.</h2>
          </div>
          <div className="lpc-prob">
            {PROBLEMAS.map(([t, x]) => <div key={t} data-rv><i><Equis /></i><b>{t}</b><span>{x}</span></div>)}
          </div>
          <div className="lpc-sent" data-rv>
            <p>Y al final del día terminas agotado, <b>sin saber si de verdad ganaste plata</b>.</p>
            <p className="lpc-fil">Quien cocina bien merece que le vaya bien.</p>
          </div>
        </div>
      </section>

      {/* 3. Propuesta de valor */}
      <section className="sec g" aria-labelledby="va-t">
        <div className="w">
          <div className="c" data-rv>
            <div className="k">Lo que cambia</div>
            <h2 id="va-t" className="h2 mx" style={{ maxWidth: 820, marginTop: 10 }}>Un solo sistema. Tres cambios que se notan.</h2>
          </div>
          <div className="lpc-val">
            {VALOR.map(([i, t, x]) => <div key={t} data-rv><span className="lpc-vi">{i}</span><h3>{t}</h3><p>{x}</p></div>)}
          </div>
        </div>
      </section>

      {/* 4. La guía: empatía y autoridad */}
      <section className="sec" aria-labelledby="gu-t">
        <div className="w row lpc-guia">
          <div className="lpc-guia-f" data-rv><Image src="/lp/chef.jpg" alt="Cocinero trabajando en la cocina de un restaurante" fill sizes="(max-width: 860px) 100vw, 45vw" /></div>
          <div data-rv>
            <div className="k">Te entendemos</div>
            <h2 id="gu-t" className="h2" style={{ marginTop: 10 }}>Sabemos cómo se siente. También tenemos restaurantes.</h2>
            <p className="lead" style={{ marginTop: 18 }}>QuieroComer nació administrando locales: la hora punta, la caja que no cuadra, el proveedor que no llegó. Hicimos la herramienta que nosotros necesitábamos.</p>
            <ul className="lpc-auth">
              <li><b>Todo conectado</b><span>Caja, cocina, bodega, carta, tienda y clientes</span></li>
              <li><b>Webpay y Mercado Pago</b><span>Pagos online en tu tienda propia</span></li>
              <li><b>Uber Eats, PedidosYa y Rappi</b><span>Llegan directo a tu caja</span></li>
              <li><b>Hecho en Chile</b><span>Soporte por WhatsApp, en tu idioma</span></li>
            </ul>
          </div>
        </div>
      </section>

      {/* Cómo funciona: por dónde llega el pedido → tu restaurante → todo se mueve solo */}
      <section className="sec lpc-como" id="como" aria-labelledby="co-t">
        <div className="w c">
          <div className="k">Cómo funciona</div>
          <h2 id="co-t" className="h2 mx" style={{ maxWidth: 820, marginTop: 10 }}>Todos tus pedidos, <em className="lcf-em">en un solo lugar.</em></h2>
          <p className="lcf-sub">Desde la mesa, tu tienda o las apps: cada pedido entra a tu restaurante y todo se mueve solo. Toca un canal y míralo.</p>
          <ComoFunciona />
        </div>
      </section>

      {/* 5. El plan */}
      <section className="sec dkz lpc-plan" id="plan" aria-labelledby="pl-t">
        <div className="w">
          <div className="c" data-rv>
            <div className="k">Así de simple</div>
            <h2 id="pl-t" className="h2 mx" style={{ maxWidth: 760, marginTop: 10 }}>Empieza hoy en tres pasos.</h2>
          </div>
          <ol className="lpc-pasos">
            {PASOS.map(([t, x], i) => <li key={t} data-rv><span>{i + 1}</span><b>{t}</b><p>{x}</p></li>)}
          </ol>
          <div className="c" style={{ marginTop: 48 }} data-rv><a className="btn lg" href="#prueba-gratis" data-trial>Empezar mi prueba gratis<Flecha /></a></div>
        </div>
      </section>

      {/* Explicación: así se ve */}
      <section className="sec arena" aria-labelledby="ve-t">
        <div className="w">
          <div className="c" data-rv>
            <div className="k">Así se ve por dentro</div>
            <h2 id="ve-t" className="h2 mx" style={{ maxWidth: 820, marginTop: 10 }}>Todo tu local en una pantalla.</h2>
            <p className="lead mx" style={{ maxWidth: 640, marginTop: 18 }}>Mesas, mesón, delivery y retiro llegan al mismo lugar. Tu equipo sabe qué preparar y tú sabes cuánto vendes.</p>
          </div>
          <PosPestanas />
        </div>
      </section>

      {/* 6. Éxito vs fracaso */}
      <section className="sec g" aria-labelledby="ef-t">
        <div className="w">
          <div className="c" data-rv>
            <div className="k">Tú eliges</div>
            <h2 id="ef-t" className="h2 mx" style={{ maxWidth: 820, marginTop: 10 }}>Dos formas de terminar el mes.</h2>
          </div>
          <div className="lpc-vs">
            <div className="lpc-sin" data-rv><h3>Seguir como hoy</h3><ul>{SIN.map((x) => <li key={x}><i><Equis /></i>{x}</li>)}</ul></div>
            <div className="lpc-con" data-rv><h3>Con QuieroComer</h3><ul>{CON.map((x) => <li key={x}><i><Check /></i>{x}</li>)}</ul>
              <a className="btn" href="#prueba-gratis" data-trial>Quiero esto para mi local<Flecha /></a></div>
          </div>
        </div>
      </section>

      {/* 7. Precios y preguntas */}
      <section className="sec" aria-labelledby="pre-t">
        <div className="w pq">
          <div data-rv>
            <h2 id="pre-t" className="h2">Paga solo por lo que usas.</h2>
            <p className="lead" style={{ marginTop: 16 }}>Contrata una parte o arma tu plan completo. Mes a mes, más IVA, sin permanencia.</p>
            <div className="pq-l">
              <Link href="/precios?ver=punto-de-venta"><span>Punto de venta</span><b>desde $19.900</b></Link>
              <Link href="/precios?ver=tienda-online"><span>Tienda online</span><b>desde $19.900</b></Link>
              <Link href="/precios?ver=carta-y-loyalty"><span>Carta QR</span><b>gratis</b></Link>
              <Link href="/precios?ver=carta-y-loyalty"><span>Loyalty</span><b>$19.900</b></Link>
            </div>
            <div className="pq-a"><Link className="btn" href="/precios">Ver todos los precios</Link><a className="lnk" href={WHATSAPP_URL} target="_blank" rel="noopener">Escríbenos por WhatsApp</a></div>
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

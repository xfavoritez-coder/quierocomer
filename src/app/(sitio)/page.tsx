import Modulos from "@/components/sitio/Modulos";
import EnVivo from "@/components/sitio/EnVivo";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import PortadaEnVivo from "@/components/sitio/PortadaEnVivo";
import { CartaInteractiva, PosPestanas, Revelar } from "@/components/sitio/Interactivos";
import Ecosistema from "@/components/sitio/Ecosistema";
import { TiendaVitrina, VolverVitrina } from "@/components/sitio/Vitrinas";
import { Cierre } from "@/components/sitio/Pie";
import { FAQ, WHATSAPP_URL } from "@/components/sitio/datos";

const TITULO = "QuieroComer — Software para restaurantes: carta digital, punto de venta, tienda online y fidelización";
const DESC = "Carta digital, punto de venta, tienda online, fidelización y reportes conectados en una sola plataforma. Vende más, trabaja más ordenado y haz que tus clientes vuelvan. Prueba 7 días gratis.";

export const metadata: Metadata = {
  title: TITULO,
  description: DESC,
  keywords: ["software restaurante Chile", "punto de venta restaurante", "carta digital QR", "tienda online restaurante sin comisión", "programa de fidelización restaurante", "sistema para restaurantes", "QuieroComer"],
  openGraph: { title: TITULO, description: DESC, url: "https://quierocomer.com", siteName: "QuieroComer", locale: "es_CL", type: "website" },
  twitter: { card: "summary_large_image", title: TITULO, description: DESC },
  alternates: { canonical: "https://quierocomer.com" },
};

const LOGOS = ["Hand Roll", "Horus Vegan", "Juana la Brava", "Alleria Pizza", "El Menú de la Esquina", "Guffsushi Nikkei", "La Oveja Negra", "Entre Pisco y Pebre", "Cuartel 50"];



const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "Organization", name: "QuieroComer", url: "https://quierocomer.com", logo: "https://quierocomer.com/logo.png" },
    {
      "@type": "SoftwareApplication", name: "QuieroComer", applicationCategory: "BusinessApplication", operatingSystem: "Web",
      description: DESC, offers: { "@type": "Offer", price: "19900", priceCurrency: "CLP" },
    },
    { "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
  ],
};

export default function Inicio() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Revelar />

      {/* Portada */}
      <section className="hero">
        <Image src="/lp/salon.jpg" alt="" fill priority sizes="100vw" className="hero-bg" />
        <div className="w c">
          <div className="ey">Para restaurantes, cafés, bares y dark kitchens</div>
          <h1 className="h1">Todo tu restaurante. En un solo lugar.</h1>
          <p className="lead">Carta digital, punto de venta, tienda online y fidelización conectados. Vende más, trabaja más ordenado y haz que tus clientes vuelvan.</p>
          <div className="ctas"><a className="btn lg" href="#prueba-gratis" data-trial>Prueba 7 días gratis</a></div>
          <div className="fine">Todo activado · Sin tarjeta · Sin permanencia</div>
          <PortadaEnVivo />
        </div>
      </section>

      {/* Clientes */}
      <section className="clients" aria-label="Locales que usan QuieroComer">
        <div className="w"><p>Locales que ya venden con QuieroComer</p></div>
        <div className="mq">
          <div className="mq-t">
            {/* 4 vueltas de logos y se desplaza la mitad: el carrusel nunca deja espacio en blanco, ni en pantallas anchas. */}
            {[...LOGOS, ...LOGOS, ...LOGOS, ...LOGOS].map((n, i) => (
              <div className="lgc" key={i} aria-hidden={i >= LOGOS.length || undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/lp/lg${(i % LOGOS.length) + 1}.png`} alt={i < LOGOS.length ? n : ""} width={44} height={44} loading="lazy" />
                <span>{n}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Ecosistema: entra un pedido y todo se mueve solo */}
      <section className="sec dkz eco-sec" id="conectado" aria-labelledby="cnx-t">
        <div className="w">
          <div className="eco-head c" data-rv>
            <div className="k">Ecosistema</div>
            <h2 id="cnx-t" className="h2 mx" style={{ marginTop: 10, maxWidth: 960 }}>Entra un pedido. Todo se mueve solo.</h2>
            <p className="lead mx">Caja, cocina, bodega, carta y clientes hablan entre sí, sin que nadie pase datos de un lado a otro.</p>
          </div>
          <Ecosistema />
        </div>
      </section>

      {/* 01 Gestiona: punto de venta */}
      <section className="sec arena" id="pos" aria-labelledby="pos-t">
        <div className="w">
          <div className="c" data-rv>
            <div className="k">Punto de venta y gestión</div>
            <h2 id="pos-t" className="h2 mx" style={{ maxWidth: 820, marginTop: 10 }}>Controla toda tu operación desde un solo lugar.</h2>
            <p className="lead mx" style={{ maxWidth: 640, marginTop: 18 }}>Mesas, mesón, delivery y retiro llegan a la misma pantalla. Tu equipo sabe qué preparar y tú sabes cuánto vendes.</p>
          </div>
          <PosPestanas />
          <div className="trio">
            <div><i aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="2.5" y="4" width="13" height="10" rx="1.8" /><path d="M6 18h6M9 14v4" /><rect x="16" y="8" width="5.5" height="12" rx="1.4" /></svg></i><b>Funciona en lo que ya tienes</b><span>Computador, tablet o celular. Abres el navegador y listo, sin instalar nada.</span></div>
            <div><i aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></svg></i><b>Se agota y se quita solo</b><span>Marcas un plato agotado y desaparece al instante de la carta, la tienda y las apps de delivery.</span></div>
            <div><i aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="2.2" /><path d="M3 10.5h18M7 15h3" /><path d="M8.5 3.5h7" /></svg></i><b>Cierra la caja en segundos</b><span>Turnos, efectivo, tarjeta y propinas cuadrados al final del día.</span></div>
          </div>
        </div>
      </section>

      {/* 02 Vende sin intermediarios: tienda */}
      <section className="sec" id="tienda" aria-labelledby="tienda-t">
        <div className="w">
          <div className="c" data-rv>
            <div className="k">Tienda online</div>
            <h2 id="tienda-t" className="h2 mx" style={{ maxWidth: 820, marginTop: 10 }}>Convierte tu restaurante en su propio canal de ventas.</h2>
            <p className="lead mx" style={{ maxWidth: 620, marginTop: 18 }}>Tus clientes piden en tu página, pagan online y el pedido llega a tu punto de venta. Cada peso es tuyo.</p>
            <EnVivo cual="tienda" />
          </div>
          <TiendaVitrina />
          <div className="perks2"><span><i>✓</i><em><b>0%</b> de comisión por pedido</em></span><span><i>✓</i><em>Pagos con <b>Webpay</b> y Mercado Pago</em></span><span><i>✓</i><em>Los datos de tus clientes son <b>tuyos</b></em></span></div>
        </div>
      </section>

      {/* 03 Transforma tu carta */}
      <section className="sec g" id="carta" aria-labelledby="carta-t">
        <div className="w">
          <div className="c" data-rv>
            <div className="k">Carta digital</div>
            <h2 id="carta-t" className="h2 mx" style={{ maxWidth: 760, marginTop: 10 }}>Mucho más que una carta QR. Una carta que vende.</h2>
            <p className="lead mx" style={{ maxWidth: 600, marginTop: 18 }}>Escanean el QR de la mesa y ven cada plato con su foto. Tú la cambias desde el celular cuando quieras.</p>
            <EnVivo cual="carta" />
          </div>
          <CartaInteractiva />
        </div>
      </section>

      {/* 04 Haz que vuelvan: marketing y fidelización */}
      <section className="sec crema" id="vuelvan" aria-labelledby="vuelvan-t">
        <div className="w row">
          <div className="rt" data-rv>
            <div className="k">Fidelización y marketing</div>
            <h2 id="vuelvan-t" className="h2" style={{ marginTop: 10 }}>No solo registra ventas. Te ayuda a generar las próximas.</h2>
            <p className="lead">Camila lleva 45 días sin venir. QuieroComer lo nota y le manda un cupón para que vuelva. Tú no haces nada.</p>
            <div className="vu-g">
              <div><i aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg></i><b>Ficha de cada cliente</b><span>Pedidos de todos tus canales</span></div>
              <div><i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 8v4l3 2" /></svg></i><b>Recuperación automática</b><span>Encuesta y cupón de regreso</span></div>
              <div><i aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M3 10h18" /><circle cx="8" cy="15" r="1.2" /><circle cx="12" cy="15" r="1.2" /></svg></i><b>Sellos en el Wallet</b><span>Apple Wallet y Google Wallet</span></div>
              <div><i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg></i><b>Avisos y encuestas</b><span>A frecuentes, inactivos y cumpleaños</span></div>
            </div>
            <EnVivo cual="loyalty" className="izq" />
          </div>
          <div data-rv><VolverVitrina tarjeta={false} /></div>
        </div>
      </section>

      {/* Más módulos */}
      <section className="sec" id="modulos" aria-labelledby="mod-t">
        <div className="w">
          <h2 id="mod-t" className="h2" data-rv>Y suma lo que necesites.</h2>
          <p className="lead" style={{ maxWidth: 620, marginTop: 16 }} data-rv>Todo vive en el mismo panel. Activas un módulo y se conecta con lo que ya tienes.</p>
          <div data-rv><Modulos /></div>
        </div>
      </section>

      {/* Origen */}
      <section className="sec g origen" aria-labelledby="ori-t">
        <div className="w row">
          <div className="ori-f" data-rv>
            <Image src="/lp/cocinero.jpg" alt="Cocinero preparando un plato en la cocina de un restaurante" fill sizes="(max-width: 860px) 100vw, 50vw" />
          </div>
          <div className="rt" data-rv>
            <h2 id="ori-t" className="h2">Creado por restauranteros, para restauranteros.</h2>
            <p className="lead">QuieroComer nace de la experiencia de administrar restaurantes: la hora punta, la caja que no cuadra, el cliente que no volvió. No somos una empresa de tecnología tratando de entender la gastronomía; conocemos la operación desde dentro.</p>
            <p className="lead">Por eso está hecho para usarse a las nueve de la noche con el local lleno, y por eso lo configuras tú mismo, sin instaladores.</p>
          </div>
        </div>
      </section>

      {/* Precios y preguntas */}
      <section className="sec" aria-labelledby="pre-t">
        <div className="w pq">
          <div data-rv>
            <h2 id="pre-t" className="h2">Paga solo por lo que usas.</h2>
            <p className="lead" style={{ marginTop: 16 }}>Contrata una parte o arma tu plan completo. Precios mensuales más IVA, sin permanencia.</p>
            <div className="pq-l">
              <Link href="/precios?ver=punto-de-venta"><span>Punto de venta</span><b>desde $19.900</b></Link>
              <Link href="/precios?ver=tienda-online"><span>Tienda online</span><b>desde $19.900</b></Link>
              <Link href="/precios?ver=modulos"><span>Menú digital</span><b>$25.900</b></Link>
              <Link href="/precios?ver=modulos"><span>Loyalty</span><b>$15.900</b></Link>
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
    </>
  );
}

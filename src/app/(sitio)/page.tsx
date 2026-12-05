import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import PortadaEnVivo from "@/components/sitio/PortadaEnVivo";
import { CartaInteractiva, PosPestanas, Revelar } from "@/components/sitio/Interactivos";
import Conectado from "@/components/sitio/Conectado";
import { TiendaVitrina, VolverVitrina, SucursalesVitrina } from "@/components/sitio/Vitrinas";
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

const PILARES: [id: string, t: string, d: string][] = [
  ["pos", "Gestiona tu restaurante", "Punto de venta, mesas, cocina, inventario y reportes."],
  ["tienda", "Vende sin intermediarios", "Tu tienda online y pedidos por WhatsApp, sin comisión."],
  ["carta", "Transforma tu carta", "Una carta QR con fotos, idiomas y sugerencias que venden."],
  ["vuelvan", "Haz que tus clientes vuelvan", "Tarjeta de sellos, segmentos y cupones automáticos."],
];

const MAS: [t: string, d: string][] = [
  ["Inventario y bodega", "Stock por insumo, recetas con su costo y margen, compras, proveedores y mermas."],
  ["Finanzas y conciliación bancaria", "Flujo de caja, gastos por categoría y el cruce de tus ventas con lo que llega al banco."],
  ["App propia", "Tu app con tu marca en App Store y Google Play, con notificaciones para tus clientes."],
  ["Pedidos por WhatsApp", "Tu carta lista para que te pidan por chat, sin anotar a mano."],
  ["Apps de delivery", "Los pedidos de Uber Eats, PedidosYa y Rappi entran directo a tu punto de venta."],
  ["Boletas electrónicas", "Boletas y facturas válidas ante el SII desde la misma venta."],
];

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
            {[...LOGOS, ...LOGOS].map((n, i) => (
              <div className="lgc" key={i} aria-hidden={i >= LOGOS.length || undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/lp/lg${(i % LOGOS.length) + 1}.png`} alt={i < LOGOS.length ? n : ""} width={44} height={44} loading="lazy" />
                <span>{n}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Ecosistema: los cuatro pilares */}
      <section className="sec eco" aria-labelledby="eco-t">
        <div className="w">
          <h2 id="eco-t" className="h2 eco-h" data-rv>Todo lo que necesitas para hacer crecer tu restaurante.</h2>
          <div className="pil" data-rv>
            {PILARES.map(([id, t, d], i) => (
              <a key={id} href={`#${id}`} className="pil-i"><span className="pil-n">0{i + 1}</span><b>{t}</b><span>{d}</span></a>
            ))}
          </div>
        </div>
      </section>

      {/* 01 Gestiona: punto de venta */}
      <section className="sec dkz" id="pos" aria-labelledby="pos-t">
        <div className="w">
          <div className="c" data-rv>
            <div className="k">Punto de venta y gestión</div>
            <h2 id="pos-t" className="h2 mx" style={{ maxWidth: 820, marginTop: 10 }}>Controla toda tu operación desde un solo lugar.</h2>
            <p className="lead mx" style={{ maxWidth: 640, marginTop: 18 }}>Mesas, mesón, delivery y retiro llegan a la misma pantalla. Tu equipo sabe qué preparar y tú sabes cuánto vendes.</p>
          </div>
          <PosPestanas />
          <div className="trio">
            <div><b>Funciona en lo que ya tienes</b><span>Computador, tablet o celular. Abres el navegador y listo.</span></div>
            <div><b>Cocina sin papel</b><span>La comanda llega a la pantalla de cocina con su tiempo.</span></div>
            <div><b>Cierra la caja en segundos</b><span>Turnos, efectivo, tarjeta y propinas cuadrados al final del día.</span></div>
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
          </div>
          <TiendaVitrina />
          <div className="perks2"><span><i>✓</i><b>0%</b> de comisión por pedido</span><span><i>✓</i>Pagos con <b>Webpay</b> y Mercado Pago</span><span><i>✓</i>Los datos de tus clientes son <b>tuyos</b></span></div>
        </div>
      </section>

      {/* 03 Transforma tu carta */}
      <section className="sec g" id="carta" aria-labelledby="carta-t">
        <div className="w">
          <div className="c" data-rv>
            <div className="k">Carta digital</div>
            <h2 id="carta-t" className="h2 mx" style={{ maxWidth: 760, marginTop: 10 }}>Mucho más que una carta QR. Una carta que vende.</h2>
            <p className="lead mx" style={{ maxWidth: 600, marginTop: 18 }}>Escanean el QR de la mesa y ven cada plato con su foto. Tú la cambias desde el celular cuando quieras.</p>
          </div>
          <CartaInteractiva />
        </div>
      </section>

      {/* Una venta. Todo conectado. */}
      <section className="sec cnx-sec" id="conectado" aria-labelledby="cnx-t">
        <div className="w">
          <div className="cnx-head" data-rv>
            <h2 id="cnx-t" className="h2">Una venta. Todo conectado.</h2>
            <p className="lead">No son herramientas sueltas. Un solo pedido mueve tu caja, tu cocina, tu bodega y tus clientes, sin que nadie tenga que pasar datos de un lado a otro.</p>
          </div>
          <Conectado />
        </div>
      </section>

      {/* 04 Haz que vuelvan: marketing y fidelización */}
      <section className="sec g" id="vuelvan" aria-labelledby="vuelvan-t">
        <div className="w row">
          <div className="rt" data-rv>
            <div className="k">Fidelización y marketing</div>
            <h2 id="vuelvan-t" className="h2" style={{ marginTop: 10 }}>No solo registra ventas. Te ayuda a generar las próximas.</h2>
            <p className="lead">Camila pedía cada 9 días y lleva 45 sin pedir. QuieroComer la detecta, le pregunta por qué dejó de venir y le manda un cupón para que vuelva, sin que tengas que revisar una planilla.</p>
            <ul>
              <li>Ficha de cada cliente con sus pedidos de todos los canales</li>
              <li>Recuperación automática por correo: encuesta y cupón de regreso</li>
              <li>Avisos a la tarjeta de sellos: a frecuentes, inactivos o de cumpleaños</li>
              <li>Tarjeta de sellos en Apple Wallet y Google Wallet</li>
              <li>Encuestas después de cada pedido</li>
            </ul>
          </div>
          <div data-rv><VolverVitrina /></div>
        </div>
      </section>

      {/* Multisucursal */}
      <section className="sec" id="sucursales" aria-labelledby="suc-t">
        <div className="w row rev">
          <div className="rt" data-rv>
            <div className="k">Para cadenas y franquicias</div>
            <h2 id="suc-t" className="h2" style={{ marginTop: 10 }}>Un local o cien. Todo bajo control.</h2>
            <p className="lead">Mira todas tus sucursales juntas o una por una, compara cómo le va a cada una y decide quién entra a qué.</p>
            <ul>
              <li>Reportes de todas las sucursales juntas</li>
              <li>Comparación de ventas por sucursal</li>
              <li>Usuarios y permisos por local</li>
              <li>Cambias de sucursal en un toque</li>
              <li>20% de descuento por cada sucursal adicional</li>
            </ul>
          </div>
          <div data-rv><SucursalesVitrina /></div>
        </div>
      </section>

      {/* Más módulos */}
      <section className="sec g" id="modulos" aria-labelledby="mod-t">
        <div className="w">
          <h2 id="mod-t" className="h2" data-rv>Y suma lo que necesites.</h2>
          <p className="lead" style={{ maxWidth: 620, marginTop: 16 }} data-rv>Todo vive en el mismo panel. Activas un módulo y se conecta con lo que ya tienes.</p>
          <div className="mas" data-rv>
            {MAS.map(([t, d]) => <div key={t}><b>{t}</b><span>{d}</span></div>)}
          </div>
        </div>
      </section>

      {/* Origen */}
      <section className="sec origen" aria-labelledby="ori-t">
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
      <section className="sec g" aria-labelledby="pre-t">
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

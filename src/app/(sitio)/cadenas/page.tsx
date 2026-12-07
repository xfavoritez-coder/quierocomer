import type { Metadata } from "next";
import { Revelar } from "@/components/sitio/Interactivos";
import { SucursalesVitrina } from "@/components/sitio/Vitrinas";
import { Cierre } from "@/components/sitio/Pie";
import { WHATSAPP } from "@/components/sitio/datos";

const TITULO = "Software para cadenas de restaurantes y franquicias | QuieroComer";
const DESC = "Todas tus sucursales en un solo panel: ventas consolidadas, vista por marca, equipo y permisos por local, clientes unidos y 20% de descuento por cada sucursal adicional.";

export const metadata: Metadata = {
  title: TITULO,
  description: DESC,
  alternates: { canonical: "https://quierocomer.com/cadenas" },
  openGraph: { title: TITULO, description: DESC, url: "https://quierocomer.com/cadenas", siteName: "QuieroComer", locale: "es_CL", type: "website" },
};

const WA = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent("Hola, tengo una cadena de restaurantes y quiero cotizar QuieroComer para mis sucursales.")}`;

const FLECHA = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

const PREGUNTAS: [string, string][] = [
  ["¿Desde cuántos locales conviene?", "Desde la segunda sucursal. Cada local adicional tiene 20% de descuento sobre su plan y todo queda en un mismo panel y un mismo pago."],
  ["¿Puedo manejar varias marcas?", "Sí. Agrupas tus sucursales por marca y ves los reportes y clientes de una marca completa, de todas juntas o de un solo local."],
  ["¿Hay permanencia o contrato?", "No. Pagas mes a mes y puedes sumar o quitar sucursales cuando quieras."],
];

export default function Cadenas() {
  return (
    <>
      <Revelar />

      {/* Portada */}
      <section className="cd-hero" aria-labelledby="cd-t">
        <div className="cd-glow" aria-hidden="true" />
        <div className="w cd-hero-in">
          <div className="cd-hero-t">
            <span className="cd-pill"><i aria-hidden="true" />Para cadenas y franquicias</span>
            <h1 id="cd-t" className="cd-h1">Todas tus sucursales.<br /><em>Un solo panel.</em></h1>
            <p className="cd-lead">Ventas, equipo y clientes de toda tu cadena, en vivo y en un mismo lugar.</p>
            <div className="cd-ctas">
              <a className="btn lg" href={WA} target="_blank" rel="noopener">Cotiza para tu cadena{FLECHA}</a>
              <a className="cd-gh" href="#prueba-gratis" data-trial>Prueba 7 días gratis</a>
            </div>
            <ul className="cd-dato">
              <li><b>20%</b><span>de descuento por cada sucursal adicional</span></li>
              <li><b>1</b><span>panel, un login y un solo pago</span></li>
              <li><b>0</b><span>permanencia ni contrato</span></li>
            </ul>
          </div>
          <div className="cd-hero-v">
            <SucursalesVitrina />
            <div className="cd-flot a" aria-hidden="true"><i className="ok" /><span><b>Providencia</b><small>Ventas de hoy</small></span><em>$1.482.300</em></div>
            <div className="cd-flot b" aria-hidden="true"><i className="wa" /><span><b>Ñuñoa</b><small>Stock bajo · Palta</small></span></div>
          </div>
        </div>
      </section>

      {/* 01 Vista por sucursal o marca */}
      <section className="sec g" aria-labelledby="cd-1">
        <div className="w row">
          <div className="rt" data-rv>
            <div className="k">Vista de la cadena</div>
            <h2 id="cd-1" className="h2" style={{ marginTop: 10 }}>Cambia de local en un clic. O míralos todos juntos.</h2>
            <p className="lead">Una sucursal, una marca o toda la cadena. Todo se ajusta al instante.</p>
          </div>
          <div data-rv>
            <div className="win cd-sel">
              <div className="win-bar"><i /><i /><i /><span>Elegir sucursal</span></div>
              <div className="cd-sel-in">
                <div className="cd-sel-r on"><span className="cd-ic t">★</span><span><b>Todas las sucursales</b><small>6 locales · 2 marcas</small></span><em>$58,4 M</em></div>
                <div className="cd-sel-g">Sushi Nami</div>
                <div className="cd-sel-r"><span className="cd-ic">SN</span><span><b>Todas · Sushi Nami</b><small>4 locales</small></span><em>$41,2 M</em></div>
                <div className="cd-sel-r sub"><span className="cd-dot" /><span><b>Providencia</b></span><em>$14,8 M</em></div>
                <div className="cd-sel-r sub"><span className="cd-dot" /><span><b>Las Condes</b></span><em>$12,1 M</em></div>
                <div className="cd-sel-r sub"><span className="cd-dot" /><span><b>Ñuñoa</b></span><em>$8,6 M</em></div>
                <div className="cd-sel-g">Pizzería Forno</div>
                <div className="cd-sel-r"><span className="cd-ic b">PF</span><span><b>Todas · Pizzería Forno</b><small>2 locales</small></span><em>$17,2 M</em></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 02 Equipo y permisos */}
      <section className="sec" aria-labelledby="cd-2">
        <div className="w row rev">
          <div className="rt" data-rv>
            <div className="k">Equipo y permisos</div>
            <h2 id="cd-2" className="h2" style={{ marginTop: 10 }}>Cada encargado ve solo lo suyo.</h2>
            <p className="lead">Acceso por rol y por sucursal. Tú lo ves todo.</p>
          </div>
          <div data-rv>
            <div className="win cd-eq">
              <div className="win-bar"><i /><i /><i /><span>Usuarios · Todas las sucursales</span></div>
              <div className="cd-eq-in">
                {([
                  ["CR", "Carla Reyes", "Administradora", ["Providencia", "Las Condes"], "a"],
                  ["MS", "Matías Soto", "Cajero", ["Ñuñoa"], "b"],
                  ["JP", "Javiera Pino", "Garzona", ["Providencia", "Ñuñoa"], "c"],
                  ["DV", "Diego Vera", "Cocina", ["Forno Vitacura"], "d"],
                ] as [string, string, string, string[], string][]).map(([ini, n, r, s, c]) => (
                  <div className="cd-eq-r" key={n}>
                    <span className={`cd-av ${c}`}>{ini}</span>
                    <span className="cd-eq-n"><b>{n}</b><small>{r}</small></span>
                    <span className="cd-eq-s">{s.map((x) => <i key={x}>{x}</i>)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 03 Clientes unidos */}
      <section className="sec crema" aria-labelledby="cd-3">
        <div className="w row">
          <div className="rt" data-rv>
            <div className="k">Clientes de la cadena</div>
            <h2 id="cd-3" className="h2" style={{ marginTop: 10 }}>Un cliente, aunque visite tres locales.</h2>
            <p className="lead">Todas sus compras en una sola ficha, en cualquier local o canal.</p>
          </div>
          <div data-rv>
            <div className="cd-cli">
              <div className="cd-cli-h"><span className="cd-av a lg">VM</span><span><b>Valentina Muñoz</b><small>Cliente desde marzo · 3 sucursales</small></span><span className="cd-tag">Frecuente</span></div>
              <div className="cd-cli-k">
                <div><small>Compras</small><b>27</b></div>
                <div><small>Total gastado</small><b>$512.400</b></div>
                <div><small>Ticket prom.</small><b>$18.980</b></div>
              </div>
              <div className="cd-cli-l">
                <div><i className="a" /><span><b>Providencia</b><small>Mesa · hace 2 días</small></span><em>$24.900</em></div>
                <div><i className="b" /><span><b>Las Condes</b><small>Tienda online · hace 9 días</small></span><em>$19.300</em></div>
                <div><i className="c" /><span><b>Ñuñoa</b><small>Retiro · hace 15 días</small></span><em>$15.800</em></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 04 Copiar a otras sucursales y un solo pago */}
      <section className="sec" aria-labelledby="cd-4">
        <div className="w">
          <div className="c" data-rv>
            <div className="k">Operación de cadena</div>
            <h2 id="cd-4" className="h2 mx" style={{ maxWidth: 760, marginTop: 10 }}>Lo haces una vez. Sirve en todos tus locales.</h2>
          </div>
          <div className="cd-grid" data-rv>
            <div><i aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2.5" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></svg></i><b>Copia ofertas</b><span>Una promoción, en todos tus locales con un clic.</span></div>
            <div><i aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M3 10h18M7 15h4" /></svg></i><b>Un solo pago mensual</b><span>Todas tus sucursales, una sola cuenta.</span></div>
            <div><i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 5-6" /></svg></i><b>Compara sucursales</b><span>Cada local lado a lado.</span></div>
          </div>
        </div>
      </section>

      {/* Precio */}
      <section className="sec g" aria-labelledby="cd-pr">
        <div className="w cd-pr">
          <div data-rv>
            <div className="k">Precio para cadenas</div>
            <h2 id="cd-pr" className="h2" style={{ marginTop: 10 }}>Más locales, menos pagas por cada uno.</h2>
            <p className="lead" style={{ marginTop: 18 }}>Desde la segunda sucursal, 20% de descuento en cada una.</p>
            <div className="cd-pr-a">
              <a className="btn lg" href={WA} target="_blank" rel="noopener">Cotiza para tu cadena{FLECHA}</a>
              <a className="lnk" href="/precios">Ver precios</a>
            </div>
          </div>
          <div className="cd-esc" data-rv aria-label="La sucursal 1 paga el 100% de su plan; de la 2 en adelante, el 80%.">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className={n === 1 ? "p" : ""}>
                <span className="cd-esc-b" style={{ height: n === 1 ? "100%" : "80%" }}><em>{n === 1 ? "100%" : "80%"}</em></span>
                <small>Local {n}</small>
              </div>
            ))}
            <p className="cd-esc-n"><b>−20%</b> desde la segunda sucursal</p>
          </div>
        </div>
      </section>

      {/* Preguntas */}
      <section className="sec" aria-labelledby="cd-faq">
        <div className="w faq-c">
          <h2 id="cd-faq" className="h2" data-rv>Preguntas de cadenas.</h2>
          <div className="faq" style={{ marginTop: 28 }} data-rv>
            {PREGUNTAS.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
          </div>
        </div>
      </section>

      <Cierre />
    </>
  );
}

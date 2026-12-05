// Plantilla de las páginas de producto (/carta-digital, /tienda-online, …). Server component: el contenido de cada
// producto vive en contenido.tsx y aquí solo se arma la página con su ritmo (portada, destacados, cifras, filas,
// grilla, para quién, precio, preguntas, «funciona mejor junto» y cierre).
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import Icono from "../Iconos";
import { Cierre } from "../Pie";
import { Revelar } from "../Interactivos";
import { clp, WHATSAPP_URL, type IconoId, type Plan } from "../datos";
import Carrusel from "./Carrusel";
import { PRODUCTOS_PAGINA } from "./indice";

export type Destacado = { t: string; d: string; media: React.ReactNode; tipo?: "foto" | "mock" | "captura" };
export type Fila = { k: string; t: string; d: string; items: string[]; media: React.ReactNode };
export type Producto = {
  slug: string;
  icono: IconoId;
  nombre: string;
  titulo: string;
  bajada: string;
  precio: string;
  oscuro?: boolean;
  escena: React.ReactNode;
  destacadosTitulo?: string;
  destacados: Destacado[];
  cifras?: [valor: string, texto: string][];
  filas: Fila[];
  grillaTitulo: string;
  grilla: [t: string, d: string][];
  usos: [t: string, d: string][];
  planes?: { titulo: string; bajada: string; planes: Plan[]; nota?: string };
  modulo?: { nombre: string; precio: number; incluye: string[]; nota?: string };
  consulta?: { titulo: string; texto: string; incluye: string[] };
  faq: [q: string, a: string][];
  junto: string[];
};

function Precio({ p }: { p: Producto }) {
  if (p.planes) {
    return (
      <>
        <div className="c" data-rv><h2 className="h2">{p.planes.titulo}</h2><p className="lead mx" style={{ marginTop: 14, maxWidth: 560 }}>{p.planes.bajada}</p></div>
        <div className="prices">
          {p.planes.planes.map((x) => (
            <div key={x.n} className={`pc${x.r ? " r" : ""}`} data-rv>
              {x.r && <span className="rec">Recomendado</span>}
              <h3>{x.n}</h3><p>{x.d}</p>
              <div className="v">{clp(x.p)} <small>/mes</small></div><div className="d">+ IVA</div>
              <a className={`btn${x.r ? "" : " gh"}`} href="#prueba-gratis" data-trial>Prueba 7 días gratis</a>
              <ul>{x.f.map((t, i) => <li key={t} className={i === 0 && t.startsWith("Todo") ? "hi" : ""}>{t}</li>)}</ul>
            </div>
          ))}
        </div>
        {p.planes.nota && <p className="pnote">{p.planes.nota}</p>}
      </>
    );
  }
  if (p.consulta) {
    const c = p.consulta;
    return (
      <div className="pm" data-rv>
        <div className="pm-l"><h2 className="h2">{c.titulo}</h2><p className="lead">{c.texto}</p></div>
        <div className="pm-c">
          <div className="pm-n">{p.nombre}</div>
          <div className="pm-v" style={{ fontSize: 28 }}>Cotiza con nosotros</div>
          <ul>{c.incluye.map((t) => <li key={t}>{t}</li>)}</ul>
          <a className="btn full" href={WHATSAPP_URL} target="_blank" rel="noopener">Escríbenos por WhatsApp</a>
          <a className="lnk pm-all" href="#prueba-gratis" data-trial>O prueba 7 días gratis</a>
        </div>
      </div>
    );
  }
  if (!p.modulo) return null;
  const m = p.modulo;
  return (
    <div className="pm" data-rv>
      <div className="pm-l">
        <h2 className="h2">Un precio. Todo incluido.</h2>
        <p className="lead">{m.nota || "Sin costo de instalación y sin permanencia. Pruébalo 7 días con tu local antes de pagar."}</p>
      </div>
      <div className="pm-c">
        <div className="pm-n">{m.nombre}</div>
        <div className="pm-v">{clp(m.precio)}<small> /mes + IVA</small></div>
        <ul>{m.incluye.map((t) => <li key={t}>{t}</li>)}</ul>
        <a className="btn full" href="#prueba-gratis" data-trial>Prueba 7 días gratis</a>
        <Link className="lnk pm-all" href="/precios">Ver todos los precios</Link>
      </div>
    </div>
  );
}

export default function Plantilla({ p }: { p: Producto }) {
  const junto = p.junto.map((s) => PRODUCTOS_PAGINA.find((x) => x.slug === s)).filter(Boolean) as typeof PRODUCTOS_PAGINA;
  const precioDesde = p.modulo?.precio ?? p.planes?.planes[0].p;
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "SoftwareApplication", name: `QuieroComer ${p.nombre}`, applicationCategory: "BusinessApplication", operatingSystem: "Web", description: p.bajada, url: `https://quierocomer.com/${p.slug}`, ...(precioDesde ? { offers: { "@type": "Offer", priceCurrency: "CLP", price: String(precioDesde) } } : {}) },
      { "@type": "FAQPage", mainEntity: p.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
      { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "QuieroComer", item: "https://quierocomer.com" }, { "@type": "ListItem", position: 2, name: p.nombre, item: `https://quierocomer.com/${p.slug}` }] },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Revelar />

      <div className={`lnav${p.oscuro ? " dk" : ""}`}>
        <div className="w lnav-in">
          <b>{p.nombre}</b>
          <nav aria-label={`Secciones de ${p.nombre}`}><a href="#destacado">Destacado</a><a href="#funciones">Funciones</a><a href="#precio">Precio</a><a href="#preguntas">Preguntas</a></nav>
          <a className="btn sm" href="#prueba-gratis" data-trial>Prueba gratis</a>
        </div>
      </div>

      <section className={`pp-hero${p.oscuro ? " dkz" : ""}`} aria-labelledby="pp-t">
        <div className="w c">
          <div className="pn"><span className="pn-ic"><Icono id={p.icono} /></span>{p.nombre}</div>
          <h1 id="pp-t" className="h1">{p.titulo}</h1>
          <p className="lead mx">{p.bajada}</p>
          <div className="ctas"><a className="btn lg" href="#prueba-gratis" data-trial>Prueba 7 días gratis</a><a className={`btn lg ${p.oscuro ? "ol" : "gh"}`} href="#precio">Ver precio</a></div>
          <div className="price">{p.precio}</div>
        </div>
        <div className="pp-esc">{p.escena}</div>
      </section>

      <section className={`hlw${p.oscuro ? " dkz" : ""}`} id="destacado" aria-labelledby="dst-t">
        <Carrusel titulo={p.destacadosTitulo || "Conoce lo destacado."} idTitulo="dst-t">
          {p.destacados.map((c) => (
            <article key={c.t} className={`hc${c.tipo === "foto" ? " photo" : ""}${c.tipo === "captura" ? " shot" : ""}`}>
              <div className="cap"><b>{c.t}</b><span>{c.d}</span></div>
              <div className="med">{c.media}</div>
            </article>
          ))}
        </Carrusel>
      </section>

      {p.cifras && (
        <section className="sec nums-sec">
          <div className="w nums" data-rv>{p.cifras.map(([v, t]) => <div key={t}><b>{v}</b><span>{t}</span></div>)}</div>
        </section>
      )}

      <section className="sec g" id="funciones" aria-label="Funciones">
        <div className="w">
          {p.filas.map((f, i) => (
            <div key={f.t} className={`row pp-row${i % 2 ? " rev" : ""}`}>
              <div className="rt" data-rv>
                <div className="k">{f.k}</div>
                <h2 className="h2" style={{ marginTop: 8 }}>{f.t}</h2>
                <p className="lead">{f.d}</p>
                <ul>{f.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </div>
              <div className="pp-vis" data-rv>{f.media}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="sec" aria-labelledby="gr-t">
        <div className="w">
          <h2 id="gr-t" className="h2" data-rv>{p.grillaTitulo}</h2>
          <div className="mas" data-rv>{p.grilla.map(([t, d]) => <div key={t}><b>{t}</b><span>{d}</span></div>)}</div>
        </div>
      </section>

      <section className="sec g usos" aria-labelledby="us-t">
        <div className="w">
          <h2 id="us-t" className="h2" data-rv>Hecho para tu tipo de local.</h2>
          <div className="usos-g" data-rv>{p.usos.map(([t, d]) => <div key={t}><b>{t}</b><span>{d}</span></div>)}</div>
        </div>
      </section>

      <section className="sec" id="precio" aria-label="Precio">
        <div className="w">
          <Precio p={p} />
          <p className="pnote">¿Tienes más de un local? Cada sucursal adicional tiene 20% de descuento. · <a className="lnk" href={WHATSAPP_URL} target="_blank" rel="noopener">Escríbenos por WhatsApp</a></p>
        </div>
      </section>

      <section className="sec g" id="preguntas">
        <div className="w faq faq-c">
          <h2 className="h3 c" style={{ marginBottom: 28 }}>Preguntas frecuentes</h2>
          {p.faq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
      </section>

      {junto.length > 0 && (
        <section className="sec" aria-labelledby="jt-t">
          <div className="w">
            <h2 id="jt-t" className="h2" data-rv>Funciona mejor junto.</h2>
            <div className={`cross n${junto.length}`} data-rv>
              {junto.map((x) => (
                <Link key={x.slug} className="cr" href={`/${x.slug}`}>
                  <img src={`/lp/${x.foto}.jpg`} alt="" loading="lazy" decoding="async" />
                  <div><b>{x.nombre}</b><span>{x.frase}</span></div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <Cierre />
    </>
  );
}

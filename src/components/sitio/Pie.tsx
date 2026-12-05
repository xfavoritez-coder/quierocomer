import Link from "next/link";
import { PRODUCTOS, WHATSAPP_URL, WHATSAPP_VISIBLE } from "./datos";

/** Cierre comercial (antes del footer) y footer del sitio. */
export function Cierre() {
  return (
    <section className="cta" aria-labelledby="cta-t">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/lp/chef.jpg" alt="" loading="lazy" decoding="async" />
      <div className="w">
        <h2 id="cta-t" className="h2 mx" style={{ maxWidth: 820 }}>Tu restaurante está listo para lo que viene.</h2>
        <p className="lead">Vende más, trabaja más ordenado y haz que tus clientes vuelvan. Pruébalo con tu local, con todo activado.</p>
        <a className="upbtn" href="#prueba-gratis" data-trial>Prueba 7 días gratis<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg></a>
        <div className="fine">Sin tarjeta · Sin permanencia · <a href={WHATSAPP_URL} target="_blank" rel="noopener">¿Dudas? Escríbenos por WhatsApp</a></div>
      </div>
    </section>
  );
}

export default function Pie() {
  return (
    <footer className="pie">
      <div className="w cols">
        <div className="pie-m">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <Link className="brand" href="/"><img src="/lp/logo.png" alt="" width={22} height={22} />QuieroComer</Link>
          <p>Software para restaurantes, hecho en Chile por gente que tiene restaurantes.</p>
          <a className="pie-wa" href={WHATSAPP_URL} target="_blank" rel="noopener">WhatsApp {WHATSAPP_VISIBLE}</a>
        </div>
        <div><b>Productos</b>{PRODUCTOS.slice(0, 6).map((p) => <Link key={p.id} href={p.href}>{p.nombre}</Link>)}</div>
        <div><b>Más módulos</b>{PRODUCTOS.slice(6).map((p) => <Link key={p.id} href={p.href}>{p.nombre}</Link>)}<Link href="/#sucursales">Multisucursal</Link></div>
        <div><b>QuieroComer</b><Link href="/precios">Precios</Link><Link href="/precios#preguntas">Preguntas frecuentes</Link><Link href="/entrar">Entrar a mi panel</Link><a href="#prueba-gratis" data-trial>Prueba 7 días gratis</a><Link href="/contacto">Contacto</Link></div>
      </div>
      <div className="w copy">© {new Date().getFullYear()} QuieroComer · Software para restaurantes, hecho en Chile. Precios en pesos chilenos, mensuales y más IVA.</div>
    </footer>
  );
}

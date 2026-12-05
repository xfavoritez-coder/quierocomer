"use client";
// Header del sitio: Productos (megamenú), Para cadenas, Precios · Entrar · Prueba 7 días gratis.
// En el teléfono, una hoja a pantalla completa con los productos y la prueba.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Icono from "./Iconos";
import { PRODUCTOS, WHATSAPP_URL } from "./datos";

export default function Encabezado() {
  const [mega, setMega] = useState(false);
  const [hoja, setHoja] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const path = usePathname();
  const cierre = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { setMega(false); setHoja(false); }, [path]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { setMega(false); setHoja(false); } };
    const c = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setMega(false); };
    addEventListener("keydown", k); document.addEventListener("click", c);
    return () => { removeEventListener("keydown", k); document.removeEventListener("click", c); };
  }, []);
  useEffect(() => {
    document.documentElement.style.overflow = hoja ? "hidden" : "";
    return () => { document.documentElement.style.overflow = ""; };
  }, [hoja]);

  const hover = useRef(0);
  const abrir = () => { if (cierre.current) clearTimeout(cierre.current); hover.current = Date.now(); setMega(true); };
  const cerrarLuego = () => { cierre.current = setTimeout(() => setMega(false), 160); };
  const cerrar = () => { setMega(false); setHoja(false); };

  return (
    <header className={`nav${hoja ? " open" : ""}${mega ? " mega-on" : ""}`} ref={ref}>
      <div className="w nav-in">
        <button className="burg" aria-label={hoja ? "Cerrar menú" : "Abrir menú"} aria-expanded={hoja} onClick={() => setHoja((v) => !v)}><i /></button>
        <Link className="brand" href="/" onClick={cerrar}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/lp/logo.png" alt="" width={22} height={22} />QuieroComer
        </Link>
        <nav className="nav-l" aria-label="Principal">
          <button className={`nav-dd${mega ? " on" : ""}`} aria-expanded={mega} aria-controls="mega" onClick={() => (Date.now() - hover.current < 500 ? setMega(true) : setMega((v) => !v))} onMouseEnter={abrir} onMouseLeave={cerrarLuego}>
            Productos<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </button>
          <Link href="/#sucursales" onClick={cerrar}>Para cadenas</Link>
          <Link href="/precios" className={path === "/precios" ? "on" : ""} onClick={cerrar}>Precios</Link>
        </nav>
        <Link className="in" href="/entrar">Entrar</Link>
        <a className="btn sm nav-cta" href="#prueba-gratis" data-trial>Prueba 7 días gratis</a>
      </div>

      <div id="mega" className="mega" onMouseEnter={abrir} onMouseLeave={cerrarLuego} hidden={!mega}>
        <div className="w mega-in">
          <div className="mega-g">
            {PRODUCTOS.map((p) => (
              <Link key={p.id} href={p.href} className="mi-it" onClick={cerrar}>
                <span className="ic"><Icono id={p.id} /></span>
                <span><b>{p.nombre}</b><small>{p.desc}</small></span>
              </Link>
            ))}
          </div>
          <div className="mega-side">
            <b>Todo conectado en un solo panel.</b>
            <span>Contrata solo lo que necesitas y suma el resto cuando quieras.</span>
            <a className="btn sm" href="#prueba-gratis" data-trial onClick={cerrar}>Prueba 7 días gratis</a>
            <Link className="lnk" href="/precios" onClick={cerrar}>Ver precios</Link>
          </div>
        </div>
      </div>

      <div className="sheet" hidden={!hoja}>
        <div className="w">
          <div className="grp">Productos</div>
          {PRODUCTOS.map((p) => (
            <Link key={p.id} href={p.href} className="it" onClick={cerrar}>
              <span className="ic"><Icono id={p.id} /></span>
              <span><b>{p.nombre}</b><small>{p.desc}</small></span>
            </Link>
          ))}
          <div className="grp">QuieroComer</div>
          <Link className="lk" href="/#sucursales" onClick={cerrar}>Para cadenas y franquicias</Link>
          <Link className="lk" href="/precios" onClick={cerrar}>Precios</Link>
          <Link className="lk" href="/entrar">Entrar a mi panel</Link>
          <a className="lk" href={WHATSAPP_URL} target="_blank" rel="noopener">Escríbenos por WhatsApp</a>
          <div className="cta2">
            <b>Prueba 7 días gratis</b>
            <span>Todo activado. Sin tarjeta y sin permanencia.</span>
            <a className="btn" href="#prueba-gratis" data-trial onClick={cerrar}>Empezar mi prueba</a>
          </div>
        </div>
      </div>
    </header>
  );
}

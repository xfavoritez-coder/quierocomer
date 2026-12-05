"use client";
// Barra del producto (estilo Apple): oculta al entrar; cuando pasas la portada reemplaza al menú
// principal, que se esconde hacia arriba. Así nunca se ven dos barras a la vez.
import Link from "next/link";
import { useEffect, useState } from "react";

export default function BarraProducto({ nombre, oscuro }: { nombre: string; oscuro?: boolean }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const hero = document.querySelector(".pp-hero .ctas");
    const calc = () => {
      const lim = hero ? hero.getBoundingClientRect().bottom + window.scrollY : 520;
      setOn(window.scrollY > lim);
    };
    calc();
    window.addEventListener("scroll", calc, { passive: true });
    window.addEventListener("resize", calc);
    return () => { window.removeEventListener("scroll", calc); window.removeEventListener("resize", calc); };
  }, []);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-lnav", on);
    return () => document.documentElement.removeAttribute("data-lnav");
  }, [on]);
  return (
    <div className={`lnav${oscuro ? " dk" : ""}${on ? " on" : ""}`} aria-hidden={!on}>
      <div className="w lnav-in">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <Link className="lnav-lg" href="/" aria-label="QuieroComer, volver al inicio" tabIndex={on ? 0 : -1}><img src="/lp/logo.png" alt="" width={26} height={26} /></Link>
        <b>{nombre}</b>
        <nav aria-label={`Secciones de ${nombre}`}><a href="#destacado" tabIndex={on ? 0 : -1}>Destacado</a><a href="#funciones" tabIndex={on ? 0 : -1}>Funciones</a><a href="#precio" tabIndex={on ? 0 : -1}>Precio</a><a href="#preguntas" tabIndex={on ? 0 : -1}>Preguntas</a></nav>
        <a className="btn sm" href="#prueba-gratis" data-trial tabIndex={on ? 0 : -1}>Prueba 7 días gratis</a>
      </div>
    </div>
  );
}

"use client";
// Barra fija abajo en el celular con «Prueba 7 días gratis»: aparece al bajar de la portada y se esconde en el cierre.
import { useEffect, useState } from "react";

export default function BarraPrueba({ texto = "Prueba 7 días gratis" }: { texto?: string }) {
  const [ver, setVer] = useState(false);
  useEffect(() => {
    const f = () => {
      const fin = document.querySelector(".cta");
      const enFin = fin ? fin.getBoundingClientRect().top < innerHeight : false;
      setVer(scrollY > innerHeight * 0.9 && !enFin);
    };
    f(); addEventListener("scroll", f, { passive: true });
    return () => removeEventListener("scroll", f);
  }, []);
  return (
    <div className={`lp-barra${ver ? " on" : ""}`} aria-hidden={!ver}>
      <span><b>7 días gratis</b><small>Sin tarjeta · Todo activado</small></span>
      <a className="btn" href="#prueba-gratis" data-trial tabIndex={ver ? 0 : -1}>{texto}</a>
    </div>
  );
}

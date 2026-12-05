"use client";
// Piezas con estado de la portada: lista de la carta con su teléfono, pestañas del punto de venta,
// escalado de la tienda de escritorio y aparición suave al hacer scroll.
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import { TelReal } from "./Telefono";

const reducido = () => typeof window !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Lista de la carta: cada punto se abre y muestra su pantalla real; avanza sola mientras se ve. */
const FEAT: [vistas: string[], t: string, d: string][] = [
  [["c-base"], "Fotos que abren el apetito", "Tus platos estrella en grande, con su foto y su precio. Se ve perfecta en cualquier celular."],
  [["c-lista"], "Encuentran lo que buscan", "Populares, recomendados, veggie y por categoría. Lo que agotas desaparece solo."],
  [["c-lang", "c-en"], "En el idioma de cada cliente", "Tocan la bandera y la carta completa pasa a inglés o portugués. Tú no traduces nada."],
  [["c-garzon"], "Llaman al garzón desde la mesa", "Tocan la campana y el aviso con el número de mesa te llega al punto de venta."],
];
export function CartaInteractiva() {
  const [cur, setCur] = useState(0);
  const [sub, setSub] = useState(0);
  const [auto, setAuto] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.3 });
    if (ref.current) io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    setSub(0);
    const f = FEAT[cur][0].length > 1 ? setTimeout(() => setSub(1), 1700) : null;
    const t = auto && visible && !reducido() ? setTimeout(() => setCur((c) => (c + 1) % FEAT.length), 5000) : null;
    return () => { if (f) clearTimeout(f); if (t) clearTimeout(t); };
  }, [cur, auto, visible]);
  return (
    <div className="feat2" ref={ref}>
      <div>
        <div className="flist">
          {FEAT.map(([, t, d], i) => (
            <button key={t} className={`fi${i === cur ? " on" : ""}${visible && auto ? " run" : ""}`} aria-expanded={i === cur} onClick={() => { setCur(i); setAuto(false); }}>
              <b>{t}</b><span>{d}</span><i />
            </button>
          ))}
        </div>
      </div>
      <div className="scr-set">
        <TelReal vistas={FEAT[cur][0]} activa={sub} key={cur} />
      </div>
    </div>
  );
}

/** Punto de venta: pestañas con las pantallas reales. */
const POSV: [img: string, n: string, c: number | null][] = [["pos", "Todos", 12], ["pedidos", "Pedidos", 6], ["mesas", "Mesas", 6], ["cocina", "Cocina", null]];
export function PosPestanas() {
  const [cur, setCur] = useState(2);
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    if (!auto || reducido()) return;
    const t = setTimeout(() => setCur((c) => (c + 1) % POSV.length), 4200);
    return () => clearTimeout(t);
  }, [cur, auto]);
  return (
    <>
      <div className="segs" role="tablist" aria-label="Pantallas del punto de venta">
        {POSV.map(([, n, c], i) => (
          <button key={n} role="tab" aria-selected={i === cur} className={i === cur ? "on" : ""} onClick={() => { setCur(i); setAuto(false); }}>
            {n}{c ? <em>{c}</em> : null}
          </button>
        ))}
      </div>
      <div className="tab">
        <div className="in2">
          {POSV.map(([img, n], i) => (
            <img key={img} src={`/lp/s-${img}.jpg`} alt={`Punto de venta: ${n}`} className={i === cur ? "on" : ""} loading="lazy" decoding="async" width={1188} height={860} />
          ))}
        </div>
      </div>
    </>
  );
}

/** Pieza de ancho fijo (p. ej. la tienda a 1200 px) escalada al ancho disponible. */
export function Ajuste({ ancho, children }: { ancho: number; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [k, setK] = useState<{ s: number; h: number } | null>(null);
  useEffect(() => {
    const f = ref.current; if (!f) return;
    const c = f.firstElementChild as HTMLElement;
    const ro = new ResizeObserver(() => { const s = f.clientWidth / ancho; setK({ s, h: c.offsetHeight * s }); });
    ro.observe(f);
    return () => ro.disconnect();
  }, [ancho]);
  return (
    <div className="fit" ref={ref} style={{ height: k ? k.h : undefined, aspectRatio: k ? undefined : "1200 / 640" }}>
      <div className="fitc" style={{ width: ancho, transform: k ? `scale(${k.s})` : undefined, visibility: k ? undefined : "hidden" }}>{children}</div>
    </div>
  );
}

/** Aparición suave al entrar en pantalla: marca .vis en cada [data-rv] (una vez). */
export function Revelar() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>(".qs [data-rv]"));
    if (reducido() || !("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("vis")); return; }
    // Solo se ocultan si el script corre: sin JS todo queda visible.
    els.forEach((e) => { if (e.getBoundingClientRect().top > innerHeight) e.classList.add("rv0"); });
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("vis"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return null;
}

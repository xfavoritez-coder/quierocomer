"use client";
// ═══════════════════════════════════════════════════════════
//  Landing «Marketplace QuieroComer · Muy pronto» (/marketplace, dic 2026).
//  Muestra a los locales lo que se viene sin contar el detalle (la ve la competencia) y junta interesados:
//  el formulario deja al local en el CRM como «nuevo» para que ventas lo llame (POST /api/public/marketplace-lead).
//  La carta es opcional: si la suben (link, fotos o PDF) pasa por el mismo conversor de «Sube tu carta»
//  (/api/subircarta → PATCH /api/subircarta/[id] → /api/subircarta/process), igual que la landing de siempre.
//  Sin imports de «@/»: así el mismo componente se puede ver fuera de Next para revisar el diseño.
// ═══════════════════════════════════════════════════════════
import { memo, useEffect, useRef, useState } from "react";
import DireccionInput, { DIR_VACIA, type Direccion } from "./DireccionInput";

const SB = "https://awbeyxfqtrdfhengabmw.supabase.co/storage/v1/object/public/fotos/dishes/";
// Platos reales de locales que ya venden con QuieroComer (mismas fotos que /demo). En cada visita el celular
// del hero busca un tipo de comida distinto y muestra platos de ese tipo.
type Pl = { n: string; l: string; p: number; km: string; im: string; of?: string };
const VAR: { q: string; ds: Pl[] }[] = [
  { q: "sushi", ds: [
    { n: "Deluxe (60 piezas)", l: "Kojo Sushi", p: 25900, km: "1,2 km", im: "cmubc0yoq0001jv041si8zicn-1790000451814-deluxe-60-piezas.webp" },
    { n: "Promo 60", l: "Hand Roll", p: 19900, km: "3,1 km", im: "cmo22e53z0000l404vsw2cksk-1793536633594-promo-60.webp", of: "-57%" },
    { n: "Ceviche roll", l: "Kojo Sushi", p: 8500, km: "1,2 km", im: "cmubc0yoq0001jv041si8zicn-1790000453807-ceviche-roll.webp" },
    { n: "Promo Hot", l: "Hand Roll", p: 22900, km: "3,1 km", im: "cmo22e53z0000l404vsw2cksk-1790617028737-promo-hot.webp" },
  ] },
  { q: "pizza", ds: [
    { n: "Pizza carbonara", l: "Tío Tomate", p: 13800, km: "2,4 km", im: "cmqesetra0003en70npua2tfj-1781505140615-pizza-carbonara.webp" },
    { n: "Margarita", l: "Romaría Pizzería", p: 9900, km: "1,8 km", im: "cmqeoazc707z8enikcq570wff-1781498390367-margarita.webp" },
    { n: "Marinara", l: "Alleria Pizza", p: 10290, km: "2,9 km", im: "cmoj3lr3c0000lb04i3p3fuao-1778095602352-marinara.webp" },
    { n: "Napolitana familiar", l: "Paulista Pizzeria", p: 10990, km: "0,9 km", im: "cmqeg9y0d001genroqm6tvwqj-1781490153221-napolitana-familiar.webp" },
  ] },
  { q: "completos", ds: [
    { n: "Completo italiano", l: "El Menú de la Esquina", p: 2000, km: "0,8 km", im: "cmph49k9600m6jf04jhuzc6g7-1796953910363-completo-italiano.webp", of: "-20%" },
    { n: "Completo", l: "Gaman Combi", p: 3000, km: "1,5 km", im: "cmpuc2o5r005el404rh7xurau-1780581731984-completo.webp" },
    { n: "Completo italiano con papas", l: "El Menú de la Esquina", p: 3500, km: "0,8 km", im: "cmph49k9600m6jf04jhuzc6g7-1797005362240-completo-italiano-papasfritas.webp" },
    { n: "Completo con papas fritas", l: "El Menú de la Esquina", p: 3500, km: "0,8 km", im: "cmph49k9600m6jf04jhuzc6g7-1796955912047-completo-papasfritas.webp" },
  ] },
  { q: "hamburguesas", ds: [
    { n: "La Burger del Brewer", l: "KrossBar BordeRío", p: 14500, km: "2,2 km", im: "cmqequtca0dkxenikw3e3zdd6-1781516745614-la-burger-del-brewer.webp" },
    { n: "Cheeseburger", l: "Kunstmann", p: 11900, km: "3,4 km", im: "cmq7d7ki30001js04qu8f0o69-1781053413700-cheeseburger.webp" },
    { n: "Hamburguesa XL clásica", l: "El Menú de la Esquina", p: 7500, km: "0,8 km", im: "cmph49k9600m6jf04jhuzc6g7-1797056761293-hamburguesa-xl-clasica.webp" },
    { n: "Kioto Burger", l: "CQ Sushi & Sandwich", p: 8500, km: "1,6 km", im: "cmqeg9u50001cenroxv8mqsi4-1781490773615-kioto-burger.webp" },
  ] },
  { q: "empanadas", ds: [
    { n: "Pino", l: "Prefiero empana'", p: 3000, km: "1,1 km", im: "cmx0kw8is0001kz08cjkndbvi-1795882207611-pino.webp" },
    { n: "Napolitana", l: "Prefiero empana'", p: 3100, km: "1,1 km", im: "cmx0kw8is0001kz08cjkndbvi-1795882274007-napolitana.webp" },
    { n: "Empanada queso camarón", l: "El Menú de la Esquina", p: 3200, km: "0,8 km", im: "cmph49k9600m6jf04jhuzc6g7-1797055856629-empanada-queso-camaron.webp" },
    { n: "Pino merkén", l: "Prefiero empana'", p: 3000, km: "1,1 km", im: "cmx0kw8is0001kz08cjkndbvi-1795882258913-pino-merken.webp" },
  ] },
];
const $$ = (n: number) => "$" + n.toLocaleString("es-CL");
const PEDIDO_IM = SB + "cmubc0yoq0001jv041si8zicn-1790000452987-sake-bowl.webp";

type Ico = "search" | "photo" | "bag" | "star" | "map" | "tag" | "trophy" | "lock" | "check" | "upload" | "link" | "arrow" | "plus" | "x" | "pin" | "clock" | "bell";
const P: Record<Ico, string> = {
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3",
  photo: "M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 16l5-5 4 4 2-2 5 5M15.5 8.5h.01",
  bag: "M6 8h12l-1 12H7zM9 8V6a3 3 0 0 1 6 0v2",
  star: "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z",
  map: "M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20",
  tag: "M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01",
  trophy: "M8 4h8v5a4 4 0 0 1-8 0zM8 6H5v1a3 3 0 0 0 3 3M16 6h3v1a3 3 0 0 1-3 3M12 13v4M8.5 20h7M10 17h4v3h-4z",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  check: "M5 12.5l4.5 4.5L19 7.5",
  upload: "M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  arrow: "M5 12h14M13 6l6 6-6 6",
  plus: "M12 5v14M5 12h14",
  x: "M6 6l12 12M18 6 6 18",
  pin: "M12 21s-6.5-5.7-6.5-11a6.5 6.5 0 0 1 13 0c0 5.3-6.5 11-6.5 11zM12 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.5V12l3 2",
  bell: "M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0",
};
function I({ n, s = 20, c = "currentColor", w = 2 }: { n: Ico; s?: number | string; c?: string; w?: number }) {
  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>;
}

// Misma compresión que «Sube tu carta»: fotos de máx. 1600 px en JPG (Vercel corta los archivos grandes).
async function comprimir(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      let { width, height } = img;
      const max = 1600;
      if (width > max || height > max) { const r = Math.min(max / width, max / height); width = Math.round(width * r); height = Math.round(height * r); }
      const cv = document.createElement("canvas");
      cv.width = width; cv.height = height;
      const ctx = cv.getContext("2d");
      if (!ctx) { resolve(file); return; }
      ctx.drawImage(img, 0, 0, width, height);
      cv.toBlob((b) => resolve(b && b.size < file.size ? new File([b], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" }) : file), "image/jpeg", 0.85);
    };
    img.onerror = () => resolve(file);
    img.src = URL.createObjectURL(file);
  });
}

// ── «Cómo va a funcionar»: 6 escenas animadas (solo CSS: transform/opacity) ──
// En celular cada paso trae su escena; en computador hay un escenario fijo a la derecha que cambia según el paso que estás leyendo.
// Sin JavaScript (o con «reducir movimiento») se ven las escenas en su estado final.
const PIZZA = SB + "cmqesetra0003en70npua2tfj-1781505140615-pizza-carbonara.webp";
const DELUXE = SB + "cmubc0yoq0001jv041si8zicn-1790000451814-deluxe-60-piezas.webp";
const PROMO60 = SB + "cmo22e53z0000l404vsw2cksk-1793536633594-promo-60.webp";
const PROMO60N = SB + "cmo22e53z0000l404vsw2cksk-1790616875531-la-nueva-promo-60.webp";
const COMPLETO = SB + "cmph49k9600m6jf04jhuzc6g7-1796953910363-completo-italiano.webp";
const POLLO = SB + "cmo22e53z0000l404vsw2cksk-1781709309137-pollo-frito-coreano.webp";
const WA = "https://wa.me/56961762204?text=" + encodeURIComponent("Hola, tengo una consulta sobre el Marketplace de QuieroComer.");

const PASOS: { i: Ico; t: string; e: number }[] = [
  { i: "search", t: "Buscan un antojo", e: 0 },
  { i: "photo", t: "Ven tus platos con todo a la vista", e: 1 },
  { i: "trophy", t: "Lo más pedido", e: 2 },
  { i: "map", t: "Mapa de antojos", e: 4 },
  { i: "bag", t: "Te piden directo a ti, con 0% de comisión", e: 5 },
];

const Fire = ({ s = "1.2em" }: { s?: number | string }) => <svg width={s} height={s} viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none" }}><path fill="#FEAC01" d="M12.6 2.2c.4 3 2.8 4.6 4.2 6.9 2.1 3.4.9 9.2-4.6 10.4-4.8.6-8.2-3-7.5-7.2.3-2.1 1.5-3.6 2.8-4.6.1 1.7.9 3 2.1 3.5-.6-3.5.8-6.6 3-9z" /></svg>;
const WaIco = () => <svg width={17} height={17} viewBox="0 0 24 24" aria-hidden="true"><path fill="#16A34A" d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.8 14.03c-.24.68-1.42 1.3-1.95 1.34-.5.05-.97.23-3.27-.68-2.77-1.09-4.52-3.92-4.66-4.1-.13-.18-1.1-1.47-1.1-2.8 0-1.33.7-1.99.95-2.26.24-.27.53-.34.71-.34l.51.01c.16.01.38-.06.6.46.24.55.79 1.9.86 2.04.07.14.11.3.02.48-.09.18-.14.3-.27.46-.14.16-.29.36-.41.48-.14.14-.28.29-.12.56.16.27.71 1.17 1.52 1.9 1.05.93 1.93 1.22 2.2 1.36.27.14.43.11.59-.07.16-.18.68-.79.86-1.06.18-.27.36-.23.61-.14.25.09 1.58.75 1.85.88.27.14.45.2.52.32.07.11.07.66-.17 1.34z" /></svg>;
const dv = (d: number) => ({ ["--d" as string]: d }) as React.CSSProperties;

// Prende/apaga las animaciones según lo que está en pantalla. Función suelta (sin React) para poder probarla fuera de Next.
export function montarComo(root: HTMLElement | null): () => void {
  if (!root || typeof IntersectionObserver === "undefined") return () => {};
  root.classList.add("js");
  // Reinicia la escena: sin animación un instante y de vuelta en pausa, en su primer cuadro.
  const reset = (sc?: Element) => { if (!sc) return; sc.classList.remove("on"); sc.classList.add("rs"); void (sc as HTMLElement).offsetWidth; sc.classList.remove("rs"); };
  const play = (sc?: Element) => { if (sc) sc.classList.add("on"); };
  const fijas = Array.from(root.querySelectorAll(".how-stg .sc"));
  const pasos = Array.from(root.querySelectorAll<HTMLElement>(".hs"));
  root.querySelectorAll(".sc").forEach((x) => reset(x));
  let act = 0, vis = false;
  const activar = (i: number) => {
    if (i < 0) return;
    if (i !== act) { fijas[act]?.classList.remove("act"); reset(fijas[act]); pasos[act]?.classList.remove("act"); }
    act = i;
    fijas[i]?.classList.add("act"); pasos[i]?.classList.add("act");
    root.style.setProperty("--p", String(i / Math.max(1, pasos.length - 1)));
    if (vis) play(fijas[i]);
  };
  const marcas = Array.from(root.querySelectorAll<HTMLElement>(".how-mk i"));
  const mq = window.matchMedia("(min-width: 980px)");
  const o1 = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    activar(mq.matches ? marcas.indexOf(e.target as HTMLElement) : pasos.indexOf(e.target as HTMLElement));
  }), { rootMargin: "-50% 0px -50% 0px" });
  pasos.forEach((p) => o1.observe(p));
  marcas.forEach((m) => o1.observe(m));
  const clics = pasos.map((p, i) => { const f = () => { if (mq.matches) marcas[i]?.scrollIntoView({ behavior: "smooth", block: "center" }); }; p.addEventListener("click", f); return f; });
  const stg = root.querySelector(".how-stg");
  const o2 = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.target === stg) { vis = e.intersectionRatio >= 0.3; if (vis) play(fijas[act]); return; }
    const sc = e.target.querySelector(".sc");
    if (e.intersectionRatio >= 0.3) play(sc || undefined); else if (!e.isIntersecting) reset(sc || undefined);
  }), { threshold: [0, 0.3] });
  if (stg) o2.observe(stg);
  root.querySelectorAll(".hs-stg").forEach((x) => o2.observe(x));
  return () => { o1.disconnect(); o2.disconnect(); pasos.forEach((p, i) => p.removeEventListener("click", clics[i])); };
}

const Como = memo(function Como({ raw }: { raw: boolean }) {
  const im = (u: string, w = 256) => (raw ? u : `/_next/image?url=${encodeURIComponent(u)}&w=${w}&q=75`);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => montarComo(ref.current), []);
  const escena = (i: number, act = false) => {
    const c = `sc s${i + 1}${act ? " act" : ""}`;
    if (i === 0) return (
      <div className={c} key={i}>
        <div className="s1-q cd"><I n="search" s="1.7em" c="#A8A29E" w={2.4} /><span className="typ">sushi para dos</span><i className="car" /></div>
        <div className="s1-ch"><span className="on">Sushi</span><span>Abierto ahora</span><span>Despacho</span></div>
        <div className="s1-gr">
          {[[DELUXE, "Deluxe (60 piezas)", "Kojo Sushi · 1,2 km"], [PROMO60, "Promo 60", "Hand Roll · 3,1 km"], [PEDIDO_IM, "Sake bowl", "Kojo Sushi · 1,2 km"], [PROMO60N, "La nueva promo 60", "Hand Roll · 3,1 km"]].map(([u, n, l], k) => (
            <div className="t cd" key={n} style={dv(k)}><img src={im(u)} alt="" loading="lazy" /><b>{n}</b><small>{l}</small></div>
          ))}
        </div>
      </div>
    );
    if (i === 1) return (
      <div className={c} key={i}>
        <div className="s2-card cd">
          <div className="ph"><img src={im(PIZZA, 384)} alt="" loading="lazy" /><span className="of">-20%</span></div>
          <div className="bd"><b>Pizza carbonara</b><small>Tío Tomate · Providencia</small>
            <div className="rw"><span className="pr">$12.500<s>$15.600</s></span><span className="add"><i /><I n="plus" s="1.7em" c="#fff" w={3} /></span></div>
          </div>
        </div>
        <span className="bdg b1"><i className="dot" />Abierto ahora</span>
        <span className="bdg b2"><I n="pin" s="1.25em" c="#A86E00" w={2.4} />1,2 km</span>
        <span className="bdg b3"><I n="clock" s="1.25em" c="#A86E00" w={2.4} />25–35 min</span>
        <span className="bdg b4"><svg width="1.25em" height="1.25em" viewBox="0 0 24 24" aria-hidden="true"><path fill="#FEAC01" d={P.star} /></svg>4,8</span>
      </div>
    );
    if (i === 2) return (
      <div className={c} key={i}>
        <div className="s3-card cd">
          <div className="hd"><b>Lo más pedido</b><small>en Recoleta · esta semana</small></div>
          <div className="tabs"><span>Todo</span><span className="on">Sushi</span><span>Pizza</span><span>Completos</span></div>
          <div className="ls">
            <div className="r ra"><img src={im(PROMO60, 128)} alt="" loading="lazy" /><span className="x"><b>Promo 60</b><small>Hand Roll</small></span></div>
            <div className="r rb"><img src={im(DELUXE, 128)} alt="" loading="lazy" /><span className="x"><b>Deluxe (60 piezas)</b><small>Kojo Sushi</small></span></div>
            <div className="r rc"><img src={im(PEDIDO_IM, 128)} alt="" loading="lazy" /><span className="x"><b>Tu plato</b><small>Tu local</small></span><em className="mp"><Fire />Más pedido</em><em className="up">↑ 2</em></div>
          </div>
        </div>
      </div>
    );
    if (i === 4) return (
      <div className={c} key={i}>
        <svg className="mapa" viewBox="0 0 340 360" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect width="340" height="360" fill="#F4EFE6" />
          <path d="M-20 60 C 40 40 80 95 150 70 S 250 10 360 38 V -20 H -20 Z" fill="#DDEBD0" />
          <path d="M-20 252 C 70 228 120 300 200 280 S 300 232 360 250" stroke="#D3E5F4" strokeWidth="16" fill="none" strokeLinecap="round" />
          <g stroke="#fff" strokeLinecap="round" fill="none">
            <path d="M-10 150 H350" strokeWidth="12" /><path d="M110 -10 V370" strokeWidth="12" /><path d="M-10 335 L350 195" strokeWidth="9" />
            <path d="M232 -10 V370" strokeWidth="7" /><path d="M-10 98 H350" strokeWidth="6" /><path d="M30 370 L180 -10" strokeWidth="6" />
          </g>
          <path className="rt" d="M80 290 L110 268 V150 H215 V124" pathLength={100} stroke="#FEAC01" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="cnt cd"><i />4 locales abiertos cerca</span>
        {[[POLLO, 5, 16], [PIZZA, 30, 18.5], [DELUXE, 17.5, 22.5], [COMPLETO, 26.5, 30.5]].map(([u, x, y], k) => (
          <span className="pw" key={k} style={{ left: x + "em", top: y + "em", ...dv(k) }}><span className="pin"><img src={im(u as string, 128)} alt="" loading="lazy" /><i /></span></span>
        ))}
        <span className="pw yo" style={{ left: "21.5em", top: "11.8em", ...dv(5) }}><span className="pin"><img src={im(PEDIDO_IM, 128)} alt="" loading="lazy" /><i /></span><span className="lb cd"><b>Tu local</b><small>Abierto · 1,2 km</small></span></span>
        <span className="me"><i className="h" /><i className="c" /></span>
      </div>
    );
    return (
      <div className={c} key={i}>
        <div className="s6-hd cd"><span className="bell"><I n="bell" s="1.8em" c="#A86E00" w={2.2} /></span><span className="x"><b>Tu panel QuieroComer</b><small><i />Recibiendo pedidos</small></span></div>
        {[[PEDIDO_IM, "ahora", "2× Sake bowl", "$17.800 · Despacho", 2], [PROMO60, "hace 6 min", "Promo 60", "$19.900 · Retiro", 1], [COMPLETO, "hace 15 min", "3× Completo italiano", "$11.700 · Despacho", 0]].map(([u, h, n, p, d]) => (
          <div className="o cd" key={n as string} style={dv(d as number)}><img src={im(u as string, 128)} alt="" loading="lazy" /><span className="x"><small>Nuevo pedido · {h}</small><b>{n}</b><em>{p}</em></span></div>
        ))}
        <div className="s6-tot"><em className="cero">0% comisión</em><b>Hoy: 3 pedidos · $49.400</b></div>
      </div>
    );
  };

  return (
    <section className="how" id="como" ref={ref}>
      <div className="how-hd">
        <h2>Cómo va a funcionar</h2>
        <p>Así te van a encontrar, elegir y pedir.</p>
      </div>
      <div className="how-gr">
        <div className="how-ls">
          {PASOS.map((s, i) => (
            <div className={`hs${i === 0 ? " act" : ""}`} key={s.t}>
              <div className="hs-tx"><span className="ic"><I n={s.i} s={21} c="#A86E00" w={2.2} /></span><h3>{s.t}</h3></div>
              <div className="stg hs-stg" aria-hidden="true">{escena(s.e)}</div>
            </div>
          ))}
        </div>
        <div className="how-fx" aria-hidden="true"><div className="stg how-stg">{PASOS.map((s, i) => escena(s.e, i === 0))}</div></div>
        <div className="how-mk" aria-hidden="true">{PASOS.map((s) => <i key={s.t} />)}</div>
      </div>
    </section>
  );
});

export default function MarketplaceLanding({ raw = false, v0 = null }: { raw?: boolean; v0?: number | null }) {
  const im = (u: string, w = 384) => (raw ? u : `/_next/image?url=${encodeURIComponent(u)}&w=${w}&q=75`);
  // Tipo de comida del celular del hero: uno distinto en cada visita (se elige al cargar, así la página sigue siendo fija).
  const [v, setV] = useState<number | null>(v0);
  useEffect(() => {
    if (v0 != null) return;
    let last = -1;
    try { last = Number(localStorage.getItem("mkl-v") ?? -1); } catch {}
    const ok = last >= 0 && last < VAR.length;
    let n = Math.floor(Math.random() * (VAR.length - (ok ? 1 : 0)));
    if (ok && n >= last) n++;
    try { localStorage.setItem("mkl-v", String(n)); } catch {}
    setV(n);
  }, [v0]);
  const vr = v == null ? null : VAR[v];
  const formRef = useRef<HTMLDivElement>(null);
  const irForm = (e?: React.MouseEvent) => { e?.preventDefault(); formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); };

  return (
    <div className="mkl">
      <header className="mkl-top">
        <a className="mkl-logo" href="https://quierocomer.com"><img src="/logo.png" alt="" width={26} height={26} /><span>QuieroComer</span></a>
        <a className="mkl-btn sm gh" href={WA} target="_blank" rel="noopener noreferrer"><WaIco />Contactar</a>
      </header>

      <section className="mkl-hero">
        <div className="mkl-hero-tx">
          <span className="mkl-pill"><i />Pronto</span>
          <h1>Tu local y tus platos, en un solo lugar.</h1>
          <p>Sin comisiones, directo a ti.</p>
          <div className="mkl-ctas">
            <a className="mkl-btn" href="#publicar" onClick={irForm}>Publicar mi local</a>
            <a className="mkl-btn gh" href="#como">Cómo va a funcionar</a>
          </div>
        </div>

        <div className="mkl-vis" aria-hidden="true">
          <div className="mkl-phone">
            <div className="mkl-ph-top">
              <div className="mkl-ph-q"><I n="search" s={15} c="#A8A29E" w={2.4} />{vr ? <span className="typ" key={v}>{vr.q} cerca de mí</span> : <span className="ph0">¿Qué se te antoja?</span>}</div>
              <div className="mkl-ph-ch"><span className="on">Pide online</span><span>Abierto ahora</span><span>Ofertas</span></div>
            </div>
            <div className="mkl-ph-grid">
              {vr ? vr.ds.map((d, k) => (
                <div className="mkl-dc in" key={v + "-" + k} style={dv(k)}>
                  <div className="ph"><img src={im(SB + d.im)} alt="" />{d.of ? <span className="of">{d.of}</span> : null}<span className="add"><I n="plus" s={14} c="#fff" w={3} /></span></div>
                  <b>{d.n}</b>
                  <small>{d.l} · {d.km}</small>
                  <span className="pr">{$$(d.p)}</span>
                </div>
              )) : [0, 1, 2, 3].map((k) => <div className="mkl-dc sk" key={k}><div className="ph" /><b /><small /><span className="pr" /></div>)}
            </div>
          </div>
          {vr ? (
            <div className="mkl-noti" key={v}>
              <img className="ap" src="/logo.png" alt="" />
              <div className="tx"><div className="r1"><b>QuieroComer</b><small>ahora</small></div><strong>Nuevo pedido · {$$(vr.ds[0].p * 2)}</strong><span>2× {vr.ds[0].n} · Despacho</span></div>
              <img className="th" src={im(SB + vr.ds[0].im, 128)} alt="" />
            </div>
          ) : null}
        </div>
      </section>

      <Como raw={raw} />

      <section className="mkl-sec mkl-pub" id="publicar" ref={formRef}>
        <div className="mkl-pub-tx">
          <h2>Publica tu local</h2>
          <p>Déjanos tus datos y te contactamos para contarte cómo entrar antes del lanzamiento.</p>
        </div>

        <PublicarLocalForm origen="marketplace" />
      </section>

      <footer className="mkl-ft">QuieroComer · Hecho en Chile</footer>
    </div>
  );
}

/** Formulario «Publica tu local» (tarjeta con datos, dirección y carta). Lo usan /marketplace y /agregarlocal
 *  (dueño, dic 2026: «Agrega tu local» con el mismo diseño). `origen` queda anotado en el CRM. */
export function PublicarLocalForm({ origen = "marketplace", boton = "Publicar mi local" }: { origen?: "marketplace" | "agregarlocal"; boton?: string }) {
  const [f, setF] = useState({ local: "", nombre: "", wa: "", email: "", web: "" });
  const [dir, setDir] = useState<Direccion>(DIR_VACIA); // dirección del local (Google: texto, lat, lng y comuna)
  const [pedirDir, setPedirDir] = useState(0);
  const [carta, setCarta] = useState<"no" | "link" | "foto">("no");
  const [link, setLink] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [paso, setPaso] = useState("");
  const [err, setErr] = useState("");
  const [ok, setOk] = useState<null | { carta: boolean }>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  const elegirFotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nuevos = Array.from(e.target.files || []);
    e.target.value = "";
    setFiles((prev) => {
      const todos = [...prev, ...nuevos].slice(0, 10);
      if (todos.reduce((s, x) => s + x.size, 0) > 50 * 1024 * 1024) { setErr("Las fotos pesan más de 50 MB en total."); return prev; }
      setErr("");
      return todos;
    });
  };

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErr("");
    const wa = f.wa.replace(/\D/g, "").replace(/^56/, "");
    if (f.local.trim().length < 2) return setErr("Escribe el nombre de tu local.");
    if (dir.texto.trim().length < 5) return setErr("Escribe la dirección de tu local.");
    if (f.nombre.trim().length < 2) return setErr("Escribe tu nombre.");
    if (!/^9\d{8}$/.test(wa)) return setErr("Revisa tu WhatsApp: son 9 dígitos y parte con 9.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return setErr("Revisa tu correo.");
    if (carta === "link" && link.trim().length < 4) return setErr("Pega el link de tu carta o elige «Después».");
    if (carta === "foto" && !files.length) return setErr("Sube al menos una foto de tu carta o elige «Después».");
    setBusy(true);
    // Dirección escrita pero no elegida de la lista: si Google la encuentra, se pide elegirla (así queda con su
    // latitud y longitud). Si no aparece en Google, se envía igual como texto.
    if (dir.lat == null) {
      const sug = await fetch(`/api/geo/search?q=${encodeURIComponent(dir.texto.trim())}`).then((r) => r.json()).catch(() => []);
      if (Array.isArray(sug) && sug.length) {
        setBusy(false);
        setPedirDir((n) => n + 1);
        return setErr("Elige la dirección de tu local de la lista, así queda bien ubicada en el mapa.");
      }
    }
    let leadId: string | null = null;
    let nota = "";
    try {
      // 1) Carta (opcional) por el conversor de siempre. Si el correo ya tiene carta, no se crea otra.
      if (carta !== "no") {
        const chk = await fetch(`/api/subircarta/check-email?email=${encodeURIComponent(f.email.trim())}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        if (chk?.hasActive || chk?.isDemo) nota = "Ya tenía una carta en QuieroComer con este correo; no se subió otra.";
        else if (carta === "link") {
          setPaso("Revisando tu carta…");
          let url = link.trim();
          if (!/^https?:\/\//i.test(url)) url = "https://" + url;
          const r = await fetch("/api/subircarta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cartaType: "LINK", cartaUrl: url }) });
          const d = await r.json().catch(() => ({}));
          if (!r.ok || !d.id) throw new Error(d.error || "No pudimos leer ese link. Revísalo o elige «Después».");
          leadId = d.id;
        } else {
          for (let i = 0; i < files.length; i++) {
            setPaso(`Subiendo foto ${i + 1} de ${files.length}…`);
            const fd = new FormData();
            fd.append("file", await comprimir(files[i]));
            if (leadId) fd.append("leadId", leadId);
            const r = await fetch("/api/subircarta/upload", { method: "POST", body: fd });
            const d = await r.json().catch(() => ({}));
            if (!r.ok || !d.id) throw new Error(d.error || `No pudimos subir ${files[i].name}.`);
            if (!leadId) leadId = d.id;
          }
        }
        if (leadId) {
          setPaso("Guardando tus datos…");
          const r = await fetch(`/api/subircarta/${leadId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ localName: f.local.trim(), ownerName: f.nombre.trim(), email: f.email.trim(), whatsapp: wa }) });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(d.error || "No pudimos guardar tus datos.");
          // Igual que «Sube tu carta»: el conversor corre aparte y le llega el correo cuando la carta está lista.
          fetch("/api/subircarta/process", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leadId }), keepalive: true }).catch(() => {});
        }
      }
      // 2) Al CRM como «nuevo» (o nota en el lead de la carta).
      setPaso("Enviando…");
      const r = await fetch("/api/public/marketplace-lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ origen, local: f.local, nombre: f.nombre, whatsapp: wa, email: f.email, comuna: dir.comuna, direccion: dir.texto.trim(), lat: dir.lat, lng: dir.lng, placeId: dir.placeId, web: f.web, leadId, nota }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No pudimos enviar tus datos. Intenta de nuevo.");
      setOk({ carta: !!leadId });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No pudimos enviar tus datos. Intenta de nuevo.");
    } finally {
      setBusy(false); setPaso("");
    }
  };

  return (
    <div className="mkl-card">
      {ok ? (
        <div className="mkl-ok">
          <span className="ic"><I n="check" s={28} c="#15803D" w={2.8} /></span>
          <h3>¡Listo, {f.nombre.trim().split(" ")[0]}!</h3>
          <p>{ok.carta ? "Recibimos tus datos y tu carta. Te llegará un correo cuando esté lista, y te escribiremos por WhatsApp para contarte los próximos pasos." : "Recibimos tus datos. Te escribiremos por WhatsApp para contarte los próximos pasos."}</p>
        </div>
      ) : (
        <form onSubmit={enviar} noValidate>
          <label>Nombre del local<input value={f.local} onChange={set("local")} autoComplete="organization" placeholder="Ej: Sushi del Barrio" /></label>
          <div className="mkl-dir">
            <label htmlFor="mkl-dir">Dirección del local</label>
            <DireccionInput id="mkl-dir" value={dir} onChange={(d) => { setDir(d); if (d.lat != null) setErr(""); }} pedir={pedirDir} placeholder="Calle y número, comuna" />
          </div>
          <label>Tu nombre<input value={f.nombre} onChange={set("nombre")} autoComplete="name" placeholder="Nombre y apellido" /></label>
          <div className="mkl-2">
            <label>WhatsApp<span className="mkl-wa"><em>+56</em><input value={f.wa} onChange={set("wa")} inputMode="tel" autoComplete="tel-national" placeholder="9 1234 5678" /></span></label>
            <label>Correo<input value={f.email} onChange={set("email")} type="email" inputMode="email" autoComplete="email" placeholder="tu@correo.cl" /></label>
          </div>
          <input className="mkl-hp" tabIndex={-1} autoComplete="off" value={f.web} onChange={set("web")} aria-hidden="true" />

          <div className="mkl-carta">
            <b>Tu carta <small>(recomendado)</small></b>
            <div className="mkl-seg" role="radiogroup" aria-label="Tu carta">
              <button type="button" className={carta === "link" ? "on" : ""} onClick={() => setCarta("link")}><I n="link" s={15} />Link</button>
              <button type="button" className={carta === "foto" ? "on" : ""} onClick={() => setCarta("foto")}><I n="photo" s={15} />Fotos o PDF</button>
              <button type="button" className={carta === "no" ? "on" : ""} onClick={() => setCarta("no")}>Después</button>
            </div>
            {carta === "link" ? <input value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" placeholder="Link de tu carta, Instagram o tienda" /> : null}
            {carta === "foto" ? (
              <>
                <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.pdf" onChange={elegirFotos} hidden />
                <button type="button" className="mkl-drop" onClick={() => fileRef.current?.click()}><I n="upload" s={18} c="#A86E00" w={2.4} />{files.length ? "Agregar más fotos" : "Elegir fotos o PDF"}</button>
                {files.length ? (
                  <div className="mkl-files">{files.map((x, i) => <span key={x.name + i}>{x.name}<button type="button" aria-label={`Quitar ${x.name}`} onClick={() => setFiles((a) => a.filter((_, j) => j !== i))}><I n="x" s={12} w={2.6} /></button></span>)}</div>
                ) : null}
              </>
            ) : null}
            {carta !== "no" ? <small className="mkl-note">La convertimos en una carta digital con fotos y te avisamos por correo cuando esté lista.</small> : null}
          </div>

          {err ? <div className="mkl-err" role="alert">{err}</div> : null}
          <button className="mkl-btn full" type="submit" disabled={busy}>{busy ? paso || "Enviando…" : boton}</button>
        </form>
      )}
    </div>
  );
}

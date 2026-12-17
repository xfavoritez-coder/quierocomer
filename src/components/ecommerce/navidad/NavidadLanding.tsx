"use client";
// Landing de pedidos de Navidad (diseño aprobado por el dueño, dic 2026: rojo navidad,
// nieve, esferas, luces, corona de pino alrededor del plato estrella).
// El pedido se arma en el MISMO carrito de la tienda (useCartStore) y se paga en el
// checkout de siempre en modo Navidad (?navidad=1): hora fija y solo pago online.
import { useEffect, useMemo, useState } from "react";
import { Fraunces, DM_Sans } from "next/font/google";
import type { StoreProduct } from "@/lib/ecommerce/storefront-data";
import type { NavidadFranjas } from "@/lib/ecommerce/navidad";
import { infoDia, normNombre, NAVIDAD_KEY, type NavidadSeleccion } from "@/lib/ecommerce/navidad-shared";
import { useCartStore } from "@/lib/ecommerce/cart-store";
import { clp } from "@/lib/ecommerce/format";
import ProductModal from "@/components/ecommerce/ProductModal";

const serif = Fraunces({ subsets: ["latin"], weight: ["600", "700"], style: ["normal", "italic"], display: "swap" });
const sans = DM_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], display: "swap" });

export interface NavidadSucursal {
  id: string;
  slug: string;
  nombre: string;
  direccion: string | null;
  productos: StoreProduct[];
  categorias: { id: string; name: string }[];
  franjas: NavidadFranjas;
}

type Modo = "pickup" | "delivery";

function rgb(hex: string): [number, number, number] {
  const h = (hex || "").replace("#", "");
  const f = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0").slice(0, 6);
  const n = parseInt(f, 16);
  return isNaN(n) ? [1, 56, 37] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const claro = (hex: string) => { const [r, g, b] = rgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.7; };

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
function fechaLarga(ymd: string): string {
  const i = infoDia(ymd);
  return `${i.dow} ${i.num} de ${MESES[Number(ymd.slice(5, 7)) - 1]}`;
}

// ── Decoración (SVG) ──────────────────────────────────────────────────────────
function Gorro({ className }: { className?: string }) {
  return <svg className={className} viewBox="0 0 64 56" aria-hidden="true"><use href="#nv-gorro" /></svg>;
}
function Estrella({ style }: { style?: React.CSSProperties }) {
  return <svg viewBox="0 0 24 24" style={style} aria-hidden="true"><path d="M12 1.5l2.2 6.6 6.9.2-5.5 4.2 2 6.7L12 15.3l-5.6 3.9 2-6.7L2.9 8.3l6.9-.2z" fill="currentColor" /></svg>;
}
const IPlus = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>;
const IMinus = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M5 12h14" /></svg>;
const ICal = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>;
const ICart = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M2.5 3h2.6l2.4 12.2a1.6 1.6 0 0 0 1.6 1.3h8.8a1.6 1.6 0 0 0 1.6-1.2L21.5 7H6" /></svg>;
const IArrow = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
const ILock = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>;

function Luces() {
  const [w, setW] = useState(0);
  useEffect(() => { const f = () => setW(window.innerWidth); f(); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  if (!w) return null;
  const n = Math.max(7, Math.round(w / 46)); const step = w / n;
  const cols = ["#FF5A4E", "#F7C65C", "#5BD18E", "#FFF3D6", "#6FB6FF"];
  let path = "M0 4";
  const bulbs: React.ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const x0 = i * step, x1 = (i + 1) * step;
    path += ` Q ${x0 + step / 2} 22 ${x1} 4`;
    bulbs.push(<g key={i} transform={`translate(${x0 + step / 2} 13) rotate(${i % 2 ? 8 : -8})`}><rect x="-3" y="-2" width="6" height="5" rx="1.2" fill="#2B3A33" /><ellipse className="bulb" style={{ animationDelay: `${(i % 5) * 0.45}s` }} cx="0" cy="9" rx="5" ry="8" fill={cols[i % cols.length]} /><ellipse cx="-1.5" cy="6.5" rx="1.4" ry="2.6" fill="#fff" opacity=".6" /></g>);
  }
  return <svg viewBox={`0 0 ${w} 40`}><path d={path} fill="none" stroke="#24352D" strokeWidth="1.6" />{bulbs}</svg>;
}

const ESFERAS_MOVIL: [number, number, string, number][] = [[5, 46, "bG", 28], [15, 88, "bR", 36], [85, 70, "bR", 32], [94, 30, "bW", 24]];
const ESFERAS_PC: [number, number, string, number][] = [[4, 70, "bR", 44], [8, 30, "bG", 28], [88, 90, "bG", 38], [95, 150, "bR", 50], [50, 40, "bW", 26]];
function Esferas({ lista, className }: { lista: typeof ESFERAS_MOVIL; className: string }) {
  return (
    <div className={className} aria-hidden="true">
      {lista.map(([x, h, g, s], i) => (
        <div key={i} className="orn" style={{ left: `calc(${x}% - ${s / 2}px)`, animationDuration: `${4 + i * 0.7}s`, animationDelay: `-${i}s` }}>
          <i style={{ height: h }} />
          <svg width={s} height={s * 1.15} viewBox="0 0 40 46"><rect x="15" y="0" width="10" height="7" rx="1.5" fill="#D9C08A" /><circle cx="20" cy="26" r="19" fill={`url(#nv-${g})`} /><ellipse cx="13" cy="19" rx="4" ry="6" fill="#fff" opacity=".35" transform="rotate(30 13 19)" /></svg>
        </div>
      ))}
    </div>
  );
}

/** Corona de pino alrededor del plato (pseudoaleatoria con semilla fija: igual en servidor y navegador). */
function Corona() {
  const nodos = useMemo(() => {
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const C = 150, R = 128; const out: React.ReactNode[] = [];
    const greens = ["#0B3D2A", "#0F5132", "#146C43", "#1B7F52", "#0A4A31"];
    for (let i = 0; i < 150; i++) {
      const a = rnd() * Math.PI * 2, r = R + (rnd() - 0.5) * 24; const x = C + Math.cos(a) * r, y = C + Math.sin(a) * r; const rot = a * 180 / Math.PI + 90 + (rnd() - 0.5) * 70;
      out.push(<ellipse key={`h${i}`} cx={x.toFixed(1)} cy={y.toFixed(1)} rx={(10 + rnd() * 7).toFixed(1)} ry={(2.6 + rnd() * 1.4).toFixed(1)} fill={greens[Math.floor(rnd() * greens.length)]} transform={`rotate(${rot.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})`} />);
    }
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + 0.3;
      for (let j = 0; j < 3; j++) {
        const r = R + (rnd() - 0.5) * 14; const aa = a + (rnd() - 0.5) * 0.12; const x = C + Math.cos(aa) * r, y = C + Math.sin(aa) * r;
        out.push(<g key={`b${k}-${j}`}><circle cx={x.toFixed(1)} cy={y.toFixed(1)} r="4.6" fill="#D62F36" /><circle cx={(x - 1.4).toFixed(1)} cy={(y - 1.4).toFixed(1)} r="1.3" fill="#fff" opacity=".6" /></g>);
      }
    }
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 1; const x = C + Math.cos(a) * (R + 2), y = C + Math.sin(a) * (R + 2);
      out.push(<g key={`e${k}`} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(.55)`}><path d="M0 -10 L2.4 -2.4 L10 0 L2.4 2.4 L0 10 L-2.4 2.4 L-10 0 L-2.4 -2.4Z" fill="#F7D488" /></g>);
    }
    return out;
  }, []);
  return (
    <svg className="corona" viewBox="0 0 300 300" aria-hidden="true">
      {nodos}
      <g transform="translate(150 272)"><path d="M0 0 C -30 -26, -54 -6, -38 12 C -28 22, -10 8, 0 0Z" fill="#C8262F" /><path d="M0 0 C 30 -26, 54 -6, 38 12 C 28 22, 10 8, 0 0Z" fill="#C8262F" /><path d="M-4 2 L -22 34 L -12 30 L -6 40 L 2 6Z" fill="#A51C25" /><path d="M4 2 L 22 34 L 12 30 L 6 40 L -2 6Z" fill="#A51C25" /><circle r="8" fill="#E0393F" /><path d="M-30 -10 C -22 -14, -12 -8, -6 -2" stroke="#E9575B" strokeWidth="3" fill="none" strokeLinecap="round" /></g>
    </svg>
  );
}

// ── Página ────────────────────────────────────────────────────────────────────
export default function NavidadLanding({ nombre, logoUrl, colorHeader, colorMarca, basePath, brandSlug, sucursales, estrellaNombre, notasPorProducto }: {
  nombre: string; logoUrl: string | null; colorHeader: string; colorMarca: string; basePath: string; brandSlug: string | null;
  sucursales: NavidadSucursal[]; estrellaNombre: string | null; notasPorProducto: boolean;
}) {
  const [mounted, setMounted] = useState(false);
  const [sucId, setSucId] = useState(sucursales[0].id);
  const suc = sucursales.find((s) => s.id === sucId) ?? sucursales[0];
  const modos: Modo[] = (["pickup", "delivery"] as Modo[]).filter((m) => suc.franjas[m === "pickup" ? "PICKUP" : "DELIVERY"].length > 0);
  const [modo, setModo] = useState<Modo>("pickup");
  const modoOk: Modo = modos.includes(modo) ? modo : modos[0] ?? "pickup";
  const dias = suc.franjas[modoOk === "pickup" ? "PICKUP" : "DELIVERY"];
  const [dia, setDia] = useState<string | null>(null);
  const diaOk = dias.find((d) => d.ymd === dia) ?? dias.find((d) => d.ymd.endsWith("-12-24")) ?? dias[0] ?? null;
  const [hora, setHora] = useState<string | null>(null);
  const horaOk = diaOk?.horas.find((h) => h.iso === hora) ?? null;
  const [modal, setModal] = useState<StoreProduct | null>(null);
  const [yendo, setYendo] = useState(false);

  // El verde de la marca (header, selección, barra). Si el header es claro, usamos el color principal.
  // Negro o gris casi negro (ej. Hand Roll): se suaviza a gris piedra, nunca negro puro.
  const base = claro(colorHeader) ? colorMarca : colorHeader;
  const [br, bg2, bb] = rgb(base);
  const g = Math.max(br, bg2, bb) - Math.min(br, bg2, bb) < 24 && (br + bg2 + bb) / 3 < 70 ? "#44403C" : base;
  const [gr, gg, gb] = rgb(g);
  const headerClaro = claro(colorHeader);

  const items = useCartStore((s) => s.items);
  const subtotal = useCartStore((s) => s.subtotal());
  const addItem = useCartStore((s) => s.addItem);
  const updateQty = useCartStore((s) => s.updateQty);

  // Sucursal guardada (marca): la misma que eligió en la tienda, si está en la lista.
  useEffect(() => {
    setMounted(true);
    if (!brandSlug || sucursales.length < 2) return;
    let guardada: string | null = null;
    try { guardada = localStorage.getItem(`qc-brand-branch:${brandSlug}`); } catch {}
    const s = sucursales.find((x) => x.slug === guardada);
    if (s) setSucId(s.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Liga el carrito a la sucursal elegida, con solo los productos de la carta de Navidad.
  useEffect(() => {
    const st = useCartStore.getState();
    const ids = sucursales.map((s) => s.id);
    if (st.restaurantId && !ids.includes(st.restaurantId)) st.setRestaurantId(suc.id); // otra tienda → carrito nuevo
    st.adoptRestaurant(suc.id, suc.productos);
    if (brandSlug) {
      try { localStorage.setItem(`qc-brand-branch:${brandSlug}`, suc.slug); } catch {}
      try { document.cookie = `qc-bb:${brandSlug}=${suc.slug}; path=/; max-age=86400; SameSite=Lax`; } catch {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suc.id]);

  const productos = suc.productos;
  const estrella = productos.find((p) => estrellaNombre && normNombre(p.name) === normNombre(estrellaNombre)) ?? null;
  const cats = suc.categorias.filter((k) => productos.some((p) => p.category_id === k.id));
  const [cat, setCat] = useState<string | null>(null);
  const catOk = cats.find((k) => k.name === cat) ?? (estrella ? cats.find((k) => k.id === estrella.category_id) : null) ?? cats[0] ?? null;
  const enCat = productos.filter((p) => !catOk || p.category_id === catOk.id);
  const estrellaEnCat = estrella && enCat.some((p) => p.id === estrella.id) ? estrella : null;

  const lineas = mounted ? items : [];
  const nItems = lineas.reduce((a, i) => a + i.quantity, 0);
  const total = mounted ? subtotal : 0;
  const cantidad = (p: StoreProduct) => lineas.filter((i) => i.product_id === p.id).reduce((a, i) => a + i.quantity, 0);

  function agregar(p: StoreProduct) {
    if (p.option_groups.length > 0) { setModal(p); return; }
    addItem({ product_id: p.id, name: p.name, unit_price: p.price, base_price: p.price, quantity: 1, image_url: p.image_url, toteat_code: p.toteat_code, is_happy_hour: p.is_happy_hour === true, promo_id: p.promo_id ?? null, options: [] });
  }
  function quitar(p: StoreProduct) {
    const linea = lineas.find((i) => i.product_id === p.id && i.options.length === 0 && !i.comment);
    if (linea) updateQty(p.id, [], -1);
  }

  const irACuando = () => document.getElementById("cuando")?.scrollIntoView({ behavior: "smooth" });
  function reservar() {
    if (!nItems) { document.getElementById("carta")?.scrollIntoView({ behavior: "smooth" }); return; }
    if (!horaOk || !diaOk) { irACuando(); return; }
    const st = useCartStore.getState();
    if (modoOk === "pickup") st.confirmPickup(); else st.setDeliveryType("delivery");
    const sel: NavidadSeleccion = { rid: suc.id, iso: horaOk.iso, modo: modoOk, ts: Date.now() };
    try { localStorage.setItem(NAVIDAD_KEY, JSON.stringify(sel)); } catch {}
    setYendo(true);
    window.location.href = `${basePath}/checkout?navidad=1`;
  }

  const cuando = horaOk && diaOk ? `${infoDia(diaOk.ymd).dow} ${infoDia(diaOk.ymd).num} dic · ${horaOk.label}` : null;
  const soloRetiro = modos.length === 1 && modos[0] === "pickup";
  const varias = sucursales.length > 1;

  const ctrl = (p: StoreProduct) => {
    const q = cantidad(p);
    if (q && p.option_groups.length === 0) return (
      <div className="qty"><button onClick={() => quitar(p)} aria-label="Quitar"><IMinus /></button><span>{q}</span><button onClick={() => agregar(p)} aria-label="Agregar"><IPlus /></button></div>
    );
    return <button className="add" onClick={() => agregar(p)} aria-label={`Agregar ${p.name}`}>{q ? <span className="addn">{q}</span> : <IPlus />}</button>;
  };

  const resumen = (
    <div className="sum">
      <div className="sum-h"><Gorro className="gorro" /><h4>Tu pedido</h4><small>Navidad en {nombre}</small></div>
      <div className="sum-b">
        {cuando ? (
          <div className="when"><ICal /><div><b>{fechaLarga(diaOk!.ymd)}</b><small>{modoOk === "delivery" ? "Llega a las" : "Retiras a las"} {horaOk!.label}{varias && modoOk === "pickup" ? ` · ${suc.nombre}` : ""}</small></div></div>
        ) : (
          <button className="when falta" onClick={irACuando}><ICal /><div><b>Elige el día y la hora</b><small>{diaOk ? fechaLarga(diaOk.ymd) : "Navidad"}</small></div></button>
        )}
        {nItems ? (
          <div className="items">{lineas.map((i, k) => <div className="it" key={k}><span>{i.quantity} × {i.name}{i.options.length ? ` (${i.options.map((o) => o.value).join(", ")})` : ""}</span><b>{clp(i.unit_price * i.quantity)}</b></div>)}</div>
        ) : <p className="empty">Aún no agregas nada.</p>}
        <div className="tot"><span>Total</span><span>{clp(total)}</span></div>
        {modoOk === "delivery" && nItems > 0 && <p className="nota">El despacho se suma al ingresar tu dirección.</p>}
        <button className="btn" disabled={!nItems || !horaOk || yendo} onClick={reservar}>{yendo ? "Un momento…" : "Reservar y pagar"}</button>
        <div className="lock"><ILock />Tu pedido queda reservado al pagar</div>
      </div>
    </div>
  );

  return (
    <div className={`nv ${sans.className}`} style={{ ["--g" as string]: g, ["--g-rgb" as string]: `${gr},${gg},${gb}`, ["--serif" as string]: serif.style.fontFamily }}>
      <style>{CSS}</style>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <defs>
          <symbol id="nv-gorro" viewBox="0 0 64 56">
            <path d="M8 40 C 14 22, 26 8, 44 6 C 52 5, 58 10, 56 18 C 54 24, 50 22, 49 30 L 50 40 Z" fill="#C8262F" />
            <path d="M8 40 C 14 22, 26 8, 44 6 C 40 12, 33 22, 30 40 Z" fill="#E0493C" opacity=".55" />
            <rect x="3" y="37" width="52" height="13" rx="6.5" fill="#FBFAF7" />
            <circle cx="55" cy="22" r="7" fill="#FBFAF7" />
          </symbol>
          <radialGradient id="nv-bR" cx="35%" cy="35%" r="70%"><stop offset="0" stopColor="#FF8A80" /><stop offset=".45" stopColor="#D63A3F" /><stop offset="1" stopColor="#7E141C" /></radialGradient>
          <radialGradient id="nv-bG" cx="35%" cy="35%" r="70%"><stop offset="0" stopColor="#FFF1C9" /><stop offset=".45" stopColor="#E2B45C" /><stop offset="1" stopColor="#94692A" /></radialGradient>
          <radialGradient id="nv-bW" cx="35%" cy="35%" r="70%"><stop offset="0" stopColor="#fff" /><stop offset=".5" stopColor="#F4EADB" /><stop offset="1" stopColor="#C9B89C" /></radialGradient>
        </defs>
      </svg>

      <header className="hd" style={{ background: colorHeader, color: headerClaro ? "#44403C" : "#fff" }}>
        <div className="wrap">
          <a className="logo" href={basePath || "/"} aria-label={nombre}>{logoUrl ? <img src={logoUrl} alt={nombre} /> : <b>{nombre}</b>}</a>
          <button className="hd-cart" onClick={reservar} aria-label="Tu pedido"><ICart />{nItems > 0 && <b style={{ boxShadow: `0 0 0 2px ${colorHeader}` }}>{nItems}</b>}</button>
        </div>
        <div className="luces"><Luces /></div>
      </header>

      <section className="hero">
        <div className="nieve" />
        <Esferas lista={ESFERAS_MOVIL} className="orns m" />
        <Esferas lista={ESFERAS_PC} className="orns d" />
        <div className="wrap">
          <div>
            <span className="tag">Navidad en {nombre}</span>
            <h1>Reserva tu <em>Nochebuena</em></h1>
            <p>Pide ahora, paga y el 24 solo lo disfrutas.</p>
            <a className="cta" href="#cuando" onClick={(e) => { e.preventDefault(); irACuando(); }}>Hacer mi pedido <IArrow /></a>
          </div>
          {estrella?.image_url && (
            <div className="plato">
              <Corona />
              <div className="foto"><img src={estrella.image_url} alt={estrella.name} /></div>
              <div className="etq"><small>La estrella</small><b>{estrella.name}</b></div>
            </div>
          )}
        </div>
        <svg className="ola" viewBox="0 0 400 46" preserveAspectRatio="none" aria-hidden="true"><path d="M0 26 C 30 6, 55 40, 85 22 S 140 4, 170 24 S 230 44, 260 22 S 320 2, 350 22 S 390 36, 400 20 L 400 46 L 0 46 Z" fill="#FBF6EE" /></svg>
      </section>

      <main>
        <div className="wrap">
          <div>
            <div className="pasos"><span className="paso"><b>1</b>Elige</span><span className="paso"><b>2</b>Paga</span><span className="paso"><b>3</b>{soloRetiro ? "Retira el 24" : "Listo el 24"}</span></div>
          </div>

          <section className="sec" id="cuando">
            <h2><Estrella style={{ color: "#E2B45C" }} />¿Cuándo?</h2>
            {modos.length > 1 && (
              <div className="seg">
                {modos.map((m) => <button key={m} className={modoOk === m ? "on" : ""} onClick={() => { setModo(m); setHora(null); }}>{m === "pickup" ? "Retiro en local" : "Despacho"}</button>)}
              </div>
            )}
            {varias && (
              <div className="locs">
                <div className="lbl">{modoOk === "delivery" ? "Local que despacha" : "¿En qué local retiras?"}</div>
                <div className="horas">
                  {sucursales.map((s) => <button key={s.id} className={`hora ${s.id === suc.id ? "on" : ""}`} onClick={() => { setSucId(s.id); setHora(null); }}>{s.nombre}</button>)}
                </div>
              </div>
            )}
            {dias.length === 0 ? (
              <p className="vacio">Ya no quedan horarios para reservar. Escríbenos y te ayudamos.</p>
            ) : (
              <>
                <div className="dias" style={{ gridTemplateColumns: `repeat(${Math.min(dias.length, 4)}, minmax(0,1fr))` }}>
                  {dias.map((d) => { const i = infoDia(d.ymd); return (
                    <button key={d.ymd} className={`dia ${diaOk?.ymd === d.ymd ? "on" : ""}`} onClick={() => { setDia(d.ymd); setHora(null); }}>
                      <span className="m">DIC</span><span className="d">{i.num}</span><span className="w">{i.sub}</span>{i.especial && <Gorro className="gorro" />}
                    </button>
                  ); })}
                </div>
                <div className="horas">
                  {(diaOk?.horas ?? []).map((h) => <button key={h.iso} className={`hora ${horaOk?.iso === h.iso ? "on" : ""}`} onClick={() => setHora(h.iso)}>{h.label}</button>)}
                </div>
                {modoOk === "delivery" && <p className="nota">La dirección la ingresas al pagar.</p>}
              </>
            )}
          </section>

          <section className="sec carta" id="carta">
            <h2><Estrella style={{ color: "#E2B45C" }} />La carta de Navidad</h2>
            {cats.length > 1 && (
              <div className="tabs">{cats.map((k) => <button key={k.id} className={`tab ${catOk?.id === k.id ? "on" : ""}`} onClick={() => setCat(k.name)}>{k.name}</button>)}</div>
            )}
            {estrellaEnCat && (
              <article className="star">
                <div className="im">{estrellaEnCat.image_url && <img src={estrellaEnCat.image_url} alt="" />}<span className="rib"><Estrella />La estrella de Navidad</span></div>
                <div className="bd"><h3>{estrellaEnCat.name}</h3>{estrellaEnCat.description && <p>{estrellaEnCat.description}</p>}<div className="ft"><span className="pr">{clp(estrellaEnCat.price)}</span>{ctrl(estrellaEnCat)}</div></div>
              </article>
            )}
            <div className="grid">
              {enCat.filter((p) => p.id !== estrellaEnCat?.id).map((p, k) => (
                <article className="pc" key={p.id}>
                  {k < 3 && k % 2 === 0 && <Gorro className="gorro" />}
                  <div className="im">{p.image_url ? <img src={p.image_url} alt="" loading="lazy" /> : <div className="ph" />}</div>
                  <div className="bd"><h3>{p.name}</h3>{p.description && <p>{p.description}</p>}<div className="ft"><span className="pr">{clp(p.price)}</span>{ctrl(p)}</div></div>
                </article>
              ))}
            </div>
          </section>

          <aside className="side">{resumen}</aside>
        </div>
      </main>

      <footer>
        <svg className="ola2" viewBox="0 0 400 30" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0 L400 0 L400 10 C 360 26, 330 4, 290 16 S 220 28, 180 12 S 100 0, 60 16 S 20 22, 0 10 Z" fill="#FBF6EE" /></svg>
        <div className="fz">Felices fiestas</div>
        <small>{nombre}</small>
        <a className="volver" href={basePath || "/"}>Ver la carta completa</a>
      </footer>

      <div className={`bar ${nItems > 0 ? "on" : ""}`}>
        <div className="bi"><b>{clp(total)}</b><small className={cuando ? "" : "falta"}>{cuando ?? "Falta elegir la hora"}</small></div>
        <button className="btn" disabled={yendo} onClick={cuando ? reservar : irACuando}>{yendo ? "Un momento…" : cuando ? "Reservar y pagar" : "Elegir hora"}</button>
      </div>

      {modal && <ProductModal key={modal.id} product={modal} primaryColor="#B3202A" itemNotes={notasPorProducto} onClose={() => setModal(null)} />}
    </div>
  );
}

const CSS = `
.nv{--r:#B3202A;--r2:#8E1820;--r3:#D63A3F;--rs:#FBE7E5;--gold:#E2B45C;--cr:#FBF6EE;--cr2:#F3ECDF;--ink:#292524;--ink2:#57534E;--mute:#8A847B;--line:#EAE2D4;background:var(--cr);color:var(--ink);font-size:15px;line-height:1.45;overflow-x:clip;min-height:100vh}
.nv *{box-sizing:border-box}
.nv button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;padding:0}
.nv a{color:inherit;text-decoration:none}
.nv img{display:block;max-width:100%}
.nv h1,.nv h2,.nv h3,.nv h4,.nv p{margin:0}
.nv .wrap{max-width:1160px;margin:0 auto;padding:0 16px}
.nv .hd{position:relative;z-index:5}
.nv .hd .wrap{display:flex;align-items:center;justify-content:space-between;height:60px}
.nv .logo{display:flex;align-items:center;height:44px;max-width:150px}
.nv .logo img{max-height:44px;width:auto;object-fit:contain}
.nv .logo b{font-size:18px}
.nv .hd-cart{position:relative;width:40px;height:40px;display:grid;place-items:center}
.nv .hd-cart svg{width:22px;height:22px}
.nv .hd-cart b{position:absolute;top:2px;right:0;min-width:18px;height:18px;border-radius:9px;background:var(--r3);color:#fff;font-size:11px;display:grid;place-items:center;padding:0 5px}
.nv .luces{position:absolute;left:0;right:0;top:52px;height:40px;pointer-events:none;z-index:6}
.nv .luces svg{width:100%;height:40px;overflow:visible;display:block}
.nv .bulb{animation:nvBrillo 2.4s ease-in-out infinite}
@keyframes nvBrillo{0%,100%{opacity:1}50%{opacity:.55}}
.nv .hero{position:relative;background:radial-gradient(120% 80% at 50% 30%,#C82A33 0%,#A51C25 55%,#7E141C 100%);color:#fff;overflow:hidden;padding:64px 0 0}
.nv .nieve{position:absolute;inset:0;pointer-events:none;opacity:.7;background-image:radial-gradient(circle,#fff 1.3px,transparent 1.8px),radial-gradient(circle,rgba(255,255,255,.85) 1px,transparent 1.4px),radial-gradient(circle,rgba(255,255,255,.7) 2px,transparent 2.5px);background-size:120px 120px,70px 70px,210px 210px;background-position:0 0,30px 40px,90px 20px;animation:nvCae 36s linear infinite}
@keyframes nvCae{to{background-position:0 720px,30px 460px,90px 1280px}}
.nv .orns{position:absolute;inset:0;pointer-events:none}
.nv .orns.d{display:none}
.nv .orn{position:absolute;top:0;transform-origin:50% 0;animation:nvMece 5s ease-in-out infinite alternate}
.nv .orn i{display:block;width:1.5px;margin:0 auto;background:rgba(255,255,255,.45)}
.nv .orn svg{display:block;margin:-2px auto 0}
@keyframes nvMece{from{transform:rotate(-4deg)}to{transform:rotate(4deg)}}
@media (prefers-reduced-motion:reduce){.nv .nieve,.nv .orn,.nv .bulb{animation:none}}
.nv .hero .wrap{position:relative;display:grid;gap:8px;text-align:center;justify-items:center}
.nv .tag{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--gold)}
.nv .tag:before,.nv .tag:after{content:"";width:18px;height:1px;background:currentColor;opacity:.7}
.nv .hero h1{font-family:var(--serif),Georgia,serif;font-weight:700;font-size:50px;line-height:.98;letter-spacing:-.02em;margin:12px 0 10px}
.nv .hero h1 em{font-style:italic;font-weight:600;color:#FFE3B0;display:block}
.nv .hero p{font-size:17px;color:#FBD9D6;max-width:340px;margin:0 auto}
.nv .cta{display:inline-flex;align-items:center;gap:10px;height:54px;padding:0 26px;border-radius:99px;background:#fff;color:var(--r);font-weight:800;font-size:16px;margin-top:20px;box-shadow:0 14px 30px -14px rgba(0,0,0,.5)}
.nv .cta svg{width:18px;height:18px}
.nv .plato{position:relative;width:300px;height:300px;margin:14px auto 0}
.nv .plato .foto{position:absolute;inset:34px;border-radius:50%;overflow:hidden;box-shadow:0 0 0 7px #F7EFE3,0 24px 40px -18px rgba(0,0,0,.6);background:#F7EFE3}
.nv .plato .foto img{width:100%;height:100%;object-fit:cover}
.nv .plato svg.corona{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.nv .etq{position:absolute;right:-6px;top:38px;transform:rotate(9deg);background:#FFF8EC;color:var(--ink);border-radius:10px;padding:8px 12px 8px 18px;text-align:left;box-shadow:0 10px 20px -10px rgba(0,0,0,.5);max-width:170px}
.nv .etq:before{content:"";position:absolute;left:6px;top:50%;width:6px;height:6px;margin-top:-3px;border-radius:50%;background:var(--r)}
.nv .etq small{display:block;font-size:11px;color:var(--mute);font-weight:600}
.nv .etq b{font-size:14px;font-weight:800;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.25}
.nv .ola{display:block;width:100%;height:46px;margin-top:-6px;position:relative}
.nv .pasos{display:flex;justify-content:center;gap:2px;margin:0 0 -6px;flex-wrap:nowrap}
.nv .paso{display:flex;align-items:center;gap:7px;font-weight:700;font-size:14px;color:var(--g);padding:6px 4px;white-space:nowrap}
.nv .paso b{width:26px;height:26px;border-radius:50%;background:var(--r);color:#fff;display:grid;place-items:center;font-size:13px}
.nv .paso+.paso:before{content:"";width:12px;height:1.5px;background:#E0D5C3;margin-right:4px}
.nv main .wrap>*{min-width:0}
.nv main .wrap{display:grid;grid-template-columns:minmax(0,1fr);gap:34px;padding-top:20px;padding-bottom:130px}
.nv .sec h2{font-family:var(--serif),Georgia,serif;font-weight:700;font-size:30px;letter-spacing:-.015em;line-height:1.05;margin-bottom:16px;display:flex;align-items:center;gap:10px}
.nv .sec h2 svg{width:24px;height:24px;flex:none}
.nv .seg{display:inline-grid;grid-template-columns:1fr 1fr;background:#fff;border:1px solid var(--line);border-radius:99px;padding:4px;margin-bottom:16px;width:100%;max-width:420px}
.nv .seg button{height:42px;border-radius:99px;font-weight:700;font-size:14.5px;color:var(--ink2)}
.nv .seg button.on{background:var(--g);color:#fff}
.nv .locs{margin-bottom:16px}
.nv .lbl{font-size:13px;font-weight:700;color:var(--ink2);margin-bottom:8px}
.nv .dias{display:grid;gap:10px;margin-bottom:14px;max-width:560px}
.nv .dia{background:#fff;border:1.5px solid var(--line);border-radius:18px;text-align:center;position:relative;padding-bottom:10px;transition:transform .15s}
.nv .dia .m{display:block;background:var(--cr2);color:var(--ink2);font-size:11.5px;font-weight:800;letter-spacing:.14em;padding:6px 0;border-radius:16px 16px 0 0}
.nv .dia .d{display:block;font-family:var(--serif),Georgia,serif;font-weight:700;font-size:38px;line-height:1;margin-top:8px}
.nv .dia .w{display:block;font-size:12.5px;color:var(--ink2);font-weight:600;margin-top:4px}
.nv .dia.on{border-color:var(--r);background:var(--r);color:#fff;transform:translateY(-2px);box-shadow:0 12px 22px -12px rgba(179,32,42,.7)}
.nv .dia.on .m{background:var(--r2);color:#FFD9D4}
.nv .dia.on .w{color:#FFE3B0}
.nv .dia .gorro{position:absolute;width:38px;right:-12px;top:-20px;transform:rotate(20deg);filter:drop-shadow(0 3px 4px rgba(0,0,0,.2))}
.nv .horas{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px;margin:0 -16px;padding-left:16px;padding-right:16px}
.nv .horas::-webkit-scrollbar{display:none}
.nv .hora{flex:none;height:44px;padding:0 18px;border-radius:99px;border:1.5px solid var(--line);background:#fff;font-weight:700;font-size:14.5px;font-variant-numeric:tabular-nums}
.nv .hora.on{border-color:var(--g);background:var(--g);color:#fff}
.nv .nota{font-size:13px;color:var(--ink2);margin-top:10px}
.nv .vacio{background:#fff;border:1px solid var(--line);border-radius:16px;padding:14px 16px;color:var(--ink2);font-size:14.5px}
.nv .tabs{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;margin:0 -16px 16px;padding:0 16px}
.nv .tabs::-webkit-scrollbar{display:none}
.nv .tab{flex:none;height:40px;padding:0 18px;border-radius:99px;border:1.5px solid var(--line);background:#fff;font-weight:700;font-size:14px;color:var(--ink2)}
.nv .tab.on{background:var(--rs);border-color:#F3C3BE;color:var(--r)}
.nv .star{position:relative;border-radius:24px;overflow:hidden;background:var(--g);color:#fff;display:grid;margin-bottom:14px}
.nv .star .im{position:relative;aspect-ratio:16/10;background:rgba(255,255,255,.08)}
.nv .star .im img{width:100%;height:100%;object-fit:cover}
.nv .star .im:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(var(--g-rgb),0) 45%,rgba(var(--g-rgb),.95) 100%)}
.nv .star .rib{position:absolute;left:14px;top:14px;z-index:2;background:var(--r);color:#fff;font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;padding:6px 12px 6px 10px;border-radius:8px;display:flex;align-items:center;gap:6px}
.nv .star .rib svg{width:14px;height:14px}
.nv .star .bd{padding:0 18px 18px;margin-top:-56px;position:relative;z-index:2}
.nv .star h3{font-family:var(--serif),Georgia,serif;font-size:26px;line-height:1.08;font-weight:700}
.nv .star p{color:rgba(255,255,255,.78);font-size:14.5px;margin-top:6px;max-width:460px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.nv .star .ft{display:flex;align-items:center;justify-content:space-between;margin-top:14px}
.nv .star .pr{font-size:20px;font-weight:800}
.nv .grid{display:grid;grid-template-columns:minmax(0,1fr);gap:12px}
.nv .pc{background:#fff;border:1px solid var(--line);border-radius:20px;display:grid;grid-template-columns:136px minmax(0,1fr);position:relative}
.nv .pc .im{position:relative;border-radius:20px 0 0 20px;overflow:hidden;background:var(--cr2)}
.nv .pc .im img{width:100%;height:100%;object-fit:cover;min-height:150px}
.nv .pc .im .ph{min-height:150px}
.nv .pc .bd{padding:14px 14px 14px 16px;display:flex;flex-direction:column;min-width:0}
.nv .pc h3{font-size:18px;line-height:1.375;font-weight:700;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.nv .pc p{font-size:14.5px;line-height:1.375;color:var(--mute);margin-top:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.nv .pc .ft{margin-top:auto;padding-top:10px;display:flex;align-items:center;justify-content:space-between;gap:8px}
.nv .pc .pr{font-weight:600;font-size:15px;color:var(--ink2)}
.nv .pc .gorro{position:absolute;width:40px;left:-6px;top:-12px;transform:rotate(-20deg);z-index:2}
.nv .add{width:38px;height:38px;border-radius:50%;background:var(--r);color:#fff;display:grid;place-items:center;flex:none;box-shadow:0 6px 12px -6px rgba(179,32,42,.8)}
.nv .add svg{width:18px;height:18px}
.nv .addn{font-weight:800;font-size:15px}
.nv .star .add{width:46px;height:46px;background:#fff;color:var(--r)}
.nv .qty{display:flex;align-items:center;gap:2px;background:var(--r);border-radius:99px;color:#fff;height:38px;padding:0 3px}
.nv .qty button{width:32px;height:32px;border-radius:50%;display:grid;place-items:center;color:#fff}
.nv .qty button svg{width:16px;height:16px}
.nv .qty span{min-width:20px;text-align:center;font-weight:800;font-size:15px}
.nv .star .qty{background:#fff;color:var(--r);height:46px}
.nv .star .qty button{color:var(--r)}
.nv .side{display:none}
.nv .sum{background:#fff;border:1px solid var(--line);border-radius:22px;overflow:hidden}
.nv .sum-h{background:var(--r);color:#fff;padding:16px 18px;position:relative;overflow:hidden}
.nv .sum-h h4{font-family:var(--serif),Georgia,serif;font-size:21px;font-weight:700}
.nv .sum-h small{color:#FFD9D4;font-size:13px}
.nv .sum-h .gorro{position:absolute;width:54px;right:10px;top:-6px;transform:rotate(14deg)}
.nv .sum-b{padding:16px 18px}
.nv .when{display:flex;gap:10px;align-items:center;background:var(--cr);border-radius:14px;padding:10px 12px;margin-bottom:12px;width:100%;text-align:left}
.nv .when svg{width:18px;height:18px;color:var(--r);flex:none}
.nv .when b{display:block;font-size:14px}
.nv .when small{font-size:12.5px;color:var(--ink2)}
.nv .when.falta b{color:var(--r)}
.nv .items{display:flex;flex-direction:column;gap:8px;margin-bottom:12px}
.nv .it{display:flex;justify-content:space-between;gap:10px;font-size:14px}
.nv .it span{color:var(--ink2);min-width:0}
.nv .it b{white-space:nowrap}
.nv .empty{font-size:14px;color:var(--mute);padding:4px 0 12px}
.nv .tot{display:flex;justify-content:space-between;border-top:1px solid var(--line);padding-top:12px;margin-bottom:14px;font-weight:800;font-size:17px}
.nv .sum .nota{margin:-6px 0 12px;font-size:12.5px}
.nv .btn{width:100%;height:54px;border-radius:99px;background:var(--r);color:#fff;font-weight:800;font-size:16px;display:flex;align-items:center;justify-content:center;gap:8px}
.nv .btn:hover{background:#A01C25}
.nv .btn:disabled{background:#D9A5A3;cursor:not-allowed}
.nv .lock{display:flex;justify-content:center;align-items:center;gap:6px;font-size:12.5px;color:var(--mute);margin-top:10px}
.nv .lock svg{width:14px;height:14px}
.nv .bar{position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:40;background:var(--g);color:#fff;border-radius:22px;padding:10px 10px 10px 18px;display:flex;align-items:center;gap:12px;transform:translateY(160%);transition:transform .25s;box-shadow:0 18px 30px -14px rgba(0,0,0,.5)}
.nv .bar.on{transform:none}
.nv .bar .bi{flex:1;min-width:0}
.nv .bar .bi b{display:block;font-size:16px}
.nv .bar .bi small{display:block;font-size:12.5px;color:rgba(255,255,255,.72);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nv .bar .bi small.falta{color:#FFC9C2;font-weight:600}
.nv .bar .btn{width:auto;padding:0 20px;height:48px;flex:none}
.nv footer{background:var(--g);color:rgba(255,255,255,.8);position:relative;padding:48px 0 110px;overflow:hidden;text-align:center}
.nv footer .fz{font-family:var(--serif),Georgia,serif;font-style:italic;font-size:30px;color:#fff}
.nv footer small{display:block;margin-top:6px;font-size:13px;color:rgba(255,255,255,.65)}
.nv footer .volver{display:inline-block;margin-top:14px;font-size:13.5px;font-weight:700;color:#fff;border-bottom:1px solid rgba(255,255,255,.4);padding-bottom:2px}
.nv .ola2{position:absolute;left:0;right:0;top:-1px;width:100%;height:30px}
@media (min-width:720px){.nv .grid{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
@media (min-width:980px){
  .nv .hero{padding-top:70px}
  .nv .orns.m{display:none}.nv .orns.d{display:block}
  .nv .hero .wrap{grid-template-columns:1.05fr .95fr;text-align:left;justify-items:start;align-items:center;gap:20px;padding-bottom:10px}
  .nv .hero h1{font-size:84px}
  .nv .hero p{font-size:19px;max-width:420px;margin:0}
  .nv .plato{width:440px;height:440px;margin:0 auto}
  .nv .plato .foto{inset:50px}
  .nv .etq{right:10px;top:70px;max-width:200px}
  .nv .etq b{font-size:15px}
  .nv .pasos{justify-content:flex-start}
  .nv main .wrap{grid-template-columns:minmax(0,1fr) 350px;align-items:start;gap:36px}
  .nv .side{display:block;position:sticky;top:20px;grid-column:2;grid-row:1 / span 3}
  .nv .bar{display:none}
  .nv .star{grid-template-columns:1.1fr 1fr}
  .nv .star .im{aspect-ratio:auto;min-height:300px}
  .nv .star .im:after{background:linear-gradient(90deg,rgba(var(--g-rgb),0) 60%,rgba(var(--g-rgb),1) 100%)}
  .nv .star .bd{margin:0;padding:26px 26px 22px 8px;display:flex;flex-direction:column;justify-content:center}
  .nv .star h3{font-size:32px}
  .nv footer{padding-bottom:40px}
  .nv main .wrap{padding-bottom:60px}
}
`;

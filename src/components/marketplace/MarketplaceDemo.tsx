"use client";
// ═══════════════════════════════════════════════════════════
//  Marketplace QuieroComer (/demo) — buscador de platos reales.
//  Pedidos: un carrito por local (localStorage «qc-demo-carts»). Al pedir,
//  se copia ese carrito al carrito de la tienda online («qc-ecommerce-cart»,
//  el mismo formato que usa la tienda) y se abre su checkout real en otra
//  pestaña. El checkout, los precios y el pago son los de siempre: no se
//  toca nada de la tienda. Al volver, si la tienda vació su carrito
//  (pedido hecho), se quita ese local de aquí.
// ═══════════════════════════════════════════════════════════
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MkData, MkLocal, MkPlato } from "@/lib/marketplace/demo";
import type { StorefrontData, StoreProduct, StoreOptionGroup } from "@/lib/ecommerce/storefront-data";
import type { CartItem, CartItemOption } from "@/lib/ecommerce/cart-store";
import { computeDistanceFee, type DeliveryConfig } from "@/lib/ecommerce/delivery";

type Mode = "despacho" | "retiro" | "local";
type Tab = "platos" | "locales" | "mapa";
type Place = { n: string; lat: number; lng: number };
type Modal =
  | { k: "where" }
  | { k: "local"; id: string }
  | { k: "opts"; plato: MkPlato; prod: StoreProduct }
  | { k: "cart" }
  | null;

// ── Íconos ────────────────────────────────────────────────
const P: Record<string, string> = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', chev: '<path d="m6 9 6 6 6-6"/>', right: '<path d="m9 6 6 6-6 6"/>',
  back: '<path d="m15 6-6 6 6 6"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  bag: '<path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>', bike: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17h4l3-7h3l2 7M10 10h3"/>',
  walk: '<circle cx="13" cy="4.5" r="2"/><path d="m9 21 2-6 3 3v3M8 11l3-3 3 2 2 3M11 8l-1 6"/>', heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  nav: '<path d="m3 11 18-8-8 18-2-8z"/>', menu: '<path d="M4 7h16M4 12h16M4 17h10"/>', check: '<path d="m5 12 5 5 9-10"/>',
  map: '<path d="m9 4-6 3v13l6-3 6 3 6-3V4l-6 3z"/><path d="M9 4v13M15 7v13"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  book: '<path d="M12 6.5C10.5 5 8 4.5 4 4.5v14c4 0 6.5.5 8 2 1.5-1.5 4-2 8-2v-14c-4 0-6.5.5-8 2z"/><path d="M12 6.5v14"/>',
  loc: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
};
function Ic({ n, s = 18, c = "currentColor", w = 2 }: { n: string; s?: number; c?: string; w?: number }) {
  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none" }} dangerouslySetInnerHTML={{ __html: P[n] }} />;
}
const Leaf = () => <svg className="lf" width="12" height="12" viewBox="0 0 24 24" style={{ flex: "none" }}><path fill="#16A34A" d="M21 3C10 3 4 8.5 4 16.5c0 1.3.2 2.5.5 3.5.8-3.6 3.6-7.6 9.5-10.5-4.6 3.4-7 7.3-7.8 11 1 .3 2 .5 3.1.5C17 21 21 14 21 3z" /></svg>;
const Star = () => <svg width="13" height="13" viewBox="0 0 24 24" style={{ flex: "none" }}><path fill="#FEAC01" d="m12 2.8 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" /></svg>;
const PinF = () => <svg width="18" height="18" viewBox="0 0 24 24" style={{ flex: "none" }}><path d="M12 22.5s-7.6-6.7-7.6-12.4a7.6 7.6 0 0 1 15.2 0c0 5.7-7.6 12.4-7.6 12.4z" fill="#FEAC01" /><circle cx="12" cy="10" r="2.9" fill="#fff" /></svg>;

// ── Utilidades ────────────────────────────────────────────
const $$ = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");
// SVG e ICO no pasan por el optimizador de imágenes de Next: se usan directo.
const img = (u: string | null | undefined, w = 384) => (u && /^https:\/\//.test(u) ? (/\.(svg|ico)(\?|$)/i.test(u) ? u : `/_next/image?url=${encodeURIComponent(u)}&w=${w}&q=75`) : "");
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const kmTxt = (k: number | null) => (k == null ? "" : k < 1 ? `${Math.round(k * 1000)} m` : `${k.toFixed(1).replace(".", ",")} km`);
function haversine(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, toR = (x: number) => (x * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat), dLng = toR(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const lineKey = (i: { product_id: string; options: CartItemOption[]; comment?: string }) =>
  i.product_id + "|" + i.options.map((o) => o.value_id).sort().join(",") + "|" + (i.comment || "");
const tiempo = (t: string | null) => (t ? (/min/.test(t) ? t : `${t} min`) : null);
const leer = <T,>(k: string, fb: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fb; } catch { return fb; } };
const guardar = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin espacio o bloqueado */ } };

const COMUNAS: Place[] = [
  { n: "Providencia", lat: -33.4263, lng: -70.6175 }, { n: "Las Condes", lat: -33.4138, lng: -70.5838 }, { n: "Ñuñoa", lat: -33.4569, lng: -70.5975 },
  { n: "Santiago Centro", lat: -33.4430, lng: -70.6510 }, { n: "Vitacura", lat: -33.3866, lng: -70.5805 }, { n: "La Reina", lat: -33.4450, lng: -70.5400 },
  { n: "Recoleta", lat: -33.4060, lng: -70.6400 }, { n: "La Florida", lat: -33.5225, lng: -70.5985 }, { n: "Macul", lat: -33.4900, lng: -70.5990 },
  { n: "San Miguel", lat: -33.4970, lng: -70.6510 }, { n: "Maipú", lat: -33.5110, lng: -70.7580 }, { n: "Puente Alto", lat: -33.6110, lng: -70.5750 },
];
const MODES: [Mode, string, string, string][] = [
  ["despacho", "Despacho", "bike", "Te lo llevan a tu dirección"],
  ["retiro", "Retiro", "bag", "Lo pides aquí y lo retiras listo"],
  ["local", "Ir al local", "walk", "Para ir a comer allá: todos los locales"],
];
// Antojos: palabra → patrón (para los tiles y para el buscador).
const ANTOJOS: [string, string, RegExp][] = [
  ["Sushi", "sushi", /sushi|\broll|nigiri|sashimi|maki|gyoza|nikkei|hand ?roll|gohan|temaki/],
  ["Pizza", "pizza", /pizza/],
  ["Hamburguesas", "hamburguesa", /hamburguesa|burger/],
  ["Completos", "completo", /completo|\bitaliano\b|hot ?dog|\bas\b|churrasco/],
  ["Empanadas", "empanada", /empanada/],
  ["Pollo", "pollo", /pollo|chicken|alitas|wings|nuggets|crispy/],
  ["Sándwiches", "sandwich", /sandwich|sándwich|chacarero|barros|lomito|ave palta|baguette|ciabatta/],
  ["Ensaladas y bowls", "ensalada", /ensalada|\bbowl|poke/],
  ["Pastas", "pasta", /pasta|lasagna|lasaña|ravioli|gnocchi|ñoqui|fettuccine|spaghetti|tallarin/],
  ["Postres", "postre", /postre|torta|helado|brownie|cheesecake|waffle|churro|kuchen|tiramis|mousse|\bpie\b|alfajor|galleta|cookie|crepe|panqueque/],
  ["Tacos", "taco", /taco|burrito|quesadilla|nacho/],
  ["Café", "cafe", /\bcafe\b|latte|capuccino|cappuccino|espresso|americano/],
];
const STOP = new Set("de con y el la los las en un una para que quiero comer algo rico me unos unas al del".split(" "));

// ── Modal de opciones (modificadores) de un plato ─────────
function OptsModal({ prod, localName, onAdd }: { prod: StoreProduct; localName: string; onAdd: (item: CartItem) => void }) {
  const [selv, setSelv] = useState<Record<string, string[]>>({});
  const [n, setN] = useState(1);
  const [err, setErr] = useState<string | null>(null);
  const groups = prod.option_groups;
  const toggle = (g: StoreOptionGroup, vid: string) => setSelv((s) => {
    const cur = s[g.id] || [];
    if (g.max_select === 1) return { ...s, [g.id]: cur[0] === vid && !g.is_required ? [] : [vid] };
    if (cur.includes(vid)) return { ...s, [g.id]: cur.filter((x) => x !== vid) };
    if (g.max_select > 0 && cur.length >= g.max_select) return s;
    return { ...s, [g.id]: [...cur, vid] };
  });
  const delta = groups.reduce((s, g) => s + (selv[g.id] || []).reduce((a, id) => a + (g.values.find((v) => v.id === id)?.price_delta || 0), 0), 0);
  const unit = prod.price + delta;
  const agregar = () => {
    for (const g of groups) {
      const need = Math.max(g.is_required ? 1 : 0, g.min_select);
      if ((selv[g.id] || []).length < need) { setErr(need > 1 ? `Elige al menos ${need} en «${g.name}»` : `Elige una opción en «${g.name}»`); return; }
    }
    const options: CartItemOption[] = [];
    for (const g of groups) for (const id of selv[g.id] || []) { const v = g.values.find((x) => x.id === id); if (v) options.push({ group_id: g.id, group_name: g.name, value_id: v.id, value: v.name, price_delta: v.price_delta, toteat_modifier_code: v.toteat_modifier_code }); }
    onAdd({ product_id: prod.id, name: prod.name, unit_price: unit, base_price: prod.price, quantity: n, image_url: prod.image_url, toteat_code: prod.toteat_code, is_happy_hour: prod.is_happy_hour === true, promo_id: prod.promo_id ?? null, options });
  };
  return (
    <>
      {prod.image_url ? <div className="mbn" style={{ height: 190 }}><img className="c" src={img(prod.image_url, 640)} alt="" /></div> : null}
      <div className="mbd" style={prod.image_url ? undefined : { paddingTop: 24 }}>
        <h2 style={{ paddingRight: 40 }}>{prod.name}</h2>
        {prod.description ? <p className="mut" style={{ marginTop: 6, fontSize: 14 }}>{prod.description}</p> : null}
        <div className="mnote" style={{ marginTop: 6 }}>{localName}</div>
        {groups.map((g) => {
          const need = Math.max(g.is_required ? 1 : 0, g.min_select);
          return (
            <div key={g.id} className="ogr">
              <div className="ogh"><b>{g.name}</b><span className={need ? "req" : "mut"}>{need ? (need > 1 ? `Elige ${need}` : "Obligatorio") : g.max_select > 1 ? `Hasta ${g.max_select}` : "Opcional"}</span></div>
              {g.values.map((v) => {
                const on = (selv[g.id] || []).includes(v.id);
                return (
                  <button key={v.id} className={`oval${on ? " on" : ""}`} disabled={v.is_sold_out} onClick={() => { setErr(null); toggle(g, v.id); }}>
                    <span className={g.max_select === 1 ? "rd" : "cb"}>{on ? <Ic n="check" s={12} c="#fff" w={3} /> : null}</span>
                    <span style={{ flex: 1, textAlign: "left" }}>{v.name}{v.is_sold_out ? " (agotado)" : ""}</span>
                    {v.price_delta ? <span className="mut">+{$$(v.price_delta)}</span> : null}
                  </button>
                );
              })}
            </div>
          );
        })}
        {err ? <div className="nc" style={{ color: "#B45309", marginTop: 10, fontWeight: 600 }}>{err}</div> : null}
        <div style={{ display: "flex", gap: 10, marginTop: 16, alignItems: "center" }}>
          <div className="stp" style={{ height: 48 }}><i onClick={() => setN((x) => Math.max(1, x - 1))}><Ic n="minus" s={15} c="#A86E00" w={2.8} /></i><b>{n}</b><i onClick={() => setN((x) => x + 1)}><Ic n="plus" s={15} c="#A86E00" w={2.8} /></i></div>
          <button className="btn" style={{ flex: 1, height: 48, fontSize: 15 }} onClick={agregar}>Agregar · {$$(unit * n)}</button>
        </div>
      </div>
    </>
  );
}

// ── Componente ────────────────────────────────────────────
export default function MarketplaceDemo({ data }: { data: MkData }) {
  const [mode, setMode] = useState<Mode>("despacho");
  const [place, setPlace] = useState<Place>(COMUNAS[0]);
  const [view, setView] = useState<"inicio" | "res">("inicio");
  const [q, setQ] = useState("");
  const [qIn, setQIn] = useState("");
  const [tab, setTab] = useState<Tab>("platos");
  const [f, setF] = useState({ max: 0, veg: false, vgt: false, abierto: false, onl: false });
  const [sel, setSel] = useState<string | null>(null);
  const [carts, setCarts] = useState<Record<string, CartItem[]>>({});
  const [sent, setSent] = useState<Record<string, number>>({});
  const [quiero, setQuiero] = useState<Record<string, boolean>>({});
  const [modal, setModal] = useState<Modal>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [nVer, setNVer] = useState(48);
  const [tmpMode, setTmpMode] = useState<Mode>("despacho");
  const [tmpPlace, setTmpPlace] = useState<Place>(COMUNAS[0]);
  const [geoErr, setGeoErr] = useState<string | null>(null);
  // Pantalla angosta (celular): en el mapa completo los pines muestran solo el logo para no taparse.
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 700px)");
    const f = () => setNarrow(mq.matches); f();
    mq.addEventListener("change", f); return () => mq.removeEventListener("change", f);
  }, []);
  const tiendas = useRef<Record<string, StorefrontData | null>>({});
  const [, forceTick] = useState(0);
  const listo = useRef(false);

  // Preferencias y carritos guardados en este navegador.
  useEffect(() => {
    const pref = leer<{ mode?: Mode; place?: Place }>("qc-demo-pref", {});
    if (pref.mode) setMode(pref.mode);
    if (pref.place) setPlace(pref.place);
    const c = leer<{ carts?: Record<string, CartItem[]>; sent?: Record<string, number> }>("qc-demo-carts", {});
    const valid = new Set(data.locales.filter((l) => l.cli).map((l) => l.id));
    setCarts(Object.fromEntries(Object.entries(c.carts || {}).filter(([k, v]) => valid.has(k) && v?.length)));
    setSent(c.sent || {});
    setQuiero(leer("qc-demo-quiero", {}));
    listo.current = true;
  }, [data.locales]);
  useEffect(() => { if (listo.current) guardar("qc-demo-pref", { mode, place }); }, [mode, place]);
  useEffect(() => { if (listo.current) guardar("qc-demo-carts", { carts, sent }); }, [carts, sent]);
  useEffect(() => { if (listo.current) guardar("qc-demo-quiero", quiero); }, [quiero]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 5200); return () => clearTimeout(t); }, [toast]);

  // Al volver a esta pestaña: si la tienda ya vació su carrito, el pedido se hizo.
  const L = useMemo(() => {
    const m = new Map<string, MkLocal & { km: number | null }>();
    for (const l of data.locales) m.set(l.id, { ...l, km: l.lat != null && l.lng != null ? haversine(place, { lat: l.lat, lng: l.lng }) : null });
    return m;
  }, [data.locales, place]);
  useEffect(() => {
    const revisar = () => {
      const s = leer<{ state?: { restaurantId?: string | null; items?: unknown[] } }>("qc-ecommerce-cart", {});
      const rid = s.state?.restaurantId;
      if (!rid || !sent[rid] || (s.state?.items?.length ?? 0) > 0) return;
      setCarts((c) => { const n = { ...c }; delete n[rid]; return n; });
      setSent((x) => { const n = { ...x }; delete n[rid]; return n; });
      setToast(`¡Listo! Tu pedido a ${L.get(rid)?.n ?? "el local"} quedó hecho.`);
    };
    window.addEventListener("focus", revisar);
    document.addEventListener("visibilitychange", revisar);
    return () => { window.removeEventListener("focus", revisar); document.removeEventListener("visibilitychange", revisar); };
  }, [sent, L]);

  // Body sin scroll con modal abierto.
  useEffect(() => {
    if (!modal) return;
    const o = document.body.style.overflow; document.body.style.overflow = "hidden";
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setModal(null); };
    window.addEventListener("keydown", esc);
    return () => { document.body.style.overflow = o; window.removeEventListener("keydown", esc); };
  }, [modal]);

  // ── Reglas de negocio ──
  const loc = (id: string) => L.get(id)!;
  const metodoOk = (l: MkLocal) => (mode === "retiro" ? l.pick : l.del);
  const canOrder = (id: string) => { const l = loc(id); return l.cli && mode !== "local" && l.open && metodoOk(l); };
  const feeTxt = (l: MkLocal): string | null => {
    if (!l.fee || mode !== "despacho") return null;
    if (l.fee.mode === "zones") { const z = l.fee.zonas.find((z) => norm(z.n) === norm(place.n)); return z ? $$(z.fee) : `desde ${$$(l.fee.min)}`; }
    const cfg: DeliveryConfig = { mode: "distance", origin: l.fee.o, basePrice: l.fee.b, pricePerKm: l.fee.k, roundingMult: l.fee.m, polygonIncluded: l.fee.inc, polygonExcluded: [], blockedPoints: [] };
    const r = computeDistanceFee(cfg, place);
    return r.available ? `~${$$(r.fee)}` : "fuera de su zona";
  };
  const estadoTxt = (l: MkLocal) => {
    if (!l.cli || mode === "local") return null;
    if (!l.open) return l.estado || "Cerrado ahora";
    if (mode === "retiro" && !l.pick) return "Sin retiro hoy";
    if (mode === "despacho" && !l.del) return "Sin despacho hoy";
    return null;
  };
  const qty = (d: MkPlato) => (carts[d.l] || []).filter((i) => i.product_id === d.id).reduce((s, i) => s + i.quantity, 0);
  const subtotal = (lid: string) => (carts[lid] || []).reduce((s, i) => s + i.unit_price * i.quantity, 0);
  const cartIds = Object.keys(carts).filter((k) => carts[k]?.length);
  const total = cartIds.reduce((s, k) => s + subtotal(k), 0);

  const addLine = useCallback((lid: string, item: CartItem) => {
    setCarts((c) => {
      const items = [...(c[lid] || [])];
      const key = lineKey(item);
      const i = items.findIndex((x) => lineKey(x) === key);
      if (i >= 0) items[i] = { ...items[i], quantity: items[i].quantity + item.quantity };
      else items.push(item);
      return { ...c, [lid]: items };
    });
  }, []);
  const changeLine = (lid: string, key: string, delta: number) => {
    setCarts((c) => {
      const items = (c[lid] || []).map((x) => (lineKey(x) === key ? { ...x, quantity: x.quantity + delta } : x)).filter((x) => x.quantity > 0);
      const n = { ...c }; if (items.length) n[lid] = items; else delete n[lid];
      return n;
    });
  };
  const cargarTienda = async (slug: string): Promise<StorefrontData | null> => {
    if (slug in tiendas.current) return tiendas.current[slug];
    try {
      const r = await fetch(`/api/ecommerce/storefront/${encodeURIComponent(slug)}`);
      const d = r.ok ? ((await r.json()) as StorefrontData) : null;
      tiendas.current[slug] = d; forceTick((x) => x + 1);
      return d;
    } catch { return null; }
  };
  const openLocal = (id: string) => { setModal({ k: "local", id }); const l = L.get(id); if (l?.cli) cargarTienda(l.slug); };
  const simple = (d: MkPlato): CartItem => ({ product_id: d.id, name: d.n, unit_price: d.p, base_price: d.p, quantity: 1, image_url: d.im, toteat_code: d.tc, is_happy_hour: d.hh, promo_id: d.pr, options: [] });
  const inc = async (d: MkPlato) => {
    if (!canOrder(d.l) || d.so) return;
    if (d.oq === 0) { addLine(d.l, simple(d)); return; }
    const t = await cargarTienda(loc(d.l).slug);
    const prod = t?.products.find((p) => p.id === d.id);
    if (!prod) { setToast("No pudimos cargar las opciones de este plato. Intenta de nuevo."); return; }
    setModal({ k: "opts", plato: d, prod });
  };
  const dec = (d: MkPlato) => {
    const items = carts[d.l] || [];
    const last = [...items].reverse().find((i) => i.product_id === d.id);
    if (last) changeLine(d.l, lineKey(last), -1);
  };
  const pedir = (lid: string) => {
    const l = loc(lid);
    const items = carts[lid] || [];
    if (!items.length) return;
    // Mismo formato que persiste la tienda (zustand persist, versión 0).
    guardar("qc-ecommerce-cart", { state: { items, deliveryType: mode === "retiro" ? "pickup" : "delivery", deliverySelected: false, restaurantId: l.id, deliveryAddress: null }, version: 0 });
    setSent((s) => ({ ...s, [lid]: Date.now() }));
    const otros = cartIds.filter((k) => k !== lid).map((k) => loc(k).n);
    window.open(`/ecommerce/${l.slug}/checkout`, "_blank");
    setToast(`Abrimos el pago de ${l.n} en otra pestaña.${otros.length ? ` Cuando termines, vuelve aquí para pedir en ${otros.join(" y ")}.` : ""}`);
  };

  // ── Búsqueda ──
  const KW = useMemo(() => norm(data.platos.map((d) => d.n + " " + d.cat).join(" ")), [data.platos]);
  const res = useMemo(() => {
    let s = norm(q);
    let max = f.max, veg = f.veg, vgt = f.vgt;
    const m = s.match(/(bajo|hasta|menos de|max|maximo)\s*\$?\s*([\d.]+)/);
    if (m) { max = +m[2].replace(/\./g, ""); s = s.replace(m[0], " "); }
    if (/\bvegan[oa]s?\b/.test(s)) { veg = true; s = s.replace(/\bvegan[oa]s?\b/, " "); }
    if (/\bvegetarian[oa]s?\b/.test(s)) { vgt = true; s = s.replace(/\bvegetarian[oa]s?\b/, " "); }
    const sin: string[] = []; s = s.replace(/\bsin\s+(\w+)/g, (_a, w: string) => { sin.push(w); return " "; });
    const words = s.split(/\s+/).filter((w) => w && !STOP.has(w));
    const st = (w: string) => w.replace(/(es|s)$/, "");
    const out = data.platos.filter((d) => {
      const l = loc(d.l);
      if (max && d.p > max) return false;
      if (veg && d.dt !== "VEGAN") return false;
      if (vgt && d.dt === "OMNIVORE") return false;
      if (f.abierto && mode !== "local" && l.cli && !l.open) return false;
      if (f.onl && mode !== "local" && !l.cli) return false;
      const h0 = norm(d.n + " " + d.cat + " " + d.ds), h = h0 + " " + norm(l.n + " " + (l.com || ""));
      if (sin.some((w) => h0.includes(st(w)))) return false;
      return words.every((w) => {
        const ant = ANTOJOS.find(([, k]) => st(k) === st(w));
        if (ant) return ant[2].test(h0);
        const hh = KW.includes(st(w)) ? h0 : h;
        return hh.includes(w) || hh.includes(st(w));
      });
    });
    const rank = (d: MkPlato) => (canOrder(d.l) ? 0 : loc(d.l).cli ? 1 : 2);
    out.sort((a, b) => rank(a) - rank(b) || (loc(a.l).km ?? 99) - (loc(b.l).km ?? 99));
    return { list: out, max, veg, vgt };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, f, mode, data.platos, L, KW]);

  const go = (query: string, t: Tab = "platos") => {
    setQ(query); setQIn(query); setTab(t); setNVer(48); setF((x) => ({ ...x, max: 0, veg: false, vgt: false }));
    setView("res"); window.scrollTo(0, 0);
    const w = norm(query).trim(); if (w) { const h = leer<string[]>("qc-demo-hist", []); guardar("qc-demo-hist", [w, ...h.filter((x) => x !== w)].slice(0, 6)); }
  };
  const home = () => { setView("inicio"); setQ(""); setQIn(""); window.scrollTo(0, 0); };

  // ── Piezas de UI ──
  const short = place.n;
  const mn = MODES.find((m) => m[0] === mode)!;
  const locBtn = (c = "") => (
    <button className={`loc ${c}`} onClick={() => { setTmpMode(mode); setTmpPlace(place); setGeoErr(null); setModal({ k: "where" }); }} aria-label="Cambiar dirección o forma de recibir">
      <PinF /><span className="la">{short}</span><Ic n="chev" s={15} c="#A8A29E" w={2.4} /><span className="lsp" /><span className="lm"><Ic n={mn[2]} s={15} c="#FEAC01" w={2.3} />{mn[1]}</span>
    </button>
  );
  const logo = (l: MkLocal, s = 40, cls = "logo") =>
    l.logo ? (
      <>
        <img className={cls} src={img(l.logo, 128)} alt="" loading="lazy" onError={(e) => { const t = e.currentTarget; t.style.display = "none"; const n = t.nextElementSibling as HTMLElement | null; if (n) n.style.display = ""; }} />
        <span className={cls + " lgi"} style={{ width: s, height: s, display: "none" }}>{l.n.trim().slice(0, 1).toUpperCase()}</span>
      </>
    ) : <span className={cls + " lgi"} style={{ width: s, height: s }}>{l.n.trim().slice(0, 1).toUpperCase()}</span>;
  const vegB = (d: MkPlato) => (d.dt === "VEGAN" ? <span className="veg"><Leaf />Vegano</span> : d.dt === "VEGETARIAN" ? <span className="veg"><Leaf />Vegetariano</span> : null);
  const okb = () => <span className="okb"><Ic n="bag" s={12} c="#A86E00" w={2.4} />Pide online</span>;
  const scb = () => <span className="scb"><Ic n="book" s={12} c="#78716C" w={2.2} />Solo carta</span>;
  const stB = (id: string) => (mode === "local" ? null : loc(id).cli ? okb() : scb());
  const meta = (id: string) => {
    const l = loc(id);
    const est = estadoTxt(l);
    const parts: React.ReactNode[] = [];
    if (l.r) parts.push(<span key="r" style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Star /><b>{l.r.toFixed(1).replace(".", ",")}</b></span>);
    if (l.km != null) parts.push(<span key="k">{kmTxt(l.km)}</span>);
    if (est) parts.push(<span key="e" className="cer">{est}</span>);
    else if (l.cli && mode === "despacho" && tiempo(l.tDel)) parts.push(<span key="t">{tiempo(l.tDel)}</span>);
    else if (l.cli && mode === "retiro" && tiempo(l.tPick)) parts.push(<span key="t">Listo en {tiempo(l.tPick)}</span>);
    else if (!l.cli && l.com) parts.push(<span key="c">{l.com}</span>);
    const fe = !est ? feeTxt(l) : null;
    if (fe) parts.push(<span key="f" style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Ic n="bike" s={13} />{fe}</span>);
    return <div className="meta">{parts.map((p, i) => <span key={i} style={{ display: "contents" }}>{i > 0 && " · "}{p}</span>)}</div>;
  };
  const stepper = (d: MkPlato, cls = "stp") => (
    <div className={cls} onClick={(e) => e.stopPropagation()}>
      <i onClick={() => dec(d)}><Ic n="minus" s={14} c={cls === "qt" ? "#fff" : "#A86E00"} w={2.8} /></i><b>{qty(d)}</b><i onClick={() => inc(d)}><Ic n="plus" s={14} c={cls === "qt" ? "#fff" : "#A86E00"} w={2.8} /></i>
    </div>
  );
  const dcard = (d: MkPlato) => {
    const l = loc(d.l);
    let act: React.ReactNode = null;
    if (canOrder(d.l)) act = d.so ? <span className="scb">Agotado</span> : qty(d) && d.oq === 0 ? stepper(d, "qt") : <div className="add" onClick={(e) => { e.stopPropagation(); inc(d); }}><Ic n="plus" s={18} c="#fff" w={2.8} /></div>;
    else if (!l.cli && mode !== "local") act = scb();
    else if (l.cli && mode !== "local") act = <span className="scb">{l.open ? "No disponible" : "Cerrado"}</span>;
    return (
      <div key={d.id} className={`dc${!l.cli && mode !== "local" ? " solo" : ""}`} onClick={() => openLocal(d.l)}>
        <div className="ph"><img src={img(d.im)} alt="" loading="lazy" />{act}{vegB(d)}</div>
        <h4>{d.n}</h4>
        <div className="pr">{$$(d.p)}{d.op ? <s className="op">{$$(d.op)}</s> : null}</div>
        <div className="lc ell">{l.n}{l.km != null ? ` · ${kmTxt(l.km)}` : ""}</div>
      </div>
    );
  };
  const quieroBtn = (id: string) => (
    <button className="gh" style={quiero[id] ? { color: "#A86E00", borderColor: "#F7DD9A", background: "#FFF4D6" } : undefined} onClick={(e) => { e.stopPropagation(); setQuiero((x) => ({ ...x, [id]: !x[id] })); }}>
      <Ic n={quiero[id] ? "check" : "heart"} s={14} /> {quiero[id] ? "Anotado" : "Quiero pedir aquí"}
    </button>
  );
  const ritem = (d: MkPlato) => {
    const l = loc(d.l);
    const so = !l.cli && mode !== "local";
    let bt: React.ReactNode, extra: React.ReactNode = null;
    if (canOrder(d.l)) bt = d.so ? <span className="scb">Agotado</span> : qty(d) && d.oq === 0 ? stepper(d) : <button className="btn" onClick={() => inc(d)}><Ic n="plus" s={15} c="#fff" w={2.8} /> Agregar</button>;
    else if (mode === "local") bt = <a className="gh" href={mapsUrl(l)} target="_blank" rel="noopener noreferrer"><Ic n="nav" s={14} /> Cómo llegar</a>;
    else if (l.cli) { bt = <button className="gh" onClick={() => openLocal(l.id)}>Ver local</button>; extra = <div className="nc">{estadoTxt(l)}</div>; }
    else { bt = quieroBtn(l.id); extra = <div className="nc">Aún no recibe pedidos online</div>; }
    return (
      <div key={d.id} className={`ri${so ? " solo" : ""}`}>
        <div className="ph" onClick={() => openLocal(d.l)}><img src={img(d.im)} alt="" loading="lazy" />{so ? scb() : null}{vegB(d)}</div>
        <div className="i">
          <h4>{d.n}</h4>
          {d.ds ? <div className="ds">{d.ds}</div> : null}
          <div className="lcl" onClick={() => openLocal(d.l)}>{logo(l, 20)}<span className="ell">{l.n} {l.km != null ? <span className="mut" style={{ fontWeight: 500 }}>· {kmTxt(l.km)}</span> : null}</span></div>
          {extra}
          <div className="bt"><div><div className="pr">{$$(d.p)}{d.op ? <s className="op">{$$(d.op)}</s> : null}</div></div>{bt}</div>
        </div>
      </div>
    );
  };
  const mapsUrl = (l: MkLocal) => l.lat != null && l.lng != null ? `https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(l.n + " " + (l.dir || l.com || "Santiago"))}`;
  const divOk = (n: string) => <div className="divi dok" key="dok"><span className="di"><Ic n="bag" s={17} c="#A86E00" w={2.2} /></span><div><b>Pide online <span>· {n}</span></b><p>Pides aquí y el pedido llega directo al local, sin intermediarios.</p></div></div>;
  const divSc = (n: string) => <div className="divi sc" key="dsc"><span className="di"><Ic n="book" s={17} c="#78716C" w={2.2} /></span><div><b>Solo carta <span>· {n}</span></b><p>Estos locales aún no reciben pedidos online. Puedes ver su carta y precios, o ir al local.</p></div></div>;
  function split<T>(items: T[], isCli: (x: T) => boolean, render: (x: T) => React.ReactNode, unit: string) {
    if (mode === "local") return items.map(render);
    const a = items.filter(isCli), b = items.filter((x) => !isCli(x));
    const u = (n: number) => `${n} ${unit}${n === 1 ? "" : unit.endsWith("l") ? "es" : "s"}`;
    return [a.length && b.length ? divOk(u(a.length)) : null, ...a.map(render), b.length ? divSc(u(b.length)) : null, ...b.map(render)];
  }

  // ── Mapa (posiciones reales proyectadas) ──
  const mapBox = (ids: string[], kind: "prev" | "full") => {
    const prev = kind === "prev";
    const pts = ids.map((id) => loc(id)).filter((l) => l.lat != null && l.lng != null);
    const lats = pts.map((l) => l.lat as number).concat(place.lat), lngs = pts.map((l) => l.lng as number).concat(place.lng);
    const [a, b, c, d] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
    const sy = Math.max(b - a, 0.01), sx = Math.max(d - c, 0.01);
    const xy = (lat: number, lng: number) => ({ x: 8 + ((lng - c) / sx) * 84, y: (prev ? 26 : 8) + ((b - lat) / sy) * (prev ? 50 : 80) });
    const pos = (lat: number, lng: number) => { const p = xy(lat, lng); return { left: `${p.x}%`, top: `${p.y}%` }; };
    // Separa los pines que quedan encima de otros (locales muy cerca entre sí): los empuja en vertical.
    const pp = pts.map((l) => xy(l.lat as number, l.lng as number));
    const mini = !prev && narrow;
    const W = mini ? 10 : prev ? 16 : 13, H = mini ? 5.5 : prev ? 10 : 7, y0 = prev ? 22 : 5, y1 = prev ? 90 : 95;
    for (let it = 0; it < 40; it++) {
      let mov = false;
      for (let i = 0; i < pp.length; i++) for (let j = i + 1; j < pp.length; j++) {
        const dx = pp[j].x - pp[i].x, dy = pp[j].y - pp[i].y;
        if (Math.abs(dx) < W && Math.abs(dy) < H) { const m = (H - Math.abs(dy)) / 2 + 0.2, sg = dy > 0 || (dy === 0 && j > i) ? 1 : -1; pp[i].y -= m * sg; pp[j].y += m * sg; mov = true; }
      }
      for (const q of pp) q.y = Math.min(y1, Math.max(y0, q.y));
      if (!mov) break;
    }
    const minP = (id: string) => Math.min(...data.platos.filter((x) => x.l === id).map((x) => x.p));
    const s = sel && ids.includes(sel) ? loc(sel) : null;
    return (
      <>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          <rect width="100" height="100" fill="#F4F1EA" /><ellipse cx="18" cy="20" rx="12" ry="9" fill="#DDEBD1" /><ellipse cx="80" cy="82" rx="14" ry="9" fill="#DDEBD1" />
          <path d="M-2 38 C 28 18, 58 54, 102 30" stroke="#CFE2EC" strokeWidth="3.2" fill="none" />
          {Array.from({ length: 8 }, (_, i) => <line key={"h" + i} x1="0" y1={(i + 1) * 11} x2="100" y2={(i + 1) * 11 + 5} stroke="#fff" strokeWidth={(i + 1) % 3 ? 0.7 : 1.6} />)}
          {Array.from({ length: 7 }, (_, i) => <line key={"v" + i} x1={(i + 1) * 12.5} y1="0" x2={(i + 1) * 12.5 - 5} y2="100" stroke="#fff" strokeWidth={(i + 1) % 3 === 1 ? 1.6 : 0.7} />)}
        </svg>
        <div className="me" style={pos(place.lat, place.lng)} />
        {pts.map((l, i) => {
          const solo = !l.cli && mode !== "local";
          const off = l.cli && mode !== "local" && !canOrder(l.id);
          const on = !prev && sel === l.id;
          return (
            <div key={l.id} className={`pin${on ? " sel" : ""}${mini && !on ? " mini" : ""}${solo || off ? " solo" : mode !== "local" ? " po" : ""}`} style={{ left: `${pp[i].x}%`, top: `${pp[i].y}%` }}
              onClick={(e) => { e.stopPropagation(); setSel(l.id); if (prev) go("", "mapa"); }}>
              {logo(l, 24)}{mini && !on ? null : on ? (solo || off ? l.n.split(" ").slice(0, 2).join(" ") : `${l.n.split(" ")[0]} · ${$$(minP(l.id))}`) : solo ? "Solo carta" : off ? "Cerrado" : $$(minP(l.id))}
            </div>
          );
        })}
        {!prev && s ? (
          <div className="mcard">
            <img className="c" src={img(s.cover, 256)} alt="" />
            <div style={{ minWidth: 0 }}><div className="nm"><b className="ell">{s.n}</b>{stB(s.id)}</div>{meta(s.id)}</div>
            <button className="btn" onClick={() => openLocal(s.id)}>{canOrder(s.id) ? "Pedir" : "Ver"}</button>
          </div>
        ) : null}
      </>
    );
  };

  // ── Locales cercanos (para mapa) ──
  const near = useMemo(() => {
    const all = [...L.values()].filter((l) => l.km != null);
    const cli = all.filter((l) => l.cli).sort((a, b) => (a.km ?? 0) - (b.km ?? 0));
    const sc = all.filter((l) => !l.cli).sort((a, b) => (a.km ?? 0) - (b.km ?? 0));
    return { cli, sc };
  }, [L]);
  const prevIds = useMemo(() => {
    const c = near.cli.filter((l) => (l.km ?? 99) < 12).slice(0, 7);
    const s = near.sc.filter((l) => (l.km ?? 99) < 6).slice(0, Math.max(3, 9 - c.length));
    return [...c, ...s].map((l) => l.id);
  }, [near]);

  // ── Secciones de inicio ──
  const antojos = useMemo(() => ANTOJOS.map(([n, k, re]) => {
    const ds = data.platos.filter((d) => re.test(norm(d.n + " " + d.cat)));
    const pic = ds.find((d) => loc(d.l).cli) || ds[0];
    return { n, k, c: ds.length, im: pic?.im };
  }).filter((a) => a.c >= 2 && a.im),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [data.platos]);
  const unoPorLocal = (ds: MkPlato[], n = 12) => {
    // Un plato por local y sin repetir el mismo plato (las sucursales de una marca tienen la misma carta).
    const seen = new Set<string>(), nombres = new Set<string>(); const out: MkPlato[] = [];
    for (const d of ds) { const k = norm(d.n); if (seen.has(d.l) || nombres.has(k)) continue; seen.add(d.l); nombres.add(k); out.push(d); if (out.length >= n) break; }
    return out;
  };
  const byOrder = (ds: MkPlato[]) => [...ds].sort((a, b) => (canOrder(a.l) ? 0 : loc(a.l).cli ? 1 : 2) - (canOrder(b.l) ? 0 : loc(b.l).cli ? 1 : 2) || (loc(a.l).km ?? 99) - (loc(b.l).km ?? 99));
  const ofertas = unoPorLocal(byOrder(data.platos.filter((d) => d.op && loc(d.l).cli)));
  const destacados = unoPorLocal(byOrder(data.platos.filter((d) => d.hero && loc(d.l).cli)));
  const baratos = unoPorLocal(byOrder(data.platos.filter((d) => d.p <= 9000 && d.p >= 1500 && !/bebida|jugo|agua|gaseosa/.test(norm(d.cat + " " + d.n)))));
  const dulces = unoPorLocal(byOrder(data.platos.filter((d) => ANTOJOS[9][2].test(norm(d.n + " " + d.cat)))));
  const [hist, setHist] = useState<string[]>([]);
  useEffect(() => { setHist(leer<string[]>("qc-demo-hist", [])); }, [view]);
  const paraTi = useMemo(() => {
    if (!hist.length) return [];
    const res: MkPlato[] = [];
    for (const w of hist.slice(0, 3)) {
      const ant = ANTOJOS.find(([, k]) => norm(k).replace(/s$/, "") === w.replace(/s$/, ""));
      res.push(...data.platos.filter((d) => (ant ? ant[2].test(norm(d.n + " " + d.cat)) : norm(d.n + " " + d.cat).includes(w))));
    }
    return unoPorLocal(byOrder(res));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist, data.platos, mode, place]);

  const nCli = prevIds.filter((id) => loc(id).cli).length;
  const rail = (ds: MkPlato[]) => <div className="rail g">{ds.map((d) => dcard(d))}</div>;

  // ── Carrito ──
  const cartInner = () => {
    if (mode === "local") return <><b>Ir al local</b><div className="mnote">En este modo no hay carrito: mira la carta y cómo llegar.</div></>;
    if (!cartIds.length) return <><b>Tus pedidos</b><div className="mnote">Agrega platos con el botón +. Si son de locales distintos, cada uno será un pedido aparte, directo a cada local.</div></>;
    return (
      <>
        <b style={{ fontSize: 17 }}>Tus pedidos</b>
        <div className="mnote" style={{ marginTop: 2 }}>{cartIds.length > 1 ? `${cartIds.length} locales · cada uno prepara y ${mode === "retiro" ? "te entrega" : "despacha"} su pedido` : "1 local"}</div>
        {cartIds.map((k) => {
          const l = loc(k); const sub = subtotal(k);
          const min = mode === "retiro" ? l.minPick : l.minDel;
          const fe = feeTxt(l);
          const ok = canOrder(k);
          return (
            <div className="cbox" key={k}>
              <div className="hd">{logo(l, 28)}{l.n}</div>
              {carts[k].map((it) => (
                <div className="cl" key={lineKey(it)}>
                  <span className="ell">{it.name}{it.options.length ? <small className="mut" style={{ display: "block", fontSize: 11.5 }}>{it.options.map((o) => o.value).join(", ")}</small> : null}</span>
                  <div className="stp"><i onClick={() => changeLine(k, lineKey(it), -1)}><Ic n="minus" s={14} c="#A86E00" w={2.8} /></i><b>{it.quantity}</b><i onClick={() => changeLine(k, lineKey(it), 1)}><Ic n="plus" s={14} c="#A86E00" w={2.8} /></i></div>
                  <b className="nw">{$$(it.unit_price * it.quantity)}</b>
                </div>
              ))}
              <div className="csum"><span>{mode === "retiro" ? `Retiro${tiempo(l.tPick) ? " · listo en " + tiempo(l.tPick) : ""}` : `Despacho${tiempo(l.tDel) ? " · " + tiempo(l.tDel) : ""}`}</span><span>{mode === "retiro" ? "Gratis" : fe ? fe : "Se calcula al pagar"}</span></div>
              {min > 0 && sub < min ? <div className="nc" style={{ marginTop: 6 }}>Pedido mínimo {$$(min)} en este local.</div> : null}
              {!ok ? <div className="nc" style={{ marginTop: 6 }}>{estadoTxt(l) || "Este local no recibe pedidos ahora."}</div> : null}
              {sent[k] ? <div className="okline" style={{ marginTop: 8 }}><Ic n="clock" s={15} c="#A86E00" w={2.4} /> Abriste el pago en otra pestaña.</div> : null}
              <button className="btn" disabled={!ok || (min > 0 && sub < min)} style={!ok || (min > 0 && sub < min) ? { opacity: 0.5, cursor: "not-allowed" } : undefined} onClick={() => pedir(k)}>
                {sent[k] ? "Abrir el pago de nuevo" : `Ir a pagar · ${$$(sub)}`}
              </button>
            </div>
          );
        })}
        <div className="mnote" style={{ display: "flex", gap: 6, marginTop: 12 }}><Ic n="check" s={15} c="#15803D" w={2.6} /> Pagas directo en la tienda de cada local, sin intermediarios.</div>
      </>
    );
  };

  // ── Modales ──
  const localModal = (id: string) => {
    const l = loc(id);
    const t = l.cli ? tiendas.current[l.slug] : undefined;
    const est = estadoTxt(l);
    const porCat: [string, MkPlato[]][] = [];
    if (t) {
      const cn = new Map(t.categories.map((c) => [c.id, c.name]));
      const lista: MkPlato[] = t.products.filter((p) => p.price > 0).map((p) => ({ id: p.id, l: l.id, n: p.name, ds: p.description || "", p: p.price, op: p.original_price && p.original_price > p.price ? p.original_price : null, im: p.image_url || "", dt: p.diet || "OMNIVORE", cat: cn.get(p.category_id) || "", so: p.is_sold_out, hero: p.is_hero, oq: !p.option_groups?.length ? 0 : p.option_groups.some((g) => g.is_required || g.min_select > 0) ? 2 : 1, tc: p.toteat_code, pr: p.promo_id ?? null, hh: p.is_happy_hour === true }));
      for (const c of t.categories) { const ds = lista.filter((d) => d.cat === cn.get(c.id)); if (ds.length) porCat.push([c.name, ds]); }
    } else porCat.push(["", data.platos.filter((d) => d.l === id)]);
    return (
      <>
        <div className="mbn"><img className="c" src={img(l.cover, 640)} alt="" />{logo(l, 56)}</div>
        <div className="mbd">
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}><h2>{l.n}</h2>{stB(id)}{l.veg ? <span className="veg"><Leaf />100% vegano</span> : null}</div>
          {meta(id)}
          {l.dir ? <div className="mnote" style={{ marginTop: 4 }}>{l.dir}</div> : null}
          {l.cli && mode !== "local" ? (
            est ? <div className="want" style={{ marginTop: 12 }}><p><b>{est}.</b> Puedes mirar su carta; podrás pedir cuando esté abierto.</p></div>
              : <div className="okline"><Ic n="check" s={15} c="#A86E00" w={2.6} /> Pides aquí y el pedido llega directo a {l.n}. Pagas en su tienda.</div>
          ) : null}
          {(mode === "local" || !l.cli) ? (
            <>
              <div className="acts" style={{ marginTop: 12 }}>
                <a className="gh" href={mapsUrl(l)} target="_blank" rel="noopener noreferrer"><Ic n="nav" s={15} /> Cómo llegar</a>
                <a className="gh" href={l.carta} target="_blank" rel="noopener noreferrer"><Ic n="book" s={15} /> Carta completa</a>
                {!l.cli ? quieroBtn(id) : null}
              </div>
              {!l.cli ? <div className="want"><p><b>Este local aún no recibe pedidos online.</b> Solo tenemos su carta: puedes verla o ir al local.</p></div> : null}
            </>
          ) : null}
          <div style={{ marginTop: 12 }}>
            {l.cli && !t ? <div className="mnote">{t === null ? "No pudimos cargar la carta completa." : "Cargando la carta completa…"}</div> : null}
            {porCat.map(([cat, ds]) => (
              <div key={cat || "x"}>
                {cat ? <h5 className="mcat">{cat}</h5> : null}
                {ds.map((d) => (
                  <div className="mli" key={d.id}>
                    {d.im ? <img src={img(d.im, 128)} alt="" loading="lazy" /> : <span className="noim" />}
                    <div><b>{d.n}</b>{d.dt !== "OMNIVORE" ? <div style={{ margin: "2px 0" }}>{vegB(d)}</div> : null}{d.ds ? <span className="mut" style={{ fontSize: 12.5 }}>{d.ds.length > 110 ? d.ds.slice(0, 108) + "…" : d.ds}</span> : null}<div style={{ fontWeight: 800, marginTop: 2 }}>{$$(d.p)}{d.op ? <s className="op">{$$(d.op)}</s> : null}</div></div>
                    {canOrder(id) ? (d.so ? <span className="scb">Agotado</span> : qty(d) && d.oq === 0 ? stepper(d) : <button className="btn" aria-label={`Agregar ${d.n}`} onClick={() => inc(d)}><Ic n="plus" s={15} c="#fff" w={2.8} /></button>) : null}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </>
    );
  };

  const whereModal = () => (
    <div className="mbd" style={{ paddingTop: 24 }}>
      <h2 style={{ paddingRight: 40 }}>¿Cómo quieres tu comida?</h2>
      <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
        {MODES.map(([k, n, i, sub]) => (
          <button key={k} className={`opt${tmpMode === k ? " on" : ""}`} onClick={() => setTmpMode(k)}>
            <span className="oi"><Ic n={i} s={20} /></span><span style={{ flex: 1, minWidth: 0 }}><b>{n}</b><span className="mut" style={{ display: "block", fontSize: 12.5 }}>{sub}</span></span><span className="rd" />
          </button>
        ))}
      </div>
      <div style={{ fontWeight: 800, marginTop: 18 }}>{tmpMode === "despacho" ? "¿Dónde estás?" : "¿Desde dónde buscas?"}</div>
      <div className="mnote" style={{ marginTop: 2 }}>La dirección exacta del despacho la pones al pagar, en la tienda del local.</div>
      <button className={`opt${tmpPlace.n === "Mi ubicación" ? " on" : ""}`} style={{ marginTop: 10 }} onClick={() => {
        setGeoErr(null);
        if (!navigator.geolocation) { setGeoErr("Tu navegador no comparte ubicación."); return; }
        navigator.geolocation.getCurrentPosition((p) => setTmpPlace({ n: "Mi ubicación", lat: p.coords.latitude, lng: p.coords.longitude }), () => setGeoErr("No pudimos obtener tu ubicación. Elige tu comuna."), { timeout: 9000, maximumAge: 300000 });
      }}>
        <span className="oi"><Ic n="loc" s={20} /></span><span style={{ flex: 1 }}><b>Usar mi ubicación actual</b></span><span className="rd" />
      </button>
      {geoErr ? <div className="nc" style={{ marginTop: 6 }}>{geoErr}</div> : null}
      <div className="chips" style={{ flexWrap: "wrap", marginTop: 10 }}>
        {COMUNAS.map((c) => <button key={c.n} className={`chip${tmpPlace.n === c.n ? " on" : ""}`} onClick={() => setTmpPlace(c)}>{c.n}</button>)}
      </div>
      <button className="btn" style={{ width: "100%", height: 48, marginTop: 18, fontSize: 15 }} onClick={() => { setMode(tmpMode); setPlace(tmpPlace); setModal(null); }}>Listo</button>
    </div>
  );

  // ── Render ──
  const cartBtn = cartIds.length && mode !== "local" ? <button className="btn cartbtn" onClick={() => setModal({ k: "cart" })}><Ic n="bag" s={16} c="#fff" w={2.4} /> {cartIds.length} pedido{cartIds.length > 1 ? "s" : ""} · {$$(total)}</button> : null;
  const ids = [...new Set(res.list.map((d) => d.l))];
  const mapIds = (q ? ids : [...near.cli.map((l) => l.id), ...near.sc.slice(0, 30).map((l) => l.id)]).filter((id) => (loc(id).km ?? 999) < 40).slice(0, 45);
  const fchips: [keyof typeof f | "m5" | "m10" | "m15", React.ReactNode, boolean][] = [
    ["onl", <><Ic n="bag" s={14} w={2.2} /> Pide online</>, f.onl], ["abierto", "Abierto ahora", f.abierto], ["veg", <><Leaf /> Vegano</>, res.veg], ["vgt", <><Leaf /> Vegetariano</>, res.vgt],
    ["m5", "Hasta $5.000", res.max === 5000], ["m10", "Hasta $10.000", res.max === 10000], ["m15", "Hasta $15.000", res.max === 15000],
  ];
  const toggleF = (k: string) => setF((x) => {
    if (k === "m5" || k === "m10" || k === "m15") { const v = +k.slice(1) * 1000; return { ...x, max: x.max === v ? 0 : v }; }
    return { ...x, [k]: !x[k as keyof typeof x] };
  });

  return (
    <div className="mk">
      <header className="top">
        <div className="w">
          {view === "inicio" ? (
            <>
              <a className="qc" href="/demo" onClick={(e) => { e.preventDefault(); home(); }}><img src="/logo.png" alt="" /><span>Quiero<b>Comer</b></span></a>
              {locBtn("onlyd")}
              <div className="sp onlym" style={{ flex: 1 }} />
              {cartBtn}
              <a className="av" href="/entrar" aria-label="Entrar"><Ic n="user" s={18} c="#78716C" /></a>
            </>
          ) : (
            <>
              <button onClick={home} aria-label="Volver"><Ic n="back" s={22} /></button>
              <a className="qc cartbtn" style={{ background: "none", color: "inherit", padding: 0 }} href="/demo" onClick={(e) => { e.preventDefault(); home(); }}><img src="/logo.png" alt="" /><span>Quiero<b>Comer</b></span></a>
              <form className="sbox" onSubmit={(e) => { e.preventDefault(); go(qIn, tab); }}>
                <Ic n="search" s={18} c="#A8A29E" />
                <input value={qIn} onChange={(e) => setQIn(e.target.value)} enterKeyHint="search" placeholder="Plato, ingrediente o local" aria-label="Buscar" />
              </form>
              {locBtn("onlyd rs")}
              {cartBtn}
            </>
          )}
        </div>
      </header>

      {view === "inicio" ? (
        <main>
          <div className="w">
            <div className="mloc onlym">{locBtn()}</div>
            <div className="hero"><h1>Descubre qué y<br />dónde <b>comer</b></h1><p>Pides directo al local, sin intermediarios.</p></div>
            <div className="hsearch">
              <form className="big" onSubmit={(e) => { e.preventDefault(); go(qIn); }}>
                <Ic n="search" s={22} c="#A8A29E" />
                <input value={qIn} onChange={(e) => setQIn(e.target.value)} enterKeyHint="search" placeholder="¿Qué quieres comer hoy?" aria-label="Buscar platos" />
                <button className="btn" type="submit">Buscar</button>
              </form>
            </div>
            <div className="hctl"><div className="chips c">
              <button className="chip" onClick={() => { setF((x) => ({ ...x, onl: true })); go(""); }}><Ic n="bag" s={14} w={2.2} /> Pide online</button>
              <button className="chip" onClick={() => go("hasta $5.000")}>Hasta $5.000</button>
              <button className="chip" onClick={() => go("vegano")}><Leaf /> Vegano</button>
              <button className="chip" onClick={() => go("vegetariano")}><Leaf /> Vegetariano</button>
              {antojos.slice(0, 3).map((a) => <button key={a.k} className="chip" onClick={() => go(a.k)}>{a.n}</button>)}
            </div></div>

            {antojos.length ? (
              <div className="sec"><div className="sh"><h2>¿Qué se te antoja?</h2></div>
                <div className="cats">{antojos.map((a) => (
                  <button key={a.k} className="cat" onClick={() => go(a.k)}><img src={img(a.im, 384)} alt="" loading="lazy" /><span>{a.n}<small>{a.c} {a.c === 1 ? "plato" : "platos"}</small></span></button>
                ))}</div>
              </div>
            ) : null}

            <div className="sec"><div className="sh"><h2>Cerca de ti<small>{mode === "local" ? "Para ir ahora, ordenados por distancia" : mode === "retiro" ? "Para retirar camino a casa" : "Ordenados por distancia"}</small></h2><a onClick={() => go("", "mapa")}>Ver mapa</a></div>
              <div className="map hmap" role="button" aria-label="Abrir el mapa completo" onClick={() => go("", "mapa")}>
                {mapBox(prevIds, "prev")}
                <div className="mtop"><span className="mi"><Ic n="map" s={18} /></span><div style={{ minWidth: 0 }}><b>{prevIds.length} locales cerca de {short}</b>
                  {mode === "local" ? <span>Toca un local para ver su carta y cómo llegar</span> : <span className="lg"><i />{nCli} {nCli === 1 ? "recibe" : "reciben"} pedidos online <i className="s" />{prevIds.length - nCli} solo carta</span>}
                </div></div>
                <button className="btn mgo" onClick={(e) => { e.stopPropagation(); go("", "mapa"); }}><Ic n="map" s={17} c="#fff" w={2.2} /> Ver mapa completo</button>
              </div>
            </div>

            {paraTi.length >= 2 ? <div className="sec"><div className="sh"><h2>Para ti<small>Según lo que has buscado</small></h2></div>{rail(paraTi)}</div> : null}
            {ofertas.length >= 2 ? <div className="sec"><div className="sh"><h2>Ofertas de hoy<small>Precios rebajados por los mismos locales</small></h2></div>{rail(ofertas)}</div> : null}
            {destacados.length >= 2 ? <div className="sec"><div className="sh"><h2>Lo que recomiendan los locales</h2></div>{rail(destacados)}</div> : null}
            {baratos.length ? <div className="sec"><div className="sh"><h2>Rico y barato<small>Platos hasta $9.000</small></h2><a onClick={() => go("hasta $9.000")}>Ver todo</a></div>{rail(baratos)}</div> : null}
            {dulces.length >= 2 ? <div className="sec"><div className="sh"><h2>Para el antojo dulce</h2><a onClick={() => go("postre")}>Ver todo</a></div>{rail(dulces)}</div> : null}

            <div className="own">
              <div><h3>¿Tienes un local?</h3><p>Sube tu carta y recibe pedidos sin comisión.</p><a className="btn" href="/entrar">Sumar mi local gratis <Ic n="right" s={17} c="#fff" w={2.6} /></a></div>
              <div className="oph">{[baratos[0], destacados[0] || baratos[1], dulces[0] || baratos[2]].filter(Boolean).map((d) => <img key={d!.id} src={img(d!.im, 256)} alt="" loading="lazy" />)}</div>
            </div>
            <div className="foot">Platos, precios y horarios reales de cada local en QuieroComer. El costo de despacho final y la dirección exacta se confirman al pagar en la tienda del local.</div>
          </div>
        </main>
      ) : (
        <main>
          <div className="w">
            <div className="rbar">
              <div className="onlym">{locBtn()}</div>
              <div className="chips">{fchips.map(([k, n, on]) => <button key={k} className={`chip${on ? " on" : ""}`} onClick={() => { if ((k === "veg" || k === "vgt") && on && !f[k]) { go(q.replace(/\bvegan[oa]s?\b|\bvegetarian[oa]s?\b/gi, "").trim(), tab); return; } toggleF(k); }}>{n}{on ? <Ic n="x" s={12} c="#A86E00" w={2.8} /> : null}</button>)}</div>
            </div>
            <div className="rlay">
              <aside className="side">
                <h5>Precio máximo</h5>
                <input type="range" min={3000} max={35000} step={1000} value={f.max || 35000} onChange={(e) => setF((x) => ({ ...x, max: +e.target.value >= 35000 ? 0 : +e.target.value }))} style={{ width: "100%", accentColor: "#FEAC01" }} />
                <div style={{ fontWeight: 700 }}>{res.max ? "Hasta " + $$(res.max) : "Cualquier precio"}</div>
                <h5>Dieta</h5>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  <button className={`chip${res.veg ? " on" : ""}`} onClick={() => toggleF("veg")}><Leaf /> Vegano</button>
                  <button className={`chip${res.vgt ? " on" : ""}`} onClick={() => toggleF("vgt")}><Leaf /> Vegetariano</button>
                </div>
                <h5>Ingredientes</h5><div className="mnote" style={{ margin: 0 }}>Escribe «sin camarón» o «con palta» en el buscador.</div>
                <h5>Locales</h5><div className="mnote" style={{ margin: 0 }}>{ids.length} locales · {ids.filter((k) => loc(k).cli).length} reciben pedidos online</div>
              </aside>
              <section>
                <div className="tabs">{([["platos", `Platos (${res.list.length})`], ["locales", `Por local (${ids.length})`], ["mapa", "Mapa"]] as [Tab, string][]).map(([k, n]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{n}</button>)}</div>
                <div className="cnt">{tab === "mapa" && !q ? <>Locales cerca de {short} <span>· {mapIds.length} locales</span></> : <>{q ? `«${q}»` : "Todos los platos"} <span>· {res.list.length} platos en {ids.length} locales</span></>}</div>
                {!res.list.length && tab !== "mapa" ? (
                  <div className="empty">No encontramos platos con esa búsqueda.<br /><button className="lnk" style={{ marginTop: 8 }} onClick={() => { setF({ max: 0, veg: false, vgt: false, abierto: false, onl: false }); go(""); }}>Ver todos los platos</button></div>
                ) : tab === "platos" ? (
                  <>
                    <div className="list">{split(res.list.slice(0, nVer), (d) => loc(d.l).cli, (d) => ritem(d), "plato")}</div>
                    {res.list.length > nVer ? <button className="gh" style={{ width: "100%", marginTop: 14 }} onClick={() => setNVer((n) => n + 48)}>Ver más platos ({res.list.length - nVer})</button> : null}
                  </>
                ) : tab === "locales" ? (
                  split(ids.slice(0, 40), (k) => loc(k).cli, (k) => {
                    const l = loc(k); const ds = res.list.filter((d) => d.l === k).slice(0, 12);
                    return (
                      <div className="grp" key={k}>
                        <div className="grh" onClick={() => openLocal(k)}>{logo(l, 44)}<div style={{ minWidth: 0 }}><div className="nm"><h3 className="ell">{l.n}</h3>{stB(k)}{l.veg ? <span className="veg"><Leaf />Vegano</span> : null}</div>{meta(k)}</div></div>
                        <div className="rail">{ds.map((d) => dcard(d))}</div>
                        {!l.cli && mode !== "local" ? (
                          <div className="want"><p><b>{l.n} aún no recibe pedidos online.</b> Puedes ver su carta o ir al local.</p><div className="acts"><a className="gh" href={l.carta} target="_blank" rel="noopener noreferrer"><Ic n="book" s={15} /> Ver carta</a>{quieroBtn(k)}</div></div>
                        ) : <a className="lnk" onClick={() => openLocal(k)} style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 8 }}>Ver toda la carta <Ic n="right" s={14} c="#A86E00" w={2.6} /></a>}
                      </div>
                    );
                  }, "local")
                ) : (
                  <div className="mview">
                    <div className="map rmap">{mapBox(mapIds, "full")}</div>
                    <div className="mlist">{split(mapIds, (k) => loc(k).cli, (k) => {
                      const l = loc(k);
                      return (
                        <div key={k} className={`mrow${sel === k ? " on" : ""}`} onClick={() => setSel(k)}>
                          {logo(l, 40)}
                          <div style={{ minWidth: 0 }}><div className="nm"><h3 className="ell">{l.n}</h3>{stB(k)}{l.veg ? <span className="veg"><Leaf />Vegano</span> : null}</div>{meta(k)}</div>
                          <button className="gh" onClick={(e) => { e.stopPropagation(); openLocal(k); }}>{canOrder(k) ? "Pedir" : "Ver carta"}</button>
                        </div>
                      );
                    }, "local")}</div>
                  </div>
                )}
                <div className="foot">Platos, precios y horarios reales. El despacho final se confirma al pagar en la tienda de cada local.</div>
              </section>
              <aside className="panel"><div className="in">{cartInner()}</div></aside>
            </div>
          </div>
        </main>
      )}

      {cartIds.length && mode !== "local" ? (
        <div className="cbar">
          <div className="lgs">{cartIds.map((k) => <span key={k} style={{ display: "contents" }}>{logo(loc(k), 32)}</span>)}</div>
          <div className="tx"><b>{cartIds.length} pedido{cartIds.length > 1 ? "s" : ""} · {$$(total)}</b><span className="ell" style={{ display: "block" }}>{cartIds.map((k) => loc(k).n).join(" y ")}</span></div>
          <button className="btn" onClick={() => setModal({ k: "cart" })}>Ver <Ic n="right" s={16} c="#fff" w={2.6} /></button>
        </div>
      ) : null}

      {modal ? (
        <div className="mod" onClick={() => setModal(null)}>
          <div className="mbox" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <button className="mx" onClick={() => setModal(null)} aria-label="Cerrar"><Ic n="x" s={18} /></button>
            {modal.k === "where" ? whereModal() : modal.k === "local" ? localModal(modal.id) : modal.k === "opts" ? <OptsModal key={modal.prod.id} prod={modal.prod} localName={loc(modal.plato.l).n} onAdd={(it) => { addLine(modal.plato.l, it); setModal(null); }} /> : <div className="mbd" style={{ paddingTop: 24 }}>{cartInner()}</div>}
          </div>
        </div>
      ) : null}

      {toast ? <div className="toast" role="status">{toast}</div> : null}
    </div>
  );
}

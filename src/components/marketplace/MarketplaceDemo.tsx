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
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MkData, MkLocal, MkPlato } from "@/lib/marketplace/demo";
import type { StorefrontData, StoreProduct, StoreOptionGroup } from "@/lib/ecommerce/storefront-data";
import type { CartItem, CartItemOption } from "@/lib/ecommerce/cart-store";
import { computeDistanceFee, type DeliveryConfig } from "@/lib/ecommerce/delivery";
import { loadGoogleMaps } from "@/lib/ecommerce/useGoogleMaps";
import GMapa, { type GPin } from "./GMapa";
import GustosDemo, { type OpcionGusto } from "./GustosDemo";
import { COCINAS, limpiarGustos, type Gustos, type Nivel } from "@/lib/marketplace/gustos";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type GAny = any;

type Mode = "despacho" | "retiro" | "local";
type Tab = "platos" | "locales";
type Vista = "inicio" | "res" | "mapa" | "mas";
type Zona = "cerca" | "comuna" | "stgo" | "chile"; // zonas del ranking «Lo más pedido»
const STGO = { lat: -33.4489, lng: -70.6693 };
type Place = { n: string; lat: number; lng: number; gps?: boolean }; // gps: vino de «Usar mi ubicación»
type Modal =
  | { k: "where" }
  | { k: "opts"; plato: MkPlato; prod: StoreProduct }
  | { k: "cart" }
  | { k: "fil" }
  | { k: "login"; d?: MkPlato; pagar?: string }
  | { k: "cuenta" }
  | { k: "gustos"; primera?: boolean }
  | null;
// ── Cuenta del cliente (dic 2026) ─────────────────────────
// Es la misma cuenta de las tiendas y la carta QR (QRUser): el cliente entra con su correo y un código de 6 números,
// sin contraseña (/api/qr/user/send-otp y verify-otp, que dejan la cookie qr_user_id). Los favoritos quedan en su
// cuenta (/api/qr/favorites), así lo siguen en cualquier local de QuieroComer.
const Corazon = ({ s = 18, on = true }: { s?: number; on?: boolean }) => (
  <svg viewBox="0 0 24 24" width={s} height={s} aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill={on ? "#FEAC01" : "none"} stroke={on ? "#FEAC01" : "#57534E"} strokeWidth="2" strokeLinejoin="round" /></svg>
);
type Cuenta = { name: string | null; email: string };
// pago: nombre del local cuando se abre al apretar «Pagar en …» sin sesión (dueño, dic 2026); trae «Seguir sin cuenta».
function LoginCliente({ foto, onOk, onGustos, pago, onSinCuenta }: { foto?: string; onOk: (u: Cuenta) => void; onGustos?: () => void; pago?: string; onSinCuenta?: () => void }) {
  const [paso, setPaso] = useState<"mail" | "cod">("mail");
  const [mail, setMail] = useState("");
  const [cod, setCod] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [nota, setNota] = useState("");
  const [foco, setFoco] = useState(false);
  const codRef = useRef<HTMLInputElement>(null);
  const okMail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail.trim());
  const post = async (url: string, body: unknown) => {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = (r ? await r.json().catch(() => ({})) : {}) as { error?: string; user?: Cuenta };
    return { ok: !!r && r.ok, j };
  };
  const enviar = async (otra = false) => {
    if (!okMail || busy) return;
    setBusy(true); setErr(""); setNota("");
    const { ok, j } = await post("/api/qr/user/send-otp", { email: mail.trim() });
    setBusy(false);
    if (!ok) { setErr(j.error || "No pudimos enviar el código. Inténtalo de nuevo."); return; }
    setCod(""); setPaso("cod");
    if (otra) setNota("Te enviamos un código nuevo.");
  };
  const verificar = async (c: string) => {
    if (c.length !== 6 || busy) return;
    setBusy(true); setErr(""); setNota("");
    const { ok, j } = await post("/api/qr/user/verify-otp", { email: mail.trim(), code: c });
    if (!ok || !j.user) { setBusy(false); setCod(""); setErr(j.error || "Código incorrecto o vencido."); codRef.current?.focus(); return; }
    onOk({ name: j.user.name ?? null, email: j.user.email });
  };
  if (paso === "cod") return (
    <div className="lgn">
      <h2>Revisa tu correo</h2>
      <p>Escribe el código que enviamos a <b>{mail.trim()}</b></p>
      <div className={`lg-cd${busy ? " bz" : ""}`} onClick={() => codRef.current?.focus()}>
        {Array.from({ length: 6 }, (_, i) => <span key={i} className={foco && i === Math.min(cod.length, 5) ? "f" : ""}>{cod[i] || ""}</span>)}
        <input ref={codRef} value={cod} autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} aria-label="Código de 6 números"
          onFocus={() => setFoco(true)} onBlur={() => setFoco(false)}
          onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 6); setCod(v); if (v.length === 6) verificar(v); }} />
      </div>
      {err ? <div className="lg-err" role="alert">{err}</div> : nota ? <div className="lg-ok">{nota}</div> : null}
      <div className="lg-lk">
        <button type="button" onClick={() => { setPaso("mail"); setErr(""); setNota(""); }}>Cambiar correo</button>
        <i aria-hidden="true">·</i>
        <button type="button" onClick={() => enviar(true)} disabled={busy}>Reenviar código</button>
      </div>
      <p className="lg-ft">{foto ? "Al entrar, el plato queda guardado en tus favoritos." : "Si no te llega, revisa la carpeta de spam."}</p>
    </div>
  );
  return (
    <div className="lgn">
      <div className="lg-pic">{foto ? <img src={foto} alt="" /> : <img className="lg-lg" src="/logo.png" alt="" />}{foto ? <b><Corazon s={20} /></b> : null}</div>
      <h2>{pago ? "Entra para pagar" : foto ? "Guarda tus favoritos" : "Entra a QuieroComer"}</h2>
      <p>{pago ? `Con tu correo llenamos tus datos al pagar en ${pago} y puedes seguir tu pedido.` : foto ? "Entra con tu correo y tus platos guardados te esperan en cualquier local de QuieroComer." : "Guarda tus platos favoritos y encuéntralos en cualquier local de QuieroComer."}</p>
      <form onSubmit={(e) => { e.preventDefault(); enviar(); }}>
        <input className="lg-in" type="email" inputMode="email" autoComplete="email" autoFocus placeholder="tu@correo.cl" aria-label="Tu correo" value={mail} onChange={(e) => { setMail(e.target.value); setErr(""); }} />
        {err ? <div className="lg-err" role="alert">{err}</div> : null}
        <button type="submit" className="btn lg-bt" disabled={!okMail || busy}>{busy ? "Enviando…" : "Recibir código"}</button>
      </form>
      <p className="lg-ft">Te mandamos un código de 6 números. Sin contraseñas.</p>
      {pago && onSinCuenta ? <button type="button" className="lg-gu" onClick={onSinCuenta}>Seguir sin cuenta</button>
        : onGustos && !foto ? <button type="button" className="lg-gu" onClick={onGustos}>O cuéntanos qué te gusta, sin cuenta</button> : null}
    </div>
  );
}
// Fichas (dic 2026, tipo Pinterest): plato y local se abren como páginas encima y se apilan (plato → local → plato…).
type Ficha = { k: "plato"; id: string; l: string } | { k: "local"; id: string };

// ── Íconos ────────────────────────────────────────────────
const P: Record<string, string> = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', chev: '<path d="m6 9 6 6 6-6"/>', right: '<path d="m9 6 6 6-6 6"/>', arr: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  back: '<path d="m15 6-6 6 6 6"/>', up: '<path d="m6 15 6-6 6 6"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  sort: '<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>',
  bag: '<path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>', cart: '<circle cx="9.5" cy="19.5" r="1.5"/><circle cx="17.5" cy="19.5" r="1.5"/><path d="M2.5 3.5h2.3l2.4 11.1a1.6 1.6 0 0 0 1.6 1.3h8.6a1.6 1.6 0 0 0 1.6-1.2L21 7.5H5.7"/>', bike: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17h4l3-7h3l2 7M10 10h3"/>',
  walk: '<circle cx="13" cy="4.5" r="2"/><path d="m9 21 2-6 3 3v3M8 11l3-3 3 2 2 3M11 8l-1 6"/>', heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  nav: '<path d="m3 11 18-8-8 18-2-8z"/>', gus: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>', ne: '<path d="M7 17 17 7M8 7h9v9"/>',
  tel: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', check: '<path d="m5 12 5 5 9-10"/>',
  map: '<path d="m9 4-6 3v13l6-3 6 3 6-3V4l-6 3z"/><path d="M9 4v13M15 7v13"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  book: '<path d="M12 6.5C10.5 5 8 4.5 4 4.5v14c4 0 6.5.5 8 2 1.5-1.5 4-2 8-2v-14c-4 0-6.5.5-8 2z"/><path d="M12 6.5v14"/>',
  loc: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7"/>',
  tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/>',
  grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  store: '<path d="M4 9h16l-1.5-5h-13z"/><path d="M5 9v11h14V9"/><path d="M10 20v-5h4v5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6"/><path d="M12 17h.01"/>',
  gps: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  cub: '<path d="M4 3v6a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2V3M7 3v18M20 15V3a4 4 0 0 0-4 4v6a2 2 0 0 0 2 2h2zm0 0v6"/>',
  shuf: '<path d="M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22"/><path d="m18 2 4 4-4 4"/><path d="M2 6h1.9c1.5 0 2.9.9 3.6 2.2"/><path d="M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8"/><path d="m18 14 4 4-4 4"/>',
  fil: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
};
function Ic({ n, s = 18, c = "currentColor", w = 2 }: { n: string; s?: number; c?: string; w?: number }) {
  return <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none" }} dangerouslySetInnerHTML={{ __html: P[n] }} />;
}
// Llamita de «Más pedido» (pastilla de vidrio sobre la foto y pastilla ámbar suave en resultados por antojo).
const Fire = ({ s = 12 }: { s?: number }) => <svg width={s} height={s} viewBox="0 0 24 24" style={{ flex: "none" }} aria-hidden="true"><path fill="#FEAC01" d="M12.6 2.2c.4 3 2.8 4.6 4.2 6.9 2.1 3.4.9 9.2-4.6 10.4-4.8.6-8.2-3-7.5-7.2.3-2.1 1.5-3.6 2.8-4.6.1 1.7.9 3 2.1 3.5-.6-3.5.8-6.6 3-9z" /></svg>;
const Leaf = () => <svg className="lf" width="12" height="12" viewBox="0 0 24 24" style={{ flex: "none" }}><path fill="#16A34A" d="M21 3C10 3 4 8.5 4 16.5c0 1.3.2 2.5.5 3.5.8-3.6 3.6-7.6 9.5-10.5-4.6 3.4-7 7.3-7.8 11 1 .3 2 .5 3.1.5C17 21 21 14 21 3z" /></svg>;
// Ají (picante) y espiga tachada (sin gluten), junto al nombre del plato como la hojita vegana (dic 2026).
const Aji = () => <svg width="12" height="12" viewBox="0 0 24 24" style={{ flex: "none" }} aria-hidden="true"><path fill="#DC2626" d="M17.6 6.3c1.9 1.1 2.8 3.3 2.1 5.7-1.3 4.6-6.5 8.8-13.9 9.9-1 .1-1.4-1.1-.6-1.6 4.2-2.6 6.3-5.6 7.3-9.4.6-2.4 2.9-4.4 5.1-4.6Z" /><path fill="none" stroke="#16A34A" strokeWidth="2" strokeLinecap="round" d="M16.8 6.4c.1-1.6.9-2.9 2.4-3.6" /></svg>;
const SinGluten = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#B45309" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none" }} aria-hidden="true"><path d="M12 22V8" /><path d="M12 12c-2.5 0-4-1.6-4-4 2.5 0 4 1.6 4 4Zm0 0c2.5 0 4-1.6 4-4-2.5 0-4 1.6-4 4Zm0 5c-2.5 0-4-1.6-4-4 2.5 0 4 1.6 4 4Zm0 0c2.5 0 4-1.6 4-4-2.5 0-4 1.6-4 4ZM12 8c-1-1-1.2-3 0-5 1.2 2 1 4 0 5Z" /><path d="m3 3 18 18" /></svg>;
const SG_RE = /sin gluten|gluten free|libre de gluten|celiac/;
const CON_GLUTEN = /pizza|pasta|lasagna|lasana|ravioli|noqui|spaghetti|fettuccine|sandwich|sanguche|hamburguesa|burger|empanada|completo|hot dog|churrasco|barros|pan |tostada|croissant|medialuna|queque|kuchen|torta|brownie|galleta|cookie|waffle|panqueque|apanad|tempura|frito|wrap|quesadilla|gyoza|ramen|udon/;
const tgDe = (d: { tg?: string }) => (d.tg ? norm(d.tg).split("|") : []);
// Picante y sin gluten: por las etiquetas (IA o marcado por el local) o por el texto del plato. Se calcula una vez por plato.
const marcaCache = new WeakMap<object, [boolean, boolean]>();
const pgDe = (d: { tg?: string; n: string; ds: string }): [boolean, boolean] => {
  let r = marcaCache.get(d);
  if (!r) { const t = tgDe(d), x = norm(d.n + " " + d.ds); r = [t.includes("picante") || PICANTE_RE.test(x), t.includes("sin gluten") || SG_RE.test(x)]; marcaCache.set(d, r); }
  return r;
};
const esPicante = (d: { tg?: string; n: string; ds: string }) => pgDe(d)[0];
const esSinGluten = (d: { tg?: string; n: string; ds: string }) => pgDe(d)[1];
/** Marcas junto al nombre: vegano/vegetariano, picante y sin gluten. null si no tiene ninguna. */
const marcas = (d: { tg?: string; n: string; ds: string; dt: string }) => {
  const v = d.dt === "VEGAN" ? "Vegano" : d.dt === "VEGETARIAN" ? "Vegetariano" : "", p = esPicante(d), g = esSinGluten(d);
  if (!v && !p && !g) return null;
  return <>{v ? <span className="hv" title={v} aria-label={v} role="img"><Leaf /></span> : null}{p ? <span className="hv" title="Picante" aria-label="Picante" role="img"><Aji /></span> : null}{g ? <span className="hv" title="Sin gluten" aria-label="Sin gluten" role="img"><SinGluten /></span> : null}</>;
};
// Íconos rellenos de un solo color para el modo (moto, bolsa, persona caminando) del círculo del encabezado.
const ICF: Record<string, string> = {
  bike: '<circle cx="5.5" cy="17.5" r="3"/><circle cx="18.5" cy="17.5" r="3"/><path d="M14.2 5.5h2.6c.5 0 .9.3 1 .8l1.6 6.9c-1.9.3-3.4 1.8-3.7 3.8H9.5C9.2 14.6 7.6 13 5.6 13H3.5c0-1.7 1.3-3 3-3h3.8l1.3 3.3h3.1L16 7.6h-1.8z"/><rect x="4.5" y="7.6" width="6" height="2" rx="1"/>',
  bag: '<path d="M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8h2.6c.5 0 .9.4 1 .9l1 11.2c.1.5-.4 1-.9 1H4.8c-.5 0-1-.5-.9-1l1-11.2c.1-.5.5-.9 1-.9zm2 0h3V6.5a1.5 1.5 0 0 0-3 0z"/>',
  walk: '<circle cx="13.5" cy="4" r="2.3"/><path d="M10.6 7.4c.6-.4 1.4-.5 2.1-.2l1.5.7c.5.2.8.6 1 1.1l1 2.4 2.1.9c.5.2.8.8.5 1.3s-.8.7-1.3.5l-2.4-1c-.3-.1-.5-.3-.6-.6l-.4-1-.8 3.4 2.2 2.2c.2.2.3.4.3.7V21c0 .6-.4 1-1 1s-1-.4-1-1v-2.9l-2.3-2.2-.9 4.4c-.1.5-.6.9-1.2.8s-.9-.7-.8-1.2l1.8-8.4-1.1.6-.8 2.5c-.2.5-.7.8-1.3.6-.5-.2-.8-.7-.6-1.3l.9-2.9c.1-.3.3-.5.5-.6z"/>',
};
// Íconos del modo (Material Symbols de Google, licencia Apache 2.0), rellenos y de un solo color:
// despacho = moto «two_wheeler», retiro = bolsa «shopping_bag», ir al local = cubiertos «restaurant».
const MODO_D: Record<string, string> = {
  bike: 'M157-200q-65 0-111-45.5T0-357q0-66 45.5-111.5T156-514l-47-36H25q-11 0-18-7t-7-18q0-11 7-18t18-7h156l99 60 149-56q5-2 10.5-3t10.5-1h129l-78-100h-59q-13 0-21.5-8.5T412-730q0-13 8.5-21.5T442-760h60q14 0 26.5 6t20.5 17l68 88 107-53q8-4 15 .5t7 12.5v65q0 6-4.5 10.5T731-609h-83l85 110q17-7 34-10.5t35-3.5q66 0 112 45.5T960-356q0 66-46 111t-112 45q-65 0-110.5-45.5T646-356q0-30 10-57t30-49l-35-45-137 209q-5 6-11 10t-14 4h-82q-5 0-10.5-2t-10.5-6l-72-65q0 66-45.5 111.5T157-200Zm0-60q41 0 69-28.5t28-68.5q0-40-28-68.5T157-454q-40 0-68.5 28T60-357q0 41 28.5 69t68.5 28Zm645 0q41 0 69.5-28t28.5-68q0-41-28.5-69.5T802-454q-40 0-68 28.5T706-356q0 40 28 68t68 28Z',
  bag: 'M220-80q-24 0-42-18t-18-42v-520q0-24 18-42t42-18h110v-10q0-63 43.5-106.5T480-880q63 0 106.5 43.5T630-730v10h110q24 0 42 18t18 42v520q0 24-18 42t-42 18H220Zm170-640h180v-10q0-38-26-64t-64-26q-38 0-64 26t-26 64v10Zm210 180q13 0 21.5-8.5T630-570v-90h-60v90q0 13 8.5 21.5T600-540Zm-240 0q13 0 21.5-8.5T390-570v-90h-60v90q0 13 8.5 21.5T360-540Z',
  walk: 'M285-600v-250q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v250h65v-250q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v249.73q0 58.27-36.5 99.77Q397-459 345-448v338q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63Q285-97.25 285-110v-338q-52-11-88.5-52.5T160-600.27V-850q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v250h65Zm415 200h-85q-12.75 0-21.37-8.63Q585-417.25 585-430v-275q0-69 42.5-122t98.5-53q14 0 24 10.13T760-846v736q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63Q700-97.25 700-110v-290Z',
};
const ModoIc = ({ n, s = 20, c = "#FEAC01" }: { n: string; s?: number; c?: string }) => <svg className="mdi" width={s} height={s} viewBox="0 -960 960 960" fill={c} style={{ flex: "none" }} aria-hidden><path d={MODO_D[n] || MODO_D.bike} /></svg>;
const IcF = ({ n, s = 20, c = "#FEAC01" }: { n: string; s?: number; c?: string }) => <svg width={s} height={s} viewBox="0 0 24 24" fill={c} style={{ flex: "none" }} aria-hidden dangerouslySetInnerHTML={{ __html: ICF[n] || "" }} />;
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
// Muro de platos (tipo Pinterest): cada plato tiene siempre la misma forma de foto (cuadrada o vertical).
const hashId = (id: string) => { let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return h >>> 0; };
const pinR = (id: string) => [1, 1.25, 1.333, 1, 1.25, 1.15][hashId(id) % 6]; // alto / ancho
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
// «Mis gustos»: platos picantes cuando la IA todavía no los etiquetó (texto sin tildes).
const PICANTE_RE = /picante|spicy|picoso|jalapen|sriracha|diabla|chipotle|buffalo|\baji\b|habanero|wasabi|rocoto/;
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
// Portada (dic 2026): la primera fila son «Ideas para…» según la hora en Chile. Parte con la hora en que se armó la
// página (data.generado, igual en servidor y navegador) y al cargar se corrige con la hora real del teléfono: la página
// puede venir guardada de la noche y en la mañana tiene que decir desayuno.
type Momento = "desayuno" | "almuerzo" | "once" | "cena" | "noche";
const momentoDe = (iso: string): Momento => {
  let h = 13, m = 0;
  try {
    const ps = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Santiago" }).formatToParts(new Date(iso));
    h = Number(ps.find((x) => x.type === "hour")?.value ?? 13); m = Number(ps.find((x) => x.type === "minute")?.value ?? 0);
  } catch { /* sin zona horaria: queda almuerzo */ }
  const t = h + m / 60;
  return t >= 5 && t < 11 ? "desayuno" : t >= 11 && t < 16 ? "almuerzo" : t >= 16 && t < 19.5 ? "once" : t >= 19.5 && t < 23 ? "cena" : "noche";
};
// si: antojos que calzan con el momento; no: los que no se proponen a esa hora; re: palabras que calzan aunque no sean antojo.
// estricto: a esa hora solo se proponen platos que calzan (si hay pocos, el título pasa a «Ideas para hoy»).
// lug: título de la fila de lugares para ir a comer.
const MOMENTO: Record<Momento, { t: string; lug: string; si: string[]; no: string[]; re?: RegExp; sec: string[]; estricto?: boolean }> = {
  desayuno: { t: "Ideas para desayunar", lug: "Dónde tomar desayuno", si: ["cafe", "sandwich", "postre"], no: ["sushi", "pizza", "hamburguesa", "pasta", "taco", "completo", "pollo"], re: /desayuno|huevo|tostada|croissant|medialuna|avena|yogur|granola|panqueque|waffle|bagel|queque|scon/, sec: ["mas", "ofertas", "dulce"], estricto: true },
  almuerzo: { t: "Ideas para almorzar", lug: "Dónde almorzar hoy", si: ["ensalada", "pasta", "pollo", "sandwich", "empanada", "completo", "hamburguesa", "sushi", "pizza", "taco"], no: ["postre", "cafe"], re: /almuerzo|menu del dia|plato del dia|colacion|ejecutivo/, sec: ["mas", "ofertas", "dulce"] },
  once: { t: "Ideas para la once", lug: "Dónde tomar once", si: ["cafe", "postre", "sandwich", "empanada", "completo"], no: [], re: /tostada|queque|kuchen|\bpie\b|croissant|marraqueta|hallulla/, sec: ["mas", "ofertas", "dulce"], estricto: true },
  cena: { t: "Ideas para cenar", lug: "Dónde cenar hoy", si: ["sushi", "pizza", "hamburguesa", "pasta", "taco", "pollo"], no: ["cafe", "postre"], sec: ["mas", "ofertas", "dulce"] },
  noche: { t: "Antojos de noche", lug: "Dónde comer esta noche", si: ["hamburguesa", "pizza", "completo", "sushi", "taco", "postre", "pollo"], no: ["cafe", "ensalada"], sec: ["mas", "ofertas", "dulce"] },
};
// Taxonomía v2 (docs/taxonomia.md): la IA marca en qué momentos se come cada plato (d.mo, en letras). Si el plato ya
// está etiquetado con la v2 manda eso; si no (null), se sigue usando lo de antes (antojos y palabras de MOMENTO).
const MO_LETRAS: Record<Momento, string> = { desayuno: "d", almuerzo: "a", once: "o", cena: "c", noche: "cs" };
const enMomento = (d: MkPlato, m: Momento): boolean | null => (d.mo ? [...MO_LETRAS[m]].some((x) => d.mo!.includes(x)) : null);
// Plato de almuerzo o cena que no es de este momento (sushi o pizza en la mañana): «lo que no va» para el local.
const fondoFuera = (d: MkPlato, m: Momento) => !!d.mo && /[ac]/.test(d.mo) && !enMomento(d, m);
// Lo que no se propone como idea de comida (bebidas, salsas, agregados, acompañamientos sueltos).
const NO_IDEA = /bebida|bebestible|jugo|agua|gaseosa|cerveza|vino|trago|coctel|salsa|agregado|adicional|extra|topping|aderezo|acompanamiento|porcion|palitos|wasabi|jengibre|papas fritas|\bsoya\b|\b([6-9]|\d\d) ?personas\b/;
// Nombres que suelen venir con foto de afiche (texto encima): bajan en «Ideas», no desaparecen.
const AFICHE = /promo|combo|pack|2x1|\bx ?\d|\d+ ?(piezas|pzs|pz)\b/;
// Marca del local (las sucursales de una misma marca cuentan como una sola).
const marca = (n: string) => norm(n).split(/\s+/).slice(0, 2).join(" ");
// Números al azar repetibles (con semilla) y muestreo Beta, para el muestreo de Thompson del muro.
const azar = (semilla: number) => {
  let st = Math.abs(semilla) % 2147483647 || 1;
  const rnd = () => { st = (st * 48271) % 2147483647; return st / 2147483647; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
  const gamma = (k: number): number => { // Marsaglia y Tsang
    if (k < 1) return gamma(k + 1) * Math.pow(rnd() || 1e-9, 1 / k);
    const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) { const x = gauss(), v = Math.pow(1 + c * x, 3); if (v > 0 && Math.log(rnd() || 1e-9) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v; }
  };
  const beta = (al: number, be: number) => { const x = gamma(al); return x / (x + gamma(be)); };
  return { rnd, beta };
};
// Solo platos en el muro (sin bebidas, salsas ni agregados sueltos) para que se vea apetitoso.
const NO_MURO = /bebida|bebestible|jugo|agua|gaseosa|cerveza|vino|trago|coctel|salsa|agregado|adicional|extra|topping|aderezo/;
const STOP = new Set("de con y el la los las en un una para que quiero comer algo rico me unos unas al del".split(" "));

const FRASES_BUSCAR = ["¿Qué quieres comer hoy?", "¿Qué quieres comer?", "¿Qué se te antoja?", "¿Qué comemos?", "¿Qué comer?"];
// Nombre + hojita de vegano: la hoja va pegada a la última palabra, así nunca queda sola en otra línea.
const conHoja = (n: string, h: React.ReactNode) => {
  if (!h) return n;
  const t = n.trimEnd(), i = t.lastIndexOf(" ");
  return <>{i > 0 ? t.slice(0, i + 1) : ""}<span style={{ whiteSpace: "nowrap" }}>{i > 0 ? t.slice(i + 1) : t}{h}</span></>;
};
// ── Carrusel de una fila: flechas en computador (como Mercado Libre o Amazon) y deslizar en celular ──
function Carrusel({ cls, n, foto, children }: { cls: string; n: number; foto?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [ed, setEd] = useState<[boolean, boolean]>([false, false]); // [hay antes, hay después]
  const upd = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const a = el.scrollLeft > 4, b = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setEd((x) => (x[0] === a && x[1] === b ? x : [a, b]));
  }, []);
  useEffect(() => {
    upd();
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, [upd, n]);
  const mover = (d: 1 | -1) => { const el = ref.current; if (el) el.scrollBy({ left: d * Math.max(el.clientWidth * 0.9, 160), behavior: "smooth" }); };
  return (
    <div className={`car${foto ? " cd" : ""}`}>
      <div className={cls} ref={ref} onScroll={upd}>{children}</div>
      {ed[0] ? <button type="button" className="cna l" onClick={() => mover(-1)} aria-label="Ver anteriores"><Ic n="back" s={20} w={2.4} /></button> : null}
      {ed[1] ? <button type="button" className="cna r" onClick={() => mover(1)} aria-label="Ver más"><Ic n="right" s={20} w={2.4} /></button> : null}
    </div>
  );
}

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
  const [view, setView] = useState<Vista>("inicio");
  const [q, setQ] = useState("");
  const [qIn, setQIn] = useState("");
  const [tab, setTab] = useState<Tab>("platos");
  const [f, setF] = useState({ max: 0, veg: false, vgt: false, abierto: false, onl: false });
  const [sel, setSel] = useState<string | null>(null);
  // Orden de la lista de platos (Recomendados = lo de siempre: primero los que reciben pedidos, luego cercanía).
  const [orden, setOrden] = useState<"rec" | "cerca" | "barato" | "caro" | "valor">("rec");
  // Tu ubicación real (GPS) en el mapa: punto azul con su círculo de precisión.
  const [yo, setYo] = useState<{ lat: number; lng: number; acc: number } | null>(null);
  const [yoKey, setYoKey] = useState(0);
  const yoWatch = useRef<number | null>(null);
  // Encuesta «¿Cómo salió tu pedido?» (valoración propia de QuieroComer).
  const [valoradas, setValoradas] = useState<Record<string, number>>({});
  const [vEst, setVEst] = useState(0);
  const [vCom, setVCom] = useState("");
  const [vEnv, setVEnv] = useState(false);
  const [carts, setCarts] = useState<Record<string, CartItem[]>>({});
  const [sent, setSent] = useState<Record<string, number>>({});
  const [modal, setModal] = useState<Modal>(null);
  const [pila, setPila] = useState<Ficha[]>([]);
  const pilaRef = useRef<Ficha[]>([]);
  useEffect(() => { pilaRef.current = pila; }, [pila]);
  const fzRef = useRef<HTMLDivElement>(null);
  const fzPos = useRef<number[]>([]); // scroll de cada ficha de la pila, para volver al mismo punto
  const [dsMas, setDsMas] = useState<string | null>(null); // plato con la descripción completa abierta
  const [toast, setToast] = useState<string | null>(null);
  const [nVer, setNVer] = useState(48);
  // Página «Lo más pedido»: zona (null = la elige sola), categoría (índice de ANTOJOS, -1 = todo) y cuántos se ven.
  const [mz, setMz] = useState<Zona | null>(null);
  const [mc, setMc] = useState(-1);
  const [nMas, setNMas] = useState(40);
  const [tmpMode, setTmpMode] = useState<Mode>("despacho");
  const [tmpPlace, setTmpPlace] = useState<Place>(COMUNAS[0]);
  const [geoErr, setGeoErr] = useState<string | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  // Pantalla angosta (celular): en el mapa completo los pines muestran solo el logo para no taparse.
  const [narrow, setNarrow] = useState(false);
  // Texto del buscador: la frase más larga que quepa entera (nunca con «…»); en celulares angostos, una más corta.
  const [busEl, setBusEl] = useState<HTMLInputElement | null>(null);
  const [busPh, setBusPh] = useState(FRASES_BUSCAR[1]);
  useEffect(() => {
    const el = busEl;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ctx = document.createElement("canvas").getContext("2d");
    const medir = () => {
      if (!ctx) return;
      const cs = getComputedStyle(el);
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const libre = el.clientWidth - 2;
      const f = FRASES_BUSCAR.find((t) => ctx.measureText(t).width <= libre) ?? FRASES_BUSCAR[FRASES_BUSCAR.length - 1];
      setBusPh((x) => (x === f ? x : f));
    };
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    document.fonts?.ready.then(medir).catch(() => {});
    return () => ro.disconnect();
  }, [busEl]);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 700px)");
    const f = () => setNarrow(mq.matches); f();
    mq.addEventListener("change", f); return () => mq.removeEventListener("change", f);
  }, []);
  const [menu, setMenu] = useState(false); // menú hamburguesa
  const [gFail, setGFail] = useState(!data.mapsKey); // Google Maps no disponible → mapa dibujado
  const [mapVis, setMapVis] = useState(false); // el mapa de inicio ya entró en pantalla (carga diferida)
  const [reFit, setReFit] = useState(0);
  const prevRef = useRef<HTMLDivElement | null>(null);
  const acRef = useRef<HTMLInputElement | null>(null);
  const carRef = useRef<HTMLDivElement | null>(null);
  const carT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const carAuto = useRef(0); // hasta cuándo el scroll del carrusel es automático (no lo hizo el usuario)
  const volverA = useRef<"inicio" | "res">("inicio");
  // Lo que esta persona pidió y agregó en este navegador (para «Volver a pedir» y «Para ti»).
  // Solo ids de platos, no sale del navegador.
  const [pedidos, setPedidos] = useState<{ l: string; t: number; it: { id: string; q: number }[] }[]>([]);
  const [gusto, setGusto] = useState<string[]>([]);
  // «Mis gustos» (cuestionario de GustosDemo): en este navegador («qc-demo-perfil») y, con sesión, en su cuenta.
  const [perfil, setPerfil] = useState<Gustos | null>(null);
  const perfilRef = useRef<Gustos | null>(null);
  useEffect(() => { perfilRef.current = perfil; }, [perfil]);
  const [abiertos, setAbiertos] = useState<{ id: string; t: number }[]>([]); // platos que abrió (lo más reciente primero)
  const [impVis, setImpVis] = useState<Record<string, [number, number]>>({}); // tarjetas del muro que vio en visitas anteriores: [veces, cuándo]
  const cartsRef = useRef<Record<string, CartItem[]>>({});
  const tiendas = useRef<Record<string, StorefrontData | null>>({});
  const [, forceTick] = useState(0);
  const listo = useRef(false);
  // «Sigue descubriendo» que aprende: vistas y toques de las tarjetas, platos abiertos y agregados, en lotes.
  // Van a /api/public/muro con un id al azar del navegador (el mismo de las valoraciones). Sin datos personales.
  const impMap = useRef<Record<string, [number, number]>>({});
  const impTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const muroCola = useRef<{ p: string; t: "v" | "c" | "o" | "a" }[]>([]);
  const muroTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const muroEnviar = useCallback(() => {
    if (muroTimer.current) { clearTimeout(muroTimer.current); muroTimer.current = null; }
    if (!muroCola.current.length) return;
    let v = leer<string>("qc-demo-gid", "");
    if (!v || !/^[a-z0-9]{6,60}$/i.test(v)) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); guardar("qc-demo-gid", v); }
    for (let n = 0; n < 4 && muroCola.current.length; n++) { // de a 80, máx. 4 envíos seguidos (el resto va en el próximo)
      const ev = muroCola.current.splice(0, 80);
      try { fetch("/api/public/muro", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ v, ev }), keepalive: true }).catch(() => {}); } catch { /* nada */ }
    }
  }, []);
  const muroEv = useCallback((p: string, t: "v" | "c" | "o" | "a") => {
    muroCola.current.push({ p, t });
    if (muroTimer.current) clearTimeout(muroTimer.current);
    muroTimer.current = setTimeout(muroEnviar, t === "v" ? 2500 : 800);
  }, [muroEnviar]);
  useEffect(() => {
    const fuera = () => { if (document.visibilityState === "hidden") muroEnviar(); };
    addEventListener("pagehide", muroEnviar); document.addEventListener("visibilitychange", fuera);
    return () => { removeEventListener("pagehide", muroEnviar); document.removeEventListener("visibilitychange", fuera); };
  }, [muroEnviar]);
  // Una tarjeta del muro se vio: se anota una vez por visita (y en este navegador, una vez cada 30 min por plato).
  const muroVio = useRef(new Set<string>());
  const notarVista = useCallback((id: string) => {
    if (muroVio.current.has(id)) return;
    muroVio.current.add(id);
    const m = impMap.current, ahora = Date.now(), x = m[id];
    if (x && ahora - x[1] < 30 * 60 * 1000) return;
    m[id] = [(x?.[0] || 0) + 1, ahora];
    muroEv(id, "v");
    if (impTimer.current) clearTimeout(impTimer.current);
    impTimer.current = setTimeout(() => {
      const ks = Object.keys(m);
      if (ks.length > 600) ks.sort((a, b) => m[a][1] - m[b][1]).slice(0, ks.length - 600).forEach((k) => delete m[k]);
      guardar("qc-demo-imp", m);
    }, 1500);
  }, [muroEv]);

  // Preferencias y carritos guardados en este navegador.
  useEffect(() => {
    const pref = leer<{ mode?: Mode; place?: Place }>("qc-demo-pref", {});
    if (pref.mode) setMode(pref.mode);
    if (pref.place) setPlace(pref.place);
    const c = leer<{ carts?: Record<string, CartItem[]>; sent?: Record<string, number> }>("qc-demo-carts", {});
    const valid = new Set(data.locales.filter((l) => l.cli).map((l) => l.id));
    setCarts(Object.fromEntries(Object.entries(c.carts || {}).filter(([k, v]) => valid.has(k) && v?.length)));
    setSent(c.sent || {});
    setValoradas(leer("qc-demo-val", {}));
    const pd = leer<unknown>("qc-demo-pedidos", []), gs = leer<unknown>("qc-demo-gusto", []);
    setPedidos(Array.isArray(pd) ? pd.filter((x) => x && Array.isArray(x.it)).slice(0, 12) : []);
    setGusto(Array.isArray(gs) ? gs.filter((x): x is string => typeof x === "string").slice(0, 30) : []);
    const ab = leer<unknown>("qc-demo-vis", []), im = leer<unknown>("qc-demo-imp", {});
    setAbiertos(Array.isArray(ab) ? ab.filter((x) => x && typeof x.id === "string" && typeof x.t === "number").slice(0, 40) : []);
    if (im && typeof im === "object" && !Array.isArray(im)) { impMap.current = im as Record<string, [number, number]>; setImpVis({ ...impMap.current }); }
    listo.current = true;
    // «Mis gustos»: mientras no haya gustos guardados, el cuestionario sale solo al entrar, al instante.
    // Se marca solo en esta pestaña (sessionStorage): en otra visita o en incógnito vuelve a salir.
    try { localStorage.removeItem("qc-demo-perfil-omit"); } catch {}
    const pf = limpiarGustos(leer<unknown>("qc-demo-perfil", null));
    let visto = false;
    try { visto = !!sessionStorage.getItem("qc-demo-perfil-omit"); } catch {}
    if (pf) setPerfil(pf);
    else if (!visto) {
      // requestAnimationFrame: espera al primer pintado (no un flash en blanco), pero se siente instantáneo.
      const t = requestAnimationFrame(() => {
        if (perfilRef.current || document.querySelector(".mk .mod, .mk .fz, .mk .drw")) return;
        try { sessionStorage.setItem("qc-demo-perfil-omit", "1"); } catch {}
        setModal({ k: "gustos", primera: true });
      });
      return () => cancelAnimationFrame(t);
    }
  }, [data.locales]);
  useEffect(() => { if (listo.current) guardar("qc-demo-pref", { mode, place }); }, [mode, place]);
  useEffect(() => { if (listo.current) guardar("qc-demo-carts", { carts, sent }); }, [carts, sent]);
  useEffect(() => { if (listo.current) guardar("qc-demo-pedidos", pedidos); }, [pedidos]);
  useEffect(() => { if (listo.current) guardar("qc-demo-gusto", gusto); }, [gusto]);
  useEffect(() => { if (listo.current) guardar("qc-demo-vis", abiertos); }, [abiertos]);
  useEffect(() => { cartsRef.current = carts; }, [carts]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), Math.min(6000, 2400 + toast.length * 40)); return () => clearTimeout(t); }, [toast]);
  // Aviso de «Mis gustos» guardados: tarjeta blanca como la de favoritos; se va sola a los 3,5 s o al tocarla.
  const [gusT, setGusT] = useState(0);
  useEffect(() => { if (!gusT) return; const t = setTimeout(() => setGusT(0), 3500); return () => clearTimeout(t); }, [gusT]);
  // Al guardar los gustos: «Armando tu inicio» con las fotos de lo que eligió (~1,3 s) y luego las tarjetas entran
  // de nuevo con una animación corta, para que se note que la página cambió.
  const [armando, setArmando] = useState<string[] | null>(null);
  const [rev, setRev] = useState(0);
  useEffect(() => {
    if (!armando) return;
    const t = setTimeout(() => { setArmando(null); setRev(Date.now()); }, 1300);
    return () => clearTimeout(t);
  }, [armando]);
  useEffect(() => { if (!rev) return; const t = setTimeout(() => setRev(0), 1500); return () => clearTimeout(t); }, [rev]);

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
      const it = (cartsRef.current[rid] || []).map((i) => ({ id: i.product_id, q: i.quantity }));
      if (it.length) setPedidos((p) => [{ l: rid, t: Date.now(), it }, ...p].slice(0, 12));
      setCarts((c) => { const n = { ...c }; delete n[rid]; return n; });
      setSent((x) => { const n = { ...x }; delete n[rid]; return n; });
      setToast(`¡Listo! Tu pedido a ${L.get(rid)?.n ?? "el local"} quedó hecho.`);
    };
    window.addEventListener("focus", revisar);
    document.addEventListener("visibilitychange", revisar);
    return () => { window.removeEventListener("focus", revisar); document.removeEventListener("visibilitychange", revisar); };
  }, [sent, L]);

  // Body sin scroll con modal, menú o mapa completo abiertos.
  const lock = !!modal || menu || view === "mapa" || pila.length > 0;
  useEffect(() => {
    if (!lock) return;
    const o = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = o; };
  }, [lock]);
  useEffect(() => {
    if (!modal && !menu && !pila.length) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (modal || menu) { setModal(null); setMenu(false); } else atras();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modal, menu, pila.length]);
  // Botón «atrás» del celular: vuelve a la vista anterior (resultados, mapa) en vez de salir del sitio.
  useEffect(() => {
    const f = (e: PopStateEvent) => {
      const st = (e.state as { mkv?: string; mkf?: number } | null) || {};
      const v = st.mkv;
      setModal(null); setMenu(false);
      // Dentro de las fichas: «atrás» vuelve a la ficha anterior; al cerrar la última quedas en la vista donde estabas.
      if (st.mkf) { setPila((p) => p.slice(0, st.mkf)); return; }
      if (pilaRef.current.length) { pilaRef.current = []; setPila([]); return; }
      if (v === "res" || v === "mapa" || v === "mas") setView(v);
      else { setView("inicio"); setQ(""); setQIn(""); }
    };
    window.addEventListener("popstate", f);
    return () => window.removeEventListener("popstate", f);
  }, []);

  // ── Reglas de negocio ──
  const loc = (id: string) => L.get(id)!;
  const metodoOk = (l: MkLocal) => (mode === "retiro" ? l.pick : l.del);
  const canOrder = (id: string) => { const l = loc(id); return l.cli && mode !== "local" && l.open && metodoOk(l); };
  // Agregar al carrito se puede aunque el local esté cerrado: el carrito queda guardado y se paga (o se programa) después.
  const puedeAgregar = (id: string) => { const l = loc(id); return l.cli && mode !== "local" && metodoOk(l); };
  const puedePagar = (id: string) => { const l = loc(id); return puedeAgregar(id) && (l.open || !!l.prog); };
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
    setGusto((g) => [item.product_id, ...g.filter((x) => x !== item.product_id)].slice(0, 30));
    muroEv(item.product_id, "a");
    setCarts((c) => {
      const items = [...(c[lid] || [])];
      const key = lineKey(item);
      const i = items.findIndex((x) => lineKey(x) === key);
      if (i >= 0) items[i] = { ...items[i], quantity: items[i].quantity + item.quantity };
      else items.push(item);
      return { ...c, [lid]: items };
    });
  }, [muroEv]);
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
  const estadoHist = () => { try { return (window.history.state as { mkf?: number } | null) || null; } catch { return null; } };
  const abrirFicha = (f: Ficha) => {
    const p = pilaRef.current, top = p[p.length - 1];
    if (top && top.k === f.k && top.id === f.id) return;
    if (fzRef.current && p.length) fzPos.current[p.length - 1] = fzRef.current.scrollTop;
    const n = [...p, f];
    pilaRef.current = n; setPila(n); setMenu(false);
    try { window.history.pushState({ mkv: view === "inicio" ? undefined : view, mkf: n.length }, ""); } catch { /* sin historial */ }
  };
  const atras = () => {
    const n = pilaRef.current.length;
    if (!n) return;
    if (estadoHist()?.mkf === n) window.history.back();
    else { const p = pilaRef.current.slice(0, -1); pilaRef.current = p; setPila(p); }
  };
  const cerrarFichas = () => {
    const n = pilaRef.current.length;
    if (n && estadoHist()?.mkf === n) window.history.go(-n);
    else { pilaRef.current = []; setPila([]); }
  };
  const openLocal = (id: string) => { abrirFicha({ k: "local", id }); const l = L.get(id); if (l?.cli) cargarTienda(l.slug); };
  const verPlato = (d: MkPlato, de?: "muro") => {
    abrirFicha({ k: "plato", id: d.id, l: d.l }); const l = L.get(d.l); if (l?.cli) cargarTienda(l.slug);
    muroEv(d.id, "o"); if (de === "muro") muroEv(d.id, "c");
    setAbiertos((a) => [{ id: d.id, t: Date.now() }, ...a.filter((x) => x.id !== d.id)].slice(0, 40));
  };
  const simple = (d: MkPlato): CartItem => ({ product_id: d.id, name: d.n, unit_price: d.p, base_price: d.p, quantity: 1, image_url: d.im, toteat_code: d.tc, is_happy_hour: d.hh, promo_id: d.pr, options: [] });
  const inc = async (d: MkPlato) => {
    if (!puedeAgregar(d.l) || d.so) return;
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
  const pedir = (lid: string, sinCuenta = false) => {
    const l = loc(lid);
    const items = carts[lid] || [];
    if (!items.length) return;
    // Sin sesión (dueño, dic 2026): primero «Entra para pagar» (o «Seguir sin cuenta»).
    if (!cta && !sinCuenta) { setModal({ k: "login", pagar: lid }); return; }
    // Mismo formato que persiste la tienda (zustand persist, versión 0).
    guardar("qc-ecommerce-cart", { state: { items, deliveryType: mode === "retiro" ? "pickup" : "delivery", deliverySelected: false, restaurantId: l.id, deliveryAddress: null }, version: 0 });
    setSent((s) => ({ ...s, [lid]: Date.now() }));
    // Marca para la página del pedido: este pedido viene desde QuieroComer (encuesta de QuieroComer por correo).
    { const o = leer<Record<string, number>>("qc-mk-origen", {}); o[l.id] = Date.now(); guardar("qc-mk-origen", Object.fromEntries(Object.entries(o).filter(([, t]) => Date.now() - t < 3 * 3600e3))); }
    // Checkout con el diseño de QuieroComer (opción A aprobada, dic 2026), en la misma pestaña; «Volver» trae a /demo.
    window.location.href = `/ecommerce/${l.slug}/checkout?qc=1`;
  };

  // ── Búsqueda ──
  const KW = useMemo(() => norm(data.platos.map((d) => d.n + " " + d.cat).join(" ")), [data.platos]);
  const res = useMemo(() => {
    let s = norm(q);
    let max = f.max, veg = f.veg, vgt = f.vgt;
    const m = s.match(/(bajo|hasta|menos de|max|maximo)\s*\$?\s*([\d.]+)/);
    // «menos de» y «bajo» son estrictos (menos de $9.000 no incluye $9.000); «hasta» incluye el valor.
    if (m) { const n = +m[2].replace(/\./g, ""); max = m[1] === "menos de" || m[1] === "bajo" ? n - 1 : n; s = s.replace(m[0], " "); }
    if (/\bvegan[oa]s?\b/.test(s)) { veg = true; s = s.replace(/\bvegan[oa]s?\b/, " "); }
    if (/\bvegetarian[oa]s?\b/.test(s)) { vgt = true; s = s.replace(/\bvegetarian[oa]s?\b/, " "); }
    let of = false;
    if (/\bofertas?\b/.test(s)) { of = true; s = s.replace(/\bofertas?\b/, " "); }
    const sin: string[] = []; s = s.replace(/\bsin\s+(\w+)/g, (_a, w: string) => { sin.push(w); return " "; });
    const words = s.split(/\s+/).filter((w) => w && !STOP.has(w));
    const st = (w: string) => w.replace(/(es|s)$/, "");
    const out = data.platos.filter((d) => {
      const l = loc(d.l);
      if (max && d.p > max) return false;
      if (veg && d.dt !== "VEGAN") return false;
      if (vgt && d.dt === "OMNIVORE") return false;
      if (of && !d.op) return false;
      if (f.abierto && mode !== "local" && l.cli && !l.open) return false;
      if (f.onl && mode !== "local" && !l.cli) return false;
      // Locales lejos (más de 40 km de tu ubicación) no salen, salvo que busques ese local por su nombre.
      if ((l.km ?? 0) > 40 && !(words.length && words.every((w) => norm(l.n).includes(w)))) return false;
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
    const km = (d: MkPlato) => loc(d.l).km ?? 99999;
    const nota = (d: MkPlato) => loc(d.l).qv?.[0] ?? 0;
    if (orden === "cerca") out.sort((a, b) => km(a) - km(b));
    else if (orden === "barato") out.sort((a, b) => a.p - b.p || km(a) - km(b));
    else if (orden === "caro") out.sort((a, b) => b.p - a.p || km(a) - km(b));
    else if (orden === "valor") out.sort((a, b) => nota(b) - nota(a) || (loc(b.l).qv?.[1] ?? 0) - (loc(a.l).qv?.[1] ?? 0) || rank(a) - rank(b) || km(a) - km(b));
    else out.sort((a, b) => rank(a) - rank(b) || km(a) - km(b));
    // Si la búsqueda es un antojo («sushi», «pizza»…), los 3 platos más pedidos de esos resultados llevan «Más pedido en Sushi».
    const ant = words.length === 1 ? ANTOJOS.find(([, k]) => st(k) === st(words[0])) : undefined;
    const top: Record<string, string> = {};
    if (ant) { const pop = data.pop || {}; out.filter((d) => (pop[d.id] || 0) >= 2).sort((a, b) => (pop[b.id] || 0) - (pop[a.id] || 0)).slice(0, 3).forEach((d) => { top[d.id] = ant[0]; }); }
    return { list: out, max, veg, vgt, top };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, f, mode, data.platos, data.pop, L, KW, orden]);

  // Cambia de vista dejando una entrada en el historial (el «atrás» del celular vuelve aquí).
  const abrirVista = (v: "res" | "mapa" | "mas") => {
    if (view === v) return;
    if (v === "mapa") volverA.current = view === "res" ? "res" : "inicio";
    try { window.history.pushState({ mkv: v }, ""); } catch { /* sin historial */ }
    setView(v);
    if (v !== "mapa") window.scrollTo(0, 0);
  };
  const go = (query: string, t: Tab | "mapa" = "platos") => {
    setQ(query); setQIn(query); setNVer(48); setF((x) => ({ ...x, max: 0, veg: false, vgt: false }));
    const w = norm(query).trim(); if (w) { const h = leer<string[]>("qc-demo-hist", []); guardar("qc-demo-hist", [w, ...h.filter((x) => x !== w)].slice(0, 6)); }
    if (t === "mapa") { abrirVista("mapa"); return; }
    setTab(t); abrirVista("res"); window.scrollTo(0, 0);
  };
  const enHist = () => { try { return !!(window.history.state as { mkv?: string } | null)?.mkv; } catch { return false; } };
  const home = () => {
    setQ(""); setQIn(""); setMenu(false);
    // Siempre al inicio (antes, con dos vistas seguidas, «atrás» dejaba en la vista anterior y no en el inicio).
    if (view !== "inicio") { setView("inicio"); if (enHist()) { try { window.history.replaceState(null, ""); } catch { /* sin historial */ } } }
    window.scrollTo(0, 0);
  };
  const cerrarMapa = () => {
    if (enHist()) window.history.back();
    else if (volverA.current === "res") setView("res"); else home();
  };
  // GPS: sigue tu ubicación mientras el mapa está abierto. Si ya diste permiso, parte solo; si no, al tocar el botón.
  const seguirYo = (pedir: boolean) => {
    if (typeof navigator === "undefined" || !navigator.geolocation || yoWatch.current != null) return;
    let primera = pedir;
    yoWatch.current = navigator.geolocation.watchPosition((p) => {
      setYo({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy || 0 });
      if (primera) { primera = false; setSel(null); setYoKey((k) => k + 1); }
    }, () => {
      if (yoWatch.current != null) navigator.geolocation.clearWatch(yoWatch.current);
      yoWatch.current = null;
      if (pedir) setToast("No pudimos ver tu ubicación. Revisa el permiso de ubicación del navegador.");
    }, { enableHighAccuracy: true, maximumAge: 15000, timeout: 15000 });
  };
  const irAMi = () => {
    if (yo) { setSel(null); setYoKey((k) => k + 1); return; }
    seguirYo(true);
  };
  useEffect(() => {
    if (view !== "mapa") {
      if (yoWatch.current != null) { navigator.geolocation?.clearWatch(yoWatch.current); yoWatch.current = null; }
      return;
    }
    try {
      navigator.permissions?.query({ name: "geolocation" as PermissionName }).then((r) => { if (r.state === "granted") seguirYo(false); }).catch(() => {});
    } catch { /* navegador sin permisos */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // Encuesta de QuieroComer: 30 min después de pedir aquí (hasta 7 días) se pregunta cómo salió.
  const porValorar = useMemo(() => {
    const ahora = Date.now();
    return pedidos.find((p) => ahora - p.t > 30 * 60e3 && ahora - p.t < 7 * 864e5 && valoradas[p.l + "|" + p.t] == null && data.locales.some((l) => l.id === p.l)) || null;
  }, [pedidos, valoradas, data.locales]);
  const cerrarValorar = (e: number) => {
    if (!porValorar) return;
    const n = { ...valoradas, [porValorar.l + "|" + porValorar.t]: e };
    setValoradas(n); guardar("qc-demo-val", n); setVEst(0); setVCom("");
  };
  const enviarValorar = async () => {
    if (!porValorar || !vEst || vEnv) return;
    let g = leer<string>("qc-demo-gid", "");
    if (!g || !/^[a-z0-9]{6,60}$/i.test(g)) { g = Math.random().toString(36).slice(2) + Date.now().toString(36); guardar("qc-demo-gid", g); }
    setVEnv(true);
    const ok = await fetch("/api/public/valoracion", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ l: porValorar.l, g, t: porValorar.t, e: vEst, c: vCom }) }).then((r) => r.ok).catch(() => false);
    setVEnv(false);
    if (!ok) { setToast("No pudimos enviar tu opinión. Prueba de nuevo."); return; }
    cerrarValorar(vEst);
    setToast("¡Gracias! Tu opinión ayuda a otros a elegir.");
  };
  const valorarCard = () => {
    if (!porValorar) return null;
    const l = data.locales.find((x) => x.id === porValorar.l)!;
    const txt = ["", "Muy mal", "Mal", "Más o menos", "Bien", "¡Excelente!"][vEst];
    return (
      <div className="vlr">
        <div className="vlr-h">{logo(l as MkLocal, 36)}<div style={{ minWidth: 0 }}><b>¿Cómo salió tu pedido?</b><small className="ell">{l.n} · {new Date(porValorar.t).toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "short" })}</small></div>
          <button className="vlr-x" onClick={() => cerrarValorar(0)} aria-label="Ahora no"><Ic n="x" s={16} c="#A8A29E" /></button></div>
        <div className="vlr-s" role="radiogroup" aria-label="Estrellas">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} role="radio" aria-checked={vEst === n} aria-label={`${n} estrella${n > 1 ? "s" : ""}`} className={n <= vEst ? "on" : ""} onClick={() => setVEst(n)}>
              <svg width="30" height="30" viewBox="0 0 24 24"><path d="m12 2.8 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" /></svg>
            </button>
          ))}
          <span className="vlr-t">{txt}</span>
        </div>
        {vEst ? (
          <>
            <textarea value={vCom} onChange={(e) => setVCom(e.target.value)} maxLength={500} rows={2} placeholder={vEst >= 4 ? "¿Qué fue lo mejor? (opcional)" : "¿Qué pasó? (opcional)"} aria-label="Comentario" />
            <button className="btn" onClick={enviarValorar} disabled={vEnv}>{vEnv ? "Enviando…" : "Enviar"}</button>
          </>
        ) : <div className="vlr-n">Tu opinión arma la nota de QuieroComer de cada local.</div>}
      </div>
    );
  };
  const abrirWhere = () => { setMenu(false); setTmpMode(mode); setTmpPlace(place); setGeoErr(null); setModal({ k: "where" }); };

  // ── Piezas de UI ──
  const short = place.n;
  const mn = MODES.find((m) => m[0] === mode)!;
  const modoTxt = mode === "despacho" ? "Despacho a" : mode === "retiro" ? "Retiro cerca de" : "Ir a comer cerca de";
  // Celular: ícono del modo + «Despacho a / Providencia». Computador: pin + lugar + chip del modo.
  const locBtn = (c = "") => (
    <button type="button" className={`loc ${c}`} onClick={abrirWhere} aria-label={`${modoTxt} ${short}. Cambiar`}>
      <span className="lpin"><PinF /></span>
      <span className="lmi"><ModoIc n={mn[2]} c="#57534E" /></span>
      <span className="lt"><span className="la">{short}</span></span>
      <Ic n="chev" s={15} c="#A8A29E" w={2.4} /><span className="lsp" /><span className="lm"><ModoIc n={mn[2]} s={16} c="#57534E" />{mn[1]}</span>
    </button>
  );
  const locChip = (c = "") => (
    <button className={`chip lch ${c}`} onClick={abrirWhere} aria-label={`${modoTxt} ${short}. Cambiar`}>
      <ModoIc n={mn[2]} s={16} c="#A86E00" /><b>{short}</b><Ic n="chev" s={13} c="#A8A29E" w={2.4} />
    </button>
  );
  // Logo del local; si no tiene, la foto de su portada (un plato); si nada carga, unos cubiertos.
  const logo = (l: MkLocal, s = 40, cls = "logo", foto = true) => {
    const src = l.logo ? img(l.logo, 128) : foto && l.cover ? img(l.cover, 128) : "";
    const fb = <span className={cls + " lgi"} style={{ width: s, height: s, display: src ? "none" : undefined }}><Ic n="cub" s={Math.max(12, Math.round(s * 0.46))} w={2.2} /></span>;
    if (!src) return fb;
    return (
      <>
        <img className={cls + (l.logo ? "" : " lgf")} src={src} alt="" loading="lazy" onError={(e) => {
          const t = e.currentTarget;
          if (l.logo && foto && l.cover && !t.dataset.f) { t.dataset.f = "1"; t.classList.add("lgf"); t.src = img(l.cover, 128); return; }
          t.style.display = "none"; const n = t.nextElementSibling as HTMLElement | null; if (n) n.style.display = "";
        }} />
        {fb}
      </>
    );
  };
  const vegB = (d: MkPlato) => (d.dt === "VEGAN" ? <span className="veg"><Leaf />Vegano</span> : d.dt === "VEGETARIAN" ? <span className="veg"><Leaf />Vegetariano</span> : null);
  const estCorto = (l: MkLocal) => {
    const e0 = estadoTxt(l);
    if (!e0) return null;
    return l.open ? e0 : "Cerrado";
  };
  // Línea gris de las fichas: distancia y cuánto se demora (o «Cerrado» / «Sin despacho hoy»). Siempre dice algo útil.
  const lineaDc = (l: ReturnType<typeof loc>) => {
    const t = l.cli && mode !== "local" ? estCorto(l) || (mode === "retiro" ? (tiempo(l.tPick) ? `Listo en ${tiempo(l.tPick)}` : null) : tiempo(l.tDel)) : null;
    return [l.km != null ? kmTxt(l.km) : "", t || ""].filter(Boolean).join(" · ");
  };
  // Precio: si hay oferta, primero el precio normal tachado y al lado el de oferta (como Airbnb).
  const precio = (d: MkPlato) => <div className={`pr${d.op ? " of" : ""}`}>{d.op ? <s className="op">{$$(d.op)}</s> : null}<span>{$$(d.p)}</span></div>;
  const okb = () => <span className="okb"><Ic n="bag" s={12} c="#A86E00" w={2.4} />Pide online</span>;
  const stB = (id: string) => (mode !== "local" && loc(id).cli ? okb() : null);
  const pct = (d: MkPlato) => (d.op && d.op > d.p ? Math.round((1 - d.p / d.op) * 100) : 0);
  const meta = (id: string) => {
    const l = loc(id);
    const est = estadoTxt(l);
    const parts: React.ReactNode[] = [];
    // Estrellas propias de QuieroComer (encuesta a quienes pidieron aquí); no usamos Google.
    if (l.qv) parts.push(<span key="r" style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Star /><b>{l.qv[0].toFixed(1).replace(".", ",")}</b><span style={{ color: "#A8A29E" }}>({l.qv[1]})</span></span>);
    if (l.km != null) parts.push(<span key="k">{kmTxt(l.km)}</span>);
    if (est) parts.push(<span key="e" className="cer">{est}</span>);
    else if (l.cli && mode === "despacho" && tiempo(l.tDel)) parts.push(<span key="t">{tiempo(l.tDel)}</span>);
    else if (l.cli && mode === "retiro" && tiempo(l.tPick)) parts.push(<span key="t">Listo en {tiempo(l.tPick)}</span>);
    else if (!l.cli && l.com) parts.push(<span key="c">{l.com}</span>);
    const fe = !est ? feeTxt(l) : null;
    if (fe) parts.push(<span key="f" style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><Ic n="bike" s={13} />{fe}</span>);
    // El «·» va pegado a cada dato y el del comienzo de cada línea queda oculto: nunca queda un punto colgando al final.
    return <div className="meta"><span className="mt-in">{parts.map((p, i) => <span key={i} className="mt-i">{p}</span>)}</span></div>;
  };
  const stepper = (d: MkPlato, cls = "stp") => (
    <div className={cls} onClick={(e) => e.stopPropagation()}>
      <i onClick={() => dec(d)} role="button" aria-label="Quitar uno"><Ic n="minus" s={cls === "stp" ? 14 : 16} c={cls === "stp" ? "#A86E00" : "#57534E"} w={2.8} /></i><b>{qty(d)}</b><i onClick={() => inc(d)} role="button" aria-label="Agregar uno"><Ic n="plus" s={cls === "stp" ? 14 : 16} c={cls === "stp" ? "#A86E00" : "#fff"} w={2.8} /></i>
    </div>
  );
  // Nombre del plato; si es vegano o vegetariano, una hojita verde a la derecha (sin etiqueta sobre la foto, dueño dic 2026).
  const nombre = (d: MkPlato, onClick?: () => void) => {
    const h = <h4 onClick={onClick} style={onClick ? { cursor: "pointer" } : undefined}>{d.n}</h4>;
    const m = marcas(d);
    return m ? <div className="nv">{h}{m}</div> : h;
  };
  // Ficha de plato (dic 2026, QuieroComer + toque Airbnb): foto cuadrada grande sin marco, nombre y precio.
  // Sin el nombre del local: somos un buscador de platos; quién lo prepara se ve al entrar al plato.
  const dcard = (d: MkPlato, rk = 0, pub = true, en = "", sinLinea = false) => {
    const l = loc(d.l);
    // Ya en el carrito: el + se convierte ahí mismo en − 1 + (el + queda donde estaba y crece hacia la izquierda).
    const enQt = puedeAgregar(d.l) && !d.so && qty(d) > 0 && d.oq === 0;
    // El «+» va sobre la foto, abajo a la derecha, blanco (dueño, dic 2026, opción 2); con el plato en el carro, ahí mismo
    // queda el − 1 +. «Agotado» sigue junto al precio.
    let act: React.ReactNode = null, enFoto: React.ReactNode = null;
    if (puedeAgregar(d.l)) {
      if (d.so) act = <span className="scb">Agotado</span>;
      else enFoto = enQt ? stepper(d, "qf") : <div className="fadd" role="button" aria-label="Agregar" onClick={(e) => { e.stopPropagation(); inc(d); }}><Ic n="plus" s={20} c="#44403C" w={2.6} /></div>;
    }
    const pc = pct(d);
    // Si no se puede pedir, lo dice este texto gris (sin otra etiqueta al lado).
    const est = sinLinea ? null : (pub && l.cli && mode !== "local" && !puedeAgregar(d.l) && !estCorto(l) ? "No disponible" : null) || lineaDc(l);
    return (
      <div key={d.id} className="dc" onClick={() => verPlato(d)}>
        <div className="ph"><img src={img(d.im)} alt="" loading="lazy" />{rk ? <span className="rkp"><Fire s={12} />{rk === 1 ? "El más pedido" : `${rk}.º más pedido`}</span> : pc >= 5 ? <span className="dsc">-{pc}%</span> : null}{enFoto}</div>
        {nombre(d)}
        {en ? <span className="mpc"><Fire s={12} />Más pedido en {en}</span> : null}
        {est ? <div className="dst">{est}</div> : null}
        <div className="dcf">{precio(d)}{act}</div>
      </div>
    );
  };
  // Acciones de un local donde no se pide por QuieroComer (dueño, dic 2026, diseño B): una lista con a dónde lleva cada
  // opción. Pedir online (su web, Justo, Uber Eats…) si la tiene, Llamar si hay teléfono y Cómo llegar.
  const telVer = (t: string) => { const d = t.replace(/\D/g, ""); const m = d.match(/^(?:56)?(9)(\d{4})(\d{4})$/); return m ? `+56 ${m[1]} ${m[2]} ${m[3]}` : t; };
  const accLocal = (l: MkLocal & { km?: number | null }) => {
    const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
    const fila = (k: string, href: string, ic: string, t: string, sub: string, ext: boolean) => (
      <a key={k} className="lacc-r" href={href} {...(ext ? { target: "_blank", rel: "noopener noreferrer" } : {})} onClick={(e) => e.stopPropagation()}>
        <span className="lacc-ic"><Ic n={ic} s={17} /></span>
        <span className="lacc-t"><b>{t}</b>{sub ? <span className="ell">{sub}</span> : null}</span>
        <Ic n={ext ? "ne" : "right"} s={16} c="#C7C3BE" />
      </a>
    );
    const w = l.web;
    return (
      <div className="lacc">
        {w ? fila("w", w.u, w.pide ? "bag" : "ext", w.pide ? "Pedir online" : "Su página web", (w.por ? `En ${w.por} · ` : "") + host(w.u), true) : null}
        {l.tel ? fila("t", `tel:${l.tel}`, "tel", "Llamar", telVer(l.tel), false) : null}
        {fila("m", mapsUrl(l), "nav", "Cómo llegar", [l.dir, l.km != null ? kmTxt(l.km) : ""].filter(Boolean).join(" · "), true)}
      </div>
    );
  };
  const ritem = (d: MkPlato) => {
    const l = loc(d.l);
    let bt: React.ReactNode;
    if (puedeAgregar(d.l)) bt = d.so ? <span className="scb">Agotado</span> : qty(d) && d.oq === 0 ? stepper(d) : <button className="btn" onClick={() => inc(d)}><Ic n="plus" s={15} c="#fff" w={2.8} /> Agregar</button>;
    else if (mode === "local") bt = <a className="gh" href={mapsUrl(l)} target="_blank" rel="noopener noreferrer"><Ic n="nav" s={14} /> Cómo llegar</a>;
    else if (l.cli) { bt = <button className="gh" onClick={() => openLocal(l.id)}>Ver carta</button>; }
    else bt = <button className="gh" onClick={() => openLocal(l.id)}><Ic n="book" s={14} /> Ver carta</button>;
    const pc = pct(d);
    const top = res.top[d.id];
    // Línea gris: distancia y, si se puede pedir, el estado o el tiempo de entrega.
    const mt = lineaDc(l);
    return (
      <div key={d.id} className="ri">
        <div className="ph" onClick={() => verPlato(d)}><img src={img(d.im, 640)} alt="" loading="lazy" />{pc >= 5 ? <span className="dsc">-{pc}%</span> : null}{top ? <span className={`rkp${pc >= 5 ? " b" : ""}`}><Fire s={12} />Más pedido en {top}</span> : null}</div>
        <div className="i">
          {nombre(d, () => verPlato(d))}
          {d.ds ? <div className="ds">{d.ds}</div> : null}
          {mt ? <div className="mtl">{mt}</div> : null}
          <div className="bt">{precio(d)}{bt}</div>
        </div>
      </div>
    );
  };
  const mapsUrl = (l: MkLocal) => l.lat != null && l.lng != null ? `https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(l.n + " " + (l.dir || l.com || "Santiago"))}`;
  // Primero los que reciben pedidos; después, con un separador suave, el resto (para ir al local).
  function split<T>(items: T[], isCli: (x: T) => boolean, render: (x: T) => React.ReactNode) {
    if (mode === "local") return items.map(render);
    const a = items.filter(isCli), b = items.filter((x) => !isCli(x));
    return [...a.map(render), a.length && b.length ? <div className="divi2" key="dv"><span>Más lugares para ir al local</span></div> : null, ...b.map(render)];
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
            <div key={l.id} className={`pin${on ? " sel" : ""}${mini && !on ? " mini" : ""}${solo || off ? " solo" : mode !== "local" ? " po" : ""}${solo && !on ? " sl" : ""}`} style={{ left: `${pp[i].x}%`, top: `${pp[i].y}%` }}
              onClick={(e) => { e.stopPropagation(); setSel(l.id); if (prev) go("", "mapa"); }}>
              {logo(l, 24)}{mini && !on ? null : on ? (solo || off ? l.n.split(" ").slice(0, 2).join(" ") : `${l.n.split(" ")[0]} · ${$$(minP(l.id))}`) : solo ? null : off ? "Cerrado" : $$(minP(l.id))}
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
  const unoPorLocal = (ds: MkPlato[], n = 12) => variado(ds, 1, n);
  // Sin repetir el mismo plato (las sucursales de una marca tienen la misma carta) y con tope por local.
  function variado(ds: MkPlato[], porLocal: number, n = 12) {
    const nl = new Map<string, number>(), nombres = new Set<string>(); const out: MkPlato[] = [];
    for (const d of ds) {
      const k = norm(d.n);
      if ((nl.get(d.l) || 0) >= porLocal || nombres.has(k)) continue;
      nl.set(d.l, (nl.get(d.l) || 0) + 1); nombres.add(k); out.push(d);
      if (out.length >= n) break;
    }
    return out;
  }
  const byOrder = (ds: MkPlato[]) => [...ds].sort((a, b) => (canOrder(a.l) ? 0 : loc(a.l).cli ? 1 : 2) - (canOrder(b.l) ? 0 : loc(b.l).cli ? 1 : 2) || (loc(a.l).km ?? 99) - (loc(b.l).km ?? 99));
  const cerca = (d: MkPlato) => (loc(d.l).km ?? 0) < 40;
  // Local destacado de la portada: por ahora se elige solo (cerca, recibe pedidos, con fotos y lo que más se pide),
  // rotando cada día entre los 3 mejores. Más adelante será un espacio pagado.
  const destacado = useMemo(() => {
    const pop = data.pop || {};
    const por = new Map<string, MkPlato[]>();
    for (const d of data.platos) if (d.im && !d.so) { const a = por.get(d.l) || []; a.push(d); por.set(d.l, a); }
    const cands = [...por.entries()].map(([id, ds]) => ({ l: loc(id), ds })).filter(({ l, ds }) => l && l.cli && (l.km ?? 0) <= 25 && ds.length >= 4)
      .map(({ l, ds }) => ({ l, ds, sc: (l.open ? 6 : 0) + ds.reduce((t, d) => t + Math.min(pop[d.id] || 0, 10), 0) * 0.3 + Math.min(ds.length, 20) * 0.2 + (l.qv ? l.qv[0] : 0) - Math.min(l.km ?? 10, 10) * 0.2 }))
      .sort((a, b) => b.sc - a.sc).slice(0, 3);
    if (!cands.length) return null;
    const c = cands[Math.floor(Date.now() / 864e5) % cands.length];
    const ds = [...c.ds].sort((a, b) => Number(b.hero) - Number(a.hero) || (pop[b.id] || 0) - (pop[a.id] || 0)).slice(0, 10);
    return { l: c.l, ds, n: data.platos.filter((d) => d.l === c.l!.id && !d.so).length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.platos, data.pop, L]);
  const [hist, setHist] = useState<string[]>([]);
  const [nFeed, setNFeed] = useState(20);
  const [cols, setCols] = useState(0);
  const feedEnd = useRef<HTMLDivElement | null>(null);
  const feedY = useRef(0);
  // «Volver arriba»: aparece cuando ya bajaste harto en el muro.
  const [subir, setSubir] = useState(false);
  const [mapaF, setMapaF] = useState(false); // botón flotante «Ver mapa» (después de las ideas)
  const [topSc, setTopSc] = useState(false); // la barra de arriba muestra su línea solo al bajar
  const [topPg, setTopPg] = useState(false); // ya solo queda pegado el buscador (se fue el saludo)
  useEffect(() => {
    if (view !== "inicio") { setSubir(false); setMapaF(false); setTopSc(false); setTopPg(false); return; }
    let raf = 0;
    const f = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
      const el = document.getElementById("mk-feed"); setSubir(!!el && el.getBoundingClientRect().top < -innerHeight * 0.6);
      const id = document.getElementById("mk-ideas"); setMapaF(!!id && id.getBoundingClientRect().bottom < 80); setTopSc(scrollY > 8);
      const th = document.querySelector(".top.hi"); setTopPg(!!th && th.getBoundingClientRect().top < -60);
    }); };
    addEventListener("scroll", f, { passive: true }); f();
    return () => { removeEventListener("scroll", f); cancelAnimationFrame(raf); };
  }, [view]);
  useEffect(() => {
    const f = () => setCols(innerWidth >= 980 ? 4 : innerWidth >= 760 ? 3 : 2);
    f(); addEventListener("resize", f);
    return () => removeEventListener("resize", f);
  }, []);
  useEffect(() => { setHist(leer<string[]>("qc-demo-hist", [])); }, [view]);
  const porId = useMemo(() => new Map(data.platos.map((d) => [d.id, d])), [data.platos]);
  // A qué antojo pertenece cada plato (sushi, pizza…), para encontrar platos parecidos.
  const antIdx = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of data.platos) { const t = norm(d.n + " " + d.cat); m.set(d.id, ANTOJOS.findIndex(([, , re]) => re.test(t))); }
    return m;
  }, [data.platos]);
  const esAnt = (w: string) => ANTOJOS.findIndex(([, k]) => norm(k).replace(/s$/, "") === w.replace(/s$/, ""));
  // ── «Mis gustos» en el orden (dueño, dic 2026) ──
  // Cada plato suma o resta según lo que la persona contó en el cuestionario: las comidas que eligió (por tipo de
  // antojo o por las etiquetas de la IA, p. ej. cocina peruana o india), lo dulce, lo picante y si es vegetariana o
  // vegana (lo que no come baja harto, pero no desaparece: para eso están los filtros). Se usa en «Para ti», en el muro,
  // en «¿Qué se te antoja?» y en las secciones personales.
  const tgs = useMemo(() => { const m = new Map<string, string[]>(); for (const d of data.platos) if (d.tg) m.set(d.id, norm(d.tg).split("|")); return m; }, [data.platos]);
  // ── Lo dulce y lo picante se aprenden con el uso (dueño, dic 2026: ya no se preguntan) ──
  // Se miran los últimos platos que abrió (1), agregó al carrito (2) y pidió (3). Si con al menos 8 puntos de uso lo
  // dulce (o lo picante) aparece bastante más que en la carta general, sube a «mucho»; si con 15 o más casi no aparece,
  // baja a «poco». Con menos uso queda lo que estaba guardado. Se guarda en su perfil (navegador y cuenta).
  const aprendido = useMemo(() => {
    const ws = new Map<string, number>();
    abiertos.slice(0, 40).forEach((x) => ws.set(x.id, (ws.get(x.id) || 0) + 1));
    gusto.slice(0, 30).forEach((id) => ws.set(id, (ws.get(id) || 0) + 2));
    pedidos.slice(0, 10).forEach((p) => p.it.forEach((x) => ws.set(x.id, (ws.get(x.id) || 0) + 3)));
    let n = 0, nd = 0, np = 0;
    for (const [id, w] of ws) {
      const d = porId.get(id); if (!d) continue;
      n += w; if ((tgs.get(d.id) || []).includes("dulce") || antIdx.get(d.id) === 9) nd += w; if (esPicante(d)) np += w;
    }
    if (n < 8) return null;
    const base = data.platos.filter((d) => d.im), bd = Math.max(0.02, base.filter((d) => (tgs.get(d.id) || []).includes("dulce") || antIdx.get(d.id) === 9).length / (base.length || 1)), bp = Math.max(0.02, base.filter(esPicante).length / (base.length || 1));
    const nivel = (r: number, b: number): Nivel => (r / n >= b * 1.8 ? 2 : n >= 15 && r / n <= b * 0.35 ? 0 : 1);
    return { dulce: nivel(nd, bd), picante: nivel(np, bp) };
  }, [abiertos, gusto, pedidos, porId, tgs, antIdx, data.platos]);
  const perfilEf = useMemo<Gustos | null>(() => (perfil ? (aprendido ? { ...perfil, ...aprendido } : perfil) : null), [perfil, aprendido]);
  useEffect(() => {
    if (!perfil || !aprendido || (perfil.dulce === aprendido.dulce && perfil.picante === aprendido.picante)) return;
    const g = { ...perfil, ...aprendido, t: Date.now() };
    setPerfil(g); guardar("qc-demo-perfil", g);
    if (cta) subirGustos(g);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aprendido]);
  const ajusteG = useMemo(() => {
    const g = perfilEf;
    if (!g) return null;
    const ants = new Set(g.tipos.map((k) => ANTOJOS.findIndex(([, kk]) => kk === k)).filter((i) => i >= 0));
    const palabras = g.tipos.map((k) => norm(k.startsWith("c:") ? k.slice(2) : k));
    return (d: MkPlato) => {
      const tg = tgs.get(d.id) || [];
      const a = antIdx.get(d.id) ?? -1;
      let x = ants.has(a) || palabras.some((w) => tg.includes(w)) ? 2.4 : 0;
      const pic = tg.includes("picante") || PICANTE_RE.test(norm(d.n + " " + d.ds));
      const dul = tg.includes("dulce") || a === 9;
      const vegan = d.dt === "VEGAN" || tg.includes("vegano"), vege = vegan || d.dt === "VEGETARIAN" || tg.includes("vegetariano");
      if (g.dieta === "vegano") x += vegan ? 1.4 : -3;
      else if (g.dieta === "vegetariano") x += vege ? 1 : -2.2;
      if (pic) x += g.picante === 0 ? -2.2 : g.picante === 2 ? 1.3 : 0;
      if (dul) x += g.dulce === 0 ? -2.6 : g.dulce === 2 ? 1.3 : 0;
      // Celíaco: lo sin gluten sube; lo que casi siempre lleva gluten (masas, pan, apanados) baja harto.
      if (g.sg) x += esSinGluten(d) ? 2 : CON_GLUTEN.test(norm(d.n + " " + d.cat)) ? -2.6 : 0;
      return x;
    };
  }, [perfilEf, tgs, antIdx]);
  // Señales de esta persona: lo que pidió (pesa más, y lo más reciente más) y lo que agregó al carrito.
  const senal = useMemo(() => {
    const m = new Map<string, number>();
    pedidos.forEach((p, i) => { for (const x of p.it) m.set(x.id, (m.get(x.id) || 0) + Math.max(1, 4 - i * 0.5)); });
    gusto.forEach((id, i) => m.set(id, (m.get(id) || 0) + Math.max(0.5, 2 - i * 0.1)));
    return m;
  }, [pedidos, gusto]);

  // ── «¿Qué se te antoja?» que aprende (dueño, dic 2026) ──
  // Cada antojo tiene varias fotos candidatas (platos reales). Cada visita elige una con muestreo de Thompson según las
  // vistas y clics de todos (data.fotos): la foto con más clics por vista sale más, las otras siguen apareciendo para
  // seguir aprendiendo. El orden mezcla el gusto de esta persona (lo que pidió, agregó, buscó y los antojos que tocó),
  // los clics de todos y lo más pedido. En el servidor (y al hidratar) se arma lo mismo para todos; la mezcla de cada
  // visita se aplica apenas carga la página. Se mide en /admin/experimento.
  const [semilla, setSemilla] = useState(0);
  const [antToques, setAntToques] = useState<Record<string, number>>({});
  useEffect(() => { setSemilla(((Math.random() * 2147483646) | 0) + 1); setAntToques(leer<Record<string, number>>("qc-demo-ant", {})); }, []);
  const antojos = useMemo(() => {
    const pop = data.pop || {}, fotos = data.fotos || {};
    let st = semilla; // números al azar repetibles con la semilla de esta visita
    const rnd = () => { st = (st * 48271) % 2147483647; return st / 2147483647; };
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
    const gamma = (k: number): number => { // Marsaglia y Tsang
      if (k < 1) return gamma(k + 1) * Math.pow(rnd() || 1e-9, 1 / k);
      const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
      for (;;) { const x = gauss(), v = Math.pow(1 + c * x, 3); if (v > 0 && Math.log(rnd() || 1e-9) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v; }
    };
    const beta = (al: number, be: number) => { const x = gamma(al); return x / (x + gamma(be)); };
    // Gusto de esta persona por cada antojo.
    const ga = new Map<string, number>();
    for (const [id, w] of senal) { const i = antIdx.get(id) ?? -1; if (i >= 0) ga.set(ANTOJOS[i][1], (ga.get(ANTOJOS[i][1]) || 0) + w); }
    hist.slice(0, 4).forEach((w, i) => { const x = esAnt(w); if (x >= 0) ga.set(ANTOJOS[x][1], (ga.get(ANTOJOS[x][1]) || 0) + 2.5 - i * 0.4); });
    for (const [k, n] of Object.entries(antToques)) ga.set(k, (ga.get(k) || 0) + Math.min(n, 5) * 0.8);
    for (const k of perfil?.tipos || []) ga.set(k, (ga.get(k) || 0) + 3);
    const usadas = new Set<string>(); // cada antojo con su propia foto (un mismo combo puede calzar en dos)
    const lista = ANTOJOS.map(([n, k, re], i) => {
      const ds = data.platos.filter((d) => re.test(norm(d.n + " " + d.cat)));
      const base = (d: MkPlato) => (loc(d.l).cli ? 3 : 0) + Math.min(pop[d.id] || 0, 10) * 0.5 + (d.hero ? 1 : 0);
      const vistas = new Set<string>();
      const cands = ds.filter((d) => d.im && !vistas.has(d.im) && (vistas.add(d.im), true)).sort((x, y) => base(y) - base(x)).slice(0, 6);
      let pic: MkPlato | undefined, mejor = -1;
      for (const d of cands) {
        if (usadas.has(d.im)) continue;
        const [v, c] = fotos[k + "|" + d.id] || [0, 0];
        const al = 1 + c + base(d) * 0.15, be = 12 + Math.max(0, v - c);
        const x = semilla ? beta(al, be) : al / (al + be);
        if (x > mejor) { mejor = x; pic = d; }
      }
      pic = pic || ds.find((d) => !usadas.has(d.im)) || ds[0];
      if (pic) usadas.add(pic.im);
      let tv = 0, tc = 0, tp = 0;
      for (const d of ds) { const f = fotos[k + "|" + d.id]; if (f) { tv += f[0]; tc += f[1]; } tp += pop[d.id] || 0; }
      const punt = semilla ? (ga.get(k) || 0) * 3 + ((tc + 1) / (tv + 12)) * 25 + Math.log1p(tp) * 0.6 + rnd() * 0.9 : -i;
      return { n, k, c: ds.length, im: pic?.im, p: pic?.id || "", punt };
    }).filter((a) => a.c >= 2 && a.im);
    return semilla ? lista.sort((x, y) => y.punt - x.punt) : lista;
  },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [data.platos, data.pop, data.fotos, semilla, senal, hist, antToques, perfil]);
  // Vistas (una por foto cuando se ve en pantalla, máx. una cada 30 min) y clics, en lotes.
  const antCola = useRef<{ a: string; p: string; t: "v" | "c" }[]>([]);
  const antTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const antEnviar = useCallback((e: { a: string; p: string; t: "v" | "c" }) => {
    antCola.current.push(e);
    if (antTimer.current) clearTimeout(antTimer.current);
    antTimer.current = setTimeout(() => {
      const ev = antCola.current.splice(0, 60); if (!ev.length) return;
      try { fetch("/api/public/antojos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ev }), keepalive: true }).catch(() => {}); } catch { /* nada */ }
    }, e.t === "c" ? 0 : 1500);
  }, []);
  const antVistos = useRef(new Set<string>());
  const antRef = useCallback((el: HTMLButtonElement | null) => {
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((xs) => {
      for (const x of xs) {
        if (!x.isIntersecting) continue;
        io.disconnect();
        const a = el.dataset.a || "", p = el.dataset.p || "", key = a + "|" + p;
        if (!a || !p || antVistos.current.has(key)) return;
        antVistos.current.add(key);
        const m = leer<Record<string, number>>("qc-demo-antv", {}), ahora = Date.now();
        if (m[key] && ahora - m[key] < 30 * 60 * 1000) return;
        for (const k of Object.keys(m)) if (ahora - m[k] > 30 * 60 * 1000) delete m[k];
        m[key] = ahora; guardar("qc-demo-antv", m);
        antEnviar({ a, p, t: "v" });
      }
    }, { threshold: 0.6 });
    io.observe(el);
  }, [antEnviar]);
  const antClic = (a: { k: string; p: string }) => {
    if (a.p) antEnviar({ a: a.k, p: a.p, t: "c" });
    const m = { ...leer<Record<string, number>>("qc-demo-ant", {}) }; m[a.k] = (m[a.k] || 0) + 1; guardar("qc-demo-ant", m);
  };

  const secciones = useMemo(() => {
    const pop = data.pop || {};
    // Volver a pedir: lo que pidió antes, lo más reciente primero.
    const volver: MkPlato[] = [];
    { const vis = new Set<string>(); for (const p of pedidos) for (const x of p.it) { const d = porId.get(x.id); if (d && !vis.has(d.id)) { vis.add(d.id); volver.push(d); } } }
    // Lo más pedido: pedidos reales de la tienda online (máx. 2 por local para que haya variedad).
    const masPedido = variado(data.platos.filter((d) => (pop[d.id] || 0) >= 2 && cerca(d)).sort((a, b) => (pop[b.id] || 0) - (pop[a.id] || 0) || (loc(a.l).km ?? 99) - (loc(b.l).km ?? 99)), 2, 12);
    // Para ti: platos parecidos a lo que pidió, agregó o buscó. Sin señales, lo mejor cerca.
    const ga = new Map<number, number>(), gc = new Map<string, number>();
    for (const [id, w] of senal) {
      const d = porId.get(id); if (!d) continue;
      const a = antIdx.get(id) ?? -1; if (a >= 0) ga.set(a, (ga.get(a) || 0) + w);
      const c = norm(d.cat); if (c) gc.set(c, (gc.get(c) || 0) + w * 0.6);
    }
    const hw = hist.slice(0, 4);
    hw.forEach((w, i) => { const a = esAnt(w); if (a >= 0) ga.set(a, (ga.get(a) || 0) + 2.5 - i * 0.4); });
    const palabras = hw.filter((w) => esAnt(w) < 0 && w.length >= 3 && !/[\d$]/.test(w) && !/^(ofertas?|vegan[oa]s?|vegetarian[oa]s?)$/.test(w));
    const usados = new Set(volver.map((d) => d.id));
    const puntos = (d: MkPlato) => Math.min(pop[d.id] || 0, 10) * 0.5 + (d.hero ? 1.5 : 0) + (canOrder(d.l) ? 3 : 0) - Math.min(loc(d.l).km ?? 20, 20) * 0.15;
    const afin = (d: MkPlato) => {
      let x = (ga.get(antIdx.get(d.id) ?? -1) || 0) * 2 + (gc.get(norm(d.cat)) || 0);
      if (palabras.length) { const t = norm(d.n + " " + d.cat); for (const w of palabras) if (t.includes(w)) x += 3; }
      if (ajusteG) x += ajusteG(d) * 1.2;
      return x;
    };
    const cand = data.platos.filter((d) => !senal.has(d.id) && !usados.has(d.id) && !d.so && cerca(d));
    let personal = ga.size > 0 || gc.size > 0 || palabras.length > 0 || !!ajusteG;
    let paraTi: MkPlato[] = [];
    if (personal) paraTi = unoPorLocal(cand.map((d) => [d, afin(d)] as const).filter(([, a]) => a > 0).sort((a, b) => b[1] + puntos(b[0]) * 0.3 - (a[1] + puntos(a[0]) * 0.3)).map(([d]) => d));
    if (paraTi.length < 4) {
      personal = false;
      const sinMas = new Set(masPedido.map((d) => d.id));
      paraTi = unoPorLocal(cand.filter((d) => !sinMas.has(d.id) && (loc(d.l).km ?? 99) < 15).sort((a, b) => puntos(b) - puntos(a)));
    }
    const baratos = unoPorLocal(byOrder(data.platos.filter((d) => d.p < 9000 && d.p >= 1500 && cerca(d) && !/bebida|jugo|agua|gaseosa|cerveza|vino/.test(norm(d.cat + " " + d.n)))));
    const dulces = unoPorLocal(byOrder(data.platos.filter((d) => cerca(d) && ANTOJOS[9][2].test(norm(d.n + " " + d.cat)))));
    const ofertas = unoPorLocal(byOrder(data.platos.filter((d) => d.op && loc(d.l).cli && cerca(d))));
    // Lo que ya está en las secciones de arriba no se repite en el muro.
    const arriba = new Set([...volver.slice(0, 12), ...masPedido, ...ofertas, ...dulces].map((d) => norm(d.n)));
    return { volver: volver.slice(0, 12), masPedido, paraTi, personal, baratos, dulces, ofertas, arriba };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, L, mode, porId, antIdx, senal, pedidos, hist, ajusteG]);
  const ofertas = secciones.ofertas;

  // ── Portada centrada en el antojo (dic 2026) ──
  const [momento, setMomento] = useState<Momento>(() => momentoDe(data.generado));
  // Orden de las secciones de la hora: «Algo dulce» no sale con lo dulce en «poco» y sube al segundo lugar con «mucho».
  const ordenSec = (() => {
    const o = MOMENTO[momento].sec.filter((k) => !(k === "dulce" && perfilEf?.dulce === 0));
    return perfilEf?.dulce === 2 && o.includes("dulce") ? [...o.filter((k) => k === "mas"), "dulce", ...o.filter((k) => k !== "mas" && k !== "dulce")] : o;
  })();
  useEffect(() => {
    const act = () => { const m = momentoDe(new Date().toISOString()); setMomento((x) => (x === m ? x : m)); };
    act();
    const t = setInterval(act, 5 * 60_000);
    return () => clearInterval(t);
  }, []);
  const [ronda, setRonda] = useState(0);
  const [hf, setHf] = useState<{ max: number; dt: "" | "VEGAN" | "VEG" }>({ max: 0, dt: "" });
  const nFil = (hf.max ? 1 : 0) + (hf.dt ? 1 : 0);
  // Sin pestañas en la portada: el modo (despacho, retiro, ir al local) se elige en el selector de ubicación.
  // Despacho muestra todo; Retiro muestra solo lo que se puede pedir para retirar.
  const soloPedir = mode === "retiro";
  // Cuenta del cliente y favoritos. Sin la cookie de sesión no se pide nada al servidor (no frena la página).
  // Los favoritos piden sesión: sin cuenta, el corazón abre «Guarda tus favoritos».
  const [cta, setCta] = useState<Cuenta | null>(null);
  const [favs, setFavs] = useState<string[]>([]);
  const [favT, setFavT] = useState<{ d: MkPlato; on: boolean; k: number } | null>(null);
  const [nomEd, setNomEd] = useState<string | null>(null);
  const cargarFavs = useCallback(async () => {
    const j = await fetch("/api/qr/favorites").then((r) => (r.ok ? r.json() : null)).catch(() => null) as { dishIds?: unknown[] } | null;
    if (j?.dishIds) setFavs(j.dishIds.filter((x): x is string => typeof x === "string").slice(0, 200));
  }, []);
  useEffect(() => {
    if (!/(?:^|;\s*)qr_user_id=/.test(document.cookie)) return;
    fetch("/api/qr/user/me").then((r) => (r.ok ? r.json() : null)).then((j: { user?: Cuenta | null } | null) => {
      if (j?.user?.email) { setCta({ name: j.user.name ?? null, email: j.user.email }); cargarFavs(); }
    }).catch(() => {});
  }, [cargarFavs]);
  useEffect(() => { if (!favT) return; const t = setTimeout(() => setFavT(null), 4200); return () => clearTimeout(t); }, [favT]);
  const marcarFav = async (d: MkPlato, on: boolean) => {
    setFavs((f) => (on ? [d.id, ...f.filter((x) => x !== d.id)] : f.filter((x) => x !== d.id)));
    setFavT({ d, on, k: Date.now() });
    const r = await fetch(on ? "/api/qr/favorites" : `/api/qr/favorites?dishId=${encodeURIComponent(d.id)}`, on
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dishId: d.id, restaurantId: d.l }) }
      : { method: "DELETE" }).catch(() => null);
    if (!r || !r.ok) {
      setFavs((f) => (on ? f.filter((x) => x !== d.id) : [d.id, ...f.filter((x) => x !== d.id)]));
      setFavT(null); setToast("No pudimos guardar el cambio. Inténtalo de nuevo.");
    }
  };
  const togFav = (d: MkPlato) => { if (!cta) { setModal({ k: "login", d }); return; } marcarFav(d, !favs.includes(d.id)); };
  // Al entrar: el plato que tocó queda guardado y los favoritos que habían quedado solo en este navegador pasan a la cuenta.
  const entro = async (u: Cuenta, d?: MkPlato) => {
    setCta(u); setModal(null);
    const viejos = leer<string[]>("qc-demo-fav", []).filter((x) => typeof x === "string").slice(0, 40);
    const subir = [...(d ? [d.id] : []), ...viejos.filter((x) => x !== d?.id)];
    await Promise.all(subir.map((id) => {
      const x = porId.get(id);
      return x ? fetch("/api/qr/favorites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dishId: x.id, restaurantId: x.l }) }).catch(() => null) : null;
    }));
    if (viejos.length) guardar("qc-demo-fav", []);
    await cargarFavs();
    if (d) setFavT({ d, on: true, k: Date.now() }); else setToast(`Listo, entraste como ${u.email}.`);
  };
  const salir = async () => {
    await fetch("/api/qr/user/logout", { method: "DELETE" }).catch(() => null);
    setCta(null); setFavs([]); setFavT(null); setNomEd(null); setModal(null); setToast("Cerraste sesión.");
  };
  const guardarNom = async () => {
    const n = (nomEd || "").trim().slice(0, 60);
    const r = await fetch("/api/qr/user/update", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: n || null }) }).catch(() => null);
    if (!r || !r.ok) { setToast("No pudimos guardar tu nombre. Inténtalo de nuevo."); return; }
    setCta((c) => (c ? { ...c, name: n || null } : c)); setNomEd(null);
  };
  const favBtn = (d: MkPlato) => {
    const on = favs.includes(d.id), pop = on && favT?.on && favT.d.id === d.id;
    return (
      <button type="button" className={`fav${on ? " on" : ""}${pop ? " pop" : ""}`} aria-label={on ? "Quitar de favoritos" : "Guardar en favoritos"} aria-pressed={on} onClick={(e) => { e.stopPropagation(); togFav(d); }}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill={on ? "#FEAC01" : "none"} stroke={on ? "#FEAC01" : "#44403C"} strokeWidth="2" strokeLinejoin="round" /></svg>
      </button>
    );
  };
  // «Mis gustos»: con sesión se guardan también en su cuenta. Al entrar, gana lo más nuevo (lo del navegador sube a la
  // cuenta, o lo de la cuenta baja a este navegador).
  const subirGustos = (g: Gustos) => fetch("/api/qr/user/gustos", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(g) }).catch(() => null);
  const ctaMail = cta?.email || "";
  useEffect(() => {
    if (!ctaMail) return;
    fetch("/api/qr/user/gustos").then((r) => (r.ok ? r.json() : null)).then((j: { gustos?: unknown } | null) => {
      const srv = j?.gustos ? limpiarGustos(j.gustos) : null, aqui = perfilRef.current;
      if (srv && (!aqui || srv.t > aqui.t)) { setPerfil(srv); guardar("qc-demo-perfil", srv); }
      else if (aqui && (!srv || aqui.t > srv.t)) subirGustos(aqui);
    }).catch(() => {});
  }, [ctaMail]);
  const guardarGustos = (g: Gustos) => {
    const ops = opcionesGusto(), mias = ops.filter((o) => g.tipos.includes(o.k)).map((o) => o.im);
    const ims = [...mias, ...ops.map((o) => o.im).filter((u) => !mias.includes(u))].slice(0, 4);
    // El muro se arma de nuevo entero con los gustos nuevos (no deja fijo lo que ya se había visto).
    muroMax.current = -1;
    setPerfil(g); guardar("qc-demo-perfil", g); setModal(null);
    if (cta) subirGustos(g);
    setToast(null); setGusT(0); setPila([]); setView("inicio");
    window.scrollTo(0, 0);
    setArmando(ims);
  };
  // Opciones del cuestionario: las comidas de «¿Qué se te antoja?» (con su foto real) y las cocinas que la IA encontró
  // en al menos 3 platos con foto (peruana, venezolana, india…).
  const opcionesGusto = (): OpcionGusto[] => {
    const out: OpcionGusto[] = [...antojos].filter((a) => a.im).sort((a, b) => ANTOJOS.findIndex(([, k]) => k === a.k) - ANTOJOS.findIndex(([, k]) => k === b.k)).map((a) => ({ k: a.k, n: a.n, im: img(a.im, 384) }));
    const usadas = new Set(out.map((o) => o.im)), pop = data.pop || {};
    for (const [w, n] of COCINAS) {
      const ds = data.platos.filter((d) => d.im && (tgs.get(d.id) || []).includes(norm(w)));
      if (ds.length < 3) continue;
      const d = ds.sort((a, b) => (pop[b.id] || 0) - (pop[a.id] || 0)).find((x) => !usadas.has(img(x.im, 384)));
      if (!d) continue;
      const im = img(d.im, 384);
      usadas.add(im); out.push({ k: "c:" + w, n, im });
    }
    return out.slice(0, 18);
  };
  const abrirGustos = () => { setMenu(false); setModal({ k: "gustos" }); };
  // Botón de cuenta del encabezado: sin sesión abre «Entra a QuieroComer»; con sesión muestra la inicial y abre «Tu cuenta».
  const usrBtn = (cls: string, tab?: number) => (
    <button type="button" className={`av ${cls}${cta ? " avc" : ""}`} onClick={() => setModal({ k: cta ? "cuenta" : "login" })} aria-label={cta ? "Tu cuenta" : "Entrar"} tabIndex={tab}>
      {cta ? <span className="avi">{((cta.name || cta.email).trim()[0] || "?").toUpperCase()}</span> : <Ic n="user" s={18} c="#78716C" />}
    </button>
  );
  // Fotos que no cargan: ese plato (o local) sale de «Ideas» y de «Lugares» y su lugar lo toma otro.
  const [fotoMala, setFotoMala] = useState<string[]>([]);
  const marcarMala = (id: string) => setFotoMala((x) => (x.includes(id) ? x : [...x, id]));
  const tipoDe = (d: MkPlato) => { const a = antIdx.get(d.id) ?? -1; return a >= 0 ? "a" + a : "c" + norm(d.cat); };
  // «Ideas para…»: rondas de 4 platos, cada una con 4 tipos de comida distintos y 4 marcas distintas, sin repetir platos
  // entre rondas. Prioriza lo que calza con la hora, abierto, cerca, buenas fotos y el gusto de la persona.
  const ideas = useMemo(() => {
    const M = MOMENTO[momento];
    const idx = (k: string) => ANTOJOS.findIndex(([, kk]) => kk === k);
    const si = new Set(M.si.map(idx)), no = new Set(M.no.map(idx));
    // Con lo dulce en «poco» los postres no calzan con la hora; en «mucho», siempre calzan.
    if (perfilEf?.dulce === 0) { si.delete(idx("postre")); no.add(idx("postre")); }
    else if (perfilEf?.dulce === 2) { no.delete(idx("postre")); si.add(idx("postre")); }
    const pop = data.pop || {};
    const ga = new Map<number, number>();
    for (const [id, w] of senal) { const a = antIdx.get(id) ?? -1; if (a >= 0) ga.set(a, (ga.get(a) || 0) + w); }
    const dia = Math.floor(new Date(data.generado).getTime() / 864e5);
    const R = azar(dia * 7 + Object.keys(MOMENTO).indexOf(momento) + 1);
    // Una misma foto usada en varios platos del local suele ser su logo o un afiche, no el plato: no va en «Ideas».
    const usos = new Map<string, number>();
    for (const d of data.platos) if (d.im) usos.set(d.im, (usos.get(d.im) || 0) + 1);
    const base = data.platos.filter((d) => {
      const l = loc(d.l);
      // Con Despacho o Retiro la distancia la decide el local (sus zonas); para el resto, hasta 8 km.
      if (!d.im || d.so || d.p < 3000 || !l.open || (l.km ?? 99) > (soloPedir ? 20 : 8) || (usos.get(d.im) || 0) > 1 || d.im === l.logo || d.im === l.cover) return false;
      if (NO_IDEA.test(norm(d.cat + " " + d.n))) return false;
      if (hf.max && d.p > hf.max) return false;
      if (hf.dt === "VEGAN" && d.dt !== "VEGAN") return false;
      if (hf.dt === "VEG" && d.dt !== "VEGAN" && d.dt !== "VEGETARIAN") return false;
      if (soloPedir && !canOrder(d.l)) return false;
      return true;
    });
    const calce = (d: MkPlato) => {
      const t = enMomento(d, momento);
      if (t !== null) return t ? 2 : 0;
      const a = antIdx.get(d.id) ?? -1; if ((M.re && M.re.test(norm(d.n + " " + d.cat))) || si.has(a)) return 2; return no.has(a) ? 0 : 1;
    };
    const conCalce = base.map((d) => [d, calce(d)] as const);
    const calzan = conCalce.filter(([, c]) => c === 2).length >= 8;
    const titulo = calzan ? M.t : "Ideas para hoy";
    const minimo = calzan && M.estricto ? 2 : 1;
    const puntos = (d: MkPlato, c: number) => c * 1.6 + Math.min(pop[d.id] || 0, 20) * 0.05 + (d.hero ? 0.6 : 0) + (canOrder(d.l) ? 0.8 : 0) + (d.op ? 0.3 : 0)
      - Math.min(loc(d.l).km ?? 8, 8) * 0.18 - (AFICHE.test(norm(d.n)) ? 1.2 : 0) + Math.min(2, (ga.get(antIdx.get(d.id) ?? -1) || 0) * 0.5) + (ajusteG ? ajusteG(d) * 0.9 : 0) + R.rnd() * 1.6;
    let resto = conCalce.filter(([, c]) => c >= minimo).map(([d, c]) => [d, puntos(d, c)] as const).sort((a, b) => b[1] - a[1]).map(([d]) => d);
    const rondas: MkPlato[][] = [], nombres = new Set<string>();
    // Locales que reciben pedidos hay pocos: con Despacho o Retiro se permiten 2 platos del mismo local por ronda.
    const porMarca = soloPedir ? 2 : 1;
    while (rondas.length < 12) {
      const r: MkPlato[] = [], ts = new Set<string>(), ms = new Map<string, number>();
      for (const d of resto) {
        if (r.length >= 4) break;
        const mk = marca(loc(d.l).n);
        if (nombres.has(norm(d.n)) || ts.has(tipoDe(d)) || (ms.get(mk) || 0) >= porMarca) continue;
        r.push(d); ts.add(tipoDe(d)); ms.set(mk, (ms.get(mk) || 0) + 1);
      }
      if (r.length < 4) { if (!rondas.length && r.length) rondas.push(r); break; }
      const ids = new Set(r.map((d) => d.id));
      r.forEach((d) => nombres.add(norm(d.n)));
      resto = resto.filter((d) => !ids.has(d.id));
      rondas.push(r);
    }
    return { titulo, rondas, reserva: resto.filter((d) => !nombres.has(norm(d.n))) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.platos, data.pop, data.generado, L, mode, momento, senal, antIdx, hf, soloPedir, ajusteG, perfilEf?.dulce]);
  // Las rondas que se ven: si alguna foto no cargó, su lugar lo toma otro plato de la reserva (sin repetir tipo ni marca
  // en la ronda, y sin usar el mismo reemplazo en dos rondas).
  const rondasVis = useMemo(() => {
    const usados = new Set<string>(), out: MkPlato[][] = [];
    for (const r0 of ideas.rondas) {
      const r = r0.filter((d) => !fotoMala.includes(d.id));
      if (r.length < r0.length) {
        const ts = new Set(r.map(tipoDe)), ms = new Set(r.map((d) => marca(loc(d.l).n)));
        // Primero sin repetir tipo de comida; si no alcanza, se permite repetir el tipo (nunca la marca).
        for (const libre of [false, true]) for (const d of ideas.reserva) {
          if (r.length >= 4) break;
          const mk = marca(loc(d.l).n);
          if (usados.has(d.id) || fotoMala.includes(d.id) || (!libre && ts.has(tipoDe(d))) || ms.has(mk)) continue;
          r.push(d); usados.add(d.id); ts.add(tipoDe(d)); ms.add(mk);
        }
      }
      out.push(r);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ideas, fotoMala]);
  useEffect(() => { setRonda(0); }, [hf, mode]);
  // La ronda siguiente se precarga para que «Ver otras ideas» cambie al tiro.
  useEffect(() => {
    const rs = ideas.rondas; if (rs.length < 2) return;
    for (const d of [...rs[(ronda + 1) % rs.length], ...ideas.reserva.slice(0, 4)]) { const im = new Image(); im.onerror = () => marcarMala(d.id); im.src = img(d.im, 640); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ideas, ronda]);
  // «Lugares para ir a comer»: locales cerca con foto de portada (una sucursal por marca).
  // «Dónde tomar desayuno / almorzar / cenar…» (dueño, dic 2026): el local tiene que calzar con la hora según su carta.
  // Se cuenta, por local, cuántos platos calzan con el momento (tipo de comida o palabras como huevo, tostada…) y
  // cuántos son de lo que no va a esa hora (sushi, pizza, hamburguesa en la mañana; café y postres en la cena).
  // Desayuno y once: al menos 3 platos que calcen, un cuarto de la carta, y poco de lo que no va. Si no hay 3
  // locales así, la fila se llama «Locales cerca de ti» y no promete la hora.
  const lugares = useMemo(() => {
    const M = MOMENTO[momento];
    const idx = (k: string) => ANTOJOS.findIndex(([, kk]) => kk === k);
    const si = new Set(M.si.map(idx)), no = new Set(M.no.map(idx));
    const cnt = new Map<string, [number, number, number]>();
    // Foto de la tarjeta: un plato del local que calce con el momento (con foto propia, no el logo ni la portada).
    const usos = new Map<string, number>();
    for (const d of data.platos) if (d.im) usos.set(d.im, (usos.get(d.im) || 0) + 1);
    const pop = data.pop || {}, foto = new Map<string, [MkPlato, number]>();
    for (const d of data.platos) {
      if (NO_IDEA.test(norm(d.cat + " " + d.n))) continue;
      const a = antIdx.get(d.id) ?? -1, c = cnt.get(d.l) || [0, 0, 0];
      const t = enMomento(d, momento);
      const ok = t !== null ? t : (M.re && M.re.test(norm(d.n + " " + d.cat))) || si.has(a);
      c[0]++; if (ok) c[1]++; else if (t !== null ? (M.estricto ? fondoFuera(d, momento) : true) : no.has(a)) c[2]++;
      cnt.set(d.l, c);
      if (ok && d.im && !d.so && (usos.get(d.im) || 0) <= 1 && !fotoMala.includes(d.id) && !AFICHE.test(norm(d.n))) {
        const l = L.get(d.l);
        if (l && d.im !== l.logo && d.im !== l.cover) {
          const pt = (t ? 2 : 0) + (d.hero ? 1.5 : 0) + Math.min(pop[d.id] || 0, 20) * 0.1;
          const f = foto.get(d.l);
          if (!f || pt > f[1]) foto.set(d.l, [d, pt]);
        }
      }
    }
    const calza = (id: string) => {
      const [t, s, n] = cnt.get(id) || [0, 0, 0];
      if (!t) return -1;
      return M.estricto ? (s >= 3 && s / t >= 0.25 && n / t < 0.4 ? s / t : -1) : (s >= 2 && n / t < 0.6 ? s / t : -1);
    };
    const dia = Math.floor(new Date(data.generado).getTime() / 864e5), R = azar(dia * 13 + 5);
    const base = [...L.values()].filter((l) => l.cover && l.km != null && l.km < 8 && !fotoMala.includes(l.id));
    const arma = (ls: typeof base, f: (id: string) => number) => {
      const or = ls.map((l) => [l, (l.open ? 1 : 0) - (l.km ?? 8) * 0.25 + (l.qv ? l.qv[0] - 4 : 0) + (l.cli ? 0.3 : 0) + Math.max(0, f(l.id)) * 2 + R.rnd() * 0.8] as const)
        .sort((a, b) => b[1] - a[1]).map(([l]) => l);
      const out: typeof ls = [], ms = new Set<string>();
      for (const l of or) { const mk = marca(l.n); if (ms.has(mk)) continue; ms.add(mk); out.push(l); if (out.length >= 12) break; }
      return out;
    };
    const buenos = arma(base.filter((l) => calza(l.id) >= 0), calza);
    const fo = new Map<string, MkPlato>();
    if (buenos.length >= 3) for (const l of buenos) { const f = foto.get(l.id); if (f) fo.set(l.id, f[0]); }
    return buenos.length >= 3 ? { ls: buenos, t: M.lug, fo } : { ls: arma(base, () => 0), t: "Locales cerca de ti", fo };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L, data.generado, data.platos, data.pop, fotoMala, momento, antIdx]);

  // ── «Sigue descubriendo»: el algoritmo del muro (dueño, dic 2026) ──
  // Cada plato recibe un puntaje con cuatro partes y después se ordena cuidando la variedad:
  //  1. Tu gusto: lo que pediste y agregaste (pesa más), lo que abriste (lo reciente pesa más), lo que buscaste y los
  //     antojos que tocaste. De ahí salen el tipo de comida, la categoría, los locales, el rango de precio y si comes
  //     vegano. Más «quienes vieron o pidieron lo mismo que tú también vieron o pidieron esto» (data.co).
  //  2. Lo que hace la gente: lo más pedido (data.pop) y qué tan seguido abren cada tarjeta cuando la ven (data.st),
  //     con muestreo de Thompson: un plato con pocas vistas igual aparece a veces, así se sigue aprendiendo.
  //  3. El momento: se puede pedir ahora, distancia, ofertas y la hora (café en la mañana, sushi o pizza en la noche…).
  //  4. Novedad: lo que viste varias veces sin abrirlo baja; lo que abriste hace poco deja espacio a cosas nuevas.
  // Variedad: no se repite el local en 5 tarjetas seguidas ni el mismo tipo de comida más de 2 veces en 6.
  // Aprende mientras bajas: lo que ya alcanzaste a ver (y un par de filas más) queda fijo; lo de más abajo se vuelve a
  // ordenar con lo que acabas de abrir o agregar. En el servidor (y al hidratar) el orden es el mismo para todos.
  const muroGustos = perfilEf && perfilEf.tipos.length ? perfilEf : null;
  const muroMax = useRef(-1); // hasta qué tarjeta del muro llegó a ver
  const muroCtx = useRef("");
  const feedPrev = useRef<MkPlato[]>([]);
  const feedPos = useRef(new Map<string, number>());
  const feed = useMemo(() => {
    const pop = data.pop || {}, st = data.st || {}, co = data.co || {};
    const ahora = Date.now(), R = azar(semilla);
    const sem = Math.floor((ahora / 864e5 + 3) / 7);
    const mezcla = (id: string) => { let h = sem * 2654435761; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return h >>> 0; };
    const antDe = (d: MkPlato) => antIdx.get(d.id) ?? -1;
    const esVeg = (d: MkPlato) => d.dt === "VEGAN" || d.dt === "VEGETARIAN";
    // 1) Perfil de gusto
    const pesos = new Map<string, number>(senal);
    abiertos.forEach((x, i) => { const dias = Math.max(0, ahora - x.t) / 864e5; pesos.set(x.id, (pesos.get(x.id) || 0) + Math.max(0.25, 1.4 * Math.exp(-dias / 10) - i * 0.02)); });
    const ga = new Map<number, number>(), gc = new Map<string, number>(), gl = new Map<string, number>(), cv = new Map<string, number>();
    let pw = 0, pl = 0, vw = 0, vt = 0;
    for (const [id, w] of [...pesos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)) {
      const d = porId.get(id); if (!d) continue;
      const a = antDe(d); if (a >= 0) ga.set(a, (ga.get(a) || 0) + w);
      const c = norm(d.cat); if (c) gc.set(c, (gc.get(c) || 0) + w);
      gl.set(d.l, (gl.get(d.l) || 0) + w);
      if (d.p > 0) { pw += w; pl += w * Math.log(d.p); }
      vt += w; if (esVeg(d)) vw += w;
      (co[id] || []).forEach((y, r) => cv.set(y, (cv.get(y) || 0) + w * (1 - r * 0.12)));
    }
    hist.slice(0, 4).forEach((w, i) => { const a = esAnt(w); if (a >= 0) ga.set(a, (ga.get(a) || 0) + 2.5 - i * 0.4); });
    for (const [k, n] of Object.entries(antToques)) { const a = ANTOJOS.findIndex(([, kk]) => kk === k); if (a >= 0) ga.set(a, (ga.get(a) || 0) + Math.min(n, 5) * 0.6); }
    const palabras = hist.slice(0, 4).filter((w) => esAnt(w) < 0 && w.length >= 3 && !/[\d$]/.test(w) && !/^(ofertas?|vegan[oa]s?|vegetarian[oa]s?)$/.test(w));
    const pMed = pw >= 1.5 ? Math.exp(pl / pw) : 0, veg = vt >= 2 && vw / vt >= 0.6;
    // 3) Hora del día (solo en el navegador; en el servidor no se sabe la hora de la persona)
    const h = semilla ? new Date().getHours() : -1;
    const franja = h < 0 ? [] : h >= 6 && h < 11 ? ["cafe", "sandwich", "postre"] : h >= 11 && h < 16 ? ["ensalada", "pasta", "pollo", "completo", "empanada", "sandwich", "hamburguesa", "sushi"]
      : h >= 16 && h < 19 ? ["cafe", "postre", "sandwich", "empanada", "completo"] : ["sushi", "pizza", "hamburguesa", "taco", "completo", "pollo", "pasta"];
    // La hora del día no sube los postres a quien le gusta poco lo dulce.
    const fr = new Set(franja.filter((k) => !(k === "postre" && perfilEf?.dulce === 0)).map((k) => ANTOJOS.findIndex(([, kk]) => kk === k)));
    // Con la taxonomía v2 manda el momento del plato (d desayuno, a almuerzo, o once, c cena).
    const hl = h < 0 ? "" : h >= 6 && h < 11 ? "d" : h >= 11 && h < 16 ? "a" : h >= 16 && h < 19 ? "o" : "c";
    const enHora = (d: MkPlato, a: number) => (d.mo ? !!hl && d.mo.includes(hl) : fr.has(a));
    const vistoEn = new Map(abiertos.map((x) => [x.id, x.t]));
    const sat = (x: number, k: number) => x / (x + k);
    const puntaje = (d: MkPlato) => {
      const a = antDe(d);
      // 1) Tu gusto
      let x = (a >= 0 ? 3.2 * sat(ga.get(a) || 0, 2) : 0) + 1.6 * sat(gc.get(norm(d.cat)) || 0, 2) + 1.2 * sat(gl.get(d.l) || 0, 2.5) + 2.6 * sat(cv.get(d.id) || 0, 1.5);
      if (palabras.length) { const t = norm(d.n + " " + d.cat); let m = 0; for (const w of palabras) if (t.includes(w)) m++; x += Math.min(m * 2, 3); }
      if (pMed && d.p > 0) { const z = Math.log(d.p / pMed); x += 0.8 * Math.exp(-(z * z) / 0.18); }
      if (veg && esVeg(d)) x += 1.2;
      if (ajusteG) x += ajusteG(d) * 2;
      // 2) Lo que hace la gente (clics por vista con muestreo de Thompson; sin datos, ni sube ni baja)
      const [v = 0, c = 0, o = 0, ag = 0] = st[d.id] || [];
      const al = 1 + c + ag * 0.5, be = 14 + Math.max(0, v - c);
      const ctr = semilla ? R.beta(al, be) : al / (al + be);
      x += Math.max(-1.4, Math.min(3, 1.4 * (ctr * 15 - 1)));
      x += 0.9 * Math.log1p(Math.min(pop[d.id] || 0, 30)) + 0.45 * Math.log1p(o + 2 * ag);
      // 3) El momento
      x += (canOrder(d.l) ? 2.5 : 0) + (d.hero ? 0.8 : 0) + (d.op ? 0.8 : 0) - Math.min(loc(d.l).km ?? 20, 20) * 0.12 + (enHora(d, a) ? 0.7 : 0);
      // 4) Novedad
      const ab = vistoEn.get(d.id);
      if (ab == null) x -= 0.6 * Math.min(impVis[d.id]?.[0] || 0, 4);
      else if (ahora - ab < 864e5) x -= 2;
      // Una pizca al azar en cada visita (en el servidor, una mezcla que cambia cada semana)
      return x + (semilla ? R.rnd() * 0.8 : (mezcla(d.id) % 1000) / 1250);
    };
    let cand = data.platos.filter((d) => d.im && !d.so && cerca(d) && d.p >= 2500 && !NO_MURO.test(norm(d.cat + " " + d.n)) && !secciones.arriba.has(norm(d.n)));
    // Con «Mis gustos» (dueño, dic 2026): el muro muestra solo lo que eligió (y lo que puede comer si es vegano o
    // vegetariano), repartido parejo entre sus gustos. Si se acaba, se acaba: abajo sale «Editar mis gustos».
    const gk = muroGustos ? muroGustos.tipos : [];
    const bucket = (d: MkPlato) => {
      const a = antDe(d), tg = tgs.get(d.id) || [];
      return gk.findIndex((k) => (k.startsWith("c:") ? tg.includes(norm(k.slice(2))) : ANTOJOS.findIndex(([, kk]) => kk === k) === a || tg.includes(norm(k))));
    };
    if (muroGustos) {
      const dt = muroGustos.dieta;
      cand = cand.filter((d) => bucket(d) >= 0 && (dt === "vegano" ? d.dt === "VEGAN" || (tgs.get(d.id) || []).includes("vegano") : dt === "vegetariano" ? esVeg(d) || (tgs.get(d.id) || []).some((w) => w === "vegano" || w === "vegetariano") : true));
    }
    // Lo que ya vio queda fijo (si cambia el modo o la dirección, se arma de nuevo entero).
    const ctx = `${mode}|${place.lat},${place.lng}`;
    if (muroCtx.current !== ctx) { muroCtx.current = ctx; muroMax.current = -1; }
    const ids = new Set(cand.map((d) => d.id));
    const fijo = muroMax.current >= 0 ? feedPrev.current.slice(0, muroMax.current + 1 + 3 * (cols || 2)).filter((d) => ids.has(d.id)) : [];
    const usados = new Set(fijo.map((d) => d.id)), nombres = new Set(fijo.map((d) => norm(d.n)));
    let resto = cand.filter((d) => !usados.has(d.id)).map((d) => [d, puntaje(d)] as const).sort((a, b) => b[1] - a[1]).map(([d]) => d);
    // Varios gustos: se van turnando (sushi, pizza, sushi, pizza…) en vez de que gane siempre el que tiene más platos.
    if (muroGustos && gk.length > 1) {
      const cs: MkPlato[][] = gk.map(() => []);
      for (const d of resto) cs[bucket(d)].push(d);
      const rr: MkPlato[] = [];
      for (let i = 0; rr.length < resto.length; i++) for (const c of cs) if (c[i]) rr.push(c[i]);
      resto = rr;
    }
    const out = [...fijo];
    // Variedad en las primeras ~600 tarjetas (nadie baja más que eso); el resto va por puntaje.
    while (resto.length && out.length < 600) {
      const ls = new Set(out.slice(-5).map((d) => d.l)), as = out.slice(-6).map(antDe);
      // Con gustos, el tipo de comida ya va turnado; solo se cuida que no se repita el local.
      const okA = (d: MkPlato) => { const a = antDe(d); return !!muroGustos || a < 0 || as.filter((y) => y === a).length < 2; };
      const lim = Math.min(resto.length, muroGustos ? 8 : 40);
      let i = -1;
      for (let j = 0; j < lim && i < 0; j++) if (!ls.has(resto[j].l) && okA(resto[j])) i = j;
      for (let j = 0; j < lim && i < 0; j++) if (!ls.has(resto[j].l)) i = j;
      if (i < 0) i = 0;
      const [d] = resto.splice(i, 1);
      const k = norm(d.n); if (nombres.has(k)) continue;
      nombres.add(k); out.push(d);
    }
    for (const d of resto) { const k = norm(d.n); if (!nombres.has(k)) { nombres.add(k); out.push(d); } }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, L, mode, place, porId, antIdx, senal, abiertos, impVis, hist, antToques, semilla, secciones.arriba, cols, ajusteG, muroGustos, tgs]);
  useEffect(() => { feedPrev.current = feed; feedPos.current = new Map(feed.map((d, i) => [d.id, i])); }, [feed]);
  // Ranking de lo más pedido (pedidos reales de la tienda online), de más a menos, por zona.
  // Las sucursales de una marca con la misma carta no repiten el mismo plato.
  const rank = useMemo(() => {
    const pop = data.pop || {};
    const ls = [...L.values()];
    const comuna = place.gps ? (ls.filter((l) => l.km != null && l.com).sort((a, b) => (a.km ?? 0) - (b.km ?? 0))[0]?.com || "") : place.n.replace(/ Centro$/, "");
    const todos: MkPlato[] = [], vis = new Set<string>();
    for (const d of data.platos.filter((x) => (pop[x.id] || 0) >= 2).sort((a, b) => (pop[b.id] || 0) - (pop[a.id] || 0) || (loc(a.l).km ?? 99) - (loc(b.l).km ?? 99))) {
      const k = norm(d.n) + "|" + norm(loc(d.l).n);
      if (vis.has(k)) continue;
      vis.add(k); todos.push(d);
    }
    const en: Record<Zona, (l: MkLocal & { km: number | null }) => boolean> = {
      cerca: (l) => (l.km ?? 99) < 8,
      comuna: (l) => !!comuna && norm(l.com || "") === norm(comuna),
      stgo: (l) => l.lat != null && l.lng != null && haversine(STGO, { lat: l.lat, lng: l.lng }) < 45,
      chile: () => true,
    };
    const por = { cerca: [], comuna: [], stgo: [], chile: [] } as Record<Zona, MkPlato[]>;
    for (const d of todos) { const l = loc(d.l); for (const z of Object.keys(en) as Zona[]) if (en[z](l)) por[z].push(d); }
    return { comuna, por };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.platos, data.pop, L, place]);

  const prevFit = useMemo(() => [...near.cli.filter((l) => (l.km ?? 99) < 5).slice(0, 3), ...near.sc.slice(0, 6)].map((l) => l.id), [near]);
  const rail = (ds: MkPlato[], rk = false) => <Carrusel cls="rail" n={ds.length} foto>{ds.map((d, i) => dcard(d, rk && i < 3 ? i + 1 : 0))}</Carrusel>;
  // Título de sección que lleva a «ver todo»: el título mismo con una flecha al lado (sin «Ver todo» a la derecha).
  const shGo = (titulo: string, ver: () => void) => <button type="button" className="sh-go" onClick={ver}>{titulo}<i aria-hidden><Ic n="arr" s={15} w={2.4} /></i></button>;
  const seccion = (id: string, titulo: string, sub: string, ds: MkPlato[], ver?: () => void, rk = false) => (
    <div className="sec" id={id}>
      <div className="sh"><h2>{ver ? shGo(titulo, ver) : titulo}{sub ? <small>{sub}</small> : null}</h2></div>
      {rail(ds, rk)}
    </div>
  );

  // ── Muro infinito al final del inicio (tipo Mercado Libre / Pinterest) ──
  // Tarjetas blancas sobre fondo gris; cada tanto, una tarjeta de antojo (como «Mundo gamer» en Mercado Libre).
  type Antojo = (typeof antojos)[number];
  type PinIt = MkPlato | { ant: Antojo; g?: number };
  const feedCols = useMemo(() => {
    if (!cols) return [] as PinIt[][];
    const its: PinIt[] = feed.slice(0, nFeed);
    const ants = antojos.filter((a) => a.im && a.c >= 6 && a.k !== "cafe" && (!muroGustos || muroGustos.tipos.includes(a.k)));
    // Con «Mis gustos» (dueño, dic 2026): las tarjetas «Explora» son de lo que eligió, más grandes y más seguido
    // (cada 10 tarjetas, turnando sus gustos). Sin gustos, como antes: cada 17 y sin repetir.
    if (muroGustos && ants.length) for (let k = 0, pos = 5; pos < its.length; k++, pos += 11) its.splice(pos, 0, { ant: ants[k % ants.length], g: k });
    else for (let k = 0, pos = 11; pos < its.length && k < ants.length; k++, pos += 17) its.splice(pos, 0, { ant: ants[k] });
    const cs: PinIt[][] = Array.from({ length: cols }, () => []), h = new Array(cols).fill(0);
    for (const it of its) {
      let j = 0; for (let k = 1; k < cols; k++) if (h[k] < h[j] - 0.01) j = k;
      cs[j].push(it); h[j] += ("ant" in it ? (it.g != null ? 1.6 : 1) : pinR(it.id)) + 0.55;
    }
    return cs;
  }, [cols, nFeed, feed, antojos, muroGustos]);
  const feedFin = nFeed >= feed.length;
  useEffect(() => {
    const el = feedEnd.current;
    if (!el || feedFin || view !== "inicio") return;
    // Carga 20 más cuando el final del muro está cerca, pero solo si la persona bajó desde la última carga:
    // si el muro quedara corto por algún motivo (fotos que fallan), no se encadenan cargas solas hasta traer todo.
    let raf = 0;
    const revisar = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (el.getBoundingClientRect().top > innerHeight + 900) return;
        if (nFeed > 20 && scrollY < feedY.current + 400) return;
        feedY.current = scrollY; setNFeed((n) => n + 20);
      });
    };
    addEventListener("scroll", revisar, { passive: true }); revisar();
    return () => { removeEventListener("scroll", revisar); cancelAnimationFrame(raf); };
  }, [feedFin, view, cols, nFeed]);
  const sinFoto = (e: React.SyntheticEvent<HTMLImageElement>) => { const c = e.currentTarget.closest(".mur") as HTMLElement | null; if (c) c.style.display = "none"; };
  // Aparición suave (dic 2026): cada tarjeta entra con un leve fundido hacia arriba cuando llega a la pantalla,
  // en cascada corta; la foto se funde al terminar de cargar. Un solo IntersectionObserver, sin escuchar el scroll.
  // El estado «oculto» solo existe si este efecto puso la clase fx, así sin JS (o con movimiento reducido) se ve todo.
  const fcolsRef = useRef<HTMLDivElement>(null);
  const murIO = useRef<IntersectionObserver | null>(null);
  useEffect(() => {
    const box = fcolsRef.current;
    if (!box || typeof IntersectionObserver === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (!murIO.current) murIO.current = new IntersectionObserver((es) => {
      let k = 0;
      for (const e of es) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        el.style.setProperty("--d", `${Math.min(k++, 5) * 70}ms`);
        el.dataset.v = "1";
        const id = el.dataset.id;
        if (id) { const i = feedPos.current.get(id); if (i != null && i > muroMax.current) muroMax.current = i; notarVista(id); }
        murIO.current?.unobserve(el);
      }
    }, { rootMargin: "0px 0px -4% 0px" });
    box.classList.add("fx");
    box.querySelectorAll<HTMLElement>(".mur:not([data-v])").forEach((el) => murIO.current?.observe(el));
  });
  useEffect(() => () => murIO.current?.disconnect(), []);
  const fotoOk = (el: HTMLImageElement | null) => { if (el && el.complete && el.naturalWidth) el.dataset.ok = "1"; };
  const fotoLista = (e: React.SyntheticEvent<HTMLImageElement>) => { e.currentTarget.dataset.ok = "1"; };
  const pin = (it: PinIt, de: "muro" | "fz" = "muro") => {
    if ("ant" in it) {
      const a = it.ant, gu = it.g != null;
      return (
        <div key={"a-" + a.k + (gu ? "-" + it.g : "")} className={`mur mant${gu ? " mgu" : ""}`} role="button" tabIndex={0} aria-label={`Ver ${a.c} platos de ${a.n}`} onClick={() => go(a.k)} onKeyDown={(e) => { if (e.key === "Enter") go(a.k); }}>
          <div className="ph"><img ref={fotoOk} src={img(a.im, 640)} alt="" loading="lazy" onLoad={fotoLista} onError={sinFoto} />
            <div className="mant-o"><small>{gu ? "Tu gusto" : "Explora"}</small><b>{a.n}</b><span className="mant-b">Ver {a.c} platos <Ic n="arr" s={14} w={2.4} /></span></div>
          </div>
        </div>
      );
    }
    // Misma ficha que las secciones de arriba (botón, precio, etiquetas), en tarjeta blanca.
    const d = it, pc = pct(d), np = (data.pop || {})[d.id] || 0;
    return (
      <div key={d.id} className="mur" data-id={de === "muro" ? d.id : undefined} onClick={() => verPlato(d, de === "muro" ? "muro" : undefined)}>
        <div className="ph" style={{ aspectRatio: `1 / ${pinR(d.id)}` }}>
          <img ref={fotoOk} src={img(d.im, 640)} alt="" loading="lazy" onLoad={fotoLista} onError={sinFoto} />
          {pc >= 5 ? <span className="dsc">-{pc}%</span> : np >= 5 ? <span className="rkp"><Fire s={12} />Más pedido</span> : null}
          {favBtn(d)}
        </div>
        <div className="mb">{cuerpo(d)}</div>
      </div>
    );
  };

  // ── Carrito ──
  // Carrito (dic 2026, rediseño): hoja que sube desde abajo en el celular y panel a la derecha en el computador.
  // Un bloque por local (cada uno es un pedido aparte, directo al local): platos con foto y contador, cómo llega,
  // y un botón para pagar en ese local. Si el local está cerrado, el botón gris dice cuándo abre (el carrito se guarda).
  const cartInner = () => {
    if (mode === "local") return <div className="ct"><div className="ct-hd"><b>Ir al local</b></div><div className="ct-vacio">En este modo no hay carrito: mira la carta y cómo llegar.</div></div>;
    if (!cartIds.length) return <div className="ct"><div className="ct-hd"><b>Tu carrito</b></div><div className="ct-vacio"><Ic n="cart" s={28} c="#A8A29E" /><b>Tu carrito está vacío</b>Agrega platos con el botón +. Si son de locales distintos, cada uno será un pedido aparte, directo a cada local.</div></div>;
    const nPl = cartIds.reduce((a, k) => a + carts[k].reduce((b, it) => b + it.quantity, 0), 0);
    return (
      <div className="ct">
        <div className="ct-hd"><b>Tu carrito</b><span>{nPl} plato{nPl > 1 ? "s" : ""}{cartIds.length > 1 ? ` de ${cartIds.length} locales` : ""} · {$$(total)}</span></div>
        {cartIds.length > 1 ? <div className="ct-nota">Cada local prepara y {mode === "retiro" ? "entrega" : "despacha"} su pedido, así que se paga aparte en cada uno.</div> : null}
        {cartIds.map((k) => {
          const l = loc(k); const sub = subtotal(k);
          const min = mode === "retiro" ? l.minPick : l.minDel;
          const fe = feeTxt(l);
          const ok = puedePagar(k);
          const falta = min > 0 && sub < min ? min - sub : 0;
          const como = mode === "retiro" ? ["Retiro", tiempo(l.tPick) ? `listo en ${tiempo(l.tPick)}` : "", "gratis"] : ["Despacho", tiempo(l.tDel) || "", fe ? (fe === "fuera de su zona" ? fe : `envío ${fe}`) : ""];
          const est = !ok ? estadoTxt(l) || "No recibe pedidos ahora" : null;
          return (
            <section className="ct-l" key={k}>
              <div className="ct-lh">{logo(l, 36)}<div className="ct-ln"><b>{l.n}</b><small>{como.filter(Boolean).join(" · ")}</small></div></div>
              {carts[k].map((it) => {
                const im = porId.get(it.product_id)?.im;
                return (
                  <div className="ct-it" key={lineKey(it)}>
                    {im ? <img src={img(im, 128)} alt="" loading="lazy" /> : <span className="ct-sf" />}
                    <div className="ct-in"><span>{it.name}</span>{it.options.length ? <small>{it.options.map((o) => o.value).join(", ")}</small> : null}<b>{$$(it.unit_price * it.quantity)}</b></div>
                    <div className="ct-st"><i role="button" aria-label="Quitar uno" onClick={() => changeLine(k, lineKey(it), -1)}><Ic n="minus" s={14} c="#57534E" w={2.6} /></i><b>{it.quantity}</b><i role="button" aria-label="Agregar uno" onClick={() => changeLine(k, lineKey(it), 1)}><Ic n="plus" s={14} c="#fff" w={2.8} /></i></div>
                  </div>
                );
              })}
              {est ? <div className="ct-av">{!l.open && puedeAgregar(k) ? "Te guardamos el carrito para pagar cuando abra." : "Este local no recibe pedidos ahora."}</div> : null}
              {ok && !l.open && l.prog ? <div className="ct-av">{estadoTxt(l) || "Cerrado ahora"} · eliges la hora al pagar.</div> : null}
              {ok && falta ? <div className="ct-av">Te faltan {$$(falta)} para el pedido mínimo de este local ({$$(min)}).</div> : null}
              {sent[k] ? <div className="ct-av">Ya abriste el pago de este local.</div> : null}
              {est ? <button className="ct-pg off" disabled>{est}</button>
                : falta ? <button className="ct-pg off" disabled>Pedido mínimo {$$(min)}</button>
                : <button className="btn ct-pg" onClick={() => pedir(k)}><em>{sent[k] ? "Abrir el pago de nuevo" : `${!l.open && l.prog ? "Programar y pagar en" : "Pagar en"} ${l.n}`}</em><span>{$$(sub)}</span></button>}
            </section>
          );
        })}
        <div className="ct-ft"><Ic n="check" s={14} c="#15803D" w={2.6} />Pagas directo en la tienda de cada local, sin intermediarios.</div>
      </div>
    );
  };

  // ── Fichas de plato y de local (dic 2026, tipo Pinterest) ──
  // Una sola ficha de plato para toda la página (portada, muro, resultados, mapa, carta del local). Se abre como página
  // encima de lo que estabas viendo y se apilan: plato → local → otro plato… «Atrás» (el de la ficha o el del celular)
  // vuelve a la anterior en el mismo punto, y al cerrar la última quedas donde estabas.
  const platosDe = (lid: string): MkPlato[] => {
    const l = loc(lid), t = l.cli ? tiendas.current[l.slug] : undefined;
    if (!t) return data.platos.filter((d) => d.l === lid);
    const cn = new Map(t.categories.map((c) => [c.id, c.name]));
    return t.products.filter((p) => p.price > 0).map((p) => ({ id: p.id, l: l.id, n: p.name, ds: p.description || "", p: p.price, op: p.original_price && p.original_price > p.price ? p.original_price : null, im: p.image_url || "", dt: p.diet || "OMNIVORE", cat: cn.get(p.category_id) || "", so: p.is_sold_out, hero: p.is_hero, oq: !p.option_groups?.length ? 0 : p.option_groups.some((g) => g.is_required || g.min_select > 0) ? 2 : 1, tc: p.toteat_code, pr: p.promo_id ?? null, hh: p.is_happy_hour === true }));
  };
  const platoDeFicha = (id: string, lid: string) => porId.get(id) ?? platosDe(lid).find((x) => x.id === id);
  const esVegD = (d: MkPlato) => d.dt === "VEGAN" || d.dt === "VEGETARIAN";
  const hoja = (d: MkPlato) => marcas(d);
  // «Más de este local»: primero lo que la gente pide junto con este plato, después lo más pedido del local.
  const masDelLocal = (d: MkPlato) => {
    const co = (data.co || {})[d.id] || [], pop = data.pop || {}, c = norm(d.cat);
    const rk = (x: MkPlato) => (co.includes(x.id) ? 12 - co.indexOf(x.id) : 0) + Math.log1p(pop[x.id] || 0) + (x.hero ? 1 : 0) + (c && norm(x.cat) === c ? 0.6 : 0) + (x.op ? 0.3 : 0);
    return platosDe(d.l).filter((x) => x.id !== d.id && !x.so && x.im).sort((a, b) => rk(b) - rk(a)).slice(0, 12);
  };
  // «Más para explorar»: platos parecidos de otros locales (mismo antojo, misma dieta, precio parecido, cerca y que se
  // puedan pedir ahora), máximo dos por local para que haya variedad.
  const parecidos = (d: MkPlato) => {
    const a = antIdx.get(d.id) ?? -1, c = norm(d.cat), veg = esVegD(d), pop = data.pop || {}, co = new Set((data.co || {})[d.id] || []);
    const lp = d.p > 0 ? Math.log(d.p) : 0;
    const sc = (x: MkPlato) => {
      const ax = antIdx.get(x.id) ?? -1;
      let v = a >= 0 ? (ax === a ? 4 : -1) : 0;
      if (c && norm(x.cat) === c) v += 1;
      if (veg && esVegD(x)) v += 2;
      if (lp && x.p > 0) { const z = Math.log(x.p) - lp; v += 1.2 * Math.exp(-(z * z) / 0.3); }
      if (co.has(x.id)) v += 2;
      return v + (canOrder(x.l) ? 1.5 : 0) - Math.min(loc(x.l).km ?? 20, 20) * 0.1 + 0.4 * Math.log1p(pop[x.id] || 0) + (x.op ? 0.3 : 0);
    };
    const orden = data.platos.filter((x) => x.l !== d.l && x.im && !x.so && x.p >= 2500 && cerca(x) && !NO_MURO.test(norm(x.cat + " " + x.n)))
      .map((x) => [x, sc(x)] as const).sort((p, q) => q[1] - p[1]);
    const porLocal = new Map<string, number>(), nombres = new Set([norm(d.n)]), out: MkPlato[] = [];
    for (const [x] of orden) {
      const k = porLocal.get(x.l) || 0, nn = norm(x.n);
      if (k >= 2 || nombres.has(nn)) continue;
      porLocal.set(x.l, k + 1); nombres.add(nn); out.push(x);
      if (out.length >= 24) break;
    }
    return out;
  };
  const topF = pila.length ? pila[pila.length - 1] : null;
  const topKey = topF ? `${topF.k}:${topF.id}` : "";
  const explorar = useMemo(() => {
    if (!topF || topF.k !== "plato") return [] as MkPlato[];
    const d = porId.get(topF.id) ?? data.platos.find((x) => x.id === topF.id);
    return d ? parecidos(d) : [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topKey, mode, place, data.platos]);
  // Al apilar una ficha se parte arriba; al volver, en el mismo punto donde estabas.
  const nPila = pila.length, prevN = useRef(0);
  useLayoutEffect(() => {
    const el = fzRef.current;
    if (el) { el.scrollTop = nPila < prevN.current ? fzPos.current[nPila - 1] || 0 : 0; fzScroll(el); }
    prevN.current = nPila;
  }, [nPila, topKey]);
  const enCols = (ds: MkPlato[]) => {
    const n = Math.max(2, cols || 2), cs: MkPlato[][] = Array.from({ length: n }, () => []), h = new Array(n).fill(0);
    for (const d of ds) { let j = 0; for (let k = 1; k < n; k++) if (h[k] < h[j] - 0.01) j = k; cs[j].push(d); h[j] += pinR(d.id) + 0.55; }
    return cs;
  };

  // Ficha del plato: foto grande, nombre del local en chico arriba (link a su carta), nombre, precio, descripción
  // y abajo una tarjeta suave del local que también lleva a su carta (opción 5 aprobada, dic 2026).
  // desdeCarta: se abrió desde la carta del mismo local; ahí no se repite el local ni «Ver carta» (dueño, dic 2026).
  const fichaPlato = (d: MkPlato, act: React.ReactNode, desdeCarta = false) => {
    const l = loc(d.l), pc = pct(d);
    const full = l.cli ? tiendas.current[l.slug]?.products.find((p) => p.id === d.id)?.description : null;
    const ds = (full || d.ds || "").trim();
    const largo = ds.length > 200 || ds.split("\n").length > 4, abierto = dsMas === d.id;
    const cerrado = l.cli && mode !== "local" && !l.open && metodoOk(l);
    return (
      <article className="fp">
        {/* Foto (dic 2026): debajo un esqueleto; al tiro la foto de la tarjeta (640, ya viene en el teléfono) y encima
            la grande (828), que aparece suave cuando termina de cargar. Así nunca se ve en blanco. */}
        <div className="fp-ph">{d.im ? (
          <>
            <img className="fp-lq" src={img(d.im, 640)} alt="" aria-hidden="true" ref={(el) => { if (el?.complete && el.naturalWidth) el.parentElement?.classList.add("ld"); }} onLoad={(e) => e.currentTarget.parentElement?.classList.add("ld")} />
            <img className="fp-hq" src={img(d.im, 828)} alt={d.n} ref={(el) => { if (el?.complete && el.naturalWidth) el.classList.add("ok"); }} onLoad={(e) => e.currentTarget.classList.add("ok")} />
          </>
        ) : <span className="fp-noim"><Ic n="cub" s={44} w={1.6} /></span>}{pc >= 5 ? <span className="dsc">-{pc}%</span> : null}<span className="fp-fav">{favBtn(d)}</span></div>
        <div className="fp-bd">
          {/* El local va arriba del nombre, en pastilla con su logo (dueño, dic 2026, opción C): se toca para ir a su carta. */}
          {desdeCarta ? null : <button type="button" className="fp-de" onClick={() => openLocal(l.id)} aria-label={`Ver la carta de ${l.n}`}>{logo(l, 28)}<b className="ell">{l.n}</b><Ic n="right" s={15} c="#A8A29E" w={2.6} /></button>}
          <h1 className="fp-n">{conHoja(d.n, hoja(d))}</h1>
          <div className="fp-pr">{precio(d)}</div>
          {ds ? <p className={`fp-ds${largo && !abierto ? " cl" : ""}`}>{ds}</p> : null}
          {largo ? <button type="button" className="fp-mas" onClick={() => setDsMas(abierto ? null : d.id)}>{abierto ? "Ver menos" : "Ver más"}</button> : null}
          {cerrado ? <div className="fp-nt"><Ic n="clock" s={15} c="#A8A29E" w={2.4} /><span>{estadoTxt(l) || "Cerrado ahora"}. {l.prog ? "Puedes agregarlo y elegir la hora al pagar." : "Puedes agregarlo; te guardamos el carrito para cuando abra."}</span></div> : null}
          {!l.cli && mode !== "local" ? (
            <>
              {accLocal(l)}
            </>
          ) : null}
          {act ? <div className="fp-act">{act}</div> : null}
        </div>
      </article>
    );
  };
  // Fila de plato en la carta del local: texto a la izquierda, foto a la derecha; tocarla abre la ficha del plato.
  const filaPlato = (d: MkPlato) => {
    let act: React.ReactNode = null;
    if (puedeAgregar(d.l)) act = d.so ? <span className="scb">Agotado</span> : qty(d) && d.oq === 0 ? stepper(d, "qf") : <div className="add" role="button" aria-label={`Agregar ${d.n}`} onClick={(e) => { e.stopPropagation(); inc(d); }}><Ic n="plus" s={18} c="#fff" w={2.8} /></div>;
    return (
      <div key={d.id} className={`lz-r${d.so ? " so" : ""}`} role="button" tabIndex={0} onClick={() => verPlato(d)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) verPlato(d); }}>
        {d.im ? <div className="lz-ph"><img src={img(d.im, 256)} alt="" loading="lazy" /></div> : null}
        <div className="lz-i">
          <h3>{conHoja(d.n, hoja(d))}</h3>
          {d.ds ? <p>{d.ds}</p> : null}
          <div className="lz-f">{precio(d)}{act}</div>
        </div>
      </div>
    );
  };
  // Página del local: portada, logo, datos, categorías fijas arriba y la carta en filas.
  const fichaLocal = (id: string) => {
    const l = loc(id);
    const t = l.cli ? tiendas.current[l.slug] : undefined;
    const lista = platosDe(id);
    const porCat: [string, MkPlato[]][] = [];
    if (t) { for (const c of t.categories) { const ds = lista.filter((d) => d.cat === c.name); if (ds.length) porCat.push([c.name, ds]); } }
    else if (lista.length) porCat.push(["", lista]);
    const ir = (i: number) => {
      const box = fzRef.current, el = box?.querySelector<HTMLElement>(`#lz-c${i}`);
      if (box && el) box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 62, behavior: "smooth" });
    };
    const cerrado = l.cli && mode !== "local" && !l.open && puedeAgregar(id);
    return (
      <div className="lz">
        <div className="lz-bn">{l.cover ? <img src={img(l.cover, 1080)} alt="" /> : null}</div>
        <div className="lz-hd">
          <div className="lz-lgw">{logo(l, 76, "logo lz-lg")}</div>
          <h1>{l.n}</h1>
          {meta(id)}
          {l.dir ? <div className="lz-dir">{l.dir}</div> : null}
          {cerrado ? <div className="lz-nt">{l.prog ? "Puedes armar tu pedido y elegir la hora al pagar." : "Puedes armar tu pedido; te lo guardamos para cuando abra."}</div> : null}
          {mode === "local" || !l.cli ? (
            accLocal(l)
          ) : null}
        </div>
        {porCat.length > 1 ? <nav className="lz-cats" aria-label="Categorías"><div>{porCat.map(([c], i) => <button type="button" key={c + i} onClick={() => ir(i)}>{c}</button>)}</div></nav> : <div className="lz-sep" />}
        {l.cli && !t ? <div className="lz-cg">{t === null ? "No pudimos cargar la carta completa." : "Cargando la carta…"}</div> : null}
        {porCat.map(([c, ds], i) => (
          <section key={(c || "x") + i} id={`lz-c${i}`} className="lz-sc">
            {c ? <h2>{c}</h2> : null}
            <div className="lz-ls">{ds.map(filaPlato)}</div>
          </section>
        ))}
      </div>
    );
  };
  // Vista del local: la fila de categorías se corre bajo los botones al quedar pegada y marca la sección en la que vas.
  // Deslizar hacia abajo cierra la ficha (igual que la ficha del plato de la carta QR): solo si partes arriba del todo y
  // el gesto es hacia abajo; mientras arrastras, la ficha baja contigo; si sueltas antes de ~110 px, vuelve a su lugar.
  const tiro = useRef<{ x: number; y: number; on: boolean; dy: number } | null>(null);
  const tiroIni = (e: React.TouchEvent<HTMLDivElement>) => {
    tiro.current = e.currentTarget.scrollTop <= 0 && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, on: false, dy: 0 } : null;
  };
  const tiroMov = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = tiro.current;
    if (!t) return;
    const dy = e.touches[0].clientY - t.y, dx = e.touches[0].clientX - t.x;
    if (!t.on) {
      if (dy < -4 || Math.abs(dx) > 10 || (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 4)) { tiro.current = null; return; }
      if (dy < 10) return;
      t.on = true;
    }
    t.dy = Math.max(0, dy);
    const el = e.currentTarget;
    el.style.transition = "none";
    el.style.transform = `translateY(${Math.round(t.dy * 0.6)}px)`;
  };
  const tiroFin = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = tiro.current, el = e.currentTarget;
    tiro.current = null;
    if (!t?.on) return;
    if (t.dy > 110) {
      el.style.transition = "transform .18s ease-in";
      el.style.transform = "translateY(100%)";
      window.setTimeout(() => { atras(); el.style.transition = ""; el.style.transform = ""; }, 170);
    } else {
      el.style.transition = "transform .2s cubic-bezier(.2,.8,.2,1)";
      el.style.transform = "";
    }
  };
  const fzScroll = (box: HTMLElement) => {
    // Ficha del plato (opción A aprobada, dic 2026): la barra «precio · Agregar» es del plato de arriba. Cuando ese
    // plato sale de la pantalla (vas mirando otros), la barra se va; si hay algo en el carrito, queda «Ver carrito».
    const fp = box.querySelector<HTMLElement>(".fp");
    if (fp) box.classList.toggle("fz-fuera", fp.getBoundingClientRect().bottom - box.getBoundingClientRect().top < 90);
    const c = box.querySelector<HTMLElement>(".lz-cats");
    if (!c) return;
    const top = box.getBoundingClientRect().top;
    const peg = c.getBoundingClientRect().top - top <= 1;
    c.classList.toggle("peg", peg);
    let k = -1;
    if (peg) box.querySelectorAll<HTMLElement>(".lz-sc").forEach((sc, i) => { if (sc.getBoundingClientRect().top - top <= 90) k = i; });
    if (c.dataset.k === String(k)) return;
    c.dataset.k = String(k);
    const bs = c.querySelectorAll<HTMLElement>("button");
    bs.forEach((b, i) => b.classList.toggle("on", i === k));
    const b = bs[k], fila = b?.parentElement;
    if (b && fila) fila.scrollTo({ left: Math.max(0, b.offsetLeft - fila.offsetLeft - 8), behavior: "smooth" });
  };
  const fichas = () => {
    const f = topF;
    if (!f) return null;
    const n = pila.length;
    const nCarro = cartIds.length && mode !== "local" ? cartIds.length : 0;
    const nPl = nCarro ? cartIds.reduce((s, k) => s + (carts[k] || []).reduce((a, it) => a + it.quantity, 0), 0) : 0;
    let cuerpo: React.ReactNode, bar: React.ReactNode = null, titulo = "";
    if (f.k === "plato") {
      const d = platoDeFicha(f.id, f.l);
      if (!d) cuerpo = <div className="lz-cg" style={{ paddingTop: 80 }}>Este plato ya no está disponible.</div>;
      else {
        const l = loc(d.l), q0 = qty(d);
        titulo = d.n;
        let act: React.ReactNode = null, enCarro = false;
        if (mode === "local") act = <a className="btn" href={mapsUrl(l)} target="_blank" rel="noopener noreferrer"><Ic n="nav" s={16} c="#fff" w={2.4} /> Cómo llegar</a>;
        else if (!l.cli) act = null;
        else if (d.so) act = <button className="btn" disabled style={{ opacity: 0.5 }}>Agotado</button>;
        else if (!metodoOk(l)) act = <button className="btn" disabled style={{ opacity: 0.5 }}>{mode === "retiro" ? "Sin retiro hoy" : "Sin despacho hoy"}</button>;
        else if (q0 && d.oq === 0) { enCarro = true; act = <>{stepper(d, "fz-st")}<button className="btn fz-vb" onClick={() => setModal({ k: "cart" })}><Ic n="cart" s={16} c="#57534E" w={2.4} /> Ver carrito{nPl ? <span className="fz-n">{nPl}</span> : null}</button></>; }
        else act = <button className="btn" onClick={() => inc(d)}><Ic n="plus" s={16} c="#fff" w={2.8} /> {d.oq === 0 ? "Agregar al pedido" : "Elegir y agregar"}</button>;
        // Opción A (dueño, dic 2026): la barra ya no repite el precio. «Ver carrito» vive abajo con el número de platos
        // (en el celular sale del ícono de arriba a la derecha): junto a «Agregar al pedido» si ya llevas otros platos,
        // junto al − 1 + cuando agregaste este, y solo él cuando bajas a mirar otros platos.
        const carroChico: React.ReactNode = nPl && act && !enCarro ? <button type="button" className="fz-cc" onClick={() => setModal({ k: "cart" })} aria-label={`Ver carrito (${nPl})`}><Ic n="cart" s={20} c="#57534E" w={2.4} /><span className="fz-n">{nPl}</span></button> : null;
        const verCarro: React.ReactNode = nPl ? <button className="btn fz-vc" onClick={() => setModal({ k: "cart" })}><Ic n="cart" s={16} c="#fff" w={2.4} /> Ver carrito<span className="fz-n">{nPl}</span></button> : null;
        if (act || verCarro) bar = <div className={`fz-bar fz-bpl${verCarro ? "" : " sinvc"}${act ? "" : " sinag"}`}>{act ? <div className="fz-ag">{carroChico}{act}</div> : null}{verCarro}</div>;
        const mas = masDelLocal(d);
        cuerpo = (
          <>
            {fichaPlato(d, act, n > 1 && pila[n - 2].k === "local" && pila[n - 2].id === d.l)}
            {mas.length ? (
              <section className="fz-sec">
                <div className="sh"><h2>{shGo(`Más de ${l.n}`, () => openLocal(l.id))}</h2></div>
                <Carrusel cls="rail" n={mas.length} foto>{mas.map((x) => dcard(x, 0, true, "", true))}</Carrusel>
              </section>
            ) : null}
            {explorar.length ? (
              <section className="fz-sec ex">
                <div className="sh"><h2>Más para explorar</h2></div>
                <div className="fcols">{enCols(explorar).map((c, i) => <div className="fcol" key={i}>{c.map((x) => pin(x, "fz"))}</div>)}</div>
              </section>
            ) : null}
          </>
        );
      }
    } else {
      titulo = loc(f.id).n;
      cuerpo = fichaLocal(f.id);
      const lc = carts[f.id] || [], np = lc.reduce((a, it) => a + it.quantity, 0);
      if (np && mode !== "local") bar = <div className="fz-bar fz-bc"><button className="btn" onClick={() => setModal({ k: "cart" })}><Ic n="cart" s={16} c="#fff" w={2.4} /> Ver carrito · {np} plato{np > 1 ? "s" : ""}</button></div>;
    }
    return (
      <div className={`fz fz-${f.k}`} ref={fzRef} data-der={(nCarro ? 1 : 0) + (n > 1 ? 1 : 0)} onScroll={(e) => fzScroll(e.currentTarget)} onTouchStart={tiroIni} onTouchMove={tiroMov} onTouchEnd={tiroFin} onTouchCancel={tiroFin} role="dialog" aria-modal="true" aria-label={titulo || undefined}>
        <div className="fz-nav">
          <button type="button" className="fz-b" onClick={atras} aria-label={n > 1 ? "Volver" : "Cerrar"}><Ic n="back" s={21} w={2.4} /></button>
          <span className="fz-sp" />
          {nCarro ? <button type="button" className="fz-b cico" onClick={() => setModal({ k: "cart" })} aria-label={`Ver mis pedidos (${nCarro})`}><Ic n="cart" s={19} c="#57534E" /><span>{nCarro}</span></button> : null}
          {n > 1 ? <button type="button" className="fz-b" onClick={cerrarFichas} aria-label="Cerrar"><Ic n="x" s={18} w={2.4} /></button> : null}
        </div>
        <div className="fz-in" key={topKey}>{cuerpo}</div>
        {bar}
      </div>
    );
  };

  // «¿Cómo quieres tu comida?» (dic 2026, más compacto): 3 modos lado a lado con su ícono relleno, dirección con
  // botón de ubicación dentro, comunas en una fila deslizable y el botón «Listo» siempre visible abajo.
  const whereModal = () => {
    const usarUbic = () => {
      setGeoErr(null);
      if (!navigator.geolocation) { setGeoErr("Tu navegador no comparte ubicación."); return; }
      setGeoBusy(true);
      navigator.geolocation.getCurrentPosition(async (p) => {
        const lat = p.coords.latitude, lng = p.coords.longitude;
        setTmpPlace({ n: "Mi ubicación", lat, lng, gps: true });
        // Dirección aproximada de ese punto: se escribe en «Escribe tu dirección» y queda como nombre del lugar.
        try {
          const r = await fetch(`/api/geo/reverse?lat=${lat}&lng=${lng}`).then((x) => (x.ok ? x.json() : null));
          const partes = String(r?.display_name || "").split(",").map((x) => x.trim()).filter(Boolean);
          const dir = partes.slice(0, 2).join(", ");
          if (dir) {
            if (acRef.current) acRef.current.value = dir;
            setTmpPlace({ n: partes[0] || "Mi ubicación", lat, lng, gps: true });
          }
        } catch { /* queda «Mi ubicación» */ }
        setGeoBusy(false);
      }, () => { setGeoBusy(false); setGeoErr("No pudimos obtener tu ubicación. Elige tu comuna."); }, { timeout: 9000, maximumAge: 300000, enableHighAccuracy: true });
    };
    const miUb = !!tmpPlace.gps || tmpPlace.n === "Mi ubicación";
    const otraDir = !miUb && !COMUNAS.some((c) => c.n === tmpPlace.n);
    return (
      <div className="mbd wm" style={{ paddingTop: 24 }}>
        <h2 style={{ paddingRight: 40 }}>¿Cómo quieres tu comida?</h2>
        <div className="wm-modos" role="radiogroup" aria-label="Cómo quieres tu comida">
          {MODES.map(([k, n, i]) => (
            <button key={k} role="radio" aria-checked={tmpMode === k} className={`wm-m${tmpMode === k ? " on" : ""}`} onClick={() => setTmpMode(k)}>
              <span className="wm-i"><ModoIc n={i} s={24} c={tmpMode === k ? "#FEAC01" : "#A8A29E"} /></span>
              <b>{n}</b>
            </button>
          ))}
        </div>

        <div className="wm-t">{tmpMode === "despacho" ? "¿Dónde estás?" : "¿Desde dónde buscas?"}</div>
        <div className="wm-dir">
          {data.mapsKey ? (
            <div className="fsr wm-in"><Ic n="search" s={18} c="#A8A29E" /><input ref={acRef} placeholder="Escribe tu dirección" aria-label="Escribe tu dirección" autoComplete="off" /></div>
          ) : null}
          <button className={`wm-gps${miUb ? " on" : ""}`} onClick={usarUbic} aria-label="Usar mi ubicación actual">
            <Ic n={miUb ? "check" : "loc"} s={18} c={miUb ? "#A86E00" : "#57534E"} w={2.3} /><span>{geoBusy ? "Buscando…" : miUb ? "Tu ubicación" : "Usar mi ubicación"}</span>
          </button>
        </div>
        {otraDir ? <div className="okline"><PinF /> {tmpPlace.n}</div> : null}
        {geoErr ? <div className="nc" style={{ marginTop: 6 }}>{geoErr}</div> : null}
        <div className="wm-t2">O elige tu comuna</div>
        <div className="wm-com">
          {COMUNAS.map((c) => <button key={c.n} className={`chip${tmpPlace.n === c.n && !tmpPlace.gps ? " on" : ""}`} onClick={() => { setTmpPlace(c); if (acRef.current) acRef.current.value = ""; }}>{c.n}</button>)}
        </div>
        <div className="wm-ft">
          <button className="btn" onClick={() => { setMode(tmpMode); setPlace(tmpPlace); setModal(null); }}>
            Listo · {MODES.find((m) => m[0] === tmpMode)?.[1]} {tmpMode === "local" ? "cerca de" : tmpMode === "retiro" ? "cerca de" : "a"} {tmpPlace.n === "Mi ubicación" ? "tu ubicación" : tmpPlace.n}
          </button>
        </div>
      </div>
    );
  };

  // ── Mapa real (Google) ──
  const minPor = useMemo(() => {
    const m = new Map<string, number>(), n = new Map<string, number>();
    for (const d of q ? res.list : data.platos) { const v = m.get(d.l); if (v == null || d.p < v) m.set(d.l, d.p); n.set(d.l, (n.get(d.l) || 0) + 1); }
    return { m, n };
  }, [q, res.list, data.platos]);
  const pinsDe = (pids: string[], full: boolean): GPin[] => {
    const out: GPin[] = [];
    for (const id of pids) {
      const l = loc(id);
      if (l.lat == null || l.lng == null) continue;
      const on = l.cli && mode !== "local", ok = canOrder(id), s = full && sel === id, pr = minPor.m.get(id);
      const label = s ? `${l.n.split(" ").slice(0, 2).join(" ")}${ok && pr ? " · " + $$(pr) : ""}` : on ? (ok ? (pr ? $$(pr) : "") : l.open ? "" : "Cerrado") : "";
      // 128 es un ancho permitido por el optimizador de imágenes (con 96 respondía error y salía la letra).
      out.push({ id, lat: l.lat, lng: l.lng, logo: l.logo ? img(l.logo, 128) : "", foto: l.cover ? img(l.cover, 128) : "", label, kind: on ? (ok ? "on" : "off") : "dot" });
    }
    return out;
  };
  // El mapa de inicio se carga recién cuando aparece en pantalla (no pesa al abrir la página).
  useEffect(() => {
    if (mapVis || gFail || view !== "inicio") return;
    const el = prevRef.current;
    if (!el) return;
    // Espera a que el navegador esté libre (fotos y página primero) y recién ahí trae Google Maps.
    let t: ReturnType<typeof setTimeout> | null = null;
    const libre = () => {
      const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number };
      if (w.requestIdleCallback) w.requestIdleCallback(() => setMapVis(true), { timeout: 2000 }); else t = setTimeout(() => setMapVis(true), 800);
    };
    if (typeof IntersectionObserver === "undefined") { libre(); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); libre(); } }, { rootMargin: "200px" });
    io.observe(el);
    return () => { io.disconnect(); if (t) clearTimeout(t); };
  }, [mapVis, gFail, view]);
  // Dirección real con el autocompletado de Google (mismo que usa el checkout de las tiendas).
  const isWhere = modal?.k === "where";
  useEffect(() => {
    if (!isWhere || !data.mapsKey) return;
    let alive = true;
    let ac: GAny = null;
    loadGoogleMaps(data.mapsKey).then(() => {
      const g = (window as unknown as { google?: GAny }).google;
      if (!alive || !acRef.current || !g?.maps?.places) return;
      ac = new g.maps.places.Autocomplete(acRef.current, { componentRestrictions: { country: ["cl"] }, types: ["address"], fields: ["formatted_address", "address_components", "geometry", "name"] });
      ac.addListener("place_changed", () => {
        const pl = ac.getPlace();
        const lc = pl?.geometry?.location;
        if (!lc) return;
        const comp = (t: string) => (pl.address_components || []).find((c: { types: string[] }) => c.types.includes(t))?.short_name || "";
        const n = [comp("route"), comp("street_number")].filter(Boolean).join(" ") || String(pl.formatted_address || pl.name || "").split(",")[0] || "Mi dirección";
        setTmpPlace({ n, lat: lc.lat(), lng: lc.lng() });
      });
    }).catch(() => { /* sin Google: quedan la ubicación y las comunas */ });
    return () => { alive = false; if (ac) (window as unknown as { google?: GAny }).google?.maps?.event?.clearInstanceListeners(ac); };
  }, [isWhere, data.mapsKey]);
  // Al tocar un pin, la tarjeta de ese local aparece en la lista/carrusel.
  useEffect(() => {
    if (view !== "mapa" || !sel) return;
    const el = carRef.current?.querySelector<HTMLElement>(`[data-id="${sel}"]`);
    carAuto.current = Date.now() + 900;
    el?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [sel, view]);
  // Nueva búsqueda o filtro en el mapa: la lista parte desde el principio y sin local elegido.
  useEffect(() => {
    if (view !== "mapa") return;
    setSel(null);
    carAuto.current = Date.now() + 900;
    carRef.current?.scrollTo({ left: 0, top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, mode, f.onl, f.abierto, place]);
  // Al deslizar el carrusel (celular), el local del medio queda elegido y el mapa lo sigue.
  const onCarScroll = () => {
    if (!narrow || Date.now() < carAuto.current) return;
    if (carT.current) clearTimeout(carT.current);
    carT.current = setTimeout(() => {
      const el = carRef.current;
      if (!el) return;
      const mid = el.scrollLeft + el.clientWidth / 2;
      let best: string | null = null, bd = 1e9;
      for (const c of Array.from(el.querySelectorAll<HTMLElement>(".mcd"))) { const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = c.dataset.id || null; } }
      if (best) setSel((x) => (x === best ? x : best));
    }, 160);
  };

  // ── Render ──
  // El mapa completo se abre ENCIMA de la página (inicio o resultados), que queda montada debajo:
  // al volver no se recarga nada ni parpadea el mapa de inicio.
  const base: Exclude<Vista, "mapa"> = view === "mapa" ? volverA.current : view;
  // Ícono del carrito siempre visible (se puede pedir a varios locales a la vez). En computador, con platos, se ve el botón grande.
  const cartIco = mode !== "local" ? <button className={`av cico${cartIds.length ? " onlym" : ""}`} onClick={() => setModal({ k: "cart" })} aria-label={cartIds.length ? `Ver mis pedidos (${cartIds.length})` : "Ver carrito"}><Ic n="cart" s={19} c="#78716C" />{cartIds.length ? <span>{cartIds.length}</span> : null}</button> : null;
  const cartBtn = cartIds.length && mode !== "local" ? <button className="btn cartbtn" onClick={() => setModal({ k: "cart" })}><Ic n="cart" s={16} c="#fff" w={2.4} /> {cartIds.length} pedido{cartIds.length > 1 ? "s" : ""}</button> : null;
  const ids = [...new Set(res.list.map((d) => d.l))];
  const mapIds = (q ? ids : [...near.cli.map((l) => l.id), ...near.sc.slice(0, 60).map((l) => l.id)]).filter((id) => {
    const l = loc(id);
    if ((l.km ?? 999) > 40) return false;
    if (!q && mode !== "local" && f.onl && !l.cli) return false;
    if (!q && mode !== "local" && f.abierto && l.cli && !l.open) return false;
    return true;
  }).slice(0, 90);
  const fchips: [keyof typeof f | "m5" | "m10" | "m15", React.ReactNode, boolean][] = [
    ["onl", <><Ic n="bag" s={14} w={2.2} /> Pide online</>, f.onl], ["abierto", "Abierto ahora", f.abierto], ["veg", <><Leaf /> Vegano</>, res.veg], ["vgt", <><Leaf /> Vegetariano</>, res.vgt],
    ["m5", "Hasta $5.000", res.max === 5000], ["m10", "Hasta $10.000", res.max === 10000], ["m15", "Hasta $15.000", res.max === 15000],
  ];
  const toggleF = (k: string) => setF((x) => {
    if (k === "m5" || k === "m10" || k === "m15") { const v = +k.slice(1) * 1000; return { ...x, max: x.max === v ? 0 : v }; }
    return { ...x, [k]: !x[k as keyof typeof x] };
  });

  // Texto de las tarjetas de la portada (opción A, dueño dic 2026): el local en gris claro, el nombre del plato en negrita
  // y el precio en letra normal (con el precio de antes tachado si es oferta y, si se pide, la distancia).
  const cuerpo = (d: MkPlato, conKm = false) => {
    const l = loc(d.l), pc = pct(d);
    return (
      <div className="kv">
        <span className="kl">{l.n}</span>
        <h4 className="kn">{conHoja(d.n, marcas(d))}</h4>
        <div className="kp"><b>{$$(d.p)}</b>{pc >= 5 && d.op ? <s>{$$(d.op)}</s> : null}{d.so ? <span className="kd">Agotado</span> : conKm && l.km != null ? <span className="kd">{kmTxt(l.km)}</span> : null}</div>
      </div>
    );
  };
  // Tarjeta de idea: foto grande con corazón; abajo local, plato, precio y distancia.
  const ideaCard = (d: MkPlato, i: number) => {
    return (
      <div key={d.id} className="ide-c" role="button" tabIndex={0} onClick={() => verPlato(d)} onKeyDown={(e) => { if (e.key === "Enter") verPlato(d); }}>
        <div className="ide-ph"><img src={img(d.im, 640)} alt="" loading={i < 4 ? "eager" : "lazy"} onError={() => marcarMala(d.id)} />{favBtn(d)}</div>
        {cuerpo(d, true)}
      </div>
    );
  };
  const ideasBloque = () => {
    const rs = ideas.rondas;
    const r = rondasVis.length ? rondasVis[ronda % rondasVis.length] : [];
    return (
      <div className="sec ide" id="mk-ideas">
        <div className="ide-h">
          <h2>Para ti</h2>
          <button type="button" className="ide-gu" onClick={abrirGustos}><Ic n="gus" s={16} w={2.2} />{perfil ? "Tus gustos" : "Personalizar"}</button>
          {rs.length > 1 ? <button type="button" className="ide-sh" key={ronda} onClick={() => setRonda((x) => x + 1)} aria-label="Ver otras ideas" title="Ver otras ideas"><Ic n="shuf" s={22} w={2.1} /></button> : null}
        </div>
        {r.length ? <div className="ide-g" key={ronda}>{r.map(ideaCard)}</div> : (
          <div className="ide-0">
            {soloPedir ? `Ahora no hay platos para pedir con ${mode === "retiro" ? "retiro" : "despacho"} cerca${nFil ? " con esos filtros" : ""}.` : "No encontramos ideas con esos filtros."}
            {nFil ? <button type="button" className="lnk" onClick={() => setHf({ max: 0, dt: "" })}>Quitar filtros</button> : null}
            {soloPedir ? <button type="button" className="lnk" onClick={() => setMode("despacho")}>Ver todo</button> : null}
          </div>
        )}
      </div>
    );
  };
  const lugarCard = (l: ReturnType<typeof loc>) => (
    <div key={l.id} className="lug-c" role="button" tabIndex={0} onClick={() => openLocal(l.id)} onKeyDown={(e) => { if (e.key === "Enter") openLocal(l.id); }}>
      <div className="lug-ph">{(() => { const f = lugares.fo.get(l.id); return <img src={img(f?.im || l.cover, 640)} alt="" loading="lazy" onError={() => marcarMala(f ? f.id : l.id)} />; })()}</div>
      <h4>{l.n}</h4>
      <div className="lug-m">{[l.com, kmTxt(l.km), l.open ? "" : "Cerrado"].filter(Boolean).join(" · ")}</div>
    </div>
  );
  const lugaresSec = () => (lugares.ls.length >= 3 ? (
    <div className="sec" id="mk-lugares">
      <div className="sh"><h2>{lugares.t}</h2><button type="button" className="vmap" onClick={() => go("", "mapa")}><Ic n="map" s={17} /> Ver mapa <Ic n="arr" s={15} w={2.2} /></button></div>
      <Carrusel cls="rail lugr" n={lugares.ls.length} foto>{lugares.ls.map(lugarCard)}</Carrusel>
    </div>
  ) : null);
  // Tarjeta simple de las secciones de la portada: foto, nombre y «$precio · Local» (o el precio de antes si es oferta).
  const scard = (d: MkPlato) => {
    const pc = pct(d);
    return (
      <div key={d.id} className="sc-c" role="button" tabIndex={0} onClick={() => verPlato(d)} onKeyDown={(e) => { if (e.key === "Enter") verPlato(d); }}>
        <div className="sc-ph"><img src={img(d.im, 640)} alt="" loading="lazy" onError={(e) => { const c = e.currentTarget.closest(".sc-c") as HTMLElement | null; if (c) c.style.display = "none"; }} />{pc >= 5 ? <span className="sc-b">-{pc}%</span> : null}</div>
        {cuerpo(d)}
      </div>
    );
  };
  // Los filtros y la pestaña también se aplican a las secciones.
  const pasa = (d: MkPlato) => !!d.im && (!hf.max || d.p <= hf.max) && (hf.dt !== "VEGAN" || d.dt === "VEGAN") && (hf.dt !== "VEG" || d.dt === "VEGAN" || d.dt === "VEGETARIAN") && (!soloPedir || puedeAgregar(d.l));
  const secS = (id: string, titulo: string, ds0: MkPlato[], ver?: () => void, cls = "", min = 3) => {
    const ds = ds0.filter(pasa);
    if (ds.length < min) return null;
    return (
      <div className="sec scs" id={id}>
        <div className="sh"><h2>{ver ? <button type="button" className="sh-t" onClick={ver}>{titulo}</button> : titulo}</h2>{ver ? <button type="button" className="sh-ar" onClick={ver} aria-label={`Ver todo: ${titulo}`}><Ic n="arr" s={15} w={2} /></button> : null}</div>
        <Carrusel cls={`rail sc${cls}`} n={ds.length} foto>{ds.map(scard)}</Carrusel>
      </div>
    );
  };
  const favDs = favs.map((id) => porId.get(id)).filter((d): d is MkPlato => !!d);
  // Filtros de la portada: precio y preferencias (cómo lo quieres va en las pestañas). Se aplican al tiro.
  // «Tu cuenta»: nombre y correo, favoritos, editar el nombre, cerrar sesión y, abajo, el panel para restaurantes.
  const verFavs = () => { setModal(null); setPila([]); if (favs.length) irA("mk-favs"); else setToast("Todavía no guardas favoritos. Toca el corazón de un plato."); };
  const cuentaModal = () => cta ? (
    <div className="cta">
      <div className="cta-hd">
        <span className="cta-av">{((cta.name || cta.email).trim()[0] || "?").toUpperCase()}</span>
        <div><b>{cta.name || "Tu cuenta"}</b><small>{cta.email}</small></div>
      </div>
      <button type="button" className="cta-r" onClick={abrirGustos}>Mis gustos<span className="cta-c"><small>{perfil ? "Cambiar" : "Cuéntanos"}</small><Ic n="right" s={17} c="#A8A29E" /></span></button>
      <button type="button" className="cta-r" onClick={verFavs}>Tus favoritos<span className="cta-c">{favs.length ? <span className="cta-n">{favs.length}</span> : null}<Ic n="right" s={17} c="#A8A29E" /></span></button>
      {nomEd === null ? (
        <button type="button" className="cta-r" onClick={() => setNomEd(cta.name || "")}>Tus datos<span className="cta-c"><small>Nombre y correo</small><Ic n="right" s={17} c="#A8A29E" /></span></button>
      ) : (
        <form className="cta-ed" onSubmit={(e) => { e.preventDefault(); guardarNom(); }}>
          <label>Tu nombre<input value={nomEd} onChange={(e) => setNomEd(e.target.value)} maxLength={60} autoFocus autoComplete="name" placeholder="Cómo te llamamos" /></label>
          <div className="cta-ml">Correo: <b>{cta.email}</b></div>
          <div className="cta-eb"><button type="button" className="gh" onClick={() => setNomEd(null)}>Cancelar</button><button type="submit" className="btn">Guardar</button></div>
        </form>
      )}
      <div className="cta-sp" />
      <button type="button" className="cta-r cta-out" onClick={salir}>Cerrar sesión</button>
      <a className="cta-pn" href="/entrar">¿Tienes un restaurante? <b>Entra a tu panel</b></a>
    </div>
  ) : null;
  const filModal = () => (
    <div className="flm">
      <h2>Filtros</h2>
      <h3>Precio</h3>
      <div className="flr">{[0, 5000, 8000, 12000].map((v) => <button type="button" key={v} className={`chip${hf.max === v ? " on" : ""}`} onClick={() => setHf((x) => ({ ...x, max: v }))}>{v ? `Hasta ${$$(v)}` : "Cualquiera"}</button>)}</div>
      <h3>Preferencias</h3>
      <div className="flr">
        <button type="button" className={`chip${hf.dt === "VEGAN" ? " on" : ""}`} onClick={() => setHf((x) => ({ ...x, dt: x.dt === "VEGAN" ? "" : "VEGAN" }))}><Leaf /> Vegano</button>
        <button type="button" className={`chip${hf.dt === "VEG" ? " on" : ""}`} onClick={() => setHf((x) => ({ ...x, dt: x.dt === "VEG" ? "" : "VEG" }))}><Leaf /> Vegetariano</button>
      </div>
      <div className="flb">
        <button type="button" className="gh" onClick={() => setHf({ max: 0, dt: "" })} disabled={!nFil}>Limpiar</button>
        <button type="button" className="btn" onClick={() => setModal(null)}>Listo</button>
      </div>
    </div>
  );
  const irA = (id: string) => {
    setMenu(false);
    if (view !== "inicio") home();
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 90);
  };
  const conCarrito = cartIds.length > 0 && mode !== "local";
  const mcard = (k: string) => {
    const l = loc(k); const ok = canOrder(k); const pr = minPor.m.get(k); const n = q ? minPor.n.get(k) || 0 : 0;
    return (
      <div key={k} data-id={k} className={`mcd${sel === k ? " on" : ""}`} onClick={() => setSel(k)}>
        {logo(l, 46)}
        <div className="mi2">
          <b className="ell">{l.n}</b>
          {meta(k)}
          <div className="mq ell">{q && n ? `${n} ${n === 1 ? "plato" : "platos"} con «${q}»` : l.cats.slice(0, 3).join(" · ")}{pr ? <> · desde <b>{$$(pr)}</b></> : null}</div>
        </div>
        <button className={ok ? "btn" : "gh"} onClick={(e) => { e.stopPropagation(); openLocal(k); }}>{ok ? "Pedir" : "Ver carta"}</button>
      </div>
    );
  };
  const mapChips = (
    <>
      {locChip("fm-lc")}
      {mode !== "local" ? <button className={`chip${f.onl ? " on" : ""}`} onClick={() => toggleF("onl")}><Ic n="bag" s={14} w={2.2} /> Pide online{f.onl ? <Ic n="x" s={12} c="#A86E00" w={2.8} /> : null}</button> : null}
      {mode !== "local" ? <button className={`chip${f.abierto ? " on" : ""}`} onClick={() => toggleF("abierto")}>Abierto ahora{f.abierto ? <Ic n="x" s={12} c="#A86E00" w={2.8} /> : null}</button> : null}
      {antojos.slice(0, 5).map((a) => <button key={a.k} className={`chip${norm(q) === a.k ? " on" : ""}`} onClick={() => go(norm(q) === a.k ? "" : a.k, "mapa")}>{a.n}</button>)}
    </>
  );
  const mapaVista = () => (
    <div className="fmap">
      <div className="fm-map">
        {!gFail && data.mapsKey ? (
          <GMapa
            apiKey={data.mapsKey} center={place} pins={pinsDe(mapIds, true)} sel={sel} yo={yo} yoKey={yoKey}
            onSel={(id) => setSel(id)} onMapClick={() => setSel(null)} zoomCtl={!narrow}
            fitKey={`${place.lat},${place.lng}|${q}|${mode}|${f.onl}|${f.abierto}|${reFit}`} fitIds={q ? mapIds.slice(0, 12) : undefined}
            pad={narrow ? { top: 124, right: 24, bottom: 130, left: 24 } : { top: 84, right: 48, bottom: 40, left: 48 }}
            onFail={() => setGFail(true)}
          />
        ) : <div className="map">{mapBox(mapIds.slice(0, 45), "full")}</div>}
      </div>
      <div className="fm-top">
        <div className="fm-row">
          <button className="fm-b" onClick={cerrarMapa} aria-label="Volver"><Ic n="back" s={22} /></button>
          <form className="fm-s" onSubmit={(e) => { e.preventDefault(); go(qIn.trim(), "mapa"); }}>
            <Ic n="search" s={18} c="#A8A29E" />
            <input value={qIn} onChange={(e) => setQIn(e.target.value)} enterKeyHint="search" placeholder="Busca un plato en el mapa" aria-label="Buscar en el mapa" />
            {q ? <button type="button" aria-label="Borrar búsqueda" onClick={() => go("", "mapa")}><Ic n="x" s={16} c="#78716C" /></button> : null}
          </form>
          {mode !== "local" ? <button className="fm-b fm-cart" onClick={() => setModal({ k: "cart" })} aria-label="Ver mis pedidos"><Ic n="bag" s={19} />{cartIds.length ? <span>{cartIds.length}</span> : null}</button> : null}
        </div>
        <div className="chips">{mapChips}</div>
      </div>
      <div className="fm-locw">{locBtn()}</div>
      <button className={`fm-b fm-me${yo ? " on" : ""}`} onClick={irAMi} aria-label="Ir a mi ubicación"><Ic n="gps" s={20} c={yo ? "#2563EB" : "#57534E"} /></button>
      <div className="fm-list" ref={carRef} onScroll={onCarScroll}>
        <div className="fm-h">{mapIds.length} {mapIds.length === 1 ? "local" : "locales"}{q ? ` con «${q}»` : ` cerca de ${short}`}</div>
        {mapIds.map((k) => mcard(k))}
        {!mapIds.length ? <div className="mcd fm-empty"><div className="mi2"><b>No hay locales con «{q}» cerca.</b><div className="mq">Prueba con otro plato o mueve tu ubicación.</div></div></div> : null}
      </div>
    </div>
  );
  const drawer = () => (
    <div className="drw" onClick={() => setMenu(false)}>
      <nav className="dpn" aria-label="Menú" onClick={(e) => e.stopPropagation()}>
        <div className="dh">
          <a className="qc" href="/demo" onClick={(e) => { e.preventDefault(); home(); }}><img src="/logo.png" alt="" /><span>Quiero<b>Comer</b></span></a>
          <button className="dx" onClick={() => setMenu(false)} aria-label="Cerrar menú"><Ic n="x" s={20} /></button>
        </div>
        <div className="dbody">
          {locBtn("dloc")}
          <h6>Descubre</h6>
          <button onClick={home}><Ic n="home" />Inicio</button>
          <button onClick={() => { setMenu(false); setModal({ k: cta ? "cuenta" : "login" }); }}><Ic n="user" />{cta ? "Tu cuenta" : "Entrar con tu correo"}</button>
          <button onClick={abrirGustos}><Ic n="gus" />Mis gustos</button>
          {favs.length ? <button onClick={() => irA("mk-favs")}><Ic n="heart" />Tus favoritos <span className="dn">{favs.length}</span></button> : null}
          <button onClick={() => { setMenu(false); go("", "mapa"); }}><Ic n="map" />Mapa de locales</button>
          {rank.por.chile.length ? <button onClick={() => { setMenu(false); abrirVista("mas"); }}><Fire s={18} />Lo más pedido</button> : null}
          {ofertas.length >= 2 ? <button onClick={() => irA("mk-ofertas")}><Ic n="tag" />Ofertas hoy</button> : null}
          {mode !== "local" ? <button onClick={() => { setMenu(false); setF((x) => ({ ...x, onl: true })); go(""); }}><Ic n="bag" />Pide online</button> : null}
          {conCarrito ? <button onClick={() => { setMenu(false); setModal({ k: "cart" }); }}><Ic n="bag" />Mis pedidos <span className="dn">{cartIds.length}</span></button> : null}
          {/* Para restaurantes: solo entrar al panel y ver de qué se trata (dueño, dic 2026). */}
          <h6>Para restaurantes</h6>
          <a href="/entrar"><Ic n="user" />Ingresar a mi panel</a>
          <a href="/"><Ic n="store" />Cómo funciona QuieroComer</a>
          {/* Contacto al final (dueño, dic 2026): página propia del marketplace con formulario. */}
          <div className="dsep" />
          <a href="/demo/contacto"><Ic n="help" />Contacto</a>
        </div>
      </nav>
    </div>
  );
  // ── Lo más pedido: página completa tipo «Más vendidos» de Mercado Libre ──
  // Zona (cerca, tu comuna, Santiago, Chile) y categoría; cada plato con su puesto en una pastilla sobre la foto.
  const masVista = () => {
    const zona: Zona = mz && rank.por[mz].length ? mz : (["cerca", "stgo", "chile"] as Zona[]).find((z) => rank.por[z].length >= 6) || "chile";
    const enZona = rank.por[zona];
    const cats = ANTOJOS.map(([n], i) => ({ i, n, c: enZona.filter((d) => antIdx.get(d.id) === i).length })).filter((x) => x.c > 0).sort((a, b) => b.c - a.c);
    const cat = mc >= 0 && cats.some((x) => x.i === mc) ? mc : -1;
    const lista = cat >= 0 ? enZona.filter((d) => antIdx.get(d.id) === cat) : enZona;
    // En «Todo», el primero de cada categoría (con al menos 3 platos) lleva «Más pedido en …».
    const enCat = new Map<string, string>();
    if (cat < 0) {
      const vis = new Set<number>();
      for (const d of enZona) {
        const i = antIdx.get(d.id) ?? -1;
        if (i < 0 || vis.has(i) || (cats.find((x) => x.i === i)?.c ?? 0) < 3) continue;
        vis.add(i); if (d !== enZona[0]) enCat.set(d.id, ANTOJOS[i][0]); // el n.º 1 ya dice «Más pedido»
      }
    }
    const zonas: [Zona, string][] = [["cerca", "Cerca de ti"], ["comuna", rank.comuna === "Santiago" ? "Santiago Centro" : rank.comuna], ["stgo", "Santiago"], ["chile", "Chile"]];
    const dondeTx = zona === "cerca" ? <>cerca de <button className="lnk" onClick={abrirWhere}>{short}</button></> : zona === "comuna" ? <>en <button className="lnk" onClick={abrirWhere}>{rank.comuna}</button></> : zona === "stgo" ? "en Santiago" : "en todo Chile";
    return (
      <main className="mas">
        <div className="w">
          <nav className="bc onlyd" aria-label="Ruta"><a onClick={home}>Inicio</a><Ic n="right" s={12} c="#A8A29E" w={2.4} /><span>Lo más pedido</span></nav>
          <div className="mh">
            <h1>Lo más pedido{cat >= 0 ? <> en {ANTOJOS[cat][0]}</> : null}</h1>
            <p>Según pedidos reales · {dondeTx}</p>
          </div>
          <div className="mz" role="tablist" aria-label="Zona">
            {zonas.filter(([k, n]) => n && rank.por[k].length).map(([k, n]) => <button key={k} role="tab" aria-selected={zona === k} className={zona === k ? "on" : ""} onClick={() => { setMz(k); setNMas(40); }}>{n}</button>)}
          </div>
          {cats.length > 1 ? (
            <div className="chips mcat">
              <button className={`chip${cat < 0 ? " on" : ""}`} onClick={() => { setMc(-1); setNMas(40); }}>Todo</button>
              {cats.map((x) => <button key={x.i} className={`chip${cat === x.i ? " on" : ""}`} onClick={() => { setMc(x.i); setNMas(40); }}>{x.n}</button>)}
            </div>
          ) : null}
          {lista.length ? (
            <>
              <div className="mg">{lista.slice(0, nMas).map((d, i) => dcard(d, i + 1, true, enCat.get(d.id) || ""))}</div>
              {lista.length > nMas ? <button className="gh mmore" onClick={() => setNMas((n) => n + 40)}>Ver más platos ({lista.length - nMas})</button> : null}
            </>
          ) : <div className="empty">Todavía no hay suficientes pedidos en esta zona.</div>}
        </div>
      </main>
    );
  };
  const footer = () => (
    <footer className="ft">
      <div className="w">
        <div className="ftg">
          <div className="fb">
            <a className="qc" href="/demo" onClick={(e) => { e.preventDefault(); home(); }}><img src="/logo.png" alt="" /><span>Quiero<b>Comer</b></span></a>
            <p>Descubre qué y dónde comer. Platos, precios y horarios reales de cada local, y pides directo, sin intermediarios.</p>
          </div>
          <div className="fc"><h6>Descubre</h6>
            <button onClick={() => go("")}>Buscar platos</button>
            <button onClick={() => go("", "mapa")}>Mapa de locales</button>
            {rank.por.chile.length ? <button onClick={() => abrirVista("mas")}>Lo más pedido</button> : null}
            {ofertas.length >= 2 ? <button onClick={() => irA("mk-ofertas")}>Ofertas hoy</button> : null}
          </div>
          <div className="fc"><h6>Para restaurantes</h6>
            <a href="/entrar">Ingresar a mi panel</a>
            <a href="/">Cómo funciona</a>
          </div>
          <div className="fc"><h6>QuieroComer</h6>
            <a href="/demo/contacto">Contacto</a>
          </div>
        </div>
        <div className="fl"><span>© {data.generado.slice(0, 4)} QuieroComer · Hecho en Chile</span></div>
      </div>
    </footer>
  );

  return (
    <div className={`mk${rev ? " rev" : ""}`}>
      {base !== "inicio" ? (
        <header className="top">
          <div className="w">
            <button className="hb onlym" onClick={home} aria-label="Volver"><Ic n="back" s={22} /></button>
            <button className="hb onlyd" onClick={() => setMenu(true)} aria-label="Abrir menú"><span className="mn2" aria-hidden="true" /></button>
            <a className="qc onlyd" href="/demo" onClick={(e) => { e.preventDefault(); home(); }} aria-label="QuieroComer, inicio"><img src="/logo.png" alt="" /><span>Quiero<b>Comer</b></span></a>
            <form className="sbox" onSubmit={(e) => { e.preventDefault(); go(qIn, tab); }}>
              <Ic n="search" s={18} c="#A8A29E" />
              <input value={qIn} onChange={(e) => setQIn(e.target.value)} enterKeyHint="search" placeholder="Plato, ingrediente o local" aria-label="Buscar" />
            </form>
            {locBtn("onlyd rs")}
            {cartIco}
            {cartBtn}
            {usrBtn("onlyd")}
          </div>
        </header>
      ) : (
        <header className={`top hi${topSc ? " sc" : ""}${topPg ? " pg" : ""}`}>
          <div className="w">
            <div className="hl1">
              <button className="hb" onClick={() => setMenu(true)} aria-label="Abrir menú"><span className="mn2" aria-hidden="true" /></button>
              <a className="qc" href="/demo" onClick={(e) => { e.preventDefault(); home(); }} aria-label="QuieroComer, inicio"><img src="/logo.png" alt="" /><span>Quiero<b>Comer</b></span></a>
            </div>
            {locBtn("hl")}
            <div className="hsr">
              <a className="qc qcp" href="/demo" onClick={(e) => { e.preventDefault(); scrollTo({ top: 0, behavior: "smooth" }); }} aria-label="QuieroComer, volver arriba" tabIndex={topPg ? 0 : -1}><img src="/logo.png" alt="" /></a>
              <form className="sbox" onSubmit={(e) => { e.preventDefault(); go(qIn); }}>
                <Ic n="search" s={18} c="#A8A29E" />
                <input ref={setBusEl} value={qIn} onChange={(e) => setQIn(e.target.value)} enterKeyHint="search" placeholder={busPh} aria-label="¿Qué quieres comer? Busca platos o restaurantes" />
                {/* Celular: la ubicación va dentro del buscador (opción D); en el computador sigue al lado del logo */}
                <span className="sdv" aria-hidden="true" />
                {locBtn("sloc")}
                <button type="button" className="sfil" onClick={() => setModal({ k: "fil" })} aria-label={nFil ? `Filtros (${nFil})` : "Filtros"}><Ic n="fil" s={19} />{nFil ? <span>{nFil}</span> : null}</button>
              </form>
              <div className="hrp">{cartIco}{usrBtn("", topPg ? 0 : -1)}</div>
            </div>
            <div className="hr1">
              {cartIco}
              {cartBtn}
              {usrBtn("usr")}
            </div>
          </div>
        </header>
      )}

      {base === "inicio" ? (
        <main>
          <div className="w">
            {valorarCard()}
            {mode === "local" ? lugaresSec() : null}
            {ideasBloque()}
            {favDs.length ? (
              <div className="sec scs" id="mk-favs">
                <div className="sh"><h2>Tus favoritos</h2></div>
                <Carrusel cls="rail sc" n={favDs.length} foto>{favDs.map(scard)}</Carrusel>
              </div>
            ) : null}
            {secciones.volver.length ? seccion("mk-volver", "Volver a pedir", "Lo que ya pediste, a un toque", secciones.volver) : null}
            {mode === "local" || soloPedir ? null : lugaresSec()}
            {ordenSec.map((k) => (
              k === "mas" ? secS("mk-mas", "Lo más pedido cerca de ti", secciones.masPedido, () => abrirVista("mas"))
              : k === "ofertas" ? secS("mk-ofertas", "Ofertas de hoy", ofertas, () => go("ofertas"), " sc4", 2)
              : k === "dulce" ? secS("mk-dulce", "Algo dulce", secciones.dulces.filter((d) => d.p <= 15000), () => go("postre"))
              : null
            ))}

            {feedCols.length || (cols && muroGustos) ? (
              <div className="sec feed" id="mk-feed">
                <div className="sh"><h2>Sigue descubriendo</h2></div>
                {feedCols.length ? <div className="fcols" ref={fcolsRef}>{feedCols.map((c, i) => <div className="fcol" key={i}>{c.map((x) => pin(x))}</div>)}</div> : null}
                {!feedFin ? <div ref={feedEnd} className="fload" aria-hidden="true"><i /><i /><i /></div>
                  : muroGustos ? <div className="fin-g"><b>{feed.length ? "Eso es todo de tus gustos por ahora" : "No encontramos platos de tus gustos cerca"}</b>Suma otros gustos y te mostramos más.<br /><button type="button" onClick={abrirGustos}>Editar mis gustos</button></div> : null}
              </div>
            ) : null}
          </div>
        </main>
      ) : base === "mas" ? masVista() : (
        <main>
          <div className="w">
            <div className="rbar">
              <div className="chips">{locChip("onlym")}{fchips.map(([k, n, on]) => <button key={k} className={`chip${on ? " on" : ""}`} onClick={() => { if ((k === "veg" || k === "vgt") && on && !f[k]) { go(q.replace(/\bvegan[oa]s?\b|\bvegetarian[oa]s?\b/gi, "").trim(), tab); return; } toggleF(k); }}>{n}{on ? <Ic n="x" s={12} c="#A86E00" w={2.8} /> : null}</button>)}</div>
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
                <div className="tabs">
                  {([["platos", `Platos (${res.list.length})`], ["locales", `Por local (${ids.length})`]] as [Tab, string][]).map(([k, n]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{n}</button>)}
                  <button onClick={() => abrirVista("mapa")}><Ic n="map" s={15} /> Mapa</button>
                </div>
                <div className="cnt-r">
                  <div className="cnt">{res.list.length} platos <span>en {ids.length} locales</span></div>
                  {tab === "platos" ? (
                    <label className="ord"><Ic n="sort" s={14} c="#78716C" w={2.4} />
                      <select value={orden} onChange={(e) => { setOrden(e.target.value as typeof orden); setNVer(48); }} aria-label="Ordenar platos">
                        <option value="rec">Recomendados</option>
                        <option value="cerca">Más cerca</option>
                        <option value="barato">Menor precio</option>
                        <option value="caro">Mayor precio</option>
                        <option value="valor">Mejor valorados</option>
                      </select>
                      <Ic n="chev" s={13} c="#78716C" w={2.4} />
                    </label>
                  ) : null}
                </div>
                {!res.list.length ? (
                  <div className="empty">No encontramos platos con esa búsqueda.<br /><button className="lnk" style={{ marginTop: 8 }} onClick={() => { setF({ max: 0, veg: false, vgt: false, abierto: false, onl: false }); go(""); }}>Ver todos los platos</button></div>
                ) : tab === "platos" ? (
                  <>
                    <div className="list">{split(res.list.slice(0, nVer), (d) => loc(d.l).cli, (d) => ritem(d))}</div>
                    {res.list.length > nVer ? <button className="gh" style={{ width: "100%", marginTop: 14 }} onClick={() => setNVer((n) => n + 48)}>Ver más platos ({res.list.length - nVer})</button> : null}
                  </>
                ) : (
                  split(ids.slice(0, 40), (k) => loc(k).cli, (k) => {
                    const l = loc(k); const ds = res.list.filter((d) => d.l === k).slice(0, 12);
                    return (
                      <div className="grp" key={k}>
                        <div className="grh" onClick={() => openLocal(k)}>{logo(l, 44)}<div style={{ minWidth: 0 }}><div className="nm"><h3 className="ell">{l.n}</h3>{stB(k)}{l.veg ? <span className="veg"><Leaf />Vegano</span> : null}</div>{meta(k)}</div></div>
                        <div className="rail">{ds.map((d) => dcard(d, 0, false))}</div>
                        {!l.cli && mode !== "local" ? (
                          <div className="acts"><a className="gh" href={mapsUrl(l)} target="_blank" rel="noopener noreferrer"><Ic n="nav" s={15} /> Cómo llegar</a><button className="gh" onClick={() => openLocal(k)}><Ic n="book" s={15} /> Ver carta</button></div>
                        ) : <a className="lnk" onClick={() => openLocal(k)} style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 8 }}>Ver toda la carta <Ic n="right" s={14} c="#A86E00" w={2.6} /></a>}
                      </div>
                    );
                  })
                )}
              </section>
              <aside className="panel"><div className="in">{cartInner()}</div></aside>
            </div>
          </div>
        </main>
      )}

      {base !== "inicio" || feedFin ? footer() : null}

      {view === "mapa" ? mapaVista() : null}
      {base === "inicio" && view !== "mapa" && (mapaF || subir) ? (
        <div className="flt">
          <button type="button" className="vmp" onClick={() => go("", "mapa")}><Ic n="map" s={17} c="#57534E" w={2} />Ver mapa</button>
          {subir ? <button type="button" className="vup2" onClick={() => scrollTo({ top: 0, behavior: "smooth" })} aria-label="Volver arriba" title="Volver arriba"><Ic n="up" s={18} w={2.4} /></button> : null}
        </div>
      ) : null}

      {menu ? drawer() : null}

      {pila.length ? fichas() : null}

      {modal ? (
        <div className={`mod${modal.k === "cart" ? " mcart" : modal.k === "login" ? " mlg" : modal.k === "cuenta" ? " mcta" : modal.k === "gustos" ? " mgu" : ""}`} onClick={() => { setModal(null); setNomEd(null); }}>
          <div className="mbox" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <button className="mx" onClick={() => setModal(null)} aria-label="Cerrar"><Ic n="x" s={18} /></button>
            {modal.k === "where" ? whereModal() : modal.k === "fil" ? filModal() : modal.k === "login" ? <LoginCliente foto={modal.d ? img(modal.d.im, 384) : undefined} pago={modal.pagar ? loc(modal.pagar).n : undefined}
                onOk={(u) => { const lid = modal.pagar; entro(u, modal.d).then(() => { if (lid) pedir(lid, true); }); }}
                onSinCuenta={modal.pagar ? () => { const lid = modal.pagar!; setModal(null); pedir(lid, true); } : undefined} onGustos={abrirGustos} /> : modal.k === "cuenta" ? cuentaModal()
              : modal.k === "gustos" ? <GustosDemo opciones={opcionesGusto()} inicial={perfil} onListo={guardarGustos} onOmitir={modal.primera && !perfil ? () => setModal(null) : undefined} /> : modal.k === "opts" ? <OptsModal key={modal.prod.id} prod={modal.prod} localName={loc(modal.plato.l).n} onAdd={(it) => { addLine(modal.plato.l, it); setModal(null); }} /> : cartInner()}
          </div>
        </div>
      ) : null}

      {toast ? <div className="toast" role="status" onClick={() => setToast(null)}>{toast}</div> : null}
      {armando ? (
        <div className="arm" role="status" aria-live="polite">
          <div className="arm-c">
            <div className="arm-f">{armando.map((u, i) => <img key={u} src={u} alt="" style={{ animationDelay: `${i * 0.1}s` }} />)}</div>
            <b>Armando tu inicio</b>
            <small>Con lo que te gusta</small>
            <span className="arm-p"><i /></span>
          </div>
        </div>
      ) : null}
      {/* «Guardamos tus gustos» ya no se muestra (dueño, dic 2026). */}{gusT && !toast ? (
        <div className="ftoast gtoast" role="status" key={gusT} onClick={() => setGusT(0)}>
          <span className="gti" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5" /></svg></span>
          <span className="ftx"><b>Guardamos tus gustos</b><small>Tu inicio ya se ajustó a ti</small></span>
          <button type="button" className="fta" onClick={(e) => { e.stopPropagation(); setGusT(0); setModal({ k: "gustos" }); }}>Editar</button>
        </div>
      ) : null}
      {favT && !toast && !gusT ? (
        <div className="ftoast" role="status" key={favT.k}>
          <span className="fti"><img src={img(favT.d.im, 128)} alt="" className={favT.on ? "" : "off"} /><b><Corazon s={13} on={favT.on} /></b></span>
          <span className="ftx"><b>{favT.on ? "Guardado en Favoritos" : "Quitado de Favoritos"}</b><small>{favT.d.n} · {loc(favT.d.l).n}</small></span>
          <button type="button" className="fta" onClick={() => { const t = favT; setFavT(null); if (t.on) { setPila([]); irA("mk-favs"); } else marcarFav(t.d, true); }}>{favT.on ? "Ver" : "Deshacer"}</button>
        </div>
      ) : null}
    </div>
  );
}

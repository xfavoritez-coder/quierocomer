"use client";
// Vitrina de un módulo sin activar (004 · «Vitrina de módulos sin activar», prototipo `UP` / `upPage`).
// Portada → escenario con el celular mostrando SU local y SUS productos de Mi carta → Todo lo que trae →
// Se conecta con todo → Listo en 3 pasos → Cierre. «Activar» abre la confirmación y lleva a Mi suscripción
// con el módulo marcado: ahí se ve el precio final y se paga (o se empieza la prueba) con el flujo de siempre.
import Beneficios from "@/components/v2/modulos/Beneficios";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Clock } from "lucide-react";
import { fmt } from "@/components/v2/ui";
import { type ModDef, type SubData, type Local, precio, planesDe, hrefAgregar, esProximamente, CON_PRUEBA, addonDe } from "./catalogo";
import { PRODUCTOS_CAT, aplicarPrecios, idCatalogo, modulo, seleccionDe, type ModuloId } from "@/lib/precios/catalogo";
import type { Prod } from "./useModulos";
import PagarApp from "./PagarApp";

const IVA = 0.19;
const PANT = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-");

export function useQuery(key: string): [string | null, (v: string | null) => void] {
  const [v, setV] = useState<string | null>(null);
  useEffect(() => {
    const leer = () => setV(new URLSearchParams(window.location.search).get(key));
    leer(); window.addEventListener("popstate", leer); return () => window.removeEventListener("popstate", leer);
  }, [key]);
  const set = (nv: string | null) => {
    const u = new URL(window.location.href);
    if (nv == null) u.searchParams.delete(key); else u.searchParams.set(key, nv);
    // Se conserva el estado del router (sin él Next lo trata como otra página y la primera vez sube al
    // inicio) y, por si acaso, la posición del scroll.
    const y = window.scrollY;
    window.history.replaceState(window.history.state, "", u.pathname + u.search); setV(nv);
    requestAnimationFrame(() => { if (Math.abs(window.scrollY - y) > 2) window.scrollTo({ top: y }); });
  };
  return [v, set];
}

/** `elegir`: dentro de Mi suscripción el botón no abre la activación, marca (o lleva a) el ítem en la selección. */
export type Elegir = { label: string; on: () => void; listo?: boolean };
export function Vitrina({ m, local, sub, prods, canAct, enPlan, elegir }: { m: ModDef; local?: Local; sub: SubData | null; prods: Prod[] | null; canAct: boolean; enPlan: boolean; elegir?: Elegir }) {
  const v = m.vitrina!;
  const Icon = m.icon;
  const [pq, setPq] = useQuery("pantalla");
  const tab = Math.max(0, v.tabs.findIndex((t) => PANT(t) === pq));
  const [act, setAct] = useQuery("activar");
  const p = precio(m, sub);
  // Mi App (dueño, dic 2026): el ejemplo del celular es siempre Hand Roll, con su logo y sus platos.
  const demo = m.slug === "app";
  const muestra: Local | undefined = demo ? { ...(local as Local), name: "Hand Roll", logoUrl: HR_LOGO } : local;
  const nombre = muestra?.name || "Tu local";
  const items: Prod[] = demo ? HR_PRODS : prods && prods.length ? prods : EJ.map((n, i) => ({ id: "e" + i, name: n[0], price: n[1], foto: null }));
  const precioTxt = p ? `${p.desde ? "Desde " : ""}${fmt(p.neto)}/mes + IVA${p.unico ? ` + ${fmt(p.unico)} pago único` : ""}` : null;
  const soon = esProximamente(m, sub);
  const abrirAct = () => setAct("1");
  // App (dic 2026): se paga en Mi suscripción; una vez pagada mostramos que la estamos creando.
  const [solApp, setSolApp] = useState<{ at: string; telefono: string | null } | null>(null);
  const [pagoApp, setPagoApp] = useState<"ok" | "pendiente" | "error" | null>(null);
  const cargarSol = useCallback(() => {
    if (m.slug !== "app" || !local?.id) return;
    fetch(`/api/panel/app/solicitud?restaurantId=${local.id}`).then((x) => (x.ok ? x.json() : null)).then((j) => setSolApp(j?.solicitud || null)).catch(() => {});
  }, [m.slug, local?.id]);
  useEffect(() => { cargarSol(); }, [cargarSol]);
  // Vuelta de Flow (Mi suscripción nos trae con ?pago=): si la app venía en su plan, se pide aquí (el servidor revisa
  // que esté pagada y al día); si era el módulo, el cobro ya la deja pedida. Se vuelve a consultar unos segundos.
  useEffect(() => {
    if (m.slug !== "app" || !local?.id) return;
    const u = new URL(window.location.href); const pg = u.searchParams.get("pago");
    if (pg !== "ok" && pg !== "pendiente" && pg !== "error") return;
    setPagoApp(pg); u.searchParams.delete("pago"); window.history.replaceState(window.history.state, "", u.pathname + u.search);
    if (pg === "error") return;
    const pedir = () => fetch("/api/panel/app/solicitud", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: local.id }) }).catch(() => null).then(() => cargarSol());
    pedir(); const t = [setTimeout(pedir, 5000), setTimeout(pedir, 15000)];
    return () => t.forEach(clearTimeout);
  }, [m.slug, local?.id, cargarSol]);
  // Prueba gratis de 7 días (dic 2026): Tienda online, Punto de venta, Inventario y Finanzas.
  const prueba = local?.pruebas?.[m.slug];
  const ofrecePrueba = !!local && CON_PRUEBA.includes(m.slug) && canAct && !soon && !elegir && !enPlan && !prueba;
  const [probando, setProbando] = useState(false);
  const [errPrueba, setErrPrueba] = useState<string | null>(null);
  const probar = async () => {
    if (!local || probando) return;
    setProbando(true); setErrPrueba(null);
    const r = await fetch("/api/panel/pruebas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: local.id, modulo: m.slug }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) { setProbando(false); setErrPrueba(j.error || "No se pudo empezar la prueba. Intenta de nuevo."); return; }
    // Recarga completa: el menú y los permisos se leen de nuevo con el módulo encendido.
    window.location.href = m.abrir || "/panel";
  };

  const cta = (grande = true) => elegir
    ? <button type="button" className={`q-btn ${elegir.listo ? "q-ghost" : "q-pri"}${grande ? " vt-xl" : ""}`} onClick={elegir.on}>{elegir.listo && <Check />}{elegir.label}</button>
    : soon
    ? <span className={`q-btn vt-soon-btn${grande ? " vt-xl" : ""}`} aria-disabled="true"><Clock />Próximamente</span>
    : !canAct
    ? <p className="vt-ask">Pídele al dueño del local que lo active desde Mi suscripción.</p>
    : ofrecePrueba
      ? <><button type="button" className={`q-btn q-pri${grande ? " vt-xl" : ""}`} disabled={probando} onClick={probar}>{probando ? "Activando prueba…" : "Probar 7 días gratis"}</button>
          <button type="button" className={`q-btn q-ghost${grande ? " vt-xl" : ""}`} onClick={abrirAct}>Activar {m.nombre}</button></>
    : m.cobro
      ? <button type="button" className={`q-btn q-pri${grande ? " vt-xl" : ""}`} onClick={abrirAct}>Activar {m.nombre}</button>
      : m.slug === "app"
      ? <button type="button" className={`q-btn q-pri${grande ? " vt-xl" : ""}`} onClick={abrirAct}>Quiero mi app</button>
      : <a className={`q-btn q-pri${grande ? " vt-xl" : ""}`} href="/panel/ayuda">Activar {m.nombre}</a>;

  return (
    <div className="vt">
      <section className="vt-hero">
        <div className="vt-badge"><Icon />{m.nombre}</div>
        <h1 className="vt-h">{v.h}</h1>
        <p className="vt-sub">{v.sub}</p>
        {solApp && <div className="vt-proc"><span className="vt-proc-i"><Clock /></span><div><b>Estamos creando tu app</b>
          <p>Recibimos tu pago. Armar tu app con tu logo y publicarla en App Store y Google Play toma unos días; te avisamos apenas esté lista.</p>
          <p>Si necesitamos algo, te contactamos al <b>{solApp.telefono || "teléfono de tu local"}</b>. Si quieres cambiarlo, hazlo en <a href="/panel/configuracion/general">Configuración › Mi restaurante</a>.</p></div></div>}
        {!solApp && enPlan && !elegir && <p className="vt-enplan">Ya lo tienes en tu plan. Si aún no lo ves en tu menú, <a href="/panel/ayuda">escríbenos</a> y lo dejamos listo.</p>}
        {!enPlan && !solApp && <div className="vt-cta">{cta()}{m.slug === "tienda-online" && local?.slug
          ? <a className="q-btn q-ghost vt-xl" href={`/api/panel/vista-tienda?slug=${encodeURIComponent(local.slug)}`} target="_blank" rel="noopener">Prueba tu tienda ↗</a>
          : null}</div>}
        {pagoApp && !solApp && <p className="vt-enplan" style={pagoApp === "error" ? { color: "#B91C1C" } : undefined}>{pagoApp === "error" ? "El pago no se completó. No se cobró nada: puedes intentarlo de nuevo." : "¡Recibimos tu pago! Lo estamos confirmando; en unos segundos ves aquí que empezamos tu app."}</p>}
        {prueba?.estado === "terminada" && !enPlan && <p className="vt-enplan">Tu prueba gratis terminó. Todo lo que configuraste quedó guardado: actívalo y sigue donde quedaste.</p>}
        {errPrueba && <p className="vt-enplan" style={{ color: "#B91C1C" }}>{errPrueba}</p>}
        {ofrecePrueba && <p className="vt-fine"><b>7 días gratis</b> · sin tarjeta</p>}
        {!enPlan && !solApp && !elegir && !ofrecePrueba && <p className="vt-fine">{soon ? <>Estamos terminando este módulo{precioTxt ? <> · <b>{precioTxt}</b></> : ""} · te avisamos apenas puedas activarlo</> : m.cobro ? <>{precioTxt ? <><b>{precioTxt}</b> · </> : ""}<span className="vt-nw">se suma a tu plan · sin permanencia</span></> : m.slug === "app" && precioTxt ? <><b>{precioTxt}</b> · <span className="vt-nw">la implementación se paga una sola vez</span></> : "Lo dejamos activo contigo · sin instalar nada"}</p>}
      </section>

      <section className="vt-stage">
        <div className="vt-cap">{demo ? <>Ejemplo real · <b>{nombre}</b></> : <>Así se vería, <b>con tu carta de hoy</b> · {nombre}</>}</div>
        <div className="vt-tabs" role="tablist">
          {v.tabs.map((t, i) => <button type="button" role="tab" aria-selected={i === tab} key={t} className={i === tab ? "vt-on" : ""} onClick={() => setPq(i ? PANT(t) : null)}>{t}</button>)}
        </div>
        <div className="vt-ph"><div className="vt-notch" /><div className="vt-scr" key={tab}><Pantalla slug={m.slug} tab={tab} local={muestra} items={items} /></div></div>
        {v.fc.map(([a, b], i) => <div key={a} className={`vt-fc ${i ? "vt-r" : "vt-l"}`}><span className="vt-dot" /><div><b>{a}</b><small>{i === 0 && m.slug === "tienda-online" ? `${b} · ${fmt(items[0].price + (items[1]?.price || 0))}` : i === 1 && m.slug === "menu-digital" ? items[0].name : b}</small></div></div>)}
      </section>

      <h2 className="vt-st">Todo lo que trae</h2>
      <p className="vt-sd">Pensado para restaurantes como el tuyo, conectado con lo que ya usas.</p>
      <Beneficios items={v.feats.map(([e, a, b]) => [e, a, m.slug === "tienda-online" && a === "Tu propio link" && local?.slug ? `quierocomer.com/ecommerce/${local.slug}, o tu propio dominio si ya tienes uno.` : b])} />

      <h2 className="vt-st">Se conecta con todo</h2>
      <p className="vt-sd">Usa tu misma carta, tus mismos clientes y tus mismos reportes. Nada que mantener por separado.</p>
      <div className="vt-flow">{v.flow.map((x, i) => <span key={x} className="vt-fl">{i > 0 && <i>→</i>}<span className={x === v.hl ? "vt-hl" : ""}>{x}</span></span>)}</div>

      <h2 className="vt-st">Listo en 3 pasos</h2>
      <p className="vt-sd">Sin instalar nada.</p>
      <ol className="vt-steps">{v.steps.map(([a, b], i) => <li key={a} className={i === v.steps.length - 1 ? "vt-last" : ""}><b className="vt-n">{i === v.steps.length - 1 ? <Check /> : i + 1}</b><div><h3>{a}</h3><p>{b}</p></div></li>)}</ol>

      {!enPlan && <section className="vt-end">
        <div className="vt-badge"><Icon />{m.nombre}</div>
        <h2>{soon ? `${m.nombre}, muy pronto.` : m.slug === "app" ? `Tu ${m.nombre}, con tu marca.` : `Activa ${m.nombre} hoy.`}</h2>
        <p>{soon ? "Estamos afinando los últimos detalles. Te avisamos apenas puedas activarlo." : m.cobro ? "Lo usas con tu carta de siempre y lo quitas cuando quieras desde Mi suscripción." : m.slug === "app" ? "La preparamos contigo, con tu logo y tus colores." : "Lo activas y empiezas a usarlo con tu carta de siempre."}</p>
        <div className="vt-cta">{cta()}</div>
      </section>}

      {act && canAct && m.cobro && !soon && <Confirmar m={m} sub={sub} onClose={() => setAct(null)} />}
      {act && canAct && m.slug === "app" && !solApp && !enPlan && local && sub && <PagarApp rid={local.id} sub={sub} onClose={() => setAct(null)} onPedida={() => { setAct(null); setPagoApp(null); cargarSol(); }} />}
    </div>
  );
}

/**
 * Activar un módulo que también viene en un plan más completo del mismo producto (dueño, dic 2026, opción A):
 * se ofrece «Solo el módulo» o «Pasar a <plan>» (marcado como Recomendado). Solo si el plan trae algo más y
 * subir cuesta hasta 2 veces el módulo solo; si no, se muestra solo el módulo. Sin hablar de «ahorro».
 */
type Sugerencia = { k: "pos" | "tienda"; actual: string; plan: { id: string; n: string }; delta: number; extras: string[] };
function sugerirPlan(m: ModDef, sub: SubData | null): Sugerencia | null {
  if (!sub || m.cobro?.tipo !== "addon") return null;
  try { aplicarPrecios(sub.catalog as never); } catch { /* precios base */ }
  const mid = idCatalogo(addonDe(m, sub)?.id ?? m.cobro.id) as ModuloId;
  const mod = modulo(mid); if (!mod || mod.anual || mod.unico) return null;
  // Lo que tiene hoy, con los planes e ids antiguos traducidos a los del catálogo actual (en producción quedan
  // locales con pos-inicial / pos-evolucion / pos-expande y el add-on «apps-delivery»).
  const sel = seleccionDe(sub.subscriptions.filter((x) => !["CANCELED", "canceled"].includes(x.status)).map((x) => ({ itemId: ANTIGUO[x.itemId] || x.itemId })));
  let mejor: Sugerencia | null = null;
  for (const pr of PRODUCTOS_CAT) {
    if (pr.k !== "pos" && pr.k !== "tienda") continue;
    const cur = pr.planes.find((x) => x.id === sel.planes[pr.k]); if (!cur || cur.inc.includes(mid)) continue;
    const up = pr.planes.filter((x) => x.p > cur.p && x.inc.includes(mid)).sort((a, b) => a.p - b.p)[0]; if (!up) continue;
    const delta = up.p - cur.p;
    if (delta > mod.p * 2.5) continue; // sugerir solo si subir de plan no cuesta mucho más que el módulo solo
    const extras = [
      ...up.inc.filter((i) => i !== mid && !cur.inc.includes(i) && !sel.modulos.includes(i)).map((i) => modulo(i)?.n || ""),
      ...up.f.filter((f) => !/^todo lo de/i.test(f)),
    ].filter(Boolean);
    if (!extras.length) continue;
    // Si el módulo viene en un plan de más de un producto (p. ej. Repartidores), se sugiere el que cuesta menos subir.
    if (!mejor || delta < mejor.delta) mejor = { k: pr.k, actual: cur.n, plan: { id: up.id, n: up.n }, delta, extras };
  }
  return mejor;
}
const ANTIGUO: Record<string, string> = { "pos-inicial": "basico", "pos-evolucion": "avanzado", "pos-expande": "premium", "apps-delivery": "apps" };

function Confirmar({ m, sub, onClose }: { m: ModDef; sub: SubData | null; onClose: () => void }) {
  const Icon = m.icon;
  const planes = sub && m.cobro?.tipo === "plan" ? planesDe(m.cobro.cat, sub) : [];
  const [plan, setPlan] = useState<string | null>(planes.find((p) => p.recommended)?.id || planes[0]?.id || null);
  const p = precio(m, sub);
  const neto = planes.length ? planes.find((x) => x.id === plan)?.price ?? 0 : p?.neto ?? 0;
  const sug = useMemo(() => (planes.length ? null : sugerirPlan(m, sub)), [m, sub, planes.length]);
  const [subir, setSubir] = useState(true);
  const cortoMod = m.nombre;
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  return (
    <div className="vt-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="vt-act" role="dialog" aria-modal="true" aria-label={`Activar ${m.nombre}`}>
        <div className="vt-ic vt-ic-m"><Icon /></div>
        <h3>Activar {m.nombre}</h3>
        <p className="vt-act-t">{m.vitrina?.t}.</p>
        {planes.length > 0 && <div className="vt-ops">{planes.map((x) => (
          <button type="button" key={x.id} className={`vt-op${plan === x.id ? " on" : ""}`} aria-pressed={plan === x.id} onClick={() => setPlan(x.id)}>
            {x.recommended && <em className="vt-op-tag">Recomendado</em>}
            <span className="vt-op-h"><i className="vt-or" /><b>{x.name}</b><span>{fmt(x.price)} <small>/mes</small></span></span>
            {x.features[0] && <span className="vt-op-d">{x.features[0]}</span>}
          </button>))}</div>}
        {sug ? <div className="vt-ops">
          <button type="button" className={`vt-op${!subir ? " on" : ""}`} aria-pressed={!subir} onClick={() => setSubir(false)}>
            <span className="vt-op-h"><i className="vt-or" /><b>Solo {cortoMod}</b><span>+{fmt(neto)} <small>/mes</small></span></span>
            <span className="vt-op-d">Se suma a tu plan {sug.actual}.</span>
          </button>
          <button type="button" className={`vt-op${subir ? " on" : ""}`} aria-pressed={subir} onClick={() => setSubir(true)}>
            <em className="vt-op-tag">Recomendado</em>
            <span className="vt-op-h"><i className="vt-or" /><b>Pasar a {sug.plan.n}</b><span>+{fmt(sug.delta)} <small>/mes</small></span></span>
            <span className="vt-op-d">Trae {cortoMod} incluido, y además:</span>
            <span className="vt-op-c">{sug.extras.map((x) => <i key={x}>+ {x}</i>)}</span>
          </button>
        </div>
        : !planes.length && neto > 0 && <div className="vt-ops">
          <div className="vt-op on vt-op-1">
            <span className="vt-op-h"><Check className="vt-op-ok" /><b>{cortoMod}</b><span>+{fmt(neto)} <small>/mes</small></span></span>
            <span className="vt-op-d">Se suma a tu suscripción y se cobra por Flow junto a tu mensualidad.</span>
            <span className="vt-op-c">
              {!["inventario", "finanzas", "repartidores", "loyalty", "reservas"].includes(m.slug) && <i>✓ Usa tu carta de Mi carta</i>}
              <i>✓ Sin permanencia</i><i>✓ Lo quitas cuando quieras</i>
            </span>
          </div>
        </div>}
        <p className="vt-op-f">Neto + IVA{neto > 0 && !sug ? ` (${fmt(Math.round(neto * (1 + IVA)))} con IVA)` : ""} · si lo sumas a mitad de mes pagas solo los días que quedan · confirmas el monto en Mi suscripción</p>
        <div className="vt-act-b"><button type="button" className="q-btn q-ghost" onClick={onClose}>Cancelar</button><a className="q-btn q-pri" href={sug && subir ? `/panel/suscripcion?agregar=${sug.k}:${sug.plan.id}` : hrefAgregar(m, plan, sub)}>{neto > 0 || sug ? `Continuar · +${fmt(sug && subir ? sug.delta : neto)}` : "Continuar"}</a></div>
      </div>
    </div>
  );
}

const HR_LOGO = "https://awbeyxfqtrdfhengabmw.supabase.co/storage/v1/object/public/fotos/restaurants/hand-roll/logo.png";
const HR_PRODS: Prod[] = [
  { id: "hr1", name: "Acevichado Roll", price: 9900, foto: "https://awbeyxfqtrdfhengabmw.supabase.co/storage/v1/object/public/fotos/dishes/hand-roll/cmo22e5fk002xl4048o7evqj8_0.jpg" },
  { id: "hr2", name: "California Ebi Tempura", price: 6900, foto: "https://awbeyxfqtrdfhengabmw.supabase.co/storage/v1/object/public/fotos/dishes/hand-roll/cmo22e5c1001ql4046w43luay_0.jpg" },
  { id: "hr3", name: "Gyozas", price: 5900, foto: "https://awbeyxfqtrdfhengabmw.supabase.co/storage/v1/object/public/fotos/dishes/hand-roll/cmo22e5530003l404fz4fx53d_0.jpg" },
  { id: "hr4", name: "La NUEVA Promo 60", price: 52400, discountPrice: 27900, foto: "https://awbeyxfqtrdfhengabmw.supabase.co/storage/v1/object/public/fotos/dishes/cmo22e53z0000l404vsw2cksk-1790616875531-la-nueva-promo-60.webp" },
];
const EJ: [string, number][] = [["Tu plato estrella", 8900], ["Tu segundo favorito", 7900], ["Algo para compartir", 8500], ["Un postre", 3500]];

function Logo({ local, big }: { local?: Local; big?: boolean }) {
  const ini = (local?.name || "Q").trim()[0]?.toUpperCase();
  return local?.logoUrl ? <img className={`vt-lg${big ? " vt-lg-b" : ""}`} src={local.logoUrl} alt="" /> : <span className={`vt-lg${big ? " vt-lg-b" : ""}`}>{ini}</span>;
}
const Top = ({ local, t }: { local?: Local; t?: string }) => <div className="vt-top"><Logo local={local} /><b>{t || local?.name || "Tu local"}</b></div>;
const Foto = ({ p, cls = "vt-th" }: { p: Prod; cls?: string }) => p.foto ? <i className={cls} style={{ backgroundImage: `url("${p.foto}")` }} /> : <i className={cls} />;
const Fila = ({ p, mas = false, sub }: { p: Prod; mas?: boolean; sub?: string }) => (
  <div className="vt-row"><Foto p={p} /><div><b>{p.name}</b><small>{sub || fmt(p.discountPrice || p.price)}</small></div>{mas && <span>+</span>}</div>
);

/** Pantalla del celular: cada módulo con su local y sus productos. */
function Pantalla({ slug, tab, local, items }: { slug: string; tab: number; local?: Local; items: Prod[] }) {
  const [a, b] = items;
  const dos = a.price + (b?.price || 0);
  const nombre = local?.name || "Tu local";
  if (slug === "tienda-online") {
    if (tab === 1) return <><div className="vt-x-h">Tu pedido</div><Fila p={a} sub={`1 × ${fmt(a.price)}`} />{b && <Fila p={b} sub={`1 × ${fmt(b.price)}`} />}<div className="vt-opt">🛵 Delivery · a tu dirección</div><div className="vt-opt">💳 Pago online</div><div className="vt-tot"><span>Total</span><span>{fmt(dos)}</span></div><div className="vt-pcta">Pagar {fmt(dos)}</div></>;
    if (tab === 2) return <><div className="vt-x-h">Pedido #1044</div><div className="vt-x-m">Llega en 35 a 45 minutos</div><div className="vt-tl"><div className="vt-ok"><i /><div><b>Recibido</b><small>20:02</small></div></div><div className="vt-ok"><i /><div><b>En preparación</b><small>20:05</small></div></div><div className="vt-now"><i /><div><b>En camino</b><small>Va hacia tu dirección</small></div></div><div><i /><div><b>Entregado</b><small>—</small></div></div></div></>;
    return <><Top local={local} /><div className="vt-ban">● Abierto · delivery y retiro</div>{items.slice(0, 4).map((p) => <Fila key={p.id} p={p} mas />)}<div className="vt-pcta vt-auto">Ver carrito · 2 productos · {fmt(dos)}</div></>;
  }
  if (slug === "menu-digital") {
    if (tab === 1) return <><Foto p={a} cls="vt-img" /><div className="vt-x-h">{a.name}</div><div className="vt-x-m">Con su foto, su descripción y sus etiquetas, tal como está en Mi carta.</div><div className="vt-x-p vt-auto">{fmt(a.discountPrice || a.price)}</div></>;
    if (tab === 2) return <><Top local={local} t="Mesa 4" /><div className="vt-big"><div className="vt-bell">🔔</div><b>Llamar al garzón</b><span className="vt-x-m">Te avisamos cuando venga</span></div></>;
    return <><Top local={local} t={`${nombre} · Mesa 4`} /><div className="vt-grid">{items.slice(0, 4).map((p) => <div key={p.id}><Foto p={p} cls="vt-gi" /><b>{p.name}</b><small>{fmt(p.discountPrice || p.price)}</small></div>)}</div></>;
  }
  if (slug === "pedidos-whatsapp") {
    if (tab === 1) return <><div className="vt-wa-top"><span className="vt-wa-av">A</span><div><b>Andrea Rojas</b><small>en línea</small></div></div><div className="vt-wa">
      <div className="vt-bub vt-in vt-msg"><b>Pedido - {nombre}</b><br /><br /><b>Nombre:</b> Andrea Rojas<br /><b>Tipo:</b> Delivery<br /><b>Dirección:</b> Irarrázaval 2930, Ñuñoa<br /><b>Pago:</b> Efectivo<br /><br /><b>Productos:</b><br />- 1x {a.name} - {fmt(a.price)}{b && <><br />- 1x {b.name} - {fmt(b.price)}</>}<br /><br /><b>Total: {fmt(dos)}</b><br /><i>Pedido enviado desde quierocomer.com</i></div>
      <div className="vt-bub vt-out">¡Recibido, Andrea! Llega en 40 min 🛵</div></div></>;
    if (tab === 2) return <><div className="vt-x-h">Pedido nuevo</div><div className="vt-x-m">WhatsApp · Andrea Rojas · Delivery</div><Fila p={a} />{b && <Fila p={b} />}<div className="vt-opt">📍 Irarrázaval 2930, Ñuñoa</div><div className="vt-opt">💵 Paga en efectivo</div><div className="vt-pcta vt-auto">Aceptar pedido</div></>;
    return <><Top local={local} t="Pedir por WhatsApp" />{items.slice(0, 4).map((p) => <Fila key={p.id} p={p} mas />)}<div className="vt-opt vt-auto">🛒 2 productos · {fmt(dos)} · Delivery</div><div className="vt-pcta vt-green">Enviar pedido por WhatsApp</div></>;
  }
  if (slug === "app") {
    if (tab === 1) return <div className="vt-home vt-home1"><div className="vt-lock"><b>20:41</b><span>martes 8 de diciembre</span></div><div className="vt-push"><Logo local={local} /><div><b>{nombre}</b><div className="vt-x-m">🎉 Hoy 2×1 en {b?.name || a.name}. ¡Pide desde la app!</div></div></div></div>;
    if (tab === 2) return <><Top local={local} /><div className="vt-x-h">Hola, Martina 👋</div><div className="vt-opt vt-star">⭐ Solo en la app<br /><small className="vt-x-m">{a.name} · {fmt(a.price)}</small></div>{items.slice(1, 4).map((p) => <Fila key={p.id} p={p} mas />)}</>;
    return <div className="vt-home">{Array.from({ length: 16 }, (_, i) => i === 5 ? <div key={i} className="vt-mine"><Logo local={local} big /></div> : <div key={i} />)}</div>;
  }
  if (slug === "loyalty") {
    if (tab === 1) return <><Top local={local} t={`${nombre} Club`} /><div className="vt-big"><div className="vt-emo">🎉</div><div className="vt-x-h">¡Ganaste un premio!</div><span className="vt-x-m">{(items.find((p) => p.price < 5000) || a).name} gratis en tu próxima visita</span></div><div className="vt-pcta">Mostrar en caja</div></>;
    if (tab === 2) return <><Top local={local} t={`${nombre} Club`} /><div className="vt-big"><div className="vt-emo">🎂</div><div className="vt-x-h">¡Feliz cumpleaños, Martina!</div><span className="vt-x-m">Te esperamos para celebrarlo</span></div></>;
    return <><Top local={local} t={`${nombre} Club`} /><div className="vt-lc"><small>Tarjeta de</small><b>Martina Fuentes</b><div className="vt-stp">{[1, 1, 1, 1, 0, 0, 0, 0].map((f, i) => <i key={i} className={f ? "vt-f1" : ""} />)}</div><small>4 de 8 sellos · el 8° es gratis</small></div><div className="vt-pcta vt-auto">Agregar a mi billetera</div></>;
  }
  if (slug === "punto-de-venta") {
    if (tab === 1) return <><div className="vt-x-h">Cobrar</div><div className="vt-x-m">Para llevar · 2 productos</div><Fila p={a} sub={`1 × ${fmt(a.price)}`} />{b && <Fila p={b} sub={`1 × ${fmt(b.price)}`} />}<div className="vt-tot"><span>Total</span><span>{fmt(dos)}</span></div><div className="vt-pays"><span className="vt-pon">💳 Tarjeta</span><span>💵 Efectivo</span><span>🏦 Transf.</span></div><div className="vt-pcta">Cobrar {fmt(dos)}</div></>;
    if (tab === 2) return <><div className="vt-x-h">Cocina</div>{[["#212", "Retiro", "hace 4 min"], ["#213", "Para llevar", "hace 1 min"]].map(([n, t, h], i) => <div key={n} className="vt-opt"><b>{n}</b> · {t} <small className="vt-x-m">· {h}</small><br /><small className="vt-x-m">1 × {(i ? b || a : a).name}</small></div>)}<div className="vt-pcta vt-auto vt-green">Listo #212</div></>;
    return <><Top local={local} t="Pedidos de hoy" />{[["#212", "Retiro", "En preparación", "vt-st-p"], ["#213", "Para llevar", "Nuevo", "vt-st-n"], ["#214", "Tienda online", "Nuevo", "vt-st-n"], ["#215", "WhatsApp", "Listo", "vt-st-l"]].map(([n, c, e, k], i) => <div className="vt-row" key={n}><div><b>{n} · {c}</b><small>{items[i % items.length].name}</small></div><em className={`vt-st ${k}`}>{e}</em></div>)}</>;
  }
  if (slug === "inventario") {
    if (tab === 1) return <><div className="vt-x-h">Por comprar</div><div className="vt-x-m">Lo que se está acabando</div>{[["Tomate", "Quedan 2 kg", "Comprar 10 kg"], ["Palta", "Quedan 6 un.", "Comprar 30 un."], ["Queso", "Queda 1 kg", "Comprar 5 kg"]].map(([n, q, c]) => <div className="vt-row" key={n}><div><b>{n}</b><small>{q}</small></div><em className="vt-st vt-st-p">{c}</em></div>)}<div className="vt-pcta vt-auto">Enviar pedido al proveedor</div></>;
    if (tab === 2) return <><Foto p={a} cls="vt-img" /><div className="vt-x-h">{a.name}</div>{[["Insumo principal", "200 g", 1450], ["Acompañamiento", "120 g", 620], ["Salsa", "40 ml", 210]].map(([n, q, c]) => <div className="vt-row" key={n as string}><div><b>{n}</b><small>{q}</small></div><b className="vt-mono">{fmt(c as number)}</b></div>)}<div className="vt-tot"><span>Costo · margen</span><span>{fmt(2280)} · {Math.max(0, Math.round((1 - 2280 / a.price) * 100))}%</span></div></>;
    return <><Top local={local} t="Bodega" />{[["Tomate", 2, 12, "vt-st-p", "Bajo"], ["Pan", 40, 30, "vt-st-l", "OK"], ["Palta", 6, 20, "vt-st-p", "Bajo"], ["Carne", 18, 10, "vt-st-l", "OK"], ["Queso", 1, 6, "vt-st-n", "Agotándose"]].map(([n, q, m, k, e]) => <div className="vt-row" key={n as string}><div><b>{n}</b><small>{q} de {m} mín.</small></div><em className={`vt-st ${k}`}>{e}</em></div>)}</>;
  }
  if (slug === "finanzas") {
    if (tab === 1) return <><div className="vt-x-h">Conciliación</div><div className="vt-x-m">Movimientos del banco</div>{[["Depósito tarjetas", "+ $1.240.500", "vt-st-l", "Cuadra"], ["Transferencia proveedor", "− $312.000", "vt-st-l", "Insumos"], ["Pago arriendo", "− $850.000", "vt-st-n", "Por revisar"]].map(([n, m, k, e]) => <div className="vt-row" key={n}><div><b>{n}</b><small>{m}</small></div><em className={`vt-st ${k}`}>{e}</em></div>)}</>;
    if (tab === 2) return <><div className="vt-x-h">Gastos del mes</div>{[["Insumos", 38], ["Sueldos", 32], ["Arriendo", 18], ["Otros", 12]].map(([n, p]) => <div key={n as string} className="vt-bar"><span><b>{n}</b><small>{p}%</small></span><i><i style={{ width: `${p}%` }} /></i></div>)}</>;
    return <><Top local={local} t="Flujo de caja" /><div className="vt-opt"><small className="vt-x-m">Te queda este mes</small><div className="vt-x-p">$2.180.000</div></div><div className="vt-cols">{[52, 61, 48, 70, 66, 78].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</div><div className="vt-row"><div><b>Ingresos</b><small>$9.420.000</small></div></div><div className="vt-row"><div><b>Egresos</b><small>$7.240.000</small></div></div></>;
  }
  if (slug === "recuperacion-de-clientes") {
    // Campañas y recuperación: 1) recuperación (encuesta + cupón), 2) una campaña, 3) una automática (cumpleaños).
    if (tab === 1) return <><Top local={local} t={`${nombre} · Campaña`} /><Foto p={a} cls="vt-img" /><div className="vt-x-h">Viernes de {a.name} 🔥</div><span className="vt-x-m">Solo hoy, para los que más nos visitan: 20% de descuento en tu pedido.</span><div className="vt-opt" style={{ textAlign: "center", letterSpacing: ".12em" }}><b>VIERNES-K4P2</b></div><div className="vt-pcta vt-auto">Pedir ahora</div></>;
    if (tab === 2) return <><Top local={local} t={`${nombre} · para Martina`} /><div className="vt-big"><div className="vt-emo">🎂</div><div className="vt-x-h">¡Feliz cumpleaños, Martina!</div><span className="vt-x-m">Te regalamos un 15% para que lo celebres con nosotros esta semana.</span></div><div className="vt-opt" style={{ textAlign: "center", letterSpacing: ".12em" }}><b>CUMPLE-M7K2</b></div><div className="vt-pcta vt-auto">Usar mi regalo</div></>;
    return <><Top local={local} t={`${nombre} · para Martina`} /><div className="vt-x-h">¿Por qué no volviste?</div><div className="vt-x-m">Hace 45 días que no te vemos. Cuéntanos con un clic y te regalamos un cupón:</div>{["💸 Precios altos", "🍽️ Calidad de la comida", "🛵 Delivery lento", "😐 Mala atención", "📍 Encontré otro local"].map((o, i) => <div key={o} className={`vt-opt${i === 0 ? " vt-star" : ""}`}>{o}</div>)}</>;
  }
  if (slug === "reservas") {
    // Reservas: 1) la página de reservas (personas, día, hora), 2) la agenda de hoy del garzón, 3) la encuesta.
    if (tab === 1) return <><Top local={local} t="Reservas de hoy" />{[["20:00", "Martina Fuentes", "4 personas · Mesa 6", "vt-st-l", "Sentado"], ["20:30", "Diego Soto", "2 personas · Mesa 2", "vt-st-p", "Confirmó"], ["21:00", "Camila Rojas", "6 personas · Mesas 8 y 9", "vt-st-n", "Por llegar"], ["21:30", "Joaquín Pérez", "3 personas · Mesa 4", "vt-st-n", "Por llegar"]].map(([h, n, d, k, e]) => <div className="vt-row" key={h}><div><b>{h} · {n}</b><small>{d}</small></div><em className={`vt-st ${k}`}>{e}</em></div>)}<div className="vt-pcta vt-auto">Marcar llegó · Camila</div></>;
    if (tab === 2) return <><Top local={local} t={`${nombre} · para Martina`} /><div className="vt-big"><div className="vt-x-h">¿Cómo estuvo tu visita?</div><div style={{ fontSize: 30, letterSpacing: ".08em", color: "#FEAC01", lineHeight: 1 }}>★★★★★</div><span className="vt-x-m">Con 5 estrellas te llevamos a Google para que dejes tu reseña. Si algo no estuvo bien, nos cuentas a nosotros.</span></div><div className="vt-pcta vt-auto">Enviar</div></>;
    return <><Top local={local} t={`Reservar en ${nombre}`} /><div className="vt-x-m">¿Cuántos son?</div><div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6 }}>{["1", "2", "3", "4", "5", "6", "7", "8+"].map((n) => <div key={n} className={`vt-opt${n === "4" ? " vt-star" : ""}`} style={{ textAlign: "center", padding: "8px 0" }}>{n}</div>)}</div><div className="vt-x-m">Día</div><div className="vt-opt vt-star">Viernes 18 de diciembre</div><div className="vt-x-m">Hora</div><div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 6 }}>{["20:00", "20:30", "21:00"].map((h) => <div key={h} className={`vt-opt${h === "20:30" ? " vt-star" : ""}`} style={{ textAlign: "center", padding: "8px 0" }}>{h}</div>)}</div><div className="vt-pcta vt-auto">Continuar</div></>;
  }
  // repartidores
  if (tab === 1) return <><div className="vt-x-h">Hola, Pedro</div><div className="vt-x-m">2 pedidos asignados</div><div className="vt-opt"><b>#5553</b> · En camino<br /><small className="vt-x-m">{a.name}{b ? ` + ${b.name}` : ""}</small></div><div className="vt-opt"><b>#5554</b> · Por retirar<br /><small className="vt-x-m">{items[2]?.name || a.name}</small></div><div className="vt-pcta vt-auto">Marcar entregado</div></>;
  if (tab === 2) return <><div className="vt-x-h">Hoy</div>{[["Pedro", 9], ["Camilo", 7], ["Sofía", 5]].map(([n, q]) => <div className="vt-row" key={n}><div><b>{n}</b><small>{q} entregas</small></div><b className="vt-mono">{q} 🛵</b></div>)}<div className="vt-x-m vt-auto">Promedio de entrega: 34 min</div></>;
  return <><div className="vt-x-h">En vivo</div><div className="vt-map"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M18 82 C30 60 45 66 55 46 S80 30 82 16" fill="none" stroke="#FEAC01" strokeWidth="2.4" strokeDasharray="4 3" /></svg><span className="vt-pin" style={{ left: "12%", top: "76%" }}><span>🏠</span></span><span className="vt-pin vt-pa" style={{ left: "48%", top: "40%" }}><span>🛵</span></span><span className="vt-pin vt-pw" style={{ left: "76%", top: "9%" }}><span>📍</span></span></div><div className="vt-opt"><b>Pedro</b> · #5553 · llega en 8 min</div></>;
}

export const VITRINA_CSS = `
.q .vt{max-width:1080px;margin:0 auto}
.q .vt-hero{text-align:center;padding:22px 8px 0}
.q .vt-ic{width:66px;height:66px;border-radius:19px;background:linear-gradient(160deg,#fff,#FFF4D6);color:#C98500;display:grid;place-items:center;margin:0 auto 16px;box-shadow:inset 0 0 0 1.5px #F7DD9A,0 14px 30px -16px rgba(168,110,0,.45)}
.q .vt-ic svg{width:32px;height:32px;stroke-width:1.8}
.q .vt-ic-s{width:52px;height:52px;border-radius:15px}.q .vt-ic-s svg{width:26px;height:26px}
.q .vt-ic-m{width:48px;height:48px;border-radius:14px;margin:0}.q .vt-ic-m svg{width:24px;height:24px}
.q .vt-badge{display:inline-flex;align-items:center;gap:7px;padding:6px 13px 6px 10px;border:1px solid var(--pline);border-radius:999px;background:#fff;font-size:13px;font-weight:600;color:var(--ink2);box-shadow:0 1px 2px rgba(0,0,0,.04)}
.q .vt-badge svg{width:15px;height:15px;stroke-width:2;color:var(--amber-ink)}
.q h1.vt-h{font-size:clamp(30px,4.2vw,46px);font-weight:750;letter-spacing:-.035em;line-height:1.1;margin:16px auto 14px;max-width:720px;color:var(--ink);text-wrap:balance}
.q .vt-link{display:inline-flex;align-items:center;gap:6px;padding:13px 14px;font-size:15px;font-weight:600;color:var(--ink2);text-decoration:none}
.q .vt-link:hover{color:var(--ink)}.q .vt-link span{transition:transform .15s}.q .vt-link:hover span{transform:translateX(3px)}
.q .vt-sub{font-size:clamp(15px,1.7vw,19px);line-height:1.5;color:var(--ink2);max-width:640px;margin:0 auto 24px}
.q .vt-cta{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
.q .vt-cta a,.q .vt-act-b a{text-decoration:none}
.q .vt-xl{padding:13px 22px;font-size:15px;border-radius:12px}
.q .vt-fine{color:var(--mute);font-size:13px;margin:14px 0 0}.q .vt-fine b{color:var(--ink);font-weight:700}.q .vt-nw{white-space:nowrap}
.q .vt-ask{margin:0;padding:12px 16px;border-radius:12px;background:var(--amber-tint2);color:#6B4600;font-weight:600}
.q span.vt-soon-btn{display:inline-flex;align-items:center;gap:8px;background:#EFE9DD;color:#6B4600;border:1px solid var(--amber);cursor:default;box-shadow:none}.q .vt-soon-btn svg{width:17px;height:17px;stroke-width:2.4}
.q .vt-enplan{max-width:560px;margin:0 auto;padding:12px 16px;border-radius:12px;background:#ECFDF3;color:#166534;font-weight:500;line-height:1.5}.q .vt-enplan a{color:#166534;font-weight:700}
.q .vt-stage{position:relative;margin:34px 0 0;border-radius:30px;background:radial-gradient(70% 75% at 50% 22%,#FFF1D1 0%,#FFF8E8 48%,#F5F4F1 100%);border:1px solid #F1E4CB;padding:28px 16px 0;overflow:hidden;display:flex;flex-direction:column;align-items:center}
.q .vt-cap{font-size:13px;color:var(--ink2);margin-bottom:10px;text-align:center}.q .vt-cap b{color:var(--ink)}
.q .vt-tabs{display:inline-flex;background:rgba(87,83,78,.07);border-radius:999px;padding:4px;margin-bottom:22px;gap:2px;flex-wrap:wrap;justify-content:center}
.q .vt-tabs button{padding:7px 14px;border-radius:999px;font-weight:600;font-size:13px;color:var(--ink3)}
.q .vt-tabs button:hover{color:var(--ink)}
.q .vt-tabs button.vt-on{background:#fff;color:var(--ink);box-shadow:0 1px 3px rgba(23,22,15,.12)}
.q .vt-ph{width:292px;height:600px;flex:none;margin-bottom:-12px;border-radius:46px;background:#fff;border:10px solid #ECE9E2;box-shadow:0 40px 80px -30px rgba(120,80,10,.38),0 0 0 1px #E0DBD1;position:relative;overflow:hidden}
.q .vt-notch{position:absolute;top:8px;left:50%;transform:translateX(-50%);width:88px;height:24px;border-radius:999px;background:#ECE9E2;z-index:2}
.q .vt-scr{position:absolute;inset:0;padding:44px 14px 26px;font-size:12.5px;display:flex;flex-direction:column;gap:10px;overflow:hidden;animation:vtfade .25s ease;text-align:left}
@keyframes vtfade{from{opacity:0}to{opacity:1}}
.q .vt-auto{margin-top:auto}
.q .vt-top{display:flex;align-items:center;gap:8px}.q .vt-top b{font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.q .vt-lg{width:28px;height:28px;border-radius:8px;background:var(--dark);color:#fff;display:grid;place-items:center;font-weight:800;font-size:12px;flex:none;object-fit:cover}
.q .vt-lg-b{width:100%;height:100%;border-radius:14px;font-size:20px}
.q .vt-ban{background:#ECFDF3;color:#166534;border-radius:9px;padding:7px 9px;font-weight:600}
.q .vt-row{display:flex;align-items:center;gap:9px;border-bottom:1px solid #F0EEE9;padding-bottom:9px}
.q .vt-th{width:44px;height:44px;border-radius:10px;background:linear-gradient(135deg,#FFF1D1,#F7DDB0) center/cover;flex:none}
.q .vt-row>div{flex:1;min-width:0}.q .vt-row b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.q .vt-row small{color:var(--ink3);font-family:var(--mono)}
.q .vt-row>span{width:24px;height:24px;border-radius:7px;background:var(--amber);color:#fff;display:grid;place-items:center;font-weight:700;flex:none}
.q .vt-pcta{background:var(--amber);color:#fff;border-radius:12px;text-align:center;padding:10px;font-weight:700;font-size:13px}
.q .vt-green{background:#16A34A}
.q .vt-x-h{font-size:19px;font-weight:800;letter-spacing:-.02em}
.q .vt-x-m{color:var(--ink3);line-height:1.45}
.q .vt-x-p{font:700 18px var(--mono)}
.q .vt-img{display:block;height:170px;border-radius:16px;background:linear-gradient(135deg,#FFF1D1,#F7DDB0) center/cover;flex:none}
.q .vt-opt{border:1px solid #E7E4DD;border-radius:12px;padding:11px;font-weight:600;line-height:1.4}
.q .vt-star{background:var(--amber-tint2);border-color:#F3DDB0}
.q .vt-tot{display:flex;justify-content:space-between;font-weight:700;font-size:14px;margin-top:auto}
.q .vt-tl>div{display:flex;gap:10px;align-items:flex-start;padding-bottom:16px;position:relative}
.q .vt-tl>div::before{content:'';position:absolute;left:8px;top:18px;bottom:0;border-left:2px solid #E7E4DD}.q .vt-tl>div:last-child::before{display:none}
.q .vt-tl i{width:18px;height:18px;border-radius:50%;border:2px solid #CFCAC0;background:#fff;flex:none;position:relative;z-index:1}
.q .vt-tl .vt-ok i{background:#16A34A;border-color:#16A34A}.q .vt-tl .vt-now i{border-color:var(--amber);box-shadow:0 0 0 4px #FFF1D1}
.q .vt-tl b{display:block}.q .vt-tl small{color:var(--ink3)}
.q .vt-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.q .vt-grid>div{border:1px solid #F0EEE9;border-radius:10px;padding:6px;min-width:0}
.q .vt-gi{display:block;height:70px;border-radius:8px;background:linear-gradient(135deg,#FFF1D1,#F7DDB0) center/cover;margin-bottom:5px}
.q .vt-grid b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.q .vt-grid small{font-family:var(--mono);color:var(--ink3)}
.q .vt-big{margin:auto 0;display:grid;place-items:center;gap:10px;text-align:center}.q .vt-big>b{font-size:16px;margin-top:18px}
.q .vt-bell{width:120px;height:120px;border-radius:50%;background:var(--amber);color:#fff;display:grid;place-items:center;font-size:44px;box-shadow:0 0 0 14px #FFF1D1,0 0 0 28px #FFF8E8}
.q .vt-emo{font-size:64px;line-height:1}
.q .vt-bub{max-width:82%;padding:8px 11px;border-radius:14px;line-height:1.4}.q .vt-in{background:#F1EFEA;align-self:flex-start;border-bottom-left-radius:4px}.q .vt-out{background:#DCF8C6;align-self:flex-end;border-bottom-right-radius:4px}
.q .vt-card{background:#fff;border:1px solid #E7E4DD}
.q .vt-wa-top{display:flex;align-items:center;gap:9px;margin:-6px -14px 0;padding:6px 14px 10px;border-bottom:1px solid #EFECE6}.q .vt-wa-top b{display:block;font-size:14px}.q .vt-wa-top small{color:#16A34A;font-size:11.5px}
.q .vt-wa-av{width:32px;height:32px;border-radius:50%;background:#DCEFE3;color:#166534;display:grid;place-items:center;font-weight:800;flex:none}
.q .vt-wa{flex:1;display:flex;flex-direction:column;gap:8px;margin:0 -14px -26px;padding:12px 12px 26px;background:#EFEAE2}
.q .vt-wa .vt-in{background:#fff}.q .vt-msg{font-size:11.5px;line-height:1.45;max-width:88%}.q .vt-msg i{color:#8A857C}
.q .vt-home{flex:1;border-radius:18px;background:linear-gradient(160deg,#FFF1D1,#F5D9A8);padding:12px;display:grid;grid-template-columns:repeat(4,1fr);gap:12px;align-content:start}
.q .vt-home>div{aspect-ratio:1;border-radius:14px;background:rgba(255,255,255,.55)}.q .vt-home .vt-mine{background:none;box-shadow:0 6px 14px rgba(120,70,10,.25);border-radius:14px}
.q .vt-proc{display:flex;gap:14px;align-items:flex-start;text-align:left;max-width:560px;margin:22px auto 0;padding:16px 18px;border-radius:16px;background:#FFF8E8;box-shadow:0 0 0 1px #F5E6C4}
.q .vt-proc-i{flex:none;width:38px;height:38px;border-radius:11px;background:#FFE9B8;color:#A86E00;display:grid;place-items:center}.q .vt-proc-i svg{width:19px;height:19px}
.q .vt-proc b{color:#57534E}.q .vt-proc>div>b{font-size:15.5px}.q .vt-proc p{margin:5px 0 0;font-size:13.5px;line-height:1.5;color:var(--ink2)}.q .vt-proc a{color:#A86E00;font-weight:600}
.q .vt-home1{grid-template-columns:1fr;gap:10px}.q .vt-home1>div{aspect-ratio:auto}
.q .vt-home1>.vt-lock{background:none;text-align:center;padding:14px 0 8px;color:#7A4A06}.q .vt-lock b{display:block;font-size:40px;font-weight:700;letter-spacing:-.03em;line-height:1}.q .vt-lock span{display:block;font-size:12px;margin-top:4px;opacity:.8}
.q .vt-push{background:rgba(255,255,255,.95);border-radius:16px;padding:10px 12px;font-size:12.5px;box-shadow:0 10px 24px rgba(0,0,0,.12);display:flex;gap:10px;align-items:flex-start}.q .vt-push .vt-lg{width:30px;height:30px}
.q .vt-lc{border-radius:14px;padding:16px;color:#fff;background:linear-gradient(135deg,#57534E,#78716C);display:flex;flex-direction:column;gap:10px}
.q .vt-lc small{opacity:.85}.q .vt-lc b{font-size:17px}
.q .vt-stp{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.q .vt-stp i{aspect-ratio:1;border-radius:50%;border:1.5px dashed rgba(255,255,255,.6)}.q .vt-stp i.vt-f1{background:#F4A623;border:0}
.q .vt-map{flex:1;border-radius:16px;background:#EEF1EA;position:relative;overflow:hidden;background-image:linear-gradient(#E1E6DB 2px,transparent 2px),linear-gradient(90deg,#E1E6DB 2px,transparent 2px);background-size:46px 46px}
.q .vt-map svg{position:absolute;inset:0;width:100%;height:100%}
.q .vt-pin{position:absolute;width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);display:grid;place-items:center;box-shadow:0 6px 14px rgba(0,0,0,.18);background:var(--dark)}.q .vt-pin span{transform:rotate(45deg);font-size:14px}
.q .vt-st{font-style:normal;font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px;flex:none;white-space:nowrap}
.q .vt-st-n{background:#FFF1D1;color:#8A5A00}.q .vt-st-p{background:#FEF3C7;color:#92400E}.q .vt-st-l{background:#ECFDF3;color:#166534}
.q .vt-pays{display:flex;gap:6px}.q .vt-pays span{flex:1;text-align:center;border:1px solid #E7E4DD;border-radius:10px;padding:8px 4px;font-weight:600;font-size:11.5px}.q .vt-pays .vt-pon{border-color:var(--amber);background:var(--amber-tint2)}
.q .vt-bar span{display:flex;justify-content:space-between;margin-bottom:5px}.q .vt-bar small{color:var(--ink3);font-family:var(--mono)}.q .vt-bar>i{display:block;height:10px;border-radius:99px;background:#F1EFEA}.q .vt-bar>i>i{display:block;height:100%;border-radius:99px;background:var(--amber)}
.q .vt-cols{height:110px;display:flex;align-items:flex-end;gap:8px;padding:0 4px}.q .vt-cols i{flex:1;border-radius:6px 6px 2px 2px;background:#FFE2A6}.q .vt-cols i:last-child{background:var(--amber)}
.q .vt-pa{background:var(--amber)}.q .vt-pw{background:#fff}
.q .vt-mono{font-family:var(--mono)}
.q .vt-fc{position:absolute;z-index:3;display:flex;gap:10px;align-items:center;background:#fff;border-radius:14px;padding:11px 14px;box-shadow:0 24px 44px -18px rgba(90,40,0,.45);animation:vtfloat 6s ease-in-out infinite;text-align:left}
.q .vt-fc b{display:block;font-size:13.5px}.q .vt-fc small{display:block;color:var(--ink3);font-size:11.5px;margin-top:1px}
.q .vt-l{left:max(16px,calc(50% - 440px));top:190px;width:240px}.q .vt-r{right:max(16px,calc(50% - 440px));top:330px;width:250px;animation-delay:-3s}
@keyframes vtfloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
.q .vt-dot{width:10px;height:10px;border-radius:50%;background:#16A34A;box-shadow:0 0 0 5px #DCFCE7;flex:none}
.q h2.vt-st{text-align:center;font-size:clamp(24px,3.2vw,36px);font-weight:800;letter-spacing:-.035em;margin:60px 0 6px;color:var(--ink)}
.q .vt-sd{text-align:center;color:var(--ink2);margin:0 auto 22px;max-width:560px;line-height:1.5}
.q .vt-feats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.q .vt-f{background:#fff;border:1px solid var(--pline);border-radius:20px;padding:22px}
.q .vt-fi{width:44px;height:44px;border-radius:13px;background:var(--amber-tint2);border:1px solid #F3E3C3;display:grid;place-items:center;font-size:21px;margin-bottom:14px}
.q .vt-f h3,.q .vt-steps h3{font-weight:700;color:var(--ink);font-size:16.5px;letter-spacing:-.01em;margin:0 0 6px}.q .vt-f p,.q .vt-steps p{margin:0;color:var(--ink2);font-size:14px;line-height:1.5}
.q .vt-flow{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap}
.q .vt-fl{display:inline-flex;align-items:center;gap:8px}.q .vt-fl i{color:var(--mute);font-style:normal}
.q .vt-fl>span{background:#fff;border:1px solid var(--pline);border-radius:999px;padding:9px 16px;font-weight:600}
.q .vt-fl>span.vt-hl{background:var(--amber);border-color:var(--amber);color:#fff}
.q .vt-steps{list-style:none;margin:0 auto;padding:28px 24px;max-width:960px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px;background:#fff;border:1px solid var(--pline);border-radius:24px;position:relative}
.q .vt-steps li{position:relative;display:flex;flex-direction:column;align-items:center;text-align:center;gap:12px}
.q .vt-steps li:not(:last-child)::after{content:"";position:absolute;top:22px;left:calc(50% + 32px);right:calc(-50% + 20px);border-top:2px dashed #EADFC8}
.q .vt-n{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;background:var(--amber-tint);color:var(--amber-ink);font:700 17px var(--mono);flex:none;position:relative;z-index:1}
.q .vt-last .vt-n{background:#ECFDF3;color:#15803D}.q .vt-n svg{width:20px;height:20px;stroke-width:2.6}
.q .vt-steps p{max-width:250px;margin:0 auto}
.q .vt-end{margin:60px 0 28px;text-align:center;background:#fff;border:1px solid var(--pline);border-radius:28px;padding:44px 20px}.q .vt-end .vt-badge{margin-bottom:16px}
.q .vt-end h2{font-size:clamp(24px,3.4vw,38px);font-weight:800;letter-spacing:-.035em;margin:0 0 8px;color:var(--ink)}.q .vt-end p{color:var(--ink2);margin:0 0 20px}
.q .vt-ov{position:fixed;inset:0;background:rgba(23,22,15,.38);z-index:130;display:grid;place-items:center;padding:16px}
.q .vt-act{width:min(480px,100%);max-height:92vh;overflow:auto;background:#fff;border-radius:20px;padding:24px;box-shadow:0 30px 80px rgba(41,37,36,.3);animation:vtup .2s ease-out}
@keyframes vtup{from{transform:translateY(12px);opacity:.4}}
.q .vt-act h3{font-weight:800;color:var(--ink);font-size:20px;letter-spacing:-.02em;margin:12px 0 4px}
.q .vt-act-t{color:var(--ink2);margin:0 0 12px}
.q .vt-act ul{list-style:none;padding:0;margin:14px 0 12px;display:grid;gap:10px}
.q .vt-act li{display:flex;gap:10px;line-height:1.45;color:var(--ink2)}.q .vt-act li svg{width:17px;height:17px;color:#15803D;flex:none;margin-top:2px}
.q .vt-act-n{font-size:12.5px;color:var(--ink3);margin:0 0 16px}
.q .vt-act-b{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
.q .vt-pr{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}.q .vt-pr b{font-size:28px;letter-spacing:-.03em;color:var(--dark)}.q .vt-pr span{color:var(--ink3);font-size:13px}
.q .vt-pls{display:grid;gap:8px;margin-bottom:12px}
.q .vt-ops{display:grid;gap:12px;margin:16px 0 4px}
.q .vt-op{position:relative;display:block;width:100%;text-align:left;border:0;background:#fff;border-radius:16px;padding:14px 16px;box-shadow:0 0 0 1px var(--pline);transition:box-shadow .15s,background .15s}
.q .vt-op:hover{box-shadow:0 0 0 1.5px #FED680}.q .vt-op.on{box-shadow:0 0 0 2px var(--amber);background:var(--amber-tint2)}
.q .vt-op.on .vt-or{border:5px solid var(--amber)}
.q .vt-op-h{display:flex;align-items:center;gap:10px}.q .vt-op-h b{flex:1;font-size:15px;color:var(--ink)}.q .vt-op-h>span{font-weight:800;font-size:15px;color:var(--ink);white-space:nowrap}.q .vt-op-h small{font-weight:500;font-size:11.5px;color:var(--ink3)}
.q .vt-op-d{display:block;font-size:13px;color:var(--ink2);margin:6px 0 0 26px;line-height:1.45}
.q .vt-op-c{display:flex;flex-wrap:wrap;gap:5px;margin:8px 0 0 26px}.q .vt-op-c i{font-style:normal;font-size:12px;font-weight:600;color:#15803D;background:#ECFDF3;border-radius:7px;padding:3px 8px}
.q div.vt-op-1{cursor:default}.q .vt-op-ok{width:16px;height:16px;flex:none;color:#fff;background:var(--amber);border-radius:50%;padding:3px;stroke-width:3.5}
.q .vt-op-tag{position:absolute;top:-10px;right:14px;font-style:normal;background:#15803D;color:#fff;font-size:11px;font-weight:700;border-radius:999px;padding:3px 9px}
.q .vt-op-f{font-size:12px;color:var(--ink3);margin:12px 0 16px;line-height:1.45}
.q .vt-pl{display:flex;align-items:center;gap:10px;width:100%;text-align:left;border:1px solid var(--pline);border-radius:12px;padding:10px 12px}
.q .vt-pl.vt-sel{border-color:var(--amber);background:var(--amber-tint2)}
.q .vt-or{width:16px;height:16px;border-radius:50%;border:2px solid #CFCAC0;flex:none}.q .vt-pl.vt-sel .vt-or{border:5px solid var(--amber)}
.q .vt-pln{flex:1;min-width:0}.q .vt-pln b{display:block;font-size:14px}.q .vt-pln small{color:var(--ink3);font-size:12px}
.q .vt-pln em{font-style:normal;font-size:11px;font-weight:700;color:#fff;background:var(--amber);border-radius:99px;padding:1px 7px;margin-left:6px;vertical-align:1px}
@media(max-width:900px){.q .vt-fc{display:none}.q .vt-feats,.q .vt-steps{grid-template-columns:1fr}.q .vt-steps{padding:20px;gap:18px}.q .vt-steps li{flex-direction:row;text-align:left;align-items:flex-start}.q .vt-steps li:not(:last-child)::after{top:48px;bottom:-14px;left:21px;right:auto;border-top:0;border-left:2px dashed #EADFC8}.q .vt-steps p{margin:0}.q .vt-stage{border-radius:22px}.q .vt-ph{width:262px;height:540px}.q .vt-hero{padding-top:6px}}
@media(max-width:700px){.q .vt-ov{place-items:end center;padding:0}.q .vt-act{border-radius:20px 20px 0 0;width:100%;max-height:calc(100vh - 64px);max-height:calc(100dvh - 64px)}.q .vt-cta>*{flex:1 1 auto;justify-content:center}}
`;

"use client";
// Más módulos (004 · v57-v58) y vitrina de cada módulo sin activar.
// Direcciones: /panel/mas-modulos (lista) y /panel/mas-modulos/<modulo>. Si el módulo tiene vitrina y el local
// no lo tiene, esa dirección muestra la vitrina; si no, la lista con el modal centrado del módulo.
// Precios y lo contratado: /api/billing/subscription-data. Activar = Mi suscripción con el módulo marcado
// (?agregar=...), donde se confirma y se paga con /api/billing/subscription-pay como siempre.
import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { X, Plus, Check, ChevronRight, Clock } from "lucide-react";
import { Btn, Empty, Pill, V2Styles, fmt } from "@/components/v2/ui";
import { MODS, IconoGenerico, type ModDef, type ModId, usable, enSuscripcion, precio, planesDe, hrefAgregar, addonDe, esProximamente } from "./catalogo";
import { useModulos, puedeVerModulos, puedeActivar } from "./useModulos";
import { Vitrina, VITRINA_CSS } from "./Vitrina";
import type { Prod } from "./useModulos";

import CargaQC from "@/components/v2/CargaQC";
const IVA = 0.19;
const BASE = "/panel/mas-modulos";
// Tienda online: su tienda real en vista previa (aunque no esté activada), con pedidos de prueba.
const tiendaPrevia = (slug: string) => `/api/panel/vista-tienda?slug=${encodeURIComponent(slug)}`;

type Item = { m: ModDef; on: boolean; sub: boolean; uso: boolean | null; p: { neto: number; desde: boolean; unico?: number } | null; soon: boolean };

export default function MasModulosV2() {
  const pathname = usePathname() || BASE;
  const slugUrl = pathname.startsWith(BASE + "/") ? pathname.slice(BASE.length + 1).split("/")[0] : null;
  const [slug, setSlug] = useState<string | null>(slugUrl);
  useEffect(() => { setSlug(slugUrl); }, [slugUrl]);
  useEffect(() => {
    const h = () => { const p = window.location.pathname; setSlug(p.startsWith(BASE + "/") ? p.slice(BASE.length + 1).split("/")[0] : null); };
    window.addEventListener("popstate", h); return () => window.removeEventListener("popstate", h);
  }, []);
  const ir = (s: string | null) => { window.history.pushState(null, "", s ? `${BASE}/${s}` : BASE); setSlug(s); setVer(null); window.scrollTo({ top: 0 }); };
  // «Ver más» abre el modal del módulo encima de la lista (/panel/mas-modulos?ver=<modulo>), sin salir de la página.
  // La presentación completa con su carta («Míralo con tu carta») es /panel/mas-modulos/<modulo>.
  const [verMod, setVer] = useState<string | null>(null);
  useEffect(() => {
    const leer = () => setVer(new URLSearchParams(window.location.search).get("ver"));
    leer(); window.addEventListener("popstate", leer); return () => window.removeEventListener("popstate", leer);
  }, []);
  const abrirModal = (s: string | null) => { window.history.pushState(null, "", s ? `${BASE}?ver=${s}` : BASE); setVer(s); };

  const { session, local, sub, loy, prods, err, reload } = useModulos(true);
  const role = session?.role;
  const sel = session?.restaurants.find((r) => r.id === session?.selectedRestaurantId);
  const ver = puedeVerModulos(role);
  const canAct = puedeActivar(role, sel?.menuSections);

  // Lista: los módulos con ficha + los add-ons que el superadmin haya agregado al catálogo y no tengan ficha.
  const items: Item[] = useMemo(() => {
    if (!sub) return [];
    const extra: ModDef[] = sub.catalog.addons
      .filter((a) => !MODS.some((m) => addonDe(m, sub)?.id === a.id))
      .map((a) => ({ slug: a.id as ModId, nombre: a.name, icon: IconoGenerico, cobro: { tipo: "addon", id: a.id }, pitch: a.subtitle || a.features.join(" · "), promesa: a.name, ben: a.features.slice(0, 3).map((f) => ["✓", f, ""] as [string, string, string]) }));
    return [...MODS, ...extra].map((m) => {
      const u = usable(m, local, loy);
      const s = enSuscripcion(m, null, sub);
      // Si ya paga un plan (tienda o POS), se muestra el precio de SU plan, no el «desde».
      const cob = m.cobro;
      const suyo = s && cob?.tipo === "plan" ? sub.subscriptions.find((x) => x.itemType === "plan" && (cob.cat === "__plans" ? !x.categoryId || x.categoryId === "__plans" : x.categoryId === cob.cat)) : null;
      return { m, uso: u, sub: s, on: s || u === true, p: suyo ? { neto: suyo.price, desde: false, unico: 0 } : precio(m, sub), soon: esProximamente(m, sub) };
    }).filter((it) => it.on || it.p || !it.m.cobro); // si el superadmin sacó un add-on del catálogo, no se ofrece
  }, [sub, local, loy]);

  // La lista la ve el dueño o el administrador; la vitrina de un módulo la ve cualquiera que llegue desde el menú
  // (dueño, dic 2026: «todos ven todos los módulos»). Quien no puede activar ve «Pídele al dueño…».
  const sinPermiso = <div className="q"><V2Styles /><Empty title="Más módulos lo ve el dueño del local" text="Si necesitas algo nuevo, pídeselo al dueño o a un administrador." /></div>;
  if (!ver && !MODS.find((m) => m.slug === slug)?.vitrina) return sinPermiso;
  if (err) return <div className="q"><V2Styles /><Empty title="No pudimos cargar los módulos" action={<Btn onClick={reload}>Reintentar</Btn>} /></div>;
  if (!sub || !loy) return <div className="q"><V2Styles /><Styles /><CargaQC enPagina /></div>;

  const actual = slug ? items.find((it) => it.m.slug === slug) : null;
  if (actual?.m.vitrina && !actual.uso) {
    return <div className="q"><V2Styles /><Styles /><Vitrina m={actual.m} local={local} sub={sub} prods={prods} canAct={canAct} enPlan={actual.sub && actual.m.slug !== "app"} /></div>;
  }
  if (!ver) return sinPermiso;
  const off = items.filter((it) => !it.on);
  const on = items.filter((it) => it.on);
  const abrir = (it: Item) => abrirModal(it.m.slug);
  const enModal = verMod ? items.find((it) => it.m.slug === verMod) : actual;

  return (
    <div className="q"><V2Styles /><Styles />
      <div className="q-hd"><div><h1>Más módulos</h1><p className="q-lead">Suma lo que tu local necesita y quítalo cuando quieras.</p></div></div>
      {off.length > 0 && <>
        <div className="mm-eb">Para sumar a tu local</div>
        <div className="mm-grid">{off.map((it) => {
          const Icon = it.m.icon;
          return (
            <div role="button" tabIndex={0} key={it.m.slug} className="mm-card" onClick={() => abrir(it)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrir(it); } }}>
              <span className="mm-ct"><span className="mm-ic"><Icon /></span>{it.m.vitrina && (it.m.slug === "tienda-online" && local?.slug
                ? <a className="mm-tag" href={tiendaPrevia(local.slug)} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()}>Mira tu tienda ↗</a>
                : <a className="mm-tag" href={`${BASE}/${it.m.slug}`} onClick={(e) => { e.preventDefault(); e.stopPropagation(); ir(it.m.slug); }}>Míralo con tu carta →</a>)}</span>
              <b>{it.m.nombre}</b>
              <small>{it.m.pitch}</small>
              <span className="mm-cb"><span className="mm-cp">{it.soon ? <span className="mm-soon">Próximamente</span> : it.p ? <>{it.p.desde && <em>Desde </em>}<b>{fmt(it.p.neto)}</b><small>/mes</small></> : <small>Lo vemos contigo</small>}</span><span className="mm-more">Ver más →</span></span>
            </div>
          );
        })}</div>
      </>}
      {off.length === 0 && <div className="q-box pad mm-all"><b>Tienes todos los módulos activos 🎉</b></div>}
      {on.length > 0 && <>
        <div className="mm-eb" style={{ marginTop: 22 }}>Ya en tu plan</div>
        <div className="q-box mm-list">{on.map((it) => {
          const Icon = it.m.icon;
          return (
            <button type="button" key={it.m.slug} className="mm-row" onClick={() => abrir(it)}>
              <span className="mm-ic"><Icon /></span>
              <span className="mm-nm"><b>{it.m.nombre}</b><small>{it.m.pitch}</small></span>
              {it.sub ? <Pill tone="ok">En tu plan</Pill> : <Pill tone="mute">Activo</Pill>}
              <span className="mm-pr">{it.sub && it.p ? <><b>{fmt(it.p.neto)}</b><small>/mes</small></> : null}</span>
              <ChevronRight className="mm-chev" />
            </button>
          );
        })}</div>
      </>}
      <p className="q-note mm-foot">Se cobran por Flow junto a tu mensualidad. Si sumas uno a mitad de mes, pagas solo los días que quedan; si quitas uno, se deja de cobrar desde el mes siguiente. Tus planes están en <a className="mm-lnk" href="/panel/suscripcion">Mi suscripción</a>.</p>
      {enModal && <ModalModulo it={enModal} sub={sub} prods={prods} local={local} canAct={canAct} onClose={() => (verMod ? abrirModal(null) : ir(null))} onVitrina={enModal.m.vitrina && !enModal.uso ? () => ir(enModal.m.slug) : undefined} />}
    </div>
  );
}

function ModalModulo({ it, sub, prods, local, canAct, onClose, onVitrina }: { it: Item; sub: NonNullable<ReturnType<typeof useModulos>["sub"]>; prods: Prod[] | null; local: ReturnType<typeof useModulos>["local"]; canAct: boolean; onClose: () => void; onVitrina?: () => void }) {
  const { m, on, p, soon } = it;
  const Icon = m.icon;
  const planes = m.cobro?.tipo === "plan" ? planesDe(m.cobro.cat, sub) : [];
  const [plan, setPlan] = useState<string | null>(planes.find((x) => x.recommended)?.id || planes[0]?.id || null);
  const neto = planes.length && !on ? planes.find((x) => x.id === plan)?.price ?? 0 : p?.neto ?? 0;
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    const o = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", h); document.body.style.overflow = o; };
  }, [onClose]);
  const addonId = addonDe(m, sub)?.id ?? null;

  return (
    <div className="mm-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="mm-mx" role="dialog" aria-modal="true" aria-label={m.nombre}>
        <div className="mm-l">
          <div className="mm-top"><span className="mm-xi"><Icon /></span>{on && <span className={`mm-tagx${it.sub ? " mm-ok" : " mm-mute"}`}>{it.sub ? "En tu plan" : "Activo"}</span>}</div>
          <small className="mm-n">{m.nombre}</small>
          <h2>{m.promesa}</h2>
          <div className="mm-v"><Ilus slug={m.slug} local={local} prods={prods} /></div>
          {onVitrina && (it.m.slug === "tienda-online" && local?.slug
            ? <a className="mm-vit" href={tiendaPrevia(local.slug)} target="_blank" rel="noopener">Mira tu tienda y haz un pedido de prueba ↗</a>
            : <button type="button" className="mm-vit" onClick={onVitrina}>Míralo con tu carta →</button>)}
        </div>
        <div className="mm-r">
          <button type="button" className="q-btn q-ghost q-ico mm-x" onClick={onClose} aria-label="Cerrar"><X /></button>
          {neto > 0 ? <>
            <div className="mm-p">{p?.desde && on && <small>Desde</small>}<b>{fmt(neto)}</b><span>/mes + IVA</span></div>
            {p?.unico && !on ? <p className="mm-note"><b>+ {fmt(p.unico)} pago único</b> de implementación (una sola vez). Luego {fmt(Math.round(neto * (1 + IVA)))} al mes con IVA, por Flow junto a tu mensualidad.</p>
              : <p className="mm-note">{fmt(Math.round(neto * (1 + IVA)))} con IVA. Se cobra por Flow junto a tu mensualidad.</p>}
          </> : !m.cobro ? <p className="mm-note mm-np">Se prepara a la medida de tu local: escríbenos y te contamos el precio.</p> : null}
          {planes.length > 0 && !on && <div className="mm-pls">{planes.map((x) => (
            <button type="button" key={x.id} className={`mm-pl${plan === x.id ? " mm-sel" : ""}`} onClick={() => setPlan(x.id)}>
              <span className="mm-or" /><span className="mm-pln"><b>{x.name}{x.recommended && <em>Recomendado</em>}</b><small>{x.features[0]}</small></span><b>{fmt(x.price)}</b>
            </button>))}</div>}
          <div className="mm-g">{m.ben.map(([e, b, s]) => <div key={b}><span>{e}</span><p><b>{b}</b>{s && <small>{s}</small>}</p></div>)}</div>
          <div className="mm-cta">
            {on ? <>
              <div className="mm-on"><span className="mm-ok2"><Check /></span><span><b>{it.sub ? "Activo en tu plan" : "Ya lo tienes activo"}</b>{it.sub && it.uso === false ? <small>{m.slug === "app" ? <>Viene en tu plan. <a href="/panel/mas-modulos/app">Pide tu app aquí</a>.</> : <>Si aún no lo ves en tu menú, <a href="/panel/ayuda">escríbenos</a> y lo dejamos listo.</>}</small> : !it.sub ? <small>Viene con tu cuenta.</small> : null}</span></div>
              <div className="mm-br">
                {m.abrir && it.uso !== false && <a className="q-btn q-pri mm-go" href={m.abrir}>Abrir {m.donde?.split("›").pop()?.trim() || m.nombre}<ChevronRight /></a>}
                {it.sub && addonId && canAct && <a className="mm-q" href={`/panel/suscripcion?detalle=mod:${addonId}`}>Quitar de mi plan</a>}
              </div>
            </> : soon ? <div className="mm-br"><span className="q-btn mm-go mm-soon-btn" aria-disabled="true"><Clock />Próximamente</span><small>Estamos terminando este módulo.<br />Te avisamos apenas puedas activarlo.</small></div>
              : !canAct ? <p className="mm-ask">Pídele al dueño del local que lo active desde Mi suscripción.</p>
              : m.cobro ? <div className="mm-br"><a className="q-btn q-pri mm-go" href={hrefAgregar(m, plan, sub)}><Plus />Añadir al plan</a><small>Sin permanencia.<br />Lo confirmas en Mi suscripción.</small></div>
                : <div className="mm-br"><a className="q-btn q-pri mm-go" href={`/panel/mas-modulos/${m.slug}`}>{m.slug === "app" ? "Quiero mi app" : "Ver cómo funciona"}</a></div>}
          </div>
          {m.donde && <small className="mm-wh">Lo encuentras en el menú en <b>{m.donde}</b>.</small>}
        </div>
      </div>
    </div>
  );
}

/** Ilustración del módulo funcionando (lado izquierdo del modal), con el nombre y la carta del local. */
function Ilus({ slug, local, prods }: { slug: string; local: ReturnType<typeof useModulos>["local"]; prods: Prod[] | null }) {
  const nombre = local?.name || "Tu local";
  const ps = prods && prods.length ? prods : [{ id: "a", name: "Tu plato estrella", price: 8900, foto: null }, { id: "b", name: "Tu segundo favorito", price: 7900, foto: null }, { id: "c", name: "Un postre", price: 3500, foto: null }];
  const ini = nombre.trim()[0]?.toUpperCase();
  const tel = (t: string, cta: string) => <div className="mv-ph"><div className="mv-pt">{t}</div>{ps.slice(0, 3).map((p) => <div className="mv-pr" key={p.id}><i style={p.foto ? { backgroundImage: `url("${p.foto}")` } : undefined} /><span><b>{p.name}</b><small>{fmt(p.price)}</small></span></div>)}<span className="mv-btn">{cta}</span></div>;
  const toast = (t: string, s: string, ok = false) => <div className="mv-t"><span className={`mv-ti${ok ? " mv-tok" : ""}`}>{ok ? "✓" : "🔔"}</span><span><b>{t}</b><small>{s}</small></span></div>;
  switch (slug) {
    case "tienda-online": return <>{tel(local?.slug ? `quierocomer.com/ecommerce/${local.slug}` : "Tu tienda", `Pedir · ${fmt(ps[0].price + (ps[1]?.price || 0))}`)}{toast("Nuevo pedido #1044", "Retiro · pagado online", true)}</>;
    case "menu-digital": return tel(`${nombre} · Mesa 4`, "🔔 Llamar al garzón");
    case "app": return <>{tel(nombre, "Pedir en la app")}{toast(nombre, "🎉 Hoy 2×1 en la app")}</>;
    case "pedidos-whatsapp": return <div className="mv-chat"><span className="mv-in"><b>Pedido · desde tu carta</b><small>1 × {ps[0].name} · {fmt(ps[0].price)}</small><small>Delivery · paga en efectivo</small></span><span className="mv-out">¡Recibido! Llega en 40 min 🛵</span></div>;
    case "loyalty": return <div className="mv-loy"><div><b>{nombre} Club</b><small>Martina · 7 de 10 sellos</small></div><div className="mv-st">{Array.from({ length: 10 }, (_, i) => <i key={i} className={i < 7 ? "mv-on" : ""} />)}</div><small>Te faltan 3 para tu premio</small></div>;
    case "repartidores": return <><div className="mv-map"><svg viewBox="0 0 300 180"><path d="M20 150 C 80 140, 90 70, 160 80 S 250 40, 280 30" /></svg><span className="mv-pin mv-a">🏪</span><span className="mv-pin mv-b">🏠</span><span className="mv-rid">🛵</span></div>{toast("Pedro va en camino", "Pedido #5561 · llega en 12 min")}</>;
    case "apps-de-delivery": return <div className="mv-apps">{[["Uber Eats", "#06C167", "#4821"], ["PedidosYa", "#FA0050", "#88213"]].map(([n, c, o], i) => <div className="mv-o" key={n} style={{ ["--d" as string]: i }}><i style={{ background: c }} /><span><b>{n} · {o}</b><small>{i === 0 ? `2 × ${ps[0].name}` : `1 × ${ps[1]?.name || ps[0].name}`}</small></span><em>Nuevo</em></div>)}<div className="mv-pos">🧾 Llegan a tu punto de venta</div></div>;
    case "mesas": return <div className="mv-tab">{[["1", "", ""], ["2", "mv-oc", fmt(24300)], ["3", "", ""], ["4", "mv-pay", fmt(48200)], ["5", "mv-oc", fmt(12900)], ["6", "", ""]].map(([n, c, mo]) => <span key={n} className={c}><b>{n}</b><small>{mo || "Libre"}</small></span>)}</div>;
    case "recuperacion-de-clientes": return <><div className="mv-m"><div className="mv-h"><span className="mv-l">{ini}</span><span><b>{nombre}</b><small>para Joaquín</small></span></div><div className="mv-b"><b>Te echamos de menos, Joaquín</b><small>Vuelve esta semana con un 15% de descuento.</small><span className="mv-cod">VUELVE-T7M4ZD</span></div></div>{toast("Joaquín volvió", "Usó su cupón", true)}</>;
    case "reservas": return <><div className="mv-ph"><div className="mv-pt">Reservas de hoy · {nombre}</div>{[["20:00 · Martina", "4 personas · Mesa 6", "Sentado", true], ["20:30 · Diego", "2 personas · Mesa 2", "Confirmó", true], ["21:00 · Camila", "6 personas · Mesas 8 y 9", "Por llegar", false]].map(([n, d, e, ok]) => <div className="mv-pr" key={n as string}><span><b>{n}</b><small>{d}</small></span><em className={`mv-st${ok ? " mv-stok" : ""}`}>{e}</em></div>)}<span className="mv-btn">Ver calendario</span></div>{toast("Reserva nueva", "Joaquín · 3 personas · mañana 21:30", true)}</>;
    case "boletas-electronicas":
    case "punto-de-venta": {
      const tot = ps[0].price * 2 + (ps[1]?.price || 0);
      return <div className="mv-bol"><b>{slug === "punto-de-venta" ? "COMANDA · MESA 4" : "BOLETA ELECTRÓNICA"}</b><small>{slug === "punto-de-venta" ? nombre : "N° 104.233 · SII"}</small><div><span>2 {ps[0].name}</span><span>{fmt(ps[0].price * 2)}</span></div>{ps[1] && <div><span>1 {ps[1].name}</span><span>{fmt(ps[1].price)}</span></div>}<div className="mv-tot"><span>Total</span><span>{fmt(tot)}</span></div></div>;
    }
    case "inventario": return <div className="mv-ph"><div className="mv-pt">Bodega · {nombre}</div>{[["Tomate", "Quedan 2 kg", "Bajo"], ["Palta", "Quedan 6 un.", "Bajo"], ["Pan", "40 un.", "OK"]].map(([n, q, e]) => <div className="mv-pr" key={n}><span><b>{n}</b><small>{q}</small></span><em className={`mv-st${e === "OK" ? " mv-stok" : ""}`}>{e}</em></div>)}<span className="mv-btn">Ver lista de compras</span></div>;
    case "finanzas": return <div className="mv-ph"><div className="mv-pt">Flujo de caja · {nombre}</div><div className="mv-cols">{[52, 61, 48, 70, 66, 78].map((h, i) => <i key={i} style={{ height: `${h}%` }} />)}</div><div className="mv-pr"><span><b>Te queda este mes</b><small>Ingresos menos egresos</small></span><em className="mv-st mv-stok">$2.180.000</em></div></div>;
    default: return null;
  }
}

function Styles() { return <style>{CSS + VITRINA_CSS}</style>; }
const CSS = `
.q .mm-eb{font:600 11px var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--mute);margin:4px 2px 10px}
.q .mm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px}
.q .mm-card{display:flex;flex-direction:column;gap:6px;text-align:left;background:#fff;border:1px solid #EFEDE8;border-radius:16px;padding:16px;transition:border-color .15s,box-shadow .15s;min-width:0}
.q .mm-card:hover{border-color:#E4D3B8;box-shadow:0 6px 20px rgba(41,37,36,.06)}
.q .mm-ct{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
.q .mm-ic{width:40px;height:40px;border-radius:12px;background:var(--amber-tint2);color:#8A5A00;display:grid;place-items:center;flex:none}.q .mm-ic svg{width:20px;height:20px}
.q .mm-tag{font:600 10.5px var(--mono);letter-spacing:.04em;text-transform:uppercase;color:var(--amber-ink);border:1px solid #F3DDB0;border-radius:99px;padding:3px 9px;text-decoration:none;background:#fff;transition:background .15s}
.q .mm-tag:hover{background:var(--amber-tint2)}
.q .mm-card{cursor:pointer}
.q a.mm-vit{text-decoration:none;text-align:center}.q .mm-vit{margin:12px 0 22px;align-self:center;background:#fff;border:1px solid #F3DDB0;border-radius:999px;padding:8px 14px;font:inherit;font-size:13px;font-weight:700;color:var(--amber-ink);cursor:pointer}.q .mm-vit:hover{background:var(--amber-tint2)}
.q .mv-st{margin-left:auto;font-style:normal;font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px;background:#FEF3C7;color:#92400E;white-space:nowrap}.q .mv-stok{background:#ECFDF3;color:#166534}
.q .mv-cols{height:80px;display:flex;align-items:flex-end;gap:6px;margin:6px 0}.q .mv-cols i{flex:1;border-radius:5px 5px 2px 2px;background:#FFE2A6}.q .mv-cols i:last-child{background:#FEAC01}
.q .mm-card>b{font-size:15.5px}.q .mm-card>small{color:var(--ink2);font-size:13.5px;line-height:1.45;flex:1}
.q .mm-cb{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:10px;padding-top:12px;border-top:1px solid #F3F1EC}
.q .mm-cp b{font-size:16px;color:var(--ink)}.q .mm-cp small{color:var(--ink3);font-size:12.5px;margin-left:2px}.q .mm-cp em{font-style:normal;font-size:12.5px;color:var(--ink3);font-weight:600}
.q .mm-more{color:var(--amber-ink);font-weight:600;text-decoration:underline;text-underline-offset:3px;white-space:nowrap}
.q .mm-list{padding:0}
.q .mm-row{display:flex;align-items:center;gap:14px;width:100%;text-align:left;padding:12px 16px;border-top:1px solid #F3F1EC;background:#fff}.q .mm-row:first-child{border-top:0}.q .mm-row:hover{background:#FCFBF9}
.q .mm-nm{flex:1;min-width:0}.q .mm-nm b{display:block;font-size:14.5px}.q .mm-nm small{display:block;color:var(--ink3);font-size:12.5px;margin-top:1px}
.q .mm-pr{width:96px;text-align:right;flex:none}.q .mm-pr b{font-size:13.5px;font-variant-numeric:tabular-nums}.q .mm-pr small{display:block;font-size:11.5px;color:var(--ink3)}
.q .mm-chev{width:16px;height:16px;color:#C9C4B8;flex:none}
.q .mm-foot{margin-top:14px}.q .mm-lnk{color:var(--amber-ink);font-weight:600}
.q .mm-all{text-align:center}
.q .mm-ov{position:fixed;inset:0;background:rgba(23,22,15,.38);z-index:130;display:grid;place-items:center;padding:20px}
.q .mm-mx{width:min(940px,100%);display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);overflow:hidden;border-radius:26px;max-height:min(90vh,760px);box-shadow:0 40px 100px rgba(41,37,36,.35);background:#fff;animation:mmin .25s ease-out}
@keyframes mmin{from{transform:translateY(14px) scale(.98);opacity:.3}}
.q .mm-l{position:relative;padding:28px 28px 0;background:radial-gradient(120% 80% at 0% 0%,#FFF4E2 0%,#FDEBD0 45%,#F7DDBA 100%);display:flex;flex-direction:column;overflow:hidden;min-height:0}
.q .mm-top{display:flex;align-items:center;gap:10px}
.q .mm-xi{width:46px;height:46px;border-radius:14px;background:#fff;color:#B45F06;display:grid;place-items:center;box-shadow:0 6px 18px rgba(180,95,6,.18)}.q .mm-xi svg{width:22px;height:22px}
.q .mm-tagx{font-size:11.5px;font-weight:700;padding:4px 10px;border-radius:99px;color:#fff}.q .mm-ok{background:#16A34A}.q .mm-mute{background:var(--dark)}
.q .mm-n{display:block;margin-top:18px;font-size:12.5px;font-weight:700;color:#8A5A00;letter-spacing:.04em;text-transform:uppercase}
.q .mm-l h2{font-weight:800;font-size:27px;line-height:1.15;letter-spacing:-.02em;margin:6px 0 0;color:var(--dark);max-width:380px}
.q .mm-v{flex:1;display:flex;flex-direction:column;justify-content:flex-end;gap:12px;padding:24px 0 28px;min-height:250px}
.q .mm-r{position:relative;padding:28px 28px 22px;overflow-y:auto;display:flex;flex-direction:column;gap:16px;background:#fff}
.q .mm-x{position:absolute;top:16px;right:16px}
.q .mm-p{display:flex;align-items:baseline;gap:6px;padding-right:40px}.q .mm-p small{font-size:13px;color:var(--ink3);font-weight:600}.q .mm-p b{font-size:38px;letter-spacing:-.03em;color:var(--dark)}.q .mm-p span{color:var(--ink3);font-size:13.5px}
.q .mm-note{margin:-8px 0 0;color:var(--ink2);font-size:13px;line-height:1.5}.q .mm-np{margin:0;padding-right:40px}
.q .mm-pls{display:grid;gap:8px}
.q .mm-pl{display:flex;align-items:center;gap:10px;width:100%;text-align:left;border:1px solid var(--pline);border-radius:12px;padding:10px 12px}
.q .mm-pl.mm-sel{border-color:var(--amber);background:var(--amber-tint2)}
.q .mm-or{width:16px;height:16px;border-radius:50%;border:2px solid #CFCAC0;flex:none}.q .mm-pl.mm-sel .mm-or{border:5px solid var(--amber)}
.q .mm-pln{flex:1;min-width:0}.q .mm-pln b{display:block;font-size:14px}.q .mm-pln small{color:var(--ink3);font-size:12px}
.q .mm-pln em{font-style:normal;font-size:11px;font-weight:700;color:#fff;background:var(--amber);border-radius:99px;padding:1px 7px;margin-left:6px;vertical-align:1px}
.q .mm-g{display:flex;flex-direction:column;gap:14px;padding:4px 0}.q .mm-g>div{display:flex;gap:12px;align-items:flex-start}
.q .mm-g>div>span{width:36px;height:36px;border-radius:11px;background:#FAF6EE;display:grid;place-items:center;flex:none;font-size:17px}
.q .mm-g p{margin:0}.q .mm-g b{display:block;font-size:14.5px}.q .mm-g small{display:block;color:var(--ink2);font-size:13px;line-height:1.45;margin-top:2px}
.q .mm-cta{display:flex;flex-direction:column;gap:10px;margin-top:auto;padding-top:4px}
.q .mm-br{display:flex;align-items:center;gap:16px;flex-wrap:wrap}.q .mm-br>small{font-size:12.5px;line-height:1.35;color:var(--ink3)}
.q a.mm-go{height:46px;padding:0 22px 0 18px;font-size:15px;font-weight:700;border-radius:12px;gap:8px;text-decoration:none;justify-content:center;box-shadow:0 4px 12px rgba(254,172,1,.22)}
.q .mm-go svg{width:17px;height:17px;stroke-width:2.4}
.q .mm-soon{display:inline-block;font-size:11.5px;font-weight:800;letter-spacing:.3px;text-transform:uppercase;color:#6B4600;background:var(--amber-tint2);border:1px solid var(--amber);border-radius:50px;padding:3px 10px}
.q span.mm-soon-btn{display:inline-flex;align-items:center;height:46px;padding:0 22px 0 18px;font-size:15px;font-weight:700;border-radius:12px;gap:8px;justify-content:center;background:#EFE9DD;color:#6B4600;border:1px solid var(--amber);cursor:default;box-shadow:none}
.q .mm-soon-btn svg{width:17px;height:17px;stroke-width:2.4}
.q .mm-on{display:flex;align-items:center;gap:10px}.q .mm-on b{display:block;font-size:14px}.q .mm-on small{display:block;font-size:12.5px;color:var(--ink3)}.q .mm-on a{color:var(--amber-ink);font-weight:600}
.q .mm-ok2{width:30px;height:30px;border-radius:50%;background:#DCFCE7;color:#15803D;display:grid;place-items:center;flex:none}.q .mm-ok2 svg{width:17px;height:17px}
.q .mm-q{font-size:13px;color:var(--ink3);margin-left:auto;text-decoration:underline;text-underline-offset:3px}
.q .mm-ask{margin:0;padding:12px 14px;border-radius:12px;background:var(--amber-tint2);color:#6B4600;font-weight:600}
.q .mm-wh{color:var(--ink3);font-size:12px;text-align:center}
.q .mv-ph{width:210px;margin:0 auto;background:#fff;border-radius:26px;padding:14px;box-shadow:0 20px 44px rgba(120,70,10,.18);border:6px solid var(--dark);display:flex;flex-direction:column;gap:8px;text-align:center}
.q .mv-pt{font-weight:700;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.q .mv-pr{display:flex;align-items:center;gap:8px;text-align:left}.q .mv-pr i{width:34px;height:34px;border-radius:9px;flex:none;background:linear-gradient(135deg,#FFF1D1,#F7DDB0) center/cover}
.q .mv-pr span{min-width:0}.q .mv-pr b{display:block;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.q .mv-pr small{font-size:11px;color:var(--ink3)}
.q .mv-btn{display:inline-block;background:var(--amber);color:#fff;font-weight:700;font-size:12.5px;padding:8px 16px;border-radius:99px}
.q .mv-t{display:flex;align-items:center;gap:10px;background:rgba(255,255,255,.94);border-radius:16px;padding:11px 14px;box-shadow:0 12px 30px rgba(120,70,10,.14);max-width:330px;margin-left:auto;animation:mvin .6s .3s both}
.q .mv-t b{display:block;font-size:13.5px}.q .mv-t small{display:block;font-size:12px;color:var(--ink2);margin-top:1px}
.q .mv-ti{width:34px;height:34px;border-radius:11px;background:var(--amber-tint2);display:grid;place-items:center;flex:none}.q .mv-tok{background:#DCFCE7;color:#15803D;font-weight:800}
@keyframes mvin{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.q .mv-chat{display:flex;flex-direction:column;gap:8px;max-width:330px}.q .mv-chat span{max-width:80%;padding:9px 12px;border-radius:14px;font-size:12.5px;box-shadow:0 6px 16px rgba(120,70,10,.1)}
.q .mv-in{background:#fff;align-self:flex-start;border-bottom-left-radius:4px}.q .mv-out{background:#DCF8C6;align-self:flex-end;border-bottom-right-radius:4px}.q .mv-chat b{display:block}.q .mv-chat small{display:block;color:var(--ink2)}
.q .mv-loy{background:linear-gradient(135deg,#57534E,#78716C);color:#fff;border-radius:20px;padding:18px;max-width:330px;box-shadow:0 18px 40px rgba(60,50,40,.3);transform:rotate(-2deg)}
.q .mv-loy b{font-size:16px}.q .mv-loy small{display:block;opacity:.85;font-size:12px}
.q .mv-st{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin:14px 0 10px}.q .mv-st i{aspect-ratio:1;border-radius:50%;border:2px dashed rgba(255,255,255,.45)}.q .mv-st i.mv-on{background:var(--amber);border:0}
.q .mv-map{position:relative;height:190px;border-radius:18px;background:#FFFDF8;box-shadow:0 14px 34px rgba(120,70,10,.14);overflow:hidden;background-image:linear-gradient(#F3EEE4 1px,transparent 1px),linear-gradient(90deg,#F3EEE4 1px,transparent 1px);background-size:28px 28px}
.q .mv-map svg{position:absolute;inset:0;width:100%;height:100%}.q .mv-map path{fill:none;stroke:var(--amber);stroke-width:4;stroke-dasharray:8 6;stroke-linecap:round}
.q .mv-pin,.q .mv-rid{position:absolute;width:34px;height:34px;border-radius:50%;background:#fff;display:grid;place-items:center;box-shadow:0 6px 14px rgba(0,0,0,.15)}
.q .mv-a{left:4%;bottom:8%}.q .mv-b{right:4%;top:6%}.q .mv-rid{left:48%;top:36%;background:var(--amber)}
.q .mv-apps{display:flex;flex-direction:column;gap:8px;max-width:340px}
.q .mv-o{display:flex;align-items:center;gap:10px;background:#fff;border-radius:14px;padding:10px 12px;box-shadow:0 10px 24px rgba(120,70,10,.12);animation:mvin .5s calc(var(--d)*.15s) both}
.q .mv-o>i{width:10px;height:10px;border-radius:50%;flex:none}.q .mv-o span{flex:1;min-width:0}.q .mv-o b{display:block;font-size:13px}.q .mv-o small{font-size:12px;color:var(--ink3)}
.q .mv-o em{font-style:normal;font-size:11px;font-weight:700;color:#8A5A00;background:var(--amber-tint2);padding:2px 8px;border-radius:99px}
.q .mv-pos{font-weight:600;color:#6B4600;font-size:13px;padding:6px 2px}
.q .mv-tab{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;max-width:340px}
.q .mv-tab span{background:#fff;border-radius:16px;padding:14px 10px;text-align:center;box-shadow:0 10px 22px rgba(120,70,10,.1);border:2px solid transparent}
.q .mv-tab b{display:block;font-size:18px}.q .mv-tab small{font-size:11.5px;color:var(--ink3)}
.q .mv-tab .mv-oc{border-color:#FBD786}.q .mv-tab .mv-oc small{color:#8A5A00;font-weight:700}.q .mv-tab .mv-pay{border-color:#86C49A}.q .mv-tab .mv-pay small{color:#15803D;font-weight:700}
.q .mv-m{background:#fff;border-radius:18px;box-shadow:0 18px 40px rgba(120,70,10,.16);overflow:hidden;transform:rotate(-1.5deg);max-width:340px}
.q .mv-h{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid #F3F1EC}.q .mv-h b{display:block;font-size:13px}.q .mv-h small{display:block;font-size:11.5px;color:var(--ink3)}
.q .mv-l{width:30px;height:30px;border-radius:9px;background:var(--amber);color:#fff;font-weight:800;display:grid;place-items:center;font-size:14px;flex:none}
.q .mv-b{padding:16px 16px 18px;text-align:center}.q .mv-b>b{display:block;font-size:16.5px}.q .mv-b>small{display:block;color:var(--ink2);font-size:12.5px;margin:6px 0 12px;line-height:1.4}
.q .mv-cod{display:inline-block;font:700 13px var(--mono);color:#8A5A00;border:1.5px dashed #F3C98A;border-radius:8px;padding:6px 12px;background:var(--amber-tint2)}
.q .mv-bol{background:#fff;max-width:250px;width:100%;margin:0 auto;padding:18px 18px 22px;box-shadow:0 18px 40px rgba(120,70,10,.16);font-size:12.5px;transform:rotate(1.5deg)}
.q .mv-bol>b{display:block;text-align:center;font-size:12px;letter-spacing:.06em}.q .mv-bol>small{display:block;text-align:center;color:var(--ink3);margin-bottom:10px}
.q .mv-bol div{display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-top:1px dashed #EAE6DE}.q .mv-bol div span:first-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.q .mv-bol .mv-tot{font-weight:800;font-size:14px}
@media(max-width:760px){
 .q .mm-ov{place-items:end center;padding:0}
 .q .mm-mx{grid-template-columns:1fr;max-height:calc(100vh - 64px);max-height:calc(100dvh - 64px);border-radius:24px 24px 0 0;overflow-y:auto}
 .q .mm-l{padding:22px 20px 0}.q .mm-l h2{font-size:23px}.q .mm-v{min-height:0;padding:18px 0 22px}
 .q .mm-r{overflow:visible;padding:22px 20px 18px}.q .mv-m{transform:none}
}
@media(max-width:600px){
 .q .mm-grid{grid-template-columns:1fr}
 .q .mm-row{flex-wrap:wrap;gap:10px 12px}.q .mm-nm{flex-basis:calc(100% - 82px)}.q .mm-pr{display:none}.q .mm-row .q-pill{margin-left:52px}
 .q .mm-row .mm-chev{display:none}
}
`;

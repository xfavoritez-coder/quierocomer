"use client";
// Vitrina de Mi suscripción: planes por producto (POS, tienda, carta, loyalty), módulos adicionales y «Tu cuenta»
// con mensual/anual, combos y dominio. Mismo catálogo y mismos números que quierocomer.com/precios
// (src/lib/precios/catalogo.ts). El pago lo hace /api/billing/plan/pagar.
import { useState } from "react";
import { Lock, Monitor, ShoppingBag, QrCode, Gift, ShoppingCart, ArrowRight, Check, Sparkles, Tag } from "lucide-react";
import { useQuery, type Elegir } from "@/components/v2/modulos/Vitrina";
import Conoce, { precioModulo, tieneConoce } from "./Conoce";
import { cobrosAlContratar, detalleModulo, MODULOS_CAT, pagosUnicos, PRODUCTOS_CAT, calcular, modulo, type ProductoId, type Promo, type Seleccion } from "@/lib/precios/catalogo";

const $ = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");
const IVA = 0.19;
const ICO: Record<ProductoId, React.ReactNode> = { pos: <Monitor />, tienda: <ShoppingBag />, carta: <QrCode />, loyalty: <Gift /> };

export type Hoy = { monto: number; nota: string; boton: string };
/** Plan o módulo bonificado por QuieroComer (id del catálogo; `hasta` null = para siempre). */
export type Bono = { id: string; hasta: string | null };
const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Santiago" });
/** «Bonificado por QuieroComer · hasta el 31 ene 2027» (o «para siempre» si no tiene fecha). */
export const textoBono = (b: { hasta: string | null }) => b.hasta ? `hasta el ${fechaCorta(b.hasta)}` : "sin fecha de término";

/** Cuánto se paga hoy con la selección (misma regla que /api/billing/plan/pagar; el servidor manda). */
export function calcularHoy(sel: Seleccion, actual: Seleccion, o: { actualNet: number; quedan: number | null; activo: boolean; dirty: boolean; desde?: string | null; promo?: Promo | null; multi?: number; bonos?: Bono[] }): Hoy {
  const c = calcular(sel, o.promo, o.bonos?.map((b) => b.id));
  // Cobros de una vez por módulos nuevos (anual del dominio, implementación de la app…): misma regla que el servidor.
  const dom = cobrosAlContratar(sel, c.incluidos, (id) => actual.modulos.includes(id), c.bonificados).total;
  if (sel.anual) return { monto: Math.round((c.total * 12 + dom) * (1 + IVA)), nota: "Un solo pago por los próximos 12 meses.", boton: "Pagar el año" };
  // Sin cambios («Pagar ahora»): lleva el descuento multisucursal si el dueño tiene otras sucursales al día (igual que el servidor).
  if (!o.dirty) return { monto: Math.round((c.mes - Math.round((c.mes * (o.multi || 0)) / 100) + dom) * (1 + IVA)), nota: "Suma 30 días a tu plan.", boton: "Pagar el mes" };
  const dif = c.mes - o.actualNet;
  if (o.actualNet === 0) return { monto: Math.round((c.mes + dom) * (1 + IVA)), nota: "Tu primer mes. Si nunca usaste la prueba, parte con 7 días gratis.", boton: "Contratar y pagar" };
  if (dif <= 0 && !dom && o.activo) return { monto: 0, nota: `Hoy no pagas nada. Tu nuevo total se cobra desde tu próximo pago${o.desde ? `, el ${o.desde}` : ""}.`, boton: "Guardar cambios" };
  if (o.activo && o.quedan) return { monto: Math.round(((Math.max(0, dif) * Math.min(30, o.quedan)) / 30 + dom) * (1 + IVA)), nota: `La diferencia por los ${Math.min(30, o.quedan)} días que quedan de este mes${dom ? " y los pagos de una vez" : ""}.`, boton: "Contratar y pagar" };
  return { monto: Math.round((c.mes + dom) * (1 + IVA)), nota: "Tu mes completo desde hoy.", boton: "Contratar y pagar" };
}

const SIN: Record<string, string> = { pos: "Sin punto de venta", tienda: "Sin tienda online", loyalty: "Sin loyalty" };

/** Pedidos de la tienda online en el ciclo de pago actual (src/lib/billing/order-limits.ts · usoTienda). */
export type PedidosCiclo = { usados: number; limite: number | null; plan: string | null; inicio: string; fin: string; proyeccion: number };
const LIMITE_TIENDA: Record<string, number | null> = { "tienda-pequeno": 100, "tienda-crecer": 500, "tienda-alto": null };
const diaMes = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" }).replace(".", "");

export default function VitrinaPlan({ sel, setSel, actual, pronto, dirty, ajuste, hoy, saving, onPagar, onDescartar, pendiente, promo, pedidos, multi, bonos = [] }: {
  sel: Seleccion; setSel: (s: Seleccion) => void; actual: Seleccion; pronto: Set<string>; dirty: boolean; ajuste: number | null; hoy: Hoy; saving: boolean;
  onPagar: () => void; onDescartar: () => void; pendiente?: boolean; promo?: Promo | null; pedidos?: PedidosCiclo | null;
  /** Descuento multisucursal de «Pagar ahora» (sin cambios, mensual): mismo cálculo que el servidor. */
  multi?: { pct: number; n: number } | null;
  /** Planes o módulos bonificados por QuieroComer (van en $0 mientras estén vigentes). */
  bonos?: Bono[];
}) {
  const [abierta, setAbierta] = useState(false);
  const c = calcular(sel, promo, bonos.map((b) => b.id));
  const bonoDe = (id: string) => bonos.find((b) => b.id === id);
  // Módulos que trae un plan elegido que está bonificado: se ven «Bonificado con tu plan» (ya van en $0 por venir incluidos).
  const incBonificado = new Set<string>();
  PRODUCTOS_CAT.forEach((pr) => { const id = sel.planes[pr.k]; const pl = id ? pr.planes.find((x) => x.id === id) : null; if (pl && bonoDe(pl.id)) pl.inc.forEach((i) => incBonificado.add(i)); });
  // Multisucursal (dueño, dic 2026): el carrito y el resumen muestran lo mismo que el bloque de pagar.
  const mm = !dirty && !sel.anual && multi && multi.pct > 0 ? Math.round((c.mes * multi.pct) / 100) : 0;
  const totalV = c.total - mm;
  const nombre = (id: string) => modulo(id)?.n || id;
  // La carta nunca queda sin plan: al desmarcar la pagada (o la gratis) vuelve a la gratis.
  const elegirPlan = (k: ProductoId, id: string) => setSel({ ...sel, planes: { ...sel.planes, [k]: sel.planes[k] === id ? (k === "carta" ? "carta-gratis" : null) : id } });
  const togMod = (id: string) => setSel({ ...sel, modulos: sel.modulos.includes(id) ? sel.modulos.filter((x) => x !== id) : [...sel.modulos, id] });
  const cuenta = c.lineas.length + c.mods.length + (c.yrB ? 1 : 0);
  const antes = c.total + c.ahorro;
  // «Ver qué incluye»: la vitrina del producto o módulo en un modal (?conoce=<id>).
  const [conoce, setConoce] = useQuery("conoce");
  const cerrarConoce = () => {
    const u = new URL(window.location.href); u.searchParams.delete("pantalla");
    window.history.replaceState(window.history.state, "", u.pathname + u.search); setConoce(null);
  };
  const irA = (k: string) => { cerrarConoce(); requestAnimationFrame(() => document.getElementById(`vp-${k}`)?.scrollIntoView({ behavior: "smooth", block: "start" })); };
  const elegirDe = (id: string): Elegir => {
    const pr = PRODUCTOS_CAT.find((p) => p.k === id);
    if (pr) return { label: sel.planes[pr.k] ? `Ver los planes de ${pr.n}` : `Elegir un plan de ${pr.n}`, on: () => irA(pr.k) };
    if (c.incluidos.has(id)) return { label: "Ya viene incluido en tu plan", listo: true, on: cerrarConoce };
    if (pronto.has(id) && !actual.modulos.includes(id)) return { label: "Próximamente · te avisamos", listo: true, on: cerrarConoce };
    if (sel.modulos.includes(id)) return { label: "Ya está en tu selección", listo: true, on: cerrarConoce };
    return { label: `Sumar a mi plan · ${precioModulo(id)} + IVA`, on: () => { togMod(id); cerrarConoce(); } };
  };
  const verMas = (id: string, txt = "Ver qué incluye") => tieneConoce(id)
    ? <button type="button" className="vp-vm" onClick={() => setConoce(id)}><Sparkles aria-hidden />{txt}</button> : null;

  return (
    <div className="vp">
      <div className="vp-l">
        {PRODUCTOS_CAT.map((pr) => (
          <section className="vp-prod" key={pr.k} id={`vp-${pr.k}`}>
            <div className="vp-ph"><span className="vp-pi">{ICO[pr.k]}</span><div className="vp-pht"><h2>{pr.n}</h2><p>{pr.d}</p></div>{verMas(pr.k)}</div>
            {pr.k === "tienda" && pedidos && (pedidos.plan || pedidos.usados > 0) && (() => {
              // Contador del ciclo (dueño, dic 2026): contra el plan que tiene marcado ahora, para ver si le alcanza.
              const pl = sel.planes.tienda; const lim = pl ? LIMITE_TIENDA[pl] ?? null : null;
              const corto = lim != null && Math.max(pedidos.usados, pedidos.proyeccion) > lim;
              return <div className={`vp-use${corto ? " warn" : ""}`}>
                <div className="vp-use-h"><span>Pedidos de tu tienda este ciclo</span><b>{pedidos.usados.toLocaleString("es-CL")}{lim != null ? <small> de {lim}</small> : null}</b></div>
                {lim != null && <span className="vp-ub"><i style={{ width: `${Math.min(100, (pedidos.usados / lim) * 100)}%` }} /></span>}
                <p>Del {diaMes(pedidos.inicio)} al {diaMes(pedidos.fin)} · se reinicia el {diaMes(pedidos.fin)}{pedidos.usados > 0 ? ` · proyección al cierre: ${pedidos.proyeccion.toLocaleString("es-CL")} pedidos` : ""}.
                  {corto && <b> {pedidos.usados >= lim! ? "Ya llegaste al límite de este plan." : "Este plan te quedaría corto."}</b>}</p>
              </div>;
            })()}
            {/* «Sin …»: opción discreta arriba de los planes para marcar que no lo contrata (la carta ya tiene «Carta gratis»). */}
            {pr.k !== "carta" && <button type="button" className="vp-sin" aria-pressed={!sel.planes[pr.k]} onClick={() => setSel({ ...sel, planes: { ...sel.planes, [pr.k]: null } })}>
              <span className="vp-sr" aria-hidden />{SIN[pr.k]}
            </button>}
            <div className="vp-plans" style={{ "--n": pr.planes.length } as React.CSSProperties}>
              {pr.planes.map((pl, ix) => {
                const nuevos = pl.inc.filter((i) => !(pr.planes[ix - 1]?.inc || []).includes(i));
                const on = sel.planes[pr.k] === pl.id;
                const tuyo = actual.planes[pr.k] === pl.id;
                const ah = pl.ref ? pl.ref - pl.p : 0;
                const bo = bonoDe(pl.id); // bonificado por QuieroComer: precio tachado y $0 (dueño, dic 2026)
                return (
                  <button type="button" key={pl.id} className={`vp-plan${bo ? " bo" : ""}`} aria-pressed={on} onClick={() => elegirPlan(pr.k, pl.id)}>
                    <span className="vp-sel" aria-hidden />
                    <span className="vp-pt"><b>{pl.n}</b>{bo ? <span className="vp-tag bo"><Gift />{tuyo ? "Tu plan · " : ""}Bonificado</span> : tuyo ? <span className="vp-tag ok">Tu plan</span> : pl.tag && pl.tag !== "Recomendado" && <span className={`vp-tag${pl.tag === "Todo incluido" ? "" : " s"}`}>{pl.tag}</span>}</span>
                    <span className="vp-for">{pl.para}</span>
                    {bo && pl.p > 0
                      ? <><span className="vp-pr bo"><s>{$(pl.p)}</s>$0<small> /mes</small></span>
                        <span className="vp-ref bo">Gratis{bo.hasta ? " " : ", "}{textoBono(bo)}</span></>
                      : <><span className="vp-pr">{pl.p ? $(pl.p) : "$0"}{pl.p > 0 && <small> /mes + IVA</small>}</span>
                        <span className="vp-ref">{ah > 0 && <><s>{$(pl.ref)}</s><em>ahorras {$(ah)}</em></>}</span></>}
                    <ul className="vp-feat">{pl.f.map((t) => <li key={t}>{t}</li>)}{nuevos.map((i) => <li key={i} className="x">{nombre(i)}</li>)}</ul>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
        <section className="vp-extras">
          <h2>Módulos adicionales</h2>
          <p>Toca un módulo para sumarlo o quitarlo. Los que ya vienen en tu plan aparecen con un check.</p>
          <div className="vp-eg">
            {MODULOS_CAT.map((m) => {
              const inc = c.incluidos.has(m.id);
              const on = inc || sel.modulos.includes(m.id);
              const soon = pronto.has(m.id) && !actual.modulos.includes(m.id) && !inc;
              return (
                <div className="vp-exw" key={m.id}>
                <button type="button" className={`vp-ex${inc ? " inc" : ""}${soon ? " soon" : ""}`} aria-pressed={on} aria-disabled={inc || soon} onClick={() => { if (!inc && !soon) togMod(m.id); }}>
                  {inc ? <span className="vp-ck" aria-hidden /> : soon ? <span className="vp-soon">Próximamente</span> : <span className="vp-sw" aria-hidden />}
                  <span className={`vp-p${inc || bonoDe(m.id) ? " i" : ""}${(inc && incBonificado.has(m.id)) || (!inc && bonoDe(m.id)) ? " bo" : ""}`}>
                    {inc ? <><s>{$(m.p)}</s><span>{incBonificado.has(m.id) ? "Bonificado con tu plan" : "Incluido"}</span></>
                      : bonoDe(m.id) ? <><s>{$(m.p)}</s><span>Bonificado · $0</span></>
                      : m.anual ? (sel.anual
                        ? <span className="vp-pa"><span><s>{$(m.p)}</s> <b className="g">Gratis</b></span><small className="g">✓ Con tu pago anual</small></span>
                        : <span className="vp-pa"><span>{$(m.p)}<small> /año</small></span><small>Gratis pagando anual</small></span>)
                        : $(m.p)}
                  </span>
                  <span className="vp-t"><b>{m.n}</b><span>{detalleModulo(m)}</span></span>
                </button>
                {verMas(m.id, "Ver más")}
                </div>
              );
            })}
          </div>
          {conoce && tieneConoce(conoce) && <Conoce id={conoce} onClose={cerrarConoce} elegir={elegirDe(conoce)} />}
          <div className="vp-once"><span>Pagos únicos o por uso:</span>{pagosUnicos().filter(([n]) => !/implementación/i.test(n)).map(([n, v]) => <span key={n}><b>{n}</b> {v}</span>)}</div>
        </section>
      </div>

      <aside className={`vp-aside${abierta ? " open" : ""}${!dirty && !abierta ? " quieto" : ""}`} onClick={(e) => { if (e.target === e.currentTarget) setAbierta(false); }}>
        <div className={`vp-bill${abierta ? " open" : ""}`}>
          <button type="button" className="vp-mbar" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>
            <span className="vp-mi"><ShoppingCart /><i>{cuenta}</i></span>
            <span className="vp-mt"><b>{$(totalV)} <small>/mes + IVA{sel.anual ? " · anual" : ""}</small></b><span>{c.ahorro > 0 ? <>Antes <s>{$(antes)}</s></> : dirty ? "Tienes cambios sin pagar" : "Tu plan actual"}</span></span>
            <span className="vp-go">{abierta ? "Cerrar" : "Ver resumen"}</span>
          </button>
          <div className="vp-bt"><h3>Tu resumen</h3><p>{dirty && ajuste == null ? "Se actualiza con lo que elijas." : "Esto es lo que tienes hoy."}</p>
            <div className="vp-per" role="group" aria-label="Forma de pago">
              <button type="button" className={sel.anual ? "" : "on"} aria-pressed={!sel.anual} onClick={() => setSel({ ...sel, anual: false })}>Mensual</button>
              <button type="button" className={sel.anual ? "on" : ""} aria-pressed={sel.anual} onClick={() => setSel({ ...sel, anual: true })}>Anual <em>−20%</em></button>
            </div>
          </div>
          <div className="vp-lines">
            {c.lineas.length ? c.lineas.map((l) => <div className="vp-ln" key={l.n}><span>{l.n}{l.inc.length > 0 && <span className="vp-inc">{l.inc.map((x) => <i key={x}><Check />{x}</i>)}</span>}</span><span>{l.p ? $(l.p) : "$0"}</span></div>) : <p className="vp-empty">Aún no eliges ningún plan.</p>}
            {c.mods.map((m) => <div className="vp-ln" key={m.id}><span>Módulo · {m.n}</span><span>{$(m.p)}</span></div>)}
            {cobrosAlContratar(sel, c.incluidos, (id) => actual.modulos.includes(id), c.bonificados).items.filter((u) => u.tipo === "unico").map((u) => <div className="vp-ln" key={"u" + u.id}><span>Implementación · {u.n}<small>Pago único, solo al contratarlo</small></span><span>{$(u.monto)}<small>una vez</small></span></div>)}
            {c.yrB > 0 && (sel.anual
              ? <div className="vp-ln"><span>Módulo · Dominio .cl propio<small>Gratis por pagar el año</small></span><span className="gr"><s>{$(c.yrB)}</s> Gratis</span></div>
              : <div className="vp-ln"><span>Módulo · Dominio .cl propio<small>Se cobra una vez al año · <em className="hint">gratis si pagas anual</em></small></span><span>{$(c.yr)}<small>al año</small></span></div>)}
            {(() => {
              // Como un carrito: subtotal, cada descuento en su línea y cuánto ahorra. Montos netos al mes.
              // Módulos que traen los planes (dueño, dic 2026): lo que valdrían sueltos frente al precio del plan
              // (el mismo «Antes» de arriba); el subtotal parte de ese valor para que la suma calce con el total.
              const incAhorro = Math.max(0, c.ref - (c.sumP + c.sumE));
              if (!(c.pct > 0 || c.anu > 0 || !!c.promo || mm > 0 || c.bono > 0 || incAhorro > 0)) return null;
              const lista = c.sumP + c.sumE + incAhorro;
              return <div className="vp-dc">
                <div className="vp-ln st"><span>Subtotal</span><span>{$(lista)}</span></div>
                {incAhorro > 0 && <div className="vp-ln dsc"><span><Check />Módulos incluidos en tu plan</span><span>−{$(incAhorro)}</span></div>}
                {c.pct > 0 && <div className="vp-ln dsc"><span><Tag />Combo {c.n} productos −{c.pct}%</span><span>−{$(c.desc)}</span></div>}
                {c.promo && <div className="vp-ln dsc pr"><span><Gift />{c.promo.nombre}{c.promo.pct ? ` −${c.promo.pct}%` : ""}</span><span>−{$(c.promo.monto)}</span></div>}
                {c.bono > 0 && <div className="vp-ln dsc bo"><span><Gift />Bonificado por QuieroComer</span><span>−{$(c.bono)}</span></div>}
                {c.anu > 0 && <div className="vp-ln dsc"><span><Tag />Pago anual −20%</span><span>−{$(c.anu)}</span></div>}
                {mm > 0 && <div className="vp-ln dsc"><span><Tag />Multisucursal · {multi!.n} sucursales −{multi!.pct}%</span><span>−{$(mm)}</span></div>}
              </div>;
            })()}
            {!c.pct && c.n === 1 && <p className="vp-empty">Suma otro producto y obtén 10% de descuento.</p>}
          </div>
          <div className="vp-tot">
            <div className="t2"><span className="lb">{sel.anual ? "Total al mes" : "Total"}</span><span className="tv"><span className="big">{$(totalV)}</span><span className="neto">neto<br />+ IVA</span></span></div>
            {sel.anual && <div className="vp-hoyn">Un solo pago de {$(c.total * 12 + c.yr)} + IVA por los próximos 12 meses.</div>}
            {c.yr > 0 && !sel.anual && <div className="vp-hoyn">Más {$(c.yr)} + IVA una vez al año por el dominio .cl.</div>}
            {dirty && !sel.anual && hoy.monto === 0 && <div className="vp-hoyn">{hoy.nota}</div>}
            <button type="button" className="pay" disabled={saving || !cuenta || (!dirty && !sel.anual && !pendiente)} onClick={onPagar}>
              {saving ? "Procesando…" : !dirty && !sel.anual && pendiente ? <>Pagar ahora<ArrowRight /></> : !dirty && !sel.anual ? <><Check />Este es tu plan</> : <>{hoy.boton}<ArrowRight /></>}
            </button>
            {dirty && ajuste == null && <button type="button" className="vp-desc" onClick={onDescartar}>Descartar cambios</button>}
            <p className="seg"><Lock />Pago seguro con Webpay · {sel.anual ? "Un solo cobro al año" : "Sin permanencia"}</p>
          </div>
        </div>
      </aside>
      <VitrinaStyles />
    </div>
  );
}

function VitrinaStyles() {
  return <style>{`
    .vp{--vt:#FFF4D6;--vt2:#FFFAEB;--vb:#9A4A06;--von:#3B2400;container-type:inline-size;display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:32px;align-items:start}
    .vp button{font:inherit;color:inherit;cursor:pointer}
    .vp-prod{margin-bottom:48px}
    .vp-ph{display:flex;gap:12px;align-items:center;margin-bottom:18px}
    .vp-pi{flex:none;width:44px;height:44px;border-radius:12px;background:var(--vt);color:var(--vb);display:grid;place-items:center}.vp-pi svg{width:22px;height:22px;stroke-width:1.9}
    .vp-ph h2{margin:0;font-size:20px;font-weight:800;letter-spacing:-.01em;line-height:1.2}.vp-ph p{margin:0;font-size:13.5px;color:var(--ink2)}
    .vp .vp-none{margin-left:auto;border:0;background:none;font-size:12.5px;color:var(--ink3);text-decoration:underline;text-underline-offset:3px;white-space:nowrap}
    .vp-dc{margin-top:4px}
    .vp-use{margin:-4px 0 16px;padding:12px 16px;border-radius:14px;background:#fff;box-shadow:0 0 0 1px var(--line)}
    .vp-use-h{display:flex;justify-content:space-between;align-items:baseline;gap:10px;font-size:13.5px;color:var(--ink2)}.vp-use-h b{font-size:20px;font-weight:800;color:#57534E;font-variant-numeric:tabular-nums}.vp-use-h small{font-size:13px;font-weight:600;color:var(--ink3)}
    .vp-ub{display:block;height:6px;border-radius:6px;background:#F3F1EC;overflow:hidden;margin-top:8px}.vp-ub i{display:block;height:100%;background:#FEAC01;border-radius:6px}
    .vp-use p{margin:7px 0 0;font-size:12.5px;color:var(--ink3);line-height:1.45}
    .vp-use.warn{box-shadow:0 0 0 1px #FBD5B5;background:#FFF7F0}.vp-use.warn .vp-ub i{background:#EA580C}.vp-use.warn p b{color:#C2410C}
    .vp-ln.st{border-top:1px dashed #E7E3DC;margin-top:4px;padding-top:12px;font-weight:600}
    .vp-ln.dsc{color:#15803D;font-weight:600}.vp-ln.dsc>span:first-child{display:inline-flex;align-items:center;gap:7px}
    .vp-ln.dsc svg{width:15px;height:15px;flex:none}.vp-ln.dsc>span:last-child{font-variant-numeric:tabular-nums}
    .vp-ln.dsc.pr{color:#A86E00}
    .vp-hoyn{font-size:12.5px;color:var(--ink3);margin:8px 0 0;line-height:1.4}
    .vp-plans{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:14px}
    .vp .vp-plan{position:relative;text-align:left;border:0;background:#fff;border-radius:16px;padding:20px;box-shadow:0 0 0 1px var(--line);display:flex;flex-direction:column;gap:2px;transition:box-shadow .15s}
    .vp .vp-plan:hover{box-shadow:0 0 0 1.5px #FED680}
    .vp .vp-plan[aria-pressed=true]{box-shadow:0 0 0 2.5px #FEAC01,0 14px 30px -18px rgba(160,100,0,.5);background:var(--vt2)}
    .vp-plan:focus-visible,.vp-ex:focus-visible{outline:3px solid #FEAC01;outline-offset:3px}
    .vp-pt{display:flex;align-items:center;gap:7px;flex-wrap:wrap;padding-right:28px}.vp-pt b{font-size:16.5px;font-weight:800}
    .vp-tag{font-size:11.5px;font-weight:700;padding:2px 8px;border-radius:999px;background:#FFF4D6;color:#A86E00;border:1px solid #FDE3A0}.vp-tag.s{background:#F5F5F4;color:#57534E;border-color:#E7E5E4}.vp-tag.ok{background:#ECFDF3;color:#15803D}
    .vp-tag.bo{display:inline-flex;align-items:center;gap:4px;background:#F2ECFC;color:#6B3FB8;border-color:#E2D5F8}.vp-tag.bo svg{width:12px;height:12px;flex:none}
    .vp .vp-plan.bo{background:linear-gradient(180deg,#FAF7FF,#fff 60%)}.vp .vp-plan.bo[aria-pressed=true]{background:linear-gradient(180deg,#F5EFFE,#fff 70%)}
    .vp-pr.bo{display:flex;align-items:baseline;gap:8px;color:#6B3FB8}.vp-pr.bo s{font-size:15px;font-weight:600;color:#A8A29E;letter-spacing:0}.vp-pr.bo small{color:#8B6BC8}
    .vp-ref.bo{white-space:normal;color:#6B3FB8;font-weight:600;line-height:1.35}
    .vp-p.i.bo{color:#6B3FB8}
    .vp-ln.dsc.bo{color:#6B3FB8}
    .vp-for{font-size:13px;color:var(--ink2)}
    .vp-pr{margin-top:10px;font-size:27px;font-weight:800;letter-spacing:-.02em;white-space:nowrap;font-variant-numeric:tabular-nums}.vp-pr small{font-size:12.5px;font-weight:500;color:var(--ink3);letter-spacing:0}
    .vp-ref{font-size:12.5px;color:var(--ink3);min-height:19px;white-space:nowrap}.vp-ref s{margin-right:6px}.vp-ref em{font-style:normal;color:var(--vb);font-weight:700}
    .vp-feat{list-style:none;padding:0;margin:8px 0 0;display:grid;gap:6px;font-size:13px;color:var(--ink2)}
    .vp-feat li{display:flex;gap:7px;line-height:1.35}
    .vp-feat li::before{content:"";flex:none;width:16px;height:16px;margin-top:1px;border-radius:50%;background:var(--vt) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4.5 8.2l2.2 2.2 4.8-4.8' fill='none' stroke='%23B45309' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/14px no-repeat}
    .vp-feat li.x{font-weight:700;color:var(--ink)}
    .vp-feat li.x::before{background:#FEAC01 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M8 4.5v7M4.5 8h7' stroke='%23fff' stroke-width='2' stroke-linecap='round'/%3E%3C/svg%3E") center/14px no-repeat}
    .vp-sel{position:absolute;top:13px;right:13px;width:22px;height:22px;border-radius:50%;box-shadow:inset 0 0 0 2px var(--line);display:grid;place-items:center}
    .vp-plan[aria-pressed=true] .vp-sel{background:#FEAC01;box-shadow:none}
    .vp-plan[aria-pressed=true] .vp-sel::after{content:"";width:9px;height:5px;border:2.5px solid #fff;border-top:0;border-right:0;transform:rotate(-45deg) translate(1px,-1px)}
    .vp-pht{flex:1;min-width:0}
    .vp .vp-sin{display:flex;align-items:center;gap:10px;width:100%;margin:0 0 14px;padding:12px 16px;border:0;border-radius:14px;background:#fff;box-shadow:0 0 0 1px var(--line);font-size:14px;font-weight:600;color:#78716C;text-align:left;cursor:pointer;transition:box-shadow .15s,background .15s,color .15s}
    .vp .vp-sin:hover{box-shadow:0 0 0 1px #D6D3D1;color:#57534E}
    .vp .vp-sin[aria-pressed=true]{box-shadow:0 0 0 1.5px #A8A29E;background:#FAFAF9;color:#57534E}
    .vp-sr{width:22px;height:22px;border-radius:50%;box-shadow:inset 0 0 0 1.5px #D6D3D1;flex:none;display:grid;place-items:center}
    .vp-sin[aria-pressed=true] .vp-sr{background:#A8A29E;box-shadow:none}
    .vp-sin[aria-pressed=true] .vp-sr::after{content:"";width:8px;height:4.5px;border:2.2px solid #fff;border-top:0;border-right:0;transform:rotate(-45deg) translate(1px,-1px)}
    .vp .vp-vm{flex:none;display:inline-flex;align-items:center;gap:6px;border:0;background:#FFF4D6;color:#8A5300;font-size:13px;font-weight:700;padding:8px 13px;border-radius:999px;cursor:pointer;transition:background .15s,transform .15s;white-space:nowrap}
    .vp .vp-vm:hover{background:#FFE9AD;transform:translateY(-1px)}.vp-vm svg{width:15px;height:15px}
    .vp-exw{position:relative;display:grid}
    .vp .vp-exw .vp-ex{padding-bottom:42px}
    .vp .vp-exw .vp-vm{position:absolute;left:10px;bottom:9px;padding:5px 10px;font-size:12px;background:transparent;color:#A86E00}
    .vp .vp-exw .vp-vm:hover{background:#FFF4D6;transform:none}.vp-exw .vp-vm svg{width:13px;height:13px}
    .vp-extras{background:#fff;border-radius:18px;padding:18px;box-shadow:0 0 0 1px var(--line)}
    .vp-extras h2{margin:0;font-size:20px;font-weight:800}.vp-extras>p{font-size:13.5px;color:var(--ink2);margin:2px 0 12px}
    .vp-eg{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px}
    .vp .vp-ex{display:grid;grid-template-columns:auto 1fr;grid-template-areas:"s p" "t t";align-items:center;align-content:start;row-gap:10px;border:0;text-align:left;background:#fff;border-radius:13px;padding:13px 14px;box-shadow:0 0 0 1px var(--line)}
    .vp .vp-ex[aria-pressed=true]{box-shadow:0 0 0 2px #FEAC01;background:var(--vt2)}
    .vp-ex.inc{cursor:default}.vp-ex.soon{cursor:default;opacity:.75}
    .vp-ex>.vp-sw,.vp-ex>.vp-ck,.vp-ex>.vp-soon{grid-area:s}.vp-ex>.vp-p{grid-area:p;justify-self:end}.vp-ex .vp-t{grid-area:t}
    .vp-ck{width:24px;height:24px;border-radius:50%;background:#FEAC01 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M4.5 8.2l2.2 2.2 4.8-4.8' fill='none' stroke='%23fff' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") center/16px no-repeat}
    .vp-sw{width:40px;height:24px;border-radius:999px;background:#E7E3DC;position:relative;transition:background .15s}
    .vp-sw::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.15);transition:transform .15s}
    .vp-ex[aria-pressed=true] .vp-sw{background:#FEAC01}.vp-ex[aria-pressed=true] .vp-sw::after{transform:translateX(16px)}
    .vp-soon{font-size:10.5px;font-weight:800;letter-spacing:.3px;text-transform:uppercase;color:#6B4600;background:var(--vt2);border:1px solid #FEAC01;border-radius:50px;padding:3px 9px;white-space:nowrap}
    .vp-t b{display:block;font-size:14px;font-weight:700;line-height:1.25}.vp-t span{display:block;font-size:12.5px;color:var(--ink2);line-height:1.4;margin-top:3px}
    .vp-p{font-weight:800;white-space:nowrap;font-size:14.5px;font-variant-numeric:tabular-nums}
    .vp-p.i{display:flex;flex-direction:column;align-items:flex-end;gap:1px;width:max-content;font-size:12.5px;line-height:1.25;color:var(--vb)}.vp-p.i s{font-size:12px;font-weight:500;color:#B5AEA4}
    .vp-pa{display:flex;flex-direction:column;align-items:flex-end;line-height:1.15}.vp-pa>span small{font-size:12px;font-weight:600;color:var(--ink2)}.vp-pa s{font-size:12px;font-weight:500;color:#B5AEA4}
    .vp-pa>small{font-size:10.5px;font-weight:700;color:#A86E00;background:#FFF1CF;padding:2px 8px;border-radius:999px;margin-top:5px;white-space:nowrap}
    .vp-pa .g{color:#15803D}.vp-pa>small.g{background:#E7F6EE}
    .vp-once{display:flex;flex-wrap:wrap;gap:4px 16px;margin-top:14px;font-size:13px;color:var(--ink2)}.vp-once b{color:var(--ink)}
    .vp-aside{position:sticky;top:8px}
    .vp-bill{background:#fff;border-radius:18px;box-shadow:0 0 0 1px var(--line),0 20px 40px -28px rgba(90,60,10,.45);overflow:hidden}
    .vp-bt{padding:16px 18px 4px}.vp-bt h3{margin:0;font-size:19px;font-weight:800}.vp-bt p{margin:0;font-size:13px;color:var(--ink2)}
    .vp-per{display:grid;grid-template-columns:1fr 1.5fr;gap:4px;margin-top:12px;padding:4px;border-radius:12px;background:#F3F1EC}
    .vp .vp-per button{border:0;background:none;font-size:13.5px;font-weight:600;color:var(--ink2);padding:8px;border-radius:9px;display:flex;align-items:center;justify-content:center;gap:7px;white-space:nowrap}
    .vp .vp-per button.on{background:#fff;color:var(--ink);box-shadow:0 1px 3px rgba(90,60,10,.18)}
    .vp-per em{font-style:normal;font-size:11px;font-weight:700;color:#fff;background:#E8590C;padding:2px 7px;border-radius:999px}
    .vp-aj{margin-top:10px;padding:10px 12px;border-radius:12px;background:#ECFDF3;color:#166534;font-size:12.5px;line-height:1.45}.vp-aj b{font-weight:700}
    .vp-lines{padding:6px 18px 0}
    .vp-ln{display:flex;justify-content:space-between;gap:12px;padding:6px 0;font-size:13.5px}
    .vp-ln>span:first-child{flex:1;min-width:0}.vp-ln>span:last-child{white-space:nowrap;font-variant-numeric:tabular-nums;flex:none;text-align:right}
    .vp-ln small{display:block;font-size:12px;color:var(--ink3)}
    .vp-inc{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px}.vp-inc i{font-style:normal;display:inline-flex;align-items:center;gap:3px;font-size:11px;line-height:1;color:#57534E;background:#F5F3EF;border-radius:6px;padding:4px 7px 4px 5px}.vp-inc svg{width:11px;height:11px;stroke-width:2.6;color:#A86E00}
    .vp-ln.sub{border-top:1px dashed var(--line);margin-top:4px;padding-top:9px;font-weight:600}
    .vp-ln.dc{color:var(--vb);font-weight:700}.vp-ln.dc small{font-weight:500}
    .vp-ln .gr{color:#15803D;font-weight:700}.vp-ln .gr s{color:#B5AEA4;font-weight:500;margin-right:4px}.vp-ln em.hint{font-style:normal;color:#A86E00;font-weight:600}
    .vp-empty{font-size:13px;color:var(--ink3);padding:6px 0 2px;margin:0}
    .vp-tot{margin-top:10px;padding:18px;background:#FFF8E8;border-top:1px solid #F5E6C4}
    .vp-tot .t1{display:flex;justify-content:space-between;align-items:center;gap:10px}
    .vp-tot .lb{font-size:11.5px;font-weight:700;letter-spacing:.07em;text-transform:uppercase;color:#8A6A2E}
    .vp-tot .was{display:flex;align-items:center;gap:7px;font-size:13px;color:#9A8F80;font-weight:600}.vp-tot .was s{text-decoration-thickness:1.5px;text-decoration-color:#C2410C}
    .vp-tot .was b{font-size:11.5px;font-weight:700;color:#C2410C;background:#FFE8D9;padding:2px 8px;border-radius:999px}
    .vp-tot .t2{display:flex;align-items:flex-end;justify-content:space-between;gap:12px}.vp-tot .t2 .lb{padding-bottom:6px}.vp-tot .tv{display:flex;align-items:flex-end;gap:8px}
    .vp-tot .big{font-size:33px;font-weight:800;letter-spacing:-.035em;line-height:1;white-space:nowrap;font-variant-numeric:tabular-nums}
    .vp-tot .neto{font-size:11.5px;line-height:1.2;color:#8A7B63;font-weight:600;padding-bottom:4px}
    .vp-tot .cv{display:flex;align-items:center;gap:12px;margin-top:14px;padding-top:12px;border-top:1px solid #F0E2C2}
    .vp-tot .cl{flex:1;min-width:0}.vp-tot .cl b{display:block;font-size:13.5px;font-weight:700}.vp-tot .cl small{display:block;font-size:11.5px;color:var(--ink2);margin-top:1px}
    .vp-tot .cm{font-size:17px;font-weight:700;letter-spacing:-.02em;white-space:nowrap;font-variant-numeric:tabular-nums}
    .vp-tot .yr{display:flex;justify-content:space-between;gap:10px;margin-top:7px;font-size:12px;color:var(--ink2)}.vp-tot .yr b{font-weight:600;white-space:nowrap}
    .vp-tot .hoy{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-top:12px;padding:11px 12px;border-radius:12px;background:#fff;box-shadow:0 0 0 1px #F3E3BD}
    .vp-tot .hoy span{font-size:13.5px;font-weight:700}.vp-tot .hoy small{display:block;font-size:11.5px;font-weight:500;color:var(--ink2);margin-top:1px;line-height:1.35}
    .vp-tot .hoy b{font-size:18px;font-weight:800;white-space:nowrap;font-variant-numeric:tabular-nums}
    .vp .vp-tot .pay{margin-top:12px;width:100%;height:48px;border:0;border-radius:13px;background:#FEAC01;color:#fff;font-size:15.5px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:9px;transition:filter .15s}
    .vp-tot .pay svg{width:18px;height:18px;stroke-width:2.4}.vp-tot .pay:hover{filter:brightness(1.04)}.vp-tot .pay:active{transform:translateY(1px)}
    .vp .vp-tot .pay:disabled{background:#F3EBD8;color:#8A7B63;cursor:default;filter:none;transform:none}
    .vp .vp-desc{display:block;margin:8px auto 0;border:0;background:none;font-size:12.5px;color:var(--ink3);text-decoration:underline;text-underline-offset:2px}
    .vp-tot .seg{display:flex;align-items:center;justify-content:center;gap:6px;margin:10px 0 0;font-size:11.5px;color:#8A7B63}.vp-tot .seg svg{width:12px;height:12px}
    .vp-mbar{display:none}
    @container (max-width:1020px){.vp-plans{grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}}
    @media(max-width:1180px){.vp{grid-template-columns:minmax(0,1fr) 320px;gap:18px}}
    @media(max-width:900px){
      .vp{grid-template-columns:minmax(0,1fr);padding-bottom:96px}
      .vp-aside{position:fixed;left:0;right:0;bottom:0;top:auto;z-index:40;padding:0 10px calc(10px + env(safe-area-inset-bottom,0px))}
      .vp-aside.quieto{display:none}
      .vp-bill{max-width:560px;margin:0 auto;box-shadow:0 0 0 1px var(--line),0 -10px 30px -12px rgba(90,60,10,.35)}
      .vp-bill .vp-bt,.vp-bill .vp-lines,.vp-bill .vp-tot{display:none}
      .vp-bill.open .vp-bt,.vp-bill.open .vp-lines,.vp-bill.open .vp-tot{display:block}
      .vp-bill.open{max-height:calc(78vh - env(safe-area-inset-bottom,0px));max-height:calc(78dvh - env(safe-area-inset-bottom,0px));overflow:auto;overscroll-behavior:contain}
      .vp-aside.open{top:0;display:flex;align-items:flex-end;padding:0;background:rgba(41,37,36,.42);backdrop-filter:blur(2px)}
      .vp-aside.open .vp-bill{width:100%;border-radius:20px 20px 0 0;box-shadow:0 -10px 40px rgba(41,37,36,.25)}
      .vp-aside.open .vp-tot{padding-bottom:calc(18px + env(safe-area-inset-bottom,0px))}
      .vp .vp-mbar{display:flex;align-items:center;gap:12px;width:100%;border:0;background:#fff;padding:10px 12px;text-align:left;position:sticky;top:0;z-index:1}
      .vp-mi{flex:none;width:40px;height:40px;border-radius:12px;background:var(--vt);color:var(--vb);display:grid;place-items:center;position:relative}.vp-mi svg{width:20px;height:20px}
      .vp-mi i{position:absolute;top:-6px;right:-6px;min-width:19px;height:19px;padding:0 5px;border-radius:999px;background:#FEAC01;color:#fff;font-size:11px;font-weight:800;line-height:19px;font-style:normal;text-align:center;box-shadow:0 0 0 2px #fff}
      .vp-mt{flex:1;min-width:0}.vp-mt b{display:block;font-size:18px;font-weight:800;white-space:nowrap}.vp-mt b small{font-size:12px;font-weight:500;color:var(--ink2)}
      .vp-mt span{font-size:12.5px;color:var(--vb);font-weight:700}.vp-mt s{font-weight:500}
      .vp .vp-go{flex:none;border-radius:11px;background:#FEAC01;color:#fff!important;font-weight:800;padding:10px 14px;font-size:14px}
    }
  `}</style>;
}

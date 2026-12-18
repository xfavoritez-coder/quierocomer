"use client";
// Superadmin: qué tiene activo cada local, con los planes y módulos nuevos (dic 2026).
// Cada cambio hace dos cosas:
//  1. Ajusta lo que se le cobra (BillingSubscription vía /api/billing/update-subscription, el mismo de siempre).
//  2. Prende o apaga la función en su panel (Restaurant.* vía /api/admin/locales/[id]):
//     POS → posEnabled · Tienda → ecommerceEnabled · Carta inteligente → plan PREMIUM (Gratis → FREE)
//     App propia → appEnabled · Pedidos WhatsApp → orderingNavHidden · Inventario → bodegaEnabled (lo hace la API de cobro).
// Los ítems antiguos que no están en el catálogo nuevo se conservan tal cual (no se cancelan).
import { useCallback, useEffect, useState } from "react";
import { Gift } from "lucide-react";
import { aplicarPrecios, incluidosDePlanes } from "@/lib/precios/catalogo";

type Item = { id: string; name: string; price: number; categoryId?: string | null; cobro?: string; unico?: number };
type Sub = { itemId: string; itemType: string; categoryId: string | null; status: string; name?: string; price?: number; priceOverride?: number | null; bonificado?: boolean; bonoHasta?: string | null };
type Flags = { plan: string; posEnabled: boolean; ecommerceEnabled: boolean; appEnabled: boolean; orderingNavHidden: boolean; isDemo: boolean; billingExempt: boolean; billingCustomPrice: number | null; posDe?: string | null };

const CARTA_INTELIGENTE = "f1c00df6-bd21-4938-8a59-1df30d67206c";
const WHATSAPP = "d812571e-4a3e-416c-8162-2e9c1c66a16a";
const APP_PROPIA = "app-propia";
const clp = (n: number) => "$" + Math.round(n || 0).toLocaleString("es-CL");

// Qué función del panel prende cada módulo (los demás solo cambian el cobro).
const FLAG_MODULO: Record<string, (on: boolean) => Partial<Flags>> = {
  [APP_PROPIA]: (on) => ({ appEnabled: on }),
  [WHATSAPP]: (on) => ({ orderingNavHidden: !on }),
};

export default function PlanModulos({ restaurantId, onCambio, pedidos }: { restaurantId: string; onCambio?: (f: Partial<Flags>) => void; pedidos?: { usados: number; limite: number | null; inicio: string } | null }) {
  const [cat, setCat] = useState<{ plans: Item[]; addons: Item[] } | null>(null);
  const [subs, setSubs] = useState<Sub[]>([]);
  const [fl, setFl] = useState<Flags | null>(null);
  const [err, setErr] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [bonoAbierto, setBonoAbierto] = useState<{ id: string; nombre: string } | null>(null);

  const cargar = useCallback(async () => {
    setErr(false);
    try {
      const [a, b] = await Promise.all([
        fetch(`/api/billing/subscription-data?restaurantId=${restaurantId}&lite=1`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject())),
        fetch(`/api/admin/locales/${restaurantId}?lite=1`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject())),
      ]);
      aplicarPrecios(a.catalog); // módulos que trae cada plan, según /admin/planes
      setCat(a.catalog);
      setSubs((a.subscriptions || []).filter((s: Sub) => s.status === "ACTIVE" || s.status === "TRIALING"));
      setFl({ plan: b.plan, posEnabled: !!b.posEnabled, ecommerceEnabled: !!b.ecommerceEnabled, appEnabled: !!b.appEnabled, orderingNavHidden: !!b.orderingNavHidden, isDemo: !!b.isDemo, billingExempt: !!b.billingExempt, billingCustomPrice: b.billingCustomPrice ?? null, posDe: b.posDe ?? null });
    } catch { setErr(true); }
  }, [restaurantId]);
  useEffect(() => { cargar(); }, [cargar]);
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(null), 2600); return () => clearTimeout(t); }, [aviso]);

  if (err) return <div className="pm-card"><p className="pm-nota">No pudimos cargar lo que tiene activo.</p><button type="button" className="pm-btn" onClick={cargar}>Reintentar</button><Estilos /></div>;
  if (!cat || !fl) return <div className="pm-card pm-sk"><Estilos /></div>;

  const ids = new Set(subs.map((s) => s.itemId));
  const posPlans = cat.plans.filter((p) => !p.categoryId || p.categoryId === "__plans");
  const tiendaPlans = cat.plans.filter((p) => p.categoryId === "tienda-online");
  const conocidos = new Set([...cat.plans, ...cat.addons].map((x) => x.id));
  const pos = posPlans.find((p) => ids.has(p.id))?.id || "";
  const tienda = tiendaPlans.find((p) => ids.has(p.id))?.id || "";
  const mods = new Set(cat.addons.filter((a) => ids.has(a.id)).map((a) => a.id));
  const inteligente = fl.plan === "PREMIUM" || fl.plan === "GOLD";
  const precioCarta = cat.addons.find((a) => a.id === CARTA_INTELIGENTE)?.price || 0;

  /** Guarda el cobro y prende/apaga las funciones que correspondan. */
  const guardar = async (posId: string, tiendaId: string, modIds: Set<string>, extra: Partial<Flags> = {}): Promise<boolean> => {
    const flags: Partial<Flags> = { ...extra };
    if (!!posId !== fl.posEnabled) flags.posEnabled = !!posId;
    if (!!tiendaId !== fl.ecommerceEnabled) flags.ecommerceEnabled = !!tiendaId;
    for (const [id, f] of Object.entries(FLAG_MODULO)) if (modIds.has(id) !== mods.has(id)) Object.assign(flags, f(modIds.has(id)));
    const items = [
      ...(posId ? [{ itemId: posId, itemType: "plan", categoryId: "__plans" }] : []),
      ...(tiendaId ? [{ itemId: tiendaId, itemType: "plan", categoryId: "tienda-online" }] : []),
      ...[...modIds].map((id) => ({ itemId: id, itemType: "addon", categoryId: null })),
      // Ítems antiguos (fuera del catálogo nuevo): se mantienen para no cambiarle nada de lo que ya tenía.
      ...subs.filter((s) => !conocidos.has(s.itemId)).map((s) => ({ itemId: s.itemId, itemType: s.itemType, categoryId: s.categoryId })),
    ];
    setGuardando(true);
    try {
      if (Object.keys(flags).length) {
        const r = await fetch(`/api/admin/locales/${restaurantId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(flags) });
        if (!r.ok) throw new Error("flags");
        setFl({ ...fl, ...flags });
        onCambio?.(flags);
      }
      const r = await fetch("/api/billing/update-subscription", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, items }) });
      if (r.ok) setAviso("Guardado");
      else if (fl.isDemo) setAviso("Local demo: se activó en su panel, sin cobro");
      else throw new Error("cobro");
      await cargar();
      setGuardando(false);
      return true;
    } catch { setAviso("No se pudo guardar"); }
    setGuardando(false);
    return false;
  };

  /** Al cambiar de plan: se marcan los módulos que trae el plan nuevo y se quitan los que solo venían con el anterior
   *  (igual que en Mi suscripción). El servidor los deja en $0. */
  const elegirPlan = (posId: string, tiendaId: string) => {
    const nuevo = incluidosDePlanes([posId, tiendaId].filter(Boolean));
    const viejo = incluidosDePlanes([pos, tienda].filter(Boolean));
    const n = new Set([...mods].filter((id) => !viejo.has(id) || nuevo.has(id)));
    nuevo.forEach((id) => { if (cat.addons.some((a) => a.id === id)) n.add(id); });
    return guardar(posId, tiendaId, n);
  };
  const toggleMod = (id: string) => { const n = new Set(mods); if (n.has(id)) n.delete(id); else n.add(id); guardar(pos, tienda, n); };
  const setCarta = (on: boolean) => {
    if (on === inteligente) return;
    const n = new Set(mods); if (on) n.add(CARTA_INTELIGENTE); else n.delete(CARTA_INTELIGENTE);
    guardar(pos, tienda, n, { plan: on ? "PREMIUM" : "FREE" });
  };
  const modulos = cat.addons.filter((a) => a.id !== CARTA_INTELIGENTE);
  const bonoDe = (id: string) => subs.find((x) => x.itemId === id && x.bonificado);
  const incPlan = incluidosDePlanes([pos, tienda].filter(Boolean));
  const especial = fl.billingCustomPrice != null;
  /** Para bonificar algo que no tiene activo: primero se le activa (como al tocarlo) y después se bonifica. */
  const activar = async (id: string): Promise<boolean> => {
    if (ids.has(id)) return true;
    if (posPlans.some((p) => p.id === id)) return elegirPlan(id, tienda);
    if (tiendaPlans.some((p) => p.id === id)) return elegirPlan(pos, id);
    const n = new Set(mods); n.add(id);
    return guardar(pos, tienda, n, id === CARTA_INTELIGENTE ? { plan: "PREMIUM" } : {});
  };
  /** Línea bajo cada plan: bonificar el plan que tiene (o el que se elija). */
  const lineaPlan = (lista: Item[], actual: string, etiqueta: string) => {
    const it = lista.find((p) => p.id === actual);
    // Sin plan elegido: se puede bonificar cualquiera (al guardar se le activa y queda en $0).
    if (!it) return <div className="pm-bl">
      <span><Gift />Bonificar un plan {etiqueta}:</span>
      <span className="pm-bks">{lista.map((p) => { const nom = p.name.toLowerCase().startsWith(etiqueta.toLowerCase()) ? p.name : `${etiqueta} ${p.name}`;
        return <button type="button" key={p.id} className="pm-bk" onClick={() => setBonoAbierto({ id: p.id, nombre: nom })}>{p.name}</button>; })}</span>
    </div>;
    const b = bonoDe(it.id);
    const nom = it.name.toLowerCase().startsWith(etiqueta.toLowerCase()) ? it.name : `${etiqueta} ${it.name}`;
    return <div className={`pm-bl${b ? " on" : ""}`}>
      <span><Gift />{b ? <><b>{nom} bonificado</b> · {b.bonoHasta ? `hasta el ${fechaBono(b.bonoHasta)}` : "para siempre"}</> : <>{nom} · {clp(it.price)}/mes</>}</span>
      <button type="button" className="pm-bk" onClick={() => setBonoAbierto({ id: it.id, nombre: nom })}>{b ? "Cambiar" : "Bonificar"}</button>
    </div>;
  };
  const nota = fl.billingExempt ? "Bonificado: se activa sin cobrarle." : fl.billingCustomPrice ? `Precio especial (${clp(fl.billingCustomPrice)} + IVA): sigue pagando eso.` : null;

  return (
    <div className={`pm-card${guardando ? " pm-busy" : ""}`}>
      <div className="pm-h"><h3>Qué tiene activo</h3>{aviso && <span className="pm-ok">{aviso}</span>}</div>
      <p className="pm-nota">Al tocar se guarda y se prende o apaga en su panel.{nota ? ` ${nota}` : ""}</p>

      <Grupo t="Punto de venta" activo={!!pos}>
        <div className="pm-seg">{[{ id: "", name: "Sin POS", price: 0 }, ...posPlans].map((p) => <button type="button" key={p.id || "no"} className={pos === p.id ? "on" : ""} onClick={() => pos !== p.id && elegirPlan(p.id, tienda)}>{p.name}{p.price ? <small>{clp(p.price)}</small> : null}{bonoDe(p.id) && <i className="pm-gb">Bonificado</i>}</button>)}</div>
        {!fl.billingExempt && lineaPlan(posPlans, pos, "POS")}
        {/* POS compartido: sus pedidos se preparan en el POS de otro local del dueño (Sucursales › «Se prepara en»). */}
        {fl.posDe && <p className="pm-pc">{pos ? "Además, sus pedidos online" : "Sin POS propio a propósito: sus pedidos online"} llegan al POS de <b>{fl.posDe}</b>. No hay que activarle POS.</p>}
      </Grupo>
      <Grupo t="Tienda online" activo={!!tienda}>
        <div className="pm-seg">{[{ id: "", name: "Sin tienda", price: 0 }, ...tiendaPlans].map((p) => <button type="button" key={p.id || "no"} className={tienda === p.id ? "on" : ""} onClick={() => tienda !== p.id && elegirPlan(pos, p.id)}>{p.name}{p.price ? <small>{clp(p.price)}</small> : null}{bonoDe(p.id) && <i className="pm-gb">Bonificado</i>}</button>)}</div>
        {!fl.billingExempt && lineaPlan(tiendaPlans, tienda, "Tienda")}
        {pedidos && <p className="pm-pc pm-ped">Tienda online este ciclo: <b>{pedidos.usados.toLocaleString("es-CL")}{pedidos.limite ? ` de ${pedidos.limite.toLocaleString("es-CL")}` : ""} pedidos</b> · desde el {new Date(pedidos.inicio).toLocaleDateString("es-CL", { day: "numeric", month: "short", timeZone: "America/Santiago" })}</p>}
      </Grupo>
      <Grupo t="Carta QR" activo>
        <div className="pm-seg">
          <button type="button" className={!inteligente ? "on" : ""} onClick={() => setCarta(false)}>Gratis<small>$0</small></button>
          <button type="button" className={inteligente ? "on" : ""} onClick={() => setCarta(true)}>Inteligente<small>{clp(precioCarta)}</small>{bonoDe(CARTA_INTELIGENTE) && <i className="pm-gb">Bonificado</i>}</button>
        </div>
        {!fl.billingExempt && (() => {
          const b = bonoDe(CARTA_INTELIGENTE);
          return <div className={`pm-bl${b ? " on" : ""}`}>
            <span><Gift />{b ? <><b>Carta inteligente bonificada</b> · {b.bonoHasta ? `hasta el ${fechaBono(b.bonoHasta)}` : "para siempre"}</> : <>Carta inteligente · {clp(precioCarta)}/mes{inteligente ? "" : " · se activa al bonificarla"}</>}</span>
            <button type="button" className="pm-bk" onClick={() => setBonoAbierto({ id: CARTA_INTELIGENTE, nombre: "Carta inteligente" })}>{b ? "Cambiar" : "Bonificar"}</button>
          </div>;
        })()}
      </Grupo>
      <Grupo t="Módulos" activo={modulos.some((m) => mods.has(m.id))}>
        <div className="pm-mods">{modulos.map((a) => {
          const on = mods.has(a.id);
          const b = bonoDe(a.id);
          const incluido = on && !b && (incPlan.has(a.id) || subs.find((x) => x.itemId === a.id)?.priceOverride === 0);
          // Viene en un plan que está bonificado (p. ej. POS Profesional): se ve bonificado junto con el plan.
          // No se le crea bono propio: ya está en $0 por venir incluido.
          const planId = incluido ? [pos, tienda].find((pid) => pid && incluidosDePlanes([pid]).has(a.id)) : undefined;
          const bp = planId ? bonoDe(planId) : undefined;
          const nomPlan = planId ? [...posPlans, ...tiendaPlans].find((x) => x.id === planId)?.name : "";
          return <div key={a.id} className={`pm-modw${on ? " on" : ""}${b || bp ? " bon" : ""}`}>
            <button type="button" role="switch" aria-checked={on} className={`pm-mod${on ? " on" : ""}`} onClick={() => toggleMod(a.id)}>
              <span><b>{a.name}</b><small>{a.cobro === "anual" ? clp(a.price) + "/año · gratis pagando anual" : a.id === "dominio" ? "Cobro anual · ver /admin/planes" : a.price ? clp(a.price) + "/mes" + (a.unico ? " + " + clp(a.unico) + " único" : "") : "Incluido"}</small></span><span className="pm-tg"><i /></span>
            </button>
            {!fl.billingExempt && <div className="pm-mb">
              <span>{b ? <><Gift /><span className="pm-bt"><b>Bonificado</b><small>{b.bonoHasta ? `hasta el ${fechaBono(b.bonoHasta)}` : "para siempre"}</small></span></>
                : bp ? <><Gift /><span className="pm-bt"><b>Bonificado con el plan</b><small>{nomPlan}{bp.bonoHasta ? ` · hasta el ${fechaBono(bp.bonoHasta)}` : ""}</small></span></>
                : incluido ? "Incluido en su plan ($0)" : on ? "Se le cobra" : "No lo tiene"}</span>
              {!bp && <button type="button" className="pm-bk" onClick={() => setBonoAbierto({ id: a.id, nombre: a.name })}>{b ? "Cambiar" : "Bonificar"}</button>}
            </div>}
          </div>;
        })}</div>
      </Grupo>
      {!fl.billingExempt && <p className="pm-nota pm-nb">🎁 Bonificar: ese plan o módulo le sale $0 en su mensualidad, el pago automático y «Todas las sucursales», para siempre o hasta una fecha. Lo ve como «Bonificado por QuieroComer».{especial ? " Ojo: tiene precio especial, que manda sobre esto." : ""}</p>}
      {bonoAbierto && <BonoModal restaurantId={restaurantId} item={bonoAbierto} actual={bonoDe(bonoAbierto.id) || null} activo={ids.has(bonoAbierto.id)}
        activar={() => activar(bonoAbierto.id)} onClose={() => setBonoAbierto(null)} onListo={async (msg) => { setBonoAbierto(null); setAviso(msg); await cargar(); }} />}
      <Estilos />
    </div>
  );
}

const fechaBono = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Santiago" });
const hoyMas = (dias: number) => new Date(Date.now() + dias * 864e5).toLocaleDateString("en-CA", { timeZone: "America/Santiago" });

/** Modal centrado para bonificar un plan o módulo: para siempre o hasta una fecha. Si no lo tiene, se le activa primero.
 *  Se guarda aparte (lib/billing/bonos.ts), así no se pierde cuando el local cambia su plan. */
function BonoModal({ restaurantId, item, actual, activo, activar, onClose, onListo }: {
  restaurantId: string; item: { id: string; nombre: string }; actual: Sub | null; activo: boolean;
  activar: () => Promise<boolean>; onClose: () => void; onListo: (msg: string) => void;
}) {
  const [modo, setModo] = useState<"siempre" | "hasta">(actual?.bonoHasta ? "hasta" : "siempre");
  const [hasta, setHasta] = useState(actual?.bonoHasta ? new Date(new Date(actual.bonoHasta).getTime() - 864e5).toLocaleDateString("en-CA", { timeZone: "America/Santiago" }) : hoyMas(30));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [busy, onClose]);
  const enviar = async (quitar: boolean) => {
    setBusy(true); setErr(null);
    try {
      if (!quitar && !activo && !(await activar())) throw new Error("No se pudo activar");
      const r = await fetch(`/api/admin/locales/${restaurantId}/bonos${quitar ? `?itemId=${encodeURIComponent(item.id)}` : ""}`, {
        method: quitar ? "DELETE" : "PUT", headers: { "Content-Type": "application/json" },
        ...(quitar ? {} : { body: JSON.stringify({ itemId: item.id, hasta: modo === "hasta" ? hasta : null }) }),
      });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401 || r.status === 403) throw new Error("Tu sesión de admin venció. Cierra sesión, vuelve a entrar al admin y repite.");
      if (!r.ok) throw new Error(d.error || "No se pudo guardar");
      onListo(quitar ? "Bonificación quitada" : "Bonificado");
    } catch (e) { setErr(e instanceof Error ? e.message : "No se pudo guardar"); setBusy(false); }
  };
  return (
    <div className="pm-ov" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="pm-md" role="dialog" aria-modal="true" aria-label={`Bonificar ${item.nombre}`}>
        <h4><Gift />{actual ? "Bonificación de" : "Bonificar"} {item.nombre}</h4>
        <p className="pm-nota">{activo ? "Le sale $0 mientras dure. Lo ve como «Bonificado por QuieroComer»." : "No lo tiene: se le activa en su panel y queda en $0 mientras dure."}</p>
        <div className="pm-seg">
          <button type="button" className={modo === "siempre" ? "on" : ""} onClick={() => setModo("siempre")}>Para siempre</button>
          <button type="button" className={modo === "hasta" ? "on" : ""} onClick={() => setModo("hasta")}>Hasta una fecha</button>
        </div>
        {modo === "hasta" && <label className="pm-fe">Último día bonificado<input type="date" value={hasta} min={hoyMas(1)} onChange={(e) => setHasta(e.target.value)} /></label>}
        <p className="pm-nota">{modo === "hasta" ? "Después de esa fecha se le vuelve a cobrar solo, desde su siguiente cobro." : "No se le cobra hasta que lo quites."}</p>
        {err && <p className="pm-err">{err}</p>}
        <div className="pm-mf">
          {actual && <button type="button" className="pm-btn pm-q" disabled={busy} onClick={() => enviar(true)}>Quitar bonificación</button>}
          <button type="button" className="pm-btn" disabled={busy} onClick={onClose}>Cancelar</button>
          <button type="button" className="pm-btn pm-pri" disabled={busy || (modo === "hasta" && !hasta)} onClick={() => enviar(false)}>{busy ? "Guardando…" : "Guardar"}</button>
        </div>
      </div>
    </div>
  );
}

function Grupo({ t, activo, children }: { t: string; activo: boolean; children: React.ReactNode }) {
  return <div className="pm-grp"><span><i className={activo ? "on" : ""} />{t}</span>{children}</div>;
}

function Estilos() {
  return <style>{`
.pm-card{background:#fff;border:1px solid #E7E5E4;border-radius:16px;padding:18px;font-family:Inter,system-ui,sans-serif;color:#57534E}
.pm-sk{min-height:260px;background:linear-gradient(90deg,#FAFAF9,#F5F5F4,#FAFAF9);background-size:200% 100%;animation:pmSk 1.2s infinite}
@keyframes pmSk{to{background-position:-200% 0}}
.pm-busy{opacity:.6;pointer-events:none}
.pm-h{display:flex;align-items:center;justify-content:space-between;gap:10px}
.pm-h h3{margin:0;font-size:15px;font-weight:700;color:#44403C}
.pm-ok{font-size:12.5px;font-weight:600;color:#15803D;background:#ECFDF3;border-radius:99px;padding:4px 10px}
.pm-nota{margin:4px 0 4px;font-size:13px;color:#78716C;line-height:1.45}
.pm-pc{margin:8px 0 0;padding:8px 11px;border-radius:10px;background:#FFF8E6;border:1px solid #FDE3A7;font-size:13px;color:#57534E;line-height:1.45}.pm-pc b{color:#292524}
.pm-btn{margin-top:8px;border:1px solid #E7E5E4;background:#fff;border-radius:10px;padding:8px 12px;font:600 13px inherit;cursor:pointer}
.pm-grp{margin-top:16px}
.pm-grp>span{display:flex;align-items:center;gap:7px;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:#78716C;margin-bottom:8px}
.pm-grp>span i{width:7px;height:7px;border-radius:50%;background:#D6D3D1}.pm-grp>span i.on{background:#22A06B}
.pm-seg{display:flex;flex-wrap:wrap;gap:4px;padding:4px;border-radius:12px;background:rgba(87,83,78,.07)}
.pm-seg button{flex:1 1 auto;display:flex;flex-direction:column;align-items:center;gap:1px;border:0;background:none;border-radius:9px;padding:8px 10px;font:600 13px Inter,system-ui,sans-serif;color:#57534E;cursor:pointer}
.pm-seg button small{font:500 11.5px ui-monospace,monospace;color:#A8A29E}
.pm-seg button.on{background:#fff;color:#44403C;box-shadow:0 1px 3px rgba(87,83,78,.16),inset 0 -2px 0 #FEAC01}
.pm-mods{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.pm-mod{display:flex;align-items:center;justify-content:space-between;gap:10px;text-align:left;padding:10px 12px;border-radius:11px;border:1px solid #E7E5E4;background:#fff;cursor:pointer;font-family:inherit}
.pm-mod span:first-child{display:flex;flex-direction:column;min-width:0}
.pm-mod b{font-size:13.5px;font-weight:600;color:#44403C}.pm-mod small{font:500 11.5px ui-monospace,monospace;color:#A8A29E}
.pm-mod.on{border-color:#BFE3CF;background:#F4FBF7}
.pm-tg{flex:none;width:34px;height:20px;border-radius:99px;background:#D6D3D1;position:relative;transition:background .15s}
.pm-tg i{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.2);transition:left .15s}
.pm-mod.on .pm-tg{background:#22A06B}.pm-mod.on .pm-tg i{left:16px}
.pm-pri{background:#FEAC01!important;border-color:#FEAC01!important;color:#fff!important}
.pm-gb{font-style:normal;font-size:10.5px;font-weight:700;color:#A86E00;background:#FFF4D6;border-radius:99px;padding:1px 7px;margin-top:2px}
.pm-bl{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-top:8px;padding:8px 10px;border-radius:10px;background:#FAFAF9;font-size:12.5px;color:#78716C}
.pm-bl>span{display:flex;align-items:center;gap:6px;min-width:0}.pm-bl svg{width:14px;height:14px;flex:none;color:#A8A29E}
.pm-bl.on{background:#FFF8E6}.pm-bl.on svg{color:#D18E00}.pm-bl b{color:#A86E00;font-weight:700}
.pm-bk{flex:none;border:1px solid #F1CF85;background:#fff;color:#A86E00;border-radius:99px;padding:4px 11px;font:700 12px Inter,system-ui,sans-serif;cursor:pointer;white-space:nowrap}
.pm-bk:hover{background:#FFF4D6}
.pm-modw{display:flex;flex-direction:column;border:1px solid #E7E5E4;border-radius:11px;background:#fff;overflow:hidden}
.pm-modw.on{border-color:#BFE3CF}.pm-modw.bon{border-color:#F1CF85}
.pm-modw .pm-mod{border:0;border-radius:0;flex:1}
.pm-mb{margin-top:auto;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px 7px 12px;border-top:1px solid #F3F1EC;font-size:11.5px;color:#A8A29E}
.pm-mb>span{display:flex;align-items:center;gap:5px;min-width:0}.pm-mb svg{width:13px;height:13px;color:#D18E00;flex:none}.pm-mb b{color:#A86E00}.pm-bks{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end}.pm-bks .pm-bk{white-space:nowrap}.pm-bt{display:flex;flex-direction:column;line-height:1.25;min-width:0}.pm-bt small{font-size:11px;color:#A8A29E;white-space:nowrap}
.pm-modw.bon .pm-mb{background:#FFF8E6}
.pm-mb .pm-bk{padding:3px 10px;font-size:11.5px}
.pm-nb{margin-top:14px}
.pm-ov{position:fixed;inset:0;z-index:2000;background:rgba(41,37,36,.42);display:grid;place-items:center;padding:16px}
.pm-md{width:min(420px,100%);background:#fff;border-radius:18px;padding:20px;box-shadow:0 20px 50px rgba(41,37,36,.25);display:flex;flex-direction:column;gap:10px;font-family:Inter,system-ui,sans-serif;color:#57534E}
.pm-md h4{margin:0;display:flex;align-items:center;gap:8px;font-size:16px;font-weight:800;color:#44403C}.pm-md h4 svg{width:18px;height:18px;color:#D18E00}
.pm-mf{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:4px}.pm-mf .pm-btn{margin-top:0;white-space:nowrap}
.pm-q{color:#B42318!important;margin-right:auto!important}
.pm-fe{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;color:#57534E}
.pm-fe input{border:1px solid #E7E5E4;border-radius:9px;padding:7px 10px;font:inherit;color:#44403C}
.pm-err{margin:8px 0 0;font-size:13px;color:#B42318}
@media(max-width:600px){.pm-mods{grid-template-columns:1fr}}
`}</style>;
}

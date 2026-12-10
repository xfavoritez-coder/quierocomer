"use client";
// Superadmin: qué tiene activo cada local, con los planes y módulos nuevos (dic 2026).
// Cada cambio hace dos cosas:
//  1. Ajusta lo que se le cobra (BillingSubscription vía /api/billing/update-subscription, el mismo de siempre).
//  2. Prende o apaga la función en su panel (Restaurant.* vía /api/admin/locales/[id]):
//     POS → posEnabled · Tienda → ecommerceEnabled · Carta inteligente → plan PREMIUM (Gratis → FREE)
//     App propia → appEnabled · Pedidos WhatsApp → orderingNavHidden · Inventario → bodegaEnabled (lo hace la API de cobro).
// Los ítems antiguos que no están en el catálogo nuevo se conservan tal cual (no se cancelan).
import { useCallback, useEffect, useState } from "react";

type Item = { id: string; name: string; price: number; categoryId?: string | null; cobro?: string; unico?: number };
type Sub = { itemId: string; itemType: string; categoryId: string | null; status: string; name?: string; price?: number; bonificado?: boolean; bonoHasta?: string | null };
type Flags = { plan: string; posEnabled: boolean; ecommerceEnabled: boolean; appEnabled: boolean; orderingNavHidden: boolean; isDemo: boolean; billingExempt: boolean; billingCustomPrice: number | null };

const CARTA_INTELIGENTE = "f1c00df6-bd21-4938-8a59-1df30d67206c";
const WHATSAPP = "d812571e-4a3e-416c-8162-2e9c1c66a16a";
const APP_PROPIA = "app-propia";
const clp = (n: number) => "$" + Math.round(n || 0).toLocaleString("es-CL");

// Qué función del panel prende cada módulo (los demás solo cambian el cobro).
const FLAG_MODULO: Record<string, (on: boolean) => Partial<Flags>> = {
  [APP_PROPIA]: (on) => ({ appEnabled: on }),
  [WHATSAPP]: (on) => ({ orderingNavHidden: !on }),
};

export default function PlanModulos({ restaurantId, onCambio }: { restaurantId: string; onCambio?: (f: Partial<Flags>) => void }) {
  const [cat, setCat] = useState<{ plans: Item[]; addons: Item[] } | null>(null);
  const [subs, setSubs] = useState<Sub[]>([]);
  const [fl, setFl] = useState<Flags | null>(null);
  const [err, setErr] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setErr(false);
    try {
      const [a, b] = await Promise.all([
        fetch(`/api/billing/subscription-data?restaurantId=${restaurantId}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject())),
        fetch(`/api/admin/locales/${restaurantId}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject())),
      ]);
      setCat(a.catalog);
      setSubs((a.subscriptions || []).filter((s: Sub) => s.status === "ACTIVE" || s.status === "TRIALING"));
      setFl({ plan: b.plan, posEnabled: !!b.posEnabled, ecommerceEnabled: !!b.ecommerceEnabled, appEnabled: !!b.appEnabled, orderingNavHidden: !!b.orderingNavHidden, isDemo: !!b.isDemo, billingExempt: !!b.billingExempt, billingCustomPrice: b.billingCustomPrice ?? null });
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
  const guardar = async (posId: string, tiendaId: string, modIds: Set<string>, extra: Partial<Flags> = {}) => {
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
    } catch { setAviso("No se pudo guardar"); }
    setGuardando(false);
  };

  const toggleMod = (id: string) => { const n = new Set(mods); if (n.has(id)) n.delete(id); else n.add(id); guardar(pos, tienda, n); };
  const setCarta = (on: boolean) => {
    if (on === inteligente) return;
    const n = new Set(mods); if (on) n.add(CARTA_INTELIGENTE); else n.delete(CARTA_INTELIGENTE);
    guardar(pos, tienda, n, { plan: on ? "PREMIUM" : "FREE" });
  };
  const modulos = cat.addons.filter((a) => a.id !== CARTA_INTELIGENTE);
  const nota = fl.billingExempt ? "Bonificado: se activa sin cobrarle." : fl.billingCustomPrice ? `Precio especial (${clp(fl.billingCustomPrice)} + IVA): sigue pagando eso.` : null;

  return (
    <div className={`pm-card${guardando ? " pm-busy" : ""}`}>
      <div className="pm-h"><h3>Qué tiene activo</h3>{aviso && <span className="pm-ok">{aviso}</span>}</div>
      <p className="pm-nota">Al tocar se guarda y se prende o apaga en su panel.{nota ? ` ${nota}` : ""}</p>

      <Grupo t="Punto de venta" activo={!!pos}>
        <div className="pm-seg">{[{ id: "", name: "Sin POS", price: 0 }, ...posPlans].map((p) => <button type="button" key={p.id || "no"} className={pos === p.id ? "on" : ""} onClick={() => pos !== p.id && guardar(p.id, tienda, mods)}>{p.name}{p.price ? <small>{clp(p.price)}</small> : null}</button>)}</div>
      </Grupo>
      <Grupo t="Tienda online" activo={!!tienda}>
        <div className="pm-seg">{[{ id: "", name: "Sin tienda", price: 0 }, ...tiendaPlans].map((p) => <button type="button" key={p.id || "no"} className={tienda === p.id ? "on" : ""} onClick={() => tienda !== p.id && guardar(pos, p.id, mods)}>{p.name}{p.price ? <small>{clp(p.price)}</small> : null}</button>)}</div>
      </Grupo>
      <Grupo t="Carta QR" activo>
        <div className="pm-seg">
          <button type="button" className={!inteligente ? "on" : ""} onClick={() => setCarta(false)}>Gratis<small>$0</small></button>
          <button type="button" className={inteligente ? "on" : ""} onClick={() => setCarta(true)}>Inteligente<small>{clp(precioCarta)}</small></button>
        </div>
      </Grupo>
      <Grupo t="Módulos" activo={modulos.some((m) => mods.has(m.id))}>
        <div className="pm-mods">{modulos.map((a) => {
          const on = mods.has(a.id);
          return <button type="button" role="switch" aria-checked={on} key={a.id} className={`pm-mod${on ? " on" : ""}`} onClick={() => toggleMod(a.id)}>
            <span><b>{a.name}</b><small>{a.cobro === "anual" ? clp(a.price) + "/año · gratis pagando anual" : a.id === "dominio" ? "Cobro anual · ver /admin/planes" : a.price ? clp(a.price) + "/mes" + (a.unico ? " + " + clp(a.unico) + " único" : "") : "Incluido"}</small></span><span className="pm-tg"><i /></span>
          </button>;
        })}</div>
      </Grupo>
      {!fl.billingExempt && <Bonos restaurantId={restaurantId} subs={subs} especial={fl.billingCustomPrice != null} onCambio={cargar} />}
      <Estilos />
    </div>
  );
}

const fechaBono = (iso: string) => new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Santiago" });
const hoyMas = (dias: number) => new Date(Date.now() + dias * 864e5).toLocaleDateString("en-CA", { timeZone: "America/Santiago" });

/** Bonificar un plan o uno o varios módulos (no todo el local): van en $0 en su cobro, para siempre o hasta una fecha.
 *  Se guarda aparte (lib/billing/bonos.ts), así no se pierde cuando el local cambia su plan. */
function Bonos({ restaurantId, subs, especial, onCambio }: { restaurantId: string; subs: Sub[]; especial: boolean; onCambio: () => Promise<void> | void }) {
  const [abierto, setAbierto] = useState<string | null>(null);
  const [modo, setModo] = useState<"siempre" | "hasta">("siempre");
  const [hasta, setHasta] = useState(hoyMas(30));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // Solo lo que se cobra (precio > 0) o lo ya bonificado. Los incluidos en el plan ya van en $0.
  const items = subs.filter((s) => s.bonificado || (s.price ?? 0) > 0);
  const enviar = async (metodo: "PUT" | "DELETE", itemId: string) => {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(`/api/admin/locales/${restaurantId}/bonos${metodo === "DELETE" ? `?itemId=${encodeURIComponent(itemId)}` : ""}`, {
        method: metodo, headers: { "Content-Type": "application/json" },
        ...(metodo === "PUT" ? { body: JSON.stringify({ itemId, hasta: modo === "hasta" ? hasta : null }) } : {}),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No se pudo guardar");
      setAbierto(null);
      await onCambio();
    } catch (e) { setErr(e instanceof Error ? e.message : "No se pudo guardar"); }
    setBusy(false);
  };
  return (
    <div className="pm-grp pm-bono">
      <span><i className={items.some((s) => s.bonificado) ? "on" : ""} />Bonificar por plan o módulo</span>
      <p className="pm-nota">Lo bonificado le sale $0 en su mensualidad, el pago automático y «Todas las sucursales». El local lo ve como «Bonificado por QuieroComer».{especial ? " Ojo: tiene precio especial, que manda sobre esto." : ""}</p>
      {!items.length ? <p className="pm-nota">No tiene nada con cobro activo para bonificar.</p> : <div className="pm-bl">
        {items.map((s) => (
          <div key={s.itemId} className={`pm-bi${s.bonificado ? " on" : ""}`}>
            <div className="pm-bt">
              <span><b>{s.name || s.itemId}</b><small>{s.bonificado ? <>Bonificado · {s.bonoHasta ? `hasta el ${fechaBono(s.bonoHasta)}` : "para siempre"}</> : `${clp(s.price || 0)}/mes`}</small></span>
              {s.bonificado
                ? <span className="pm-bb"><button type="button" className="pm-btn" disabled={busy} onClick={() => { setAbierto(abierto === s.itemId ? null : s.itemId); setModo(s.bonoHasta ? "hasta" : "siempre"); if (s.bonoHasta) setHasta(new Date(new Date(s.bonoHasta).getTime() - 864e5).toLocaleDateString("en-CA", { timeZone: "America/Santiago" })); }}>Cambiar</button><button type="button" className="pm-btn" disabled={busy} onClick={() => enviar("DELETE", s.itemId)}>Quitar</button></span>
                : <button type="button" className="pm-btn pm-pri" disabled={busy} onClick={() => { setAbierto(abierto === s.itemId ? null : s.itemId); setModo("siempre"); setHasta(hoyMas(30)); }}>Bonificar</button>}
            </div>
            {abierto === s.itemId && <div className="pm-bf">
              <div className="pm-seg">
                <button type="button" className={modo === "siempre" ? "on" : ""} onClick={() => setModo("siempre")}>Para siempre</button>
                <button type="button" className={modo === "hasta" ? "on" : ""} onClick={() => setModo("hasta")}>Hasta una fecha</button>
              </div>
              {modo === "hasta" && <label className="pm-fe">Último día bonificado<input type="date" value={hasta} min={hoyMas(1)} onChange={(e) => setHasta(e.target.value)} /></label>}
              <p className="pm-nota">{modo === "hasta" ? "Después de esa fecha se le vuelve a cobrar solo, desde su siguiente cobro." : "No se le cobra hasta que lo quites."}</p>
              <span className="pm-bb"><button type="button" className="pm-btn" disabled={busy} onClick={() => setAbierto(null)}>Cancelar</button><button type="button" className="pm-btn pm-pri" disabled={busy || (modo === "hasta" && !hasta)} onClick={() => enviar("PUT", s.itemId)}>{busy ? "Guardando…" : "Guardar"}</button></span>
            </div>}
          </div>
        ))}
      </div>}
      {err && <p className="pm-err">{err}</p>}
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
.pm-bono{border-top:1px solid #F0EEEC;padding-top:14px}
.pm-bl{display:flex;flex-direction:column;gap:8px}
.pm-bi{border:1px solid #E7E5E4;border-radius:11px;padding:10px 12px;background:#fff}
.pm-bi.on{border-color:#FCD98A;background:#FFFBF0}
.pm-bt{display:flex;align-items:center;justify-content:space-between;gap:10px}
.pm-bt>span:first-child{display:flex;flex-direction:column;min-width:0}
.pm-bt b{font-size:13.5px;font-weight:600;color:#44403C}.pm-bt small{font-size:12px;color:#A8A29E}.pm-bi.on .pm-bt small{color:#A86E00;font-weight:600}
.pm-bb{display:flex;gap:6px;flex:none}.pm-bb .pm-btn{margin-top:0;white-space:nowrap}
.pm-pri{background:#FEAC01!important;border-color:#FEAC01!important;color:#fff!important}
.pm-bf{margin-top:10px;display:flex;flex-direction:column;gap:8px}
.pm-bf .pm-bb{justify-content:flex-end}
.pm-fe{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;color:#57534E}
.pm-fe input{border:1px solid #E7E5E4;border-radius:9px;padding:7px 10px;font:inherit;color:#44403C}
.pm-err{margin:8px 0 0;font-size:13px;color:#B42318}
@media(max-width:600px){.pm-mods{grid-template-columns:1fr}}
`}</style>;
}

"use client";
// Mi suscripción (diseño nuevo, 004 «Mi suscripción (prototipo v47)»).
// Datos: /api/billing/subscription-data. Cambios y pago: /api/billing/subscription-pay (Flow, prorrateo
// y prueba de 7 días los hace el servidor). Cancelar: /api/billing/cancel. Pago automático: /api/billing/unsubscribe.
// Las URL de retorno de Flow NO se tocan: vuelven a /panel/suscripcion?upgraded=ok, que aquí se muestra como aviso.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Lock, X, FileText } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, Btn, Field, Panel, Pill, Toast, V2Styles, fmt } from "@/components/v2/ui";

import CargaQC from "@/components/v2/CargaQC";
type PlanItem = { id: string; name: string; price: number; features: string[]; categoryId?: string; recommended?: boolean; highlightedFeatures?: string[]; subtitle?: string };
type SubItem = { itemId: string; itemType: string; categoryId: string | null; status: string; name: string; price: number };
type SubData = {
  restaurant: { id: string; name: string; plan: string; subscriptionStatus: string; currentPeriodEnd: string | null; lastPaymentAt: string | null; trialEndsAt: string | null; billingExempt: boolean; billingCustomPrice: number | null; hasAutoRenewal: boolean; ordersThisMonth?: number };
  subscriptions: SubItem[];
  billing: { totalNet: number; totalGross: number; customPrice: number | null; discount: number };
  catalog: { plans: PlanItem[]; addons: PlanItem[] };
  payments: { id: string; date: string; method: string; amount: number; plan: string | null }[];
  invoices: { id: string; periodo: string | null; pdfUrl: string | null; date: string; amount: number }[];
  billingInfo: Record<string, string | null>;
};
type Pestana = "plan" | "pagos" | "facturacion";
const IVA = 0.19;
const GRACE_DAYS = 7;
const fecha = (s: string | null) => (s ? new Date(s).toLocaleDateString("es-CL", { day: "numeric", month: "long" }) : "—");
const dias = (s: string | null) => (s ? Math.max(0, Math.ceil((+new Date(s) - Date.now()) / 864e5)) : 0);
const MOD_ICON: Record<string, string> = { "carta-qr": "📱", "pedidos-wa": "💬", loyalty: "🎁", "apps-delivery": "🛵", repartidores: "🚴", mesas: "🍽️", recuperacion: "💌", boletas: "🧾", inventario: "📦", finanzas: "📈" };
// En producción los add-ons tienen ids generados: el ícono se elige también por el nombre.
const ICONO_NOMBRE: [RegExp, string][] = [[/carta\s*qr|men[uú]\s*digital/i, "📱"], [/whats\s*app/i, "💬"], [/loyalty/i, "🎁"], [/apps?\s*(de\s*)?delivery/i, "🛵"], [/repartidor/i, "🚴"], [/mesas/i, "🍽️"], [/recuperaci/i, "💌"], [/boleta/i, "🧾"], [/inventario|bodega/i, "📦"], [/finanzas/i, "📈"]];
const iconoMod = (a: { id: string; name: string }) => MOD_ICON[a.id] || ICONO_NOMBRE.find(([re]) => re.test(a.name))?.[1] || "✨";
const CANCEL_MOTIVOS = ["Es muy caro", "No lo estoy usando", "Me cambio a otro sistema", "Cierro el local", "Otro"];

export default function MiSuscripcionV2() {
  const session = useSessionContext();
  const rid = session?.selectedRestaurantId;
  const [data, setData] = useState<SubData | null>(null);
  const [err, setErr] = useState(false);
  const [pest, setPestS] = useState<Pestana>("plan");
  const [pos, setPos] = useState<string | null>(null);
  const [store, setStore] = useState<string | null>(null);
  const [mods, setMods] = useState<Record<string, boolean>>({});
  const [aviso, setAviso] = useState<"ok" | "pendiente" | "error" | null>(null);
  const [det, setDet] = useState<{ tipo: "pos" | "tienda" | "mod"; id: string } | null>(null);
  const [cancelar, setCancelar] = useState(false);
  const [desactivar, setDesactivar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToastS] = useState<string | null>(null);
  const flash = (t: string) => { setToastS(t); setTimeout(() => setToastS(null), 2800); };

  const init = useCallback((d: SubData) => {
    const act = new Set(d.subscriptions.map((s) => s.itemId));
    setPos(d.catalog.plans.find((p) => (!p.categoryId || p.categoryId === "__plans") && act.has(p.id))?.id || null);
    setStore(d.catalog.plans.find((p) => p.categoryId === "tienda-online" && act.has(p.id))?.id || null);
    setMods(Object.fromEntries(d.catalog.addons.map((a) => [a.id, act.has(a.id)])));
  }, []);
  // ?agregar=mod:<id> | tienda:<planId> | pos:<planId>: llega desde Más módulos o una vitrina con el módulo
  // ya marcado. Solo se marca en el resumen: se confirma y se paga con el botón de siempre.
  const agregarRef = useRef<string | null>(typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("agregar") : null);
  // Se vuelve a aplicar en cada carga (en desarrollo la carga corre dos veces) hasta que la persona guarda o descarta.
  const avisadoRef = useRef(false);
  const aplicarAgregar = useCallback((d: SubData) => {
    const a = agregarRef.current; if (!a) return;
    const [tipo, id] = a.split(":");
    let nombre: string | null = null;
    if (tipo === "mod") { const x = d.catalog.addons.find((p) => p.id === id); if (x) { setMods((m) => ({ ...m, [x.id]: true })); nombre = x.name; } }
    else if (tipo === "tienda" || tipo === "pos") {
      const lista = d.catalog.plans.filter((p) => (tipo === "pos" ? !p.categoryId || p.categoryId === "__plans" : p.categoryId === "tienda-online") && p.price > 0);
      const x = lista.find((p) => p.id === id) || lista.find((p) => p.recommended) || lista[0];
      if (x) { if (tipo === "pos") setPos(x.id); else setStore(x.id); nombre = `${tipo === "pos" ? "Punto de venta" : "Tienda online"} · ${x.name}`; }
    }
    const u = new URL(window.location.href); u.searchParams.delete("agregar"); window.history.replaceState(null, "", u.pathname + u.search);
    if (nombre && !avisadoRef.current) { avisadoRef.current = true; setToastS(`Marcamos ${nombre}. Revisa el resumen y confirma`); setTimeout(() => setToastS(null), 4000); }
  }, []);
  const load = useCallback(() => {
    if (!rid) return;
    fetch(`/api/billing/subscription-data?restaurantId=${rid}`).then((r) => r.json()).then((d) => { if (d.error) return setErr(true); setData(d); init(d); aplicarAgregar(d); }).catch(() => setErr(true));
  }, [rid, init, aplicarAgregar]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const s = new URLSearchParams(window.location.search);
    const p = s.get("pestana"); if (p === "pagos" || p === "facturacion") setPestS(p);
    // Regresos de Flow: ?upgraded=ok (pago de cambios) y ?status= (legacy) → ?pago=
    const pago = s.get("pago") || (s.get("upgraded") === "ok" ? "ok" : s.get("status") === "error" ? "error" : s.get("status") ? "pendiente" : null);
    if (pago === "ok" || pago === "pendiente" || pago === "error") setAviso(pago);
    const m = s.get("detalle"); if (m) { const [tipo, id] = m.split(":"); if (tipo && id) setDet({ tipo: tipo as "pos" | "tienda" | "mod", id }); }
  }, []);
  const setPest = (p: Pestana) => {
    const u = new URL(window.location.href); u.searchParams.delete("upgraded"); u.searchParams.delete("status"); u.searchParams.delete("pago");
    if (p === "plan") u.searchParams.delete("pestana"); else u.searchParams.set("pestana", p);
    window.history.replaceState(null, "", u.pathname + u.search); setPestS(p);
  };
  const abrirDet = (d: { tipo: "pos" | "tienda" | "mod"; id: string } | null) => {
    const u = new URL(window.location.href);
    if (d) u.searchParams.set("detalle", `${d.tipo}:${d.id}`); else u.searchParams.delete("detalle");
    window.history.replaceState(null, "", u.pathname + u.search); setDet(d);
  };

  const posPlans = useMemo(() => data?.catalog.plans.filter((p) => !p.categoryId || p.categoryId === "__plans") || [], [data]);
  const storePlans = useMemo(() => data?.catalog.plans.filter((p) => p.categoryId === "tienda-online") || [], [data]);
  const addons = data?.catalog.addons || [];

  const lineas = useMemo(() => {
    const l: { name: string; price: number }[] = [];
    const p = posPlans.find((x) => x.id === pos); if (p && p.price > 0) l.push({ name: `Punto de venta · ${p.name}`, price: p.price });
    const t = storePlans.find((x) => x.id === store); if (t && t.price > 0) l.push({ name: `Tienda online · ${t.name}`, price: t.price });
    addons.forEach((a) => { if (mods[a.id]) l.push({ name: a.name, price: a.price }); });
    return l;
  }, [posPlans, storePlans, addons, pos, store, mods]);
  const net = lineas.reduce((s, x) => s + x.price, 0);
  const iva = Math.round(net * IVA);
  const actualNet = data?.billing.totalNet ?? 0;
  const actIds = useMemo(() => new Set(data?.subscriptions.map((s) => s.itemId) || []), [data]);
  const selIds = new Set([pos, store, ...Object.entries(mods).filter(([, v]) => v).map(([k]) => k)].filter(Boolean) as string[]);
  const dirty = !!data && (selIds.size !== actIds.size || [...selIds].some((x) => !actIds.has(x)));
  const sube = dirty && net > actualNet;
  const r = data?.restaurant;
  const quedan = r?.currentPeriodEnd ? Math.max(1, dias(r.currentPeriodEnd)) : 30;
  const hoyPagas = sube ? (actualNet === 0 ? Math.round(net * (1 + IVA)) : Math.round(((net - actualNet) * (1 + IVA) * Math.min(30, quedan)) / 30)) : 0;

  const guardar = async () => {
    if (!rid) return;
    agregarRef.current = null;
    setSaving(true);
    const items: { itemId: string; itemType: string; categoryId: string | null }[] = [];
    if (pos) items.push({ itemId: pos, itemType: "plan", categoryId: "__plans" });
    if (store) items.push({ itemId: store, itemType: "plan", categoryId: "tienda-online" });
    Object.entries(mods).forEach(([id, on]) => { if (on) items.push({ itemId: id, itemType: "addon", categoryId: null }); });
    const res = await fetch("/api/billing/subscription-pay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, items }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setSaving(false); return flash(d.error || "No se pudo guardar"); }
    if (d.action === "pay" && d.url) { window.location.href = d.url; return; }
    setSaving(false);
    flash(d.action === "trial" ? "¡Listo! Tienes 7 días de prueba gratis" : "Cambios guardados. Se aplican desde tu próximo cobro");
    load();
  };

  const statusCard = () => {
    if (!r) return null;
    const st = r.billingExempt ? "EXEMPT" : r.subscriptionStatus;
    const total = data!.billing.totalGross;
    const auto = r.hasAutoRenewal;
    const legacy = !data!.subscriptions.length && ["GOLD", "PREMIUM"].includes(r.plan);
    const graciaFin = r.currentPeriodEnd ? new Date(+new Date(r.currentPeriodEnd) + GRACE_DAYS * 864e5).toISOString() : null;
    const cfg: Record<string, { pill: React.ReactNode; title: string; sub: string; tone?: string; btn?: React.ReactNode }> = {
      EXEMPT: { pill: <Pill tone="ok">Sin costo</Pill>, title: "Tu cuenta no paga suscripción", sub: "Acuerdo especial con QuieroComer." },
      ACTIVE: { pill: <Pill tone="ok">Activa</Pill>, title: `Próximo cobro el ${fecha(r.currentPeriodEnd)}`, sub: legacy ? `Tienes un plan anterior (${r.plan === "PREMIUM" ? "Premium" : "Gold"}). Puedes pasarte al plan por módulos cuando quieras.` : "Todo al día." },
      TRIALING: { pill: <Pill tone="warn">En prueba · quedan {dias(r.trialEndsAt || r.currentPeriodEnd)} días</Pill>, title: `Tu prueba termina el ${fecha(r.trialEndsAt || r.currentPeriodEnd)}`, sub: `Después se cobran ${fmt(total)} al mes con Flow.`, btn: <Btn kind="pri" onClick={guardar}>Pagar ahora</Btn> },
      PAST_DUE: { tone: "warn", pill: <Pill tone="warn">Pago pendiente</Pill>, title: auto ? "El cobro automático no pasó" : "Tu pago está pendiente", sub: `Tienes ${dias(graciaFin)} días para pagar antes de que se pausen tus canales.`, btn: <Btn kind="pri" onClick={guardar}>Pagar ahora</Btn> },
      UNPAID: { tone: "dn", pill: <Pill tone="dn">Vencida</Pill>, title: "Tus canales están fuera de línea", sub: "Tu tienda, tu carta y tus pedidos están pausados. Tus datos están guardados.", btn: <Btn kind="pri" onClick={guardar}>Renovar ahora</Btn> },
      CANCELED: { pill: <Pill>Cancelada</Pill>, title: `Tienes acceso hasta el ${fecha(r.currentPeriodEnd)}`, sub: "Después se pausan tus canales. Tus datos quedan guardados.", btn: <Btn kind="pri" onClick={guardar}>Reactivar suscripción</Btn> },
      NONE: { pill: <Pill>Sin plan</Pill>, title: "Elige tu plan", sub: "Los primeros 7 días son gratis." },
    };
    const c = cfg[st] || cfg.NONE;
    return (
      <div className={`q-box q-stc${c.tone ? " t-" + c.tone : ""}`}>
        <div className="q-stl">
          {c.pill}
          <h3>{c.title}</h3><p>{c.sub}</p>
          {st !== "EXEMPT" && <div className="q-fp">
            {auto ? <><span className="q-pill q-pill-ok">✓ Pago automático activado</span><small>Se cobra solo cada mes con Flow · <button type="button" className="q-lnkb" onClick={() => setDesactivar(true)}>Desactivar</button></small></>
              : <><span className="q-pill q-pill-mute">Pago manual</span><small>Cada mes te enviamos el link para pagar con Flow</small></>}
          </div>}
          {c.btn && <div style={{ marginTop: 12 }}>{c.btn}</div>}
        </div>
      </div>
    );
  };

  const planCards = (lista: PlanItem[], val: string | null, set: (v: string | null) => void, tipo: "pos" | "tienda", sinNombre: string) => (
    <>
      <div className="q-pcs">
        <button type="button" className={`q-pc${!val ? " on" : ""}`} onClick={() => set(null)}><b>{sinNombre}</b><span>$0</span><small className="q-pd">{tipo === "pos" ? "Sin punto de venta" : "Sin tienda online"}</small></button>
        {lista.filter((p) => p.price > 0).map((p) => (
          <div role="button" tabIndex={0} key={p.id} className={`q-pc${val === p.id ? " on" : ""}`} onClick={() => set(p.id)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); set(p.id); } }}>
            <b>{p.name}{actIds.has(p.id) ? <em className="q-tu">Tu plan</em> : p.recommended && <em>Recomendado</em>}</b><span>{fmt(p.price)} <small>/mes + IVA</small></span>
            {(p.subtitle || p.highlightedFeatures?.[0] || p.features?.[0]) && <small className="q-pd">{p.subtitle || p.highlightedFeatures?.[0] || p.features?.[0]}</small>}
            <button type="button" className="q-vd" onClick={(e) => { e.stopPropagation(); abrirDet({ tipo, id: p.id }); }}>Ver detalle →</button>
          </div>
        ))}
      </div>
    </>
  );

  const resumen = (
    <div className={`q-box q-res${dirty ? " dirty" : ""}`}>
      <div className="q-eb">Tu plan al mes</div>
      <div className="q-rl">{lineas.length ? lineas.map((l) => <div key={l.name}><span>{l.name}</span><b>{fmt(l.price)}</b></div>) : <p className="q-note" style={{ margin: 0 }}>Aún no eliges nada.</p>}</div>
      <div className="q-rt"><div><span>Subtotal neto</span><b>{fmt(net)}</b></div><div><span>IVA 19%</span><b>{fmt(iva)}</b></div><div className="q-rtt"><span>Total al mes</span><b>{fmt(net + iva)}</b></div></div>
      {dirty && <div className="q-rch">
        {sube ? <p>{actualNet === 0 ? <>Hoy pagas <b>{fmt(hoyPagas)}</b> (o empiezas tu prueba gratis si aún no la usas).</> : <>Hoy pagas aprox. <b>{fmt(hoyPagas)}</b>: la diferencia por los {Math.min(30, quedan)} días que quedan de este mes.</>}</p>
          : <p>El cambio se aplica desde tu próximo cobro. Hoy no pagas nada.</p>}
        <Btn kind="pri" disabled={saving} onClick={guardar} style={{ width: "100%", justifyContent: "center" }}>{saving ? "Procesando…" : sube ? (actualNet === 0 ? "Activar" : `Pagar ${fmt(hoyPagas)} y activar`) : "Guardar cambios"}</Btn>
        <Btn onClick={() => { agregarRef.current = null; if (data) init(data); }} style={{ width: "100%", justifyContent: "center", marginTop: 6 }}>Descartar</Btn>
      </div>}
      <p className="q-seg-f"><Lock /> Pagos 100% seguros con Flow · nosotros nunca vemos tus datos de pago</p>
    </div>
  );

  const usados = r?.ordersThisMonth || 0;
  const limite = store === "tienda-alto" ? null : store === "tienda-crecer" ? 500 : store === "tienda-pequeno" ? 100 : null;

  return (
    <div className="q"><V2Styles /><Styles />
      <div className="q-hd"><div><h1>Mi suscripción</h1><p className="q-lead">Tu plan, tus pagos y tus datos de facturación.</p></div></div>
      {aviso && <div className={`q-avs a-${aviso}`}>
        <span>{aviso === "ok" ? <><b>¡Pago recibido! Tu plan quedó activo.</b> La boleta te llega al correo.</> : aviso === "pendiente" ? <><b>Tu pago está en revisión.</b> Te avisamos apenas se confirme. No pagues de nuevo.</> : <><b>El pago no se completó.</b> No te cobramos nada. <button type="button" className="q-lnkb" onClick={guardar}>Intentar de nuevo</button></>}</span>
        <button type="button" aria-label="Cerrar aviso" onClick={() => setAviso(null)}><X /></button>
      </div>}
      {err ? <Box><p className="q-note" style={{ margin: 18 }}>No pudimos cargar tu suscripción. <button type="button" className="q-lnkb" onClick={load}>Reintentar</button></p></Box> : !data ? <CargaQC enPagina /> : (<>
        {statusCard()}
        <nav className="q-tabs">
          {([["plan", "Tu plan"], ["pagos", "Pagos y boletas"], ["facturacion", "Datos de facturación"]] as [Pestana, string][]).map(([k, l]) => <button type="button" key={k} className={pest === k ? "on" : ""} onClick={() => setPest(k)}>{l}</button>)}
        </nav>
        {pest === "plan" && <div className="q-sg">
          <div className="q-mob-only">{resumen}</div>
          <div style={{ minWidth: 0 }}>
            <Box title="Punto de venta"><div className="q-in"><p className="q-bs">Las ventas y la operación de tu local.</p>{planCards(posPlans, pos, setPos, "pos", "Sin POS")}</div></Box>
            <Box title="Tienda online"><div className="q-in"><p className="q-bs">Pedidos de delivery y retiro desde tu propia tienda.</p>{planCards(storePlans, store, setStore, "tienda", "Sin tienda")}
              {limite && <div className="q-use"><span>Pedidos este mes</span><b>{usados} de {limite}</b><span className="q-ub"><i style={{ width: `${Math.min(100, (usados / limite) * 100)}%` }} /></span></div>}</div></Box>
            <Box title="Módulos"><p className="q-bs q-bsm">Súmalos a tu plan o quítalos cuando quieras.</p>
              {addons.map((a) => (
                <div key={a.id} className="q-mr">
                  <span className="q-mi">{iconoMod(a)}</span>
                  <span className="q-row-t"><b>{a.name}</b>{(a.subtitle || a.features?.length > 0) && <small className="q-mdd">{a.subtitle || a.features.slice(0, 2).join(" · ")}</small>}<small>{fmt(a.price)} /mes + IVA · <button type="button" className="q-lnkb" onClick={() => abrirDet({ tipo: "mod", id: a.id })}>Ver detalle</button></small></span>
                  <button type="button" role="switch" aria-checked={!!mods[a.id]} aria-label={a.name} className={`q-swb${mods[a.id] ? " on" : ""}`} onClick={() => setMods({ ...mods, [a.id]: !mods[a.id] })} />
                </div>
              ))}
            </Box>
            <p className="q-note">¿Necesitas algo distinto? <a className="q-lnkb" href="/panel/ayuda">Escríbenos</a>.</p>
            {r?.subscriptionStatus !== "CANCELED" && actualNet > 0 && <p className="q-note"><button type="button" className="q-lnkb q-mute" onClick={() => setCancelar(true)}>Cancelar suscripción</button></p>}
          </div>
          <div className="q-dsk-only q-stk">{resumen}</div>
        </div>}
        {pest === "pagos" && <>
          <Box>
            {!data.payments.length && !data.invoices.length ? <p className="q-note" style={{ margin: 18 }}>Aún no hay pagos.</p> : <>
              {data.payments.map((p) => {
                const inv = data.invoices.find((i) => Math.abs(+new Date(i.date) - +new Date(p.date)) < 3 * 864e5);
                const met = /flow/i.test(p.method) ? (r?.hasAutoRenewal ? "Flow · automático" : "Flow") : /transf/i.test(p.method) ? "Transferencia" : p.method;
                return (
                  <div key={p.id} className="q-pg">
                    <span className="q-row-t"><b>{new Date(p.date).toLocaleDateString("es-CL", { day: "numeric", month: "short", year: "numeric" })}</b><small>{p.plan || "Suscripción"} · {met}</small></span>
                    <b className="q-pgm">{fmt(p.amount)}</b><Pill tone="ok">Pagado</Pill>
                    {inv?.pdfUrl ? <a className="q-btn q-ghost q-sm" href={inv.pdfUrl} target="_blank" rel="noopener noreferrer"><FileText />PDF</a> : <span className="q-pgx" />}
                  </div>
                );
              })}
            </>}
          </Box>
          <p className="q-note">Las boletas también llegan a tu correo.</p>
        </>}
        {pest === "facturacion" && rid && <Facturacion rid={rid} initial={data.billingInfo} onOk={() => flash("Datos guardados")} />}
      </>)}

      {det && data && <Detalle det={det} data={data} activos={actIds} sel={{ pos, store, mods }} onClose={() => abrirDet(null)}
        onElegir={(tipo, id) => { if (tipo === "pos") setPos(id); else if (tipo === "tienda") setStore(id); else setMods({ ...mods, [id]: !mods[id] }); abrirDet(null); flash("Listo. Revisa el resumen y confirma"); }} />}
      {cancelar && r && <Cancelar fin={r.currentPeriodEnd} onClose={() => setCancelar(false)} onOk={async (motivo) => {
        const res = await fetch("/api/billing/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, motivo }) });
        setCancelar(false); if (res.ok) { flash("Suscripción cancelada"); load(); } else flash("No se pudo cancelar");
      }} />}
      {desactivar && <Modal title="¿Desactivar el pago automático?" onClose={() => setDesactivar(false)}
        footer={<><Btn onClick={() => setDesactivar(false)}>Volver</Btn><Btn kind="pri" onClick={async () => { const res = await fetch("/api/billing/unsubscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid }) }); setDesactivar(false); if (res.ok) { flash("Pago automático desactivado"); load(); } else flash("No se pudo desactivar"); }}>Sí, desactivar</Btn></>}>
        <p>Desde el próximo mes te enviaremos el link para pagar con Flow. Si no pagas a tiempo, tus canales se pausan después de {GRACE_DAYS} días.</p>
      </Modal>}
      <Toast text={toast} />
    </div>
  );
}

function Detalle({ det, data, activos, sel, onClose, onElegir }: { det: { tipo: "pos" | "tienda" | "mod"; id: string }; data: SubData; activos: Set<string>; sel: { pos: string | null; store: string | null; mods: Record<string, boolean> }; onClose: () => void; onElegir: (tipo: "pos" | "tienda" | "mod", id: string) => void }) {
  const [ver, setVer] = useState(det.id);
  if (det.tipo === "mod") {
    const a = data.catalog.addons.find((x) => x.id === det.id);
    if (!a) return null;
    const on = !!sel.mods[a.id];
    return (
      <Panel open onClose={onClose} title={<>{iconoMod(a)} {a.name}</>}
        footer={<><Btn onClick={onClose}>Cerrar</Btn><Btn kind={on ? "ghost" : "pri"} onClick={() => onElegir("mod", a.id)}>{on ? "Quitar de mi plan" : "Agregar a mi plan"}</Btn></>}>
        <div className="q-sec">
          <div className="q-dp"><b>{fmt(a.price)}</b><small>/mes + IVA · {fmt(Math.round(a.price * (1 + IVA)))} con IVA</small></div>
          {activos.has(a.id) && <Pill tone="ok">En tu plan</Pill>}
          {a.subtitle && <p>{a.subtitle}</p>}
        </div>
        {a.features?.length > 0 && <div className="q-sec"><h4>Qué incluye</h4><ul className="q-ck">{a.features.map((f) => <li key={f}><Check />{f}</li>)}</ul></div>}
        <div className="q-sec"><p className="q-hint" style={{ margin: 0 }}>Puedes quitarlo cuando quieras: se deja de cobrar desde el próximo mes.</p></div>
      </Panel>
    );
  }
  const lista = data.catalog.plans.filter((p) => (det.tipo === "pos" ? !p.categoryId || p.categoryId === "__plans" : p.categoryId === "tienda-online") && p.price > 0);
  const p = lista.find((x) => x.id === ver) || lista[0];
  if (!p) return null;
  const actual = (det.tipo === "pos" ? sel.pos : sel.store) === p.id;
  const todas = [...new Set(lista.flatMap((x) => x.features || []))];
  return (
    <Panel open onClose={onClose} title={det.tipo === "pos" ? "Planes del punto de venta" : "Planes de la tienda online"}
      footer={<><Btn onClick={onClose}>Cerrar</Btn><Btn kind="pri" disabled={actual} onClick={() => onElegir(det.tipo, p.id)}>{actual ? "Es tu plan actual" : `Elegir ${p.name}`}</Btn></>}>
      <div className="q-sec">
        <div className="q-psel">{lista.map((x) => <button type="button" key={x.id} className={x.id === p.id ? "on" : ""} onClick={() => setVer(x.id)}><b>{x.name}</b><small>{activos.has(x.id) ? "Tu plan" : x.recommended ? "Recomendado" : " "}</small></button>)}</div>
        <div className="q-dp"><b>{fmt(p.price)}</b><small>/mes + IVA · {fmt(Math.round(p.price * (1 + IVA)))} con IVA</small></div>
        {p.subtitle && <p>{p.subtitle}</p>}
      </div>
      <div className="q-sec"><h4>Qué incluye</h4><ul className="q-ck">{(p.features || []).map((f) => <li key={f} className={/todo lo del plan/i.test(f) ? "a" : ""}><Check />{f}</li>)}</ul></div>
      {todas.length > 0 && <div className="q-sec"><h4>Compara los planes</h4>
        <div className="q-cmp"><table><thead><tr><th />{lista.map((x) => <th key={x.id} className={x.id === p.id ? "on" : ""}>{x.name}</th>)}</tr></thead>
          <tbody>{todas.filter((f) => !/todo lo del plan/i.test(f)).map((f) => <tr key={f}><td>{f}</td>{lista.map((x, i) => { const tiene = /hasta \d+|ilimitad/i.test(f) ? (x.features || []).includes(f) : lista.slice(0, i + 1).some((y) => (y.features || []).includes(f)); return <td key={x.id} className={x.id === p.id ? "on" : ""}>{tiene ? <Check className="ok" /> : <span className="no">—</span>}</td>; })}</tr>)}</tbody></table></div>
      </div>}
      <div className="q-sec"><p className="q-hint" style={{ margin: 0 }}>Si subes, pagas solo la diferencia de los días que quedan del mes.</p></div>
    </Panel>
  );
}

function Modal({ title, children, footer, onClose }: { title: string; children: React.ReactNode; footer: React.ReactNode; onClose: () => void }) {
  return <div className="q-ov q-ovc" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className="q-mdl" role="dialog" aria-modal="true"><h3>{title}</h3><div className="q-mdb">{children}</div><div className="q-mdf">{footer}</div></div></div>;
}

function Cancelar({ fin, onClose, onOk }: { fin: string | null; onClose: () => void; onOk: (motivo: string | null) => void }) {
  const [m, setM] = useState<string | null>(null);
  return (
    <Modal title="¿Cancelar tu suscripción?" onClose={onClose} footer={<><Btn onClick={onClose}>Volver</Btn><Btn kind="danger" onClick={() => onOk(m)}>Sí, cancelar</Btn></>}>
      <p>Sigues con acceso hasta el <b>{fecha(fin)}</b>. Después se pausan tu tienda, tu carta y tus pedidos. <b>Tus datos quedan guardados</b> por si vuelves.</p>
      <p className="q-hint">¿Nos cuentas por qué? (opcional)</p>
      <div className="q-tgs">{CANCEL_MOTIVOS.map((x) => <button type="button" key={x} className={m === x ? "on" : ""} onClick={() => setM(m === x ? null : x)}>{x}</button>)}</div>
    </Modal>
  );
}

function Facturacion({ rid, initial, onOk }: { rid: string; initial: Record<string, string | null>; onOk: () => void }) {
  const [f, setF] = useState<Record<string, string>>(Object.fromEntries(Object.entries(initial || {}).map(([k, v]) => [k, v || ""])));
  const [saving, setSaving] = useState(false);
  const campos: [string, string, string][] = [["rut", "RUT", "76.123.456-7"], ["companyName", "Razón social", "Mi Restaurante SpA"], ["giro", "Giro", "Restaurante"], ["address", "Dirección", "Av. Providencia 1234"], ["city", "Ciudad", "Santiago"], ["email", "Correo para boletas", "pagos@mirestaurante.cl"]];
  return (
    <Box>
      <div className="q-in">
        <p className="q-hint" style={{ marginTop: 0 }}>Sin RUT emitimos boleta; con RUT y razón social, factura.</p>
        <div className="q-g2">{campos.map(([k, l, ph]) => <Field key={k} label={l}><input value={f[k] || ""} placeholder={ph} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>)}</div>
        <Btn kind="pri" disabled={saving} onClick={async () => { setSaving(true); const r = await fetch("/api/billing/billing-info", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, ...f }) }); setSaving(false); if (r.ok) onOk(); }}>{saving ? "Guardando…" : "Guardar"}</Btn>
      </div>
    </Box>
  );
}

function Styles() {
  return <style>{`
    .q-lnkb{background:none;border:0;padding:0;color:#B45309;font:inherit;font-weight:600;cursor:pointer;text-decoration:underline;text-underline-offset:2px}.q-lnkb.q-mute{color:var(--ink3);font-weight:500}
    .q-avs{display:flex;align-items:flex-start;gap:10px;padding:12px 14px;border-radius:12px;margin-bottom:14px;font-size:13.5px}.q-avs>span{flex:1}.q-avs button[aria-label]{background:none;border:0;cursor:pointer;color:inherit}.q-avs svg{width:16px;height:16px}
    .a-ok{background:#ECFDF3;color:#15803D}.a-pendiente{background:#FFF1D1;color:#92400E}.a-error{background:#FEF2F2;color:#B91C1C}
    .q-stc{display:flex;gap:18px;padding:18px;align-items:flex-start}.q-stc.t-warn{border-color:#FBD786}.q-stc.t-dn{border-color:#FCA5A5}
    .q-stl{flex:1;min-width:0}.q-stl h3{margin:8px 0 2px;font-size:17px}.q-stl p{margin:0;color:var(--ink2);font-size:13.5px}
    .q-fp{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px}.q-fp small{color:var(--ink3);font-size:12.5px}
    .q-str{text-align:right;flex:none}.q-str small{display:block;color:var(--ink3);font-size:12px}.q-str b{display:block;font-size:24px;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
    .q-tabs{display:flex;gap:4px;border-bottom:1px solid var(--line);margin:4px 0 14px;overflow-x:auto;scrollbar-width:none}
    .q .q-tabs button{padding:9px 12px;font:inherit;font-size:13.5px;font-weight:600;color:var(--ink3);background:none;border:0;border-bottom:2px solid transparent;white-space:nowrap;cursor:pointer}.q .q-tabs button.on{color:var(--ink);border-bottom-color:var(--amber)}
    .q-sg{display:grid;grid-template-columns:minmax(0,1fr) 320px;gap:16px;align-items:start}.q-stk{position:sticky;top:16px}.q-mob-only{display:none}
    .q-in{padding:0 18px 16px}
    .q-pcs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
    @media(min-width:1280px){.q-pcs{grid-template-columns:repeat(4,minmax(0,1fr))}}
    .q-pc{display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:12px 14px;border-radius:12px;background:#fff;box-shadow:inset 0 0 0 1px var(--pline);border:0;font:inherit;text-align:left;cursor:pointer;color:var(--ink)}
    .q-pc.on{box-shadow:inset 0 0 0 2px #FEAC01;background:var(--amber-tint2)}.q-pc b{font-size:14px}.q-pc b em{font-style:normal;font-size:11px;font-weight:700;color:#8A5A00;background:var(--amber-tint);padding:1px 7px;border-radius:999px;margin-left:6px}
    .q-pc span{font-weight:700;font-variant-numeric:tabular-nums}.q-pc span small{font-weight:500;color:var(--ink3)}.q .q-pc b em.q-tu{color:#15803D;background:#ECFDF3}
    .q-pd{font-size:12px;color:var(--ink3);line-height:1.4;margin-top:4px}
    .q .q-vd{margin-top:auto;padding:8px 0 0;background:none;border:0;font:inherit;font-size:12.5px;font-weight:700;color:var(--amber-ink);cursor:pointer}
    .q-bs{margin:-2px 0 12px;font-size:13px;color:var(--ink3)}.q-bsm{padding:0 18px;margin-bottom:4px}
    .q-mdd{color:var(--ink2)!important}
    .q-mr{display:flex;align-items:center;gap:12px;padding:10px 18px;border-top:1px solid #F3F1EC}.q-eb+.q-mr{border-top:0}
    .q-mi{width:34px;height:34px;border-radius:10px;background:#FAF9F7;display:grid;place-items:center;font-size:17px;flex:none}
    .q-use{margin-top:12px;padding:12px 14px;border-radius:12px;background:#FAF9F7;display:grid;grid-template-columns:1fr auto;gap:8px;font-size:13px;color:var(--ink2)}.q-use .q-ub{grid-column:1/-1}.q-ub{height:8px;border-radius:9px;background:#F3F1EC;overflow:hidden}.q-ub i{display:block;height:100%;background:#FEAC01}
    .q-res{padding-bottom:14px}.q-res.dirty{border-color:#FBD786}
    .q-rl,.q-rt{padding:0 18px}.q-rl>div,.q-rt>div{display:flex;justify-content:space-between;gap:10px;padding:5px 0;font-size:13.5px}.q-rl b,.q-rt b{font-variant-numeric:tabular-nums}
    .q-rt{border-top:1px solid var(--line);margin-top:6px;padding-top:6px}.q-rt span{color:var(--ink3)}.q-rtt span{color:var(--ink)!important;font-weight:700}.q-rtt b{font-size:17px}
    .q-rch{margin:10px 18px 0;padding:12px;border-radius:12px;background:var(--amber-tint2)}.q-rch p{margin:0 0 10px;font-size:13px}
    .q-seg-f{display:flex;align-items:center;gap:6px;margin:12px 18px 0;font-size:12px;color:#15803D}.q-seg-f svg{width:13px;height:13px;flex:none}
    .q-pg{display:flex;align-items:center;gap:12px;padding:12px 18px;border-top:1px solid #F3F1EC}.q-box>.q-pg:first-child{border-top:0}.q-pgm{font-variant-numeric:tabular-nums}.q-pgx{width:78px}
    .q-dp b{font-size:28px;letter-spacing:-.02em}.q-dp small{display:block;color:var(--ink3)}
    .q-psel{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:14px}.q-psel button{padding:9px;border-radius:10px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff;border:0;font:inherit;cursor:pointer}
    .q-psel button.on{box-shadow:inset 0 0 0 2px #FEAC01;background:var(--amber-tint2)}.q-psel small{display:block;font-size:11.5px;color:var(--ink3)}
    .q-ck{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:7px;font-size:13.5px}.q-ck li{display:flex;gap:8px;align-items:flex-start}.q-ck svg{width:16px;height:16px;color:#16a34a;flex:none;margin-top:1px}.q-ck li.a svg{color:#A86E00}
    .q-cmp{overflow-x:auto}.q-cmp table{width:100%;border-collapse:collapse;font-size:13px}.q-cmp th,.q-cmp td{padding:7px 8px;border-bottom:1px solid #F3F1EC;text-align:center}.q-cmp td:first-child{text-align:left}
    .q-cmp .on{background:var(--amber-tint2)}.q-cmp svg.ok{width:16px;height:16px;color:#16a34a}.q-cmp .no{color:#C9C5BD}
    .q-ovc{align-items:center;justify-content:center;padding:16px}.q-mdl{background:#fff;border-radius:16px;max-width:460px;width:100%;padding:20px;box-shadow:0 20px 60px rgba(23,22,15,.25)}
    .q-mdl h3{margin:0 0 8px;font-size:18px}.q-mdb p{font-size:14px;color:var(--ink2)}.q-mdf{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
    .q-tgs{display:flex;flex-wrap:wrap;gap:6px}.q-tgs button{padding:7px 12px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--pline);font-weight:600;font-size:13px;color:var(--ink2);background:#fff;border:0;font-family:inherit;cursor:pointer}
    .q-tgs button.on{background:var(--amber-tint);box-shadow:inset 0 0 0 1px #FBD786;color:#8A5A00}
    @media(max-width:900px){.q-sg{grid-template-columns:minmax(0,1fr)}.q-dsk-only{display:none}.q-mob-only{display:block}.q-pcs{grid-template-columns:minmax(0,1fr)}.q-stc{flex-direction:column}.q-str{text-align:left}}
  `}</style>;
}

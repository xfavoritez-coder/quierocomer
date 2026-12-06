"use client";
// Mi suscripción (diseño nuevo, 004 «Mi suscripción (prototipo v47)»).
// Datos: /api/billing/subscription-data. Cambios y pago: /api/billing/subscription-pay (Flow, prorrateo
// los hace el servidor). Cancelar: /api/billing/cancel. Pago automático: /api/billing/subscribe (activar,
// igual que Mi restaurante) y /api/billing/unsubscribe (desactivar). Pago de varias sucursales: /api/billing/group-pay.
// Las URL de retorno de Flow NO se tocan: vuelven a /panel/suscripcion?upgraded=ok, que aquí se muestra como aviso.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Lock, RefreshCw, X, FileText, Receipt, Building2, MapPin, Monitor, ShoppingBag, ShoppingCart } from "lucide-react";
import { useVistaSucursal } from "@/components/v2/vistaSucursal";
import SuscripcionTodas from "./SuscripcionTodas";
import { iconoMod } from "./iconos";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, Btn, Field, Pill, Toast, V2Styles, fmt } from "@/components/v2/ui";

import CargaQC from "@/components/v2/CargaQC";
type PlanItem = { id: string; name: string; price: number; features: string[]; categoryId?: string; recommended?: boolean; highlightedFeatures?: string[]; subtitle?: string; comingSoon?: boolean };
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
const CANCEL_MOTIVOS = ["Es muy caro", "No lo estoy usando", "Me cambio a otro sistema", "Cierro el local", "Otro"];

/** Con «Todas las sucursales» (o una marca) se pagan varias juntas; con una, su plan y su pago. */
export default function MiSuscripcionV2() {
  const vista = useVistaSucursal();
  return vista.tipo === "una" ? <UnaSucursal /> : <SuscripcionTodas ids={vista.ids} titulo={vista.tipo === "marca" ? `Todas · ${vista.marca}` : "Todas las sucursales"} />;
}

function UnaSucursal() {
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
  // Pago automático por módulos (sistema nuevo, /api/billing/autopago). "antiguo" = lo maneja el sistema anterior.
  const [ap, setAp] = useState<{ estado: "antiguo" | "activo" | "inactivo"; tarjeta: string | null; puede: boolean } | null>(null);
  const [apAviso, setApAviso] = useState<"ok" | "error" | null>(null);
  const [saving, setSaving] = useState(false);
  const [checkout, setCheckout] = useState(false);
  const [toast, setToastS] = useState<string | null>(null);
  const flash = (t: string) => { setToastS(t); setTimeout(() => setToastS(null), 2800); };

  const init = useCallback((d: SubData) => {
    const act = new Set(d.subscriptions.map((s) => s.itemId));
    setPos(d.catalog.plans.find((p) => (!p.categoryId || p.categoryId === "__plans") && act.has(p.id))?.id || null);
    setStore(d.catalog.plans.find((p) => p.categoryId === "tienda-online" && act.has(p.id))?.id || null);
    setMods(Object.fromEntries(d.catalog.addons.map((a) => [a.id, act.has(a.id)])));
    // Sin plan: dejamos marcado lo recomendado para que pueda activar en un toque (y cambiarlo abajo).
    const sinPlan = !d.subscriptions.length && !d.restaurant.billingExempt && !["GOLD", "PREMIUM"].includes(d.restaurant.plan) && !["ACTIVE", "TRIALING", "PAST_DUE"].includes(d.restaurant.subscriptionStatus);
    if (sinPlan) {
      const rp = d.catalog.plans.filter((p) => (!p.categoryId || p.categoryId === "__plans") && p.price > 0);
      const rt = d.catalog.plans.filter((p) => p.categoryId === "tienda-online" && p.price > 0);
      setPos((rp.find((p) => p.recommended) || rp[0])?.id || null);
      setStore((rt.find((p) => p.recommended) || rt[0])?.id || null);
    }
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
    // No auto-marcar un módulo "Próximamente" (marcado por el superadmin): aún no se puede contratar.
    if (tipo === "mod") { const x = d.catalog.addons.find((p) => p.id === id); if (x && !x.comingSoon) { setMods((m) => ({ ...m, [x.id]: true })); nombre = x.name; } }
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
    fetch(`/api/billing/autopago?restaurantId=${rid}`).then((r) => r.json()).then((d) => setAp(d.estado ? d : null)).catch(() => setAp(null));
  }, [rid, init, aplicarAgregar]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const s = new URLSearchParams(window.location.search);
    const p = s.get("pestana"); if (p === "pagos" || p === "facturacion") setPestS(p);
    // Regresos de Flow: ?upgraded=ok (pago de cambios) y ?status= (legacy) → ?pago=
    const pago = s.get("pago") || (s.get("upgraded") === "ok" ? "ok" : s.get("status") === "error" ? "error" : s.get("status") ? "pendiente" : null);
    if (pago === "ok" || pago === "pendiente" || pago === "error") setAviso(pago);
    const apv = s.get("autopago"); if (apv === "ok" || apv === "error") setApAviso(apv);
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
    flash(d.action === "trial" ? "¡Listo! Tu plan quedó activo" : "Cambios guardados. Se aplican desde tu próximo cobro");
    load();
  };

  // «Pagar ahora»: el mismo pago de siempre (/api/billing/subscription-pay).
  const pagarAhora = () => { if (dirty) setCheckout(true); else guardar(); };

  // Pago automático: el mismo registro de tarjeta en Flow que usa Mi restaurante (/api/billing/subscribe).
  const puedeAuto = !!r && ["GOLD", "PREMIUM", "SILVER"].includes(r.plan) && ["ACTIVE", "CANCELED"].includes(r.subscriptionStatus);
  const activarAuto = async () => {
    if (!rid || saving || !r) return;
    setSaving(true);
    try {
      const res = await fetch("/api/billing/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, plan: r.plan }) });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.url) { window.location.href = d.url; return; }
      flash(d.error || "No se pudo iniciar el registro de tarjeta");
    } catch { flash("Error de conexión"); }
    setSaving(false);
  };

  // Pago automático por módulos: registra la tarjeta en Flow; el cobro se hace antes de cada vencimiento.
  const activarAutoModulos = async () => {
    if (!rid || saving) return;
    setSaving(true);
    try {
      const res = await fetch("/api/billing/autopago", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid }) });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.url) { window.location.href = d.url; return; }
      flash(d.error || "No se pudo iniciar el registro de tarjeta");
    } catch { flash("Error de conexión"); }
    setSaving(false);
  };

  const statusCard = () => {
    if (!r) return null;
    const st = r.billingExempt ? "EXEMPT" : r.subscriptionStatus;
    const total = data!.billing.totalGross;
    const apNuevo = !r.hasAutoRenewal && ap?.estado === "activo";
    const auto = r.hasAutoRenewal || apNuevo;
    const legacy = !data!.subscriptions.length && ["GOLD", "PREMIUM"].includes(r.plan);
    const graciaFin = r.currentPeriodEnd ? new Date(+new Date(r.currentPeriodEnd) + GRACE_DAYS * 864e5).toISOString() : null;
    const cfg: Record<string, { pill: React.ReactNode; title: string; sub: string; tone?: string; btn?: string; act?: () => void; nota?: string }> = {
      EXEMPT: { pill: <Pill tone="ok">Sin costo</Pill>, title: "Tu cuenta no paga suscripción", sub: "Acuerdo especial con QuieroComer." },
      ACTIVE: { pill: <Pill tone="ok">Al día</Pill>, title: `Próximo cobro el ${fecha(r.currentPeriodEnd)}`, sub: legacy ? `Tienes un plan anterior (${r.plan === "PREMIUM" ? "Premium" : "Gold"}). Puedes pasarte al plan por módulos cuando quieras.` : auto ? "Se cobra solo con tu tarjeta cada mes." : "Te avisamos antes de cada cobro.", ...(!auto && total > 0 ? { btn: "Pagar por adelantado", act: pagarAhora, nota: "Suma 30 días a tu plan" } : {}) },
      TRIALING: { pill: <Pill tone="warn">Prueba gratis · {dias(r.trialEndsAt || r.currentPeriodEnd) === 1 ? "queda 1 día" : `quedan ${dias(r.trialEndsAt || r.currentPeriodEnd)} días`}</Pill>, title: "Estás en tu prueba gratis", sub: auto ? `Termina el ${fecha(r.trialEndsAt || r.currentPeriodEnd)}. Ese día se cobra solo con tu tarjeta.` : `Termina el ${fecha(r.trialEndsAt || r.currentPeriodEnd)}. Paga ahora para seguir sin cortes. Después puedes activar el pago automático.`, btn: "Pagar ahora", act: pagarAhora, nota: "Tu primer mes parte hoy" },
      PAST_DUE: { tone: "warn", pill: <Pill tone="warn">Pago pendiente</Pill>, title: auto ? "El cobro automático no pasó" : "Tu pago está pendiente", sub: `Tienes ${dias(graciaFin)} días para pagar antes de que se pausen tus canales.`, btn: "Pagar ahora", act: pagarAhora, nota: "Webpay, débito o crédito" },
      UNPAID: { tone: "dn", pill: <Pill tone="dn">Vencida</Pill>, title: "Tus canales están fuera de línea", sub: "Tu tienda, tu carta y tus pedidos están pausados. Tus datos están guardados.", btn: "Pagar y reactivar", act: pagarAhora, nota: "Se reactivan apenas se confirme el pago" },
      CANCELED: { pill: <Pill>Cancelada</Pill>, title: `Tienes acceso hasta el ${fecha(r.currentPeriodEnd)}`, sub: "Después se pausan tus canales. Tus datos quedan guardados.", btn: "Reactivar suscripción", act: pagarAhora },
      NONE: { pill: <Pill>Sin plan</Pill>, title: "Activa tu plan", sub: lineas.length ? `Te dejamos marcado lo más usado: ${lineas.map((l) => l.name).join(" · ")}. Puedes cambiarlo abajo.` : "Elige abajo tu punto de venta, tu tienda online o tus módulos.", ...(lineas.length ? { btn: "Activar y pagar", act: () => setCheckout(true), nota: "IVA incluido · se cobra el primer mes" } : {}) },
    };
    const c = cfg[st] || cfg.NONE;
    const monto = st === "NONE" ? net + iva : total;
    return (
      <div className={`q-box q-stc${c.tone ? " t-" + c.tone : ""}`}>
        <div className="q-stl">
          {c.pill}
          <h3>{c.title}</h3><p>{c.sub}</p>
          {st !== "EXEMPT" && st !== "NONE" && total > 0 && <div className="q-fp">
            {auto ? <><span className="q-pill q-pill-ok">✓ Pago automático activado</span><small>{apNuevo ? (ap?.tarjeta ? `${ap.tarjeta} · ` : "") : "Se cobra solo cada mes con tu tarjeta · "}<button type="button" className="q-lnkb" onClick={() => setDesactivar(true)}>Desactivar</button></small></>
              : st === "ACTIVE" && ap?.estado === "inactivo" && ap.puede && !legacy ? <><Btn onClick={activarAutoModulos} disabled={saving} className="q-auto"><RefreshCw />Activar pago automático</Btn><small>Registra tu tarjeta y se cobra solo cada mes, por el total de tu plan.</small></>
              : puedeAuto && ap?.estado !== "antiguo" ? <><Btn onClick={activarAuto} disabled={saving} className="q-auto"><RefreshCw />Activar pago automático</Btn><small>Registra tu tarjeta y se cobra solo cada mes.</small></>
              : <span className="q-pill q-pill-mute">Pago manual</span>}
          </div>}
        </div>
        {st !== "EXEMPT" && monto > 0 && <div className="q-str">
          <b>{fmt(monto)}<span> /mes</span></b>
          {c.btn && c.act && <Btn kind="pri" disabled={saving} onClick={c.act} className="q-stb">{saving ? "Procesando…" : c.btn}</Btn>}
          {c.nota && <small>{c.nota}</small>}
          <span className="q-segw"><Lock />Pago seguro con Webpay</span>
        </div>}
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

  // Carrito: lo que se agrega (+) y lo que se quita (−) respecto del plan que tiene hoy.
  const cambios = (() => {
    if (!data) return [] as { tipo: "add" | "rem"; name: string; price: number }[];
    const nom = (id: string) => {
      const p = data.catalog.plans.find((x) => x.id === id);
      if (p) return `${p.categoryId === "tienda-online" ? "Tienda online" : "Punto de venta"} · ${p.name}`;
      return data.catalog.addons.find((x) => x.id === id)?.name || id;
    };
    const pr = (id: string) => [...data.catalog.plans, ...data.catalog.addons].find((x) => x.id === id)?.price || 0;
    const out: { tipo: "add" | "rem"; name: string; price: number }[] = [];
    selIds.forEach((id) => { if (!actIds.has(id) && pr(id) > 0) out.push({ tipo: "add", name: nom(id), price: pr(id) }); });
    actIds.forEach((id) => { if (!selIds.has(id) && pr(id) > 0) out.push({ tipo: "rem", name: nom(id), price: pr(id) }); });
    return out;
  })();
  const descartar = () => { agregarRef.current = null; if (data) init(data); };
  const confirmar = async () => { await guardar(); setCheckout(false); };
  const difBruto = Math.round((net - actualNet) * (1 + IVA));
  const carrito = dirty && cambios.length > 0 && (
    <div className="q-cart" role="region" aria-label="Cambios en tu plan">
      <span className="q-cico" aria-hidden><ShoppingCart /><i>{cambios.length}</i></span>
      <div className="q-ctot"><b>{fmt(net + iva)}<span> /mes</span></b><button type="button" className="q-lnkb" onClick={() => setCheckout(true)}>Ver {cambios.length} {cambios.length === 1 ? "cambio" : "cambios"}</button></div>
      <div className="q-chips">{cambios.map((x) => <span key={x.tipo + x.name} className={`q-chip ${x.tipo}`}>{x.tipo === "add" ? "+" : "−"} {x.name}</span>)}</div>
      <Btn onClick={descartar} className="q-cdesc">Descartar</Btn>
      <Btn kind="pri" className="q-cpay" onClick={() => setCheckout(true)}>Revisar y pagar</Btn>
    </div>
  );
  const resumenCheckout = checkout && data && (
    <DetModal onClose={() => setCheckout(false)} ico={<Lock />} eb={r?.name || "Tu plan"} title={actualNet === 0 ? "Activa tu plan" : "Revisa tus cambios"}
      footer={<><Btn onClick={() => setCheckout(false)}>Seguir eligiendo</Btn><Btn kind="pri" disabled={saving || !lineas.length} onClick={confirmar}>{saving ? "Procesando…" : sube ? `Pagar ${fmt(hoyPagas)}` : "Guardar cambios"}</Btn></>}>
      {cambios.length > 0 && <div className="q-co">{cambios.map((x) => <div key={x.tipo + x.name} className={x.tipo}><span>{x.name}</span><b>{x.tipo === "rem" ? "−" : ""}{fmt(x.price)}</b></div>)}</div>}
      <div className="q-co">
        <div><span>Total neto al mes</span><b>{fmt(net)}</b></div>
        <div><span>IVA 19%</span><b>{fmt(iva)}</b></div>
        <div className="t"><span>Total al mes</span><b>{fmt(net + iva)}</b></div>
      </div>
      <div className="q-hoy">
        {sube ? (actualNet === 0
          ? <><span>Hoy pagas</span><b>{fmt(hoyPagas)}</b><small>Tu primer mes. El próximo cobro es en 30 días.</small></>
          : <><span>Hoy pagas</span><b>{fmt(hoyPagas)}</b><small>La diferencia por los {Math.min(30, quedan)} días que quedan de este mes.</small></>)
          : <><span>Hoy pagas</span><b>$0</b><small>El cambio se aplica desde tu próximo cobro.</small></>}
      </div>
      <p className="qd-nota" style={{ display: "flex", alignItems: "center", gap: 6 }}><Lock style={{ width: 13, height: 13 }} />Pago con Webpay: tus datos de tarjeta nunca pasan por QuieroComer.</p>
    </DetModal>
  );

  const usados = r?.ordersThisMonth || 0;
  const limite = store === "tienda-alto" ? null : store === "tienda-crecer" ? 500 : store === "tienda-pequeno" ? 100 : null;

  return (
    <div className="q"><V2Styles /><Styles />
      <div className="q-hd"><div><h1>Mi suscripción</h1><p className="q-lead">Tu plan, tus pagos y tus datos de facturación.</p></div></div>
      {apAviso && <div className={`q-avs a-${apAviso}`}>
        <span>{apAviso === "ok" ? <><b>¡Pago automático activado!</b> Tu tarjeta quedó registrada. Desde ahora el mes se cobra solo, uno o dos días antes de cada vencimiento.</> : <><b>No se pudo registrar la tarjeta.</b> No te cobramos nada. <button type="button" className="q-lnkb" onClick={activarAutoModulos}>Intentar de nuevo</button></>}</span>
        <button type="button" aria-label="Cerrar aviso" onClick={() => { setApAviso(null); const u = new URL(window.location.href); u.searchParams.delete("autopago"); window.history.replaceState(null, "", u.pathname + u.search); }}><X /></button>
      </div>}
      {aviso && <div className={`q-avs a-${aviso}`}>
        <span>{aviso === "ok" ? <><b>¡Pago recibido! Tu plan quedó activo.</b> La boleta te llega al correo.</> : aviso === "pendiente" ? <><b>Tu pago está en revisión.</b> Te avisamos apenas se confirme. No pagues de nuevo.</> : <><b>El pago no se completó.</b> No te cobramos nada. <button type="button" className="q-lnkb" onClick={pagarAhora}>Intentar de nuevo</button></>}</span>
        <button type="button" aria-label="Cerrar aviso" onClick={() => setAviso(null)}><X /></button>
      </div>}
      {err ? <Box><p className="q-note" style={{ margin: 18 }}>No pudimos cargar tu suscripción. <button type="button" className="q-lnkb" onClick={load}>Reintentar</button></p></Box> : !data ? <CargaQC enPagina /> : (<>
        {statusCard()}
        <nav className="q-tabs">
          {([["plan", "Tu plan"], ["pagos", "Pagos y boletas"], ["facturacion", "Datos de facturación"]] as [Pestana, string][]).map(([k, l]) => <button type="button" key={k} className={pest === k ? "on" : ""} onClick={() => setPest(k)}>{l}</button>)}
        </nav>
        {pest === "plan" && <div>
          <div style={{ minWidth: 0 }}>
            <Box title="Punto de venta"><div className="q-in"><p className="q-bs">Las ventas y la operación de tu local.</p>{planCards(posPlans, pos, setPos, "pos", "Sin POS")}</div></Box>
            <Box title="Tienda online"><div className="q-in"><p className="q-bs">Pedidos de delivery y retiro desde tu propia tienda.</p>{planCards(storePlans, store, setStore, "tienda", "Sin tienda")}
              {limite && <div className="q-use"><span>Pedidos este mes</span><b>{usados} de {limite}</b><span className="q-ub"><i style={{ width: `${Math.min(100, (usados / limite) * 100)}%` }} /></span></div>}</div></Box>
            <Box title="Módulos"><p className="q-bs q-bsm">Súmalos a tu plan o quítalos cuando quieras.</p><div className="q-mg">
              {addons.map((a) => {
                const soon = a.comingSoon === true && !actIds.has(a.id); // "Próximamente" salvo que ya lo tenga activo
                return (
                <div key={a.id} className={`q-mr${mods[a.id] ? " on" : ""}`}>
                  <span className="q-mi">{iconoMod(a)}</span>
                  <span className="q-row-t"><b>{a.name}</b>{(a.subtitle || a.features?.length > 0) && <small className="q-mdd">{a.subtitle || a.features.slice(0, 2).join(" · ")}</small>}<small>{fmt(a.price)} /mes + IVA · <button type="button" className="q-lnkb" onClick={() => abrirDet({ tipo: "mod", id: a.id })}>Ver detalle</button></small></span>
                  {soon
                    ? <span className="q-soon-tag">Próximamente</span>
                    : <button type="button" role="switch" aria-checked={!!mods[a.id]} aria-label={a.name} className={`q-swb${mods[a.id] ? " on" : ""}`} onClick={() => setMods({ ...mods, [a.id]: !mods[a.id] })} />}
                </div>
                );
              })}
            </div></Box>
            <p className="q-note">¿Necesitas algo distinto? <a className="q-lnkb" href="/panel/ayuda">Escríbenos</a>.</p>
            {r?.subscriptionStatus !== "CANCELED" && actualNet > 0 && <p className="q-note"><button type="button" className="q-lnkb q-mute" onClick={() => setCancelar(true)}>Cancelar suscripción</button></p>}
          </div>
          {carrito}
        </div>}
        {pest === "pagos" && <>
          <Box>
            {!data.payments.length && !data.invoices.length ? <p className="q-note" style={{ margin: 18 }}>Aún no hay pagos.</p> : <>
              {data.payments.map((p) => {
                const inv = data.invoices.find((i) => Math.abs(+new Date(i.date) - +new Date(p.date)) < 3 * 864e5);
                const met = /flow/i.test(p.method) ? (r?.hasAutoRenewal ? "Pago online · automático" : "Pago online") : /transf/i.test(p.method) ? "Transferencia" : p.method;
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
      {resumenCheckout}
      {cancelar && r && <Cancelar fin={r.currentPeriodEnd} onClose={() => setCancelar(false)} onOk={async (motivo) => {
        const res = await fetch("/api/billing/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, motivo }) });
        setCancelar(false); if (res.ok) { flash("Suscripción cancelada"); load(); } else flash("No se pudo cancelar");
      }} />}
      {desactivar && <Modal title="¿Desactivar el pago automático?" onClose={() => setDesactivar(false)}
        footer={<><Btn onClick={() => setDesactivar(false)}>Volver</Btn><Btn kind="pri" onClick={async () => { const nuevo = !r?.hasAutoRenewal && ap?.estado === "activo"; const res = nuevo ? await fetch("/api/billing/autopago", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid }) }) : await fetch("/api/billing/unsubscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid }) }); setDesactivar(false); if (res.ok) { flash("Pago automático desactivado"); load(); } else flash("No se pudo desactivar"); }}>Sí, desactivar</Btn></>}>
        <p>Desde el próximo mes te enviaremos el link de pago online. Si no pagas a tiempo, tus canales se pausan después de {GRACE_DAYS} días.</p>
      </Modal>}
      <Toast text={toast} />
    </div>
  );
}

function DetModal({ onClose, ico, eb, title, tag, children, footer }: { onClose: () => void; ico: React.ReactNode; eb: string; title: React.ReactNode; tag?: React.ReactNode; children: React.ReactNode; footer: React.ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    window.addEventListener("keydown", h);
    return () => { window.removeEventListener("keydown", h); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="qd-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="qd" role="dialog" aria-modal="true">
        <div className="qd-h">
          <span className="qd-ico">{ico}</span>
          <div className="qd-ht"><small>{eb}</small><h3>{title}{tag}</h3></div>
          <button type="button" className="qd-x" onClick={onClose} aria-label="Cerrar"><X /></button>
        </div>
        <div className="qd-b">{children}</div>
        <div className="qd-f">{footer}</div>
      </div>
    </div>
  );
}

const Precio = ({ price }: { price: number }) => (
  <div className="qd-pr"><b>{fmt(price)}</b><span>/mes + IVA</span><small>{fmt(Math.round(price * (1 + IVA)))} con IVA incluido</small></div>
);

function Detalle({ det, data, activos, sel, onClose, onElegir }: { det: { tipo: "pos" | "tienda" | "mod"; id: string }; data: SubData; activos: Set<string>; sel: { pos: string | null; store: string | null; mods: Record<string, boolean> }; onClose: () => void; onElegir: (tipo: "pos" | "tienda" | "mod", id: string) => void }) {
  const [ver, setVer] = useState(det.id);
  if (det.tipo === "mod") {
    const a = data.catalog.addons.find((x) => x.id === det.id);
    if (!a) return null;
    const on = !!sel.mods[a.id];
    return (
      <DetModal onClose={onClose} ico={iconoMod(a)} eb="Módulo" title={a.name}
        tag={activos.has(a.id) ? <em className="qd-tag ok">En tu plan</em> : undefined}
        footer={<><Btn onClick={onClose}>Cerrar</Btn><Btn kind={on ? "ghost" : "pri"} onClick={() => onElegir("mod", a.id)}>{on ? "Quitar de mi plan" : "Agregar a mi plan"}</Btn></>}>
        <div className="qd-hero">
          <Precio price={a.price} />
          {a.subtitle && <p className="qd-sub">{a.subtitle}</p>}
        </div>
        {a.features?.length > 0 && <div className="qd-sec"><h4>Qué incluye</h4><ul className="qd-ck">{a.features.map((f) => <li key={f}><span><Check /></span>{f}</li>)}</ul></div>}
        <p className="qd-nota">Puedes quitarlo cuando quieras: se deja de cobrar desde el próximo mes.</p>
      </DetModal>
    );
  }
  const lista = data.catalog.plans.filter((p) => (det.tipo === "pos" ? !p.categoryId || p.categoryId === "__plans" : p.categoryId === "tienda-online") && p.price > 0);
  const p = lista.find((x) => x.id === ver) || lista[0];
  if (!p) return null;
  const actual = (det.tipo === "pos" ? sel.pos : sel.store) === p.id;
  const todas = [...new Set(lista.flatMap((x) => x.features || []))].filter((f) => !/todo lo del plan/i.test(f));
  return (
    <DetModal onClose={onClose} ico={det.tipo === "pos" ? <Monitor /> : <ShoppingBag />} eb={det.tipo === "pos" ? "Plan del punto de venta" : "Plan de la tienda online"} title={p.name}
      tag={activos.has(p.id) ? <em className="qd-tag ok">Tu plan</em> : p.recommended ? <em className="qd-tag">Recomendado</em> : undefined}
      footer={<><Btn onClick={onClose}>Cerrar</Btn><Btn kind="pri" disabled={actual} onClick={() => onElegir(det.tipo, p.id)}>{actual ? "Es tu plan elegido" : `Elegir ${p.name}`}</Btn></>}>
      {lista.length > 1 && <div className="qd-tabs" role="tablist">{lista.map((x) => <button type="button" role="tab" aria-selected={x.id === p.id} key={x.id} className={x.id === p.id ? "on" : ""} onClick={() => setVer(x.id)}>{x.name}<small>{fmt(x.price)}</small></button>)}</div>}
      <div className="qd-hero">
        <Precio price={p.price} />
        {p.subtitle && <p className="qd-sub">{p.subtitle}</p>}
      </div>
      {(p.features || []).length > 0 && <div className="qd-sec"><h4>Qué incluye</h4><ul className="qd-ck">{(p.features || []).map((f) => <li key={f} className={/todo lo del plan/i.test(f) ? "a" : ""}><span><Check /></span>{f}</li>)}</ul></div>}
      {todas.length > 0 && lista.length > 1 && <div className="qd-sec"><h4>Compara los planes</h4>
        <div className="qd-cmp"><table><thead><tr><th />{lista.map((x) => <th key={x.id} className={x.id === p.id ? "on" : ""}>{x.name}</th>)}</tr></thead>
          <tbody>{todas.map((f) => <tr key={f}><td>{f}</td>{lista.map((x, i) => { const tiene = /hasta \d+|ilimitad/i.test(f) ? (x.features || []).includes(f) : lista.slice(0, i + 1).some((y) => (y.features || []).includes(f)); return <td key={x.id} className={x.id === p.id ? "on" : ""}>{tiene ? <Check className="ok" /> : <span className="no">—</span>}</td>; })}</tr>)}</tbody></table></div>
      </div>}
      <p className="qd-nota">Si subes de plan, hoy pagas solo la diferencia de los días que quedan del mes.</p>
    </DetModal>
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
  const ini = useMemo(() => Object.fromEntries(Object.entries(initial || {}).map(([k, v]) => [k, v || ""])) as Record<string, string>, [initial]);
  const [f, setF] = useState<Record<string, string>>(ini);
  const [base, setBase] = useState<Record<string, string>>(ini);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(false);
  const cambio = ["rut", "companyName", "giro", "address", "city", "email"].some((k) => (f[k] || "") !== (base[k] || ""));
  const factura = !!(f.rut?.trim() && f.companyName?.trim());
  const campo = (k: string, l: string, ph: string, extra?: { type?: string; full?: boolean; hint?: string }) => (
    <div className={`qf-c${extra?.full ? " full" : ""}`}><Field label={l} hint={extra?.hint}><input type={extra?.type || "text"} value={f[k] || ""} placeholder={ph} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field></div>
  );
  const guardar = async () => {
    setSaving(true); setErr(false);
    const r = await fetch("/api/billing/billing-info", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, ...f }) }).catch(() => null);
    setSaving(false);
    if (r?.ok) { setBase(f); onOk(); } else setErr(true);
  };
  return (
    <div className="qf">
      <Box className="qf-box">
        <div className="qf-top">
          <span className="qf-ti"><Receipt /></span>
          <div><h3>Datos de facturación</h3><p>Con estos datos emitimos el documento de cada pago.</p></div>
          <span className={`qf-doc${factura ? " on" : ""}`}><FileText />{factura ? "Te emitimos factura" : "Te emitimos boleta"}</span>
        </div>
        <div className="qf-sec">
          <div className="qf-st"><Building2 /><b>Empresa</b><small>Opcional · completa RUT y razón social si necesitas factura</small></div>
          <div className="qf-g">{campo("rut", "RUT", "76.123.456-7")}{campo("companyName", "Razón social", "Mi Restaurante SpA")}{campo("giro", "Giro", "Restaurante", { full: true })}</div>
        </div>
        <div className="qf-sec">
          <div className="qf-st"><MapPin /><b>Dirección y contacto</b></div>
          <div className="qf-g">{campo("address", "Dirección", "Av. Providencia 1234")}{campo("city", "Ciudad", "Santiago")}{campo("email", "Correo para boletas y facturas", "pagos@mirestaurante.cl", { type: "email", full: true, hint: "Ahí te llega el documento de cada pago." })}</div>
        </div>
        <div className="qf-f">
          {err ? <span className="qf-err">No se pudo guardar. Inténtalo de nuevo.</span> : <span className="qf-st2">{cambio ? "Tienes cambios sin guardar" : "Todo guardado"}</span>}
          {cambio && <Btn onClick={() => { setF(base); setErr(false); }}>Descartar</Btn>}
          <Btn kind="pri" disabled={saving || !cambio} onClick={guardar}>{saving ? "Guardando…" : "Guardar datos"}</Btn>
        </div>
      </Box>
    </div>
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
    .q-mg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:0 18px 18px}
    .q-mr{display:flex;align-items:center;gap:12px;padding:12px;border-radius:12px;box-shadow:inset 0 0 0 1px var(--line);transition:box-shadow .15s}.q-mr.on{box-shadow:inset 0 0 0 1.5px #FEAC01}
    .q-mi{width:38px;height:38px;border-radius:10px;background:#F5F4F1;color:#78716C;display:grid;place-items:center;flex:none}.q-mi svg{width:19px;height:19px;stroke-width:1.8}.q-mr.on .q-mi{background:var(--amber-tint);color:#A86E00}
    .q-str{display:flex;flex-direction:column;align-items:flex-end;gap:8px;text-align:right;flex:none}.q-str>b{font-size:28px;letter-spacing:-.02em;line-height:1;font-variant-numeric:tabular-nums;white-space:nowrap}.q-str>b span{font-size:14px;font-weight:500;color:var(--ink3)}.q-str small{color:var(--ink3);font-size:12.5px}
    .q-stb{padding:11px 20px!important;font-size:14.5px!important}
    .q-auto{padding:7px 12px!important;font-size:13px!important}.q-auto svg{width:14px;height:14px}
    .q-segw{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--ink3)}.q-segw svg{width:13px;height:13px}
    .q-cart{position:sticky;bottom:-32px;z-index:20;margin:16px 0 -32px;display:flex;align-items:center;gap:14px;padding:10px 12px 10px 14px;border-radius:18px;background:#FEAC01;color:#3B2400;box-shadow:0 14px 32px -12px rgba(180,110,0,.55),0 2px 6px rgba(120,80,0,.12);animation:qdu .2s cubic-bezier(.2,.9,.3,1)}
    .q-cico{position:relative;flex:none;display:grid;place-items:center;width:42px;height:42px;border-radius:12px;background:rgba(255,255,255,.3);color:#3B2400}.q-cico svg{width:21px;height:21px}
    .q-cico i{position:absolute;top:-6px;right:-6px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:#fff;color:#B45309;font-size:11.5px;font-weight:800;line-height:20px;font-style:normal;text-align:center;box-shadow:0 0 0 2px #FEAC01}
    .q-chips{flex:1;min-width:0;display:flex;gap:6px;overflow-x:auto;scrollbar-width:none}
    .q-chip{flex:none;font-size:12.5px;font-weight:600;padding:5px 10px;border-radius:999px;white-space:nowrap;background:rgba(255,255,255,.88)}.q-chip.add{color:#15803D}.q-chip.rem{color:#92400E}
    .q-ctot{white-space:nowrap;line-height:1.25}.q-ctot b{display:block;font-size:17px;font-weight:800;font-variant-numeric:tabular-nums}.q-ctot b span{font-size:12.5px;font-weight:600;opacity:.75}.q .q-ctot .q-lnkb{font-size:12.5px;font-weight:700;color:#3B2400;text-decoration:underline;text-underline-offset:2px}
    .q .q-cart .q-cpay{background:#fff!important;color:#92400E!important;box-shadow:none;border:0}.q .q-cart .q-cpay:hover{background:#FFF8E6!important}
    .q .q-cart .q-cdesc{background:rgba(255,255,255,.22)!important;color:#3B2400!important;border:0;box-shadow:none}.q .q-cart .q-cdesc:hover{background:rgba(255,255,255,.38)!important}
    .q-co{border-top:1px dashed var(--line);padding:10px 0}.q-co>div{display:flex;justify-content:space-between;gap:12px;font-size:14px;padding:3px 0}.q-co b{font-variant-numeric:tabular-nums;white-space:nowrap;font-weight:600}
    .q-co .add span::before{content:"+ ";color:#15803D;font-weight:700}.q-co .rem{color:var(--ink3)}.q-co .rem span{text-decoration:line-through}.q-co .t{font-weight:700}.q-co .t b{font-weight:700}
    .q-hoy{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:2px 12px;border-top:1px solid var(--line);padding:12px 0 14px;font-weight:700;font-size:17px}.q-hoy b{font-size:22px;font-variant-numeric:tabular-nums}.q-hoy small{flex-basis:100%;font-weight:500;font-size:12.5px;color:var(--ink3)}
    .qd-ico svg{width:22px;height:22px;color:#A86E00;stroke-width:1.8}
    @media(max-width:900px){.q-cart{bottom:-28px;margin:14px 0 -28px}}
    @media(max-width:700px){.q-mg{grid-template-columns:minmax(0,1fr)}.q-cart{gap:12px;padding:9px 9px 9px 12px;border-radius:16px}.q-chips{display:none}.q-ctot{flex:1}.q-cdesc{display:none}}
    .q-soon-tag{flex:none;font-size:11px;font-weight:800;letter-spacing:.3px;text-transform:uppercase;color:#6B4600;background:var(--amber-tint2);border:1px solid var(--amber);border-radius:50px;padding:4px 11px;white-space:nowrap}
    .q-use{margin-top:12px;padding:12px 14px;border-radius:12px;background:#FAF9F7;display:grid;grid-template-columns:1fr auto;gap:8px;font-size:13px;color:var(--ink2)}.q-use .q-ub{grid-column:1/-1}.q-ub{height:8px;border-radius:9px;background:#F3F1EC;overflow:hidden}.q-ub i{display:block;height:100%;background:#FEAC01}
    .q-res{padding-bottom:14px}.q-res.dirty{border-color:#FBD786}
    .q-rl,.q-rt{padding:0 18px}.q-rl>div,.q-rt>div{display:flex;justify-content:space-between;gap:10px;padding:5px 0;font-size:13.5px}.q-rl b,.q-rt b{font-variant-numeric:tabular-nums}
    .q-rt{border-top:1px solid var(--line);margin-top:6px;padding-top:6px}.q-rt span{color:var(--ink3)}.q-rtt span{color:var(--ink)!important;font-weight:700}.q-rtt b{font-size:17px}
    .q-rch{margin:10px 18px 0;padding:12px;border-radius:12px;background:var(--amber-tint2)}.q-rch p{margin:0 0 10px;font-size:13px}
    .q-sello{display:flex;align-items:center;gap:10px;margin:14px 18px 0;padding:10px 12px;border-radius:12px;background:#FAF9F7;box-shadow:inset 0 0 0 1px var(--line)}
    .q-sello-i{width:30px;height:30px;border-radius:9px;background:#57534E;color:#fff;display:grid;place-items:center;flex:none}.q-sello-i svg{width:15px;height:15px}
    .q-sello b{display:block;font-size:12.5px;color:var(--ink);line-height:1.3}.q-sello small{display:block;font-size:11.5px;color:var(--ink3);line-height:1.35;margin-top:1px}
    .qd-ov{position:fixed;inset:0;z-index:1300;background:rgba(41,37,36,.42);backdrop-filter:blur(2px);display:flex;align-items:center;justify-content:center;padding:24px;animation:qdf .15s ease}
    .qd{background:#fff;border-radius:20px;width:100%;max-width:620px;max-height:min(88vh,760px);display:flex;flex-direction:column;box-shadow:0 30px 80px rgba(41,37,36,.28);overflow:hidden;animation:qdu .2s cubic-bezier(.2,.9,.3,1)}
    @keyframes qdf{from{opacity:0}}@keyframes qdu{from{opacity:0;transform:translateY(12px) scale(.98)}}
    .qd-h{display:flex;align-items:center;gap:14px;padding:20px 20px 16px;background:linear-gradient(180deg,#FFF7E6,#fff)}
    .qd-ico{width:48px;height:48px;border-radius:14px;background:#fff;box-shadow:0 0 0 1px #F6E3B8,0 4px 12px rgba(254,172,1,.18);display:grid;place-items:center;flex:none}.qd-emo{font-size:24px;line-height:1}
    .qd-ht{flex:1;min-width:0}.qd-ht small{display:block;font:600 11px var(--mono);letter-spacing:.08em;text-transform:uppercase;color:#A86E00}
    .qd-ht h3{margin:3px 0 0;font-size:21px;letter-spacing:-.02em;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .qd-tag{font-style:normal;font-size:11.5px;font-weight:700;letter-spacing:0;color:#8A5A00;background:var(--amber-tint);padding:2px 9px;border-radius:999px}.qd-tag.ok{color:#15803D;background:#ECFDF3}
    .qd-x{width:34px;height:34px;border-radius:10px;border:0;background:rgba(87,83,78,.06);color:var(--ink2);display:grid;place-items:center;cursor:pointer;flex:none;align-self:flex-start}.qd-x:hover{background:rgba(87,83,78,.12)}.qd-x svg{width:17px;height:17px}
    .qd-b{padding:4px 20px 18px;overflow-y:auto;flex:1}
    .qd-tabs{display:flex;gap:6px;padding:4px;border-radius:12px;background:#F5F4F1;margin:0 0 16px;overflow-x:auto;scrollbar-width:none}
    .qd-tabs button{flex:1;min-width:max-content;padding:8px 12px;border:0;border-radius:9px;background:none;font:inherit;font-size:13px;font-weight:700;color:var(--ink2);cursor:pointer;text-align:center}
    .qd-tabs button small{display:block;font-weight:500;font-size:11.5px;color:var(--ink3);font-variant-numeric:tabular-nums}
    .qd-tabs button.on{background:#fff;color:var(--ink);box-shadow:0 1px 3px rgba(41,37,36,.12),0 0 0 1px #FBD786}
    .qd-hero{padding:16px;border-radius:14px;background:#FAF9F7;margin-bottom:18px}
    .qd-pr{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 6px}.qd-pr b{font-size:32px;letter-spacing:-.03em;font-variant-numeric:tabular-nums}.qd-pr span{color:var(--ink3);font-size:14px;font-weight:600}.qd-pr small{flex-basis:100%;color:var(--ink3);font-size:12.5px}
    .qd-sub{margin:10px 0 0;font-size:14px;color:var(--ink2);line-height:1.5}
    .qd-sec{margin-bottom:18px}.qd-sec h4{margin:0 0 10px;font-size:13px;font-weight:700;color:var(--ink)}
    .qd-ck{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:9px 16px}.qd-ck li{display:flex;gap:9px;align-items:flex-start;font-size:13.5px;line-height:1.4;color:var(--ink2)}
    .qd-ck li>span{width:20px;height:20px;border-radius:999px;background:var(--amber-tint);color:#A86E00;display:grid;place-items:center;flex:none}.qd-ck li>span svg{width:12px;height:12px;stroke-width:3}
    .qd-ck li.a{grid-column:1/-1;font-weight:700;color:var(--ink)}.qd-ck li.a>span{background:#FEAC01;color:#fff}
    .qd-cmp{overflow-x:auto;border-radius:12px;box-shadow:inset 0 0 0 1px var(--line)}.qd-cmp table{width:100%;border-collapse:collapse;font-size:12.5px}
    .qd-cmp th,.qd-cmp td{padding:8px 10px;border-bottom:1px solid #F3F1EC;text-align:center}.qd-cmp tr:last-child td{border-bottom:0}.qd-cmp th{font-size:12px;color:var(--ink2);background:#FAF9F7}.qd-cmp td:first-child,.qd-cmp th:first-child{text-align:left;color:var(--ink2)}
    .qd-cmp .on{background:#FFF7E6;color:var(--ink)}.qd-cmp svg.ok{width:15px;height:15px;color:#A86E00;stroke-width:3}.qd-cmp .no{color:#D6D3CD}
    .qd-nota{margin:0;font-size:12.5px;color:var(--ink3)}
    .qd-f{display:flex;justify-content:flex-end;gap:8px;padding:14px 20px;border-top:1px solid var(--line);background:#fff}
    @media(max-width:640px){.qd-ov{align-items:flex-end;padding:0}.qd{max-width:none;max-height:92vh;border-radius:20px 20px 0 0;animation:qdm .22s cubic-bezier(.2,.9,.3,1)}@keyframes qdm{from{transform:translateY(40px);opacity:.6}}.qd-ck{grid-template-columns:1fr}.qd-f>*{flex:1;justify-content:center}.qd-pr b{font-size:28px}}
    .qf-box{padding:0;overflow:hidden}
    .qf-top{display:flex;align-items:center;gap:14px;padding:18px 20px;border-bottom:1px solid var(--line)}
    .qf-ti{width:40px;height:40px;border-radius:12px;background:var(--amber-tint);color:#A86E00;display:grid;place-items:center;flex:none}.qf-ti svg{width:19px;height:19px}
    .qf-top>div{flex:1;min-width:0}.qf-top h3{margin:0;font-size:16px}.qf-top p{margin:2px 0 0;font-size:13px;color:var(--ink3)}
    .qf-doc{display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:999px;background:#F5F4F1;color:var(--ink2);font-size:12.5px;font-weight:700;white-space:nowrap}.qf-doc svg{width:14px;height:14px}.qf-doc.on{background:#FEAC01;color:#fff}
    .qf-sec{padding:18px 20px 6px}.qf-sec+.qf-sec{border-top:1px solid #F3F1EC}
    .qf-st{display:flex;align-items:center;gap:8px;margin-bottom:14px;flex-wrap:wrap}.qf-st svg{width:16px;height:16px;color:var(--ink3)}.qf-st b{font-size:14px}.qf-st small{font-size:12.5px;color:var(--ink3)}
    .qf-g{display:grid;grid-template-columns:1fr 1fr;gap:0 16px}.qf-c.full{grid-column:1/-1}
    .qf .q-f{margin-bottom:14px}.qf .q-f label{font-size:12.5px;color:var(--ink2);margin-bottom:5px}.qf .q-f input{height:42px;padding:0 12px;font-size:14px;border-radius:10px}.qf .q-f input::placeholder{color:#B8B3AA}.qf .q-f .q-hint{display:block;margin-top:5px;font-size:12px;color:var(--ink3)}
    .qf-f{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:14px 20px;border-top:1px solid var(--line);background:#FAF9F7}.qf-st2{margin-right:auto;font-size:12.5px;color:var(--ink3)}.qf-err{margin-right:auto;font-size:12.5px;color:#B91C1C;font-weight:600}
    @media(max-width:640px){.qf-top{flex-wrap:wrap}.qf-doc{order:3}.qf-g{grid-template-columns:1fr}.qf-f{flex-wrap:wrap}.qf-st2,.qf-err{flex-basis:100%}}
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
    @media(max-width:900px){.q-sg{grid-template-columns:minmax(0,1fr)}.q-dsk-only{display:none}.q-mob-only{display:block}.q-pcs{grid-template-columns:minmax(0,1fr)}.q-stc{flex-direction:column;align-items:stretch}.q-str{text-align:left;align-items:stretch}.q-str>b{font-size:26px}}
  `}</style>;
}

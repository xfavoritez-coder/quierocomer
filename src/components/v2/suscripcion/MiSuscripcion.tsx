"use client";
// Mi suscripción (diseño nuevo, 004 «Mi suscripción (prototipo v47)»).
// Datos: /api/billing/subscription-data. Pestaña «Tu plan»: vitrina con planes por producto, módulos, combos y
// pago anual (VitrinaPlan); cambios y pago: /api/billing/plan/pagar (Flow, el servidor calcula el monto). Cancelar: /api/billing/cancel. Pago automático: /api/billing/subscribe (activar,
// igual que Mi restaurante) y /api/billing/unsubscribe (desactivar). Pago de varias sucursales: /api/billing/group-pay.
// Las URL de retorno de Flow NO se tocan: vuelven a /panel/suscripcion?upgraded=ok, que aquí se muestra como aviso.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, CreditCard, Gift, Lock, RefreshCw, Tag, X, FileText, Receipt, Building2, MapPin, CircleX } from "lucide-react";
import { guardarVista } from "@/components/v2/vistaSucursal";
import { dctoMulti } from "@/lib/precios/catalogo";
import { useVistaSucursal } from "@/components/v2/vistaSucursal";
import SuscripcionTodas from "./SuscripcionTodas";
import VitrinaPlan, { calcularHoy, textoBono, type Bono, type PedidosCiclo } from "./VitrinaPlan";
import { aplicarPrecios, calcular, cobrosAlContratar, idCatalogo, mismaSeleccion, modulo, nombreItem, seleccionDe, type Promo, type Seleccion } from "@/lib/precios/catalogo";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { Box, Btn, Field, Pill, Toast, V2Styles, fmt } from "@/components/v2/ui";

import CargaQC from "@/components/v2/CargaQC";
type PlanItem = { id: string; name: string; price: number; features: string[]; categoryId?: string; recommended?: boolean; highlightedFeatures?: string[]; subtitle?: string; comingSoon?: boolean };
type SubItem = { itemId: string; itemType: string; categoryId: string | null; status: string; name: string; price: number; priceOverride?: number | null; bonificado?: boolean; bonoHasta?: string | null };
type SubData = {
  restaurant: { id: string; name: string; plan: string; subscriptionStatus: string; currentPeriodEnd: string | null; lastPaymentAt: string | null; trialEndsAt: string | null; billingExempt: boolean; billingCustomPrice: number | null; hasAutoRenewal: boolean; ordersThisMonth?: number; pedidosCiclo?: PedidosCiclo | null };
  subscriptions: SubItem[];
  billing: { totalNet: number; totalGross: number; customPrice: number | null; discount: number };
  catalog: { plans: PlanItem[]; addons: PlanItem[] };
  promo?: Promo | null;
  /** Descuento multisucursal de «Pagar ahora» (esta + las otras sucursales del dueño al día). */
  multi?: { pct: number; n: number };
  payments: { id: string; date: string; method: string; amount: number; plan: string | null }[];
  invoices: { id: string; periodo: string | null; pdfUrl: string | null; date: string; amount: number }[];
  billingInfo: Record<string, string | null>;
};
type Pestana = "plan" | "pagos" | "facturacion";
/** Días de plazo para pagar después del vencimiento, antes de pausar los canales. */
const PLAZO_DIAS = 5;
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
  const [sel, setSel] = useState<Seleccion>({ planes: {}, modulos: [], anual: false });
  const [actual, setActual] = useState<Seleccion>({ planes: {}, modulos: [], anual: false });
  const [aviso, setAviso] = useState<"ok" | "pendiente" | "error" | null>(null);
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
    const a = seleccionDe(d.subscriptions);
    setActual(a);
    // Sin plan: dejamos marcado el POS recomendado para que pueda activar en un toque (y cambiarlo abajo).
    const sinPlan = !d.subscriptions.length && !d.restaurant.billingExempt && !["GOLD", "PREMIUM"].includes(d.restaurant.plan) && !["ACTIVE", "TRIALING", "PAST_DUE"].includes(d.restaurant.subscriptionStatus);
    setSel(sinPlan ? { ...a, planes: { pos: "avanzado" } } : a);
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
    const cat = idCatalogo(id || "");
    // No auto-marcar un módulo "Próximamente" (marcado por el superadmin): aún no se puede contratar.
    if (tipo === "mod") {
      const x = d.catalog.addons.find((p) => p.id === id);
      if (cat === "loyalty" || cat === "carta-inteligente") { setSel((s) => ({ ...s, planes: { ...s.planes, [cat === "loyalty" ? "loyalty" : "carta"]: cat } })); nombre = cat === "loyalty" ? "Loyalty" : "Carta inteligente"; }
      else if (modulo(cat) && !x?.comingSoon) { setSel((s) => (s.modulos.includes(cat) ? s : { ...s, modulos: [...s.modulos, cat] })); nombre = modulo(cat)!.n; }
    } else if (tipo === "tienda" || tipo === "pos") {
      const ok = tipo === "pos" ? ["basico", "avanzado", "premium"] : ["tienda-pequeno", "tienda-crecer", "tienda-alto"];
      const pid = ok.includes(id) ? id : ok[1];
      setSel((s) => ({ ...s, planes: { ...s.planes, [tipo]: pid } }));
      nombre = tipo === "pos" ? "Punto de venta" : "Tienda online";
    }
    const u = new URL(window.location.href); u.searchParams.delete("agregar"); window.history.replaceState(null, "", u.pathname + u.search);
    if (nombre && !avisadoRef.current) { avisadoRef.current = true; setToastS(`Marcamos ${nombre}. Revisa tu cuenta y confirma`); setTimeout(() => setToastS(null), 4000); }
  }, []);
  // Al cambiar de sucursal se limpia al tiro (se ve la carga) y se ignoran respuestas de la sucursal anterior.
  const ridActual = useRef(rid);
  ridActual.current = rid;
  const load = useCallback(() => {
    if (!rid) return;
    const de = rid;
    fetch(`/api/billing/subscription-data?restaurantId=${rid}`).then((r) => r.json()).then((d) => { if (ridActual.current !== de) return; if (d.error) return setErr(true); aplicarPrecios(d.catalog); setData(d); init(d); aplicarAgregar(d); }).catch(() => { if (ridActual.current === de) setErr(true); });
    fetch(`/api/billing/autopago?restaurantId=${rid}`).then((r) => r.json()).then((d) => { if (ridActual.current === de) setAp(d.estado ? d : null); }).catch(() => setAp(null));
  }, [rid, init, aplicarAgregar]);
  const ridVisto = useRef(rid);
  useEffect(() => {
    if (ridVisto.current !== rid) { ridVisto.current = rid; setData(null); setErr(false); setAp(null); }
    load();
  }, [load, rid]);

  // Pago que volvió de Flow y aún no se activa (dic 2026): aviso «lo estamos procesando» que se actualiza solo
  // cada 30 s (el servidor lo reintenta con Flow en cada consulta). Solo lo ve el local con un pago en ese estado.
  const [enProceso, setEnProceso] = useState<string | null>(null); // ISO de cuándo volvió de Flow
  useEffect(() => {
    if (!rid) return;
    let vivo = true;
    let t: ReturnType<typeof setTimeout> | null = null;
    const revisar = async () => {
      const j = await fetch(`/api/panel/pago-en-proceso?restaurantId=${rid}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!vivo) return;
      const p = j?.pago as { estado: string; desde?: string } | null;
      if (p?.estado === "procesando") { setEnProceso(p.desde || new Date().toISOString()); setAviso("pendiente"); t = setTimeout(revisar, 30000); return; }
      setEnProceso((antes) => {
        if (antes && p?.estado === "confirmado") { setAviso("ok"); load(); }
        if (antes && p?.estado === "rechazado") setAviso("error");
        return null;
      });
    };
    revisar();
    return () => { vivo = false; if (t) clearTimeout(t); };
  }, [rid, load]);

  useEffect(() => {
    const s = new URLSearchParams(window.location.search);
    const p = s.get("pestana"); if (p === "pagos" || p === "facturacion") setPestS(p);
    // Regresos de Flow: ?upgraded=ok (pago de cambios) y ?status= (legacy) → ?pago=
    const pago = s.get("pago") || (s.get("upgraded") === "ok" ? "ok" : s.get("status") === "error" ? "error" : s.get("status") ? "pendiente" : null);
    // Pago iniciado desde Mi App (modal «Quiero mi app», marca de menos de 2 horas): volvemos a Mi App con el resultado.
    if (pago === "ok" || pago === "pendiente" || pago === "error") {
      let app: { at?: number } | null = null;
      try { app = JSON.parse(localStorage.getItem("qc_pago_app") || "null"); localStorage.removeItem("qc_pago_app"); } catch { /* sin storage */ }
      if (app?.at && Date.now() - app.at < 2 * 3600e3) { window.location.replace(`/panel/mas-modulos/app?pago=${pago}`); return; }
    }
    if (pago === "ok" || pago === "pendiente" || pago === "error") setAviso(pago);
    const apv = s.get("autopago"); if (apv === "ok" || apv === "error") setApAviso(apv);
    if (s.get("revisar") === "1") setCheckout(true);
  }, []);
  const setPest = (p: Pestana) => {
    const u = new URL(window.location.href); u.searchParams.delete("upgraded"); u.searchParams.delete("status"); u.searchParams.delete("pago");
    if (p === "plan") u.searchParams.delete("pestana"); else u.searchParams.set("pestana", p);
    window.history.replaceState(null, "", u.pathname + u.search); setPestS(p);
  };
  const abrirCheckout = (on: boolean) => {
    const u = new URL(window.location.href);
    if (on) u.searchParams.set("revisar", "1"); else u.searchParams.delete("revisar");
    window.history.replaceState(null, "", u.pathname + u.search); setCheckout(on);
  };

  const [ahora] = useState(() => Date.now());
  const promo = data?.promo || null;
  // Planes o módulos bonificados por QuieroComer (los pone el superadmin): van en $0 mientras estén vigentes.
  const bonos = useMemo<Bono[]>(() => (data?.subscriptions || []).filter((s) => s.bonificado).map((s) => ({ id: idCatalogo(s.itemId), hasta: s.bonoHasta ?? null })), [data]);
  const cuentaSel = useMemo(() => calcular(sel, promo, bonos.map((b) => b.id)), [sel, promo, bonos]);
  const actualNet = data?.billing.totalNet ?? 0;
  const r = data?.restaurant;
  // Mismo plan, pero con los precios nuevos (combos, módulos incluidos) pagaría menos que hoy:
  // se puede guardar para que el cobro siguiente salga con los precios nuevos. Si pagaría más, no se ofrece.
  // Solo con el plan vigente (vencido, «Pagar ahora» ya cobra con los precios nuevos y el multisucursal).
  const ajuste = !!data && !!r && r.subscriptionStatus === "ACTIVE" && !!r.currentPeriodEnd && +new Date(r.currentPeriodEnd) > ahora && mismaSeleccion(sel, actual) && actualNet > 0 && !r.billingExempt && r.billingCustomPrice == null && cuentaSel.mes < actualNet - 1;
  const dirty = !!data && (!mismaSeleccion(sel, actual) || ajuste);
  const quedan = r?.currentPeriodEnd ? Math.max(1, dias(r.currentPeriodEnd)) : null;
  const vigente = !!r && r.subscriptionStatus === "ACTIVE" && !!r.currentPeriodEnd && +new Date(r.currentPeriodEnd) > ahora;
  // ¿Le toca pagar? Vence en 5 días o menos, ya venció o está pausado, y no tiene pago automático.
  const pendiente = !!r && !r.billingExempt && r.billingCustomPrice == null && !r.hasAutoRenewal && ap?.estado !== "activo" && actualNet > 0
    && ["ACTIVE", "PAST_DUE", "UNPAID", "CANCELED"].includes(r.subscriptionStatus) && (!r.currentPeriodEnd || +new Date(r.currentPeriodEnd) - ahora <= PLAZO_DIAS * 864e5);
  const multiPct = data?.multi?.pct || 0;
  const hoy = calcularHoy(sel, actual, { actualNet, quedan, activo: vigente, dirty, desde: vigente ? fecha(r!.currentPeriodEnd) : null, promo, multi: multiPct, bonos });
  // Módulos «Próximamente» (los marca el superadmin en pricing_config), en ids del catálogo.
  const pronto = useMemo(() => new Set((data?.catalog.addons || []).filter((a) => a.comingSoon).map((a) => idCatalogo(a.id))), [data]);

  const pagar = async (modo: "cambio" | "pagar", s: Seleccion = sel) => {
    if (!rid) return;
    if (enProceso) {
      const min = Math.max(1, Math.round((Date.now() - +new Date(enProceso)) / 60000));
      if (!window.confirm(`Tienes un pago de hace ${min} min que todavía se está procesando. Si ya pagaste, NO vuelvas a pagar: tu plan se activa solo en unos minutos.\n\n¿Quieres pagar de todas formas?`)) return;
    }
    agregarRef.current = null;
    setSaving(true);
    try {
      const res = await fetch("/api/billing/plan/pagar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, seleccion: s, modo }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setSaving(false); return flash(d.error || "No se pudo guardar"); }
      if (d.action === "pay" && d.url) { window.location.href = d.url; return; }
      setSaving(false); abrirCheckout(false);
      flash(d.action === "trial" ? "¡Listo! Tu plan quedó activo con 7 días gratis" : "Cambios guardados. Se aplican desde tu próximo cobro");
      load();
    } catch { setSaving(false); flash("Error de conexión"); }
  };

  // «Pagar ahora» de la tarjeta de estado: con cambios, se revisan antes; sin cambios, se paga el mes de lo que tiene.
  const pagarAhora = () => abrirCheckout(true); // siempre se revisa el detalle (con IVA) antes de ir a Flow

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

  // Plan vencido (dueño, dic 2026): el pago automático no cubre un mes ya vencido, así que mientras esté vencido
  // no se muestra; primero paga y después aparece la fila para activarlo.
  const vencidoYa = !!r?.currentPeriodEnd && +new Date(r.currentPeriodEnd) < ahora;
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

  // Bloque de arriba (dic 2026): el estado sale de la fecha real (al día / vence pronto / vencido con 5 días de plazo /
  // pausado), muestra qué plan tiene, el monto de lo elegido y siempre la fila del pago automático.
  const statusCard = () => {
    if (!r) return null;
    const apNuevo = !r.hasAutoRenewal && ap?.estado === "activo";
    const auto = r.hasAutoRenewal || apNuevo;
    const legacy = !data!.subscriptions.length && ["GOLD", "PREMIUM"].includes(r.plan);
    const fin = r.currentPeriodEnd ? +new Date(r.currentPeriodEnd) : null;
    const DIA = 864e5;
    const plazoFin = fin ? fin + PLAZO_DIAS * DIA : null;
    type Est = "EXEMPT" | "ALDIA" | "VENCE" | "VENCIDO" | "PAUSADO" | "TRIALING" | "CANCELED" | "NONE";
    let est: Est;
    if (r.billingExempt) est = "EXEMPT";
    else if (r.subscriptionStatus === "ACTIVE" || r.subscriptionStatus === "PAST_DUE") {
      if (fin && fin > ahora && r.subscriptionStatus === "ACTIVE") est = fin - ahora <= PLAZO_DIAS * DIA ? "VENCE" : "ALDIA";
      else est = plazoFin && plazoFin > ahora ? "VENCIDO" : "PAUSADO";
    } else if (r.subscriptionStatus === "UNPAID") est = "PAUSADO";
    else if (r.subscriptionStatus === "TRIALING") est = "TRIALING";
    else if (r.subscriptionStatus === "CANCELED") est = "CANCELED";
    else est = "NONE";

    // Montos netos (+ IVA), igual que la vitrina; el IVA se suma en la ventana de pago.
    const actualMes = data!.billing.totalNet;
    const nuevoMes = cuentaSel.total;
    const cambio = dirty && cuentaSel.total > 0;
    // Sin cambios, «Pagar ahora» cobra lo que tiene con los precios de hoy y el descuento multisucursal (igual que
    // /api/billing/plan/pagar y que el carrito): ese es el monto que se muestra, no lo que pagaba antes (dueño, dic 2026).
    const sinCambios = mismaSeleccion(sel, actual) && r.billingCustomPrice == null && cuentaSel.mes > 0;
    const monto = est === "NONE" || (cambio && actualMes <= 0) ? nuevoMes
      : sinCambios ? cuentaSel.mes - Math.round((cuentaSel.mes * multiPct) / 100)
      : actualMes; // con cambios, el nuevo total se ve en «Tu cuenta»
    const diasA = (t: number | null) => (t ? Math.max(1, Math.ceil((t - ahora) / DIA)) : 0);
    const haceDias = fin ? Math.max(1, Math.floor((ahora - fin) / DIA)) : 0;
    const finTxt = fecha(r.currentPeriodEnd);
    const plazoTxt = plazoFin ? fecha(new Date(plazoFin).toISOString()) : "—";
    const prueba = r.trialEndsAt || r.currentPeriodEnd;
    const pagarTxt = "Pagar ahora"; // el monto ya está arriba

    const cfg: Record<Est, { pill: React.ReactNode; title: string; sub: React.ReactNode; tone?: string; btn?: string; link?: string; act?: () => void; barra?: number }> = {
      EXEMPT: { pill: <Pill tone="ok">Sin costo</Pill>, title: "Tu cuenta no paga suscripción", sub: "Acuerdo especial con QuieroComer." },
      ALDIA: { tone: "ok", pill: <span className="q-est ok"><i />Al día</span>, title: `Próximo pago el ${finTxt}`, sub: auto ? "Se cobra solo con tu tarjeta ese día. Te avisamos antes." : "Te avisamos antes. Puedes pagar con Webpay, débito o crédito.", link: "Pagar el próximo mes ahora", act: pagarAhora },
      VENCE: { tone: "warn", pill: <span className="q-est wa"><i />{diasA(fin) === 1 ? "Vence mañana" : `Vence en ${diasA(fin)} días`}</span>, title: `Tu próximo pago es el ${finTxt}`, sub: auto ? "Ese día se cobra solo con tu tarjeta." : "Paga ahora y sigues sin cortes.", btn: pagarTxt, act: pagarAhora },
      VENCIDO: { tone: "dn", pill: <span className="q-est dn"><i />{haceDias === 1 ? "Vencido hace 1 día" : `Vencido hace ${haceDias} días`}</span>, title: `Tienes hasta el ${plazoTxt} para pagar`, sub: "Después se pausan tus pedidos online y pierdes los descuentos de tu plan. Tu carta sigue visible.", btn: pagarTxt, act: pagarAhora, barra: plazoFin && fin ? Math.min(100, Math.max(6, ((ahora - fin) / (plazoFin - fin)) * 100)) : 0 },
      PAUSADO: { tone: "dn", pill: <span className="q-est pa"><i />Pausado</span>, title: "Tus pedidos online están pausados", sub: <>Tu carta sigue visible, pero tus clientes no pueden pedir en línea. Paga y se reactivan al tiro; <b>tus datos quedan guardados</b>.</>, btn: "Pagar y reactivar", act: pagarAhora },
      TRIALING: { tone: "warn", pill: <span className="q-est wa"><i />Prueba gratis · {diasA(prueba ? +new Date(prueba) : null) === 1 ? "queda 1 día" : `quedan ${diasA(prueba ? +new Date(prueba) : null)} días`}</span>, title: "Estás en tu prueba gratis", sub: `Termina el ${fecha(prueba)}. ${auto ? "Ese día se cobra solo con tu tarjeta." : "Paga ahora para seguir sin cortes."}`, btn: pagarTxt, act: pagarAhora },
      CANCELED: { pill: <span className="q-est pa"><i />Cancelada</span>, title: `Tienes acceso hasta el ${finTxt}`, sub: "Después se pausan tus canales. Tus datos quedan guardados.", btn: "Reactivar suscripción", act: pagarAhora },
      NONE: { pill: <span className="q-est pa"><i />Sin plan</span>, title: "Activa tu plan", sub: cuentaSel.lineas.length ? "Te dejamos marcado lo más usado. Puedes cambiarlo abajo." : "Elige abajo tu punto de venta, tu tienda online o tus módulos.", ...(cuentaSel.lineas.length ? { btn: "Activar y pagar", act: () => abrirCheckout(true) } : {}) },
    };
    const c = cfg[est];
    const conAuto = est !== "EXEMPT" && est !== "NONE";

    return (
      <div className={`q-box q-stc2${c.tone ? " t-" + c.tone : ""}`}>
        <div className="q-st-top">
          <div className="q-stl">
            {c.pill}
            <h3>{c.title}</h3><p>{c.sub}</p>
            {c.barra ? <div className="q-st-barw"><div className="q-st-bar"><i style={{ width: `${c.barra}%` }} /></div><span>{diasA(plazoFin) === 1 ? "Queda 1 día" : `Quedan ${diasA(plazoFin)} días`}</span></div> : null}
          </div>
          {est !== "EXEMPT" && monto > 0 && <div className="q-str">
            <b>{fmt(monto)}<span> /mes + IVA</span></b>
            {/* Descuento especial (lo pone QuieroComer): siempre a la vista, con su nombre. */}
            {bonos.length > 0 && <span className="q-st-promo"><Gift />Bonificado por QuieroComer: {bonos.map((b) => `${nombreItem(b.id)} (${textoBono(b)})`).join(", ")}</span>}
            {promo && <span className="q-st-promo"><Gift />{promo.nombre} · {promo.pct ? `−${promo.pct}%` : `−${fmt(promo.monto)} al mes`} incluido</span>}
            {sinCambios && multiPct > 0 && est !== "NONE" && <span className="q-st-promo"><Gift />Descuento multisucursal −{multiPct}% incluido</span>}
            {c.btn && c.act && <Btn kind="pri" disabled={saving} onClick={c.act} className="q-stb"><CreditCard />{saving ? "Procesando…" : c.btn}</Btn>}
            {c.link && c.act && <button type="button" className="q-st-lnk" disabled={saving} onClick={c.act}>{c.link}</button>}
          </div>}
        </div>
        {conAuto && !(vencidoYa && !auto) && <div className="q-st-ap">
          <span className={`q-st-apic${auto ? " on" : ""}`}><RefreshCw /></span>
          <div className="q-st-apt"><b>Pago automático</b>
            <small>{auto ? (apNuevo && ap?.tarjeta ? `Activado con ${ap.tarjeta}` : "Activado · se cobra solo cada mes con tu tarjeta")
              : ap?.estado === "antiguo" ? "Activo con el sistema anterior de cobro."
              : "Desactivado · se cobra solo con tu tarjeta cada mes, por el total de tu plan."}</small></div>
          <div className="q-st-apx">
            {auto ? <button type="button" className="q-st-sw on" role="switch" aria-checked="true" aria-label="Desactivar pago automático" onClick={() => setDesactivar(true)} />
              : est !== "CANCELED" && ap?.estado === "inactivo" && ap.puede && !legacy ? <Btn onClick={activarAutoModulos} disabled={saving}>Activar</Btn>
              : est !== "CANCELED" && puedeAuto && ap?.estado !== "antiguo" ? <Btn onClick={activarAuto} disabled={saving}>Activar</Btn>
              : null}
          </div>
        </div>}
      </div>
    );
  };

  const resumenCheckout = checkout && data && (
    <DetModal onClose={() => abrirCheckout(false)} ico={<Lock />} eb={r?.name || "Tu plan"} title={actualNet === 0 ? "Activa tu plan" : hoy.monto === 0 ? "Revisa tu cambio" : "Revisa y paga"}
      footer={<div className="q-cof">
        <button type="button" className="q-cof-pay" disabled={saving || !cuentaSel.lineas.length && !cuentaSel.mods.length && !cuentaSel.yrB} onClick={() => (dirty ? pagar("cambio") : pagar("pagar", { ...actual, anual: false }))}>
          {hoy.monto > 0 && <CreditCard />}{saving ? "Procesando…" : hoy.monto > 0 ? <>Pagar <b>{fmt(hoy.monto)}</b></> : "Guardar cambios"}
        </button>
        <div className="q-cof-r">
          <button type="button" className="q-cof-x" onClick={() => abrirCheckout(false)}>{dirty ? "Seguir eligiendo" : "Cancelar"}</button>
          {hoy.monto > 0 && <span className="q-cof-w"><Lock />Pago con Webpay · tus datos de tarjeta nunca pasan por QuieroComer</span>}
        </div>
      </div>}>
      {(() => {
        // Resumen tipo checkout: lo que contratas (neto al mes), descuentos en verde y abajo lo que se paga hoy con IVA.
        const lista = cuentaSel.sumP + cuentaSel.sumE;
        const neto = Math.round(hoy.monto / 1.19), iva = hoy.monto - neto;
        const finMs = r?.currentPeriodEnd ? +new Date(r.currentPeriodEnd) : null;
        const base = finMs && finMs > ahora ? finMs : ahora;
        const mesCompleto = Math.round(cuentaSel.total * 1.19);
        const prorrateo = !sel.anual && dirty && vigente && actualNet > 0 && hoy.monto > 0 && Math.abs(hoy.monto - mesCompleto) > 1;
        const f = (ms: number) => fecha(new Date(ms).toISOString());
        // Multisucursal: se aplica en cada cobro mensual (también el automático) mientras las sucursales sigan al día.
        const conMulti = !sel.anual && multiPct > 0;
        const mensual = conMulti ? cuentaSel.total - Math.round((cuentaSel.total * multiPct) / 100) : cuentaSel.total;
        const mientras = conMulti ? ` mientras tus ${data.multi!.n} sucursales sigan al día` : "";
        const cubre = sel.anual ? `Cubre 12 meses, hasta el ${f(base + 365 * 864e5)}.`
          : prorrateo && finMs ? `Desde el ${f(finMs)} pagas ${fmt(mensual)} + IVA al mes${mientras}.`
          : actualNet === 0 ? hoy.nota
          : `Cubre hasta el ${f(base + 30 * 864e5)}. Después, ${fmt(mensual)} + IVA al mes${mientras}.`;
        // Ahorro por los módulos que el plan trae incluidos (igual que en el carrito).
        const incAhorro = Math.max(0, cuentaSel.ref - (cuentaSel.sumP + cuentaSel.sumE));
        return <div className="q-ck">
          <div className="q-ck-it">
            {cuentaSel.lineas.map((l) => <div key={l.n}><span>{l.n}</span><b>{fmt(l.p)}</b></div>)}
            {cuentaSel.mods.map((m) => <div key={m.id}><span>{m.n}</span><b>{fmt(m.p)}</b></div>)}
            {cuentaSel.yrB > 0 && <div><span>Dominio .cl propio<small>{sel.anual ? "Gratis con pago anual" : "Una vez al año"}</small></span><b>{sel.anual ? "Gratis" : fmt(cuentaSel.yrB)}</b></div>}
            {cobrosAlContratar(sel, cuentaSel.incluidos, (id) => actual.modulos.includes(id), cuentaSel.bonificados).items.filter((u) => u.tipo === "unico").map((u) => <div key={"u" + u.id}><span>Implementación · {u.n}<small>Pago único</small></span><b>{fmt(u.monto)}</b></div>)}
          </div>
          <div className="q-ck-s">
            {(cuentaSel.pct > 0 || cuentaSel.anu > 0 || !!cuentaSel.promo || cuentaSel.bono > 0 || incAhorro > 0) && <div><span>Subtotal</span><b>{fmt(lista + incAhorro)}</b></div>}
            {incAhorro > 0 && <div className="dc"><span><Check />Módulos incluidos en tu plan</span><b>−{fmt(incAhorro)}</b></div>}
            {cuentaSel.pct > 0 && <div className="dc"><span><Tag />Combo {cuentaSel.n} productos −{cuentaSel.pct}%</span><b>−{fmt(cuentaSel.desc)}</b></div>}
            {cuentaSel.promo && <div className="dc"><span><Gift />{cuentaSel.promo.nombre}{cuentaSel.promo.pct ? ` −${cuentaSel.promo.pct}%` : ""}</span><b>−{fmt(cuentaSel.promo.monto)}</b></div>}
            {cuentaSel.bono > 0 && <div className="dc"><span><Gift />Bonificado por QuieroComer</span><b>−{fmt(cuentaSel.bono)}</b></div>}
            {cuentaSel.anu > 0 && <div className="dc"><span><Tag />Pago anual −20%</span><b>−{fmt(cuentaSel.anu)}</b></div>}
            <div className="tm"><span>Total al mes</span><b>{fmt(cuentaSel.total)} <small>+ IVA</small></b></div>
            
          </div>
          {hoy.monto > 0 ? <div className="q-ck-p">
            {sel.anual && <div><span>12 meses × {fmt(cuentaSel.total)}</span><b>{fmt(cuentaSel.total * 12)}</b></div>}
            {prorrateo && <div><span>{hoy.nota}</span><b>{fmt(neto)}</b></div>}
            {!dirty && !sel.anual && multiPct > 0 && <div className="dc"><span><Tag />Multisucursal · {data.multi!.n} sucursales al día −{multiPct}%</span><b>−{fmt(Math.round((cuentaSel.mes * multiPct) / 100))}</b></div>}
            <div><span>Neto</span><b>{fmt(neto)}</b></div>
            <div><span>IVA (19%)</span><b>{fmt(iva)}</b></div>
            <div className="tot"><span>Total a pagar hoy</span><b>{fmt(hoy.monto)}</b></div>
            <p>{cubre}</p>
          </div> : <p className="q-ck-0">{hoy.nota}</p>}
        </div>;
      })()}
    </DetModal>
  );


  return (
    <div className="q"><V2Styles /><Styles />
      <div className="q-hd"><div><h1>Mi suscripción</h1><p className="q-lead">Tu plan, tus pagos y tus datos de facturación.</p></div></div>
      {apAviso && <div className={`q-avs a-${apAviso}`}>
        <span>{apAviso === "ok" ? <><b>¡Pago automático activado!</b> Tu tarjeta quedó registrada. Desde ahora el mes se cobra solo, uno o dos días antes de cada vencimiento.</> : <><b>No se pudo registrar la tarjeta.</b> No te cobramos nada. <button type="button" className="q-lnkb" onClick={activarAutoModulos}>Intentar de nuevo</button></>}</span>
        <button type="button" aria-label="Cerrar aviso" onClick={() => { setApAviso(null); const u = new URL(window.location.href); u.searchParams.delete("autopago"); window.history.replaceState(null, "", u.pathname + u.search); }}><X /></button>
      </div>}
      {aviso && <div className={`q-avs a-${aviso}`}>
        <span>{aviso === "ok" ? <><b>¡Pago recibido! Tu plan quedó activo.</b> La boleta te llega al correo.</> : aviso === "pendiente" ? <><b>Recibimos tu pago y lo estamos procesando.</b> Tu plan se activa solo en unos minutos (normalmente menos de 10){enProceso ? " y esta página se actualiza sola" : ""}. <b>No vuelvas a pagar.</b> Si en 30 minutos no se activa, <a href="/panel/ayuda">escríbenos</a>.</> : <><b>El pago no se completó.</b> No te cobramos nada. <button type="button" className="q-lnkb" onClick={pagarAhora}>Intentar de nuevo</button></>}</span>
        <button type="button" aria-label="Cerrar aviso" onClick={() => setAviso(null)}><X /></button>
      </div>}
      {err ? <Box><p className="q-note" style={{ margin: 18 }}>No pudimos cargar tu suscripción. <button type="button" className="q-lnkb" onClick={load}>Reintentar</button></p></Box> : !data ? <CargaQC enPagina /> : (<>
        {statusCard()}
        {(() => {
          // Descuento multisucursal: si tiene varias sucursales, invitarlo a pagarlas juntas (Mi suscripción › Todas).
          const n = (session?.restaurants || []).length;
          const p = dctoMulti(n);
          if (n < 2 || !p || !actualNet) return null;
          return <div className="q-msuc"><span className="q-msuc-i"><Tag /></span>
            <p>Tienes <b>{n} sucursales</b>. Mientras estén al día, cada una paga con <b>−{p}%</b>, juntas o en su propia fecha.</p>
            <button type="button" onClick={() => { guardarVista("todas"); window.location.href = "/panel/suscripcion"; }}>Ver todas →</button></div>;
        })()}
        <nav className="q-tabs">
          {([["plan", "Tu plan"], ["pagos", "Pagos y boletas"], ["facturacion", "Datos de facturación"]] as [Pestana, string][]).map(([k, l]) => <button type="button" key={k} className={pest === k ? "on" : ""} onClick={() => setPest(k)}>{l}</button>)}
        </nav>
        {pest === "plan" && <div>
          <VitrinaPlan multi={multiPct > 0 && data?.multi ? { pct: multiPct, n: data.multi.n } : null} pedidos={r?.pedidosCiclo || null} sel={sel} setSel={setSel} actual={actual} pronto={pronto} dirty={dirty} ajuste={ajuste ? actualNet : null} hoy={hoy} saving={saving}
            onPagar={() => abrirCheckout(true)} pendiente={pendiente} promo={promo} bonos={bonos} onDescartar={() => { agregarRef.current = null; setSel(actual); }} />
          {r?.subscriptionStatus !== "CANCELED" && actualNet > 0 && <p className="q-note"><button type="button" className="q-lnkb q-mute" onClick={() => setCancelar(true)} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><CircleX size={15} aria-hidden />Cancelar suscripción</button></p>}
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

      {resumenCheckout}
      {cancelar && r && <Cancelar fin={r.currentPeriodEnd} onClose={() => setCancelar(false)} onOk={async (motivo) => {
        const res = await fetch("/api/billing/cancel", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid, motivo }) });
        setCancelar(false); if (res.ok) { flash("Suscripción cancelada"); load(); } else flash("No se pudo cancelar");
      }} />}
      {desactivar && <Modal title="¿Desactivar el pago automático?" onClose={() => setDesactivar(false)}
        footer={<><Btn onClick={() => setDesactivar(false)}>Volver</Btn><Btn kind="pri" onClick={async () => { const nuevo = !r?.hasAutoRenewal && ap?.estado === "activo"; const res = nuevo ? await fetch("/api/billing/autopago", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid }) }) : await fetch("/api/billing/unsubscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: rid }) }); setDesactivar(false); if (res.ok) { flash("Pago automático desactivado"); load(); } else flash("No se pudo desactivar"); }}>Sí, desactivar</Btn></>}>
        <p>Desde el próximo mes te enviaremos el link de pago online. Si no pagas a tiempo, tus pedidos online se pausan después de {PLAZO_DIAS} días.</p>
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
    .q-tabs{display:flex;gap:4px;border-bottom:1px solid var(--line);margin:26px 0 26px;overflow-x:auto;scrollbar-width:none}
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
    .qd-f:has(.q-cof){display:block}
    .q-ck{display:flex;flex-direction:column;gap:14px}
    .q-ck-it>div,.q-ck-s>div,.q-ck-p>div{display:flex;justify-content:space-between;align-items:baseline;gap:12px;font-size:14px;padding:4px 0}
    .q-ck b{font-variant-numeric:tabular-nums;white-space:nowrap;font-weight:600;color:var(--ink)}
    .q-ck-it>div>span{color:var(--ink)}.q-ck-it small{display:block;font-size:12px;color:var(--ink3)}
    .q-ck-s{border-top:1px solid var(--line);padding-top:10px}.q-ck-s>div>span{color:var(--ink2)}
    .q-ck-s .dc span,.q-ck-s .dc b,.q-ck-p .dc span,.q-ck-p .dc b{color:#15803D;font-weight:600}.q-ck-s .dc span,.q-ck-p .dc span{display:inline-flex;align-items:center;gap:6px}.q-ck-s .dc svg,.q-ck-p .dc svg{width:14px;height:14px}
    .q-ck-s .tm{margin-top:4px;padding-top:9px;border-top:1px dashed var(--line)}.q-ck-s .tm span{font-weight:700;color:var(--ink)}.q-ck-s .tm b{font-weight:700}.q-ck-s .tm small{font-size:12px;font-weight:500;color:var(--ink3)}
    .q-ck-ah{margin:6px 0 0;display:inline-block;font-size:12.5px;font-weight:700;color:#15803D;background:#ECFDF3;border-radius:8px;padding:4px 10px}
    .q-ck-p{background:#FAFAF8;border:1px solid var(--line);border-radius:14px;padding:12px 14px}.q-ck-p>div>span{color:var(--ink2)}
    .q-ck-p .tot{margin-top:6px;padding-top:10px;border-top:1px solid var(--line)}.q-ck-p .tot span{font-weight:700;color:var(--ink);font-size:15px}.q-ck-p .tot b{font-size:22px;font-weight:800;letter-spacing:-.02em}
    .q-ck-p p,.q-ck-0{margin:6px 0 0;font-size:12.5px;color:var(--ink3);line-height:1.45}
    .q-cof{display:flex;flex-direction:column;gap:12px;width:100%}
    .qd .q-cof .q-cof-pay{display:flex;align-items:center;justify-content:center;gap:9px;width:100%;height:52px;border:0;border-radius:14px;background:#FEAC01;color:#fff;font:700 16px Inter,system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 0 #D18E00,0 6px 16px rgba(254,172,1,.3);transition:transform .08s,box-shadow .08s,filter .12s}
    .qd .q-cof-pay b{font-weight:800;font-variant-numeric:tabular-nums}.q-cof-pay svg{width:19px;height:19px;flex:none}
    .qd .q-cof-pay:hover:not(:disabled){filter:brightness(1.04)}.q-cof-pay:active:not(:disabled){transform:translateY(2px);box-shadow:0 0 0 #D18E00,0 2px 6px rgba(254,172,1,.25)}
    .qd .q-cof .q-cof-pay:disabled{opacity:.55;cursor:not-allowed}
    .q-cof-r{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
    .q-cof-x{border:0;background:none;padding:4px 0;font:600 13.5px Inter,system-ui,sans-serif;color:var(--ink2);cursor:pointer;text-decoration:underline;text-underline-offset:3px;text-decoration-color:#D6D3D1}
    .q-cof-x:hover{color:var(--ink)}
    .q-cof-w{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--ink3)}.q-cof-w svg{width:13px;height:13px;flex:none}
    @media(max-width:520px){.q-cof-r{flex-direction:column-reverse;align-items:center}}
    .q-stb{align-self:stretch;display:inline-flex!important;align-items:center;justify-content:center;gap:8px;padding:12px 22px!important;font-size:15px!important;border-radius:12px!important;box-shadow:0 2px 0 #D18E00,0 4px 12px rgba(254,172,1,.28);transition:transform .08s,box-shadow .08s}.q-stb svg{width:17px;height:17px;flex:none}.q-stb:hover:not(:disabled){filter:brightness(1.03)}.q-stb:active:not(:disabled){transform:translateY(2px);box-shadow:0 0 0 #D18E00,0 2px 6px rgba(254,172,1,.22)}
    .q-stc2{padding:0;overflow:hidden;border-radius:20px}
    .q-stc2 .q-st-top{background:#FCFBF9}
    .q-stc2.t-ok{border-color:#BBF7D0}.q-stc2.t-ok .q-st-top{background:linear-gradient(120deg,#F0FDF4,#FFFBEB)}
    .q-stc2.t-warn{border-color:#FBD786}.q-stc2.t-warn .q-st-top{background:linear-gradient(120deg,#FFF8E6,#FFFBF2)}
    .q-stc2.t-dn{border-color:#FCA5A5}.q-stc2.t-dn .q-st-top{background:linear-gradient(120deg,#FEF2F2,#FFF7ED)}
    .q-stc2.t-dn .q-stl p{color:#7F1D1D}
    .q-stc2 .q-est{background:#fff!important;box-shadow:0 0 0 1px currentColor;padding:5px 12px}
    .q-stc2 .q-est i{box-shadow:0 0 0 3px color-mix(in srgb,currentColor 18%,transparent)}
    .q-stc2 .q-st-ap{background:#fff}
    .q-stc2.t-dn .q-st-ap{border-top-color:#FDE2E2}.q-stc2.t-ok .q-st-ap{border-top-color:#DCFCE7}.q-stc2.t-warn .q-st-ap{border-top-color:#FBE8B8}
    .q-st-barw{display:flex;align-items:center;gap:10px;margin-top:14px;font-size:12.5px;font-weight:600;color:#991B1B}
    .q-st-barw .q-st-bar{flex:0 1 260px;margin:0;height:8px;background:#fff;box-shadow:inset 0 0 0 1px #FECACA}
    .q-st-top{display:flex;gap:24px;padding:24px 26px;align-items:center}
    .q-stc2 .q-stl h3{margin:12px 0 4px;font-size:22px;font-weight:700;letter-spacing:-.015em}.q-stc2 .q-stl p{font-size:14px;line-height:1.5}
    .q-est{display:inline-flex;align-items:center;gap:7px;padding:4px 11px;border-radius:999px;font-size:12.5px;font-weight:700}.q-est i{width:7px;height:7px;border-radius:50%;background:currentColor}
    .q-est.ok{background:#ECFDF3;color:#15803D}.q-est.wa{background:#FFF4D6;color:#A86E00}.q-est.dn{background:#FEF2F2;color:#DC2626}.q-est.pa{background:#F1EFEA;color:#57534E}
    .q-st-bar{height:6px;border-radius:999px;background:#F1EFEA;margin-top:12px;max-width:420px;overflow:hidden}.q-st-bar i{display:block;height:100%;background:#DC2626;border-radius:999px}
    .q-st-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}.q-st-chips span{font-size:12.5px;font-weight:600;color:var(--ink2);background:#FAF9F6;border:1px solid var(--line);border-radius:8px;padding:4px 9px}
    .q-stc2 .q-str>b{font-size:34px;letter-spacing:-.03em}.q-stc2 .q-str>b span{font-size:13px;font-weight:500;color:var(--ink3);letter-spacing:0}
    .q-stc2 .q-stb{min-width:260px}
    .q-st-iva{margin-top:-4px}
    .q-st-promo{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;color:#A86E00;background:#FFF4D6;border-radius:999px;padding:5px 11px}.q-st-promo svg{width:14px;height:14px}
    .q-st-nuevo{font-size:12.5px;color:#A86E00;background:#FFFAEB;border:1px solid #FBE3A6;border-radius:9px;padding:6px 10px;text-align:left;max-width:260px;line-height:1.4}
    .q-st-lnk{font-size:13.5px;font-weight:600;color:var(--amber-ink)!important;text-decoration:underline!important;text-underline-offset:3px}
    .q-st-ap{display:flex;align-items:center;gap:14px;padding:13px 22px;border-top:1px solid var(--line);background:#FCFBF9}
    .q-st-apic{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:#F1EFEA;color:#57534E;flex:none}.q-st-apic svg{width:16px;height:16px}.q-st-apic.on{background:#ECFDF3;color:#15803D}
    .q-st-apt{min-width:0}.q-st-apt b{display:block;font-size:14px}.q-st-apt small{color:var(--ink3);font-size:12.5px}
    .q-st-apx{margin-left:auto;flex:none}
    .q-st-sw{width:42px;height:24px;border-radius:999px!important;background:#D6D3D1!important;position:relative}.q-st-sw::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.2);transition:left .15s}
    .q-st-sw.on{background:#16A34A!important}.q-st-sw.on::after{left:21px}
    @media(max-width:720px){.q-st-top{flex-direction:column;align-items:stretch;gap:14px}.q-stc2 .q-str{align-items:flex-start;text-align:left}.q-stc2 .q-stb{width:100%}.q-st-ap{gap:12px;padding:13px 16px}.q-st-apt{flex:1}.q-st-apx{margin-left:0}}
    .q-auto{padding:7px 12px!important;font-size:13px!important}.q-auto svg{width:14px;height:14px}
    .q-segw{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--ink3)}.q-segw svg{width:13px;height:13px}
    .q-cart{position:sticky;bottom:-32px;z-index:20;margin:16px 0 -32px;display:flex;align-items:center;gap:14px;padding:10px 12px 10px 14px;border-radius:18px;background:#fff;box-shadow:0 0 0 1px #FBD786,0 14px 34px -14px rgba(120,80,0,.4);animation:qdu .2s cubic-bezier(.2,.9,.3,1)}
    .q-cico{position:relative;flex:none;display:grid;place-items:center;width:44px;height:44px;border-radius:12px;background:#FFF4D6;color:#B45309}.q-cico svg{width:21px;height:21px}
    .q-cico i{position:absolute;top:-6px;right:-6px;min-width:20px;height:20px;padding:0 5px;border-radius:999px;background:#FEAC01;color:#fff;font-size:11.5px;font-weight:700;line-height:20px;font-style:normal;text-align:center;box-shadow:0 0 0 2px #fff}
    .q-chips{flex:1;min-width:0;display:flex;gap:6px;overflow-x:auto;scrollbar-width:none}
    .q-chip{flex:none;font-size:12.5px;font-weight:600;padding:5px 10px;border-radius:999px;white-space:nowrap}.q-chip.add{background:#FFF4D6;color:#92400E}.q-chip.rem{background:#F5F4F1;color:#78716C;text-decoration:line-through}
    .q-ctot{white-space:nowrap;line-height:1.25}.q-ctot b{display:block;font-size:17px;font-variant-numeric:tabular-nums}.q-ctot b span{font-size:12.5px;font-weight:500;color:var(--ink3)}.q .q-ctot .q-lnkb{font-size:12.5px;font-weight:600;color:#B45309}
    .q-co{border-top:1px dashed var(--line);padding:10px 0}.q-co>div{display:flex;justify-content:space-between;gap:12px;font-size:14px;padding:3px 0}.q-co b{font-variant-numeric:tabular-nums;white-space:nowrap;font-weight:600}
    .q-co .add span::before{content:"+ ";color:#B45309;font-weight:700}.q-co .rem{color:var(--ink3)}.q-co .rem span{text-decoration:line-through}.q-co .t{font-weight:700}.q-co .t b{font-weight:700}
    .q-hoy{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:2px 12px;border-top:1px solid var(--line);padding:12px 0 14px;font-weight:700;font-size:17px}.q-hoy b{font-size:22px;font-variant-numeric:tabular-nums}.q-hoy small{flex-basis:100%;font-weight:500;font-size:12.5px;color:var(--ink3)}
    .qd-ico svg{width:22px;height:22px;color:#A86E00;stroke-width:1.8}
    @media(max-width:900px){.q-cart{bottom:-28px;margin:14px 0 -28px}}
    @media(max-width:700px){.q-mg{grid-template-columns:minmax(0,1fr)}.q-cart{gap:12px;padding:9px 9px 9px 12px;border-radius:16px}.q-chips{display:none}.q-ctot{flex:1}.q-cdesc{display:none}}
    .q-soon-tag{flex:none;font-size:11px;font-weight:800;letter-spacing:.3px;text-transform:uppercase;color:#6B4600;background:var(--amber-tint2);border:1px solid var(--amber);border-radius:50px;padding:4px 11px;white-space:nowrap}
    .q-msuc{display:flex;gap:14px;align-items:center;margin:0 0 18px;padding:13px 16px;border-radius:16px;background:linear-gradient(135deg,#ECFDF3,#F0FDF4);box-shadow:0 0 0 1px #BBF7D0}
    .q-msuc-i{flex:none;width:36px;height:36px;border-radius:11px;background:#fff;color:#15803D;display:grid;place-items:center}.q-msuc-i svg{width:18px;height:18px}
    .q-msuc p{margin:0;flex:1;font-size:13.5px;line-height:1.5;color:var(--ink2)}.q-msuc p b{color:#57534E}
    .q-msuc button{flex:none;border:0;background:none;font:inherit;font-size:13.5px;font-weight:700;color:#15803D;cursor:pointer;white-space:nowrap}
    @media(max-width:560px){.q-msuc{flex-wrap:wrap}.q-msuc button{margin-left:50px}}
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
    @media(max-width:640px){.qd-ov{align-items:flex-end;padding:0}.qd{max-width:none;max-height:92vh;max-height:92dvh;border-radius:20px 20px 0 0;animation:qdm .22s cubic-bezier(.2,.9,.3,1)}@keyframes qdm{from{transform:translateY(40px);opacity:.6}}.qd-ck{grid-template-columns:1fr}.qd-f>*{flex:1;justify-content:center}.qd-f{padding-bottom:calc(14px + env(safe-area-inset-bottom,0px))}.qd-b{min-height:0}.qd-pr b{font-size:28px}}
    .qf-box{padding:0;overflow:hidden}
    .qf-top{display:flex;align-items:center;gap:14px;padding:18px 20px;border-bottom:1px solid var(--line)}
    .qf-ti{width:40px;height:40px;border-radius:12px;background:var(--amber-tint);color:#A86E00;display:grid;place-items:center;flex:none}.qf-ti svg{width:19px;height:19px}
    .qf-top>div{flex:1;min-width:0}.qf-top h3{margin:0;font-size:16px}.qf-top p{margin:2px 0 0;font-size:13px;color:var(--ink3)}
    .qf-doc{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:999px;background:#F5F4F1;color:var(--ink2);box-shadow:inset 0 0 0 1px #E7E4DE;font-size:12.5px;font-weight:700;white-space:nowrap}.qf-doc svg{width:14px;height:14px}.qf-doc.on{background:#FFF4D6;color:#A86E00;box-shadow:inset 0 0 0 1px #FBE3A6}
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

"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { SALDO_DELIVERY_VISIBLE } from "@/lib/saldoDelivery";
import Link from "next/link";
import { ArrowLeft, Radio, RefreshCw, History, ClipboardCheck, Phone, MapPin, Utensils, Bike, ShoppingBag, Check, Trash2, MoreVertical, MapPinned, ChevronLeft, ChevronRight, Calendar, Clock, Flame, Bell, CheckSquare, Truck, MonitorPlay, Wallet, ConciergeBell } from "lucide-react";
import { toast } from "sonner";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { supabase } from "@/lib/supabase";
import { isOrderSoundEnabled, classifyOrderType, getDisabledOrderTypes } from "@/app/pos/lib/orderSound";

const F = "var(--font-display)";
const FB = "var(--font-body)";
const ACCENT = "#F4A623";
const ORANGE = "#f97316", BLUE = "#3b82f6", GREEN = "#22c55e", GRAY = "#9ca3af", RED = "#ef4444";

type Stage = "preparing" | "ready" | "out_for_delivery" | "delivered";

interface PosOrder {
  id: string; restaurantId: string; externalId: string;
  posStatus: string; opsStage: Stage; saleType: string; isDelivery: boolean; tableLabel: string | null;
  customerName: string; customerPhone: string; addressLine: string;
  totalAmount: number; paidAmount: number; tipAmount: number; changeAmount: number; deliveryFee: number; discountAmount: number;
  currency: string; vendorName: string | null; orderReference: string | null;
  items: any; completedAt: string | null; createdAt: string; updatedAt: string; opsDeliveredAt?: string | null;
  assignedTo?: string | null; uberDeliveryId?: string | null; pyaShippingId?: string | null; courier?: any; trackingToken?: string | null;
  customerLat?: number | null; customerLng?: number | null; lastLat?: number | null; lastLng?: number | null;
}

const clp = (n: number) => "$" + Math.round(n || 0).toLocaleString("es-CL");

// Fecha de hoy (YYYY-MM-DD) en hora de Chile.
function chileTodayLocal(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
// Suma días a un YYYY-MM-DD (seguro por zona horaria: mediodía UTC).
function addDaysYmd(ymd: string, days: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const UBER_STATUS_LABEL: Record<string, string> = {
  pending: "Buscando repartidor…",
  pickup: "En camino al local",
  pickup_complete: "Retiró el pedido",
  dropoff: "En camino al cliente",
  delivered: "Entregado",
  canceled: "Cancelado",
  returned: "Devuelto",
};
function courierStatusLabel(provider: string | null, status?: string | null): string {
  if (!status) return provider === "PedidosYa" ? "Solicitado" : "Solicitado";
  return UBER_STATUS_LABEL[status] || status;
}
/** "14:32 · en 8 min" a partir de un ISO de ETA. */
function etaLabel(iso?: string | null): string | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (isNaN(t)) return null;
  const hhmm = new Date(t).toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
  const mins = Math.round((t - Date.now()) / 60000);
  return mins > 0 ? `${hhmm} · en ${mins} min` : hhmm;
}

const STAGE_LABEL: Record<Stage, string> = { preparing: "En preparación", ready: "Listo", out_for_delivery: "En reparto", delivered: "Entregado" };
const STAGE_SHORT: Record<Stage, string> = { preparing: "Preparación", ready: "Listo", out_for_delivery: "Reparto", delivered: "Entregado" };
// Iconos SVG (lucide) consistentes con el resto de la interfaz — sin emojis.
const STAGE_LUCIDE: Record<Stage, any> = { preparing: Flame, ready: Bell, out_for_delivery: Bike, delivered: CheckSquare };
// Las 4 etapas del tablero (columna izquierda estilo deliveryhandroll).
const STAGES: Stage[] = ["preparing", "ready", "out_for_delivery", "delivered"];
const STAGE_ACCENT: Record<Stage, string> = { preparing: ORANGE, ready: GREEN, out_for_delivery: BLUE, delivered: GRAY };

// Un pedido con dirección pero sin monto de delivery se toma como retiro.
function isDeliveryOrder(o: PosOrder): boolean {
  return o.isDelivery && (o.deliveryFee ?? 0) > 0;
}

function nextActions(o: PosOrder): { stage: Stage; label: string; color: string }[] {
  if (o.posStatus === "canceled" || o.opsStage === "delivered") return [];
  if (isDeliveryOrder(o)) {
    // Delivery: cocina solo marca "Listo". El paso a reparto y la entrega los
    // gestiona la app del repartidor (o el courier). Override manual: menú ⋮.
    if (o.opsStage === "preparing") return [{ stage: "ready", label: "Marcar listo", color: GREEN }];
    return [];
  } else {
    // Retiro/mostrador: sin repartidor, el staff avanza el flujo.
    if (o.opsStage === "preparing") return [{ stage: "ready", label: "Marcar listo", color: GREEN }];
    return [{ stage: "delivered", label: "Entregado", color: GRAY }];
  }
}

// `color` = tono base (para el fondo tenue); `deep` = tono profundo para texto/ícono.
function saleBadge(o: PosOrder): { label: string; icon: any; color: string; deep: string } {
  if (isDeliveryOrder(o)) return { label: "Delivery", icon: Bike, color: GREEN, deep: "#15803d" };
  if (o.tableLabel || o.saleType === "dine-in") return { label: o.tableLabel || "Mesa", icon: Utensils, color: BLUE, deep: "#1d4ed8" };
  return { label: "Retiro", icon: ShoppingBag, color: ORANGE, deep: "#c2410c" };
}

function beep() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.frequency.value = 880; o.type = "sine";
    g.gain.setValueAtTime(0.001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    o.start(); o.stop(ctx.currentTime + 0.42);
  } catch { /* noop */ }
}

export default function CentroPedidosPage({
  restaurantId: propRestaurantId,
  backHref = "/panel",
  backLabel = "Panel",
  tomarHref = "/panel/centro-pedidos/tomar-pedidos",
  kdsHref = "/panel/centro-pedidos/kds",
  hideBack = false,
  hideTitle = false,
}: { restaurantId?: string; backHref?: string; backLabel?: string; tomarHref?: string; kdsHref?: string; hideBack?: boolean; hideTitle?: boolean } = {}) {
  const session = useSessionContext();
  // En el POS se pasa el restaurantId por prop (no hay sesión de panel ahí).
  const restaurantId = propRestaurantId ?? session?.selectedRestaurantId;
  const [orders, setOrders] = useState<PosOrder[]>([]);
  // Ids recién eliminados: se filtran de cualquier lista entrante para que un refetch
  // en carrera con el DELETE (o una respuesta cacheada) no haga "reaparecer" el pedido.
  const deletedIds = useRef<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"activos" | "historial">("activos");
  const [fromDate, setFromDate] = useState<string>(() => chileTodayLocal());
  const [toDate, setToDate] = useState<string>(() => chileTodayLocal());
  const [selectedStage, setSelectedStage] = useState<Stage>("preparing");
  const [live, setLive] = useState(false);
  const [flash, setFlash] = useState<Record<string, boolean>>({});
  const [courierBusy, setCourierBusy] = useState<Record<string, boolean>>({});
  const [uberEnabled, setUberEnabled] = useState(true);
  const [pedidosyaEnabled, setPedidosyaEnabled] = useState(true);
  const courierReq = useRef<Set<string>>(new Set());
  const [local, setLocal] = useState<{ lat: number | null; lng: number | null }>({ lat: null, lng: null });
  const [leafletReady, setLeafletReady] = useState(false);
  // Cotización Uber pendiente de confirmación (modal).
  const [uberQuote, setUberQuote] = useState<{ order: PosOrder; fee: number | null; surcharge: number; total: number; durationMin: number | null; quoteId: string | null; balance: number; sufficient: boolean } | null>(null);
  const [quoteLoading, setQuoteLoading] = useState<string | null>(null);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [walletExempt, setWalletExempt] = useState(false);
  const [showWalletBalance, setShowWalletBalance] = useState(false);

  // Saldo prepago de delivery (gate para solicitar repartidores externos).
  useEffect(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/ecommerce/delivery-wallet?restaurantId=${restaurantId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && typeof d.balance === "number") { setWalletBalance(d.balance); setShowWalletBalance(d.showBalance === true); setWalletExempt(d.exempt === true); } })
      .catch(() => {});
  }, [restaurantId]);

  // Carga Leaflet (CDN) una vez, para los mini-mapas en vivo de las tarjetas.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ((window as any).L) { setLeafletReady(true); return; }
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    document.head.appendChild(css);
    const js = document.createElement("script");
    js.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    js.onload = () => setLeafletReady(true);
    document.body.appendChild(js);
  }, []);

  // Flags de couriers externos (para mostrar/ocultar los botones de solicitar).
  useEffect(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/ecommerce/pos-orders/settings?restaurantId=${restaurantId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.config) { setUberEnabled(d.config.uberEnabled !== false); setPedidosyaEnabled(d.config.pedidosyaEnabled !== false); } })
      .catch(() => {});
  }, [restaurantId]);

  const fetchOrders = useCallback(async (silent = false) => {
    if (!restaurantId) return;
    if (!silent) setLoading(true);
    try {
      const r = await fetch(`/api/panel/ecommerce/pos-orders?restaurantId=${restaurantId}&scope=${view}&from=${fromDate}&to=${toDate}`, { cache: "no-store" });
      const d = await r.json();
      if (r.ok && d.orders) {
        setOrders((d.orders as PosOrder[]).filter((o) => !deletedIds.current.has(o.id)));
        if (d.localLat != null || d.localLng != null) setLocal({ lat: d.localLat ?? null, lng: d.localLng ?? null });
      }
    } catch { /* noop */ }
    setLoading(false);
  }, [restaurantId, view, fromDate, toDate]);

  useEffect(() => {
    fetchOrders();
    // Catch-up: un pedido recién tomado (Tomar pedidos) se crea de forma asíncrona
    // (espejo al Centro / ida y vuelta por Toteat); re-consultamos a los pocos segundos
    // para que aparezca sin recargar, por si el evento en vivo llega antes de montar.
    const t1 = setTimeout(() => fetchOrders(true), 2500);
    const t2 = setTimeout(() => fetchOrders(true), 7000);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [fetchOrders]);

  // Tiempo real (Supabase) — sin polling. Refresco por evento.
  useEffect(() => {
    if (!restaurantId) return;
    const channel = supabase
      .channel(`pos-orders-${restaurantId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "PosOrder", filter: `restaurantId=eq.${restaurantId}` }, (payload: any) => {
        const row = payload.new as PosOrder;
        if (payload.eventType === "INSERT") {
          if (deletedIds.current.has(row.id)) return; // no re-agregar un pedido recién borrado
          setOrders((prev) => (prev.some((o) => o.id === row.id) ? prev : [row, ...prev]));
          setFlash((f) => ({ ...f, [row.id]: true }));
          setTimeout(() => setFlash((f) => { const n = { ...f }; delete n[row.id]; return n; }), 6000);
          // Sonido unificado con Config → Sonidos del POS (default ON en el panel):
          // solo un OFF explícito, o silenciar ese tipo de pedido, lo apaga.
          if (isOrderSoundEnabled(true) && !getDisabledOrderTypes().includes(classifyOrderType(row))) beep();
        } else if (payload.eventType === "UPDATE") {
          setOrders((prev) => prev.map((o) => (o.id === row.id ? { ...o, ...row } : o)));
        } else if (payload.eventType === "DELETE") {
          setOrders((prev) => prev.filter((o) => o.id !== (payload.old as any).id));
        }
      })
      .subscribe((status) => setLive(status === "SUBSCRIBED"));

    const onVis = () => { if (document.visibilityState === "visible") fetchOrders(true); };
    const onFocus = () => fetchOrders(true);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onFocus);
    const backup = setInterval(() => fetchOrders(true), 20000); // respaldo (por si el evento en vivo no llega)

    return () => { supabase.removeChannel(channel); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("focus", onFocus); clearInterval(backup); };
  }, [restaurantId, fetchOrders]);

  async function advance(o: PosOrder, stage: Stage) {
    // Optimista
    setOrders((prev) => prev.map((x) => (x.id === o.id ? { ...x, opsStage: stage } : x)));
    try {
      const r = await fetch("/api/panel/ecommerce/pos-orders", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, id: o.id, opsStage: stage }) });
      if (!r.ok) { const d = await r.json().catch(() => ({})); toast.error(d.error || "No se pudo actualizar"); fetchOrders(true); return; }
      // El servidor puede resolver una etapa distinta (ej: retiro con auto-entregar
      // salta de "Listo" a "Entregado"). Aplicamos la etapa final que devuelve.
      const d = await r.json().catch(() => ({}));
      const finalStage = d?.order?.opsStage as Stage | undefined;
      if (finalStage && finalStage !== stage) setOrders((prev) => prev.map((x) => (x.id === o.id ? { ...x, opsStage: finalStage } : x)));
      // El entregado NO se quita: pasa a la etapa "Entregado" del tablero.
    } catch { toast.error("Error de conexión"); fetchOrders(true); }
  }

  async function eliminar(o: PosOrder) {
    if (!restaurantId) return;
    if (!confirm(`¿Eliminar este pedido${o.externalId.startsWith("TEST-") ? " de prueba" : ""}?`)) return;
    deletedIds.current.add(o.id);
    setOrders((prev) => prev.filter((x) => x.id !== o.id));
    try {
      const r = await fetch(`/api/panel/ecommerce/pos-orders?restaurantId=${restaurantId}&id=${o.id}`, { method: "DELETE", cache: "no-store" });
      if (!r.ok) { const d = await r.json().catch(() => ({})); toast.error(d.error || "No se pudo eliminar"); deletedIds.current.delete(o.id); fetchOrders(true); }
      else { setTimeout(() => deletedIds.current.delete(o.id), 20000); } // ya consistente en el server
    } catch { toast.error("Error de conexión"); deletedIds.current.delete(o.id); fetchOrders(true); }
  }

  // Ejecuta la solicitud real del courier (tras confirmar / aceptar la cotización).
  async function doRequestCourier(o: PosOrder, provider: "uber" | "pedidosya", quoteId?: string | null, fee?: number | null) {
    if (!restaurantId) return;
    if (courierReq.current.has(o.id) || o.uberDeliveryId || o.pyaShippingId) return;
    courierReq.current.add(o.id);
    setCourierBusy((s) => ({ ...s, [o.id]: true }));
    const path = provider === "uber" ? "uber" : "pedidosya";
    try {
      const r = await fetch(`/api/panel/ecommerce/pos-orders/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, id: o.id, ...(quoteId ? { quoteId } : {}), ...(fee ? { fee } : {}) }) });
      const d = await r.json();
      if (!r.ok) { toast.error(d.error || "No se pudo solicitar el courier"); return; }
      toast.success(d.alreadyRequested ? "Este pedido ya tenía courier" : (provider === "uber" ? "Uber solicitado" : "PedidosYa solicitado"));
      if (typeof d.balance === "number") setWalletBalance(d.balance);
      fetchOrders(true);
    } catch { toast.error("Error de conexión"); }
    finally {
      courierReq.current.delete(o.id);
      setCourierBusy((s) => { const n = { ...s }; delete n[o.id]; return n; });
    }
  }

  async function requestCourier(o: PosOrder, provider: "uber" | "pedidosya") {
    if (!restaurantId) return;
    if (courierReq.current.has(o.id) || o.uberDeliveryId || o.pyaShippingId) return;
    // PedidosYa: confirmación simple (sin cotización previa).
    if (provider === "pedidosya") {
      if (!confirm("¿Solicitar un repartidor de PedidosYa para este pedido?")) return;
      return doRequestCourier(o, "pedidosya");
    }
    // Uber: primero cotiza y muestra el precio en un modal para aceptar.
    setQuoteLoading(o.id);
    try {
      const r = await fetch(`/api/panel/ecommerce/pos-orders/uber?restaurantId=${restaurantId}&id=${o.id}`);
      const d = await r.json();
      if (!r.ok) { toast.error(d.error || "No se pudo cotizar"); return; }
      if (typeof d.balance === "number") setWalletBalance(d.balance);
      setUberQuote({ order: o, fee: d.fee ?? null, surcharge: d.surcharge ?? 0, total: d.total ?? (d.fee ?? 0), durationMin: d.durationMin ?? null, quoteId: d.quoteId ?? null, balance: d.balance ?? 0, sufficient: d.sufficient !== false });
    } catch { toast.error("Error de conexión"); }
    finally { setQuoteLoading(null); }
  }

  async function cancelCourier(o: PosOrder) {
    if (!restaurantId) return;
    const path = o.uberDeliveryId ? "uber" : "pedidosya";
    if (!confirm("¿Cancelar el courier de este pedido?")) return;
    try {
      const r = await fetch(`/api/panel/ecommerce/pos-orders/${path}?restaurantId=${restaurantId}&id=${o.id}`, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(d.error || "No se pudo cancelar"); return; }
      toast.success("Courier cancelado");
      fetchOrders(true);
    } catch { toast.error("Error de conexión"); }
  }

  return (
    <div style={{ maxWidth: 1240, margin: "0 auto", padding: "0 0 48px" }}>
      {!hideBack && (
        <Link href={backHref} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: FB, fontSize: "0.76rem", color: "var(--adm-text3)", textDecoration: "none", marginBottom: 4 }}>
          <ArrowLeft size={14} /> {backLabel}
        </Link>
      )}

      <div style={{ display: "flex", alignItems: "flex-start", gap: 8, marginBottom: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          {!hideTitle && <h1 style={{ fontFamily: F, fontSize: "1.35rem", fontWeight: 900, letterSpacing: "-0.02em", color: "var(--adm-text)", margin: 0, lineHeight: 1.1 }}>Centro de pedidos</h1>}
          {!hideTitle && <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text2)", margin: "1px 0 0", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>Gestiona tus pedidos en tiempo real</p>}
        </div>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 8px", borderRadius: 999, fontFamily: F, fontSize: "0.66rem", fontWeight: 700, background: live ? "rgba(34,197,94,0.12)" : "var(--adm-hover)", color: live ? GREEN : "var(--adm-text3)", flexShrink: 0, whiteSpace: "nowrap", marginTop: 2 }}>
          <Radio size={11} /> {live ? "En vivo" : "Conectando…"}
        </span>
        {SALDO_DELIVERY_VISIBLE && showWalletBalance && !walletExempt && walletBalance != null && (
          <Link href="/panel/centro-pedidos/saldo" title="Saldo para delivery" style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 10px", borderRadius: 999, fontFamily: F, fontSize: "0.72rem", fontWeight: 800, textDecoration: "none", background: walletBalance <= 0 ? "rgba(239,68,68,0.12)" : "rgba(244,166,35,0.14)", color: walletBalance <= 0 ? RED : "#b45309", flexShrink: 0, whiteSpace: "nowrap", marginTop: 2 }}>
            <Wallet size={12} /> {clp(walletBalance)}
          </Link>
        )}
        <Link href={tomarHref} title="Tomar un pedido" style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 30, padding: "0 12px", borderRadius: 8, border: "none", background: ACCENT, color: "#1a1a1a", fontFamily: F, fontSize: "0.74rem", fontWeight: 800, textDecoration: "none", cursor: "pointer", flexShrink: 0 }}>
          <ConciergeBell size={15} /> Tomar pedidos
        </Link>
        <Link href={kdsHref} title="Pantalla KDS de cocina" style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 30, padding: "0 12px", borderRadius: 8, border: "none", background: "#111827", color: "#fff", fontFamily: F, fontSize: "0.74rem", fontWeight: 800, textDecoration: "none", cursor: "pointer", flexShrink: 0 }}>
          <MonitorPlay size={15} /> KDS
        </Link>
        <button onClick={() => fetchOrders()} title="Refrescar" style={{ width: 30, height: 30, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", cursor: "pointer", flexShrink: 0 }}><RefreshCw size={14} /></button>
      </div>

      {/* Segmented control Activos / Historial */}
      <div style={{ display: "flex", gap: 3, marginBottom: 10, background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)", borderRadius: 10, padding: 3 }}>
        <SegTab active={view === "activos"} onClick={() => setView("activos")} icon={ClipboardCheck} label="Activos" />
        <SegTab active={view === "historial"} onClick={() => setView("historial")} icon={History} label="Historial" />
      </div>

      {/* Selector de fecha — un solo control, admite día único o rango */}
      {(() => {
        const today = chileTodayLocal();
        // Avanza/retrocede la "ventana" completa (manteniendo su largo en días).
        const spanDays = Math.max(1, Math.round((Date.parse(fromDate) - Date.parse(toDate)) / 86400000 * -1) + 1);
        const shiftWindow = (dir: number) => {
          setFromDate((f) => addDaysYmd(f, dir * spanDays));
          setToDate((t) => addDaysYmd(t, dir * spanDays));
        };
        const navBtn: React.CSSProperties = { width: 30, height: 30, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "var(--adm-card)", color: "var(--adm-text2)", cursor: "pointer", flexShrink: 0 };
        const dateInput: React.CSSProperties = { fontFamily: FB, fontSize: "0.78rem", fontWeight: 600, color: "var(--adm-text)", background: "transparent", border: "none", outline: "none", padding: 0, margin: 0, cursor: "pointer", colorScheme: "light dark" as any };
        return (
          <div style={{ display: "flex", gap: 8, marginBottom: 12, alignItems: "center", justifyContent: "center", flexWrap: "wrap" }}>
            <button onClick={() => shiftWindow(-1)} title="Anterior" style={navBtn}><ChevronLeft size={16} /></button>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 8, padding: "6px 11px" }}>
              <Calendar size={15} style={{ color: "var(--adm-text3)", flexShrink: 0 }} />
              <input type="date" aria-label="Desde" value={fromDate} max={toDate} onChange={(e) => { const v = e.target.value || today; setFromDate(v); if (v > toDate) setToDate(v); }} style={dateInput} />
              <span style={{ fontFamily: FB, fontSize: "0.78rem", color: "var(--adm-text3)" }}>→</span>
              <input type="date" aria-label="Hasta" value={toDate} min={fromDate} max={today} onChange={(e) => { const v = e.target.value || today; setToDate(v); if (v < fromDate) setFromDate(v); }} style={dateInput} />
            </div>
            <button onClick={() => shiftWindow(1)} disabled={toDate >= today} title="Siguiente" style={{ ...navBtn, opacity: toDate >= today ? 0.4 : 1, cursor: toDate >= today ? "default" : "pointer" }}><ChevronRight size={16} /></button>
          </div>
        );
      })()}

      {loading ? (
        <p style={{ fontFamily: FB, color: "var(--adm-text3)", padding: 30, textAlign: "center" }}>Cargando pedidos…</p>
      ) : view === "historial" ? (
        orders.length === 0 ? (
          <div style={{ padding: 40, textAlign: "center" }}>
            <p style={{ fontFamily: F, fontSize: "1rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 6px" }}>Sin historial</p>
            <p style={{ fontFamily: FB, fontSize: "0.85rem", color: "var(--adm-text3)", margin: 0 }}>Los pedidos entregados o cancelados aparecerán aquí.</p>
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 10 }}>
            {orders.map((o) => <OrderCard key={o.id} o={o} flash={!!flash[o.id]} onAdvance={advance} onDelete={eliminar} onCourier={requestCourier} onCancelCourier={cancelCourier} courierBusy={!!courierBusy[o.id]} quoting={quoteLoading === o.id} uberEnabled={uberEnabled} pedidosyaEnabled={pedidosyaEnabled} local={local} leafletReady={leafletReady} walletBalance={walletBalance} walletExempt={walletExempt} />)}
          </div>
        )
      ) : (() => {
        // Conteo por etapa (excluye cancelados).
        const counts: Record<Stage, number> = { preparing: 0, ready: 0, out_for_delivery: 0, delivered: 0 };
        for (const o of orders) if (o.posStatus !== "canceled") counts[o.opsStage] = (counts[o.opsStage] || 0) + 1;
        const items = orders.filter((o) => o.opsStage === selectedStage && o.posStatus !== "canceled");
        // Orden: activos (preparación/listo/reparto) por antigüedad (más antiguo
        // primero); entregados por hora de entrega (más reciente primero).
        const ts = (v: string | null | undefined) => (v ? new Date(v).getTime() : 0);
        if (selectedStage === "delivered") {
          items.sort((a, b) => ts(b.opsDeliveredAt || b.completedAt || b.updatedAt) - ts(a.opsDeliveredAt || a.completedAt || a.updatedAt));
        } else {
          items.sort((a, b) => ts(a.createdAt) - ts(b.createdAt));
        }
        return (
          <>
            {/* Chips de etapas — las 4 en una sola fila, ancho igual, sin scroll */}
            <div style={{ display: "flex", gap: 5, marginBottom: 12, width: "100%" }}>
              {STAGES.map((st) => {
                const active = selectedStage === st;
                const c = STAGE_ACCENT[st];
                const Ic = STAGE_LUCIDE[st];
                return (
                  <button
                    key={st}
                    onClick={() => setSelectedStage(st)}
                    title={STAGE_SHORT[st]}
                    style={{
                      flex: "1 1 0", minWidth: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4,
                      padding: "6px 4px", borderRadius: 9, cursor: "pointer",
                      border: `1px solid ${active ? c : "var(--adm-card-border)"}`,
                      background: active ? `${c}14` : "var(--adm-card)",
                      transition: "background .15s, border-color .15s",
                    }}
                  >
                    <Ic size={13} color={active ? c : "var(--adm-text3)"} style={{ flexShrink: 0 }} />
                    <span style={{ fontFamily: F, fontSize: "0.62rem", fontWeight: 800, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: active ? "var(--adm-text)" : "var(--adm-text2)" }}>{STAGE_SHORT[st]}</span>
                    <span style={{ fontFamily: F, fontSize: "0.6rem", fontWeight: 800, minWidth: 15, height: 15, padding: "0 4px", borderRadius: 999, display: "inline-flex", alignItems: "center", justifyContent: "center", background: active ? c : "var(--adm-hover)", color: active ? "#fff" : "var(--adm-text3)", flexShrink: 0 }}>{counts[st]}</span>
                  </button>
                );
              })}
            </div>

            {/* Pedidos de la etapa seleccionada (ancho completo) */}
            {items.length === 0 ? (
              <div style={{ padding: "36px 16px", textAlign: "center", background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14 }}>
                <p style={{ fontFamily: FB, fontSize: "0.84rem", color: "var(--adm-text3)", margin: 0 }}>No hay pedidos en «{STAGE_SHORT[selectedStage]}».</p>
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 10, alignItems: "start" }}>
                {items.map((o) => <OrderCard key={o.id} o={o} flash={!!flash[o.id]} onAdvance={advance} onDelete={eliminar} onCourier={requestCourier} onCancelCourier={cancelCourier} courierBusy={!!courierBusy[o.id]} quoting={quoteLoading === o.id} uberEnabled={uberEnabled} pedidosyaEnabled={pedidosyaEnabled} local={local} leafletReady={leafletReady} walletBalance={walletBalance} walletExempt={walletExempt} />)}
              </div>
            )}
          </>
        );
      })()}

      {/* Modal de cotización Uber: muestra el precio antes de solicitar */}
      {uberQuote && (
        <div onClick={() => setUberQuote(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 360, background: "var(--adm-card)", borderRadius: 16, padding: 22, boxShadow: "0 20px 60px rgba(0,0,0,0.3)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
              <span style={{ width: 30, height: 30, borderRadius: 7, background: "#000", color: "#fff", fontFamily: F, fontSize: "0.9rem", fontWeight: 900, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>U</span>
              <div style={{ fontFamily: F, fontSize: "1rem", fontWeight: 800, color: "var(--adm-text)" }}>Repartidor de Uber</div>
            </div>
            <div style={{ background: "var(--adm-hover)", borderRadius: 12, padding: 16, textAlign: "center", marginBottom: 6 }}>
              <div style={{ fontFamily: FB, fontSize: "0.74rem", color: "var(--adm-text2)", marginBottom: 4 }}>{uberQuote.surcharge > 0 ? "Total a descontar" : "Costo del despacho"}</div>
              <div style={{ fontFamily: F, fontSize: "1.9rem", fontWeight: 900, color: "var(--adm-text)" }}>{uberQuote.fee != null ? clp(uberQuote.total) : "—"}</div>
              {uberQuote.surcharge > 0 && uberQuote.fee != null && (
                <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 8, fontFamily: FB, fontSize: "0.74rem", color: "var(--adm-text2)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}><span>Despacho (courier)</span><span>{clp(uberQuote.fee)}</span></div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}><span>Recargo plataforma</span><span>{clp(uberQuote.surcharge)}</span></div>
                </div>
              )}
              {uberQuote.durationMin != null && <div style={{ fontFamily: FB, fontSize: "0.78rem", color: "var(--adm-text2)", marginTop: 8 }}>🏍️ Llega al local en ~{uberQuote.durationMin} min</div>}
            </div>
            <div style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", textAlign: "center", marginBottom: 12 }}>Pedido {uberQuote.order.orderReference ? `#${uberQuote.order.orderReference}` : uberQuote.order.customerName}</div>
            {/* Saldo prepago (escondido por ahora: src/lib/saldoDelivery.ts) */}
            {SALDO_DELIVERY_VISIBLE && <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9px 12px", borderRadius: 10, background: uberQuote.sufficient ? "var(--adm-hover)" : "#fef2f2", marginBottom: 14 }}>
              <span style={{ fontFamily: FB, fontSize: "0.78rem", color: "var(--adm-text2)" }}>Saldo para delivery</span>
              <span style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 800, color: uberQuote.sufficient ? "var(--adm-text)" : "#dc2626" }}>{clp(uberQuote.balance)}</span>
            </div>}
            {!uberQuote.sufficient && (
              <div style={{ fontFamily: FB, fontSize: "0.78rem", color: "#dc2626", textAlign: "center", marginBottom: 12 }}>
                {SALDO_DELIVERY_VISIBLE ? <>Saldo insuficiente para este despacho. <a href="/panel/centro-pedidos/saldo" style={{ color: "#dc2626", fontWeight: 800 }}>Recargar saldo →</a></> : "Este despacho no está disponible por ahora."}
              </div>
            )}
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={() => setUberQuote(null)} style={{ flex: 1, padding: "11px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", fontFamily: F, fontSize: "0.86rem", fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
              <button disabled={!uberQuote.sufficient} onClick={() => { const q = uberQuote; setUberQuote(null); doRequestCourier(q.order, "uber", q.quoteId, q.fee); }} style={{ flex: 2, padding: "11px", borderRadius: 10, border: "none", background: uberQuote.sufficient ? "#000" : "#9ca3af", color: "#fff", fontFamily: F, fontSize: "0.86rem", fontWeight: 800, cursor: uberQuote.sufficient ? "pointer" : "not-allowed" }}>Solicitar repartidor</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Contador en vivo HH:MM:SS del tiempo transcurrido desde que se creó el pedido.
function ElapsedTimer({ since }: { since: string }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 15000); // minutos: basta refrescar cada 15s
    return () => clearInterval(t);
  }, []);
  const start = new Date(since).getTime();
  const mins = Math.max(0, Math.floor((Date.now() - start) / 60000));
  let label: string;
  if (mins < 60) label = `${mins} min`;
  else if (mins < 1440) { const h = Math.floor(mins / 60), m = mins % 60; label = m ? `${h} h ${m} min` : `${h} h`; }
  else label = `${Math.floor(mins / 1440)} d`;
  // Color según urgencia: <30m gris, 30–60m ámbar, >60m rojo.
  const color = mins >= 60 ? RED : mins >= 30 ? ORANGE : "var(--adm-text2)";
  const bg = mins >= 60 ? "rgba(239,68,68,0.12)" : mins >= 30 ? "rgba(249,115,22,0.12)" : "var(--adm-hover)";
  return (
    <span title="Tiempo desde que se creó el pedido" style={{ display: "inline-flex", alignItems: "center", gap: 3, padding: "2px 7px", borderRadius: 999, fontFamily: F, fontSize: "0.68rem", fontWeight: 800, background: bg, color }}>
      <Clock size={11} /> {label}
    </span>
  );
}

// Mini-mapa en vivo del repartidor dentro de la tarjeta (se expande al tocar).
function CourierMiniMap({ orderId, courier, local, dropoff, leafletReady }: { orderId: string; courier: { lat: number; lng: number }; local: { lat: number; lng: number } | null; dropoff: { lat: number; lng: number } | null; leafletReady: boolean }) {
  const [open, setOpen] = useState(false);
  const mapRef = useRef<any>(null);
  const driverRef = useRef<any>(null);
  const mapId = `mini-map-${orderId}`;

  // Inicializa el mapa al abrir y cuando Leaflet esté listo.
  useEffect(() => {
    if (!open || !leafletReady) return;
    const L = (window as any).L;
    if (!L) return;
    if (!mapRef.current) {
      const el = document.getElementById(mapId);
      if (!el) return;
      mapRef.current = L.map(mapId, { zoomControl: false, attributionControl: false, dragging: true }).setView([courier.lat, courier.lng], 14);
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, maxNativeZoom: 16 }).addTo(mapRef.current);
    }
    const map = mapRef.current;
    const pts: [number, number][] = [];
    // Repartidor (moto).
    const motoIcon = L.divIcon({ html: `<div style="font-size:26px;line-height:1;filter:drop-shadow(0 2px 3px rgba(0,0,0,.4))">🏍️</div>`, className: "", iconSize: [30, 30], iconAnchor: [15, 26] });
    if (!driverRef.current) driverRef.current = L.marker([courier.lat, courier.lng], { icon: motoIcon, zIndexOffset: 1000 }).addTo(map);
    else driverRef.current.setLatLng([courier.lat, courier.lng]);
    pts.push([courier.lat, courier.lng]);
    // Local (El Suculento).
    if (local) {
      const localIcon = L.divIcon({ html: `<div style="width:16px;height:16px;border-radius:50%;background:#F4A623;border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4)"></div>`, className: "", iconSize: [16, 16], iconAnchor: [8, 8] });
      L.marker([local.lat, local.lng], { icon: localIcon }).addTo(map).bindTooltip("Local", { direction: "top" });
      pts.push([local.lat, local.lng]);
    }
    // Destino (cliente).
    if (dropoff) {
      const homeIcon = L.divIcon({ html: `<div style="font-size:18px">🏠</div>`, className: "", iconSize: [18, 18], iconAnchor: [9, 9] });
      L.marker([dropoff.lat, dropoff.lng], { icon: homeIcon }).addTo(map);
      pts.push([dropoff.lat, dropoff.lng]);
    }
    if (pts.length > 1) map.fitBounds(pts, { padding: [28, 28], maxZoom: 15 });
    else map.setView([courier.lat, courier.lng], 14);
    setTimeout(() => map.invalidateSize(), 60);
  }, [open, leafletReady, courier.lat, courier.lng, local, dropoff, mapId]);

  // Limpia el mapa al cerrar/desmontar.
  useEffect(() => () => { if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; driverRef.current = null; } }, []);
  useEffect(() => { if (!open && mapRef.current) { mapRef.current.remove(); mapRef.current = null; driverRef.current = null; } }, [open]);

  return (
    <div onClick={(e) => e.stopPropagation()}>
      <button onClick={() => setOpen((v) => !v)} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: FB, fontSize: "0.74rem", fontWeight: 700, color: BLUE, background: "transparent", border: "none", padding: 0, cursor: "pointer" }}>
        <MapPinned size={13} /> {open ? "Ocultar ubicación" : "Ver ubicación en vivo"}
      </button>
      {open && <div id={mapId} style={{ height: 170, borderRadius: 10, overflow: "hidden", marginTop: 7, border: "1px solid var(--adm-card-border)" }} />}
    </div>
  );
}

function OrderCard({ o, flash, onAdvance, onDelete, onCourier, onCancelCourier, courierBusy, quoting = false, uberEnabled = true, pedidosyaEnabled = true, local, leafletReady = false, walletBalance = null, walletExempt = false }: { o: PosOrder; flash: boolean; onAdvance: (o: PosOrder, s: Stage) => void; onDelete: (o: PosOrder) => void; onCourier: (o: PosOrder, p: "uber" | "pedidosya") => void; onCancelCourier: (o: PosOrder) => void; courierBusy?: boolean; quoting?: boolean; uberEnabled?: boolean; pedidosyaEnabled?: boolean; local?: { lat: number | null; lng: number | null }; leafletReady?: boolean; walletBalance?: number | null; walletExempt?: boolean }) {
  const badge = saleBadge(o);
  const acts = nextActions(o);
  const canceled = o.posStatus === "canceled";
  const isTest = o.externalId.startsWith("TEST-");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false); };
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onEsc);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onEsc); };
  }, [menuOpen]);
  const items: any[] = Array.isArray(o.items) ? o.items : [];
  const hasCourier = !!(o.uberDeliveryId || o.pyaShippingId);
  const courierName = o.uberDeliveryId ? "Uber Direct" : o.pyaShippingId ? "PedidosYa" : null;
  // Se puede solicitar courier desde "En preparación" o "Listo" (a veces se pide
  // con anticipación). Solicitarlo NO cambia la etapa: el paso a reparto lo hace
  // el webhook de Uber/PedidosYa. En reparto ya lo lleva alguien, no se ofrece.
  const canRequestCourier = isDeliveryOrder(o) && !hasCourier && !canceled && (o.opsStage === "preparing" || o.opsStage === "ready") && (uberEnabled || pedidosyaEnabled);
  return (
    <div style={{ background: "var(--adm-card)", border: `1px solid ${flash ? GREEN : "var(--adm-card-border)"}`, boxShadow: flash ? `0 0 0 3px rgba(34,197,94,0.2)` : "none", borderRadius: 12, padding: 11, transition: "box-shadow .3s, border-color .3s" }}>
      {o.vendorName && (
        <p style={{ textAlign: "center", margin: "0 0 6px", fontFamily: FB, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.vendorName}</p>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0, flexWrap: "wrap" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 6, fontFamily: F, fontSize: "0.68rem", fontWeight: 900, letterSpacing: "-0.01em", background: `${badge.color}2e`, color: badge.deep }}>
            <badge.icon size={12} strokeWidth={2.6} /> {badge.label}
          </span>
          {flash && <span style={{ fontFamily: F, fontSize: "0.6rem", fontWeight: 900, color: "#fff", background: GREEN, borderRadius: 999, padding: "1px 6px" }}>NUEVO</span>}
          {canceled && <span style={{ fontFamily: F, fontSize: "0.6rem", fontWeight: 900, color: "#fff", background: RED, borderRadius: 999, padding: "1px 6px" }}>CANCELADO</span>}
          {isTest && <span style={{ fontFamily: F, fontSize: "0.6rem", fontWeight: 900, color: "#fff", background: BLUE, borderRadius: 999, padding: "1px 6px" }}>PRUEBA</span>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
        {o.opsStage !== "delivered" && !canceled && <ElapsedTimer since={o.createdAt} />}
        <div ref={menuRef} style={{ position: "relative" }}>
          <button onClick={() => setMenuOpen((v) => !v)} title="Opciones" aria-label="Opciones" style={{ width: 24, height: 24, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 7, border: "none", background: menuOpen ? "var(--adm-hover)" : "transparent", color: "var(--adm-text3)", cursor: "pointer" }}><MoreVertical size={15} /></button>
          {menuOpen && (
            <div style={{ position: "absolute", top: 30, right: 0, zIndex: 30, minWidth: 190, background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 11, boxShadow: "0 10px 30px rgba(0,0,0,0.22)", padding: 6, display: "flex", flexDirection: "column", gap: 1 }}>
              <span style={{ fontFamily: F, fontSize: "0.66rem", fontWeight: 800, letterSpacing: "0.04em", textTransform: "uppercase", color: "var(--adm-text3)", padding: "6px 8px 3px" }}>Mover a etapa</span>
              {STAGES.map((st) => {
                const current = st === o.opsStage;
                const Ic = STAGE_LUCIDE[st];
                return (
                  <button
                    key={st}
                    disabled={current}
                    onClick={() => { onAdvance(o, st); setMenuOpen(false); }}
                    style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left", padding: "8px 8px", borderRadius: 8, border: "none", background: current ? "var(--adm-hover)" : "transparent", color: current ? "var(--adm-text3)" : "var(--adm-text)", fontFamily: FB, fontSize: "0.82rem", fontWeight: 600, cursor: current ? "default" : "pointer" }}
                    onMouseEnter={(e) => { if (!current) e.currentTarget.style.background = "var(--adm-hover)"; }}
                    onMouseLeave={(e) => { if (!current) e.currentTarget.style.background = "transparent"; }}
                  >
                    <Ic size={15} color={current ? "var(--adm-text3)" : STAGE_ACCENT[st]} style={{ flexShrink: 0 }} />
                    <span style={{ flex: 1 }}>{STAGE_LABEL[st]}</span>
                    {current && <span style={{ fontSize: "0.66rem", color: "var(--adm-text3)" }}>actual</span>}
                  </button>
                );
              })}
              {o.trackingToken && (
                <>
                  <div style={{ height: 1, background: "var(--adm-card-border)", margin: "4px 2px" }} />
                  <a
                    href={`/track/${o.trackingToken}`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setMenuOpen(false)}
                    style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left", padding: "8px 8px", borderRadius: 8, border: "none", background: "transparent", color: "var(--adm-text)", fontFamily: FB, fontSize: "0.82rem", fontWeight: 600, cursor: "pointer", textDecoration: "none" }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = "var(--adm-hover)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
                  >
                    <MapPinned size={14} /> Ver seguimiento
                  </a>
                </>
              )}
              <div style={{ height: 1, background: "var(--adm-card-border)", margin: "4px 2px" }} />
              <button
                onClick={() => { setMenuOpen(false); onDelete(o); }}
                style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left", padding: "8px 8px", borderRadius: 8, border: "none", background: "transparent", color: RED, fontFamily: FB, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}
                onMouseEnter={(e) => { e.currentTarget.style.background = `${RED}14`; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
              >
                <Trash2 size={14} /> Eliminar pedido
              </button>
            </div>
          )}
        </div>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
        <p style={{ fontFamily: F, fontSize: "0.92rem", fontWeight: 900, letterSpacing: "-0.01em", color: "var(--adm-text)", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.customerName || (o.orderReference ? `#${o.orderReference}` : "Pedido")}</p>
        <span style={{ fontFamily: F, fontSize: "0.86rem", fontWeight: 800, color: ACCENT, flexShrink: 0 }}>{clp(o.totalAmount)}</span>
      </div>

      {(o.customerPhone || o.addressLine) && (
        <div style={{ marginTop: 3, display: "flex", flexDirection: "column", gap: 1 }}>
          {o.customerPhone && <a href={`tel:${o.customerPhone}`} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text2)", textDecoration: "none" }}><Phone size={11} style={{ flexShrink: 0 }} /> {o.customerPhone}</a>}
          {o.addressLine && <span style={{ display: "inline-flex", alignItems: "flex-start", gap: 5, fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text2)" }}><MapPin size={11} style={{ marginTop: 2, flexShrink: 0 }} /> {o.addressLine}</span>}
        </div>
      )}

      {/* Repartidor propio (el de Uber/PedidosYa se muestra en el bloque de courier). */}
      {o.assignedTo && (o.opsStage === "out_for_delivery" || o.opsStage === "delivered") && (
        <div style={{ marginTop: 6 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: F, fontSize: "0.74rem", fontWeight: 800, color: BLUE, background: `${BLUE}14`, borderRadius: 7, padding: "3px 8px" }}>
            <Bike size={12} /> Repartidor: {o.assignedTo}
          </span>
        </div>
      )}

      {items.length > 0 && (
        <div style={{ marginTop: 6, paddingTop: 6, borderTop: "1px solid var(--adm-card-border)", display: "flex", flexDirection: "column", gap: 2 }}>
          {items.slice(0, 6).map((ln, i) => {
            const qty = Number(ln?.quantity ?? ln?.qty ?? 1) || 1;
            const name = String(ln?.productName ?? ln?.name ?? ln?.dishName ?? "Ítem");
            return <div key={i} style={{ fontFamily: FB, fontSize: "0.73rem", lineHeight: 1.35, color: "var(--adm-text2)" }}><strong style={{ color: "var(--adm-text)" }}>{qty}×</strong> {name}</div>;
          })}
          {items.length > 6 && <div style={{ fontFamily: FB, fontSize: "0.7rem", color: "var(--adm-text3)" }}>+{items.length - 6} más…</div>}
        </div>
      )}

      {(o.tipAmount > 0 || o.changeAmount > 0 || o.deliveryFee > 0) && (
        <div style={{ marginTop: 6, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          {o.deliveryFee > 0 && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: FB, fontSize: "0.74rem", fontWeight: 700, color: "var(--adm-text2)" }}>
              <Truck size={13} style={{ color: "var(--adm-text3)", flexShrink: 0 }} /> <span style={{ fontFamily: FB, fontWeight: 700 }}>Envío</span> <span style={{ fontFamily: FB, fontWeight: 700, color: "var(--adm-text)" }}>{clp(o.deliveryFee)}</span>
            </span>
          )}
          {o.tipAmount > 0 && <Chip label={`Propina ${clp(o.tipAmount)}`} color={GREEN} />}
          {o.changeAmount > 0 && <Chip label={`Vuelto ${clp(o.changeAmount)}`} color={ORANGE} />}
        </div>
      )}

      {acts.length > 0 && (
        <div style={{ marginTop: 8, display: "flex", gap: 6 }}>
          {acts.map((a) => (
            <button key={a.stage} onClick={() => onAdvance(o, a.stage)} style={{ flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, padding: "8px 10px", borderRadius: 8, border: "none", background: a.color, color: "#fff", fontFamily: F, fontSize: "0.78rem", fontWeight: 800, cursor: "pointer" }}>
              <Check size={13} /> {a.label}
            </button>
          ))}
        </div>
      )}

      {/* Courier externo (Uber / PedidosYa) para pedidos de delivery */}
      {hasCourier ? (() => {
        const c = o.courier || {};
        const pickEta = etaLabel(c.pickupEta);
        const dropEta = etaLabel(c.eta);
        return (
        <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid var(--adm-card-border)", display: "flex", flexDirection: "column", gap: 7 }}>
          {/* Repartidor + estado */}
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {c.courierImg
              ? <img src={c.courierImg} alt="" style={{ width: 30, height: 30, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
              : <span style={{ width: 30, height: 30, borderRadius: "50%", background: "rgba(124,58,237,0.12)", display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Bike size={15} color="#7c3aed" /></span>}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: F, fontSize: "0.8rem", fontWeight: 800, color: "var(--adm-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.courierName || courierName}</div>
              <div style={{ fontFamily: FB, fontSize: "0.7rem", color: "#7c3aed", fontWeight: 700 }}>{courierName} · {courierStatusLabel(courierName, c.status)}</div>
            </div>
            {c.courierPhone && <a href={`tel:${c.courierPhone}`} onClick={(e) => e.stopPropagation()} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "5px 9px", borderRadius: 8, border: "1px solid var(--adm-card-border)", color: "var(--adm-text2)", fontFamily: F, fontSize: "0.72rem", fontWeight: 700, textDecoration: "none" }}><Phone size={12} /> Llamar</a>}
          </div>

          {/* ETAs */}
          {(pickEta || dropEta) && (
            <div style={{ display: "flex", flexDirection: "column", gap: 2, fontFamily: FB, fontSize: "0.74rem", color: "var(--adm-text2)" }}>
              {pickEta && <span>🏍️ Llega al local: <strong style={{ color: "var(--adm-text)" }}>{pickEta}</strong></span>}
              {dropEta && <span>🏠 Llega al cliente: <strong style={{ color: "var(--adm-text)" }}>{dropEta}</strong></span>}
            </div>
          )}

          {/* Códigos (PIN) */}
          {(c.pickupPin || c.dropoffPin) && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {c.pickupPin && <span style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text2)", background: "var(--adm-hover)", borderRadius: 7, padding: "4px 9px" }}>🔑 Código local: <strong style={{ fontFamily: "monospace", color: "var(--adm-text)", letterSpacing: "1px" }}>{c.pickupPin}</strong></span>}
              {c.dropoffPin && <span style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text2)", background: "var(--adm-hover)", borderRadius: 7, padding: "4px 9px" }}>🔑 Código cliente: <strong style={{ fontFamily: "monospace", color: "var(--adm-text)", letterSpacing: "1px" }}>{c.dropoffPin}</strong></span>}
            </div>
          )}
          {c.dropoffPin && <span style={{ fontFamily: FB, fontSize: "0.66rem", color: "var(--adm-text3)" }}>El cliente le da el <strong>código cliente</strong> al repartidor (respaldo si no le llegó).</span>}

          {/* Mini-mapa en vivo: ubicación del repartidor */}
          {c.location && o.opsStage !== "delivered" && c.status !== "canceled" && (
            <CourierMiniMap
              orderId={o.id}
              courier={c.location}
              local={local && local.lat != null && local.lng != null ? { lat: local.lat, lng: local.lng } : null}
              dropoff={o.customerLat != null && o.customerLng != null ? { lat: o.customerLat, lng: o.customerLng } : null}
              leafletReady={leafletReady}
            />
          )}

          {/* Seguir / cancelar */}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {(o.trackingToken || c.trackingUrl) && <a href={o.trackingToken ? `/track/${o.trackingToken}` : c.trackingUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} style={{ fontFamily: FB, fontSize: "0.74rem", color: BLUE, textDecoration: "none", fontWeight: 700 }}>Ver seguimiento →</a>}
            {o.opsStage !== "delivered" && c.status !== "canceled" && <button onClick={() => onCancelCourier(o)} style={{ marginLeft: "auto", fontFamily: FB, fontSize: "0.72rem", color: RED, background: "transparent", border: "none", cursor: "pointer" }}>Cancelar courier</button>}
          </div>
        </div>
        );
      })() : canRequestCourier ? (
        (!walletExempt && walletBalance != null && walletBalance <= 0) ? (
          <div style={{ marginTop: 8, padding: "9px 10px", borderRadius: 10, background: "#fef2f2", border: "1px solid #fecaca" }}>
            <span style={{ display: "block", fontFamily: F, fontSize: "0.72rem", fontWeight: 800, color: "#dc2626", marginBottom: 2 }}>{SALDO_DELIVERY_VISIBLE ? "Sin saldo para delivery" : "Repartidor no disponible por ahora"}</span>
            {SALDO_DELIVERY_VISIBLE && <><span style={{ fontFamily: FB, fontSize: "0.68rem", color: "var(--adm-text2)" }}>Recarga para solicitar repartidores. </span>
            <a href="/panel/centro-pedidos/saldo" onClick={(e) => e.stopPropagation()} style={{ fontFamily: FB, fontSize: "0.68rem", fontWeight: 800, color: "#dc2626", textDecoration: "none" }}>Recargar →</a></>}
          </div>
        ) : (
        <div style={{ marginTop: 8, padding: "8px 9px", borderRadius: 10, background: "var(--adm-hover)" }}>
          <span style={{ display: "block", fontFamily: FB, fontSize: "0.68rem", fontWeight: 600, color: "var(--adm-text2)", marginBottom: 6 }}>{quoting ? "Cotizando…" : courierBusy ? "Solicitando…" : "Solicitar:"}</span>
          <div style={{ display: "flex", gap: 6 }}>
            {uberEnabled && (
              <button disabled={courierBusy || quoting} onClick={() => onCourier(o, "uber")} style={{ flex: 1, minWidth: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "6px 8px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "var(--adm-card)", color: "var(--adm-text)", fontFamily: F, fontSize: "0.74rem", fontWeight: 700, whiteSpace: "nowrap", cursor: (courierBusy || quoting) ? "wait" : "pointer", opacity: (courierBusy || quoting) ? 0.5 : 1, boxShadow: "0 1px 3px rgba(0,0,0,0.14)" }}>
                <span style={{ width: 16, height: 16, borderRadius: 4, background: "#000", color: "#fff", fontFamily: F, fontSize: "0.62rem", fontWeight: 900, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>U</span>
                Uber Direct
              </button>
            )}
            {pedidosyaEnabled && (
              <button disabled={courierBusy} onClick={() => onCourier(o, "pedidosya")} style={{ flex: 1, minWidth: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "6px 8px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "var(--adm-card)", color: "var(--adm-text)", fontFamily: F, fontSize: "0.74rem", fontWeight: 700, whiteSpace: "nowrap", cursor: courierBusy ? "wait" : "pointer", opacity: courierBusy ? 0.5 : 1, boxShadow: "0 1px 3px rgba(0,0,0,0.14)" }}>
                <span style={{ width: 16, height: 16, borderRadius: 4, background: "#E4002B", color: "#fff", fontFamily: F, fontSize: "0.62rem", fontWeight: 900, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>P</span>
                PedidosYa
              </button>
            )}
          </div>
        </div>
        )
      ) : null}
    </div>
  );
}

function Chip({ label, color }: { label: string; color?: string }) {
  return <span style={{ fontFamily: FB, fontSize: "0.7rem", fontWeight: 700, color: color || "var(--adm-text2)", background: color ? `${color}1a` : "var(--adm-hover)", borderRadius: 6, padding: "2px 7px" }}>{label}</span>;
}

function SegTab({ active, onClick, icon: Icon, label }: { active: boolean; onClick: () => void; icon: any; label: string }) {
  return (
    <button onClick={onClick} style={{ flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "7px 10px", borderRadius: 8, cursor: "pointer", fontFamily: F, fontSize: "0.8rem", fontWeight: 800, border: "none", background: active ? ACCENT : "transparent", color: active ? "#fff" : "var(--adm-text2)", boxShadow: active ? "0 1px 3px rgba(0,0,0,0.12)" : "none", transition: "background .15s" }}>
      <Icon size={15} /> {label}
    </button>
  );
}

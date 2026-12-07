"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowLeft, ClipboardList, MapPin, Store, RefreshCw, X, History, ListChecks, Bike, Phone, ExternalLink, Search, Calendar, Printer, Copy, ChevronRight, CheckCircle2, Power, PowerOff, Clock } from "lucide-react";
import { toast } from "sonner";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { supabase } from "@/lib/supabase";
import { isOrderSoundEnabled } from "@/app/pos/lib/orderSound";
import ComandaPrinter from "@/components/ecommerce/ComandaPrinter";
import { juntarOpciones } from "@/lib/modificadores/texto";

const F = "var(--font-display)";
const FB = "var(--font-body)";
const ACCENT = "#F4A623";
const ORANGE = "#f97316", BLUE = "#3b82f6", GOLD = "#F4A623", GREEN = "#22c55e", GRAY = "#9ca3af", RED = "#ef4444";

type OrderStatus = "PENDING" | "ACCEPTED" | "PREPARING" | "IN_DELIVERY" | "READY" | "DONE" | "CANCELLED";

interface OrderItem { dishName?: string; name?: string; quantity: number; unitTotal?: number; unit_price?: number; selectedOptions?: { optionName: string }[] }
interface Order {
  id: string; restaurantId?: string; orderNumber?: number | null; customerName: string; customerPhone: string; customerEmail?: string | null;
  orderType: "PICKUP" | "DELIVERY"; deliveryAddress: string | null; paymentMethod: string; paymentStatus: string; paymentGateway?: string | null;
  items: OrderItem[]; total: number; deliveryFee?: number; discount?: number; couponCode?: string | null;
  notes: string | null; status: OrderStatus; createdAt: string; toteatOrderId?: string | null; posError?: string | null; cancellationReason?: string | null;
  source?: string | null; channel?: string | null; fromApp?: boolean;
  scheduledFor?: string | null; scheduledReleasedAt?: string | null;
  webpayToken?: string | null; webpayBuyOrder?: string | null; webpayPaymentType?: string | null; flowToken?: string | null;
  deliveryLat?: number | null; deliveryLng?: number | null;
  uberDeliveryId?: string | null;
  courier?: CourierInfo | null;
  statusHistory?: { status: string; ts: string; category?: string; reason?: string; responseCode?: number | null; trStatus?: string | null; secondsOnForm?: number | null }[];
}

interface CourierInfo {
  source?: string | null; // "deliveryhandroll" cuando lo gestiona DH; ausente/otro = Uber Direct
  statusLabel?: string | null; // etiqueta de estado ya traducida (DH)
  deliveryId: string; status: string; trackingUrl: string | null; fee: number | null; eta: string | null;
  courierName: string | null; courierPhone: string | null; courierVehicle: string | null; courierImg: string | null;
  location: { lat: number; lng: number } | null; proofPhotoUrl: string | null; updatedAt: string;
}

const UBER_STATUS_LABEL: Record<string, string> = {
  pending: "Buscando repartidor…", pickup: "Repartidor yendo al local", pickup_complete: "Pedido retirado",
  dropoff: "En camino al cliente", delivered: "Entregado", canceled: "Cancelado", returned: "Devuelto",
};

const STATUS_LABEL: Record<OrderStatus, string> = { PENDING: "Nuevo", ACCEPTED: "Aceptado", PREPARING: "Preparando", IN_DELIVERY: "En reparto", READY: "Listo", DONE: "Entregado", CANCELLED: "Cancelado" };
const STATUS_COLOR: Record<OrderStatus, string> = { PENDING: ORANGE, ACCEPTED: BLUE, PREPARING: GOLD, IN_DELIVERY: GREEN, READY: GREEN, DONE: GRAY, CANCELLED: RED };
const STATUS_ORDER: OrderStatus[] = ["PENDING", "ACCEPTED", "PREPARING", "IN_DELIVERY", "READY", "DONE", "CANCELLED"];
// Activos: solo estados en curso/terminados OK. Cancelado (y los intentos de
// pago) van únicamente a Historial.
const ACTIVE_STATUSES: OrderStatus[] = ["PENDING", "ACCEPTED", "PREPARING", "IN_DELIVERY", "READY"];
const NEXT_ACTIONS: Record<OrderStatus, { status: OrderStatus; label: string; color: string }[]> = {
  PENDING: [{ status: "ACCEPTED", label: "Aceptar", color: BLUE }, { status: "CANCELLED", label: "Rechazar", color: RED }],
  ACCEPTED: [{ status: "PREPARING", label: "Preparando", color: GOLD }, { status: "CANCELLED", label: "Cancelar pedido", color: RED }],
  PREPARING: [{ status: "IN_DELIVERY", label: "En reparto", color: GREEN }, { status: "READY", label: "Listo", color: GREEN }, { status: "CANCELLED", label: "Cancelar pedido", color: RED }],
  IN_DELIVERY: [{ status: "DONE", label: "Entregado", color: GRAY }],
  READY: [{ status: "DONE", label: "Entregado", color: GRAY }],
  DONE: [], CANCELLED: [],
};

const PAY_LABEL: Record<string, string> = { webpay: "Webpay", flow: "Flow", mercadopago: "MercadoPago", efectivo: "Efectivo", transferencia: "Transferencia", tarjeta: "Tarjeta" };
const ONLINE_METHODS = ["webpay", "flow", "mercadopago"];
const isOnline = (o: Order) => ONLINE_METHODS.includes(o.paymentMethod) || !!o.paymentGateway;
// Pedido tomado manualmente (tomador de pedidos), marcado explícitamente al crearse.
// NO se infiere por el medio de pago (un local puede ofrecer efectivo/tarjeta en su tienda).
const isManual = (o: Order) => o.channel === "manual";
const isAttempt = (o: Order) => isOnline(o) && o.paymentStatus !== "paid" && o.paymentStatus !== "refunded" && o.paymentStatus !== "partial_refund"; // intento de pago no completado
function payInfo(o: Order): { label: string; color: string } {
  if (o.paymentStatus === "refunded") return { label: "Reembolsado", color: "#8b5cf6" };
  if (o.paymentStatus === "partial_refund") return { label: "Reembolso parcial", color: "#8b5cf6" };
  if (o.paymentStatus === "paid") return { label: "Pagado", color: GREEN };
  if (o.paymentStatus === "failed") return { label: "Pago fallido", color: RED };
  if (isOnline(o)) return { label: "Pago pendiente", color: ORANGE };
  return { label: "Por pagar", color: GRAY };
}
const PAYFAIL_CAT: Record<string, string> = {
  user_aborted: "El cliente canceló el pago",
  timeout: "Se agotó el tiempo del pago",
  rejected_by_bank: "Rechazado por el banco emisor",
  commit_error: "Error al confirmar con Webpay",
  abandoned: "El cliente no completó el pago",
};
// Motivo del "Pago fallido" tomado del último PAYMENT_LOG (lo registra el retorno de Webpay).
function payFailInfo(o: Order): { title: string; detail: string } | null {
  if (o.paymentStatus !== "failed") return null;
  const hist = Array.isArray(o.statusHistory) ? o.statusHistory : [];
  const log = [...hist].reverse().find((h) => h.status === "PAYMENT_LOG");
  if (!log) return null;
  const title = (log.category && PAYFAIL_CAT[log.category]) || log.reason || "Pago no completado";
  const parts: string[] = [];
  if (log.reason && log.reason !== title) parts.push(log.reason);
  if (log.responseCode != null) parts.push(`código ${log.responseCode}`);
  if (log.secondsOnForm != null) parts.push(`${log.secondsOnForm}s en el formulario`);
  return { title, detail: parts.join(" · ") };
}

const fmt = (n: number) => `$${Math.round(n || 0).toLocaleString("es-CL")}`;
function relativeTime(iso: string) {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "hace un momento";
  if (mins < 60) return `hace ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `hace ${hrs}h`;
  return new Date(iso).toLocaleDateString("es-CL", { day: "numeric", month: "short" });
}
const fmtFull = (iso: string) => new Date(iso).toLocaleString("es-CL", { day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });

export default function EcommercePedidosPage() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [orders, setOrders] = useState<Order[]>([]);
  const [view, setView] = useState<"activos" | "historial" | "pagados">("activos");
  const [statusFilter, setStatusFilter] = useState<"todos" | OrderStatus>("todos");
  const [hideManual, setHideManual] = useState(true); // oculta pedidos del tomador manual
  const [query, setQuery] = useState("");
  const [dateFrom, setDateFrom] = useState(""); // YYYY-MM-DD (local)
  const [dateTo, setDateTo] = useState(""); // YYYY-MM-DD (local)
  const [loading, setLoading] = useState(true);
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<Order | null>(null);
  const [live, setLive] = useState(false);
  const [uberEnabled, setUberEnabled] = useState(false);
  const [mapsKey, setMapsKey] = useState<string | null>(null);
  const [customDomain, setCustomDomain] = useState<string | null>(null);
  const [showWebpayToken, setShowWebpayToken] = useState(false);
  const [printMode, setPrintMode] = useState<"off" | "manual" | "auto">("off");
  const [agentEnabled, setAgentEnabled] = useState(false); // agente de impresión local (ESC/POS)
  const [paperWidth, setPaperWidth] = useState<58 | 80>(80);
  const [printOrder, setPrintOrder] = useState<Order | null>(null);
  const [pauseOpen, setPauseOpen] = useState(false); // modal cerrar web
  const [paused, setPaused] = useState(false); // web cerrada momentáneamente
  const [pausedUntil, setPausedUntil] = useState<string | null>(null); // "YYYY-MM-DDTHH:MM"
  const [pauseBusy, setPauseBusy] = useState(false);
  const printModeRef = useRef<"off" | "manual" | "auto">("off");
  const knownPendingRef = useRef<Set<string>>(new Set());
  const firstLoadRef = useRef(true);
  const storeName = session?.restaurants.find((r) => r.id === restaurantId)?.name || "";
  const storeSlug = session?.restaurants.find((r) => r.id === restaurantId)?.slug || null;

  useEffect(() => { printModeRef.current = printMode; }, [printMode]);

  // Config de impresión de comandas (owner en Configuración → Impresión)
  useEffect(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/ecommerce/settings?restaurantId=${restaurantId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.config) { setPrintMode(d.config.printMode ?? "off"); setPaperWidth(d.config.printPaperWidth === 58 ? 58 : 80); setAgentEnabled(!!d.config.printToken); } })
      .catch(() => {});
  }, [restaurantId]);


  useEffect(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/ecommerce/status?restaurantId=${restaurantId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) { setUberEnabled(!!d.integrations?.uberDirect); setMapsKey(d.googleMapsKey || null); setShowWebpayToken(!!d.showWebpayToken); setCustomDomain(d.customDomain || null); } })
      .catch(() => {});
  }, [restaurantId]);

  // Estado de pausa manual (web cerrada momentáneamente)
  const loadPause = useCallback(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/ecommerce/pause?restaurantId=${restaurantId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) { setPaused(!!d.paused); setPausedUntil(d.until || null); } })
      .catch(() => {});
  }, [restaurantId]);
  useEffect(() => { loadPause(); }, [loadPause]);

  async function applyPause(opts: { minutes?: number; restOfDay?: boolean; indefinite?: boolean; reopen?: boolean }) {
    if (!restaurantId || pauseBusy) return;
    setPauseBusy(true);
    try {
      const res = await fetch("/api/panel/ecommerce/pause", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId, ...opts }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(d.error || "No se pudo aplicar"); setPauseBusy(false); return; }
      setPaused(!!d.paused); setPausedUntil(d.until || null);
      setPauseOpen(false);
      toast.success(opts.reopen ? "Web reabierta" : `Web cerrada ${pauseUntilText(d.until)}`);
    } catch { toast.error("Error de conexión"); }
    setPauseBusy(false);
  }

  async function requestCourier(id: string) {
    try {
      const res = await fetch("/api/panel/ecommerce/uber/request", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId: id }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(d.error || "No se pudo solicitar el repartidor"); return; }
      setOrders((os) => os.map((o) => (o.id === id ? { ...o, uberDeliveryId: d.courier?.deliveryId ?? o.uberDeliveryId, courier: d.courier ?? o.courier } : o)));
      setDetail((dd) => (dd && dd.id === id ? { ...dd, uberDeliveryId: d.courier?.deliveryId ?? dd.uberDeliveryId, courier: d.courier ?? dd.courier } : dd));
      toast.success("Repartidor solicitado a Uber");
    } catch { toast.error("Error de conexión"); }
  }

  const beep = () => {
    try {
      const AC = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
      const Ctx = AC.AudioContext || AC.webkitAudioContext; if (!Ctx) return;
      const ctx = new Ctx(); const o = ctx.createOscillator(); const g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination); o.frequency.value = 880; g.gain.value = 0.12;
      o.start(); o.stop(ctx.currentTime + 0.18);
    } catch {}
  };

  // Avisa (beep + resalta + salta a Activos) por un pedido PENDING realmente nuevo.
  // Idempotente vía knownPendingRef, así el poll de respaldo no duplica el beep del socket.
  const notifyNew = useCallback((o: Order, jump = true) => {
    if (o.status !== "PENDING" || isAttempt(o) || knownPendingRef.current.has(o.id)) return;
    knownPendingRef.current.add(o.id);
    // Sonido unificado con Config → Sonidos del POS (default ON aquí): un OFF explícito lo silencia.
    if (isOrderSoundEnabled(true)) beep();
    setNewIds((s) => new Set([...s, o.id]));
    if (jump) { setView("activos"); setStatusFilter("todos"); }
    if (printModeRef.current === "auto") setPrintOrder(o); // impresión automática de comanda
  }, []);

  const fetchOrders = useCallback(async (announce = false) => {
    if (!restaurantId) return;
    try {
      const res = await fetch(`/api/panel/orders?restaurantId=${restaurantId}&source=ecommerce`);
      if (!res.ok) return;
      const data = await res.json();
      const fetched: Order[] = data.orders || [];
      if (announce && !firstLoadRef.current) fetched.forEach((o) => notifyNew(o));
      // Sembrar los PENDING conocidos en la primera carga (sin sonar) para no avisar de lo viejo.
      if (firstLoadRef.current) fetched.forEach((o) => { if (o.status === "PENDING" && !isAttempt(o)) knownPendingRef.current.add(o.id); });
      firstLoadRef.current = false;
      setOrders(fetched);
      setDetail((d) => (d ? fetched.find((o) => o.id === d.id) ?? d : null));
    } catch {} finally { setLoading(false); }
  }, [restaurantId, notifyNew]);

  // Push en tiempo real vía Supabase Realtime (WebSocket) sobre la tabla OnlineOrder.
  useEffect(() => {
    if (!restaurantId) return;
    fetchOrders(false);

    const upsert = (row: Order) => {
      setOrders((prev) => {
        const i = prev.findIndex((o) => o.id === row.id);
        if (i === -1) return [row, ...prev];
        const next = prev.slice(); next[i] = { ...next[i], ...row }; return next;
      });
      setDetail((d) => (d && d.id === row.id ? { ...d, ...row } : d));
    };

    const channel = supabase
      .channel(`ecommerce-orders-${restaurantId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "OnlineOrder", filter: `restaurantId=eq.${restaurantId}` }, (payload) => {
        const row = payload.new as Order;
        if (!row || row.source !== "ecommerce") return; // solo pedidos del pilar ecommerce
        if (payload.eventType === "INSERT") { upsert(row); notifyNew(row); }
        else if (payload.eventType === "UPDATE") { upsert(row); if (row.status !== "PENDING") knownPendingRef.current.delete(row.id); }
        else if (payload.eventType === "DELETE") { const old = payload.old as Order; setOrders((p) => p.filter((o) => o.id !== old.id)); }
      })
      .subscribe((status) => setLive(status === "SUBSCRIBED"));

    // Poll de respaldo lento (45s): red de seguridad si el socket se cae silenciosamente.
    const t = setInterval(() => fetchOrders(true), 45000);
    // Al volver a la pestaña (foco/visible) refrescamos de inmediato: en segundo plano el
    // navegador frena el websocket y el poll de 45s, así que el pago podía verse atrasado
    // uno o dos minutos. Con esto el estado (p.ej. "Pagado") se pone al día al mirar la pestaña.
    const onVis = () => { if (document.visibilityState === "visible") fetchOrders(true); };
    const onFocus = () => fetchOrders(true);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      supabase.removeChannel(channel);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onFocus);
    };
  }, [restaurantId, fetchOrders, notifyNew]);

  async function updateStatus(id: string, status: OrderStatus, reason?: string) {
    try {
      const res = await fetch("/api/panel/orders", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId: id, status, cancellationReason: reason }) });
      if (!res.ok) { const d = await res.json().catch(() => ({})); toast.error(d.error || "No se pudo actualizar"); return; }
      setNewIds((s) => { const n = new Set(s); n.delete(id); return n; });
      setOrders((os) => os.map((o) => (o.id === id ? { ...o, status } : o)));
      setDetail((d) => (d && d.id === id ? { ...d, status } : d));
      toast.success(`Pedido ${STATUS_LABEL[status].toLowerCase()}`);
    } catch { toast.error("Error de conexión"); }
  }

  // Pruebas: fija cualquier estado (incluso retroceder) para re-probar
  // notificaciones/isla sin crear pedidos nuevos.
  async function forceStatus(id: string, status: OrderStatus) {
    try {
      const res = await fetch("/api/panel/orders", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId: id, status, force: true }) });
      if (!res.ok) { const d = await res.json().catch(() => ({})); toast.error(d.error || "No se pudo actualizar"); return; }
      setOrders((os) => os.map((o) => (o.id === id ? { ...o, status } : o)));
      setDetail((d) => (d && d.id === id ? { ...d, status } : d));
      toast.success(`Estado → ${STATUS_LABEL[status]}`);
    } catch { toast.error("Error de conexión"); }
  }

  // Imprimir comanda: si el local tiene agente de impresión (ESC/POS), lo re-encola
  // para que el .exe la imprima; si no, cae a la impresión por navegador.
  async function printComanda(o: Order) {
    if (agentEnabled) {
      try {
        const res = await fetch("/api/panel/ecommerce/print-reenqueue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, id: o.id }) });
        if (!res.ok) { const d = await res.json().catch(() => ({})); toast.error(d.error || "No se pudo enviar a la impresora"); return; }
        toast.success("Enviado a la impresora");
      } catch { toast.error("Error de conexión"); }
      return;
    }
    setPrintOrder(o); // impresión por navegador
  }

  // Reenviar manualmente al POS (Toteat) — cuando el envío automático falló
  // (p. ej. la caja estaba cerrada en ese momento).
  async function resendPos(id: string) {
    try {
      const res = await fetch("/api/panel/ecommerce/resend-pos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, id }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(d.error || "No se pudo reenviar al POS"); return; }
      setOrders((os) => os.map((o) => (o.id === id ? { ...o, toteatOrderId: d.toteatOrderId ?? o.toteatOrderId, posError: d.posError ?? null } : o)));
      setDetail((dt) => (dt && dt.id === id ? { ...dt, toteatOrderId: d.toteatOrderId ?? dt.toteatOrderId, posError: d.posError ?? null } : dt));
      toast.success(d.toteatOrderId ? `Enviado al POS (Toteat #${d.toteatOrderId})` : "Enviado al POS");
    } catch { toast.error("Error de conexión"); }
  }

  // Saltar programado: libera YA un pedido programado (deja de estar en espera y
  // se envía al POS/Toteat como un pedido normal).
  async function releaseScheduled(id: string) {
    try {
      const res = await fetch("/api/panel/ecommerce/release-scheduled", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, id }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast.error(d.error || "No se pudo liberar el pedido"); return; }
      const nowIso = new Date().toISOString();
      setOrders((os) => os.map((o) => (o.id === id ? { ...o, scheduledReleasedAt: nowIso } : o)));
      setDetail((dt) => (dt && dt.id === id ? { ...dt, scheduledReleasedAt: nowIso } : dt));
      toast.success("Pedido liberado y enviado a cocina");
    } catch { toast.error("Error de conexión"); }
  }

  // Base según vista: activos oculta intentos de pago; historial muestra todo.
  // Activos: pedidos realmente en curso (no entregados, no cancelados, no intentos
  // de pago). El "entregado" se alimenta según se mueva en Centro de pedidos.
  const base = view === "activos"
    ? orders.filter((o) => !isAttempt(o) && o.status !== "CANCELLED" && o.status !== "DONE")
    : view === "pagados"
      ? orders.filter((o) => o.paymentStatus === "paid")
      : orders;
  const chipStatuses = view === "activos" ? ACTIVE_STATUSES : STATUS_ORDER;
  // Historial/Pagados: sin filtro por chip. Activos: filtra por chip.
  const shown = view !== "activos" || statusFilter === "todos" ? base : base.filter((o) => o.status === statusFilter);
  const pendingCount = orders.filter((o) => o.status === "PENDING" && !isAttempt(o)).length;
  const countFor = (s: OrderStatus | "todos") => (s === "todos" ? base.length : base.filter((o) => o.status === s).length);
  const manualCount = base.filter((o) => isManual(o)).length; // pedidos del tomador manual en la vista actual

  // Filtros de búsqueda + fecha (se aplican sobre la lista visible actual).
  const q = query.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  const filtered = shown.filter((o) => {
    // Oculta pedidos del tomador manual (marcados con channel="manual" al crearse).
    if (hideManual && isManual(o)) return false;
    if (dateFrom || dateTo) {
      const d = new Date(o.createdAt);
      const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      if (dateFrom && local < dateFrom) return false;
      if (dateTo && local > dateTo) return false;
    }
    if (q) {
      const hay = [o.customerName, o.customerEmail, o.deliveryAddress, o.orderNumber != null ? `#${o.orderNumber}` : ""].filter(Boolean).join(" ").toLowerCase();
      const phone = (o.customerPhone || "").replace(/\D/g, "");
      const matchText = hay.includes(q);
      const matchPhone = qDigits.length >= 3 && phone.includes(qDigits);
      if (!matchText && !matchPhone) return false;
    }
    return true;
  });
  const hasFilter = !!q || !!dateFrom || !!dateTo;

  return (
    <div style={{ maxWidth: 760, margin: "0 auto", padding: "8px 4px 40px" }}>
      <Link href="/panel/ecommerce" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text3)", textDecoration: "none", marginBottom: 18 }}>
        <ArrowLeft size={15} /> Ecommerce
      </Link>

      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
        <div style={{ width: 42, height: 42, borderRadius: 12, background: `${ACCENT}1a`, display: "flex", alignItems: "center", justifyContent: "center" }}><ClipboardList size={20} color={ACCENT} /></div>
        <div style={{ flex: 1 }}>
          <h1 style={{ fontFamily: F, fontSize: "1.3rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Pedidos</h1>
          <p style={{ fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text2)", margin: "2px 0 0", display: "inline-flex", alignItems: "center", gap: 6 }}>
            {pendingCount > 0 ? `${pendingCount} nuevo${pendingCount !== 1 ? "s" : ""} · ` : ""}
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: live ? GREEN : GRAY, boxShadow: live ? `0 0 0 3px ${GREEN}22` : "none" }} />
              {live ? "En vivo" : "Conectando…"}
            </span>
          </p>
        </div>
        <button
          onClick={() => setPauseOpen(true)}
          title={paused ? `Web cerrada ${pauseUntilText(pausedUntil)}` : "Cerrar la web momentáneamente"}
          style={{ ...iconBtn, width: "auto", padding: "0 12px", gap: 6, fontFamily: FB, fontSize: "0.82rem", fontWeight: 700,
            borderColor: paused ? RED : "var(--adm-card-border)",
            background: paused ? `${RED}14` : "var(--adm-hover)",
            color: paused ? RED : "var(--adm-text2)" }}
        >
          {paused ? <PowerOff size={15} /> : <Power size={15} />}
          {paused ? `Cerrada · ${isIndefClose(pausedUntil) ? "indefinido" : fmtUntil(pausedUntil)}` : "Cerrar web"}
        </button>
        {(customDomain || storeSlug) && (
          <a
            href={customDomain ? `https://${customDomain}` : `/ecommerce/${storeSlug}`}
            target="_blank"
            rel="noopener noreferrer"
            title={customDomain ? `Abrir ${customDomain} en una pestaña nueva` : "Abrir la página web de la tienda en una pestaña nueva"}
            style={{ ...iconBtn, width: "auto", padding: "0 12px", gap: 6, fontFamily: FB, fontSize: "0.82rem", fontWeight: 700, textDecoration: "none", color: "var(--adm-text2)" }}
          >
            <ExternalLink size={15} /> Ir a la web
          </a>
        )}
        <button onClick={() => fetchOrders(false)} title="Actualizar" style={iconBtn}><RefreshCw size={16} /></button>
      </div>

      {/* Vista: Activos / Pagados / Historial */}
      <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <button onClick={() => { setView("activos"); setStatusFilter("todos"); }} style={viewBtn(view === "activos")}><ListChecks size={15} /> Activos</button>
        <button onClick={() => { setView("pagados"); setStatusFilter("todos"); }} style={viewBtn(view === "pagados")}><CheckCircle2 size={15} /> Pagados</button>
        <button onClick={() => { setView("historial"); setStatusFilter("todos"); }} style={viewBtn(view === "historial")}><History size={15} /> Historial</button>
      </div>
      {view === "historial" && <p style={{ fontFamily: FB, fontSize: "0.74rem", color: "var(--adm-text3)", margin: "0 2px 12px" }}>Backlog de todos los pedidos, incluidos cancelados e intentos de pago.</p>}
      {view === "pagados" && <p style={{ fontFamily: FB, fontSize: "0.74rem", color: "var(--adm-text3)", margin: "0 2px 12px" }}>Solo pedidos con pago confirmado ({base.length}).</p>}

      {/* Chips por estado — solo en Activos (Historial no filtra). Sin "Todos":
          verlos todos es justamente el Historial. Clic en un chip filtra; volver
          a hacer clic vuelve a mostrar todos los activos. */}
      {view === "activos" && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 16 }}>
          {chipStatuses.map((s) => <Chip key={s} label={STATUS_LABEL[s]} count={countFor(s)} on={statusFilter === s} onClick={() => setStatusFilter(statusFilter === s ? "todos" : s)} color={STATUS_COLOR[s]} />)}
        </div>
      )}

      {/* Buscador + fecha */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: "1 1 220px", minWidth: 0 }}>
          <Search size={15} color="var(--adm-text3)" style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)" }} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por nombre, correo, teléfono o dirección…"
            style={{ width: "100%", boxSizing: "border-box", padding: "9px 30px 9px 34px", borderRadius: 10, border: `1px solid ${query ? ACCENT : "var(--adm-card-border)"}`, background: "var(--adm-input, var(--adm-card))", color: "var(--adm-text)", fontFamily: FB, fontSize: "0.84rem", outline: "none" }} />
          {query && <button onClick={() => setQuery("")} title="Limpiar" style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--adm-text3)", display: "flex" }}><X size={14} /></button>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
          <Calendar size={15} color="var(--adm-text3)" style={{ flexShrink: 0 }} />
          <input type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} aria-label="Desde"
            style={{ boxSizing: "border-box", padding: "9px 10px", borderRadius: 10, border: `1px solid ${dateFrom ? ACCENT : "var(--adm-card-border)"}`, background: "var(--adm-input, var(--adm-card))", color: "var(--adm-text)", fontFamily: FB, fontSize: "0.82rem", outline: "none" }} />
          <span style={{ fontFamily: FB, fontSize: "0.85rem", color: "var(--adm-text3)" }}>–</span>
          <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} aria-label="Hasta"
            style={{ boxSizing: "border-box", padding: "9px 10px", borderRadius: 10, border: `1px solid ${dateTo ? ACCENT : "var(--adm-card-border)"}`, background: "var(--adm-input, var(--adm-card))", color: "var(--adm-text)", fontFamily: FB, fontSize: "0.82rem", outline: "none" }} />
          {(dateFrom || dateTo) && <button onClick={() => { setDateFrom(""); setDateTo(""); }} title="Quitar fechas" style={iconBtn}><X size={15} /></button>}
        </div>
        {manualCount > 0 && (
          <button onClick={() => setHideManual((v) => !v)} title="Pedidos tomados manualmente (pago en persona), no de la tienda online"
            style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 12px", borderRadius: 10, border: `1px solid ${hideManual ? "var(--adm-card-border)" : ACCENT}`, background: hideManual ? "transparent" : `${ACCENT}14`, color: hideManual ? "var(--adm-text2)" : ACCENT, fontFamily: FB, fontSize: "0.8rem", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}>
            {hideManual ? "Mostrar manuales" : "Ocultar manuales"} ({manualCount})
          </button>
        )}
      </div>

      {loading ? (
        <p style={{ fontFamily: FB, color: "var(--adm-text3)" }}>Cargando…</p>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: "center", padding: "48px 20px", border: "1px dashed var(--adm-card-border)", borderRadius: 14, fontFamily: FB, color: "var(--adm-text3)" }}>
          {hasFilter ? <>No hay pedidos que coincidan con la búsqueda{view === "activos" ? <> · prueba en <b>Historial</b></> : ""}.</> : "No hay pedidos aquí."}
        </div>
      ) : (
        <div style={{ overflowX: "auto", border: "1px solid var(--adm-card-border)", borderRadius: 14 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontFamily: FB, fontSize: "0.82rem", minWidth: 620 }}>
            <thead>
              <tr style={{ background: "var(--adm-hover)", textAlign: "left" }}>
                <th style={thStyle}>ID</th>
                <th style={thStyle}>Cliente</th>
                <th style={thStyle}>Tipo</th>
                <th style={thStyle}>Estado</th>
                <th style={thStyle}>Fecha</th>
                <th style={thStyle}>Pago</th>
                <th style={{ ...thStyle, textAlign: "right" }}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((o) => {
                const pay = payInfo(o);
                const attempt = isAttempt(o);
                const isNew = newIds.has(o.id);
                return (
                  <tr
                    key={o.id}
                    onClick={() => setDetail(o)}
                    style={{ cursor: "pointer", borderTop: "1px solid var(--adm-card-border)", background: isNew ? `${ORANGE}0f` : "transparent" }}
                    onMouseEnter={(e) => { e.currentTarget.style.background = "var(--adm-hover)"; }}
                    onMouseLeave={(e) => { e.currentTarget.style.background = isNew ? `${ORANGE}0f` : "transparent"; }}
                  >
                    <td style={tdStyle}>
                      <span style={{ fontFamily: F, fontWeight: 800, color: "var(--adm-text)" }}>#{o.orderNumber ?? o.id.slice(-5)}</span>
                      {isNew && <span style={{ marginLeft: 6, fontFamily: FB, fontSize: "0.58rem", fontWeight: 800, color: ORANGE }}>● NUEVO</span>}
                      {o.scheduledFor && !o.scheduledReleasedAt && (
                        <span style={{ display: "block", marginTop: 3, fontFamily: F, fontSize: "0.6rem", fontWeight: 800, color: "#7c3aed", background: "#7c3aed1a", borderRadius: 999, padding: "2px 7px", width: "fit-content" }}>
                          📅 Programado · {new Date(o.scheduledFor).toLocaleString("es-CL", { timeZone: "America/Santiago", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                        </span>
                      )}
                    </td>
                    <td style={{ ...tdStyle, color: "var(--adm-text)", maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.customerName || "—"}</td>
                    <td style={tdStyle}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 8, color: "var(--adm-text2)", flexWrap: "wrap" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                          {o.orderType === "DELIVERY" ? <MapPin size={12} /> : <Store size={12} />} {o.orderType === "DELIVERY" ? "Delivery" : "Retiro"}
                        </span>
                        <span title={o.fromApp ? "Pedido hecho desde la app" : "Pedido hecho desde la web"} style={{ fontFamily: F, fontSize: "0.62rem", fontWeight: 800, letterSpacing: "0.02em", padding: "2px 7px", borderRadius: 999, whiteSpace: "nowrap", color: o.fromApp ? "#fff" : "var(--adm-text2)", background: o.fromApp ? GOLD : "var(--adm-hover)", border: o.fromApp ? "none" : "1px solid var(--adm-card-border)" }}>
                          {o.fromApp ? "APP" : "WEB"}
                        </span>
                      </span>
                    </td>
                    <td style={tdStyle}>
                      <span style={{ fontFamily: F, fontSize: "0.68rem", fontWeight: 800, color: "#fff", background: STATUS_COLOR[o.status], padding: "3px 9px", borderRadius: 999, whiteSpace: "nowrap" }}>{STATUS_LABEL[o.status]}</span>
                    </td>
                    <td style={{ ...tdStyle, color: "var(--adm-text3)", whiteSpace: "nowrap" }}>{relativeTime(o.createdAt)}</td>
                    <td style={tdStyle}>
                      {(() => { const pf = payFailInfo(o); return (<>
                        <div style={{ whiteSpace: "nowrap" }}>
                          <span style={{ color: "var(--adm-text2)" }}>{PAY_LABEL[o.paymentMethod] || o.paymentMethod}</span>
                          <span style={{ color: pay.color, fontWeight: 700 }}> · {pay.label}</span>
                        </div>
                        {pf && <div title={pf.detail || undefined} style={{ color: RED, fontSize: "0.7rem", fontWeight: 600, marginTop: 2, maxWidth: 230, lineHeight: 1.25, whiteSpace: "normal", cursor: pf.detail ? "help" : undefined }}>{pf.title}</div>}
                      </>); })()}
                    </td>
                    <td style={{ ...tdStyle, textAlign: "right", whiteSpace: "nowrap" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, justifyContent: "flex-end" }}>
                        {(printMode !== "off" || agentEnabled) && !attempt && (
                          <button
                            onClick={(e) => { e.stopPropagation(); printComanda(o); }}
                            title="Imprimir comanda"
                            aria-label="Imprimir comanda"
                            style={{ width: 28, height: 28, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 7, border: "1px solid var(--adm-card-border)", background: "var(--adm-card)", color: "var(--adm-text2)", cursor: "pointer" }}
                          >
                            <Printer size={13} />
                          </button>
                        )}
                        <ChevronRight size={16} color="var(--adm-text3)" />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {detail && <DetailModal order={detail} onClose={() => setDetail(null)} onStatusChange={updateStatus} onForceStatus={forceStatus} onResendPos={resendPos} onReleaseScheduled={releaseScheduled} uberEnabled={uberEnabled} mapsKey={mapsKey} onRequestCourier={requestCourier} printEnabled={printMode !== "off" || agentEnabled} onPrint={() => printComanda(detail)} showWebpayToken={showWebpayToken} />}

      {/* Comanda térmica: se imprime en un iframe aislado (solo el ticket) */}
      <ComandaPrinter order={printOrder} storeName={storeName} paperWidth={paperWidth} onDone={() => setPrintOrder(null)} />

      {pauseOpen && (
        <PauseModal
          paused={paused}
          until={pausedUntil}
          busy={pauseBusy}
          onClose={() => setPauseOpen(false)}
          onPause={(opts) => applyPause(opts)}
          onReopen={() => applyPause({ reopen: true })}
        />
      )}
    </div>
  );
}

function PauseModal({ paused, until, busy, onClose, onPause, onReopen }: {
  paused: boolean; until: string | null; busy: boolean;
  onClose: () => void; onPause: (o: { minutes?: number; restOfDay?: boolean; indefinite?: boolean }) => void; onReopen: () => void;
}) {
  const [sel, setSel] = useState<"30" | "60" | "day" | "indef">("60");
  useEffect(() => { const prev = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = prev; }; }, []);

  // El portal debe montarse dentro del contenedor con las variables de tema
  // (--adm-*); document.body NO las tiene → el modal saldría sin fondo.
  if (typeof document === "undefined") return null;
  const target = document.querySelector(".theme-dark, .theme-light") ?? document.body;

  const opts: { key: "30" | "60" | "day" | "indef"; label: string; sub: string }[] = [
    { key: "30", label: "30 minutos", sub: "Pausa corta" },
    { key: "60", label: "1 hora", sub: "Pausa estándar" },
    { key: "day", label: "El resto del día", sub: "Hasta las 23:59" },
    { key: "indef", label: "Hasta que reabra", sub: "Cierre indefinido" },
  ];

  return createPortal(
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 400, background: "var(--adm-bg)", border: "1px solid var(--adm-card-border)", borderRadius: 18, padding: 22, fontFamily: FB, boxShadow: "0 24px 60px rgba(0,0,0,0.28)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 38, height: 38, borderRadius: 11, background: `${RED}14`, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <PowerOff size={18} color={RED} />
            </div>
            <h2 style={{ fontFamily: F, fontSize: "1.08rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Cerrar la web</h2>
          </div>
          <button onClick={onClose} style={iconBtn}><X size={16} /></button>
        </div>

        {paused ? (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 8, background: `${RED}10`, border: `1px solid ${RED}33`, borderRadius: 12, padding: "12px 14px", margin: "10px 0 18px" }}>
              <Clock size={16} color={RED} />
              <span style={{ fontSize: "0.88rem", color: "var(--adm-text)", fontWeight: 600 }}>
                {isIndefClose(until) ? <>La web está cerrada <b>indefinidamente</b>.</> : <>La web está cerrada hasta las <b>{fmtUntil(until)}</b>.</>}
              </span>
            </div>
            <p style={{ fontSize: "0.8rem", color: "var(--adm-text3)", margin: "0 0 18px" }}>
              Los clientes ven la tienda cerrada y no pueden hacer pedidos. Puedes reabrir cuando quieras.
            </p>
            <button onClick={onReopen} disabled={busy} style={{ width: "100%", padding: "13px", borderRadius: 12, border: "none", background: GREEN, color: "#fff", fontWeight: 800, fontSize: "0.92rem", cursor: busy ? "default" : "pointer", opacity: busy ? 0.6 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
              <Power size={16} /> {busy ? "…" : "Reabrir ahora"}
            </button>
          </>
        ) : (
          <>
            <p style={{ fontSize: "0.82rem", color: "var(--adm-text2)", margin: "10px 0 16px" }}>
              La tienda quedará cerrada para nuevos pedidos. {sel === "indef" ? "Queda cerrada hasta que la reabras a mano." : "Se reabre sola al terminar el tiempo que elijas."}
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 20 }}>
              {opts.map((o) => (
                <button key={o.key} onClick={() => setSel(o.key)} style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between", textAlign: "left",
                  padding: "13px 15px", borderRadius: 12, cursor: "pointer", fontFamily: FB,
                  border: `1.5px solid ${sel === o.key ? ACCENT : "var(--adm-card-border)"}`,
                  background: sel === o.key ? `${ACCENT}12` : "transparent",
                }}>
                  <span>
                    <span style={{ display: "block", fontSize: "0.92rem", fontWeight: 700, color: "var(--adm-text)" }}>{o.label}</span>
                    <span style={{ display: "block", fontSize: "0.74rem", color: "var(--adm-text3)", marginTop: 1 }}>{o.sub}</span>
                  </span>
                  <span style={{ width: 18, height: 18, borderRadius: "50%", border: `2px solid ${sel === o.key ? ACCENT : "var(--adm-card-border)"}`, background: sel === o.key ? ACCENT : "transparent", flexShrink: 0 }} />
                </button>
              ))}
            </div>
            <button onClick={() => onPause(sel === "indef" ? { indefinite: true } : sel === "day" ? { restOfDay: true } : { minutes: sel === "30" ? 30 : 60 })} disabled={busy}
              style={{ width: "100%", padding: "13px", borderRadius: 12, border: "none", background: RED, color: "#fff", fontWeight: 800, fontSize: "0.92rem", cursor: busy ? "default" : "pointer", opacity: busy ? 0.6 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
              <PowerOff size={16} /> {busy ? "…" : "Cerrar la web"}
            </button>
          </>
        )}
      </div>
    </div>,
    target,
  );
}

function Chip({ label, count, on, onClick, color }: { label: string; count: number; on: boolean; onClick: () => void; color: string }) {
  return (
    <button onClick={onClick} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 11px", borderRadius: 999, cursor: "pointer", fontFamily: F, fontSize: "0.76rem", fontWeight: 700, border: `1px solid ${on ? color : "var(--adm-card-border)"}`, background: on ? `${color}22` : "transparent", color: on ? color : "var(--adm-text2)" }}>
      {label}<span style={{ fontFamily: FB, fontSize: "0.68rem", opacity: 0.7 }}>{count}</span>
    </button>
  );
}

function etaText(iso: string | null): string | null {
  if (!iso) return null;
  const mins = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (isNaN(mins)) return null;
  if (mins <= 0) return "llegando";
  return `~${mins} min`;
}

// ¿Hay un repartidor real para mostrar? Para deliveryhandroll solo cuando ya hay
// nombre asignado o ubicación (evita "Repartidor asignado" durante la preparación).
function hasRealCourier(c: CourierInfo | null | undefined): boolean {
  if (!c) return false;
  if (c.source === "deliveryhandroll") return !!(c.courierName || c.location);
  return true; // Uber Direct: mostrar mientras exista la entrega
}

// Tarjeta de seguimiento del repartidor (Uber Direct). Se actualiza en vivo por
// Realtime cuando llega un webhook de Uber.
function CourierCard({ courier: c, mapsKey, dropoff, compact }: { courier: CourierInfo; mapsKey: string | null; dropoff: { lat: number; lng: number } | null; compact?: boolean }) {
  const isDh = c.source === "deliveryhandroll";
  const label = isDh ? (c.statusLabel || "Repartidor en camino") : (UBER_STATUS_LABEL[c.status] || c.status);
  const delivered = isDh ? c.status === "completed" : c.status === "delivered";
  const cancelled = isDh ? c.status === "cancelled" : c.status === "canceled" || c.status === "returned";
  const color = delivered ? GREEN : cancelled ? RED : GREEN;
  const fallbackName = isDh ? "Repartidor asignado" : "Repartidor Uber";
  const eta = etaText(c.eta);

  // Mini mapa estático: courier (verde) + destino (rojo).
  let mapUrl: string | null = null;
  if (mapsKey && c.location) {
    const markers = [`markers=color:green%7Clabel:R%7C${c.location.lat},${c.location.lng}`];
    if (dropoff) markers.push(`markers=color:red%7Clabel:D%7C${dropoff.lat},${dropoff.lng}`);
    mapUrl = `https://maps.googleapis.com/maps/api/staticmap?size=560x200&scale=2&maptype=roadmap&${markers.join("&")}&key=${mapsKey}`;
  }

  return (
    <div style={{ marginTop: 10, borderRadius: 12, border: `1px solid ${color}55`, background: `${color}0e`, overflow: "hidden" }}>
      <div style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 10 }}>
        <Bike size={17} color={color} style={{ flexShrink: 0 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>{label}{!delivered && eta ? <span style={{ color, fontWeight: 700 }}> · {eta}</span> : null}</p>
          <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "1px 0 0" }}>
            {c.courierName ? c.courierName : fallbackName}{c.courierVehicle ? ` · ${c.courierVehicle}` : ""}
          </p>
        </div>
        {c.courierPhone && (
          <a href={`tel:${c.courierPhone}`} style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 10px", borderRadius: 8, border: `1px solid ${color}`, color, textDecoration: "none", fontFamily: F, fontSize: "0.74rem", fontWeight: 700, flexShrink: 0 }}><Phone size={13} /> Llamar</a>
        )}
      </div>

      {!compact && mapUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mapUrl} alt="Ubicación del repartidor" style={{ width: "100%", display: "block", borderTop: `1px solid ${color}33` }} />
      )}

      {!compact && (c.trackingUrl || c.proofPhotoUrl) && (
        <div style={{ padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8, borderTop: `1px solid ${color}22` }}>
          {c.trackingUrl && <a href={c.trackingUrl} target="_blank" rel="noopener noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: F, fontSize: "0.78rem", fontWeight: 700, color, textDecoration: "none" }}><ExternalLink size={14} /> Ver seguimiento en vivo</a>}
          {c.proofPhotoUrl && (
            <div>
              <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "0 0 6px" }}>📸 Foto de entrega</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={c.proofPhotoUrl} alt="Prueba de entrega" style={{ width: "100%", borderRadius: 8, display: "block" }} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function DetailModal({ order, onClose, onStatusChange, onForceStatus, onResendPos, onReleaseScheduled, uberEnabled, mapsKey, onRequestCourier, printEnabled, onPrint, showWebpayToken }: { order: Order; onClose: () => void; onStatusChange: (id: string, s: OrderStatus, r?: string) => Promise<void>; onForceStatus: (id: string, s: OrderStatus) => Promise<void>; onResendPos: (id: string) => Promise<void>; onReleaseScheduled: (id: string) => Promise<void>; uberEnabled: boolean; mapsKey: string | null; onRequestCourier: (id: string) => Promise<void>; printEnabled?: boolean; onPrint?: () => void; showWebpayToken?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [courierBusy, setCourierBusy] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [copied, setCopied] = useState<"token" | "buy" | null>(null);
  const copyText = (text: string, which: "token" | "buy") => { navigator.clipboard?.writeText(text).then(() => { setCopied(which); setTimeout(() => setCopied(null), 1500); }).catch(() => {}); };
  const [refundAmount, setRefundAmount] = useState("");
  const [refundBusy, setRefundBusy] = useState(false);
  const [refundMsg, setRefundMsg] = useState<string | null>(null);
  // Confirmación antes de reembolsar (el reembolso es inmediato e irreversible).
  // null = cerrado; { amount } = parcial; { amount: undefined } = total.
  const [confirmRefund, setConfirmRefund] = useState<{ amount?: number } | null>(null);
  // Seguridad: hay que escribir REEMBOLSO para habilitar el botón de confirmar.
  const [confirmWord, setConfirmWord] = useState("");
  // Transbank solo permite reembolso TOTAL en débito (VD) y prepago (VP); el parcial
  // es solo para crédito. En pedidos viejos sin este dato (null) dejamos ambos.
  const refundDebitOnly = order.webpayPaymentType === "VD" || order.webpayPaymentType === "VP";
  const doRefund = async (amount?: number) => {
    if (!order.restaurantId) return;
    setRefundBusy(true); setRefundMsg(null);
    try {
      const r = await fetch("/api/panel/ecommerce/webpay/refund", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: order.restaurantId, orderId: order.id, amount }) });
      const d = await r.json().catch(() => ({}));
      setRefundMsg(r.ok ? `✓ Reembolso OK (${d.type || "hecho"})` : `⚠️ ${d.error || "No se pudo reembolsar"}`);
    } catch { setRefundMsg("⚠️ Error de conexión"); }
    setRefundBusy(false);
  };
  const [forceBusy, setForceBusy] = useState(false);
  const [posBusy, setPosBusy] = useState(false);
  const [relBusy, setRelBusy] = useState(false);
  const items = Array.isArray(order.items) ? order.items : [];
  const actions = NEXT_ACTIONS[order.status] ?? [];
  const pay = payInfo(order);
  const subtotal = items.reduce((s, it) => s + (it.unitTotal ?? it.unit_price ?? 0) * it.quantity, 0);
  const canRequestCourier = uberEnabled && order.orderType === "DELIVERY" && order.status === "PREPARING" && !order.uberDeliveryId;
  const reqCourier = async () => { setCourierBusy(true); await onRequestCourier(order.id); setCourierBusy(false); };

  useEffect(() => { const prev = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = prev; }; }, []);

  const act = async (s: OrderStatus) => { if (s === "CANCELLED") { setCancelOpen(true); return; } setBusy(true); await onStatusChange(order.id, s); setBusy(false); };

  // Estilos de las secciones del modal (fondo blanco, sub-tarjetas suaves).
  const sectionCard: React.CSSProperties = { background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)", borderRadius: 12, padding: "12px 14px" };
  const sectionLabel: React.CSSProperties = { fontFamily: FB, fontSize: "0.64rem", fontWeight: 800, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: 0.5, margin: "0 0 8px" };
  const secBtn: React.CSSProperties = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, padding: "10px 12px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "var(--adm-bg)", color: "var(--adm-text)", fontFamily: F, fontSize: "0.8rem", fontWeight: 700, cursor: "pointer", textDecoration: "none", flex: "1 1 45%" };

  // Portal fuera del contenedor con `zoom: 1.03` (.owl-main): un position:fixed
  // dentro de un ancestro con zoom se escala → el alto queda mayor al viewport y
  // se corta abajo. Se porta al contenedor de tema (.theme-dark/.theme-light),
  // que es el PADRE de .owl-main: escapa del zoom y conserva las variables de
  // tema (--adm-*) y las fuentes. (document.body no las tiene → sin fondo/serif.)
  if (typeof document === "undefined") return null;
  const target = document.querySelector(".theme-dark, .theme-light") ?? document.body;
  const resendPos = !order.toteatOrderId;
  return createPortal(
    <div style={{ position: "fixed", inset: 0, zIndex: 60, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, boxSizing: "border-box" }} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--adm-bg)", width: "100%", maxWidth: 520, maxHeight: "calc(100dvh - 40px)", display: "flex", flexDirection: "column", borderRadius: 18, border: "1px solid var(--adm-card-border)", overflow: "hidden", boxShadow: "0 24px 60px rgba(0,0,0,0.28)" }}>
        {/* ── Encabezado ── */}
        <div style={{ background: "var(--adm-bg)", padding: "16px 18px", borderBottom: "1px solid var(--adm-card-border)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexShrink: 0 }}>
          <div style={{ minWidth: 0 }}>
            <h3 style={{ fontFamily: F, fontSize: "1.1rem", fontWeight: 900, color: "var(--adm-text)", margin: 0 }}>Pedido #{order.orderNumber ?? order.id.slice(-5)}</h3>
            <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "3px 0 0" }}>{fmtFull(order.createdAt)}</p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <span style={{ fontFamily: FB, fontSize: "0.68rem", fontWeight: 700, color: "#fff", background: STATUS_COLOR[order.status], padding: "4px 11px", borderRadius: 999 }}>{STATUS_LABEL[order.status]}</span>
            <button onClick={onClose} style={{ ...iconBtn, width: 32, height: 32 }}><X size={16} /></button>
          </div>
        </div>

        {/* ── Cuerpo (scroll) ── */}
        <div style={{ padding: 16, overflowY: "auto", overscrollBehavior: "contain", flex: 1, display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Cliente */}
          <div style={sectionCard}>
            <p style={{ fontFamily: F, fontSize: "0.98rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>{order.customerName || "Cliente"}</p>
            <div style={{ fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text2)", margin: "4px 0 0", display: "flex", flexDirection: "column", gap: 2 }}>
              {order.customerPhone && <span>📞 {order.customerPhone}</span>}
              {order.customerEmail && <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>✉️ {order.customerEmail}</span>}
              <span>{order.orderType === "DELIVERY" ? `🛵 Delivery${order.deliveryAddress ? ` · ${order.deliveryAddress}` : ""}` : "🏠 Retiro en tienda"}</span>
            </div>
          </div>

          {/* Resumen: items + montos */}
          <div>
            <p style={sectionLabel}>Resumen</p>
            <div style={{ border: "1px solid var(--adm-card-border)", borderRadius: 12, overflow: "hidden", background: "var(--adm-bg)" }}>
              {items.map((it, i) => (
                <div key={i} style={{ padding: "10px 12px", borderBottom: i < items.length - 1 ? "1px solid var(--adm-card-border)" : "none", display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <p style={{ fontFamily: FB, fontSize: "0.84rem", color: "var(--adm-text)", margin: 0 }}><b>{it.quantity}×</b> {it.dishName || it.name}</p>
                    {it.selectedOptions?.length ? <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "2px 0 0" }}>{juntarOpciones(it.selectedOptions.map((o) => o.optionName))}</p> : null}
                  </div>
                  <span style={{ fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text2)", flexShrink: 0 }}>{fmt((it.unitTotal ?? it.unit_price ?? 0) * it.quantity)}</span>
                </div>
              ))}
              {items.length === 0 && <p style={{ fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text3)", textAlign: "center", padding: 16, margin: 0 }}>Sin items.</p>}
            </div>
            <div style={{ fontFamily: FB, fontSize: "0.84rem", display: "flex", flexDirection: "column", gap: 4, padding: "10px 2px 0" }}>
              {(order.total !== subtotal) && <div style={{ display: "flex", justifyContent: "space-between", color: "var(--adm-text3)" }}><span>Subtotal</span><span>{fmt(subtotal)}</span></div>}
              {(order.deliveryFee ?? 0) > 0 && <div style={{ display: "flex", justifyContent: "space-between", color: "var(--adm-text3)" }}><span>Despacho</span><span>{fmt(order.deliveryFee!)}</span></div>}
              {(order.discount ?? 0) > 0 && <div style={{ display: "flex", justifyContent: "space-between", color: ACCENT }}><span>Descuento{order.couponCode ? ` (${order.couponCode})` : ""}</span><span>−{fmt(order.discount!)}</span></div>}
              <div style={{ display: "flex", justifyContent: "space-between", fontFamily: F, fontWeight: 900, fontSize: "0.95rem", color: "var(--adm-text)", paddingTop: 6, borderTop: "1px solid var(--adm-card-border)" }}><span>Total</span><span>{fmt(order.total)}</span></div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", marginTop: 2 }}><span style={{ color: "var(--adm-text3)" }}>Pago</span><span style={{ color: pay.color, fontWeight: 700 }}>{PAY_LABEL[order.paymentMethod] || order.paymentMethod} · {pay.label}</span></div>
              {(() => { const pf = payFailInfo(order); return pf ? (
                <div style={{ fontSize: "0.72rem", marginTop: 2, color: RED, textAlign: "right", lineHeight: 1.35 }}>
                  <span style={{ fontWeight: 700 }}>{pf.title}</span>{pf.detail ? <span style={{ color: "var(--adm-text3)" }}> · {pf.detail}</span> : null}
                </div>
              ) : null; })()}
            </div>
            {showWebpayToken && (order.webpayToken || order.webpayBuyOrder) && (
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--adm-card-border)", display: "flex", flexDirection: "column", gap: 4 }}>
                <p style={{ fontFamily: FB, fontSize: "0.64rem", fontWeight: 800, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: 0.5, margin: 0 }}>Transacción Webpay</p>
                {order.webpayBuyOrder && (
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, fontFamily: FB, fontSize: "0.72rem" }}>
                    <span style={{ color: "var(--adm-text3)", flexShrink: 0 }}>Orden de compra</span>
                    <span style={{ display: "flex", alignItems: "flex-start", gap: 6, minWidth: 0 }}>
                      <span style={{ color: "var(--adm-text)", fontFamily: "monospace", userSelect: "all", wordBreak: "break-all", textAlign: "right" }}>{order.webpayBuyOrder}</span>
                      <button onClick={() => copyText(order.webpayBuyOrder!, "buy")} title="Copiar" style={{ flexShrink: 0, border: "none", background: "none", cursor: "pointer", color: copied === "buy" ? GREEN : "var(--adm-text3)", padding: 0, lineHeight: 1 }}><Copy size={14} /></button>
                    </span>
                  </div>
                )}
                {order.webpayToken && (
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, fontFamily: FB, fontSize: "0.72rem" }}>
                    <span style={{ color: "var(--adm-text3)", flexShrink: 0 }}>Token</span>
                    <span style={{ display: "flex", alignItems: "flex-start", gap: 6, minWidth: 0 }}>
                      <span style={{ color: "var(--adm-text)", fontFamily: "monospace", userSelect: "all", wordBreak: "break-all", textAlign: "right" }}>{order.webpayToken}</span>
                      <button onClick={() => copyText(order.webpayToken!, "token")} title="Copiar" style={{ flexShrink: 0, border: "none", background: "none", cursor: "pointer", color: copied === "token" ? GREEN : "var(--adm-text3)", padding: 0, lineHeight: 1 }}><Copy size={14} /></button>
                    </span>
                  </div>
                )}
                {copied && <p style={{ fontFamily: FB, fontSize: "0.68rem", color: GREEN, margin: "2px 0 0", textAlign: "right" }}>¡Copiado!</p>}
              </div>
            )}
            {/* Devolución de dinero (Webpay): disponible para CUALQUIER pedido Webpay
                pagado (no depende de la opción "mostrar token" del admin). Requiere el
                token de la transacción para poder reembolsar vía Transbank. */}
            {order.paymentStatus === "paid" && order.paymentGateway === "webpay" && order.webpayToken && (
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--adm-card-border)" }}>
                <p style={{ fontFamily: FB, fontSize: "0.64rem", fontWeight: 800, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: 0.5, margin: "0 0 6px" }}>Devolución de dinero (Webpay)</p>
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <input value={refundAmount} onChange={(e) => setRefundAmount(e.target.value.replace(/\D/g, ""))} inputMode="numeric" disabled={refundDebitOnly} placeholder={refundDebitOnly ? "Solo total (débito)" : `Monto (máx ${order.total})`} style={{ ...inp, flex: "1 1 120px", minWidth: 100, opacity: refundDebitOnly ? 0.5 : 1 }} />
                  <button onClick={() => { setConfirmWord(""); setConfirmRefund({ amount: Number(refundAmount) }); }} disabled={refundDebitOnly || refundBusy || !refundAmount || Number(refundAmount) <= 0 || Number(refundAmount) >= order.total} title={refundDebitOnly ? "Débito/prepago: Transbank solo permite devolución total" : undefined} style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "var(--adm-bg)", color: "var(--adm-text)", fontFamily: F, fontSize: "0.76rem", fontWeight: 700, cursor: refundDebitOnly ? "not-allowed" : refundBusy ? "wait" : "pointer", opacity: refundDebitOnly ? 0.5 : 1 }}>Parcial</button>
                  <button onClick={() => { setConfirmWord(""); setConfirmRefund({}); }} disabled={refundBusy} style={{ padding: "8px 12px", borderRadius: 8, border: "none", background: RED, color: "#fff", fontFamily: F, fontSize: "0.76rem", fontWeight: 700, cursor: refundBusy ? "wait" : "pointer" }}>Total</button>
                </div>
                {refundDebitOnly && <p style={{ fontFamily: FB, fontSize: "0.68rem", color: "var(--adm-text3)", margin: "4px 0 0" }}>Pago con débito/prepago: Transbank solo permite <b>devolución total</b>.</p>}
                {refundMsg && <p style={{ fontFamily: FB, fontSize: "0.72rem", margin: "6px 0 0", color: refundMsg.startsWith("✓") ? GREEN : RED }}>{refundMsg}</p>}
                {confirmRefund && (() => {
                  const isTotal = confirmRefund.amount === undefined;
                  const rawAmount = confirmRefund.amount;
                  const amt = isTotal ? order.total : (rawAmount ?? 0);
                  return (
                    <div onClick={(e) => { e.stopPropagation(); if (!refundBusy) setConfirmRefund(null); }} style={{ position: "fixed", inset: 0, zIndex: 1100, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
                      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 400, background: "var(--adm-bg)", border: "1px solid var(--adm-card-border)", borderRadius: 18, padding: 22, fontFamily: FB, boxShadow: "0 24px 60px rgba(0,0,0,0.28)" }}>
                        <h3 style={{ fontFamily: F, fontSize: "1.02rem", fontWeight: 800, color: "var(--adm-text)", margin: "0 0 10px" }}>Confirmar devolución {isTotal ? "total" : "parcial"}</h3>
                        <p style={{ fontFamily: FB, fontSize: "0.86rem", color: "var(--adm-text2)", margin: "0 0 4px", lineHeight: 1.5 }}>
                          Se devolverán <b style={{ color: "var(--adm-text)" }}>{fmt(amt)}</b> al cliente por Webpay{isTotal ? " (monto total del pedido)" : ""}.
                        </p>
                        <p style={{ fontFamily: FB, fontSize: "0.78rem", color: RED, margin: "0 0 14px" }}>Esta acción es inmediata y no se puede deshacer.</p>
                        <label style={{ display: "block", fontFamily: FB, fontSize: "0.76rem", color: "var(--adm-text3)", fontWeight: 700, marginBottom: 6 }}>Para confirmar, escribe <b style={{ color: "var(--adm-text)" }}>REEMBOLSO</b>:</label>
                        <input autoFocus value={confirmWord} onChange={(e) => setConfirmWord(e.target.value)} placeholder="REEMBOLSO" style={{ ...inp, width: "100%", marginBottom: 16, textTransform: "uppercase" }} />
                        {(() => {
                          const ok = confirmWord.trim().toUpperCase() === "REEMBOLSO";
                          return (
                            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                              <button onClick={() => setConfirmRefund(null)} disabled={refundBusy} style={{ padding: "9px 14px", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "var(--adm-bg)", color: "var(--adm-text)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: refundBusy ? "default" : "pointer", opacity: refundBusy ? 0.5 : 1 }}>Cancelar</button>
                              <button onClick={async () => { await doRefund(rawAmount); setConfirmRefund(null); }} disabled={!ok || refundBusy} style={{ padding: "9px 16px", borderRadius: 10, border: "none", background: ok ? RED : "var(--adm-card-border)", color: ok ? "#fff" : "var(--adm-text3)", fontFamily: F, fontSize: "0.82rem", fontWeight: 800, cursor: ok && !refundBusy ? "pointer" : "not-allowed", opacity: refundBusy ? 0.7 : 1 }}>{refundBusy ? "Devolviendo…" : `Sí, devolver ${fmt(amt)}`}</button>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          {/* Notas y estado del POS */}
          {(order.notes || order.cancellationReason || order.toteatOrderId || order.posError) && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {order.notes && <div style={{ ...sectionCard, fontFamily: FB, fontSize: "0.8rem", color: "var(--adm-text2)" }}>📝 {order.notes}</div>}
              {order.cancellationReason && <div style={{ fontFamily: FB, fontSize: "0.8rem", color: RED }}>Motivo de cancelación: {order.cancellationReason}</div>}
              {order.toteatOrderId && <div style={{ fontFamily: FB, fontSize: "0.76rem", color: GREEN }}>🖨️ Enviado al POS (Toteat #{order.toteatOrderId})</div>}
              {order.posError && <div style={{ fontFamily: FB, fontSize: "0.76rem", color: RED }}>⚠️ Error POS: {order.posError}</div>}
            </div>
          )}

          {/* Repartidor externo en curso */}
          {hasRealCourier(order.courier) && <CourierCard courier={order.courier!} mapsKey={mapsKey} dropoff={order.deliveryLat != null && order.deliveryLng != null ? { lat: order.deliveryLat, lng: order.deliveryLng } : null} />}

          {/* Acciones secundarias */}
          <div>
            <p style={sectionLabel}>Herramientas</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <a href={`/pedido/${order.id}`} target="_blank" rel="noopener noreferrer" style={secBtn}><ExternalLink size={15} /> Seguimiento</a>
              {printEnabled && <button onClick={() => onPrint?.()} style={secBtn}><Printer size={15} /> Imprimir comanda</button>}
              {resendPos && <button onClick={async () => { setPosBusy(true); await onResendPos(order.id); setPosBusy(false); }} disabled={posBusy} style={{ ...secBtn, borderColor: GOLD, color: GOLD, cursor: posBusy ? "wait" : "pointer", opacity: posBusy ? 0.6 : 1 }}>🖨️ {posBusy ? "Enviando…" : "Reenviar a Toteat"}</button>}
              {order.scheduledFor && !order.scheduledReleasedAt && <button onClick={async () => { if (!confirm("¿Saltar la programación y enviar el pedido a cocina ahora? Dejará de ser programado.")) return; setRelBusy(true); await onReleaseScheduled(order.id); setRelBusy(false); }} disabled={relBusy} style={{ ...secBtn, borderColor: "#a855f7", color: "#a855f7", cursor: relBusy ? "wait" : "pointer", opacity: relBusy ? 0.6 : 1 }}>⏭️ {relBusy ? "Liberando…" : "Saltar programado"}</button>}
              {canRequestCourier && <button onClick={reqCourier} disabled={courierBusy} style={{ ...secBtn, borderColor: GREEN, color: GREEN, cursor: courierBusy ? "wait" : "pointer" }}><Bike size={15} /> {courierBusy ? "Solicitando…" : "Repartidor (Uber)"}</button>}
            </div>
          </div>

          {/* Línea de tiempo (se omiten las entradas de diagnóstico PAYMENT_LOG) */}
          {Array.isArray(order.statusHistory) && order.statusHistory.filter((h) => h.status !== "PAYMENT_LOG").length > 0 && (
            <div>
              <p style={sectionLabel}>Línea de tiempo</p>
              <div style={{ ...sectionCard, display: "flex", flexDirection: "column", gap: 5 }}>
                {order.statusHistory.filter((h) => h.status !== "PAYMENT_LOG").map((h, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between", fontFamily: FB, fontSize: "0.76rem" }}>
                    <span style={{ color: STATUS_COLOR[h.status as OrderStatus] || "var(--adm-text2)", fontWeight: 600 }}>{STATUS_LABEL[h.status as OrderStatus] || h.status}</span>
                    <span style={{ color: "var(--adm-text3)" }}>{new Date(h.ts).toLocaleString("es-CL", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" })}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Pruebas: forzar cualquier estado (dev, al final y colapsado) */}
          <div style={{ border: "1px dashed var(--adm-card-border)", borderRadius: 10, padding: "10px 12px" }}>
            <button onClick={() => setTestOpen((v) => !v)} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontFamily: F, fontSize: "0.76rem", fontWeight: 800, color: "var(--adm-text3)", display: "flex", alignItems: "center", gap: 6 }}>
              🧪 Pruebas · forzar estado {testOpen ? "▲" : "▼"}
            </button>
            {testOpen && (
              <>
                <p style={{ fontFamily: FB, fontSize: "0.7rem", color: "var(--adm-text3)", margin: "8px 0" }}>Fija cualquier estado (incluso retroceder) para re-probar notificaciones sin crear pedidos nuevos.</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {(["PENDING", "ACCEPTED", "PREPARING", "READY", "IN_DELIVERY", "DONE", "CANCELLED"] as OrderStatus[]).map((s) => (
                    <button key={s} disabled={forceBusy || s === order.status}
                      onClick={async () => { setForceBusy(true); await onForceStatus(order.id, s); setForceBusy(false); }}
                      style={{ padding: "6px 10px", borderRadius: 8, border: `1px solid ${STATUS_COLOR[s]}`, background: s === order.status ? STATUS_COLOR[s] : "transparent", color: s === order.status ? "#fff" : STATUS_COLOR[s], fontFamily: F, fontSize: "0.72rem", fontWeight: 700, cursor: s === order.status ? "default" : "pointer", opacity: forceBusy ? 0.5 : 1 }}>
                      {STATUS_LABEL[s]}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* ── Footer fijo: acciones principales ── */}
        {actions.length > 0 && (
          <div style={{ padding: "12px 16px", borderTop: "1px solid var(--adm-card-border)", background: "var(--adm-bg)", flexShrink: 0 }}>
            {cancelOpen ? (
              <div style={{ padding: 12, borderRadius: 10, background: "rgba(239,68,68,0.06)", border: "1px solid rgba(239,68,68,0.25)" }}>
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo de cancelación (requerido)" style={inp} />
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button onClick={async () => { setBusy(true); await onStatusChange(order.id, "CANCELLED", reason.trim()); setBusy(false); setCancelOpen(false); }} disabled={busy || !reason.trim()} style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: RED, color: "#fff", fontFamily: F, fontSize: "0.78rem", fontWeight: 700, cursor: busy || !reason.trim() ? "not-allowed" : "pointer", opacity: !reason.trim() ? 0.5 : 1 }}>Confirmar cancelación</button>
                  <button onClick={() => setCancelOpen(false)} style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", fontFamily: F, fontSize: "0.78rem", cursor: "pointer" }}>Volver</button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {actions.map((a) => <button key={a.status} onClick={() => act(a.status)} disabled={busy} style={{ flex: a.status === "CANCELLED" ? "0 0 auto" : 1, minWidth: 90, padding: "11px 14px", borderRadius: 10, border: "none", background: a.color, color: "#fff", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: busy ? "wait" : "pointer", opacity: busy ? 0.6 : 1 }}>{a.label}</button>)}
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    target,
  );
}

const thStyle: React.CSSProperties = { padding: "10px 12px", fontFamily: F, fontSize: "0.68rem", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.03em", color: "var(--adm-text3)", whiteSpace: "nowrap" };
const tdStyle: React.CSSProperties = { padding: "11px 12px", verticalAlign: "middle" };
const iconBtn: React.CSSProperties = { width: 38, height: 38, borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "var(--adm-hover)", color: "var(--adm-text2)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 };

// "YYYY-MM-DDTHH:MM" → "HH:MM" (hora Chile, tal como se guardó).
function fmtUntil(wall: string | null): string {
  if (!wall || wall.length < 16) return "";
  return wall.slice(11, 16);
}
/** El cierre es indefinido (centinela lejano del route de pausa). */
function isIndefClose(wall: string | null): boolean {
  return !!wall && wall.slice(0, 4) === "2999";
}
/** Texto del "hasta cuándo" de un cierre (indefinido o una hora). */
function pauseUntilText(wall: string | null): string {
  return isIndefClose(wall) ? "indefinidamente" : `hasta las ${fmtUntil(wall)}`;
}
const inp: React.CSSProperties = { width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "var(--adm-input, var(--adm-card))", color: "var(--adm-text)", fontFamily: FB, fontSize: "0.82rem", outline: "none" };
function viewBtn(on: boolean): React.CSSProperties {
  return { flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "9px", borderRadius: 10, cursor: "pointer", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, border: `1px solid ${on ? ACCENT : "var(--adm-card-border)"}`, background: on ? ACCENT : "var(--adm-hover)", color: on ? "#1a1a1a" : "var(--adm-text2)" };
}

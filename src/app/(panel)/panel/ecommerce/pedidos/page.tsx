"use client";
// Tienda online › Pedidos (diseño v2). Tablero como el del POS, pensado para locales que
// tienen SOLO la tienda online: ver los pedidos, avanzarlos de estado e imprimir comandas.
// Dirección: /panel/ecommerce/pedidos, con ?ver=historial (historial; ?ver=pagados = historial
// filtrado por pagados), &col= (columna en celular), &pedido=<id> (detalle), &anular=1 (motivo
// de anulación abierto) y &cerrar-web=1 (cerrar/abrir la web).
// La lógica es la de siempre: mismos endpoints, mismos cambios de estado, tiempo real con
// Supabase + poll de respaldo, sonido de pedido nuevo e impresión con ComandaPrinter.
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowLeft, RefreshCw, X, ExternalLink, Search, Printer, Power, PowerOff, Clock, MapPin, Store, CalendarClock, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { supabase } from "@/lib/supabase";
import { isOrderSoundEnabled } from "@/app/pos/lib/orderSound";
import ComandaPrinter from "@/components/ecommerce/ComandaPrinter";
import ImpresionConfig from "@/components/ecommerce/ImpresionConfig";
import { printKitchenComanda, setPrintTransport, setPrintPaperWidth } from "@/lib/pos/bridge";
import { juntarOpciones } from "@/lib/modificadores/texto";
import { Btn, PageHead, V2Styles, Girando, fmt } from "@/components/v2/ui";
import {
  type Order, type OrderStatus, STATUS_LABEL, STATUS_COLOR, PAY_LABEL,
  isAttempt, isManual, isScheduledWaiting, payInfo, primaryAction, num, hora, cuandoProgramado, transcurrido,
  useDireccion, Estilos, actionColor,
} from "@/components/v2/tiendaonline/pedidos/comun";
import Detalle from "@/components/v2/tiendaonline/pedidos/Detalle";
import Historial from "@/components/v2/tiendaonline/pedidos/Historial";

// Grupos de «En curso», uno debajo del otro como en el POS (estados reales de OnlineOrder).
// Un grupo sin pedidos no se muestra: nunca quedan cajas vacías.
const COLS: { id: string; label: string; corto: string; statuses: OrderStatus[]; color: string }[] = [
  { id: "nuevos", label: "Nuevos · por aceptar", corto: "Nuevos", statuses: ["PENDING"], color: STATUS_COLOR.PENDING },
  { id: "cocina", label: "En cocina", corto: "En cocina", statuses: ["ACCEPTED", "PREPARING"], color: STATUS_COLOR.PREPARING },
  { id: "listos", label: "Listos y en reparto", corto: "Listos y en reparto", statuses: ["READY", "IN_DELIVERY"], color: STATUS_COLOR.READY },
];

export default function EcommercePedidosPage() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const { sp, ir } = useDireccion();
  const verParam = sp.get("ver");
  const view: "activos" | "historial" = verParam === "historial" || verParam === "pagados" ? "historial" : "activos";
  const detailId = sp.get("pedido");
  const pauseOpen = sp.get("cerrar-web") === "1";
  const [orders, setOrders] = useState<Order[]>([]);
  const [hideManual, setHideManual] = useState(true); // oculta pedidos del tomador manual
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [live, setLive] = useState(false);
  const [uberEnabled, setUberEnabled] = useState(false);
  const [mapsKey, setMapsKey] = useState<string | null>(null);
  const [customDomain, setCustomDomain] = useState<string | null>(null);
  const [showWebpayToken, setShowWebpayToken] = useState(false);
  const [printMode, setPrintMode] = useState<"off" | "manual" | "auto">("off");
  const [agentEnabled, setAgentEnabled] = useState(false); // agente de impresión local (ESC/POS)
  const [transport, setTransport] = useState<"agent" | "imin">("agent"); // Windows ESC/POS | impresora integrada iMin
  const [paperWidth, setPaperWidth] = useState<58 | 80>(80);
  const [printOrder, setPrintOrder] = useState<Order | null>(null);
  const [showPrintCfg, setShowPrintCfg] = useState(false);
  const [paused, setPaused] = useState(false); // web cerrada momentáneamente
  const [pausedUntil, setPausedUntil] = useState<string | null>(null); // "YYYY-MM-DDTHH:MM"
  const [pauseBusy, setPauseBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const printModeRef = useRef<"off" | "manual" | "auto">("off");
  const transportRef = useRef<"agent" | "imin">("agent");
  const agentEnabledRef = useRef(false);
  const knownPendingRef = useRef<Set<string>>(new Set());
  const firstLoadRef = useRef(true);
  const storeName = session?.restaurants.find((r) => r.id === restaurantId)?.name || "";
  const storeSlug = session?.restaurants.find((r) => r.id === restaurantId)?.slug || null;

  useEffect(() => { printModeRef.current = printMode; }, [printMode]);
  useEffect(() => { transportRef.current = transport; }, [transport]);
  useEffect(() => { agentEnabledRef.current = agentEnabled; }, [agentEnabled]);
  // Reloj de los tiempos transcurridos.
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  // La antigua pestaña «Pagados» es ahora el historial filtrado por pagados.
  useEffect(() => { if (verParam === "pagados") ir({ ver: "historial", pago: "pagados" }, false); }, [verParam, ir]);

  // Config de impresión de comandas (owner en Configuración → Impresión)
  useEffect(() => {
    if (!restaurantId) return;
    fetch(`/api/panel/ecommerce/settings?restaurantId=${restaurantId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.config) {
          setPrintMode(d.config.printMode ?? "off");
          const pw = d.config.printPaperWidth === 58 ? 58 : 80;
          setPaperWidth(pw);
          setAgentEnabled(!!d.config.printToken);
          const tr = d.config.printTransport === "imin" ? "imin" : "agent";
          setTransport(tr);
          // Espejar al bridge (localStorage) para que printKitchenComanda enrute al SDK iMin.
          setPrintTransport(tr);
          setPrintPaperWidth(pw);
        }
      })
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

  const closePause = useCallback(() => ir({ "cerrar-web": null }, false), [ir]);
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
      closePause();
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

  // Avisa (beep + resalta + salta al tablero) por un pedido PENDING realmente nuevo.
  // Idempotente vía knownPendingRef, así el poll de respaldo no duplica el beep del socket.
  const notifyNew = useCallback((o: Order, jump = true) => {
    if (o.status !== "PENDING" || isAttempt(o) || knownPendingRef.current.has(o.id)) return;
    knownPendingRef.current.add(o.id);
    // Sonido unificado con Config → Sonidos del POS (default ON aquí): un OFF explícito lo silencia.
    if (isOrderSoundEnabled(true)) beep();
    setNewIds((s) => new Set([...s, o.id]));
    if (jump) ir({ ver: null, col: null, entrega: null }, false); // a «Todos»: los nuevos van arriba
    // Impresión automática de comanda al llegar el pedido.
    if (printModeRef.current === "auto") {
      if (transportRef.current === "imin") void printComanda(o); // SDK iMin (POS Android)
      else setPrintOrder(o); // navegador / agente
    }
  }, [ir]);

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
    // navegador frena el websocket y el poll, así que el pago podía verse atrasado.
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
      toast.success(`Estado → ${STATUS_LABEL[status]}`);
    } catch { toast.error("Error de conexión"); }
  }

  // Comanda de cocina para la impresora integrada iMin (POS Android), armada
  // desde el pedido de la tienda online (misma forma que usa el POS).
  function kitchenPayloadImin(o: Order) {
    return {
      jobId: `${o.id}-kitchen`,
      type: (o.orderType === "DELIVERY" ? "delivery" : "retiro") as "delivery" | "retiro",
      orderLabel: `#${o.orderNumber ?? o.id.slice(-5)}`,
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      customerAddress: o.deliveryAddress || undefined,
      pickupTime: o.scheduledFor || undefined,
      customerNote: o.notes || undefined,
      sentBy: "cocina",
      items: (o.items || []).map((it) => ({
        quantity: it.quantity,
        dish_name: it.dishName || it.name || "Producto",
        modifiers: (it.selectedOptions || []).map((op) => ({ name: op.optionName, price_adjustment: 0 })),
      })),
    };
  }

  // Imprimir comanda. Según el transporte configurado:
  //  - iMin (POS Android): imprime directo por el SDK web de la impresora integrada.
  //  - agente Windows (ESC/POS): re-encola para que el .exe la imprima.
  //  - sin agente: impresión por navegador (ComandaPrinter).
  async function printComanda(o: Order) {
    if (transportRef.current === "imin") {
      const r = await printKitchenComanda(kitchenPayloadImin(o));
      if (r.ok) toast.success("Impreso en la impresora iMin");
      else toast.error(r.error || "No se pudo imprimir en la impresora iMin");
      return;
    }
    if (agentEnabledRef.current) {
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
      toast.success("Pedido liberado y enviado a cocina");
    } catch { toast.error("Error de conexión"); }
  }

  async function advance(o: Order) {
    const a = primaryAction(o);
    if (!a || busyId) return;
    setBusyId(o.id);
    await updateStatus(o.id, a.status);
    setBusyId(null);
  }

  // Activos: pedidos realmente en curso (no entregados, no anulados, no intentos de pago).
  const activos = useMemo(() => orders.filter((o) => !isAttempt(o) && o.status !== "CANCELLED" && o.status !== "DONE"), [orders]);
  const manualCount = (view === "activos" ? activos : orders).filter(isManual).length;
  const q = query.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  const entrega = sp.get("entrega") === "delivery" || sp.get("entrega") === "retiro" ? sp.get("entrega") : null;
  const esDeliv = (o: Order) => o.orderType === "DELIVERY";
  const boardTodo = activos.filter((o) => {
    if (hideManual && isManual(o)) return false;
    if (q) {
      const hay = [o.customerName, o.customerEmail, o.deliveryAddress, o.orderNumber != null ? `#${o.orderNumber}` : ""].filter(Boolean).join(" ").toLowerCase();
      const phone = (o.customerPhone || "").replace(/\D/g, "");
      if (!hay.includes(q) && !(qDigits.length >= 3 && phone.includes(qDigits))) return false;
    }
    return true;
  });
  const board = entrega ? boardTodo.filter((o) => (entrega === "delivery") === esDeliv(o)) : boardTodo;
  // En cada grupo, el más antiguo primero (como en cocina).
  const colOrders = (statuses: OrderStatus[]) => board.filter((o) => statuses.includes(o.status)).sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const pendingCount = activos.filter((o) => o.status === "PENDING" && !(hideManual && isManual(o))).length;
  const colSel = COLS.find((c) => c.id === sp.get("col"))?.id ?? null; // null = todos los grupos
  const gruposVisibles = COLS.filter((c) => (!colSel || c.id === colSel) && colOrders(c.statuses).length > 0);
  const detail = detailId ? orders.find((o) => o.id === detailId) ?? null : null;
  const openDetail = (id: string, anular = false) => ir({ pedido: id, anular: anular ? "1" : null });
  const closeDetail = useCallback(() => ir({ pedido: null, anular: null }), [ir]);

  const lead = (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <span className={`pd-live${live ? " on" : ""}`}><i />{live ? "En vivo" : "Conectando…"}</span>
      {pendingCount > 0 && <span style={{ color: "var(--amber-ink)", fontWeight: 700 }}>{pendingCount} nuevo{pendingCount !== 1 ? "s" : ""}</span>}
    </span>
  );

  return (
    <div className="q pd">
      <V2Styles /><Estilos />
      <Link href="/panel/ecommerce" className="pd-back"><ArrowLeft /> Tienda online</Link>
      <PageHead
        title="Pedidos"
        lead={lead}
        actions={<div className="q-hd-a pd-hd-a">
          <Btn onClick={() => ir({ "cerrar-web": "1" }, false)} className={paused ? "pd-closed" : undefined} title={paused ? `Web cerrada ${pauseUntilText(pausedUntil)}` : "Cerrar la web momentáneamente"}>
            {paused ? <PowerOff /> : <Power />}{paused ? `Cerrada · ${isIndefClose(pausedUntil) ? "indefinido" : fmtUntil(pausedUntil)}` : "Cerrar web"}
          </Btn>
          {(customDomain || storeSlug) && (
            <a href={customDomain ? `https://${customDomain}` : `/ecommerce/${storeSlug}`} target="_blank" rel="noopener noreferrer" className="q-btn q-ghost" style={{ textDecoration: "none" }} title={customDomain ? `Abrir ${customDomain} en una pestaña nueva` : "Abrir la página web de la tienda en una pestaña nueva"}>
              <ExternalLink /> Ir a la web
            </a>
          )}
          <Btn onClick={() => setShowPrintCfg(true)} title="Configurar la impresión de comandas"><Printer /> Impresión</Btn>
          <Btn className="q-ico" onClick={() => fetchOrders(false)} title="Actualizar" aria-label="Actualizar"><RefreshCw /></Btn>
        </div>}
      />
      {showPrintCfg && <PrintConfigModal restaurantId={restaurantId ?? undefined} storeName={storeName} onClose={() => setShowPrintCfg(false)} />}

      <div className="pd-tabs" role="tablist">
        <button role="tab" aria-selected={view === "activos"} className={view === "activos" ? "on" : ""} onClick={() => ir({ ver: null, desde: null, hasta: null, estado: null, tipo: null, pago: null, q: null, col: null, entrega: null })}>En curso <b className={activos.length ? "" : "mute"}>{board.length}</b></button>
        <button role="tab" aria-selected={view === "historial"} className={view === "historial" ? "on" : ""} onClick={() => ir({ ver: "historial", col: null, entrega: null })}>Historial</button>
      </div>

      {view === "activos" && (
        <div className="pd-tools">
          <div className="pd-search">
            <Search />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por nombre, teléfono o número…" aria-label="Buscar pedido" />
            {query && <button onClick={() => setQuery("")} aria-label="Limpiar búsqueda"><X /></button>}
          </div>
          {manualCount > 0 && (
            <button className={`pd-chip${hideManual ? "" : " on"}`} onClick={() => setHideManual((v) => !v)} title="Pedidos tomados manualmente (pago en persona), no de la tienda online">
              {hideManual ? "Mostrar manuales" : "Ocultar manuales"} ({manualCount})
            </button>
          )}
        </div>
      )}

      {view === "historial" ? (
        <>
          {loading ? <Girando texto="Cargando pedidos…" /> : <Historial orders={orders} loading={loading} hideManual={hideManual} sp={sp} ir={ir} onOpen={(id) => openDetail(id)} onPrint={printComanda}
            extra={manualCount > 0 ? <button className={`pd-chip${hideManual ? "" : " on"}`} onClick={() => setHideManual((v) => !v)} title="Pedidos tomados manualmente (pago en persona), no de la tienda online">{hideManual ? "Mostrar manuales" : "Ocultar manuales"} ({manualCount})</button> : null} />}
        </>
      ) : loading ? (
        <Girando texto="Cargando pedidos…" />
      ) : (
        <>
          {/* Filtros en una línea (como el POS): estado y tipo de entrega. */}
          <div className="pd-filt" role="toolbar" aria-label="Filtrar pedidos en curso">
            <button className={`pd-chip${!colSel ? " on" : ""}`} onClick={() => ir({ col: null }, false)}>Todos <span>{board.length}</span></button>
            {COLS.map((c) => (
              <button key={c.id} className={`pd-chip${colSel === c.id ? " on" : ""}`} onClick={() => ir({ col: colSel === c.id ? null : c.id }, false)}>
                {c.corto} <span>{colOrders(c.statuses).length}</span>
              </button>
            ))}
            <i className="sep" />
            <button className={`pd-chip${entrega === "delivery" ? " on" : ""}`} onClick={() => ir({ entrega: entrega === "delivery" ? null : "delivery" }, false)}><MapPin />Delivery <span>{boardTodo.filter(esDeliv).length}</span></button>
            <button className={`pd-chip${entrega === "retiro" ? " on" : ""}`} onClick={() => ir({ entrega: entrega === "retiro" ? null : "retiro" }, false)}><Store />Retiro <span>{boardTodo.filter((o) => !esDeliv(o)).length}</span></button>
          </div>
          {gruposVisibles.length === 0 ? (
            <div className="pd-vacio">
              {q || colSel || entrega ? "Ningún pedido en curso coincide con el filtro." : "Sin pedidos en curso. Te avisamos con un sonido cuando llegue uno."}
            </div>
          ) : (
            <div className="pd-grupos">
              {gruposVisibles.map((c) => {
                const list = colOrders(c.statuses);
                return (
                  <section key={c.id} aria-label={c.label}>
                    <div className="pd-gh"><i style={{ background: c.color }} /><b>{c.label}</b><span>{list.length}</span></div>
                    <div className="pd-grid">
                      {list.map((o) => (
                        <Card key={o.id} o={o} now={now} isNew={newIds.has(o.id)} busy={busyId === o.id}
                          onOpen={() => openDetail(o.id)} onAdvance={() => advance(o)} onPrint={() => printComanda(o)} onReject={() => openDetail(o.id, true)} />
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      {detail && (
        <Detalle key={detail.id} order={detail} onClose={closeDetail} onStatusChange={updateStatus} onForceStatus={forceStatus} onResendPos={resendPos}
          onReleaseScheduled={releaseScheduled} uberEnabled={uberEnabled} mapsKey={mapsKey} onRequestCourier={requestCourier}
          onPrint={() => printComanda(detail)} showWebpayToken={showWebpayToken}
          startCancel={sp.get("anular") === "1"} onCancelOpenChange={(v) => ir({ anular: v ? "1" : null }, false)} />
      )}

      {/* Comanda térmica: se imprime en un iframe aislado (solo el ticket) */}
      <ComandaPrinter order={printOrder} storeName={storeName} paperWidth={paperWidth} onDone={() => setPrintOrder(null)} />

      {pauseOpen && (
        <PauseModal
          paused={paused}
          until={pausedUntil}
          busy={pauseBusy}
          onClose={closePause}
          onPause={(opts) => applyPause(opts)}
          onReopen={() => applyPause({ reopen: true })}
        />
      )}
    </div>
  );
}

/** Tarjeta grande de un pedido en el tablero. */
function Card({ o, now, isNew, busy, onOpen, onAdvance, onPrint, onReject }: { o: Order; now: number; isNew: boolean; busy: boolean; onOpen: () => void; onAdvance: () => void; onPrint: () => void; onReject: () => void }) {
  const items = Array.isArray(o.items) ? o.items : [];
  const shown = items.slice(0, 6);
  const pay = payInfo(o);
  const next = primaryAction(o);
  const deliv = o.orderType === "DELIVERY";
  const t = transcurrido(o.createdAt, now);
  const sched = isScheduledWaiting(o);
  // Tiempo en ámbar a los 15 min y en rojo a los 30 (no aplica a programados en espera).
  const tone = sched ? "" : t.mins >= 30 ? " late" : t.mins >= 15 ? " warn" : "";
  const color = STATUS_COLOR[o.status];
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <article className={`pd-card${isNew ? " new" : ""}`} style={{ borderTop: `3px solid ${color}` }} onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onOpen(); }} aria-label={`Pedido ${num(o)} de ${o.customerName || "cliente"}`}>
      {sched && <div className="pd-sched-band"><CalendarClock /> Programado · {cuandoProgramado(o.scheduledFor!)}</div>}
      <div className="pd-card-b">
        <div className="pd-card-top">
          <span className="n">{num(o)}</span><span className="h">{hora(o.createdAt)}</span>
          <span className={`pd-time${tone}`} title={`Recibido hace ${t.text}`}><Clock />{t.text}</span>
        </div>
        <div className="pd-card-c">{o.customerName || "Cliente"}</div>
        <div className="pd-badges">
          {isNew && <span className="pd-tag new">NUEVO</span>}
          {o.status !== "PENDING" && <span className="pd-tag" style={{ background: `${color}18`, color }}>{STATUS_LABEL[o.status]}</span>}
          <span className={`pd-tag${deliv ? " deliv" : ""}`}>{deliv ? <MapPin /> : <Store />}{deliv ? "Delivery" : "Retiro"}</span>
          {o.fromApp && <span className="pd-tag app">APP</span>}
          {o.scheduledFor && o.scheduledReleasedAt && <span className="pd-tag sched">Programado · {cuandoProgramado(o.scheduledFor)}</span>}
        </div>
        {deliv && o.deliveryAddress && <div className="pd-addr"><MapPin />{o.deliveryAddress}</div>}
        {shown.length > 0 && (
          <ul className="pd-items">
            {shown.map((it, i) => (
              <li key={i}><b>{it.quantity}×</b>{it.dishName || it.name}{it.selectedOptions?.length ? <small>{juntarOpciones(it.selectedOptions.map((x) => x.optionName))}</small> : null}{it.comment || it.notes ? <small className="nota">Nota: {it.comment || it.notes}</small> : null}</li>
            ))}
            {items.length > shown.length && <li className="more">+{items.length - shown.length} producto{items.length - shown.length !== 1 ? "s" : ""} más</li>}
          </ul>
        )}
        {o.notes && <div className="pd-note">📝 {o.notes}</div>}
        {o.posError && <div className="pd-note" style={{ background: "#FEF2F2", color: "#B91C1C" }}>⚠️ Error POS: {o.posError}</div>}
        <div className="pd-card-tot">
          <span className={`pd-tag ${pay.tone}`}>{PAY_LABEL[o.paymentMethod] || o.paymentMethod} · {pay.label}</span>
          <b>{fmt(o.total)}</b>
        </div>
      </div>
      <div className="pd-card-f" style={{ background: `${color}0D` }} onClick={stop}>
        <button className="pd-icb" onClick={onPrint} title="Imprimir comanda" aria-label="Imprimir comanda"><Printer /></button>
        {next && <button className="pd-go" style={{ background: actionColor(next.status) }} onClick={onAdvance} disabled={busy}>{busy ? "…" : next.label}{!busy && <ArrowRight />}</button>}
      </div>
      {o.status === "PENDING" && <button className="pd-rej2" onClick={(e) => { e.stopPropagation(); onReject(); }}>Rechazar pedido</button>}
    </article>
  );
}

// Configuración de impresión accesible desde el propio tablero de Pedidos
// (la pantalla en la que trabaja el local). Reutiliza el mismo componente
// ImpresionConfig que vive en Configuración → es la MISMA config (un solo
// ajuste): modo, tipo de impresora (agente/iMin) y, en iMin, el interruptor
// "este equipo imprime automáticamente".
function PrintConfigModal({ restaurantId, storeName, onClose }: { restaurantId?: string; storeName?: string; onClose: () => void }) {
  useEffect(() => { const prev = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = prev; }; }, []);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  if (typeof document === "undefined") return null;
  const target = document.querySelector(".theme-dark, .theme-light") ?? document.body;
  return createPortal(
    <div className="q pd">
      <div className="pd-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div role="dialog" aria-modal="true" aria-label="Configurar impresión" style={{ width: "min(560px, 94vw)", maxHeight: "90vh", overflowY: "auto", background: "var(--adm-bg, var(--adm-card))", borderRadius: 16, padding: 16, boxShadow: "0 20px 60px rgba(0,0,0,.35)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: "1.05rem", fontWeight: 800, color: "var(--adm-text)" }}>Impresión de comandas</h3>
            <button className="q-btn q-ghost q-ico" onClick={onClose} aria-label="Cerrar"><X /></button>
          </div>
          <ImpresionConfig restaurantId={restaurantId} storeName={storeName} />
        </div>
      </div>
    </div>,
    target,
  );
}

function PauseModal({ paused, until, busy, onClose, onPause, onReopen }: {
  paused: boolean; until: string | null; busy: boolean;
  onClose: () => void; onPause: (o: { minutes?: number; restOfDay?: boolean; indefinite?: boolean }) => void; onReopen: () => void;
}) {
  const [sel, setSel] = useState<"30" | "60" | "day" | "indef">("60");
  useEffect(() => { const prev = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = prev; }; }, []);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);

  // El portal se monta dentro del contenedor de tema (document.body no tiene fuentes ni variables).
  if (typeof document === "undefined") return null;
  const target = document.querySelector(".theme-dark, .theme-light") ?? document.body;

  const opts: { key: "30" | "60" | "day" | "indef"; label: string; sub: string }[] = [
    { key: "30", label: "30 minutos", sub: "Pausa corta" },
    { key: "60", label: "1 hora", sub: "Pausa estándar" },
    { key: "day", label: "El resto del día", sub: "Hasta las 23:59" },
    { key: "indef", label: "Hasta que reabra", sub: "Cierre indefinido" },
  ];

  return createPortal(
    <div className="q pd">
      <div className="pd-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div className="pd-box" role="dialog" aria-modal="true" aria-label="Cerrar la web">
          <div className="pd-box-h"><PowerOff size={20} color="#B91C1C" /><h3>Cerrar la web</h3><button className="q-btn q-ghost q-ico" onClick={onClose} aria-label="Cerrar"><X /></button></div>
          {paused ? (
            <>
              <div className="pd-alert dn" style={{ display: "flex", alignItems: "center", gap: 8, margin: "10px 0 0" }}>
                <Clock size={16} />
                <span>{isIndefClose(until) ? <>La web está cerrada <b>indefinidamente</b>.</> : <>La web está cerrada hasta las <b>{fmtUntil(until)}</b>.</>}</span>
              </div>
              <p>Los clientes ven la tienda cerrada y no pueden hacer pedidos. Puedes reabrir cuando quieras.</p>
              <button className="pd-go pd-wide" style={{ background: "#16A34A" }} onClick={onReopen} disabled={busy}><Power /> {busy ? "…" : "Reabrir ahora"}</button>
            </>
          ) : (
            <>
              <p>La tienda quedará cerrada para nuevos pedidos. {sel === "indef" ? "Queda cerrada hasta que la reabras a mano." : "Se reabre sola al terminar el tiempo que elijas."}</p>
              {opts.map((o) => (
                <button key={o.key} className={`pd-opt${sel === o.key ? " on" : ""}`} onClick={() => setSel(o.key)}>
                  <span><b>{o.label}</b><small>{o.sub}</small></span><i />
                </button>
              ))}
              <button className="pd-go pd-wide" style={{ background: "#DC2626", marginTop: 8 }} disabled={busy}
                onClick={() => onPause(sel === "indef" ? { indefinite: true } : sel === "day" ? { restOfDay: true } : { minutes: sel === "30" ? 30 : 60 })}>
                <PowerOff /> {busy ? "…" : "Cerrar la web"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    target,
  );
}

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

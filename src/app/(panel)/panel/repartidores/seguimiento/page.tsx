"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { ArrowLeft, Radio, RefreshCw, Bike, Phone, MapPin, ExternalLink, Crosshair, Navigation, Timer } from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { supabase } from "@/lib/supabase";
import ReplayRecorrido from "./ReplayRecorrido";
import CargaQC from "@/components/v2/CargaQC";

const F = "var(--font-display)";
const FB = "var(--font-body)";
const ACCENT = "#F4A623";
const GREEN = "#22c55e", BLUE = "#3b82f6", RED = "#ef4444", GRAY = "#9ca3af", PURPLE = "#7c3aed";

// Marca del repartidor externo → proveedor + color, para pintar su LOGO en el pin.
function courierBrand(courierName: string | null | undefined): { provider: "pedidosya" | "uber"; color: string } | null {
  const s = (courierName || "").toLowerCase();
  if (s.includes("pedidos")) return { provider: "pedidosya", color: "#E4002B" };
  if (s.includes("uber")) return { provider: "uber", color: "#0a0a0a" };
  return null;
}
const ORANGE = "#f97316", YELLOW = "#f59e0b";

interface Delivery {
  id: string; orderReference: string | null; customerName: string; customerPhone: string; addressLine: string;
  totalAmount: number; opsStage: string; isDelivery: boolean; promisedMinutes: number | null; createdAt: string | null; paid: boolean;
  destLat: number | null; destLng: number | null;
  driverId: string | null; driverName: string | null; driverPhoto: string | null; driverLat: number | null; driverLng: number | null;
  lastPingAt: string | null; dispatchedAt: string | null; trackingUrl: string | null;
  courierName: string | null; courierStatus: string | null; courierTrackingUrl: string | null;
}

interface Local { name: string; address: string | null; lat: number; lng: number }

// Emoji del estado actual (para el pin), igual que el tablero.

// Color según antigüedad y etapa, como en deliveryhandroll:
// rojo >1h · azul listo/en reparto · naranja 50–60 · amarillo 30–50 · verde <30.
function orderColor(stage: string, ageM: number): string {
  if (ageM > 60) return RED;
  if (stage === "ready" || stage === "out_for_delivery") return BLUE;
  if (ageM >= 50) return ORANGE;
  if (ageM >= 30) return YELLOW;
  return GREEN;
}

// Etapa operativa del pedido → bucket del filtro. Lo que no está listo ni en reparto
// (preparing, new, recién entrado…) cae en "en preparación".
function stageKey(s: string): "preparing" | "ready" | "out_for_delivery" {
  return s === "out_for_delivery" ? "out_for_delivery" : s === "ready" ? "ready" : "preparing";
}

const clp = (n: number) => "$" + Math.round(n || 0).toLocaleString("es-CL");

// Cuenta regresiva: tiempo prometido al cliente − tiempo transcurrido desde que entró.
// Verde (>10 min), ámbar (≤10), rojo (atrasado). Se refresca con el re-render de 10s.
function countdown(createdAt: string | null, promised: number | null): { text: string; sub: string; color: string; bg: string } | null {
  if (!createdAt || promised == null || promised <= 0) return null;
  const remainMin = promised - (Date.now() - new Date(createdAt).getTime()) / 60000;
  if (remainMin >= 0) {
    const ok = remainMin > 10;
    return { text: `${Math.ceil(remainMin)} min restantes`, sub: `de ${promised} min prometidos`, color: ok ? "#15803d" : "#B45309", bg: ok ? "rgba(34,197,94,0.12)" : "rgba(245,158,11,0.15)" };
  }
  return { text: `${Math.ceil(-remainMin)} min atrasado`, sub: `prometidos ${promised} min`, color: "#DC2626", bg: "rgba(239,68,68,0.12)" };
}

function agoLabel(iso: string | null): { text: string; stale: boolean; none: boolean } {
  if (!iso) return { text: "sin señal", stale: true, none: true };
  const secs = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  const stale = secs > 90;
  if (secs < 60) return { text: `hace ${secs}s`, stale, none: false };
  const m = Math.round(secs / 60);
  if (m < 60) return { text: `hace ${m} min`, stale, none: false };
  return { text: `hace ${Math.round(m / 60)} h`, stale, none: false };
}

// Marcador de repartidor. Externo → LOGO de la marca (Uber/PedidosYa). Propio →
// su foto (círculo con anillo) o la inicial. Si el pedido ya va en camino, lleva
// un emoji de cajita 📦 en la esquina. Todo en un contenedor 40x40 anclado al centro.
function driverIconHtml(opts: { name?: string | null; color: string; photo?: string | null; provider?: "uber" | "pedidosya" | null; carrying?: boolean }) {
  const { name, color, provider, photo, carrying } = opts;
  // Externo → LOGO oficial dentro de la gota (fondo de marca); propio → FOTO del
  // repartidor (círculo) o, si no tiene, su inicial.
  const bg = provider === "uber" ? "#0a0a0a" : provider === "pedidosya" ? "#E4002B" : color;
  const logo = provider === "uber" ? "uber-direct" : provider === "pedidosya" ? "pedidosya" : null;
  const inicial = `<span style="color:#fff;font-weight:800;font-family:Helvetica,Arial,sans-serif;font-size:15px;line-height:1">${(name || "R").trim().charAt(0).toUpperCase()}</span>`;
  // Foto encima de la inicial: si la foto falla al cargar, se oculta y queda la inicial detrás.
  const conFoto = `<span style="position:relative;display:flex;align-items:center;justify-content:center;width:27px;height:27px">${inicial}<img src="${photo}" alt="" referrerpolicy="no-referrer" style="position:absolute;inset:0;width:27px;height:27px;border-radius:50%;object-fit:cover" onerror="this.style.display='none'"/></span>`;
  const inner = logo
    ? `<img src="/couriers/${logo}.png" alt="" style="width:20px;height:20px;border-radius:4px;display:block"/>`
    : photo
      ? conFoto
      : inicial;
  // GOTA (teardrop): cuadrado con una esquina sin redondear + rotación -45° → punta abajo.
  const drop = `<div style="position:absolute;left:4px;top:2px;width:32px;height:32px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${bg};box-shadow:0 2px 6px rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center;border:2.5px solid #fff"><span style="transform:rotate(45deg);display:flex;align-items:center;justify-content:center">${inner}</span></div>`;
  const box = carrying ? `<span style="position:absolute;top:0;right:1px;font-size:15px;line-height:1;filter:drop-shadow(0 1px 1px rgba(0,0,0,.5))">📦</span>` : "";
  return `<div style="position:relative;width:40px;height:44px">${drop}${box}</div>`;
}

// Pin de la casa del cliente: círculo del color de la etapa/antigüedad con el
// emoji del estado actual (♨️/🛎️/🛵), como en deliveryhandroll.
function homeIconHtml(color: string, emoji: string) {
  return `<div style="width:28px;height:28px;border-radius:50%;background:${color};box-shadow:0 1px 5px rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center;border:2px solid #fff;font-size:15px;line-height:1">${emoji}</div>`;
}

// Marcador del local: solo el emoji del edificio (sin pill).
function localIconHtml() {
  return `<div style="font-size:26px;line-height:1;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))">🏢</div>`;
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

function ageMinNum(iso: string | null): number {
  if (!iso) return 0;
  return Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
}
function ageLabel(m: number): string {
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

// Pill tipo deliveryhandroll: columna izquierda de color (N° arriba, tiempo
// abajo) y columna derecha (nombre, dirección, estado de pago).
function homePillHtml(num: number, color: string, name: string, address: string, age: string, paid: boolean, driver?: string | null) {
  const n = escapeHtml(name || "Cliente");
  const a = escapeHtml(address || "");
  const pay = paid ? `✅ Pagado` : `💰 Por pagar`;
  const d = driver ? escapeHtml(driver) : "";
  return `<div class="qc-pill">
    <div class="qc-pill-left" style="background:${color}">
      <div class="qc-pill-num">${num}</div>
      <div class="qc-pill-time">${escapeHtml(age)}</div>
    </div>
    <div class="qc-pill-right">
      <div class="qc-pill-name">${n}</div>
      ${a ? `<div class="qc-pill-addr">${a}</div>` : ""}
      ${d ? `<div class="qc-pill-driver" style="font-size:11px;font-weight:700;color:#2563eb;margin-top:2px">🚴 ${d}</div>` : ""}
      <div class="qc-pill-pay">${pay}</div>
    </div>
  </div>`;
}

export default function SeguimientoPage() {
  const session = useSessionContext();
  const restaurantId = session?.selectedRestaurantId;
  const [orders, setOrders] = useState<Delivery[]>([]);
  const [local, setLocal] = useState<Local | null>(null);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const [filtro, setFiltro] = useState<"todos" | "preparing" | "ready" | "out_for_delivery">("todos");
  const [replay, setReplay] = useState<{ id: string } | null>(null);
  const [, force] = useState(0); // re-render para refrescar los "hace Xs"

  const mapRef = useRef<any>(null);
  const markersRef = useRef<Record<string, { driver?: any; dest?: any; destDir?: "left" | "right" }>>({});
  const localMarkerRef = useRef<any>(null);
  const [leafletReady, setLeafletReady] = useState(false);
  const prevIdsRef = useRef<string>("");
  const refetchTimer = useRef<any>(null);

  const fetchOrders = useCallback(async (silent = false) => {
    if (!restaurantId) return;
    if (!silent) setLoading(true);
    try {
      const r = await fetch(`/api/panel/ecommerce/pos-orders/tracking?restaurantId=${restaurantId}`);
      const d = await r.json();
      if (r.ok && d.orders) setOrders(d.orders);
      if (r.ok && "local" in d) setLocal(d.local);
    } catch { /* noop */ }
    setLoading(false);
  }, [restaurantId]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  // Re-render cada 10s para actualizar los "hace Xs".
  useEffect(() => { const t = setInterval(() => force((n) => n + 1), 10000); return () => clearInterval(t); }, []);

  // Carga Leaflet (CDN) una vez.
  useEffect(() => {
    if ((window as any).L) { setLeafletReady(true); return; }
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    document.head.appendChild(css);
    const js = document.createElement("script");
    js.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    js.onload = () => setLeafletReady(true);
    document.body.appendChild(js);
  }, []);

  // Realtime: pings de ubicación actualizan PosOrder. Movemos el marcador sin
  // refetch; si cambia la membresía (nuevo/entregado), refrescamos la lista.
  useEffect(() => {
    if (!restaurantId) return;
    const scheduleRefetch = () => { clearTimeout(refetchTimer.current); refetchTimer.current = setTimeout(() => fetchOrders(true), 800); };
    const channel = supabase
      .channel(`tracking-${restaurantId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "PosOrder", filter: `restaurantId=eq.${restaurantId}` }, (payload: any) => {
        if (payload.eventType === "UPDATE") {
          const row = payload.new;
          if (row.opsStage !== "out_for_delivery" || row.posStatus === "canceled") { scheduleRefetch(); return; }
          setOrders((prev) => {
            if (!prev.some((o) => o.id === row.id)) { scheduleRefetch(); return prev; }
            // Ping GPS del repartidor propio (lastLat/lng) o ubicación del courier
            // externo (courier.location, p. ej. Uber Eats) → mueve el marcador.
            const cLoc = row.courier && typeof row.courier === "object" ? (row.courier as any).location : null;
            const cLat = cLoc && typeof cLoc.lat === "number" ? cLoc.lat : null;
            const cLng = cLoc && typeof cLoc.lng === "number" ? cLoc.lng : null;
            return prev.map((o) => (o.id === row.id ? { ...o, driverLat: row.lastLat ?? cLat ?? o.driverLat, driverLng: row.lastLng ?? cLng ?? o.driverLng, lastPingAt: row.trackingLastPingAt ?? o.lastPingAt } : o));
          });
        } else { scheduleRefetch(); }
      })
      .subscribe((status) => setLive(status === "SUBSCRIBED"));
    const onVis = () => { if (document.visibilityState === "visible") fetchOrders(true); };
    document.addEventListener("visibilitychange", onVis);
    const backup = setInterval(() => fetchOrders(true), 20000);
    return () => { supabase.removeChannel(channel); document.removeEventListener("visibilitychange", onVis); clearInterval(backup); clearTimeout(refetchTimer.current); };
  }, [restaurantId, fetchOrders]);

  // Dibuja/actualiza marcadores.
  useEffect(() => {
    const L = (window as any).L;
    if (!leafletReady || !L) return;
    if (!mapRef.current) {
      mapRef.current = L.map("track-map", { zoomControl: true, attributionControl: false }).setView([-33.45, -70.66], 12);
      // Mapa en escala de grises (Esri Light Gray), sin API key.
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, maxNativeZoom: 16 }).addTo(mapRef.current);
      // Pane propio para los repartidores, POR ENCIMA de las casas y sus tarjetas
      // (tooltipPane=650) → el pin del repartidor nunca queda tapado.
      mapRef.current.createPane("drivers");
      const dp = mapRef.current.getPane("drivers"); if (dp) dp.style.zIndex = "680";
    }
    const map = mapRef.current;
    const seen = new Set<string>();
    const pts: [number, number][] = [];

    // Marcador del local (restaurante): edificio + pill con el nombre.
    if (local) {
      pts.push([local.lat, local.lng]);
      if (!localMarkerRef.current) {
        const icon = L.divIcon({ html: localIconHtml(), className: "", iconSize: [28, 28], iconAnchor: [14, 14] });
        localMarkerRef.current = L.marker([local.lat, local.lng], { icon, zIndexOffset: 1000 }).addTo(map)
          .bindTooltip(escapeHtml(local.name), { direction: "top", offset: [0, -14] });
      } else { localMarkerRef.current.setLatLng([local.lat, local.lng]); }
    }

    // Numeración por antigüedad: el pedido más antiguo es el #1 (sobre TODOS, para que
    // el número de cada pedido no cambie al filtrar).
    const numById = new Map<string, number>();
    orders
      .filter((o) => o.isDelivery && o.destLat != null && o.destLng != null)
      .slice()
      .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime())
      .forEach((o, i) => numById.set(o.id, i + 1));

    // El filtro de la lista también filtra el mapa: solo se pintan los pedidos de la etapa.
    const vis = filtro === "todos" ? orders : orders.filter((o) => stageKey(o.opsStage) === filtro);

    for (const o of vis) {
      seen.add(o.id);
      const m = markersRef.current[o.id] || (markersRef.current[o.id] = {});
      const brand = courierBrand(o.courierName);
      const color = brand ? brand.color : (o.courierName ? PURPLE : BLUE);
      // ¿Ya va en camino con el pedido? (retiró / en reparto) → cajita 📦 en el pin.
      const carrying = o.opsStage === "out_for_delivery";
      if (o.driverLat != null && o.driverLng != null) {
        pts.push([o.driverLat, o.driverLng]);
        // Externo → LOGO de la marca; propio → foto o inicial. Siempre con 📦 si va en camino.
        const icon = L.divIcon({
          html: driverIconHtml({ name: o.driverName, color, photo: o.driverPhoto, provider: brand?.provider ?? null, carrying }),
          className: "", iconSize: [40, 44], iconAnchor: [20, 40],
        });
        const tipName = brand ? `${o.courierName}${o.driverName ? ` · ${o.driverName}` : ""}` : (o.driverName || "Repartidor");
        if (!m.driver) m.driver = L.marker([o.driverLat, o.driverLng], { icon, pane: "drivers", zIndexOffset: 1000 }).addTo(map).bindTooltip(tipName, { direction: "top", offset: [0, -40] });
        else { m.driver.setLatLng([o.driverLat, o.driverLng]); m.driver.setIcon(icon); m.driver.setTooltipContent(tipName); }
      }
      // La casa del cliente solo para pedidos delivery con coordenadas.
      if (o.isDelivery && o.destLat != null && o.destLng != null) {
        pts.push([o.destLat, o.destLng]);
        const ageM = ageMinNum(o.createdAt);
        const color2 = orderColor(o.opsStage, ageM);
        // La ubicación del cliente SIEMPRE es una casa (antes usaba el emoji de la
        // etapa, que en "en reparto" mostraba una moto 🛵). La etapa ya se ve en el color.
        const emoji = "🏠";
        const num = numById.get(o.id) || 0;
        const shortAddr = (o.addressLine || "").split(",")[0].trim();
        // Repartidor asignado: externo → marca (· nombre si lo trae); propio → nombre.
        const driverLabel = brand
          ? `${o.courierName}${o.driverName ? ` · ${o.driverName}` : ""}`
          : (o.driverName || null);
        const tip = homePillHtml(num, color2, o.customerName || "Cliente", shortAddr, ageLabel(ageM), o.paid, driverLabel);
        const homeIcon = L.divIcon({ html: homeIconHtml(color2, emoji), className: "", iconSize: [28, 28], iconAnchor: [14, 14] });
        // La info abre hacia AFUERA del local: casas a la izquierda del local → pill a la
        // izquierda; a la derecha → a la derecha. Así no se amontona todo en el centro.
        const dir: "left" | "right" = local && o.destLng < local.lng ? "left" : "right";
        const tipOpts = { direction: dir, offset: (dir === "left" ? [-14, 0] : [14, 0]) as [number, number], permanent: true, opacity: 1, className: "qc-pill-tip" };
        if (!m.dest) {
          m.dest = L.marker([o.destLat, o.destLng], { icon: homeIcon }).addTo(map).bindTooltip(tip, tipOpts);
          m.destDir = dir;
        } else {
          m.dest.setLatLng([o.destLat, o.destLng]); m.dest.setIcon(homeIcon);
          // Si cambió el lado (ej. el local se reubicó o recién cargó), re-vincula con la nueva dirección.
          if (m.destDir !== dir) { m.dest.unbindTooltip(); m.dest.bindTooltip(tip, tipOpts); m.destDir = dir; }
          else { m.dest.setTooltipContent(tip); }
        }
      }
    }
    // Limpia marcadores de pedidos que ya no están.
    for (const id of Object.keys(markersRef.current)) {
      if (!seen.has(id)) { const m = markersRef.current[id]; if (m.driver) map.removeLayer(m.driver); if (m.dest) map.removeLayer(m.dest); delete markersRef.current[id]; }
    }
    // Ajusta el encuadre cuando cambia el conjunto visible (incluye el filtro), no en cada ping.
    const ids = (local ? "L," : "") + filtro + ":" + vis.map((o) => o.id).sort().join(",");
    if (ids !== prevIdsRef.current && pts.length) { map.fitBounds(pts, { padding: [50, 50], maxZoom: 15 }); prevIdsRef.current = ids; }
  }, [orders, local, leafletReady, filtro]);

  // Al tocar una tarjeta: encuadra el pedido con su repartidor (si está asignado y con
  // ubicación); si no hay repartidor, encuadra el pedido con el local.
  const focusOrder = (o: Delivery) => {
    const map = mapRef.current;
    if (!map) return;
    const hasDriver = o.driverLat != null && o.driverLng != null;
    const hasDest = o.destLat != null && o.destLng != null;
    const pts: [number, number][] = [];
    if (hasDest) pts.push([o.destLat!, o.destLng!]);
    if (hasDriver) pts.push([o.driverLat!, o.driverLng!]);
    else if (local) pts.push([local.lat, local.lng]);
    if (pts.length >= 2) map.fitBounds(pts, { padding: [80, 80], maxZoom: 16, animate: true });
    else if (pts.length === 1) map.setView(pts[0], 16, { animate: true });
    else if (local) map.setView([local.lat, local.lng], 14, { animate: true });
  };
  const fitAll = () => {
    const map = mapRef.current;
    const pts: [number, number][] = [];
    if (local) pts.push([local.lat, local.lng]);
    const vis = filtro === "todos" ? orders : orders.filter((o) => stageKey(o.opsStage) === filtro);
    for (const o of vis) { if (o.driverLat != null && o.driverLng != null) pts.push([o.driverLat, o.driverLng]); if (o.isDelivery && o.destLat != null && o.destLng != null) pts.push([o.destLat, o.destLng]); }
    if (map && pts.length) map.fitBounds(pts, { padding: [50, 50], maxZoom: 15 });
  };

  const STAGE_META: Record<"preparing" | "ready" | "out_for_delivery", { short: string; color: string }> = {
    preparing: { short: "En preparación", color: YELLOW },
    ready: { short: "Listo", color: BLUE },
    out_for_delivery: { short: "En reparto", color: GREEN },
  };
  const counts = { todos: orders.length, preparing: 0, ready: 0, out_for_delivery: 0 };
  for (const o of orders) counts[stageKey(o.opsStage)]++;
  // Orden: el más antiguo primero (lleva más tiempo esperando = más urgente). Coincide con
  // la numeración de los pines del mapa (#1 = el más antiguo).
  const lista = (filtro === "todos" ? orders : orders.filter((o) => stageKey(o.opsStage) === filtro))
    .slice()
    .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime());
  const FILTROS: { key: typeof filtro; label: string; n: number }[] = [
    { key: "todos", label: "Todos", n: counts.todos },
    { key: "out_for_delivery", label: "En reparto", n: counts.out_for_delivery },
    { key: "ready", label: "Listo", n: counts.ready },
    { key: "preparing", label: "Preparación", n: counts.preparing },
  ];

  // Línea de tiempo por repartidor PROPIO: cada motorista con sus pedidos activos, ordenados por
  // URGENCIA (menos minutos restantes primero = el que debería entregar antes). Deja ver si el
  // repartidor va en el orden correcto.
  const remMin = (o: Delivery) => (o.promisedMinutes != null && o.createdAt ? o.promisedMinutes - (Date.now() - new Date(o.createdAt).getTime()) / 60000 : Infinity);
  const urgColor = (o: Delivery) => { const r = remMin(o); if (r === Infinity) return "#9ca3af"; if (r < 0) return "#ef4444"; if (r <= 10) return "#f59e0b"; return "#22c55e"; };
  const rutas = (() => {
    const map = new Map<string, { id: string; name: string; photo: string | null; orders: Delivery[] }>();
    for (const o of orders) {
      if (!o.driverId || courierBrand(o.courierName)) continue; // solo repartidor propio
      if (o.opsStage !== "out_for_delivery" && o.opsStage !== "ready") continue; // lo que lleva o está por salir
      const e = map.get(o.driverId) || { id: o.driverId, name: o.driverName || "Repartidor", photo: o.driverPhoto, orders: [] };
      e.orders.push(o);
      map.set(o.driverId, e);
    }
    return [...map.values()].map((d) => ({ ...d, orders: d.orders.slice().sort((a, b) => remMin(a) - remMin(b)) })).filter((d) => d.orders.length);
  })();

  return (
    <div style={{ maxWidth: 1240, margin: "0 auto", padding: "8px 4px 60px" }}>
      <style>{`
        .leaflet-tooltip.qc-pill-tip { background: transparent; border: none; box-shadow: none; padding: 0; white-space: nowrap; }
        .leaflet-tooltip.qc-pill-tip::before { display: none; }
        .qc-pill { display: inline-flex; align-items: stretch; gap: 0; background: #fff; border-radius: 10px; box-shadow: 0 2px 8px rgba(0,0,0,.22); overflow: hidden; font-family: sans-serif; max-width: 240px; }
        .qc-pill-left { flex-shrink: 0; min-width: 38px; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 4px 6px; color: #fff; }
        .qc-pill-num { font-weight: 900; font-size: 14px; line-height: 1.1; }
        .qc-pill-time { font-weight: 700; font-size: 10px; line-height: 1.1; opacity: .95; margin-top: 1px; white-space: nowrap; }
        .qc-pill-right { padding: 4px 9px 4px 8px; min-width: 0; display: flex; flex-direction: column; justify-content: center; }
        .qc-pill-name { font-weight: 800; font-size: 12px; color: #111827; line-height: 1.2; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .qc-pill-addr { font-size: 11px; color: #4b5563; line-height: 1.25; margin-top: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 190px; }
        .qc-pill-pay { font-size: 10.5px; font-weight: 700; color: #374151; line-height: 1.25; margin-top: 1px; }
        /* ── Línea de tiempo por repartidor ── */
        .rt-wrap { display: flex; flex-direction: column; gap: 10px; margin-bottom: 16px; }
        .rt-card { background: var(--adm-card); border: 1px solid var(--adm-card-border); border-radius: 14px; padding: 12px 14px; }
        .rt-head { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
        .rt-ava { width: 34px; height: 34px; border-radius: 50%; object-fit: cover; flex: none; background: #1d4ed8; color: #fff; display: grid; place-items: center; font-weight: 800; font-size: 14px; font-family: ${F}; border: 2px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.2); }
        .rt-nm { font-family: ${F}; font-weight: 800; font-size: .92rem; color: var(--adm-text); }
        .rt-badge { display: inline-flex; align-items: center; gap: 5px; font-family: ${FB}; font-size: .68rem; font-weight: 800; color: #1d4ed8; background: rgba(59,130,246,.12); border-radius: 999px; padding: 2px 8px; }
        .rt-badge i { width: 6px; height: 6px; border-radius: 50%; background: #3b82f6; animation: rtpulse 1.4s ease-in-out infinite; }
        @keyframes rtpulse { 0%,100% { opacity: 1; transform: scale(1);} 50% { opacity: .35; transform: scale(.7);} }
        .rt-strip { display: flex; align-items: stretch; gap: 0; overflow-x: auto; padding: 2px 0 6px; scrollbar-width: thin; }
        .rt-strip::-webkit-scrollbar { height: 6px; } .rt-strip::-webkit-scrollbar-thumb { background: var(--adm-card-border); border-radius: 99px; }
        .rt-conn { flex: 1 0 26px; min-width: 26px; align-self: flex-start; height: 3px; margin-top: 12px; border-radius: 3px; background-image: linear-gradient(90deg, var(--adm-card-border) 0 50%, transparent 0); background-size: 10px 3px; animation: rtflow 0.9s linear infinite; }
        @keyframes rtflow { to { background-position: 10px 0; } }
        .rt-stop { flex: none; display: flex; flex-direction: column; align-items: center; gap: 5px; width: 118px; background: none; border: 0; cursor: pointer; padding: 0 2px; }
        .rt-dot { width: 27px; height: 27px; border-radius: 50%; color: #fff; display: grid; place-items: center; font-family: ${F}; font-weight: 800; font-size: 13px; border: 2px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.22); flex: none; }
        .rt-stop:first-child .rt-dot { box-shadow: 0 0 0 3px rgba(239,68,68,.18), 0 1px 4px rgba(0,0,0,.22); }
        .rt-lab { display: flex; flex-direction: column; align-items: center; gap: 1px; min-width: 0; width: 100%; }
        .rt-lab b { font-family: ${F}; font-size: .74rem; font-weight: 800; color: var(--adm-text); max-width: 112px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .rt-rem { font-family: ${FB}; font-size: .7rem; font-weight: 800; }
        .rt-addr { font-family: ${FB}; font-size: .64rem; color: var(--adm-text3); max-width: 112px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      `}</style>
      <Link href="/panel" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text3)", textDecoration: "none", marginBottom: 16 }}>
        <ArrowLeft size={15} /> Centro de pedidos
      </Link>

      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
        <div style={{ width: 42, height: 42, borderRadius: 12, background: `${ACCENT}1a`, display: "flex", alignItems: "center", justifyContent: "center" }}><Navigation size={20} color={ACCENT} /></div>
        <div style={{ flex: 1, minWidth: 160 }}>
          <h1 style={{ fontFamily: F, fontSize: "1.3rem", fontWeight: 800, color: "var(--adm-text)", margin: 0 }}>Seguimiento en vivo</h1>
          <p style={{ fontFamily: FB, fontSize: "0.8rem", color: "var(--adm-text2)", margin: "2px 0 0" }}>El local, la ubicación de cada pedido activo y los repartidores en tiempo real.</p>
        </div>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 10px", borderRadius: 999, fontFamily: F, fontSize: "0.72rem", fontWeight: 700, background: live ? "rgba(34,197,94,0.12)" : "var(--adm-hover)", color: live ? GREEN : "var(--adm-text3)" }}>
          <Radio size={13} /> {live ? "En vivo" : "Conectando…"}
        </span>
        <button onClick={() => fetchOrders()} title="Refrescar" style={{ width: 38, height: 38, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", cursor: "pointer" }}><RefreshCw size={16} /></button>
      </div>

      {/* ── Línea de tiempo por repartidor propio: los pedidos que lleva, ordenados por urgencia
             (el que debería entregar primero, arriba a la izquierda). Toca un pedido para verlo en el mapa. ── */}
      {rutas.length > 0 && (
        <div className="rt-wrap">
          <span style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 800, color: "var(--adm-text2)" }}>🛵 En ruta por repartidor <span style={{ fontFamily: FB, fontWeight: 600, color: "var(--adm-text3)" }}>· ordenado por urgencia (lo más apremiante primero)</span></span>
          {rutas.map((d) => (
            <div key={d.id} className="rt-card">
              <div className="rt-head">
                {d.photo ? <img className="rt-ava" src={d.photo} alt="" referrerPolicy="no-referrer" /> : <span className="rt-ava">{d.name.trim().charAt(0).toUpperCase()}</span>}
                <span className="rt-nm">{d.name}</span>
                <span className="rt-badge"><i />{d.orders.length} {d.orders.length === 1 ? "pedido" : "pedidos"} · en ruta</span>
                <button type="button" onClick={() => setReplay({ id: d.id })} title="Ver cómo entregó (replay del día)"
                  style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 10px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "transparent", color: "#2563eb", fontFamily: F, fontSize: "0.74rem", fontWeight: 700, cursor: "pointer" }}>▶ Ver recorrido</button>
              </div>
              <div className="rt-strip">
                {d.orders.map((o, i) => {
                  const r = remMin(o);
                  const col = urgColor(o);
                  const remLabel = r === Infinity ? "sin tiempo" : r < 0 ? `${Math.ceil(-r)}m tarde` : `${Math.ceil(r)}m rest.`;
                  const addr = (o.addressLine || "").split(",")[0].trim();
                  return (
                    <span key={o.id} style={{ display: "contents" }}>
                      {i > 0 && <span className="rt-conn" />}
                      <button type="button" className="rt-stop" onClick={() => focusOrder(o)} title={`${o.customerName || "Cliente"}${o.addressLine ? ` · ${o.addressLine}` : ""}${o.paid ? " · Pagado" : " · Por pagar"}`}>
                        <span className="rt-dot" style={{ background: col }}>{i + 1}</span>
                        <span className="rt-lab">
                          <b>{o.customerName || "Cliente"}</b>
                          <span className="rt-rem" style={{ color: col }}>{remLabel}</span>
                          <span className="rt-addr">{addr || (o.paid ? "Pagado" : "Por pagar")}</span>
                        </span>
                      </button>
                    </span>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: "flex", gap: 16, alignItems: "flex-start", flexWrap: "wrap" }}>
        {/* Lista de repartos */}
        <div style={{ width: 340, flexShrink: 0, minWidth: 280, flex: "1 1 300px", maxWidth: 380, display: "flex", flexDirection: "column", gap: 10 }}>
          <div role="tablist" aria-label="Filtrar pedidos por etapa" style={{ display: "flex", gap: 3, padding: 4, borderRadius: 12, background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)" }}>
            {FILTROS.map((f) => {
              const on = filtro === f.key;
              return (
                <button key={f.key} role="tab" aria-selected={on} onClick={() => setFiltro(f.key)} style={{ flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, padding: "7px 6px", borderRadius: 9, border: "none", background: on ? "var(--adm-card)" : "transparent", color: on ? "var(--adm-text)" : "var(--adm-text3)", boxShadow: on ? "0 1px 3px rgba(0,0,0,.14)" : "none", fontFamily: F, fontSize: "0.76rem", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap", transition: "background .15s, color .15s" }}>
                  {f.label}
                  <span style={{ fontFamily: FB, fontSize: "0.68rem", fontWeight: 800, color: on ? "var(--adm-text2)" : "var(--adm-text3)", background: on ? "var(--adm-hover)" : "transparent", borderRadius: 999, padding: on ? "1px 6px" : "1px 2px", minWidth: 16, textAlign: "center" }}>{f.n}</span>
                </button>
              );
            })}
          </div>

          {loading ? (
            <CargaQC enLinea />
          ) : lista.length === 0 ? (
            <div style={{ padding: "30px 16px", textAlign: "center", background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14 }}>
              <p style={{ fontFamily: F, fontSize: "0.95rem", fontWeight: 700, color: "var(--adm-text)", margin: "0 0 4px" }}>
                {filtro === "out_for_delivery" ? "Sin repartos activos" : filtro === "preparing" ? "Nada en preparación" : filtro === "ready" ? "Nada listo para entregar" : "Sin pedidos activos"}
              </p>
              <p style={{ fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text3)", margin: 0 }}>
                {filtro === "out_for_delivery" ? "Cuando un repartidor tome un pedido, aparecerá aquí con su ubicación en vivo." : "Los pedidos de esta etapa aparecerán aquí."}
              </p>
            </div>
          ) : (
            lista.map((o) => {
              const ago = agoLabel(o.lastPingAt);
              const brand = courierBrand(o.courierName);
              const badgeColor = brand ? brand.color : o.courierName ? PURPLE : BLUE;
              const dotColor = o.courierName ? badgeColor : ago.none ? GRAY : ago.stale ? RED : GREEN;
              const sk = stageKey(o.opsStage);
              const sm = STAGE_META[sk];
              const enRuta = sk === "out_for_delivery";
              const tieneRepartidor = !!(o.driverName || o.courierName);
              const cd = countdown(o.createdAt, o.promisedMinutes);
              return (
                <div key={o.id} onClick={() => focusOrder(o)} style={{ background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 14, padding: 13, cursor: "pointer" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                    {enRuta && tieneRepartidor ? (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: F, fontSize: "0.8rem", fontWeight: 800, color: badgeColor, background: `${badgeColor}14`, borderRadius: 7, padding: "3px 8px" }}>
                        <Bike size={12} /> {brand ? `${o.courierName}${o.driverName ? ` · ${o.driverName}` : ""}` : (o.driverName || o.courierName)}
                      </span>
                    ) : (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: F, fontSize: "0.8rem", fontWeight: 800, color: sm.color, background: `${sm.color}1a`, borderRadius: 7, padding: "3px 9px" }}>
                        <span style={{ width: 7, height: 7, borderRadius: "50%", background: sm.color, flexShrink: 0 }} /> {sm.short}
                      </span>
                    )}
                    {enRuta ? (
                      <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 5, fontFamily: FB, fontSize: "0.72rem", fontWeight: 700, color: dotColor }}>
                        <span style={{ width: 8, height: 8, borderRadius: "50%", background: dotColor }} /> {o.courierName ? (o.courierStatus || "courier") : ago.text}
                      </span>
                    ) : (
                      <span style={{ marginLeft: "auto", fontFamily: FB, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text3)" }}>{agoLabel(o.createdAt).text}</span>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 800, color: "var(--adm-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.customerName || (o.orderReference ? `#${o.orderReference}` : "Pedido")}</span>
                    <span style={{ fontFamily: F, fontSize: "0.88rem", fontWeight: 800, color: ACCENT, flexShrink: 0 }}>{clp(o.totalAmount)}</span>
                  </div>
                  {o.addressLine && <div style={{ display: "flex", alignItems: "flex-start", gap: 5, marginTop: 4, fontFamily: FB, fontSize: "0.76rem", color: "var(--adm-text2)" }}><MapPin size={12} style={{ marginTop: 2, flexShrink: 0 }} /> {o.addressLine}</div>}
                  {cd && (
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 7, marginTop: 9, padding: "6px 10px", borderRadius: 9, background: cd.bg, color: cd.color }} title={`Tiempo prometido al cliente: ${o.promisedMinutes} min`}>
                      <Timer size={14} style={{ flexShrink: 0 }} />
                      <span style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 800 }}>{cd.text}</span>
                      <span style={{ fontFamily: FB, fontSize: "0.7rem", fontWeight: 600, opacity: 0.85 }}>{cd.sub}</span>
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8, marginTop: 9, flexWrap: "wrap" }} onClick={(e) => e.stopPropagation()}>
                    {o.customerPhone && <a href={`tel:${o.customerPhone}`} style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 10px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", fontFamily: F, fontSize: "0.74rem", fontWeight: 700, textDecoration: "none" }}><Phone size={12} /> Llamar cliente</a>}
                    {(o.trackingUrl || o.courierTrackingUrl) && <a href={(o.courierTrackingUrl || o.trackingUrl)!} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 10px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "transparent", color: BLUE, fontFamily: F, fontSize: "0.74rem", fontWeight: 700, textDecoration: "none" }}><ExternalLink size={12} /> Seguir</a>}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Mapa: pegajoso justo debajo de la barra superior sticky (~53px) y con alto = ventana,
            para que al bajar el scroll el mapa quede fijo y no se corra ni se esconda. */}
        <div style={{ flex: "2 1 420px", minWidth: 300, position: "sticky", top: 61, alignSelf: "flex-start" }}>
          <div style={{ position: "relative" }}>
            <div id="track-map" style={{ height: "calc(100dvh - 77px)", minHeight: 380, maxHeight: 900, borderRadius: 16, overflow: "hidden", border: "1px solid var(--adm-card-border)", background: "var(--adm-hover)" }} />
            <button onClick={fitAll} title="Centrar todo en el mapa" style={{ position: "absolute", top: 10, right: 10, zIndex: 500, display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 11px", borderRadius: 9, border: "1px solid var(--adm-card-border)", background: "var(--adm-card)", color: "var(--adm-text2)", fontFamily: F, fontSize: "0.74rem", fontWeight: 700, cursor: "pointer", boxShadow: "0 1px 4px rgba(0,0,0,.12)" }}><Crosshair size={13} /> Ver todo</button>
          </div>
        </div>
      </div>

      {replay && restaurantId && (
        <ReplayRecorrido
          restaurantId={restaurantId}
          driverId={replay.id}
          day={new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())}
          onClose={() => setReplay(null)}
        />
      )}
    </div>
  );
}

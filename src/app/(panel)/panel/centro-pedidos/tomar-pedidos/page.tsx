"use client";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ArrowLeft, Search, Plus, Minus, X, ShoppingCart, User, MapPin, CreditCard,
  Package, Bike, Trash2, Gift, MessageSquare, Tag, PencilLine, CheckCircle2, Loader2, UtensilsCrossed, ExternalLink,
} from "lucide-react";
import { useSessionContext } from "@/lib/admin/SessionContext";
import StoreStyles from "@/components/ecommerce/StoreStyles";
import AccompanimentsSection from "@/components/ecommerce/AccompanimentsSection";
import { useGoogleMaps } from "@/lib/ecommerce/useGoogleMaps";
import { formatPlaceAddress, placeAddressParts } from "@/lib/ecommerce/address";
import type { StorefrontData, StoreProduct, StoreOptionGroup } from "@/lib/ecommerce/storefront-data";
import type { AccompConfig } from "@/lib/ecommerce/accompaniments";
import { usePosFeatures } from "@/app/pos/lib/usePosFeatures";
import { juntarOpciones } from "@/lib/modificadores/texto";
import CargaQC from "@/components/v2/CargaQC";

const F = "var(--font-display)";
const FB = "var(--font-body)";

const fmt = (n: number) => "$" + Math.round(n || 0).toLocaleString("es-CL");

// Texto legible sobre un color de fondo (blanco si el fondo es oscuro, oscuro si
// es claro). Evita texto oscuro sobre un accent oscuro (ej. verde) en los botones.
function readableText(hex: string): string {
  const h = (hex || "").replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const r = parseInt(full.slice(0, 2), 16), g = parseInt(full.slice(2, 4), 16), b = parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return "#1a1a1a";
  const L = (0.299 * r + 0.587 * g + 0.114 * b) / 255; // luminancia perceptual
  return L > 0.6 ? "#1a1a1a" : "#fff";
}
const uid = () => Math.random().toString(36).slice(2);

// Cuentas por cliente (mesa): etiqueta legible de un comensal. Nombre custom si existe,
// si no "Cliente N". seat 0/null = "Compartido" (ítems de la mesa, sin cliente asignado).
function guestLabel(seat: number | null | undefined, names: Record<string, string>): string {
  if (!seat || seat <= 0) return "Compartido";
  const n = names?.[String(seat)]?.trim();
  return n || `Cliente ${seat}`;
}

const PAY_METHODS = [
  { id: "efectivo", label: "Efectivo" },
  { id: "tarjeta", label: "Tarjeta" },
  { id: "transferencia", label: "Transferencia" },
];

interface CartOption { group_id: string; group_name: string; value_id: string; value: string; price_delta: number; toteat_modifier_code: string | null }
interface CartItem {
  key: string; product_id: string; name: string; base_price: number; unit_price: number;
  quantity: number; toteat_code: string | null; options: CartOption[];
  comment: string; courtesy: boolean; courtesyReason: string;
  // Cuentas por cliente (mesa): nº de comensal al que se comanda el ítem (1..N; null/0 = compartido).
  seat?: number | null;
}

// ── Palette (POS claro, estilo Servio) ──
const C = {
  bg: "#f8fafc", card: "#ffffff", border: "#e2e8f0", border2: "#f1f5f9",
  text: "#0f172a", text2: "#64748b", text3: "#94a3b8", green: "#16a34a", red: "#ef4444", amber: "#f59e0b",
};

// Componente reutilizable: recibe el restaurantId por prop (el panel lo toma de
// la sesión; el POS lo toma de usePosRestaurant). `backHref`/`backLabel` definen
// el enlace "atrás" según dónde se embeba.
export function TomarPedidos({ restaurantId, backHref = "/panel/centro-pedidos", backLabel = "Centro de pedidos", disableToteat = false, tableLabel = null, existingOrderId = null, onDone, garzones = [], garzonesLoaded = true, defaultGarzon = null, preloadedData, modalMode = false }: { restaurantId?: string | null; backHref?: string; backLabel?: string; disableToteat?: boolean; tableLabel?: string | null; existingOrderId?: string | null; onDone?: () => void; garzones?: string[]; garzonesLoaded?: boolean; defaultGarzon?: string | null; preloadedData?: StorefrontData | null; modalMode?: boolean }) {
  const [data, setData] = useState<StorefrontData | null>(preloadedData || null);
  const [posAvailable, setPosAvailable] = useState(false);
  const [mapsKey, setMapsKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(!preloadedData);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!restaurantId || preloadedData) return;
    setLoading(true);
    Promise.all([
      fetch(`/api/panel/ecommerce/menu?restaurantId=${restaurantId}&forPos=1`).then((r) => (r.ok ? r.json() : Promise.reject(new Error("No se pudo cargar el catálogo")))),
      fetch(`/api/panel/ecommerce/status?restaurantId=${restaurantId}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
    ])
      .then(([menu, status]) => { setData(menu); setPosAvailable(!!status?.integrations?.pos); setMapsKey(status?.googleMapsKey || null); setErr(null); })
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  }, [restaurantId, preloadedData]);

  // Colapsa el sidebar del panel desde el primer render (antes de cargar), para
  // que no se vea aparecer y desaparecer. Se restaura al desmontar la página.
  return (
    <>
      {!modalMode && <CollapseSidebar />}
      {loading ? <CargaQC enLinea texto="Cargando catálogo…" />
        : err || !data ? <Center>{err || "No disponible"}</Center>
        : <POS data={data} restaurantId={restaurantId!} posAvailable={posAvailable && !disableToteat} disableToteat={disableToteat} mapsKey={mapsKey} backHref={modalMode ? "" : backHref} backLabel={modalMode ? "" : backLabel} tableLabel={tableLabel} existingOrderId={existingOrderId} onDone={onDone} garzones={garzones} garzonesLoaded={garzonesLoaded} defaultGarzon={defaultGarzon} modalMode={modalMode} />}
    </>
  );
}

// Oculta el sidebar del panel (desktop) mientras el tomador está montado.
function CollapseSidebar() {
  // Colapsa el sidebar (desktop) y neutraliza el zoom:1.03 del panel, que inflaba
  // el layout ~3% sobre 100vh y provocaba scroll externo (la fila Ecommerce/Nueva
  // ventana se movía). Sin zoom, el contenido cabe exacto y esa fila queda fija.
  return <style>{`
    .owl-main{ zoom:1 !important; }
    @media (min-width:768px){ .owl-sidebar{ display:none !important } .owl-main{ margin-left:0 !important } }
  `}</style>;
}

function Center({ children }: { children: React.ReactNode }) {
  return <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, minHeight: 300, fontFamily: FB, color: "var(--adm-text2)" }}>{children}</div>;
}

function POS({ data, restaurantId, posAvailable, disableToteat = false, mapsKey, backHref, backLabel, tableLabel = null, existingOrderId = null, onDone, garzones = [], garzonesLoaded = true, defaultGarzon = null, modalMode = false }: { data: StorefrontData; restaurantId: string; posAvailable: boolean; disableToteat?: boolean; mapsKey: string | null; backHref: string; backLabel: string; tableLabel?: string | null; existingOrderId?: string | null; onDone?: () => void; garzones?: string[]; garzonesLoaded?: boolean; defaultGarzon?: string | null; modalMode?: boolean }) {
  const { tenant, categories, products } = data;
  // Modo mesa (dine-in): el pedido se ancla a una mesa. Oculta tipo/cliente/
  // descuento/pago (el pago es al cobrar) y al enviar crea/suma al PosOrder dine-in.
  const isMesa = !!tableLabel;
  // Al ABRIR la mesa (sin existingOrderId) un modal pide comensales + garzón; los
  // valores quedan como INFO (read-only) en el carrito. Sin garzones configurados,
  // el garzón queda como "Garzón".
  const [covers, setCovers] = useState<string>(isMesa && !existingOrderId ? "2" : "");
  const [garzon, setGarzon] = useState<string>("");
  // Al abrir la mesa queda elegido el garzón que usa el POS (el usuario con sesión, si
  // calza con un garzón), apenas llega la lista. No pisa lo que el garzón ya eligió.
  useEffect(() => {
    if (isMesa && !existingOrderId && defaultGarzon && garzones.includes(defaultGarzon)) setGarzon((g) => g || defaultGarzon);
  }, [isMesa, existingOrderId, defaultGarzon, garzones]);
  // Hay garzones configurados pero nadie elegido: se pide elegir uno antes de abrir.
  const faltaGarzon = isMesa && !existingOrderId && garzones.length > 0 && !garzon.trim();
  const [mesaModalOpen, setMesaModalOpen] = useState<boolean>(isMesa && !existingOrderId);
  // Cuentas por cliente (mesa): cliente activo al que se comandan los productos
  // (0 = "Compartido"/mesa), y nombres opcionales por comensal ({ "1": "Ana", ... }).
  const perClient = usePosFeatures(restaurantId).perClient; // Cuentas por cliente (default OFF, se activa por local)
  const [activeSeat, setActiveSeat] = useState<number>(0); // 0 = Compartido (preseleccionado al abrir)
  const [guestNames, setGuestNames] = useState<Record<string, string>>({});
  const [renameSeat, setRenameSeat] = useState<number | null>(null); // modal de renombrar cliente
  const coversNum = Math.max(0, Math.round(Number(covers) || 0));
  // Mesa existente: sembrar comensales + nombres por cliente (para mostrar los chips
  // correctos al agregar una ronda). No pisa lo que el garzón edite después.
  useEffect(() => {
    if (!isMesa || !existingOrderId || !restaurantId) return;
    let alive = true;
    fetch(`/api/panel/ecommerce/pos-orders?restaurantId=${restaurantId}&id=${existingOrderId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d) return;
        if (d.covers) setCovers(String(d.covers));
        if (d.guestNames && typeof d.guestNames === "object") setGuestNames(d.guestNames as Record<string, string>);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [isMesa, existingOrderId, restaurantId]);
  const accent = tenant.primaryColor || "#F4A623";
  const deliveryMode = tenant.deliveryConfig?.mode ?? "zones";
  // Modos que resuelven la dirección con mapa/geocoding y cotizan por coordenadas
  // (distancia propia o cotización externa Uber).
  const geoMode = deliveryMode === "distance" || deliveryMode === "uber";
  const zones = tenant.deliveryZones ?? [];

  const [isWide, setIsWide] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setIsWide(mq.matches); on(); mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const [mobileTab, setMobileTab] = useState<"menu" | "cart">("cart");

  // Menú
  const [search, setSearch] = useState("");
  const [modalProduct, setModalProduct] = useState<StoreProduct | null>(null);

  // Carrito
  const [cart, setCart] = useState<CartItem[]>([]);
  const [openNoteKey, setOpenNoteKey] = useState<string | null>(null);
  const [courtesyKey, setCourtesyKey] = useState<string | null>(null);

  // Formulario
  const [deliveryType, setDeliveryType] = useState<"PICKUP" | "DELIVERY" | "QUICK">(tenant.pickupEnabled === false && tenant.deliveryEnabled ? "DELIVERY" : "PICKUP");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");

  // Nombre del cliente en la pestaña del navegador (útil con varias ventanas abiertas).
  useEffect(() => {
    const prev = document.title;
    document.title = customerName.trim() ? `${customerName.trim()} — Tomar pedidos` : `Tomar pedidos · ${tenant.name}`;
    return () => { document.title = prev; };
  }, [customerName, tenant.name]);
  const [address, setAddress] = useState("");
  const [apt, setApt] = useState("");
  const [zoneName, setZoneName] = useState("");
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [geo, setGeo] = useState<{ status: "idle" | "loading" | "ok" | "error"; msg: string; lat?: number; lng?: number }>({ status: "idle", msg: "" });
  // Dirección elegida con Autocomplete de Google (coordenadas precisas): evita
  // que el server geocodifique un texto ambiguo y caiga en un punto equivocado.
  const [picked, setPicked] = useState<{ lat: number; lng: number } | null>(null);
  const [addrParts, setAddrParts] = useState<import("@/lib/ecommerce/address").AddressParts | null>(null);
  const addrRef = useRef<HTMLInputElement>(null);
  const gmapsReady = useGoogleMaps(deliveryType === "DELIVERY" && geoMode ? mapsKey : null);
  const [paymentMethod, setPaymentMethod] = useState("");
  const [notes, setNotes] = useState("");
  const [discountType, setDiscountType] = useState<"percent" | "amount">("percent");
  const [discountInput, setDiscountInput] = useState("");
  const [accomNote, setAccomNote] = useState("");
  const [sendToPos, setSendToPos] = useState(true);

  const [showConfirm, setShowConfirm] = useState(false);
  const [sending, setSending] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const showToast = (m: string) => { clearTimeout(toastTimer.current); setToast(m); toastTimer.current = setTimeout(() => setToast(null), 1800); };

  // Totales
  const subtotal = useMemo(() => cart.reduce((s, i) => s + (i.courtesy ? 0 : i.unit_price * i.quantity), 0), [cart]);
  const discount = useMemo(() => {
    const v = parseFloat(discountInput) || 0;
    if (v <= 0) return 0;
    const raw = discountType === "percent" ? Math.round((subtotal * v) / 100) : Math.round(v);
    // El descuento nunca puede superar el subtotal (evita total negativo/$0 por error de tipeo).
    return Math.max(0, Math.min(raw, subtotal));
  }, [discountInput, discountType, subtotal]);
  const fee = deliveryType === "DELIVERY" ? deliveryFee : 0;
  const total = Math.max(0, subtotal + fee - discount);
  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);
  const cartLines = useMemo(() => cart.map((c) => ({ product_id: c.product_id, quantity: c.quantity })), [cart]);

  // Delivery: zona → fee
  const selectZone = (name: string) => {
    setZoneName(name);
    const z = zones.find((z) => z.name === name);
    setDeliveryFee(z ? z.fee : 0);
  };
  const selectedZone = zones.find((z) => z.name === zoneName);

  // Delivery: distancia → geocodificar (debounced)
  const geoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (deliveryType !== "DELIVERY" || !geoMode) return;
    clearTimeout(geoTimer.current);
    if (address.trim().length < 6) { setGeo({ status: "idle", msg: "" }); setDeliveryFee(0); return; }
    setGeo({ status: "loading", msg: "Calculando envío…" });
    geoTimer.current = setTimeout(async () => {
      try {
        const res = await fetch("/api/panel/ecommerce/delivery-quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, address: address.trim(), lat: picked?.lat, lng: picked?.lng }) });
        const q = await res.json();
        if (q.available) { setDeliveryFee(q.fee); setGeo({ status: "ok", msg: `🛵 ${fmt(q.fee)} · ${q.formatted}`, lat: q.lat, lng: q.lng }); }
        else { setDeliveryFee(0); setGeo({ status: "error", msg: `⚠️ ${q.reason || "Zona no disponible"}` }); }
      } catch { setDeliveryFee(0); setGeo({ status: "error", msg: "⚠️ Error al calcular" }); }
    }, picked ? 0 : 700);
  }, [address, picked, deliveryType, deliveryMode, restaurantId]);

  // Autocomplete de Google en el campo de dirección (coordenadas precisas).
  useEffect(() => {
    if (deliveryType !== "DELIVERY" || !geoMode || !gmapsReady || !addrRef.current) return;
    const g = (window as unknown as { google?: any }).google;
    if (!g?.maps?.places?.Autocomplete) return;
    const ac = new g.maps.places.Autocomplete(addrRef.current, {
      componentRestrictions: { country: ["cl"] },
      types: ["address"],
      fields: ["formatted_address", "address_components", "geometry"],
    });
    const listener = ac.addListener("place_changed", () => {
      const place = ac.getPlace();
      const loc = place?.geometry?.location;
      if (!loc) return;
      setAddress(formatPlaceAddress(place, addrRef.current!.value));
      setAddrParts(placeAddressParts(place, addrRef.current!.value));
      setPicked({ lat: loc.lat(), lng: loc.lng() });
    });
    const el = addrRef.current;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Enter") e.preventDefault(); };
    el.addEventListener("keydown", onKey);
    return () => { g.maps.event?.removeListener?.(listener); el.removeEventListener("keydown", onKey); };
  }, [deliveryType, deliveryMode, gmapsReady]);

  // Acciones de carrito
  const addToCart = useCallback((base: Omit<CartItem, "key" | "quantity" | "comment" | "courtesy" | "courtesyReason">, qty: number) => {
    // Si el envío a Toteat está activo, un producto sin código no se comanda.
    if (posAvailable && sendToPos && (!base.toteat_code || !String(base.toteat_code).trim())) {
      showToast(`⚠ "${base.name}" no tiene código Toteat — mapéalo en la carta`);
      return;
    }
    const optKey = JSON.stringify(base.options.map((o) => o.value_id).sort());
    // Cuentas por cliente: el ítem se comanda al cliente activo (en mesa). Se fusiona
    // solo con una línea del MISMO cliente (así "2× al Cliente 1" no se mezcla con el 2).
    const mySeat = isMesa && activeSeat > 0 ? activeSeat : null;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product_id === base.product_id && JSON.stringify(c.options.map((o) => o.value_id).sort()) === optKey && !c.courtesy && (c.seat ?? null) === mySeat);
      if (idx >= 0) return prev.map((c, i) => (i === idx ? { ...c, quantity: c.quantity + qty } : c));
      return [...prev, { ...base, key: uid(), quantity: qty, comment: "", courtesy: false, courtesyReason: "", seat: mySeat }];
    });
    if (search) setSearch("");
    showToast(`✓ ${base.name}${mySeat ? ` · ${guestLabel(mySeat, guestNames)}` : ""}`);
  }, [search, posAvailable, sendToPos, isMesa, activeSeat, guestNames]);

  const onProductClick = (p: StoreProduct) => {
    if (p.is_sold_out) { showToast("Agotado"); return; }
    if ((p.option_groups?.length ?? 0) > 0) setModalProduct(p);
    else addToCart({ product_id: p.id, name: p.name, base_price: p.price, unit_price: p.price, toteat_code: p.toteat_code, options: [] }, 1);
    if (!isWide) setMobileTab("cart");
  };
  const changeQty = (key: string, d: number) => setCart((prev) => prev.flatMap((c) => (c.key !== key ? [c] : c.quantity + d <= 0 ? [] : [{ ...c, quantity: c.quantity + d }])));
  const removeItem = (key: string) => setCart((prev) => prev.filter((c) => c.key !== key));
  const setComment = (key: string, comment: string) => setCart((prev) => prev.map((c) => (c.key === key ? { ...c, comment } : c)));
  const applyCourtesy = (key: string, reason: string) => { setCart((prev) => prev.map((c) => (c.key === key ? { ...c, courtesy: true, courtesyReason: reason } : c))); setCourtesyKey(null); };
  const removeCourtesy = (key: string) => setCart((prev) => prev.map((c) => (c.key === key ? { ...c, courtesy: false, courtesyReason: "" } : c)));
  // Cuentas por cliente: reasignar una línea a otro cliente (o a "Compartido").
  const moveItemSeat = (key: string, seat: number | null) => setCart((prev) => prev.map((c) => (c.key === key ? { ...c, seat: seat && seat > 0 ? seat : null } : c)));
  // Agrega un cliente nuevo (llegan más invitados): sube comensales y lo deja activo.
  const addGuest = () => { const next = coversNum + 1; setCovers(String(next)); setActiveSeat(next); };
  const setGuestName = (seat: number, name: string) => setGuestNames((prev) => { const n = { ...prev }; const t = name.trim(); if (t) n[String(seat)] = t; else delete n[String(seat)]; return n; });

  const addressFull = address.trim() + (apt.trim() ? ` · Dpto/casa: ${apt.trim()}` : "");

  // Validación
  const invalid = useMemo(() => {
    if (!cart.length) return "Agrega productos";
    if (isMesa) return null; // mesa: solo requiere productos (el pago es al cobrar)
    if (deliveryType !== "QUICK" && !customerName.trim()) return "Falta el nombre del cliente";
    // Teléfono obligatorio en retiro y delivery (no en venta rápida, que no pide cliente).
    if (deliveryType !== "QUICK" && !customerPhone.trim()) return "Falta el teléfono del cliente";
    if (deliveryType === "DELIVERY") {
      if (deliveryMode === "zones") { if (!selectedZone) return "Selecciona la zona de reparto"; if (selectedZone.minOrder && subtotal < selectedZone.minOrder) return `Mínimo en ${selectedZone.name}: ${fmt(selectedZone.minOrder)}`; }
      else if (geo.status !== "ok") return "Ingresa una dirección válida";
    }
    if (!paymentMethod) return "Selecciona el medio de pago";
    return null;
  }, [cart, customerName, customerPhone, deliveryType, deliveryMode, selectedZone, subtotal, geo.status, paymentMethod, isMesa]);

  async function submit() {
    setSending(true);
    try {
      // ── Modo mesa ──: crea el PosOrder dine-in (manual-order orderType=DINEIN) o
      // le suma una ronda (pos-orders action=addItems). El pago/boleta es al cobrar.
      if (isMesa) {
        const mesaItems = cart.map((i) => ({
          product_id: i.product_id, name: i.name, unit_price: i.courtesy ? 0 : i.unit_price,
          quantity: i.quantity, comment: i.comment, courtesy: i.courtesy, options: i.options,
          // Cuentas por cliente: a qué comensal se comandó el ítem.
          seat: i.seat ?? null,
          addedAt: new Date().toISOString(),
        }));
        const gnBody = Object.keys(guestNames).length ? guestNames : null;
        let res: Response;
        if (existingOrderId) {
          // Mesa existente: primero persiste comensales/nombres (pudo ampliarse o
          // renombrarse al agregar la ronda), luego agrega los ítems de esta ronda.
          await fetch("/api/panel/ecommerce/pos-orders", {
            method: "PATCH", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ restaurantId, id: existingOrderId, action: "updateMesaMeta", covers: coversNum || null, guestNames: gnBody }),
          }).catch(() => {});
          res = await fetch("/api/panel/ecommerce/pos-orders", {
            method: "PATCH", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ restaurantId, id: existingOrderId, action: "addItems", items: mesaItems }),
          });
        } else {
          res = await fetch("/api/panel/ecommerce/manual-order", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              restaurantId, orderType: "DINEIN", tableLabel, posNative: disableToteat,
              covers: covers ? Math.max(1, Math.round(Number(covers))) : null,
              garzon: garzon.trim() || (garzones.length === 0 ? "Garzón" : null),
              guestNames: gnBody,
              notes: [accomNote, notes.trim()].filter(Boolean).join(" | ") || null, items: mesaItems,
            }),
          });
        }
        const d = await res.json();
        if (!res.ok || (!d.ok && !d.order)) throw new Error(d.error || "No se pudo guardar");
        // La comanda de cocina la imprime el agente desde la cola (Path B, enrutada
        // por la config de impresión del local) — ver manual-order/addItems/queue.
        setShowConfirm(false);
        if (onDone) onDone(); else { setCart([]); showToast("✓ Agregado a la mesa"); }
        return;
      }
      const res = await fetch("/api/panel/ecommerce/manual-order", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantId,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          orderType: deliveryType,
          deliveryAddress: deliveryType === "DELIVERY" ? addressFull : null,
          deliveryAddressParts: deliveryType === "DELIVERY" ? addrParts : null,
          deliveryLat: geo.lat ?? null, deliveryLng: geo.lng ?? null,
          paymentMethod, notes: [accomNote, notes.trim()].filter(Boolean).join(" | ") || null,
          discount, deliveryFee: fee, sendToPos: posAvailable && sendToPos, posNative: disableToteat,
          items: cart.map((i) => ({
            product_id: i.product_id, name: i.name, unit_price: i.courtesy ? 0 : i.unit_price, quantity: i.quantity,
            toteat_code: i.toteat_code, comment: i.comment, courtesy: i.courtesy, courtesyReason: i.courtesyReason, options: i.options,
          })),
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.ok) throw new Error(d.error || "No se pudo registrar");
      // Venta rápida: muestra el correlativo del día (lo que se le canta al cliente).
      setSuccess(d.isQuick && d.displayName ? d.displayName : `#${d.orderNumber}`);
      // La comanda de cocina (si está activada) la imprime el agente desde la cola
      // junto con la comanda normal — igual que para los pedidos del ecommerce.
    } catch (e) { showToast(`❌ ${e instanceof Error ? e.message : "Error"}`); }
    finally { setSending(false); setShowConfirm(false); }
  }

  function reset() {
    setCart([]); setCustomerName(""); setCustomerPhone(""); setAddress(""); setAddrParts(null); setApt(""); setZoneName(""); setDeliveryFee(0);
    setGeo({ status: "idle", msg: "" }); setPaymentMethod(""); setNotes(""); setDiscountInput(""); setDiscountType("percent");
    setDeliveryType("PICKUP"); setAccomNote(""); setSuccess(null); setOpenNoteKey(null); setMobileTab("menu");
  }

  // ── Sub-vistas ──
  const filtered = search.trim() ? products.filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase())) : null;

  const menuPanel = (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden", background: C.bg }}>
      <div style={{ padding: 14, flexShrink: 0 }}>
        <div style={{ position: "relative" }}>
          <Search size={16} color={C.text3} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar producto…"
            style={{ width: "100%", padding: "10px 12px 10px 36px", borderRadius: 12, border: `1px solid ${C.border}`, background: C.card, fontFamily: FB, fontSize: "0.86rem", color: C.text, outline: "none" }} />
        </div>
        {!filtered && categories.length > 1 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
            {categories.map((cat) => (
              <a key={cat.id} href={`#cat-${cat.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`cat-${cat.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
                style={{ padding: "5px 11px", fontFamily: F, fontSize: "0.74rem", fontWeight: 700, borderRadius: 999, background: C.card, border: `1px solid ${C.border}`, color: C.text2, cursor: "pointer", textDecoration: "none" }}>{cat.name}</a>
            ))}
          </div>
        )}
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "0 14px 20px", scrollBehavior: "smooth" }}>
        {filtered ? (
          filtered.length === 0 ? <p style={{ textAlign: "center", color: C.text3, fontFamily: FB, padding: 30 }}>Sin resultados</p>
            : <ProductGrid products={filtered} accent={accent} showDesc={tenant.posShowDescriptions} onClick={onProductClick} />
        ) : (
          categories.map((cat) => {
            const catProducts = products.filter((p) => p.category_id === cat.id);
            if (!catProducts.length) return null;
            return (
              <div key={cat.id} id={`cat-${cat.id}`} style={{ marginBottom: 22, scrollMarginTop: 8 }}>
                <h2 style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: F, fontSize: "0.86rem", fontWeight: 800, color: C.text, margin: "6px 0 10px" }}>
                  <span style={{ width: 5, height: 18, borderRadius: 999, background: accent }} />{cat.name}
                </h2>
                <ProductGrid products={catProducts} accent={accent} showDesc={tenant.posShowDescriptions} onClick={onProductClick} />
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  const cartPanel = (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: C.card, overflow: "hidden" }}>
      <div style={{ flex: 1, overflowY: "auto" }}>
        {/* Modo mesa: banner de la mesa (sin selector de tipo ni datos de cliente) */}
        {isMesa && (
          <div style={{ display: "flex", alignItems: "center", gap: 11, padding: "14px 16px", borderBottom: `1px solid ${C.border2}`, background: `${accent}0f` }}>
            <div style={{ width: 40, height: 40, borderRadius: 11, background: accent, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <UtensilsCrossed size={19} color={readableText(accent)} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: F, fontSize: "1.05rem", fontWeight: 800, color: C.text, lineHeight: 1.15 }}>Mesa {tableLabel}</div>
              <div style={{ fontFamily: FB, fontSize: "0.76rem", color: C.text2 }}>{existingOrderId ? "Agregar productos a la cuenta" : "Nuevo pedido de mesa"}</div>
            </div>
          </div>
        )}

        {/* Mesa: info de comensales + garzón (se llenan en el modal de apertura).
            Read-only; al tocarla se reabre el modal para corregir. */}
        {isMesa && !existingOrderId && (
          <button
            onClick={() => setMesaModalOpen(true)}
            style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "11px 16px", borderBottom: `1px solid ${C.border2}`, background: "transparent", border: "none", cursor: "pointer", textAlign: "left" }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: FB, fontSize: "0.85rem", fontWeight: 600, color: C.text }}>
              <User size={14} color={C.text2} /> {covers ? `${covers} comensales` : "Comensales —"}
            </span>
            <span style={{ color: C.border }}>·</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: FB, fontSize: "0.85rem", fontWeight: 600, color: C.text }}>
              <User size={14} color={C.text2} /> {garzon || (garzones.length === 0 ? "Garzón" : "Sin asignar")}
            </span>
            <PencilLine size={14} color={C.text3} style={{ marginLeft: "auto" }} />
          </button>
        )}

        {/* Tipo de venta (Retiro / Delivery / Venta rápida) */}
        {!isMesa && (
        <div style={{ display: "flex", gap: 8, padding: 14, borderBottom: `1px solid ${C.border2}`, flexWrap: "wrap" }}>
          {tenant.pickupEnabled && <TypeBtn active={deliveryType === "PICKUP"} onClick={() => setDeliveryType("PICKUP")} icon={<Package size={15} />} label="Retiro" activeBg={C.text} />}
          {tenant.deliveryEnabled && <TypeBtn active={deliveryType === "DELIVERY"} onClick={() => setDeliveryType("DELIVERY")} icon={<Bike size={15} />} label="Delivery" activeBg={accent} />}
          <TypeBtn active={deliveryType === "QUICK"} onClick={() => setDeliveryType("QUICK")} icon={<Package size={15} />} label="Venta rápida" activeBg={C.text} />
        </div>
        )}

        {/* Cliente — no se pide en venta rápida (el nombre es un correlativo diario) */}
        {!isMesa && deliveryType !== "QUICK" && (
          <Section icon={<User size={13} />} title="Cliente">
            <div style={{ display: "flex", gap: 8 }}>
              <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Nombre *" style={{ ...inp, flex: 1, minWidth: 0 }} />
              <div style={{ display: "flex", alignItems: "center", flex: 1, minWidth: 0, borderRadius: 10, border: `1px solid ${C.border}`, background: C.card, overflow: "hidden" }}>
                <span style={{ display: "flex", alignItems: "center", gap: 5, paddingLeft: 11, paddingRight: 4, fontSize: 13, color: C.text3, userSelect: "none", flexShrink: 0 }} aria-hidden>
                  <svg width="20" height="14" viewBox="0 0 20 14" style={{ borderRadius: 2, flexShrink: 0, boxShadow: "0 0 0 .5px rgba(0,0,0,.1)" }}><rect width="20" height="14" fill="#D52B1E"/><rect width="20" height="7" fill="#fff"/><rect width="7" height="7" fill="#002868"/><polygon points="3.5,1.8 4.1,3.6 2,2.5 5,2.5 2.9,3.6" fill="#fff"/></svg>
                  +56
                </span>
                <input value={customerPhone} onChange={(e) => { let v = e.target.value; if (v.startsWith("+56")) v = v.slice(3); else if (v.startsWith("56") && v.length > 9) v = v.slice(2); setCustomerPhone(v.trimStart()); }} placeholder="9 1234 5678" type="tel"
                  style={{ flex: 1, padding: "9px 11px 9px 0", border: "none", background: "transparent", color: C.text, fontFamily: "var(--sans)", fontSize: 13, outline: "none", minWidth: 0 }} />
              </div>
            </div>
          </Section>
        )}

        {/* Dirección / zona */}
        {deliveryType === "DELIVERY" && (
          <Section icon={<MapPin size={13} />} title="Entrega">
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <input ref={addrRef} value={address} onChange={(e) => { setAddress(e.target.value); setPicked(null); }} placeholder="Escribe y elige la dirección de la lista *" style={inp} />
              <input value={apt} onChange={(e) => setApt(e.target.value)} placeholder="Dpto / Piso (opcional)" style={inp} />
              {deliveryMode === "zones" ? (
                <>
                  <select value={zoneName} onChange={(e) => selectZone(e.target.value)} style={{ ...inp, appearance: "auto" }}>
                    <option value="">Selecciona la zona…</option>
                    {zones.map((z) => <option key={z.name} value={z.name}>{z.name} — {fmt(z.fee)}{z.minOrder ? ` (mín. ${fmt(z.minOrder)})` : ""}</option>)}
                  </select>
                  {selectedZone && <p style={{ fontFamily: FB, fontSize: "0.74rem", color: selectedZone.minOrder && subtotal < selectedZone.minOrder ? C.red : C.green, margin: 0 }}>{selectedZone.minOrder && subtotal < selectedZone.minOrder ? `⚠️ Mínimo ${fmt(selectedZone.minOrder)}` : `🛵 Envío ${fmt(selectedZone.fee)}`}</p>}
                  {zones.length === 0 && <p style={{ fontFamily: FB, fontSize: "0.74rem", color: C.text3, margin: 0 }}>No hay zonas configuradas.</p>}
                </>
              ) : (
                geo.msg && <p style={{ fontFamily: FB, fontSize: "0.74rem", color: geo.status === "ok" ? C.green : geo.status === "error" ? C.red : C.text3, margin: 0 }}>{geo.status === "loading" ? "⏳ " : ""}{geo.msg}</p>
              )}
            </div>
          </Section>
        )}

        {/* Cuentas por cliente (mesa): a quién se le comanda lo que se agregue.
            "Compartido" = ítems de la mesa (sin cliente). + agrega un invitado. */}
        {isMesa && perClient && (() => {
          const seatCount = Math.max(coversNum, activeSeat, 1);
          const chip = (n: number, label: string) => {
            const on = activeSeat === n;
            return (
              <button key={n} onClick={() => setActiveSeat(n)}
                style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 10px", borderRadius: 999, cursor: "pointer", fontFamily: F, fontSize: "0.76rem", fontWeight: 700, border: on ? `2px solid ${accent}` : `1px solid ${C.border}`, background: on ? `${accent}18` : C.card, color: on ? C.text : C.text2 }}>
                {label}
                {on && n > 0 && (
                  <span role="button" tabIndex={0} aria-label="Renombrar cliente" onClick={(e) => { e.stopPropagation(); setRenameSeat(n); }} style={{ display: "inline-flex", color: C.text3 }}>
                    <PencilLine size={12} />
                  </span>
                )}
              </button>
            );
          };
          return (
            <div style={{ padding: "12px 14px", borderBottom: `1px solid ${C.border2}` }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
                <User size={13} color={C.text2} />
                <span style={{ fontFamily: F, fontSize: "0.72rem", fontWeight: 800, color: C.text, textTransform: "uppercase", letterSpacing: ".04em" }}>Comandar a</span>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {chip(0, "Compartido")}
                {Array.from({ length: seatCount }, (_, i) => i + 1).map((n) => chip(n, guestLabel(n, guestNames)))}
                <button onClick={addGuest} title="Agregar cliente"
                  style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "6px 10px", borderRadius: 999, cursor: "pointer", fontFamily: F, fontSize: "0.76rem", fontWeight: 700, border: `1px dashed ${C.border}`, background: C.card, color: C.text2 }}>
                  <Plus size={12} /> Cliente
                </button>
              </div>
            </div>
          );
        })()}

        {/* Pedido */}
        <Section icon={<ShoppingCart size={13} />} title="Pedido" badge={cartCount || undefined} accent={accent}>
          {cart.length === 0 ? <p style={{ fontFamily: FB, fontSize: "0.84rem", color: C.text3, textAlign: "center", padding: 12 }}>Agrega productos del menú</p> : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {cart.map((item) => {
                const noteOpen = openNoteKey === item.key;
                return (
                  <div key={item.key} style={{ borderRadius: 12, border: `1px solid ${item.courtesy ? "#fde68a" : C.border2}`, background: item.courtesy ? "#fffbeb" : C.bg }}>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: 10 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ fontFamily: FB, fontSize: "0.84rem", fontWeight: 600, color: C.text, margin: 0, lineHeight: 1.3 }}>{item.name}</p>
                        {item.options.length > 0 && <p style={{ fontFamily: FB, fontSize: "0.72rem", color: C.text3, margin: "2px 0 0" }}>{juntarOpciones(item.options.map((o) => o.value))}</p>}
                        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3 }}>
                          {item.courtesy
                            ? <><span style={{ fontFamily: FB, fontSize: "0.72rem", fontWeight: 700, color: C.amber }}>Cortesía</span><span style={{ fontFamily: FB, fontSize: "0.72rem", color: C.text3, textDecoration: "line-through" }}>{fmt(item.unit_price * item.quantity)}</span></>
                            : <span style={{ fontFamily: FB, fontSize: "0.74rem", fontWeight: 700, color: C.text2 }}>{fmt(item.unit_price * item.quantity)}</span>}
                          {item.courtesyReason && <span style={{ fontFamily: FB, fontSize: "0.7rem", color: C.amber }}>· {item.courtesyReason}</span>}
                        </div>
                        {/* Cuentas por cliente: a quién pertenece la línea (reasignable). */}
                        {isMesa && perClient && (
                          <div style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 4 }}>
                            <User size={11} color={C.text3} />
                            <select value={item.seat ?? 0} onChange={(e) => moveItemSeat(item.key, Number(e.target.value))}
                              style={{ fontFamily: FB, fontSize: "0.7rem", fontWeight: 700, color: (item.seat ?? 0) > 0 ? accent : C.text3, background: "transparent", border: "none", outline: "none", cursor: "pointer", appearance: "auto", padding: 0 }}>
                              <option value={0}>Compartido</option>
                              {Array.from({ length: Math.max(coversNum, item.seat ?? 0, activeSeat, 1) }, (_, i) => i + 1).map((n) => (
                                <option key={n} value={n}>{guestLabel(n, guestNames)}</option>
                              ))}
                            </select>
                          </div>
                        )}
                        {item.comment && !noteOpen && <p style={{ fontFamily: FB, fontSize: "0.72rem", color: C.text3, fontStyle: "italic", margin: "3px 0 0" }}>&quot;{item.comment}&quot;</p>}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 2, flexShrink: 0 }}>
                        <RoundBtn onClick={() => changeQty(item.key, -1)}><Minus size={12} /></RoundBtn>
                        <span style={{ width: 18, textAlign: "center", fontFamily: F, fontSize: "0.78rem", fontWeight: 700 }}>{item.quantity}</span>
                        <RoundBtn onClick={() => changeQty(item.key, 1)}><Plus size={12} /></RoundBtn>
                        <RoundBtn onClick={() => setOpenNoteKey(noteOpen ? null : item.key)} active={!!item.comment} accent={accent}><MessageSquare size={12} /></RoundBtn>
                        <RoundBtn onClick={() => (item.courtesy ? removeCourtesy(item.key) : setCourtesyKey(item.key))} active={item.courtesy} accent={C.amber}><Gift size={12} /></RoundBtn>
                        <RoundBtn onClick={() => removeItem(item.key)} danger><Trash2 size={12} /></RoundBtn>
                      </div>
                    </div>
                    {noteOpen && (
                      <div style={{ padding: "0 10px 10px" }}>
                        <input autoFocus value={item.comment} onChange={(e) => setComment(item.key, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") setOpenNoteKey(null); }} placeholder="Nota para cocina…" maxLength={120} style={{ ...inp, fontSize: "0.78rem", padding: "6px 10px" }} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Section>

        {/* Acompañamientos (reutiliza el del checkout) — no aplican en mesa */}
        {!isMesa && cart.length > 0 && (
          <div style={{ padding: "12px 14px", borderBottom: `1px solid ${C.border2}` }}>
            <AccompanimentsSection sutil config={tenant.accompaniments as AccompConfig} items={cartLines} subtotal={subtotal} primaryColor={accent} onResolve={(r) => setAccomNote(r.notesPart)} />
          </div>
        )}

        {/* Descuento — en mesa el ajuste/pago va al cobrar */}
        {!isMesa && (<>
        <Section icon={<Tag size={13} />} title="Descuento">
          <div style={{ display: "flex", gap: 8 }}>
            <div style={{ display: "flex", borderRadius: 10, overflow: "hidden", border: `1px solid ${C.border}`, flexShrink: 0 }}>
              <button onClick={() => setDiscountType("percent")} style={{ padding: "0 12px", fontFamily: F, fontSize: "0.76rem", fontWeight: 700, border: "none", cursor: "pointer", background: discountType === "percent" ? C.text : C.card, color: discountType === "percent" ? "#fff" : C.text2 }}>%</button>
              <button onClick={() => setDiscountType("amount")} style={{ padding: "0 12px", fontFamily: F, fontSize: "0.76rem", fontWeight: 700, border: "none", cursor: "pointer", background: discountType === "amount" ? C.text : C.card, color: discountType === "amount" ? "#fff" : C.text2 }}>$</button>
            </div>
            <input type="number" min="0" value={discountInput} onChange={(e) => setDiscountInput(e.target.value)} placeholder="0" style={{ ...inp, flex: 1 }} />
            {discount > 0 && <span style={{ alignSelf: "center", fontFamily: FB, fontSize: "0.76rem", fontWeight: 700, color: C.green, flexShrink: 0 }}>−{fmt(discount)}</span>}
          </div>
        </Section>

        {/* Medio de pago */}
        <Section icon={<CreditCard size={13} />} title="Medio de pago">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {PAY_METHODS.map((p) => (
              <button key={p.id} onClick={() => setPaymentMethod(p.id === paymentMethod ? "" : p.id)}
                style={{ padding: "7px 12px", borderRadius: 10, fontFamily: F, fontSize: "0.76rem", fontWeight: 600, cursor: "pointer", border: `1px solid ${paymentMethod === p.id ? C.text : C.border}`, background: paymentMethod === p.id ? C.text : C.card, color: paymentMethod === p.id ? "#fff" : C.text2 }}>{p.label}</button>
            ))}
          </div>
        </Section>
        </>)}

        {/* Notas */}
        {tenant.notesEnabled && (
          <Section icon={<PencilLine size={13} />} title="Notas generales" last>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Instrucciones adicionales…" style={{ ...inp, resize: "none" }} />
          </Section>
        )}
      </div>

      {/* Barra inferior */}
      <div style={{ borderTop: `1px solid ${C.border2}`, background: C.card, padding: 14, display: "flex", flexDirection: "column", gap: 10, flexShrink: 0 }}>
        <div style={{ fontFamily: FB, fontSize: "0.82rem", display: "flex", flexDirection: "column", gap: 2 }}>
          <Row label="Subtotal" value={fmt(subtotal)} color={C.text2} />
          {discount > 0 && <Row label="Descuento" value={`−${fmt(discount)}`} color={C.green} />}
          {fee > 0 && <Row label="Delivery" value={fmt(fee)} color={C.text2} />}
          <div style={{ display: "flex", justifyContent: "space-between", fontFamily: F, fontWeight: 800, color: C.text, fontSize: "1rem", paddingTop: 5, borderTop: `1px solid ${C.border2}` }}><span>Total</span><span>{fmt(total)}</span></div>
        </div>
        {posAvailable && (
          <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
            <Toggle on={sendToPos} onClick={() => setSendToPos((v) => !v)} accent={accent} />
            <span style={{ fontFamily: FB, fontSize: "0.76rem", color: C.text2 }}>Enviar al POS (Toteat)</span>
          </label>
        )}
        <button onClick={() => { if (!invalid) { if (isMesa) submit(); else setShowConfirm(true); } }} disabled={!!invalid || sending} title={invalid || undefined}
          style={{ width: "100%", padding: "13px", borderRadius: 12, border: "none", fontFamily: F, fontSize: "0.9rem", fontWeight: 800, cursor: invalid || sending ? "not-allowed" : "pointer", background: invalid ? C.border : accent, color: invalid ? C.text3 : readableText(accent) }}>
          {sending ? "Enviando…" : invalid || (isMesa ? `Enviar a cocina — ${fmt(total)}` : `Tomar pedido — ${fmt(total)}`)}
        </button>
      </div>
    </div>
  );

  // Modal de apertura de mesa: comensales + garzón. Se abre al entrar a una mesa
  // nueva; los valores se muestran luego como info (read-only) en el carrito.
  // Usa la tipografía del POS (var(--sans)/var(--mono), cargadas por /pos/layout),
  // no la del storefront, porque solo aparece en el contexto del POS (/pos/mesa).
  const QUICK_COVERS = [1, 2, 3, 4, 5, 6, 8];
  const PS = "var(--sans, 'Inter', system-ui, sans-serif)";
  const PM = "var(--mono, 'IBM Plex Mono', ui-monospace, monospace)";
  const mesaOpenModalContent = (
    <div onClick={() => setMesaModalOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, fontFamily: PS }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 380, background: C.card, borderRadius: 18, border: `1px solid ${C.border}`, boxShadow: "0 16px 48px rgba(0,0,0,0.28)", padding: 20, display: "flex", flexDirection: "column", gap: 16, maxHeight: "90dvh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
          <div style={{ width: 40, height: 40, borderRadius: 11, background: accent, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <UtensilsCrossed size={19} color={readableText(accent)} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: PS, fontSize: "1.05rem", fontWeight: 800, color: C.text, letterSpacing: "-0.02em" }}>Abrir Mesa {tableLabel}</div>
            <div style={{ fontFamily: PS, fontSize: "0.76rem", color: C.text2 }}>Comensales y garzón</div>
          </div>
          <button onClick={() => { if (onDone) onDone(); else setMesaModalOpen(false); }} aria-label="Cancelar" style={{ background: "transparent", border: "none", cursor: "pointer", color: C.text3, padding: 4, lineHeight: 0 }}>
            <X size={20} />
          </button>
        </div>

        <div>
          <label style={{ display: "block", fontFamily: PS, fontSize: "0.74rem", fontWeight: 700, color: C.text2, marginBottom: 7 }}>Comensales</label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 7 }}>
            {QUICK_COVERS.map((n) => {
              const on = covers === String(n);
              return <button key={n} onClick={() => setCovers(String(n))} style={{ height: 44, borderRadius: 11, border: on ? `2px solid ${accent}` : `1px solid ${C.border}`, background: on ? `${accent}18` : C.card, color: on ? C.text : C.text2, fontFamily: PM, fontWeight: 700, fontSize: "1rem", cursor: "pointer" }}>{n}</button>;
            })}
            <input type="number" min={1} inputMode="numeric" value={covers && !QUICK_COVERS.includes(Number(covers)) ? covers : ""} onChange={(e) => setCovers(e.target.value)} placeholder="9+" style={{ ...inp, height: 44, textAlign: "center", padding: "0 8px", fontFamily: PM }} />
          </div>
        </div>

        <div>
          <label style={{ display: "block", fontFamily: PS, fontSize: "0.74rem", fontWeight: 700, color: C.text2, marginBottom: 7 }}>Garzón</label>
          {garzones.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 220, overflowY: "auto" }}>
              {garzones.map((g) => {
                const on = garzon === g;
                return <button key={g} onClick={() => setGarzon(g)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 11, textAlign: "left", border: on ? `2px solid ${accent}` : `1px solid ${C.border}`, background: on ? `${accent}18` : C.card, color: C.text, fontFamily: PS, fontWeight: 600, fontSize: "0.88rem", cursor: "pointer" }}>
                  <span style={{ width: 28, height: 28, borderRadius: "50%", background: on ? accent : C.border, color: on ? readableText(accent) : C.text2, display: "grid", placeItems: "center", fontFamily: PM, fontWeight: 700, fontSize: "0.8rem", flexShrink: 0 }}>{g.charAt(0).toUpperCase()}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g}</span>
                  {on && <CheckCircle2 size={16} color={accent} />}
                </button>;
              })}
            </div>
          ) : !garzonesLoaded ? (
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "11px 13px", borderRadius: 11, border: `1px solid ${C.border}`, background: C.card, color: C.text3, fontFamily: PS, fontSize: "0.85rem" }}>
              <Loader2 size={15} className="animate-spin" /> Cargando garzones…
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "11px 13px", borderRadius: 11, border: `1px dashed ${C.border}`, background: C.card, color: C.text2, fontFamily: PS, fontSize: "0.85rem" }}>
              <User size={15} /> <b style={{ color: C.text, fontWeight: 700 }}>Garzón</b>
              <span style={{ fontSize: "0.72rem", color: C.text3 }}>— marca "Es garzón" en panel → Usuarios para elegir</span>
            </div>
          )}
        </div>

        <button onClick={() => { if (!faltaGarzon && garzonesLoaded) setMesaModalOpen(false); }} disabled={faltaGarzon || !garzonesLoaded}
          style={{ padding: "13px", borderRadius: 12, border: "none", fontFamily: PS, fontSize: "0.92rem", fontWeight: 800, cursor: faltaGarzon || !garzonesLoaded ? "not-allowed" : "pointer", background: accent, color: readableText(accent), opacity: faltaGarzon || !garzonesLoaded ? 0.5 : 1, whiteSpace: "nowrap" }}>
          {faltaGarzon ? "Elige el garzón" : "Abrir mesa →"}
        </button>
      </div>
    </div>
  );

  return (
    <div className="qc-storefront" style={{ fontFamily: FB, ...(modalMode ? { display: "flex", flexDirection: "column" as const, flex: 1, minHeight: 0, height: "100%" } : {}) }}>
      <StoreStyles />
      {isMesa && !existingOrderId && mesaModalOpen && (
        modalMode
          ? mesaOpenModalContent
          : typeof document !== "undefined" && createPortal(mesaOpenModalContent, document.querySelector(".theme-dark, .theme-light") ?? document.body)
      )}
      {!modalMode && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
          <Link href={backHref} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text3)", textDecoration: "none", flexShrink: 0 }}>
            <ArrowLeft size={15} /> {backLabel}
          </Link>
          <span style={{ flex: 1, textAlign: "center", fontFamily: F, fontSize: "0.95rem", fontWeight: 800, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{isMesa ? `Mesa ${tableLabel}` : tenant.name}</span>
          <button onClick={() => window.open(backHref.startsWith("/pos") ? "/pos/tomar-pedido" : "/panel/centro-pedidos/tomar-pedidos", "_blank", "noopener")}
            style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 12px", borderRadius: 10, border: `1px solid ${C.border}`, background: C.card, color: C.text2, fontFamily: F, fontSize: "0.78rem", fontWeight: 700, cursor: "pointer" }}>
            <ExternalLink size={14} /> Nueva ventana
          </button>
        </div>
      )}

      {isWide ? (
        <div style={{ display: "flex", gap: 14, height: modalMode ? "100%" : "calc(100dvh - 96px)", minHeight: 520, flex: modalMode ? 1 : undefined }}>
          <div style={{ width: 380, flexShrink: 0, borderRadius: 16, border: `1px solid ${C.border}`, overflow: "hidden", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>{cartPanel}</div>
          <div style={{ flex: 1, minWidth: 0, borderRadius: 16, border: `1px solid ${C.border}`, overflow: "hidden" }}>{menuPanel}</div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
          {/* Panel: ocupa el espacio disponible */}
          <div style={{ flex: 1, minHeight: 0, borderRadius: 16, border: `1px solid ${C.border}`, overflow: "hidden" }}>
            {mobileTab === "menu" ? menuPanel : cartPanel}
          </div>
          {/* Barra de tabs */}
          {modalMode ? (
            <div style={{ display: "flex", gap: 8, padding: "8px 12px", background: C.card, borderTop: `1px solid ${C.border}`, flexShrink: 0 }}>
              <TabBtn active={mobileTab === "cart"} onClick={() => setMobileTab("cart")} icon={<ShoppingCart size={16} />} label={`Pedido${cartCount ? ` (${cartCount})` : ""}`} accent={accent} />
              <TabBtn active={mobileTab === "menu"} onClick={() => setMobileTab("menu")} icon={<UtensilsCrossed size={16} />} label="Menu" accent={accent} />
            </div>
          ) : (
            typeof document !== "undefined" && createPortal(
              <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 50, display: "flex", gap: 8, padding: "8px 12px calc(8px + env(safe-area-inset-bottom))", background: C.card, borderTop: `1px solid ${C.border}`, boxShadow: "0 -4px 16px rgba(0,0,0,0.06)" }}>
                <TabBtn active={mobileTab === "cart"} onClick={() => setMobileTab("cart")} icon={<ShoppingCart size={16} />} label={`Pedido${cartCount ? ` (${cartCount})` : ""}`} accent={accent} />
                <TabBtn active={mobileTab === "menu"} onClick={() => setMobileTab("menu")} icon={<UtensilsCrossed size={16} />} label="Menu" accent={accent} />
              </div>,
              document.querySelector(".theme-dark, .theme-light") ?? document.body,
            )
          )}
        </div>
      )}

      {modalProduct && <ModifiersModal product={modalProduct} accent={accent} onClose={() => setModalProduct(null)} onAdd={(base, qty) => { addToCart(base, qty); setModalProduct(null); if (!isWide) setMobileTab("cart"); }} />}
      {courtesyKey && <CourtesyModal onClose={() => setCourtesyKey(null)} onConfirm={(r) => applyCourtesy(courtesyKey, r)} />}
      {renameSeat != null && (() => {
        const PS = "var(--sans, 'Inter', system-ui, sans-serif)";
        const current = guestNames[String(renameSeat)] ?? "";
        return (
          <div onClick={() => setRenameSeat(null)} style={{ position: "fixed", inset: 0, zIndex: 95, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, fontFamily: PS }}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 340, background: C.card, borderRadius: 16, border: `1px solid ${C.border}`, boxShadow: "0 16px 48px rgba(0,0,0,0.28)", padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ fontFamily: PS, fontSize: "1rem", fontWeight: 800, color: C.text }}>Nombre del Cliente {renameSeat}</div>
              <input autoFocus defaultValue={current} placeholder={`Cliente ${renameSeat}`} maxLength={30}
                onKeyDown={(e) => { if (e.key === "Enter") { setGuestName(renameSeat, (e.target as HTMLInputElement).value); setRenameSeat(null); } }}
                id="rename-guest-input" style={{ ...inp, fontSize: "0.9rem" }} />
              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => { setGuestName(renameSeat, ""); setRenameSeat(null); }} style={{ flex: 1, padding: "10px", borderRadius: 10, border: `1px solid ${C.border}`, background: C.card, color: C.text2, fontFamily: F, fontWeight: 700, fontSize: "0.82rem", cursor: "pointer" }}>Quitar nombre</button>
                <button onClick={() => { const el = document.getElementById("rename-guest-input") as HTMLInputElement | null; setGuestName(renameSeat, el?.value ?? ""); setRenameSeat(null); }} style={{ flex: 1, padding: "10px", borderRadius: 10, border: "none", background: accent, color: readableText(accent), fontFamily: F, fontWeight: 800, fontSize: "0.82rem", cursor: "pointer" }}>Guardar</button>
              </div>
            </div>
          </div>
        );
      })()}
      {showConfirm && (
        <ConfirmModal
          cart={cart} customerName={customerName} customerPhone={customerPhone} deliveryType={deliveryType}
          addressFull={addressFull} paymentMethod={paymentMethod} notes={[accomNote, notes].filter(Boolean).join(" | ")}
          subtotal={subtotal} discount={discount} fee={fee} total={total} sending={sending} accent={accent}
          onClose={() => setShowConfirm(false)} onConfirm={submit}
        />
      )}
      {success != null && (
        <Overlay>
          <div style={{ background: C.card, borderRadius: 18, padding: 30, maxWidth: 340, width: "100%", textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
            <div style={{ width: 60, height: 60, borderRadius: "50%", background: "#dcfce7", display: "flex", alignItems: "center", justifyContent: "center" }}><CheckCircle2 size={30} color={C.green} /></div>
            <div>
              <h2 style={{ fontFamily: F, fontSize: "1.4rem", fontWeight: 800, color: C.text, margin: 0 }}>¡Pedido tomado!</h2>
              <p style={{ fontFamily: F, fontSize: "1.6rem", fontWeight: 900, color: C.text, margin: "6px 0 0" }}>{success}</p>
              <p style={{ fontFamily: FB, fontSize: "0.86rem", color: C.text2, margin: "4px 0 0" }}>Registrado. Aparece en Pedidos.</p>
            </div>
            <button onClick={reset} style={{ width: "100%", padding: 13, borderRadius: 12, border: "none", background: C.text, color: "#fff", fontFamily: F, fontWeight: 700, cursor: "pointer" }}>Nuevo pedido</button>
            <Link href={backHref} style={{ fontFamily: FB, fontSize: "0.8rem", color: C.text2, textDecoration: "none" }}>Ver pedidos →</Link>
          </div>
        </Overlay>
      )}
      {toast && <div style={{ position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)", zIndex: 100, background: C.text, color: "#fff", padding: "10px 18px", borderRadius: 999, fontFamily: F, fontSize: "0.82rem", fontWeight: 700, boxShadow: "0 8px 24px rgba(0,0,0,0.2)" }}>{toast}</div>}
    </div>
  );
}

// ── Componentes auxiliares ──
const inp: React.CSSProperties = { width: "100%", padding: "9px 11px", borderRadius: 10, border: `1px solid ${C.border}`, background: C.card, fontFamily: FB, fontSize: "0.84rem", color: C.text, outline: "none", boxSizing: "border-box" };

function ProductGrid({ products, accent, showDesc, onClick }: { products: StoreProduct[]; accent: string; showDesc?: boolean; onClick: (p: StoreProduct) => void }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 10 }}>
      {products.map((p) => {
        const hasMods = (p.option_groups?.length ?? 0) > 0;
        return (
          <button key={p.id} onClick={() => onClick(p)} disabled={p.is_sold_out}
            style={{ textAlign: "left", background: C.card, borderRadius: 14, border: `1px solid ${C.border}`, padding: 12, display: "flex", flexDirection: "column", gap: 5, cursor: p.is_sold_out ? "not-allowed" : "pointer", opacity: p.is_sold_out ? 0.5 : 1 }}>
            <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 6 }}>
              <span style={{ fontFamily: F, fontSize: "0.82rem", fontWeight: 700, color: C.text, lineHeight: 1.25 }}>{p.name}</span>
              {hasMods && <span style={{ fontFamily: FB, fontSize: "0.58rem", fontWeight: 700, color: accent, background: `${accent}1f`, padding: "1px 6px", borderRadius: 999, flexShrink: 0 }}>opciones</span>}
            </div>
            {showDesc && p.description && <p style={{ fontFamily: FB, fontSize: "0.72rem", color: C.text2, lineHeight: 1.35, margin: 0 }}>{p.description}</p>}
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: "auto" }}>
              {p.is_sold_out ? <span style={{ fontFamily: F, fontSize: "0.72rem", fontWeight: 700, color: C.red }}>Agotado</span>
                : p.original_price ? <><span style={{ fontFamily: F, fontSize: "0.74rem", fontWeight: 800, color: "#fff", background: accent, padding: "1px 7px", borderRadius: 999 }}>{fmt(p.price)}</span><span style={{ fontFamily: FB, fontSize: "0.72rem", color: C.text3, textDecoration: "line-through" }}>{fmt(p.original_price)}</span></>
                : <span style={{ fontFamily: F, fontSize: "0.84rem", fontWeight: 800, color: C.text }}>{fmt(p.price)}</span>}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function Section({ icon, title, badge, accent, last, children }: { icon: React.ReactNode; title: string; badge?: number; accent?: string; last?: boolean; children: React.ReactNode }) {
  return (
    <div style={{ padding: "12px 14px", borderBottom: last ? "none" : `1px solid ${C.border2}` }}>
      <p style={{ display: "flex", alignItems: "center", gap: 6, fontFamily: F, fontSize: "0.68rem", fontWeight: 800, color: C.text, textTransform: "uppercase", letterSpacing: 0.4, margin: "0 0 8px" }}>
        {icon} {title}
        {badge ? <span style={{ background: accent, color: "#fff", fontFamily: FB, fontSize: "0.66rem", fontWeight: 700, padding: "1px 7px", borderRadius: 999 }}>{badge}</span> : null}
      </p>
      {children}
    </div>
  );
}

function Row({ label, value, color }: { label: string; value: string; color: string }) {
  return <div style={{ display: "flex", justifyContent: "space-between", color }}><span>{label}</span><span>{value}</span></div>;
}

function TypeBtn({ active, onClick, icon, label, activeBg }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; activeBg: string }) {
  return <button onClick={onClick} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "9px", borderRadius: 10, fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer", border: `1px solid ${active ? activeBg : C.border}`, background: active ? activeBg : C.card, color: active ? "#fff" : C.text2 }}>{icon}{label}</button>;
}

function TabBtn({ active, onClick, icon, label, accent }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string; accent: string }) {
  return <button onClick={onClick} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "11px", borderRadius: 12, fontFamily: F, fontSize: "0.84rem", fontWeight: 700, cursor: "pointer", border: `1px solid ${active ? accent : C.border}`, background: active ? accent : C.card, color: active ? readableText(accent) : C.text2 }}>{icon}{label}</button>;
}

function RoundBtn({ children, onClick, active, danger, accent }: { children: React.ReactNode; onClick: () => void; active?: boolean; danger?: boolean; accent?: string }) {
  const color = danger ? C.red : active ? (accent || C.text) : C.text2;
  const bg = danger ? "transparent" : active ? `${accent || C.text}1f` : "transparent";
  return <button onClick={onClick} style={{ width: 24, height: 24, borderRadius: "50%", border: `1px solid ${C.border}`, background: bg, color, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>{children}</button>;
}

function Toggle({ on, onClick, accent }: { on: boolean; onClick: () => void; accent: string }) {
  return <button onClick={onClick} style={{ width: 34, height: 19, borderRadius: 999, border: "none", background: on ? accent : C.border, position: "relative", cursor: "pointer", flexShrink: 0 }}><span style={{ position: "absolute", top: 2, left: on ? 17 : 2, width: 15, height: 15, borderRadius: "50%", background: "#fff", transition: "left .15s", boxShadow: "0 1px 2px rgba(0,0,0,0.2)" }} /></button>;
}

function Overlay({ children }: { children: React.ReactNode }) {
  return <div style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>{children}</div>;
}

function ModifiersModal({ product, accent, onAdd, onClose }: { product: StoreProduct; accent: string; onAdd: (base: Omit<CartItem, "key" | "quantity" | "comment" | "courtesy" | "courtesyReason">, qty: number) => void; onClose: () => void }) {
  const groups = product.option_groups ?? [];
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [qty, setQty] = useState(1);

  const toggle = (g: StoreOptionGroup, valueId: string) => {
    setSelected((prev) => {
      const cur = prev[g.id] ?? [];
      if (cur.includes(valueId)) return { ...prev, [g.id]: cur.filter((v) => v !== valueId) };
      if (g.max_select === 1) return { ...prev, [g.id]: [valueId] };
      if (cur.length < g.max_select) return { ...prev, [g.id]: [...cur, valueId] };
      return prev;
    });
  };

  const optionsFlat: CartOption[] = groups.flatMap((g) => (selected[g.id] ?? []).map((vid) => {
    const val = (g.values ?? []).find((v) => v.id === vid)!;
    return { group_id: g.id, group_name: g.name, value_id: vid, value: val.name, price_delta: val.price_delta, toteat_modifier_code: val.toteat_modifier_code };
  }));
  const unitPrice = product.price + optionsFlat.reduce((s, o) => s + o.price_delta, 0);
  // Exige elegir al menos una opción en CADA grupo (aunque el grupo no esté
  // marcado como "requerido" en el menú): no se puede agregar sin seleccionar el
  // modificador. Respeta min_select cuando pide más de una.
  const canAdd = groups.every((g) => (selected[g.id]?.length ?? 0) >= Math.max(1, g.min_select));

  return (
    <Overlay>
      <div onClick={(e) => e.stopPropagation()} style={{ background: C.card, borderRadius: 16, width: "100%", maxWidth: 420, maxHeight: "88vh", display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", padding: 18, borderBottom: `1px solid ${C.border2}` }}>
          <div style={{ flex: 1, minWidth: 0, paddingRight: 12 }}>
            <h2 style={{ fontFamily: F, fontSize: "1.05rem", fontWeight: 800, color: C.text, margin: 0 }}>{product.name}</h2>
            {product.description && <p style={{ fontFamily: FB, fontSize: "0.76rem", color: C.text3, margin: "2px 0 0" }}>{product.description}</p>}
          </div>
          <button onClick={onClose} style={{ border: "none", background: "none", cursor: "pointer", color: C.text3 }}><X size={20} /></button>
        </div>
        <div style={{ overflowY: "auto", flex: 1, padding: 18, display: "flex", flexDirection: "column", gap: 16 }}>
          {groups.map((g) => (
            <div key={g.id}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <span style={{ fontFamily: F, fontSize: "0.86rem", fontWeight: 700, color: C.text }}>{g.name}</span>
                {g.is_required && <span style={{ fontFamily: FB, fontSize: "0.66rem", fontWeight: 700, color: C.red, background: "#fee2e2", padding: "1px 6px", borderRadius: 5 }}>Requerido</span>}
                {g.max_select > 1 && <span style={{ fontFamily: FB, fontSize: "0.7rem", color: C.text3 }}>Máx {g.max_select}</span>}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                {(g.values ?? []).map((v) => {
                  const checked = (selected[g.id] ?? []).includes(v.id);
                  return (
                    <button key={v.id} onClick={() => toggle(g, v.id)} style={{ display: "flex", alignItems: "center", gap: 10, padding: 9, borderRadius: 10, cursor: "pointer", textAlign: "left", border: `1px solid ${checked ? accent : C.border2}`, background: checked ? `${accent}12` : C.bg }}>
                      <span style={{ width: 16, height: 16, borderRadius: "50%", border: `2px solid ${checked ? accent : C.border}`, background: checked ? accent : "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{checked && <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#fff" }} />}</span>
                      <span style={{ flex: 1, fontFamily: FB, fontSize: "0.84rem", color: C.text }}>{v.name}</span>
                      {v.price_delta !== 0 && <span style={{ fontFamily: FB, fontSize: "0.74rem", fontWeight: 600, color: C.text2 }}>{v.price_delta > 0 ? "+" : ""}{fmt(v.price_delta)}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 14, padding: 18, borderTop: `1px solid ${C.border2}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <RoundBtn onClick={() => setQty((q) => Math.max(1, q - 1))}><Minus size={13} /></RoundBtn>
            <span style={{ width: 22, textAlign: "center", fontFamily: F, fontWeight: 700, color: C.text }}>{qty}</span>
            <RoundBtn onClick={() => setQty((q) => q + 1)}><Plus size={13} /></RoundBtn>
          </div>
          <button onClick={() => onAdd({ product_id: product.id, name: product.name, base_price: product.price, unit_price: unitPrice, toteat_code: product.toteat_code, options: optionsFlat }, qty)} disabled={!canAdd}
            style={{ flex: 1, padding: "11px", borderRadius: 12, border: "none", fontFamily: F, fontSize: "0.86rem", fontWeight: 800, cursor: canAdd ? "pointer" : "not-allowed", background: canAdd ? accent : C.border, color: canAdd ? readableText(accent) : C.text3 }}>{canAdd ? `Agregar — ${fmt(unitPrice * qty)}` : "Selecciona una opción"}</button>
        </div>
      </div>
    </Overlay>
  );
}

function CourtesyModal({ onConfirm, onClose }: { onConfirm: (reason: string) => void; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { setTimeout(() => ref.current?.focus(), 60); }, []);
  return (
    <Overlay>
      <div onClick={(e) => e.stopPropagation()} style={{ background: C.card, borderRadius: 16, width: "100%", maxWidth: 360 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: 18, borderBottom: `1px solid ${C.border2}` }}>
          <h2 style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: F, fontSize: "1rem", fontWeight: 800, color: C.text, margin: 0 }}><Gift size={18} color={C.amber} /> Cortesía</h2>
          <button onClick={onClose} style={{ border: "none", background: "none", cursor: "pointer", color: C.text3 }}><X size={18} /></button>
        </div>
        <div style={{ padding: 18 }}>
          <input ref={ref} value={reason} onChange={(e) => setReason(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") onConfirm(reason); }} placeholder="Motivo (cumpleaños, error…)" maxLength={100} style={inp} />
        </div>
        <div style={{ display: "flex", gap: 8, padding: "0 18px 18px" }}>
          <button onClick={onClose} style={{ flex: 1, padding: 10, borderRadius: 10, border: `1px solid ${C.border}`, background: C.card, fontFamily: F, fontSize: "0.82rem", fontWeight: 600, color: C.text2, cursor: "pointer" }}>Cancelar</button>
          <button onClick={() => onConfirm(reason)} style={{ flex: 1, padding: 10, borderRadius: 10, border: "none", background: C.amber, color: "#fff", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: "pointer" }}>Confirmar</button>
        </div>
      </div>
    </Overlay>
  );
}

function ConfirmModal({ cart, customerName, customerPhone, deliveryType, addressFull, paymentMethod, notes, subtotal, discount, fee, total, sending, accent, onClose, onConfirm }: {
  cart: CartItem[]; customerName: string; customerPhone: string; deliveryType: "PICKUP" | "DELIVERY" | "QUICK"; addressFull: string;
  paymentMethod: string; notes: string; subtotal: number; discount: number; fee: number; total: number; sending: boolean; accent: string; onClose: () => void; onConfirm: () => void;
}) {
  const payLabel = PAY_METHODS.find((p) => p.id === paymentMethod)?.label ?? paymentMethod;
  return (
    <Overlay>
      <div onClick={(e) => e.stopPropagation()} style={{ background: C.card, borderRadius: 16, width: "100%", maxWidth: 380, maxHeight: "88vh", display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: 18, borderBottom: `1px solid ${C.border2}` }}>
          <h2 style={{ fontFamily: F, fontSize: "1rem", fontWeight: 800, color: C.text, margin: 0 }}>Confirmar pedido</h2>
          <button onClick={onClose} style={{ border: "none", background: "none", cursor: "pointer", color: C.text3 }}><X size={18} /></button>
        </div>
        <div style={{ overflowY: "auto", flex: 1, padding: 18, display: "flex", flexDirection: "column", gap: 10, fontFamily: FB, fontSize: "0.84rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, color: C.text }}>{deliveryType === "DELIVERY" ? <><Bike size={15} color={accent} /> Delivery</> : deliveryType === "QUICK" ? <><Package size={15} /> Venta rápida</> : <><Package size={15} /> Retiro en local</>}</div>
          {deliveryType === "QUICK"
            ? <div style={{ color: C.text2, fontSize: "0.8rem" }}>Sin nombre · se asigna un número correlativo del día</div>
            : <div><span style={{ fontWeight: 700, color: C.text }}>{customerName}</span>{customerPhone && <span style={{ color: C.text2 }}> · {customerPhone}</span>}</div>}
          {deliveryType === "DELIVERY" && addressFull && <p style={{ color: C.text2, fontSize: "0.78rem", margin: 0 }}>{addressFull}</p>}
          <div style={{ alignSelf: "flex-start", background: C.text, color: "#fff", fontFamily: F, fontSize: "0.7rem", fontWeight: 700, padding: "3px 10px", borderRadius: 999 }}>POR PAGAR: {payLabel}</div>
          {notes && <p style={{ color: C.text3, fontSize: "0.78rem", fontStyle: "italic", margin: 0 }}>&quot;{notes}&quot;</p>}
          <ul style={{ listStyle: "none", margin: 0, padding: "10px 0 0", borderTop: `1px solid ${C.border2}`, display: "flex", flexDirection: "column", gap: 6 }}>
            {cart.map((it) => (
              <li key={it.key} style={{ display: "flex", gap: 8 }}>
                <span style={{ color: C.text3, flexShrink: 0 }}>{it.quantity}×</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ fontWeight: 600, color: C.text }}>{it.name}</span>
                  {it.options.length > 0 && <span style={{ color: C.text3, fontSize: "0.74rem" }}> ({juntarOpciones(it.options.map((o) => o.value))})</span>}
                  {it.courtesy && <span style={{ color: C.amber, fontWeight: 700, fontSize: "0.74rem" }}> · Cortesía</span>}
                </div>
                <span style={{ flexShrink: 0, fontSize: "0.78rem", fontWeight: 600, color: it.courtesy ? C.text3 : C.text2, textDecoration: it.courtesy ? "line-through" : "none" }}>{fmt(it.courtesy ? 0 : it.unit_price * it.quantity)}</span>
              </li>
            ))}
          </ul>
          <div style={{ borderTop: `1px solid ${C.border2}`, paddingTop: 8, display: "flex", flexDirection: "column", gap: 2 }}>
            {discount > 0 && <Row label="Descuento" value={`−${fmt(discount)}`} color={C.green} />}
            {fee > 0 && <Row label="Delivery" value={fmt(fee)} color={C.text2} />}
            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: F, fontWeight: 800, color: C.text, fontSize: "1rem" }}><span>Total</span><span>{fmt(total)}</span></div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, padding: 18, borderTop: `1px solid ${C.border2}` }}>
          <button onClick={onClose} style={{ flex: 1, padding: 11, borderRadius: 10, border: `1px solid ${C.border}`, background: C.card, fontFamily: F, fontSize: "0.84rem", fontWeight: 600, color: C.text2, cursor: "pointer" }}>Cancelar</button>
          <button onClick={onConfirm} disabled={sending} style={{ flex: 1, padding: 11, borderRadius: 10, border: "none", background: accent, color: readableText(accent), fontFamily: F, fontSize: "0.84rem", fontWeight: 800, cursor: sending ? "wait" : "pointer", opacity: sending ? 0.6 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>{sending ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}{sending ? "Registrando…" : "Confirmar"}</button>
        </div>
      </div>
    </Overlay>
  );
}

// Ruta del panel (/panel/centro-pedidos/tomar-pedidos): toma el local de la sesión.
export default function TomarPedidosPage() {
  const session = useSessionContext();
  return <TomarPedidos restaurantId={session?.selectedRestaurantId} />;
}

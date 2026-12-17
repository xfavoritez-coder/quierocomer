"use client";
// ═══════════════════════════════════════════════════════════
//  Tienda de MARCA (multisucursal) — /ecommerce/marca/<brand>
//  Muestra el menú compartido directo (catálogo de una sucursal "representante")
//  en un único enlace. La sucursal se elige recién al querer agregar algo:
//  dirección → sucursal más cercana (delivery) o elegir sucursal (retiro).
//  Al elegir, carga el catálogo real de esa sucursal, re-liga el carrito
//  (adoptRestaurant) y sigue el flujo normal, SIN cambiar de URL. El checkout
//  sí navega a /ecommerce/<sucursal>/checkout (reutiliza el checkout existente).
// ═══════════════════════════════════════════════════════════
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bike, Store, X, Loader2, Home, MapPin } from "lucide-react";
import { toast } from "sonner";
import StoreFront, { type BrandControls } from "./StoreFront";
import ModernStoreFront from "./ModernStoreFront";
import type { BrandData, BrandBranch, StorefrontData } from "@/lib/ecommerce/storefront-data";
import { useCartStore } from "@/lib/ecommerce/cart-store";
import { useGoogleMaps } from "@/lib/ecommerce/useGoogleMaps";
import { computeDistanceFee } from "@/lib/ecommerce/delivery";
import { clp } from "@/lib/ecommerce/format";
import { capturePendingCouponFromUrl } from "@/lib/ecommerce/pendingCoupon";
import { formatPlaceAddress, placeAddressParts, type AddressParts } from "@/lib/ecommerce/address";
import { misDirecciones, separarDireccion, type DireccionCliente } from "@/lib/ecommerce/cuentaCliente";

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371, toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

export default function BrandStore({ brand, representative, basePath, initialProductSlug, themeOverride }: { brand: BrandData; representative: StorefrontData; basePath?: string; initialProductSlug?: string; themeOverride?: string }) {
  const [data, setData] = useState<StorefrontData>(representative);
  const [branchSlug, setBranchSlug] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [switchingSlug, setSwitchingSlug] = useState<string | null>(null);
  const [resolving, setResolving] = useState(true); // true hasta que se resuelva la sucursal guardada

  const adoptRestaurant = useCartStore((s) => s.adoptRestaurant);
  const setDeliveryAddress = useCartStore((s) => s.setDeliveryAddress);
  const confirmPickup = useCartStore((s) => s.confirmPickup);

  const PERSIST_KEY = `qc-brand-branch:${brand.brandSlug}`;
  const COOKIE_KEY = `qc-bb:${brand.brandSlug}`;
  const saveBranch = useCallback((slug: string) => {
    try { localStorage.setItem(PERSIST_KEY, slug); } catch {}
    try { document.cookie = `${COOKIE_KEY}=${slug}; path=/; max-age=86400; SameSite=Lax`; } catch {}
  }, [PERSIST_KEY, COOKIE_KEY]);
  const cache = useRef<Map<string, StorefrontData>>(new Map());
  cache.current.set(representative.tenant.slug, representative);

  // Kojo, 12 dic 2026: al elegir Retiro + otra sucursal el selector quedaba «pegado» (atenuado, sin cerrar)
  // mientras esperaba el catálogo de esa sucursal. Ahora: las cargas en curso se comparten, se precargan las
  // sucursales al abrir el selector, y cada intento tiene tiempo máximo (12 s) con un reintento.
  const enCurso = useRef<Map<string, Promise<StorefrontData | null>>>(new Map());
  const fetchStorefront = useCallback(async (slug: string): Promise<StorefrontData | null> => {
    const hit = cache.current.get(slug);
    if (hit) return hit;
    const ya = enCurso.current.get(slug);
    if (ya) return ya;
    const intento = async (): Promise<StorefrontData | null> => {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 12_000);
      try {
        const r = await fetch(`/api/ecommerce/storefront/${encodeURIComponent(slug)}`, { signal: ctrl.signal });
        if (!r.ok) return null;
        return (await r.json()) as StorefrontData;
      } catch { return null; } finally { clearTimeout(t); }
    };
    const p = (async () => {
      const d = (await intento()) ?? (await intento());
      if (d) cache.current.set(slug, d);
      return d;
    })().finally(() => enCurso.current.delete(slug));
    enCurso.current.set(slug, p);
    return p;
  }, []);

  // Precarga: apenas se abre el selector, se traen en segundo plano los catálogos de las demás sucursales.
  useEffect(() => {
    if (!pickerOpen) return;
    for (const b of brand.branches) if (!b.hidden && !cache.current.has(b.slug)) void fetchStorefront(b.slug);
  }, [pickerOpen, brand.branches, fetchStorefront]);

  // Al montar: limpiar un carrito que haya quedado de otro restaurante ajeno a esta
  // marca, y restaurar la sucursal elegida antes (si la hay) cargando su catálogo.
  useEffect(() => {
    const ids = new Set(brand.branches.map((b) => b.id));
    const rid = useCartStore.getState().restaurantId;
    if (rid && !ids.has(rid)) useCartStore.getState().clearCart();

    let saved: string | null = null;
    try { saved = localStorage.getItem(PERSIST_KEY); } catch {}

    // Link con ?coupon= (email de recuperación): el cupón vale en cualquier sucursal de
    // la marca; el cliente elige su sucursal como siempre y el checkout lo aplica solo.
    // (El aviso al cliente lo muestra CouponWelcome, en la página de la tienda.)
    capturePendingCouponFromUrl();

    // Marca de una sola sucursal: no tiene sentido pedir que elijan — se liga sola
    // y la tienda se comporta como una normal (el selector de entrega es el de esa
    // sucursal). No fijamos delivery/retiro: eso lo elige el cliente al pedir.
    const visibleBranches = brand.branches.filter((b) => !b.hidden);
    if (!saved && visibleBranches.length === 1) {
      const only = visibleBranches[0];
      (async () => {
        const bd = only.slug === representative.tenant.slug ? representative : await fetchStorefront(only.slug);
        if (!bd) { setResolving(false); return; }
        adoptRestaurant(bd.tenant.id, bd.products);
        saveBranch(only.slug);
        setData(bd); setBranchSlug(only.slug);
        setResolving(false);
      })();
      return;
    }
    if (!saved) { setResolving(false); return; }
    const br = brand.branches.find((b) => b.slug === saved);
    if (!br) { try { localStorage.removeItem(PERSIST_KEY); } catch {} setResolving(false); return; }
    // Si la sucursal guardada es hidden y está cerrada, ignorarla
    if (br.hidden && !br.open) { try { localStorage.removeItem(PERSIST_KEY); } catch {} setResolving(false); return; }
    (async () => {
      const bd = br.slug === representative.tenant.slug ? representative : await fetchStorefront(br.slug);
      if (!bd) { setResolving(false); return; }
      adoptRestaurant(bd.tenant.id, bd.products); // carrito ya ligado → solo re-cotiza
      saveBranch(br.slug);
      setData(bd);
      setBranchSlug(br.slug);
      setResolving(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Confirmar una sucursal: carga su catálogo, re-liga el carrito y fija la entrega.
  const choose = useCallback(async (branch: BrandBranch, mode: "delivery" | "pickup", addr?: { address: string; details: string; lat: number | null; lng: number | null; fee: number; parts?: AddressParts | null }) => {
    setSwitching(true);
    setSwitchingSlug(branch.slug);
    try {
      const bd = branch.slug === data.tenant.slug ? data : await fetchStorefront(branch.slug);
      if (!bd) { toast.error("No pudimos cargar esa sucursal. Intenta de nuevo."); return; }
      adoptRestaurant(bd.tenant.id, bd.products);
      if (mode === "delivery" && addr) setDeliveryAddress({ ...addr, zoneName: null, minOrder: bd.tenant.minOrderDelivery || null });
      else if (mode === "pickup") confirmPickup();
      setData(bd);
      setBranchSlug(branch.slug);
      saveBranch(branch.slug);
      setPickerOpen(false);
    } finally {
      setSwitching(false);
      setSwitchingSlug(null);
    }
  }, [data, fetchStorefront, adoptRestaurant, setDeliveryAddress, confirmPickup, PERSIST_KEY]);

  const activeBranchObj = useMemo(() => brand.branches.find((b) => b.slug === branchSlug) ?? null, [branchSlug, brand.branches]);
  const branchLabel = useMemo(() => {
    if (!activeBranchObj) return null;
    return activeBranchObj.hidden ? null : (activeBranchObj.branchName || activeBranchObj.name);
  }, [activeBranchObj]);

  // Si la sucursal actual está cerrada, buscar una alternativa abierta para sugerirla
  const openBranchLabel = useMemo(() => {
    if (data.tenant.openStatus.open) return null;
    const alt = brand.branches.find((b) => b.slug !== branchSlug && b.open);
    return alt ? (alt.branchName || alt.name) : null;
  }, [data.tenant.openStatus.open, brand.branches, branchSlug]);

  const brandControls: BrandControls = {
    hasBranch: !!branchSlug,
    branchLabel,
    hiddenBranch: activeBranchObj?.hidden ?? false,
    onRequireBranch: () => setPickerOpen(true),
    resolving,
    openBranchLabel,
  };

  return (
    <>
      {(themeOverride ?? data.tenant.theme) === "modern" ? (
        <ModernStoreFront
          key={data.tenant.id}
          tenant={data.tenant}
          categories={data.categories}
          products={data.products}
          brandControls={brandControls}
          basePath={basePath}
          siblings={brand.branches}
          initialProductSlug={resolving ? undefined : initialProductSlug}
        />
      ) : (
        <StoreFront
          key={data.tenant.id}
          tenant={data.tenant}
          categories={data.categories}
          products={data.products}
          brandControls={brandControls}
          basePath={basePath}
          initialProductSlug={resolving ? undefined : initialProductSlug}
        />
      )}
      {pickerOpen && (
        <BranchPicker
          brand={brand}
          currentSlug={branchSlug}
          switching={switching}
          switchingSlug={switchingSlug}
          fetchStorefront={fetchStorefront}
          onChoose={choose}
          onClose={() => setPickerOpen(false)}
          variant={(themeOverride ?? data.tenant.theme) === "modern" ? "modern" : "default"}
        />
      )}
    </>
  );
}

// ── Mapa de cobertura de delivery (todas las zonas unificadas) ──
export function BrandCoverageMap({ branches, gmapsKey, accent }: { branches: BrandBranch[]; gmapsKey: string | null; accent: string }) {
  const mapDiv = useRef<HTMLDivElement>(null)
  const mapRef = useRef<any>(null)
  const ready = useGoogleMaps(gmapsKey)

  useEffect(() => {
    if (!ready || !mapDiv.current || mapRef.current) return
    const g = (window as any).google
    if (!g?.maps) return
    mapRef.current = new g.maps.Map(mapDiv.current, {
      zoom: 12, center: { lat: -33.45, lng: -70.65 },
      disableDefaultUI: true, zoomControl: true,
      styles: [{ featureType: 'poi', stylers: [{ visibility: 'off' }] }, { featureType: 'transit', stylers: [{ visibility: 'off' }] }],
    })

    const bounds = new g.maps.LatLngBounds()
    let hasPolygons = false

    // Dibujar TODOS los polígonos de delivery (incluyendo hidden) como una zona unificada
    branches.forEach((b) => {
      if (!b.deliveryPolygon || b.deliveryPolygon.length < 3) return
      hasPolygons = true
      new g.maps.Polygon({
        paths: b.deliveryPolygon,
        map: mapRef.current,
        strokeColor: accent,
        strokeWeight: 1.5,
        strokeOpacity: 0.6,
        fillColor: accent,
        fillOpacity: 0.08,
      })
      b.deliveryPolygon.forEach((p: any) => bounds.extend(p))
    })

    // Markers solo para sucursales VISIBLES
    branches.filter((b) => !b.hidden && b.lat != null && b.lng != null).forEach((b) => {
      const marker = new g.maps.Marker({
        position: { lat: b.lat!, lng: b.lng! },
        map: mapRef.current,
        title: b.branchName || b.name,
        icon: {
          path: g.maps.SymbolPath.CIRCLE,
          scale: 7,
          fillColor: accent,
          fillOpacity: 1,
          strokeColor: '#fff',
          strokeWeight: 2,
        },
      })
      bounds.extend({ lat: b.lat!, lng: b.lng! })

      const info = new g.maps.InfoWindow({
        content: `<div style="font-family:system-ui;font-size:13px;font-weight:700;padding:2px 4px">${b.branchName || b.name}</div>`,
      })
      marker.addListener('click', () => info.open(mapRef.current, marker))
    })

    if (hasPolygons || branches.some((b) => b.lat != null)) {
      mapRef.current.fitBounds(bounds, 40)
    }
  }, [ready, branches, accent])

  if (!gmapsKey) return null

  return (
    <div style={{ borderRadius: 16, overflow: 'hidden', border: '1px solid #e5e7eb', marginTop: 20 }}>
      <div ref={mapDiv} style={{ width: '100%', height: 280 }} />
    </div>
  )
}

// ── Modal: elegir sucursal (delivery por dirección → más cercana · retiro) ──
export function BranchPicker({ brand, currentSlug, switching, switchingSlug = null, fetchStorefront, onChoose, onClose, variant = "default" }: {
  brand: BrandData;
  currentSlug: string | null;
  switching: boolean;
  switchingSlug?: string | null;
  fetchStorefront: (slug: string) => Promise<StorefrontData | null>;
  onChoose: (branch: BrandBranch, mode: "delivery" | "pickup", addr?: { address: string; details: string; lat: number | null; lng: number | null; fee: number; parts?: AddressParts | null }) => void;
  onClose: () => void;
  variant?: "default" | "modern";
}) {
  const modern = variant === "modern";
  const accent = brand.branches[0]?.primaryColor || "#F4A623";
  const hasDelivery = brand.branches.some((b) => b.deliveryEnabled);
  const hasPickup = brand.branches.some((b) => b.pickupEnabled && !b.hidden);
  const currentType = useCartStore((s) => s.deliveryType);
  const currentSelected = useCartStore((s) => s.deliverySelected);
  const [tab, setTab] = useState<"delivery" | "pickup">(currentSelected && currentType === "pickup" && hasPickup ? "pickup" : hasDelivery ? "delivery" : "pickup");
  const gmapsReady = useGoogleMaps(tab === "delivery" ? brand.googleMapsKey : null);
  const inputRef = useRef<HTMLInputElement>(null);
  const savedAddr = useCartStore((s) => s.deliveryAddress);
  const [dest, setDest] = useState<{ lat: number; lng: number; address: string; parts: AddressParts; hasNumber: boolean } | null>(
    savedAddr?.lat != null && savedAddr?.lng != null ? { lat: savedAddr.lat, lng: savedAddr.lng, address: savedAddr.address, parts: savedAddr.parts as AddressParts ?? { street: "", comuna: "", city: "", region: "", country: "" }, hasNumber: true } : null
  );
  const [details, setDetails] = useState(savedAddr?.details ?? "");
  // Pre-fill the input with saved address
  useEffect(() => { if (savedAddr?.address && inputRef.current && !inputRef.current.value) inputRef.current.value = savedAddr.address; }, [savedAddr]);

  // Direcciones guardadas del cliente con sesión (son de la cuenta, sirven para cualquier sucursal de la marca).
  // Elegir una solo rellena la dirección: la sucursal y el costo se calculan igual que si la escribiera.
  const [guardadas, setGuardadas] = useState<DireccionCliente[]>([]);
  const [elegida, setElegida] = useState<string | null>(null);
  const ridGuardadas = brand.branches.find((b) => b.deliveryEnabled)?.id ?? brand.branches[0]?.id;
  useEffect(() => {
    if (!hasDelivery || !ridGuardadas) return;
    let vivo = true;
    misDirecciones(ridGuardadas).then((d) => { if (vivo) setGuardadas(d.filter((x) => x.lat != null && x.lng != null).slice(0, 4)); });
    return () => { vivo = false; };
  }, [hasDelivery, ridGuardadas]);
  function usarGuardada(gd: DireccionCliente) {
    if (gd.lat == null || gd.lng == null) return;
    const { calle, detalle } = separarDireccion(gd.address);
    setElegida(gd.address);
    setDetails(detalle);
    if (inputRef.current) inputRef.current.value = calle;
    setDest({ lat: gd.lat, lng: gd.lng, address: calle, parts: { street: "", comuna: "", city: "", region: "", country: "" }, hasNumber: /\d/.test(calle) });
  }

  // Evalúa TODAS las sucursales con delivery para la dirección escrita y determina
  // cuáles la CUBREN (su zona de reparto la incluye), con su costo. Así no se elige
  // la más cercana en línea recta, sino la que realmente puede repartir ahí.
  //  distance → se verifica el polígono localmente (computeDistanceFee).
  //  uber     → se cotiza en vivo (si cotiza, cubre).
  //  zones    → no se puede geo-verificar por lat/lng (depende de la comuna); se trata
  //             como candidata "por confirmar comuna" en la tienda.
  type BranchEval = { branch: BrandBranch; available: boolean; fee: number; mode: string; reason?: string; km: number };
  const [evals, setEvals] = useState<BranchEval[] | null>(null);
  const [evalLoading, setEvalLoading] = useState(false);

  useEffect(() => {
    if (!dest) { setEvals(null); return; }
    let cancelled = false;
    (async () => {
      setEvalLoading(true); setEvals(null);
      const cands = brand.branches.filter((b) => b.deliveryEnabled);
      const results = await Promise.all(cands.map(async (branch): Promise<BranchEval> => {
        const km = branch.lat != null && branch.lng != null ? haversineKm(dest, { lat: branch.lat, lng: branch.lng }) : Number.POSITIVE_INFINITY;
        const bd = await fetchStorefront(branch.slug);
        if (!bd) return { branch, available: false, fee: 0, mode: "", reason: "No se pudo cargar", km };
        const mode = bd.tenant.deliveryConfig.mode;
        if (mode === "distance") {
          const r = computeDistanceFee(bd.tenant.deliveryConfig, dest);
          return { branch, available: r.available, fee: r.fee, mode, reason: r.reason, km };
        }
        if (mode === "uber") {
          try {
            const q = await fetch("/api/ecommerce/delivery/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId: bd.tenant.id, address: dest.address, lat: dest.lat, lng: dest.lng }) });
            const j = await q.json().catch(() => ({}));
            return q.ok && j.ok ? { branch, available: true, fee: j.fee, mode, km } : { branch, available: false, fee: 0, mode, reason: j.error || "Sin cobertura", km };
          } catch { return { branch, available: false, fee: 0, mode, reason: "No se pudo cotizar", km }; }
        }
        // zones: candidata (se confirma la comuna en la tienda).
        return { branch, available: true, fee: 0, mode, km };
      }));
      if (!cancelled) { setEvals(results); setEvalLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [dest, brand.branches, fetchStorefront]);

  // Mejor sucursal: entre las que CUBREN la dirección, la de menor costo (desempata
  // por cercanía). Si ninguna cubre, no hay opción de delivery para esa dirección.
  const chosen = useMemo<BranchEval | null>(() => {
    if (!evals) return null;
    // Excluir sucursales hidden que están cerradas (el cliente no debe saber que existen)
    const ok = evals.filter((e) => e.available && !(e.branch.hidden && !e.branch.open))
      .sort((a, b) => {
        // Priorizar sucursales abiertas sobre cerradas
        if (a.branch.open !== b.branch.open) return a.branch.open ? -1 : 1;
        return a.fee - b.fee || a.km - b.km;
      });
    return ok[0] ?? null;
  }, [evals]);
  const noCoverage = !!evals && evals.length > 0 && !chosen;

  useEffect(() => {
    if (tab !== "delivery" || !gmapsReady || !inputRef.current) return;
    const g = (window as unknown as { google?: any }).google;
    if (!g?.maps?.places?.Autocomplete) return;
    const ac = new g.maps.places.Autocomplete(inputRef.current, { componentRestrictions: { country: ["cl"] }, types: ["address"], fields: ["formatted_address", "address_components", "geometry"] });
    const listener = ac.addListener("place_changed", () => {
      const place = ac.getPlace();
      const loc = place?.geometry?.location;
      if (!loc) return;
      const cleanAddr = formatPlaceAddress(place, inputRef.current!.value);
      // ¿La dirección elegida trae numeración de calle? (componente street_number).
      const hasNumber = Array.isArray(place?.address_components) && place.address_components.some((c: { types?: string[] }) => c.types?.includes("street_number"));
      setDest({ lat: loc.lat(), lng: loc.lng(), address: cleanAddr, parts: placeAddressParts(place, inputRef.current!.value), hasNumber });
      setElegida(null);
    });
    inputRef.current.addEventListener("keydown", (e) => { if (e.key === "Enter") e.preventDefault(); });
    return () => { g.maps.event?.removeListener?.(listener); };
  }, [tab, gmapsReady]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  function confirmDelivery() {
    if (!chosen || !dest || !chosen.available || !dest.hasNumber) return;
    // zones: sin costo aquí → el cliente elige comuna en la tienda (deliveryType se
    // queda sin seleccionar hasta ese paso). onChoose en modo delivery SIN dirección
    // adopta la sucursal pero no fija la entrega (el selector normal la pedirá).
    if (chosen.mode === "zones") { onChoose(chosen.branch, "delivery"); return; }
    onChoose(chosen.branch, "delivery", { address: dest.address, details: details.trim(), lat: dest.lat, lng: dest.lng, fee: chosen.fee, parts: dest.parts });
  }

  const tabBtn = (on: boolean): React.CSSProperties => modern
    ? { flex: 1, padding: "11px", borderRadius: 999, border: on ? `2px solid ${accent}` : "2px solid #e5e7eb", background: on ? `${accent}10` : "#fff", color: on ? accent : "#9ca3af", fontWeight: 600, fontSize: "0.9rem", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7 }
    : { flex: 1, padding: "11px", borderRadius: 12, border: `1px solid ${on ? "transparent" : "#e5e7eb"}`, background: on ? accent : "#fff", color: on ? "#fff" : "#374151", fontWeight: 800, fontSize: "0.9rem", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7 };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center px-5 py-6" style={{ fontFamily: modern ? "'DM Sans',system-ui,-apple-system,Segoe UI,Roboto,Arial" : "system-ui,-apple-system,Segoe UI,Roboto,Arial" }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: modern ? "rgba(0,0,0,.4)" : "rgba(0,0,0,.5)" }} />
      <div className="relative w-full" style={{ maxWidth: 420, background: "#fff", borderRadius: modern ? 16 : 24, padding: modern ? 24 : 18, maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", alignItems: modern ? "flex-start" : "center", justifyContent: "space-between", marginBottom: 12 }}>
          <div>
            <h2 style={{ fontSize: modern ? "1.1rem" : "1.15rem", fontWeight: modern ? 700 : 900, color: "#111", margin: 0 }}>¿Cómo quieres pedir?</h2>
          </div>
          <button onClick={onClose} aria-label="Cerrar" style={{ width: 32, height: 32, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 999, border: modern ? "1px solid #e5e7eb" : "none", background: modern ? "#fff" : "#f3f4f6", color: modern ? "#9ca3af" : "#374151", cursor: "pointer", flexShrink: 0 }}><X size={modern ? 16 : 18} /></button>
        </div>

        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          {hasDelivery && <button onClick={() => setTab("delivery")} style={tabBtn(tab === "delivery")}><Bike size={17} /> Delivery</button>}
          {hasPickup && <button onClick={() => setTab("pickup")} style={tabBtn(tab === "pickup")}><Store size={17} /> Retiro</button>}
        </div>

        {tab === "delivery" ? (
          <div>
            {guardadas.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
                <span style={{ fontSize: "0.72rem", fontWeight: 800, color: "#6b7280", textTransform: "uppercase", letterSpacing: ".04em" }}>Tus direcciones</span>
                {guardadas.map((gd) => {
                  const { calle, detalle } = separarDireccion(gd.address);
                  const corta = calle.split(",").slice(0, 2).join(",");
                  const on = elegida === gd.address;
                  const esCasa = /casa|hogar|depto/i.test(gd.label || "");
                  return (
                    <button key={gd.address} type="button" onClick={() => usarGuardada(gd)}
                      style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", borderRadius: 12, border: `1px solid ${on ? accent : "#e5e7eb"}`, background: on ? `${accent}12` : "#fff", textAlign: "left", cursor: "pointer" }}>
                      <span style={{ width: 32, height: 32, borderRadius: 999, display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, background: `${accent}1A`, color: accent }}>
                        {esCasa ? <Home size={16} /> : <MapPin size={16} />}
                      </span>
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <span style={{ display: "block", fontSize: "0.88rem", fontWeight: 700, color: "#1f2937", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{gd.label || corta}</span>
                        {(gd.label || detalle) && <span style={{ display: "block", fontSize: "0.76rem", color: "#6b7280", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{gd.label ? corta : ""}{gd.label && detalle ? " · " : ""}{detalle ? `Dpto/casa ${detalle}` : ""}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            <label style={{ display: "block", fontSize: "0.72rem", fontWeight: 800, color: "#6b7280", textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 6, marginTop: 6 }}>Tu dirección</label>
            <input ref={inputRef} placeholder={gmapsReady ? "Ej: Av. Providencia 1234, Santiago" : "Cargando mapa…"} className="qc-bp-input" style={{ width: "100%", padding: "11px 12px", borderRadius: 12, border: "1px solid #e5e7eb", fontSize: "16px", outline: "none", boxSizing: "border-box" }} />
            <style>{`.qc-bp-input::placeholder{color:#b0b8c1!important}`}</style>
            {brand.googleMapsKey && !dest && (
              <button
                type="button"
                onClick={async () => {
                  if (!navigator.geolocation) return;
                  try {
                    const pos = await new Promise<GeolocationPosition>((ok, err) => navigator.geolocation.getCurrentPosition(ok, err, { enableHighAccuracy: true, timeout: 10000 }));
                    const { latitude: lat, longitude: lng } = pos.coords;
                    // Intentar reverse geocode via Google
                    let address = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
                    let parts: AddressParts = { street: "", comuna: "", city: "", region: "", country: "" };
                    let hasNumber = false;
                    try {
                      const r = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${brand.googleMapsKey}&language=es&region=cl`);
                      const j = await r.json();
                      const result = j.results?.[0];
                      if (result) {
                        address = result.formatted_address;
                        parts = placeAddressParts(result);
                        hasNumber = (result.address_components ?? []).some((c: any) => c.types.includes("street_number"));
                      }
                    } catch {}
                    // Fallback: Google Maps Geocoder (client-side, no CORS issues)
                    if (address.includes(",") && !hasNumber) {
                      try {
                        const g = (window as any).google;
                        if (g?.maps?.Geocoder) {
                          const geocoder = new g.maps.Geocoder();
                          const res = await new Promise<any>((ok) => geocoder.geocode({ location: { lat, lng } }, (results: any, status: string) => ok(status === "OK" && results?.[0] ? results[0] : null)));
                          if (res) {
                            address = res.formatted_address;
                            parts = placeAddressParts(res);
                            hasNumber = (res.address_components ?? []).some((c: any) => c.types?.includes("street_number"));
                          }
                        }
                      } catch {}
                    }
                    if (inputRef.current) {
                      inputRef.current.value = address;
                      inputRef.current.dispatchEvent(new Event("input", { bubbles: true }));
                    }
                    setDest({ lat, lng, address, parts, hasNumber });
                  } catch (e) { console.warn("Geolocation error:", e); }
                }}
                style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.82rem", fontWeight: 600, color: accent, background: "none", border: "none", cursor: "pointer", padding: "6px 0", margin: "4px 0 0" }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/></svg>
                Usar mi ubicación actual
              </button>
            )}
            {dest && !dest.hasNumber && <p style={{ fontSize: "0.78rem", color: "#ef4444", fontWeight: 700, margin: "8px 2px 0" }}>Falta la numeración: elige la dirección con su número de calle.</p>}
            {!brand.googleMapsKey && <p style={{ fontSize: "0.78rem", color: "#ef4444", margin: "8px 2px 0" }}>La marca aún no configuró Google Maps.</p>}
            {dest && (
              <label style={{ display: "block", marginTop: 12 }}>
                <span style={{ display: "block", fontSize: "0.72rem", fontWeight: 800, color: "#6b7280", textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 6 }}>Depto / casa / referencia</span>
                <input value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Opcional" style={{ width: "100%", padding: "10px 12px", borderRadius: 12, border: "1px solid #e5e7eb", fontSize: "16px", outline: "none", boxSizing: "border-box" }} />
              </label>
            )}
            {dest && evalLoading && <p style={{ fontSize: "0.82rem", color: "#9ca3af", margin: "12px 2px 0" }}>Buscando sucursal que reparta a tu dirección…</p>}
            {dest && !evalLoading && noCoverage && (
              <p style={{ fontSize: "0.85rem", color: "#ef4444", margin: "12px 2px 0", fontWeight: 600 }}>Ninguna sucursal reparte a esta dirección. Prueba con <b>Retiro</b> o con otra dirección.</p>
            )}
            {chosen && (
              <div style={{ marginTop: 16, padding: 16, borderRadius: modern ? 14 : 14, border: "1px solid #f0f0f0", background: "#fafaf9", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                  {(brand.faviconUrl || chosen.branch.logoUrl) ? (
                    <img src={brand.faviconUrl || chosen.branch.logoUrl!} alt="" style={{ width: 32, height: 32, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
                  ) : (
                    <span style={{ width: 32, height: 32, borderRadius: "50%", background: accent, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, flexShrink: 0 }}>{(chosen.branch.branchName || chosen.branch.name).charAt(0).toUpperCase()}</span>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: "0.95rem", fontWeight: 700, color: "#111", margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                      {chosen.branch.hidden ? brand.brandName : (chosen.branch.branchName || chosen.branch.name)}
                      {chosen.branch.open ? (
                        <span style={{ fontSize: "0.62rem", fontWeight: 600, color: "#16a34a", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "1px 7px", borderRadius: 999 }}>Abierto</span>
                      ) : (
                        <span style={{ fontSize: "0.62rem", fontWeight: 600, color: "#ef4444", background: "#fef2f2", border: "1px solid #fecaca", padding: "1px 7px", borderRadius: 999 }}>Cerrado</span>
                      )}
                    </p>
                    {!chosen.branch.hidden && chosen.branch.address && <p style={{ fontSize: "0.8rem", color: "#9ca3af", margin: "2px 0 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" as const }}>{chosen.branch.address}</p>}
                  </div>
                </div>
                {chosen.mode !== "zones" && (
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", padding: "10px 0", borderTop: "1px solid #f5f5f5", marginBottom: 12 }}>
                    <span style={{ color: "#6b7280" }}>Despacho</span>
                    <span style={{ fontWeight: 700, color: chosen.fee > 0 ? "#111" : "#16a34a" }}>{chosen.fee > 0 ? clp(chosen.fee) : "Gratis"}</span>
                  </div>
                )}
                <button onClick={confirmDelivery} disabled={evalLoading || switching || !dest?.hasNumber} style={{ width: "100%", padding: "13px", borderRadius: modern ? 999 : 12, border: "none", background: accent, color: "#fff", fontWeight: 700, fontSize: "0.95rem", cursor: dest?.hasNumber ? "pointer" : "not-allowed", opacity: evalLoading || switching || !dest?.hasNumber ? 0.5 : 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                  {switching ? <Loader2 size={16} className="animate-spin" /> : null}
                  Continuar →
                </button>
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {brand.branches.filter((b) => b.pickupEnabled && !b.hidden).map((b) => {
              const faviconUrl = brand.faviconUrl || b.logoUrl;
              return (
                <button key={b.id} onClick={() => onChoose(b, "pickup")} disabled={switching} style={{ textAlign: "left", background: b.slug === currentSlug ? `${accent}10` : "#fff", border: `1px solid ${b.slug === currentSlug ? `${accent}55` : "#eee"}`, borderRadius: modern ? 12 : 14, padding: modern ? 16 : 14, cursor: switching ? "wait" : "pointer", opacity: switching && switchingSlug !== b.slug ? 0.55 : 1, display: "flex", alignItems: "center", gap: 12 }}>
                  {modern && (
                    faviconUrl
                      ? <img src={faviconUrl} alt="" style={{ width: 28, height: 28, borderRadius: "50%", objectFit: "cover", flexShrink: 0 }} />
                      : <span style={{ width: 28, height: 28, borderRadius: "50%", background: accent, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, flexShrink: 0 }}>{(b.branchName || b.name).charAt(0).toUpperCase()}</span>
                  )}
                  {!modern && <Store size={15} style={{ color: accent, flexShrink: 0 }} />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontSize: modern ? "0.95rem" : "1rem", fontWeight: modern ? 600 : 800, color: "#111", margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                      {b.branchName || b.name}
                      {b.open ? (
                        <span style={{ fontSize: "0.65rem", fontWeight: 600, color: "#16a34a", background: "#f0fdf4", border: "1px solid #bbf7d0", padding: "1px 8px", borderRadius: 999, flexShrink: 0 }}>Abierto</span>
                      ) : (
                        <span style={{ fontSize: "0.65rem", fontWeight: 600, color: "#ef4444", background: "#fef2f2", border: "1px solid #fecaca", padding: "1px 8px", borderRadius: 999, flexShrink: 0 }}>{b.opensAt ? `Abre ${b.opensAt}` : "Cerrado"}</span>
                      )}
                    </p>
                    {b.address && <p style={{ fontSize: "0.82rem", color: "#9ca3af", margin: "3px 0 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.address}</p>}
                  </div>
                  {switchingSlug === b.slug && <Loader2 size={18} className="animate-spin" style={{ color: accent, flexShrink: 0 }} />}
                </button>
              );
            })}
            {!hasPickup && <p style={{ fontSize: "0.85rem", color: "#6b7280" }}>Ninguna sucursal tiene retiro habilitado.</p>}
          </div>
        )}
      </div>
    </div>
  );
}

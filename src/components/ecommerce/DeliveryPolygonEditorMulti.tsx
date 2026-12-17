"use client";
import { useEffect, useRef, useState } from "react";
import { MapPin, Ban, Save, Maximize2, Minimize2, X, Undo2, Plus } from "lucide-react";
import { useGoogleMaps } from "@/lib/ecommerce/useGoogleMaps";
import { computeDistanceFee, DEFAULT_BLOCK_RADIUS_M } from "@/lib/ecommerce/delivery";
import type { DeliveryConfig, LatLng } from "@/lib/ecommerce/delivery";

const F = "var(--font-display)";
const FB = "var(--font-body)";
const AMBER = "#FEAC01";
const SANTIAGO = { lat: -33.45, lng: -70.66 };
const VERDE = "#16a34a";
const ROJO = "#ef4444";

// Paleta de colores por sucursal (hasta 8). La sucursal que se edita usa verde
// (zona de reparto) y rojo (excluidas); las otras se ven de referencia con su color.
const BRANCH_COLORS = ["#3b82f6", "#f97316", "#a855f7", "#ec4899", "#14b8a6", "#eab308", "#06b6d4", "#84cc16"];

/* eslint-disable @typescript-eslint/no-explicit-any */

export interface BranchDelivery {
  id: string;
  name: string;          // nombre de la marca
  branchName?: string | null;  // nombre de la sucursal (si existe)
  config: DeliveryConfig;
  address?: string | null;     // dirección registrada del local
}

interface Props {
  branches: BranchDelivery[];
  activeBranchId: string;       // sucursal que el panel tiene seleccionada
  gmapsKey: string | null;
  onChangeConfig: (patch: Partial<DeliveryConfig>) => void;  // solo para la sucursal activa
  onSave: () => void;
  saving: boolean;
}

type Tab = "included" | "excluded";
type Snap = { inc: LatLng[]; exc: LatLng[][] };

// ── Geometría simple (metros aproximados en Santiago) ──
const mx = (p: LatLng) => p.lng * 92940;
const my = (p: LatLng) => p.lat * 111320;
const distM = (a: LatLng, b: LatLng) => Math.hypot(mx(a) - mx(b), my(a) - my(b));

/** Inserta el punto donde menos deforma la figura: en el lado más cercano.
 *  Con menos de 3 puntos se agrega al final (todavía no hay figura). */
export function insertarPunto(ring: LatLng[], p: LatLng): LatLng[] {
  if (ring.length < 3) return [...ring, p];
  let best = 0, bestCost = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const cost = distM(a, p) + distM(p, b) - distM(a, b);
    if (cost < bestCost) { bestCost = cost; best = i; }
  }
  const next = ring.slice();
  next.splice(best + 1, 0, p);
  return next;
}

function vertexDistKm(p: LatLng, origin: LatLng) {
  return distM(p, origin) / 1000;
}

export default function DeliveryPolygonEditorMulti({
  branches, activeBranchId, gmapsKey, onChangeConfig, onSave, saving,
}: Props) {
  const ready = useGoogleMaps(gmapsKey);
  const mapDiv = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const [mapReady, setMapReady] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  // Qué se está editando: la zona de reparto o una zona excluida (cuál, por índice).
  const [tab, setTab] = useState<Tab>("included");
  const [excSel, setExcSel] = useState(0);
  // Historial para «Deshacer» (por sucursal; se limpia al cambiar de sucursal).
  const histRef = useRef<Snap[]>([]);
  const [histLen, setHistLen] = useState(0);

  const activeBranch = branches.find((b) => b.id === activeBranchId);
  const activeConfig = activeBranch?.config;
  const multi = branches.length > 1;
  const colorOf = (id: string) => BRANCH_COLORS[Math.max(0, branches.findIndex((b) => b.id === id)) % BRANCH_COLORS.length];
  const nombreActivo = activeBranch?.branchName || activeBranch?.name || "tu local";

  // Refs para usar el estado actual dentro de los listeners del mapa (se enlazan una vez).
  const st = useRef({ branches, activeBranchId, tab, excSel, onChangeConfig });
  st.current = { branches, activeBranchId, tab, excSel, onChangeConfig };

  // Aplica un cambio a la zona guardando el estado previo para poder deshacer.
  function aplicar(next: Partial<Snap>) {
    const s = st.current;
    const cfg = s.branches.find((b) => b.id === s.activeBranchId)?.config;
    if (!cfg) return;
    histRef.current.push({ inc: cfg.polygonIncluded, exc: cfg.polygonExcluded });
    if (histRef.current.length > 60) histRef.current.shift();
    setHistLen(histRef.current.length);
    const patch: Partial<DeliveryConfig> = {};
    if (next.inc) patch.polygonIncluded = next.inc;
    if (next.exc) patch.polygonExcluded = next.exc;
    s.onChangeConfig(patch);
  }
  function deshacer() {
    const prev = histRef.current.pop();
    setHistLen(histRef.current.length);
    if (prev) onChangeConfig({ polygonIncluded: prev.inc, polygonExcluded: prev.exc });
  }

  useEffect(() => {
    histRef.current = []; setHistLen(0); setTab("included"); setExcSel(0);
  }, [activeBranchId]);

  // Al entrar/salir de pantalla completa, el mapa se re-encuadra.
  useEffect(() => {
    if (!mapRef.current) return;
    const g = (window as any).google;
    setTimeout(() => g?.maps?.event?.trigger(mapRef.current, "resize"), 50);
  }, [fullscreen]);

  // ── Inicializar el mapa una vez ──
  useEffect(() => {
    if (!ready || !mapDiv.current || mapRef.current) return;
    const g = (window as any).google;
    const map = new g.maps.Map(mapDiv.current, {
      center: activeConfig?.origin ?? SANTIAGO, zoom: 12,
      mapTypeControl: false, streetViewControl: false, fullscreenControl: false,
      // Un toque sobre un ícono de lugar también cuenta como toque en el mapa.
      clickableIcons: false,
      draggableCursor: "crosshair",
    });
    mapRef.current = map;
    setMapReady(true);

    // Cada toque en el mapa = un punto nuevo en la figura que se está editando.
    map.addListener("click", (e: any) => {
      const s = st.current;
      const cfg = s.branches.find((b) => b.id === s.activeBranchId)?.config;
      if (!cfg || !e.latLng) return;
      const p: LatLng = { lat: e.latLng.lat(), lng: e.latLng.lng() };
      if (s.tab === "included") {
        aplicar({ inc: insertarPunto(cfg.polygonIncluded, p) });
      } else {
        const rings = cfg.polygonExcluded.map((r) => r.slice());
        let i = s.excSel;
        if (!rings[i]) { rings.push([]); i = rings.length - 1; setExcSel(i); }
        rings[i] = insertarPunto(rings[i], p);
        aplicar({ exc: rings });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // ── Dibujo: figuras de todas las sucursales + puntos de la que se edita ──
  const overlaysRef = useRef<any[]>([]);
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const g = (window as any).google;
    const map = mapRef.current;
    overlaysRef.current.forEach((o) => o.setMap(null));
    const ov: any[] = [];

    branches.forEach((branch) => {
      const isActive = branch.id === activeBranchId;
      const color = colorOf(branch.id);
      const cfg = branch.config;
      // Zona de reparto
      const inc = cfg.polygonIncluded;
      const incColor = isActive ? VERDE : color;
      if (inc.length >= 3) {
        ov.push(new g.maps.Polygon({
          paths: inc, map, clickable: false,
          strokeColor: incColor, strokeWeight: isActive ? 2.5 : 1.5, strokeOpacity: isActive ? 1 : 0.5,
          fillColor: incColor, fillOpacity: isActive ? 0.14 : 0.06, zIndex: isActive ? 2 : 1,
        }));
      } else if (inc.length === 2 && isActive) {
        ov.push(new g.maps.Polyline({ path: inc, map, clickable: false, strokeColor: VERDE, strokeWeight: 2.5 }));
      }
      // Zonas excluidas
      cfg.polygonExcluded.forEach((ring, ri) => {
        const sel = isActive && tab === "excluded" && ri === excSel;
        if (ring.length >= 3) {
          ov.push(new g.maps.Polygon({
            paths: ring, map, clickable: false,
            strokeColor: isActive ? ROJO : color, strokeWeight: sel ? 2.5 : 1.5, strokeOpacity: isActive ? 0.95 : 0.4,
            fillColor: isActive ? ROJO : color, fillOpacity: isActive ? (sel ? 0.2 : 0.12) : 0.04, zIndex: isActive ? 3 : 1,
          }));
        } else if (ring.length === 2 && isActive) {
          ov.push(new g.maps.Polyline({ path: ring, map, clickable: false, strokeColor: ROJO, strokeWeight: 2.5, zIndex: 3 }));
        }
      });
      // Marcador del local
      if (cfg.origin) {
        const m = new g.maps.Marker({
          position: cfg.origin, map, title: (branch.branchName || branch.name) + (isActive ? " · arrástralo para ajustar" : ""),
          draggable: isActive, zIndex: isActive ? 20 : 5,
          icon: isActive ? undefined : { path: g.maps.SymbolPath.CIRCLE, scale: 6, fillColor: color, fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 },
        });
        if (isActive) m.addListener("dragend", (e: any) => st.current.onChangeConfig({ origin: { lat: e.latLng.lat(), lng: e.latLng.lng() } }));
        ov.push(m);
      }

      // Puntos de la figura que se está editando: tocar = borrar, arrastrar = mover.
      if (!isActive) return;
      const editando: LatLng[] = tab === "included" ? inc : (cfg.polygonExcluded[excSel] ?? []);
      const pc = tab === "included" ? VERDE : ROJO;
      editando.forEach((p, i) => {
        const km = tab === "included" && cfg.origin ? vertexDistKm(p, cfg.origin) : null;
        const mk = new g.maps.Marker({
          position: p, map, draggable: true, zIndex: 30, cursor: "pointer",
          title: "Toca para borrar · arrastra para mover",
          icon: {
            path: g.maps.SymbolPath.CIRCLE, scale: i === 0 && editando.length < 3 ? 7 : 6,
            fillColor: "#fff", fillOpacity: 1, strokeColor: pc, strokeWeight: 2.5,
            labelOrigin: new g.maps.Point(0, 2.9),
          },
          label: km != null ? { text: `${km.toFixed(1)} km`, fontSize: "10px", fontWeight: "700", color: "#57534E" } : undefined,
        });
        mk.addListener("click", () => {
          const s = st.current;
          const c = s.branches.find((b) => b.id === s.activeBranchId)?.config;
          if (!c) return;
          if (s.tab === "included") aplicar({ inc: c.polygonIncluded.filter((_, j) => j !== i) });
          else aplicar({ exc: c.polygonExcluded.map((r, ri) => (ri === s.excSel ? r.filter((_, j) => j !== i) : r)) });
        });
        mk.addListener("dragend", (e: any) => {
          const s = st.current;
          const c = s.branches.find((b) => b.id === s.activeBranchId)?.config;
          if (!c) return;
          const np = { lat: e.latLng.lat(), lng: e.latLng.lng() };
          if (s.tab === "included") aplicar({ inc: c.polygonIncluded.map((q, j) => (j === i ? np : q)) });
          else aplicar({ exc: c.polygonExcluded.map((r, ri) => (ri === s.excSel ? r.map((q, j) => (j === i ? np : q)) : r)) });
        });
        ov.push(mk);
      });
    });
    overlaysRef.current = ov;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, branches, activeBranchId, tab, excSel]);

  // ── Anillos de distancia alrededor del local que se edita ──
  const ringsRef = useRef<any[]>([]);
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const g = (window as any).google;
    ringsRef.current.forEach((c) => c.setMap(null));
    ringsRef.current = [];
    const origin = activeConfig?.origin;
    if (!origin) return;
    [5, 10, 15, 20].forEach((km) => {
      const circle = new g.maps.Circle({
        center: origin, radius: km * 1000, map: mapRef.current,
        strokeColor: "#78716C", strokeOpacity: 0.3, strokeWeight: 1, fillOpacity: 0, clickable: false, zIndex: 0,
      });
      const label = new g.maps.Marker({
        position: { lat: origin.lat + km / 111.32, lng: origin.lng }, map: mapRef.current, clickable: false, zIndex: 0,
        icon: { path: g.maps.SymbolPath.CIRCLE, scale: 0 },
        label: { text: `${km} km`, fontSize: "10px", color: "#78716C" },
      });
      ringsRef.current.push(circle, label);
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, activeBranchId, activeConfig?.origin]);

  // ── Encuadrar una sola vez al cargar ──
  const fittedRef = useRef(false);
  useEffect(() => {
    if (!mapReady || !mapRef.current || fittedRef.current) return;
    const g = (window as any).google;
    const pts: LatLng[] = [];
    branches.forEach((b) => {
      pts.push(...b.config.polygonIncluded);
      b.config.polygonExcluded.forEach((r) => pts.push(...r));
      if (b.config.origin) pts.push(b.config.origin);
    });
    if (!pts.length) return;
    fittedRef.current = true;
    if (pts.length === 1) { mapRef.current.setCenter(pts[0]); mapRef.current.setZoom(13); return; }
    const bounds = new g.maps.LatLngBounds();
    pts.forEach((p) => bounds.extend(p));
    mapRef.current.fitBounds(bounds);
  }, [mapReady, branches]);

  // Local nuevo sin ubicación: se ubica solo con la dirección registrada.
  const geocodedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!mapReady || !activeBranch || activeConfig?.origin || !activeBranch.address) return;
    if (geocodedRef.current === activeBranchId) return;
    geocodedRef.current = activeBranchId;
    const g = (window as any).google;
    new g.maps.Geocoder().geocode({ address: activeBranch.address, region: "cl" }, (res: any, status: string) => {
      if (status !== "OK" || !res?.[0]) return;
      const loc = res[0].geometry.location;
      const o = { lat: loc.lat(), lng: loc.lng() };
      mapRef.current?.setCenter(o); mapRef.current?.setZoom(13);
      st.current.onChangeConfig({ origin: o, originAddress: activeBranch.address ?? null });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, activeBranchId, activeConfig?.origin]);

  // Buscador de la dirección del local (origen)
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!mapReady || !searchRef.current) return;
    const g = (window as any).google;
    if (!g.maps.places?.Autocomplete) return;
    const el = searchRef.current;
    const ac = new g.maps.places.Autocomplete(el, { componentRestrictions: { country: ["cl"] }, fields: ["formatted_address", "geometry"] });
    ac.addListener("place_changed", () => {
      const loc = ac.getPlace()?.geometry?.location;
      if (!loc) return;
      const o: LatLng = { lat: loc.lat(), lng: loc.lng() };
      mapRef.current?.panTo(o);
      mapRef.current?.setZoom(13);
      st.current.onChangeConfig({ origin: o, originAddress: ac.getPlace().formatted_address || null });
    });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Enter") e.preventDefault(); };
    el.addEventListener("keydown", onKey);
    return () => { el.removeEventListener("keydown", onKey); g.maps?.event?.clearInstanceListeners?.(ac); };
  }, [mapReady, activeBranchId]);

  // ── Probar una dirección (marcador temporal, no se guarda) ──
  const testSearchRef = useRef<HTMLInputElement>(null);
  const testMarkerRef = useRef<any>(null);
  const [testResult, setTestResult] = useState<{ lat: number; lng: number; address: string; available: boolean; fee: number; km: number; reason?: string } | null>(null);
  const clearTest = () => {
    if (testMarkerRef.current) { testMarkerRef.current.setMap(null); testMarkerRef.current = null; }
    setTestResult(null);
    if (testSearchRef.current) testSearchRef.current.value = "";
  };
  useEffect(() => {
    if (!mapReady || !testSearchRef.current) return;
    const g = (window as any).google;
    if (!g.maps.places?.Autocomplete) return;
    const el = testSearchRef.current;
    const ac = new g.maps.places.Autocomplete(el, { componentRestrictions: { country: ["cl"] }, fields: ["formatted_address", "geometry"] });
    ac.addListener("place_changed", () => {
      const place = ac.getPlace();
      const loc = place?.geometry?.location;
      if (!loc) return;
      const dest: LatLng = { lat: loc.lat(), lng: loc.lng() };
      mapRef.current?.panTo(dest);
      mapRef.current?.setZoom(15);
      if (testMarkerRef.current) testMarkerRef.current.setMap(null);
      testMarkerRef.current = new g.maps.Marker({ position: dest, map: mapRef.current, zIndex: 40, animation: g.maps.Animation.DROP, clickable: false, title: place.formatted_address || "Dirección de prueba" });
      const s = st.current;
      const cfg = s.branches.find((b) => b.id === s.activeBranchId)?.config;
      if (cfg) {
        const r = computeDistanceFee(cfg, dest);
        setTestResult({ lat: dest.lat, lng: dest.lng, address: place.formatted_address || "", available: r.available, fee: r.fee, km: r.distanceKm, reason: r.reason });
      }
    });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Enter") e.preventDefault(); };
    el.addEventListener("keydown", onKey);
    return () => { el.removeEventListener("keydown", onKey); g.maps?.event?.clearInstanceListeners?.(ac); };
  }, [mapReady, activeBranchId]);
  useEffect(() => { clearTest(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [activeBranchId]);

  const blockCurrent = () => {
    if (!testResult) return;
    const cur = activeBranch?.config.blockedPoints || [];
    onChangeConfig({ blockedPoints: [...cur, { lat: testResult.lat, lng: testResult.lng, address: testResult.address || null, radiusM: DEFAULT_BLOCK_RADIUS_M }] });
    clearTest();
  };

  // Direcciones bloqueadas de la sucursal que se edita
  const blockedRef = useRef<any[]>([]);
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    const g = (window as any).google;
    blockedRef.current.forEach((m) => m.setMap(null));
    blockedRef.current = [];
    (activeBranch?.config.blockedPoints || []).forEach((b) => {
      const pos = { lat: b.lat, lng: b.lng };
      blockedRef.current.push(
        new g.maps.Marker({ position: pos, map: mapRef.current, zIndex: 8, clickable: false, title: b.address || "Dirección bloqueada", icon: { path: g.maps.SymbolPath.CIRCLE, scale: 6, fillColor: ROJO, fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 } }),
        new g.maps.Circle({ center: pos, radius: b.radiusM || DEFAULT_BLOCK_RADIUS_M, map: mapRef.current, strokeColor: ROJO, strokeOpacity: 0.6, strokeWeight: 1, fillColor: ROJO, fillOpacity: 0.12, clickable: false, zIndex: 7 }),
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, activeBranchId, activeConfig?.blockedPoints]);

  if (!gmapsKey) {
    return (
      <div style={{ padding: 16, borderRadius: 12, background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.3)", fontFamily: FB, fontSize: "0.82rem", color: "var(--adm-text2)" }}>
        Falta la API Key de Google Maps. Pídela al equipo de QuieroComer para configurar el mapa.
      </div>
    );
  }

  const inc = activeConfig?.polygonIncluded ?? [];
  const excs = activeConfig?.polygonExcluded ?? [];
  const editando = tab === "included" ? inc : (excs[excSel] ?? []);

  // Texto de ayuda sobre el mapa, según lo que falta.
  const ayuda = !activeConfig?.origin
    ? "Primero busca la dirección del local más abajo."
    : tab === "included"
      ? inc.length === 0 ? "Toca el mapa para marcar el primer punto de tu zona de reparto."
        : inc.length < 3 ? `Sigue tocando el mapa: faltan ${3 - inc.length} ${3 - inc.length === 1 ? "punto" : "puntos"} para formar la zona.`
        : "Toca el mapa para agregar un punto · toca un punto para borrarlo · arrástralo para moverlo."
      : editando.length === 0 ? "Toca el mapa para marcar la zona donde no repartes."
        : editando.length < 3 ? `Sigue tocando: faltan ${3 - editando.length} ${3 - editando.length === 1 ? "punto" : "puntos"} para cerrar la zona excluida.`
        : "Toca el mapa para agregar · toca un punto para borrarlo · arrástralo para moverlo.";

  const borrarFigura = () => {
    if (tab === "included") {
      if (inc.length >= 3 && !window.confirm("¿Borrar toda la zona de reparto?")) return;
      aplicar({ inc: [] });
    } else {
      borrarExcluida(excSel);
    }
  };
  const borrarExcluida = (i: number) => {
    if (!excs[i]) return;
    aplicar({ exc: excs.filter((_, j) => j !== i) });
    setExcSel(Math.max(0, Math.min(excSel, excs.length - 2)));
  };
  const nuevaExcluida = () => {
    // Si la última excluida está vacía, se reutiliza en vez de crear otra.
    const vacia = excs.findIndex((r) => r.length === 0);
    if (vacia >= 0) { setExcSel(vacia); setTab("excluded"); return; }
    aplicar({ exc: [...excs, []] });
    setExcSel(excs.length);
    setTab("excluded");
  };

  const inner = (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, height: fullscreen ? "100%" : undefined }}>

      {/* Qué se edita + acciones */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div role="tablist" style={{ display: "inline-flex", padding: 3, gap: 3, borderRadius: 11, background: "var(--adm-hover)", border: "1px solid var(--adm-card-border)" }}>
          <button role="tab" aria-selected={tab === "included"} onClick={() => setTab("included")} style={tabBtn(tab === "included")}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: VERDE }} /> Zona de reparto
          </button>
          <button role="tab" aria-selected={tab === "excluded"} onClick={() => { setTab("excluded"); if (!excs[excSel]) setExcSel(Math.max(0, excs.length - 1)); }} style={tabBtn(tab === "excluded")}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: ROJO }} /> Zonas excluidas{excs.filter((r) => r.length).length ? ` (${excs.filter((r) => r.length).length})` : ""}
          </button>
        </div>
        <div style={{ display: "flex", gap: 6, marginLeft: "auto" }}>
          <button onClick={deshacer} disabled={!histLen} style={{ ...btnGhost, opacity: histLen ? 1 : 0.45, cursor: histLen ? "pointer" : "default" }} title="Deshacer el último cambio">
            <Undo2 size={14} /> Deshacer
          </button>
          <button onClick={() => setFullscreen((v) => !v)} style={btnGhost} title={fullscreen ? "Salir de pantalla completa" : "Pantalla completa"}>
            {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span className="dpe-hide-sm">{fullscreen ? "Salir" : "Pantalla completa"}</span>
          </button>
        </div>
      </div>

      {/* Zonas excluidas: una fila con cada una, fácil de borrar */}
      {tab === "excluded" && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {excs.map((r, i) => (
            <span key={i} style={{ display: "inline-flex", alignItems: "center", borderRadius: 999, border: `1px solid ${i === excSel ? "#FCA5A5" : "var(--adm-card-border)"}`, background: i === excSel ? "#FEF2F2" : "var(--adm-card)", overflow: "hidden" }}>
              <button onClick={() => setExcSel(i)} style={{ background: "none", border: "none", cursor: "pointer", padding: "6px 4px 6px 12px", fontFamily: FB, fontSize: "0.78rem", fontWeight: 700, color: i === excSel ? "#B91C1C" : "var(--adm-text2)" }}>
                Excluida {i + 1}<span style={{ fontWeight: 500, color: "var(--adm-text3)" }}> · {r.length} {r.length === 1 ? "punto" : "puntos"}</span>
              </button>
              <button onClick={() => borrarExcluida(i)} title={`Borrar excluida ${i + 1}`} aria-label={`Borrar excluida ${i + 1}`} style={{ background: "none", border: "none", cursor: "pointer", padding: "6px 10px 6px 4px", color: "var(--adm-text3)", display: "inline-flex" }}>
                <X size={14} />
              </button>
            </span>
          ))}
          <button onClick={nuevaExcluida} style={{ ...btnGhost, borderRadius: 999, padding: "6px 12px" }}>
            <Plus size={14} /> {excs.length ? "Otra zona excluida" : "Nueva zona excluida"}
          </button>
        </div>
      )}

      {/* Mapa con la ayuda encima */}
      <div style={{ position: "relative" }}>
        <div ref={mapDiv} style={{ width: "100%", height: fullscreen ? "calc(100vh - 300px)" : 420, minHeight: 300, borderRadius: 14, border: "1px solid var(--adm-card-border)", background: "var(--adm-hover)" }} />
        {mapReady && (
          <div style={{ position: "absolute", left: 10, right: 10, top: 10, display: "flex", justifyContent: "flex-start", pointerEvents: "none" }}>
            <span style={{ pointerEvents: "auto", maxWidth: "100%", padding: "7px 12px", borderRadius: 10, background: "rgba(255,255,255,0.96)", boxShadow: "0 1px 4px rgba(0,0,0,0.15)", fontFamily: FB, fontSize: "0.78rem", fontWeight: 600, color: "#44403C", lineHeight: 1.35 }}>
              {ayuda}
            </span>
          </div>
        )}
        {mapReady && editando.length > 0 && (
          <div style={{ position: "absolute", left: 10, bottom: 24, pointerEvents: "none" }}>
            <button onClick={borrarFigura} style={{ pointerEvents: "auto", display: "inline-flex", alignItems: "center", gap: 5, padding: "7px 12px", borderRadius: 10, border: "1px solid #FECACA", background: "rgba(255,255,255,0.96)", boxShadow: "0 1px 4px rgba(0,0,0,0.15)", color: "#B91C1C", fontFamily: F, fontSize: "0.76rem", fontWeight: 700, cursor: "pointer" }}>
              <X size={14} /> {tab === "included" ? "Borrar zona de reparto" : `Borrar excluida ${excSel + 1}`}
            </button>
          </div>
        )}
      </div>

      {/* Leyenda de otras sucursales */}
      {multi && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", fontFamily: FB, fontSize: "0.74rem", color: "var(--adm-text3)" }}>
          <span>Editando <b style={{ color: "var(--adm-text)" }}>{nombreActivo}</b>. De referencia:</span>
          {branches.filter((b) => b.id !== activeBranchId).map((b) => (
            <span key={b.id} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <span style={{ width: 10, height: 10, borderRadius: "50%", background: colorOf(b.id) }} />
              {b.branchName || b.name}
            </span>
          ))}
        </div>
      )}

      {/* Ubicación del local */}
      {activeBranch && activeConfig && (
        <div style={card}>
          <label style={lbl}>Ubicación del local</label>
          <input key={activeBranchId} ref={searchRef} defaultValue={activeConfig.originAddress ?? activeBranch.address ?? ""} placeholder={ready ? "Busca la dirección del local…" : "Cargando mapa…"} style={inp} />
          <p style={hint}>Es el punto desde donde se mide la distancia. Puedes arrastrar el marcador del local en el mapa para dejarlo exacto.</p>
        </div>
      )}

      {/* Probar una dirección (no se guarda) */}
      <div style={card}>
        <label style={lbl}>Probar una dirección</label>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input ref={testSearchRef} placeholder={ready ? "Escribe la dirección de un cliente…" : "Cargando mapa…"} style={{ ...inp, flex: 1, minWidth: 200 }} />
          {testResult && (
            <>
              <button onClick={blockCurrent} style={{ ...btnGhost, color: "#B91C1C", borderColor: "#FECACA" }} title="No repartir a esta dirección">
                <Ban size={14} /> Bloquear
              </button>
              <button onClick={clearTest} style={btnGhost} title="Quitar el marcador de prueba"><X size={14} /> Quitar</button>
            </>
          )}
        </div>
        {testResult && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 9, background: testResult.available ? "rgba(34,197,94,0.1)" : "rgba(239,68,68,0.08)", border: `1px solid ${testResult.available ? "rgba(34,197,94,0.35)" : "rgba(239,68,68,0.3)"}` }}>
            <MapPin size={14} style={{ flexShrink: 0, color: testResult.available ? VERDE : ROJO }} />
            <span style={{ fontFamily: FB, fontSize: "0.8rem", color: "var(--adm-text2)", lineHeight: 1.4 }}>
              {testResult.available
                ? <><b style={{ color: VERDE }}>Dentro de la zona</b> · ~{testResult.km.toFixed(1)} km · despacho <b>${testResult.fee.toLocaleString("es-CL")}</b></>
                : <><b style={{ color: ROJO }}>Fuera de la zona</b>{testResult.reason ? ` · ${testResult.reason}` : ""}</>}
            </span>
          </div>
        )}
        <p style={hint}>Solo para revisar si una dirección cae dentro de la zona de {nombreActivo} y cuánto pagaría. No se guarda.</p>
      </div>

      {activeBranch && activeConfig && (
        <>
          {/* Direcciones bloqueadas */}
          <div style={card}>
            <label style={lbl}>Direcciones bloqueadas{activeConfig.blockedPoints.length ? ` (${activeConfig.blockedPoints.length})` : ""}</label>
            {activeConfig.blockedPoints.length ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {activeConfig.blockedPoints.map((b, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", borderRadius: 8, background: "rgba(239,68,68,0.05)", border: "1px solid rgba(239,68,68,0.22)" }}>
                    <Ban size={13} style={{ color: ROJO, flexShrink: 0 }} />
                    <span style={{ flex: 1, minWidth: 0, fontFamily: FB, fontSize: "0.78rem", color: "var(--adm-text2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {b.address || `${b.lat.toFixed(5)}, ${b.lng.toFixed(5)}`}
                    </span>
                    <button onClick={() => onChangeConfig({ blockedPoints: activeConfig.blockedPoints.filter((_, j) => j !== i) })} title="Quitar de la lista" aria-label="Quitar de la lista" style={{ background: "none", border: "none", cursor: "pointer", color: "var(--adm-text3)", display: "inline-flex", padding: 2, flexShrink: 0 }}>
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ ...hint, marginTop: 0 }}>Ninguna. Para bloquear una, búscala en «Probar una dirección» y toca Bloquear.</p>
            )}
          </div>

          {/* Tarifas */}
          <div style={card}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10 }}>
              <div>
                <label style={lbl}>Tarifa base</label>
                <input value={activeConfig.basePrice || ""} onChange={(e) => onChangeConfig({ basePrice: Number(e.target.value.replace(/\D/g, "")) || 0 })} inputMode="numeric" placeholder="0" style={inp} />
              </div>
              <div>
                <label style={lbl}>Costo por km</label>
                <input value={activeConfig.pricePerKm || ""} onChange={(e) => onChangeConfig({ pricePerKm: Number(e.target.value.replace(/\D/g, "")) || 0 })} inputMode="numeric" placeholder="0" style={inp} />
              </div>
              <div>
                <label style={lbl}>Redondeo</label>
                <input value={activeConfig.roundingMult || ""} onChange={(e) => onChangeConfig({ roundingMult: Number(e.target.value.replace(/\D/g, "")) || 100 })} inputMode="numeric" placeholder="100" style={inp} />
              </div>
            </div>
            <p style={hint}>Despacho = tarifa base + (km × costo por km), redondeado. Solo dentro de la zona de reparto.</p>
          </div>

          <div>
            <button onClick={onSave} disabled={saving} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "11px 20px", borderRadius: 10, border: "none", background: AMBER, color: "#fff", fontFamily: F, fontSize: "0.84rem", fontWeight: 800, cursor: saving ? "wait" : "pointer", opacity: saving ? 0.6 : 1 }}>
              <Save size={15} /> {saving ? "Guardando…" : multi ? `Guardar ${nombreActivo}` : "Guardar cambios"}
            </button>
            {multi && <p style={hint}>Guarda solo la zona de {nombreActivo}. Las otras sucursales no cambian; para editarlas, elígelas en el menú de arriba del panel.</p>}
          </div>
        </>
      )}
      <style>{`@media (max-width: 520px){ .dpe-hide-sm{display:none} }`}</style>
    </div>
  );

  return fullscreen ? (
    <div style={{ position: "fixed", inset: 0, zIndex: 9999, background: "var(--adm-bg, #f5f5f5)", display: "flex", flexDirection: "column", padding: "12px 16px 16px", overflowY: "auto" }}>
      {inner}
    </div>
  ) : inner;
}

const lbl: React.CSSProperties = {
  fontFamily: FB, fontSize: "0.66rem", fontWeight: 700,
  color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: 0.4,
  display: "block", marginBottom: 6,
};
const hint: React.CSSProperties = { fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "6px 0 0", lineHeight: 1.45 };
const card: React.CSSProperties = { padding: 14, background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 12, display: "flex", flexDirection: "column", gap: 8 };
const inp: React.CSSProperties = {
  width: "100%", padding: "9px 11px", boxSizing: "border-box",
  background: "var(--adm-input, var(--adm-card))",
  border: "1px solid var(--adm-input-border, var(--adm-card-border))",
  borderRadius: 9, color: "var(--adm-text)", fontFamily: FB, fontSize: "0.85rem", outline: "none",
};
const btnGhost: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 5, padding: "8px 12px",
  background: "var(--adm-card)", border: "1px solid var(--adm-card-border)",
  borderRadius: 9, color: "var(--adm-text2)", fontFamily: F, fontSize: "0.76rem", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
};
function tabBtn(active: boolean): React.CSSProperties {
  return {
    display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 12px", borderRadius: 8, cursor: "pointer",
    border: `1px solid ${active ? "#F7DD9A" : "transparent"}`,
    background: active ? "#FFF4D6" : "transparent",
    color: active ? "#A86E00" : "var(--adm-text2)",
    fontFamily: F, fontSize: "0.78rem", fontWeight: 700, whiteSpace: "nowrap",
  };
}

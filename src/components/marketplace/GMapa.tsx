"use client";
// ═══════════════════════════════════════════════════════════
//  Mapa real de Google para el marketplace (/demo).
//  - Usa la key de navegador de las tiendas (la misma que ya se usa para
//    autocompletar direcciones en el checkout). Se carga solo cuando hace falta.
//  - Pines propios en HTML (logo + precio) dibujados con un OverlayView.
//  - Si Google Maps no carga (sin key o key rechazada) avisa con onFail y la
//    página sigue mostrando el mapa dibujado de respaldo.
// ═══════════════════════════════════════════════════════════
import { useEffect, useRef, useState } from "react";
import { loadGoogleMaps } from "@/lib/ecommerce/useGoogleMaps";

// logo: logo o favicon del local. foto: si no tiene logo, la foto de su portada o de un plato
// (nunca una letra). Si ninguna carga, queda el ícono de cubiertos.
export type GPin = { id: string; lat: number; lng: number; logo: string; foto: string; label: string; kind: "on" | "off" | "dot" };
type Pad = { top: number; right: number; bottom: number; left: number };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type G = any;

// Estilo limpio: sin comercios ni transporte (los locales son nuestros pines), tonos cálidos.
const ESTILO = [
  { featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] },
  { featureType: "poi.business", stylers: [{ visibility: "off" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "landscape", elementType: "geometry", stylers: [{ color: "#F5F3EE" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#DCEBD3" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#CFE2EC" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#FFFFFF" }] },
  { featureType: "road.arterial", elementType: "geometry", stylers: [{ color: "#FFFFFF" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#FBE7B5" }] },
  { featureType: "road", elementType: "labels.text.fill", stylers: [{ color: "#8A847E" }] },
];

const CUB = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 3v6a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2V3M7 3v18M20 15V3a4 4 0 0 0-4 4v6a2 2 0 0 0 2 2h2zm0 0v6"/></svg>';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export default function GMapa({
  apiKey, center, pins, sel, onSel, onMapClick, interactive = true, gestos = "greedy", zoomCtl, fitKey, fitIds, pad, onFail, yo, yoKey = 0,
}: {
  apiKey: string;
  center: { lat: number; lng: number };
  pins: GPin[];
  sel?: string | null;
  onSel?: (id: string) => void;
  onMapClick?: () => void;
  interactive?: boolean;
  gestos?: "greedy" | "cooperative"; // cooperative: en celular se mueve con dos dedos y la página sigue bajando con uno
  zoomCtl?: boolean; // botones + / − (en celular se hace zoom con los dedos)
  fitKey: string; // cuando cambia, se reencuadra el mapa
  fitIds?: string[]; // pines que deben quedar a la vista al encuadrar (si no, los más cercanos)
  pad: Pad;
  onFail?: () => void;
  yo?: { lat: number; lng: number; acc: number } | null; // tu ubicación real (GPS): punto azul + círculo de precisión
  yoKey?: number; // cuando cambia, el mapa va a tu ubicación
}) {
  const box = useRef<HTMLDivElement>(null);
  const st = useRef<{ g: G; map: G; ov: G; layer: HTMLDivElement; els: Map<string, { el: HTMLDivElement; sig: string }>; me: HTMLDivElement; yo: HTMLDivElement; circ: G } | null>(null);
  const cb = useRef({ onSel, onMapClick, onFail });
  cb.current = { onSel, onMapClick, onFail };
  const [ready, setReady] = useState(false);
  const [listo, setListo] = useState(false); // ya se pintaron las teselas (para el fundido)

  // 1) Crear el mapa (una vez).
  useEffect(() => {
    let alive = true;
    const w = window as unknown as { google?: G; gm_authFailure?: () => void };
    const prevAuth = w.gm_authFailure;
    // Google llama a esto si la key es rechazada (dominio no permitido, sin facturación…).
    w.gm_authFailure = () => { cb.current.onFail?.(); prevAuth?.(); };
    (async () => {
      try {
        await loadGoogleMaps(apiKey);
        const g = w.google;
        if (g?.maps?.importLibrary) await g.maps.importLibrary("maps");
        if (!alive || !box.current) return;
        const map = new g.maps.Map(box.current, {
          center, zoom: 14, disableDefaultUI: true, zoomControl: interactive && zoomCtl !== false, clickableIcons: false,
          gestureHandling: interactive ? gestos : "none", keyboardShortcuts: interactive, styles: ESTILO, backgroundColor: "#F4F1EA",
        });
        const layer = document.createElement("div");
        layer.className = "glayer";
        const me = document.createElement("div");
        me.className = "gme";
        layer.appendChild(me);
        const yoEl = document.createElement("div");
        yoEl.className = "gyo";
        yoEl.style.display = "none";
        layer.appendChild(yoEl);
        const circ = new g.maps.Circle({ map, clickable: false, strokeColor: "#3B82F6", strokeOpacity: 0.35, strokeWeight: 1, fillColor: "#3B82F6", fillOpacity: 0.12, visible: false });
        class Capa extends g.maps.OverlayView {
          onAdd() { this.getPanes().overlayMouseTarget.appendChild(layer); }
          draw() {
            const pr = this.getProjection();
            if (!pr) return;
            for (const el of Array.from(layer.children) as HTMLElement[]) {
              const p = pr.fromLatLngToDivPixel(new g.maps.LatLng(+(el.dataset.lat || 0), +(el.dataset.lng || 0)));
              if (p) { el.style.left = `${p.x}px`; el.style.top = `${p.y}px`; }
            }
          }
          onRemove() { layer.remove(); }
        }
        const ov = new Capa();
        ov.setMap(map);
        map.addListener("click", () => cb.current.onMapClick?.());
        g.maps.event.addListenerOnce(map, "tilesloaded", () => { if (alive) setListo(true); });
        st.current = { g, map, ov, layer, els: new Map(), me, yo: yoEl, circ };
        setReady(true);
      } catch {
        if (alive) cb.current.onFail?.();
      }
    })();
    return () => {
      alive = false;
      w.gm_authFailure = prevAuth;
      const s = st.current;
      if (s) { s.circ?.setMap(null); s.ov.setMap(null); s.g.maps.event.clearInstanceListeners(s.map); st.current = null; }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey]);

  // 2) Pines: crea, actualiza o quita según cambien.
  useEffect(() => {
    const s = st.current;
    if (!ready || !s) return;
    const vivos = new Set<string>();
    for (const p of pins) {
      vivos.add(p.id);
      const on = sel === p.id;
      const sig = [p.kind, p.label, p.logo, p.foto, on ? 1 : 0, p.lat, p.lng].join("|");
      let it = s.els.get(p.id);
      if (it && it.sig === sig) continue;
      if (!it) {
        const el = document.createElement("div");
        el.setAttribute("role", "button");
        el.addEventListener("click", (e) => { e.stopPropagation(); cb.current.onSel?.(p.id); });
        s.g.maps.OverlayView.preventMapHitsAndGesturesFrom?.(el);
        s.layer.appendChild(el);
        it = { el, sig: "" };
        s.els.set(p.id, it);
      }
      const el = it.el;
      el.className = `gpin ${p.kind}${on ? " sel" : ""}${p.label ? "" : " sl"}`;
      el.dataset.lat = String(p.lat);
      el.dataset.lng = String(p.lng);
      el.setAttribute("aria-label", p.label || "Local");
      const src = p.logo || p.foto;
      el.innerHTML = `<span class="gl${p.logo ? "" : p.foto ? " gf" : " ic"}">${src ? `<img src="${esc(src)}" alt="">` : ""}<i${src ? ' style="display:none"' : ""}>${CUB}</i></span>${p.label ? `<b>${esc(p.label)}</b>` : ""}`;
      const im = el.querySelector("img");
      // Si el logo no carga, la foto; si tampoco, los cubiertos.
      if (im) im.onerror = () => {
        const gl = el.firstElementChild as HTMLElement | null;
        if (p.logo && p.foto && im.getAttribute("src") !== p.foto) { gl?.classList.add("gf"); im.src = p.foto; return; }
        const i = el.querySelector("i") as HTMLElement | null; im.remove(); gl?.classList.remove("gf"); gl?.classList.add("ic"); if (i) i.style.display = "";
      };
      it.sig = sig;
    }
    for (const [id, it] of s.els) if (!vivos.has(id)) { it.el.remove(); s.els.delete(id); }
    s.me.dataset.lat = String(center.lat);
    s.me.dataset.lng = String(center.lng);
    s.ov.draw();
  }, [ready, pins, sel, center]);

  // 2b) Tu ubicación real: punto azul que late + círculo de precisión. Con GPS, se oculta el punto de la dirección elegida
  //     solo si están prácticamente en el mismo lugar.
  useEffect(() => {
    const s = st.current;
    if (!ready || !s) return;
    if (!yo) { s.yo.style.display = "none"; s.circ.setVisible(false); s.me.style.display = ""; return; }
    s.yo.dataset.lat = String(yo.lat);
    s.yo.dataset.lng = String(yo.lng);
    s.yo.style.display = "";
    s.circ.setCenter({ lat: yo.lat, lng: yo.lng });
    s.circ.setRadius(Math.min(Math.max(yo.acc, 15), 2000));
    s.circ.setVisible(true);
    const cerca = Math.abs(yo.lat - center.lat) < 0.0005 && Math.abs(yo.lng - center.lng) < 0.0005;
    s.me.style.display = cerca ? "none" : "";
    s.ov.draw();
  }, [ready, yo, center]);

  // 2c) Ir a tu ubicación (botón del GPS).
  useEffect(() => {
    const s = st.current;
    if (!ready || !s || !yo || !yoKey) return;
    s.map.panTo({ lat: yo.lat, lng: yo.lng });
    if ((s.map.getZoom() || 0) < 15) s.map.setZoom(15);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, yoKey]);

  // 3) Encuadre: tu ubicación + los locales más cercanos (o los indicados).
  useEffect(() => {
    const s = st.current;
    if (!ready || !s) return;
    const g = s.g;
    const b = new g.maps.LatLngBounds();
    b.extend(center);
    const want = fitIds?.length ? pins.filter((p) => fitIds.includes(p.id)) : [...pins].sort((a, z) => (Math.abs(a.lat - center.lat) + Math.abs(a.lng - center.lng)) - (Math.abs(z.lat - center.lat) + Math.abs(z.lng - center.lng))).slice(0, 10);
    for (const p of want) b.extend({ lat: p.lat, lng: p.lng });
    if (!want.length) { s.map.setCenter(center); s.map.setZoom(14); return; }
    s.map.fitBounds(b, pad);
    g.maps.event.addListenerOnce(s.map, "idle", () => { if (s.map.getZoom() > 16) s.map.setZoom(16); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fitKey]);

  // 4) Al elegir un local, el mapa lo trae al centro del área visible.
  useEffect(() => {
    const s = st.current;
    if (!ready || !s || !sel || !interactive) return;
    const p = pins.find((x) => x.id === sel);
    if (!p) return;
    // El centro se corre para que el pin quede en el medio de lo que se ve (sin la lista ni la barra de arriba).
    const pr = s.map.getProjection();
    const k = 2 ** (s.map.getZoom() || 14);
    const dx = (pad.left - pad.right) / 2 / k, dy = (pad.top - pad.bottom) / 2 / k;
    if (pr) { const w = pr.fromLatLngToPoint(new s.g.maps.LatLng(p.lat, p.lng)); s.map.panTo(pr.fromPointToLatLng(new s.g.maps.Point(w.x - dx, w.y - dy))); }
    else s.map.panTo({ lat: p.lat, lng: p.lng });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, sel]);

  // 5) Si el contenedor cambia de tamaño (rotar el celular, abrir la lista), Google lo ajusta solo;
  //    solo hay que redibujar los pines.
  useEffect(() => {
    const s = st.current;
    if (!ready || !s || typeof ResizeObserver === "undefined" || !box.current) return;
    const ro = new ResizeObserver(() => s.ov.draw());
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [ready]);

  return <div className={`gmap${listo ? " on" : ""}`}><div ref={box} style={{ width: "100%", height: "100%" }} /></div>;
}

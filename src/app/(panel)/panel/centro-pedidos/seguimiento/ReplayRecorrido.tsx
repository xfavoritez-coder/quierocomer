"use client";
// Replay del día de un repartidor: rebobina/avanza en el tiempo para ver cómo fue entregando,
// su recorrido GPS (PosDriverLocation), y cuánto tiempo tenía cada pedido (prometido vs real).
// Datos: /api/panel/ecommerce/pos-orders/replay. Reusa Leaflet (window.L) ya cargado por la página.
import { useEffect, useMemo, useRef, useState } from "react";
import { X, Play, Pause, SkipBack, Gauge } from "lucide-react";

type Ping = { lat: number; lng: number; t: number };
type Ord = {
  id: string; customerName: string; addressLine: string; lat: number | null; lng: number | null;
  total: number; paid: boolean; promisedMinutes: number | null;
  createdAt: number; readyAt: number | null; dispatchedAt: number | null; deliveredAt: number | null;
};
type Data = { day: string; driver: { name: string; photo: string | null }; local: { name: string; lat: number; lng: number } | null; orders: Ord[]; pings: Ping[] };

const F = "var(--font-display)", FB = "var(--font-body)";
const hhmm = (t: number) => new Date(t).toLocaleTimeString("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hour12: false });
const clp = (n: number) => "$" + Math.round(n || 0).toLocaleString("es-CL");

// Posición interpolada del repartidor en el instante t a partir de los pings.
function posAt(pings: Ping[], t: number): [number, number] | null {
  if (!pings.length) return null;
  if (t <= pings[0].t) return [pings[0].lat, pings[0].lng];
  const last = pings[pings.length - 1];
  if (t >= last.t) return [last.lat, last.lng];
  let lo = 0, hi = pings.length - 1;
  while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (pings[mid].t <= t) lo = mid; else hi = mid; }
  const a = pings[lo], b = pings[hi], f = (t - a.t) / (b.t - a.t || 1);
  return [a.lat + (b.lat - a.lat) * f, a.lng + (b.lng - a.lng) * f];
}

export default function ReplayRecorrido({ restaurantId, driverId, day, onClose }: {
  restaurantId: string; driverId: string; day: string; onClose: () => void;
}) {
  const [dia, setDia] = useState(day);
  const [data, setData] = useState<Data | null | "err">(null);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const hoyYmd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const mapRef = useRef<any>(null);
  const driverMk = useRef<any>(null);
  const trailMk = useRef<any>(null);
  const destMks = useRef<Record<string, any>>({});
  const listRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [ready, setReady] = useState(false);
  const [leaflet, setLeaflet] = useState(() => typeof window !== "undefined" && !!(window as any).L);

  // Carga Leaflet (CDN) si la página no lo trae (p.ej. desde Repartidores).
  useEffect(() => {
    if ((window as any).L) { setLeaflet(true); return; }
    if (!document.getElementById("leaflet-css")) {
      const css = document.createElement("link"); css.id = "leaflet-css"; css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; document.head.appendChild(css);
    }
    const prev = document.getElementById("leaflet-js") as HTMLScriptElement | null;
    if (prev) { if ((window as any).L) setLeaflet(true); else prev.addEventListener("load", () => setLeaflet(true)); return; }
    const js = document.createElement("script"); js.id = "leaflet-js"; js.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"; js.onload = () => setLeaflet(true); document.body.appendChild(js);
  }, []);

  // Datos (se re-piden al cambiar de día).
  useEffect(() => {
    let vivo = true;
    setData(null); setPlaying(false);
    fetch(`/api/panel/ecommerce/pos-orders/replay?restaurantId=${restaurantId}&driverId=${driverId}&day=${dia}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Data) => { if (vivo) setData(d); })
      .catch(() => vivo && setData("err"));
    return () => { vivo = false; };
  }, [restaurantId, driverId, dia]);

  // Ventana de tiempo [tMin, tMax] y pedidos entregados ordenados por entrega.
  const { tMin, tMax, entregas } = useMemo(() => {
    if (!data || data === "err") return { tMin: 0, tMax: 0, entregas: [] as Ord[] };
    const ts: number[] = [];
    for (const o of data.orders) { ts.push(o.createdAt); if (o.dispatchedAt) ts.push(o.dispatchedAt); if (o.deliveredAt) ts.push(o.deliveredAt); }
    for (const p of data.pings) ts.push(p.t);
    const tMin = ts.length ? Math.min(...ts) : Date.now() - 3600e3;
    const tMax = ts.length ? Math.max(...ts) : Date.now();
    const entregas = data.orders.filter((o) => o.deliveredAt).sort((a, b) => (a.deliveredAt! - b.deliveredAt!));
    return { tMin, tMax: Math.max(tMax, tMin + 1), entregas };
  }, [data]);

  useEffect(() => { setCursor(tMin); }, [tMin]);

  // Trayecto a interpolar = pings GPS + (cuando el GPS se corta) el destino de cada pedido
  // entregado DESPUÉS del último ping, en su hora de entrega. Así el repartidor no queda
  // congelado si la app dejó de mandar ubicación.
  const path = useMemo<Ping[]>(() => {
    if (!data || data === "err") return [];
    const pings = data.pings;
    const lastT = pings.length ? pings[pings.length - 1].t : -Infinity;
    const extra: Ping[] = data.orders
      .filter((o) => o.deliveredAt != null && o.lat != null && o.lng != null && o.deliveredAt > lastT)
      .map((o) => ({ lat: o.lat!, lng: o.lng!, t: o.deliveredAt! }));
    return [...pings, ...extra].sort((a, b) => a.t - b.t);
  }, [data]);

  // Mapa: init cuando hay datos y Leaflet.
  useEffect(() => {
    if (!data || data === "err" || !leaflet) return;
    const L = (window as any).L;
    if (!L) return;
    // Reconstruye el mapa si ya había uno (cambio de día).
    if (mapRef.current) { setReady(false); try { mapRef.current.remove(); } catch { /* noop */ } mapRef.current = null; driverMk.current = null; trailMk.current = null; destMks.current = {}; }
    const map = L.map("replay-map", { zoomControl: true, attributionControl: false });
    mapRef.current = map;
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, maxNativeZoom: 16 }).addTo(map);
    const pts: [number, number][] = [];
    if (data.local) { pts.push([data.local.lat, data.local.lng]); L.marker([data.local.lat, data.local.lng], { icon: L.divIcon({ html: `<div style="width:30px;height:30px;border-radius:9px;background:#111;display:grid;place-items:center;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.4);font-size:15px">🏪</div>`, className: "", iconSize: [30, 30], iconAnchor: [15, 15] }) }).addTo(map).bindTooltip(data.local.name, { direction: "top" }); }
    // Destinos numerados por orden de entrega.
    const seqById: Record<string, number> = {};
    entregas.forEach((o, i) => { seqById[o.id] = i + 1; });
    for (const o of data.orders) {
      if (o.lat == null || o.lng == null) continue;
      pts.push([o.lat, o.lng]);
      const seq = seqById[o.id];
      const mk = L.marker([o.lat, o.lng], { icon: destIcon(L, seq ?? null, false, false) }).addTo(map).bindTooltip(`${o.customerName}${o.addressLine ? ` · ${o.addressLine.split(",")[0]}` : ""}`, { direction: "top" });
      destMks.current[o.id] = mk;
    }
    // Recorrido (polilínea gris completa + una activa que crece). Usa el trayecto combinado.
    if (path.length > 1) {
      const all = path.map((p) => [p.lat, p.lng]) as [number, number][];
      L.polyline(all, { color: "#cbd5e1", weight: 3, opacity: 0.7 }).addTo(map);
      trailMk.current = L.polyline([], { color: "#2563eb", weight: 4, opacity: 0.95 }).addTo(map);
      for (const p of path) pts.push([p.lat, p.lng]);
    }
    if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 15 });
    else map.setView([-33.45, -70.66], 12);
    // En un modal el contenedor puede medir 0 al crear el mapa → recalcular tamaño.
    setTimeout(() => { try { map.invalidateSize(); if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 15 }); } catch { /* noop */ } }, 60);
    setReady(true);
    return () => { try { map.remove(); } catch { /* noop */ } mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, leaflet]);

  // Al mover el cursor: repartidor, recorrido activo y estado de cada entrega.
  useEffect(() => {
    const L = (window as any).L;
    const map = mapRef.current;
    if (!L || !map || !data || data === "err" || !ready) return;
    const pos = posAt(path, cursor);
    if (pos) {
      if (!driverMk.current) driverMk.current = L.marker(pos, { icon: driverIcon(L, data.driver.photo, data.driver.name), zIndexOffset: 1000 }).addTo(map);
      else driverMk.current.setLatLng(pos);
    }
    if (trailMk.current && path.length) {
      const seg = path.filter((p) => p.t <= cursor).map((p) => [p.lat, p.lng]) as [number, number][];
      if (pos && (seg.length === 0 || seg[seg.length - 1][0] !== pos[0])) seg.push(pos);
      trailMk.current.setLatLngs(seg);
    }
    const seqById: Record<string, number> = {};
    entregas.forEach((o, i) => { seqById[o.id] = i + 1; });
    for (const o of data.orders) {
      const mk = destMks.current[o.id];
      if (!mk) continue;
      const delivered = o.deliveredAt != null && o.deliveredAt <= cursor;
      const r = o.deliveredAt ? Math.round((o.deliveredAt - o.createdAt) / 60000) : null;
      const late = r != null && o.promisedMinutes != null && r > o.promisedMinutes;
      mk.setIcon(destIcon(L, seqById[o.id] ?? null, delivered, late));
    }
  }, [cursor, ready, data, entregas, path]);

  // Reproducción: la ventana completa se recorre en ~25s a ×1.
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setCursor((c) => {
        const next = c + ((tMax - tMin) / 250) * speed;
        if (next >= tMax) { setPlaying(false); return tMax; }
        return next;
      });
    }, 100);
    return () => clearInterval(id);
  }, [playing, speed, tMin, tMax]);

  // Progreso de entregas hasta el cursor + última entrega.
  const hechas = entregas.filter((o) => (o.deliveredAt || 0) <= cursor);
  const ultima = hechas[hechas.length - 1];
  const minReal = (o: Ord) => (o.deliveredAt ? Math.round((o.deliveredAt - o.createdAt) / 60000) : null);

  // El panel lateral sigue la última entrega: al cambiar el entregado más reciente, lo centra.
  const lastDeliveredId = ultima?.id ?? null;
  useEffect(() => {
    const cont = listRef.current, el = lastDeliveredId ? rowRefs.current[lastDeliveredId] : null;
    if (!cont || !el) return;
    const cr = cont.getBoundingClientRect(), er = el.getBoundingClientRect();
    const top = cont.scrollTop + (er.top - cr.top) - cont.clientHeight / 2 + er.height / 2;
    cont.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }, [lastDeliveredId]);

  return (
    <div onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(23,22,15,.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ width: "min(1000px, 96vw)", maxHeight: "92vh", background: "var(--adm-card, #fff)", borderRadius: 18, overflow: "hidden", display: "flex", flexDirection: "column", boxShadow: "0 24px 64px rgba(0,0,0,.35)" }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", borderBottom: "1px solid var(--adm-card-border)" }}>
          <span style={{ fontFamily: F, fontSize: "1rem", fontWeight: 800, color: "var(--adm-text)" }}>▶ Recorrido del repartidor</span>
          {data && data !== "err" && <span style={{ fontFamily: FB, fontSize: ".82rem", color: "var(--adm-text3)" }}>· {data.driver.name}</span>}
          <input type="date" value={dia} max={hoyYmd} onChange={(e) => e.target.value && setDia(e.target.value)} title="Elegir día"
            style={{ marginLeft: 8, border: "1px solid var(--adm-card-border)", borderRadius: 8, padding: "5px 8px", background: "transparent", color: "var(--adm-text)", fontFamily: F, fontSize: ".78rem", fontWeight: 700 }} />
          <button onClick={onClose} style={{ marginLeft: "auto", width: 34, height: 34, borderRadius: 9, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", cursor: "pointer", display: "grid", placeItems: "center" }}><X size={17} /></button>
        </div>

        {data === "err" ? (
          <div style={{ padding: 40, textAlign: "center", fontFamily: FB, color: "var(--adm-text3)" }}>No pudimos cargar el recorrido.</div>
        ) : !data ? (
          <div style={{ padding: 40, textAlign: "center", fontFamily: FB, color: "var(--adm-text3)" }}>Cargando…</div>
        ) : (
          <>
            <div style={{ display: "flex", flexWrap: "wrap", minHeight: 0, flex: 1 }}>
              {/* Mapa */}
              <div style={{ flex: "2 1 480px", minWidth: 300, position: "relative" }}>
                <div id="replay-map" style={{ height: "min(56vh, 520px)", minHeight: 320, background: "var(--adm-hover)" }} />
              </div>
              {/* Lista de entregas */}
              <div ref={listRef} style={{ flex: "1 1 260px", minWidth: 240, borderLeft: "1px solid var(--adm-card-border)", overflowY: "auto", maxHeight: "min(56vh, 520px)", padding: "8px 0" }}>
                {entregas.length === 0 && <p style={{ fontFamily: FB, fontSize: ".82rem", color: "var(--adm-text3)", padding: 16, margin: 0 }}>Este repartidor no tiene entregas registradas este día.</p>}
                {entregas.map((o, i) => {
                  const done = (o.deliveredAt || 0) <= cursor;
                  const real = minReal(o);
                  const late = real != null && o.promisedMinutes != null && real > o.promisedMinutes;
                  return (
                    <div key={o.id} ref={(el) => { rowRefs.current[o.id] = el; }} style={{ display: "flex", gap: 10, padding: "8px 14px", opacity: done ? 1 : 0.4, borderLeft: `3px solid ${done ? (late ? COL_LATE : COL_OK) : "transparent"}` }}>
                      <span style={{ flex: "none", width: 22, height: 22, borderRadius: "50%", background: done ? (late ? COL_LATE : COL_OK) : "var(--adm-card-border)", color: "#fff", fontFamily: F, fontWeight: 800, fontSize: 12, display: "grid", placeItems: "center" }}>{i + 1}</span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontFamily: F, fontWeight: 700, fontSize: ".82rem", color: "var(--adm-text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.customerName}</div>
                        <div style={{ fontFamily: FB, fontSize: ".72rem", color: "var(--adm-text3)" }}>
                          {o.deliveredAt ? `Entregó ${hhmm(o.deliveredAt)}` : "—"}
                          {real != null && <> · <b style={{ color: late ? COL_LATE_TX : "#15803d" }}>{real} min</b>{o.promisedMinutes != null ? ` / ${o.promisedMinutes} prom.` : ""}</>}
                        </div>
                        <div style={{ fontFamily: FB, fontSize: ".68rem", color: "var(--adm-text3)" }}>{clp(o.total)} · {o.paid ? "Pagado" : "Por pagar"}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Lectura del instante + controles */}
            <div style={{ borderTop: "1px solid var(--adm-card-border)", padding: "10px 16px 14px" }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
                <span style={{ fontFamily: F, fontWeight: 800, fontSize: "1.1rem", color: "var(--adm-text)", fontVariantNumeric: "tabular-nums" }}>{hhmm(cursor)}</span>
                <span style={{ fontFamily: FB, fontSize: ".8rem", color: "var(--adm-text2)" }}>
                  {hechas.length} de {entregas.length} entregados
                  {ultima && <> · último: <b>{ultima.customerName}</b>{minReal(ultima) != null && ultima.promisedMinutes != null ? ` (${minReal(ultima)} min, prometido ${ultima.promisedMinutes})` : ""}</>}
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <button onClick={() => { setCursor(tMin); setPlaying(false); }} title="Al inicio" style={ctrlBtn}><SkipBack size={16} /></button>
                <button onClick={() => { if (cursor >= tMax) setCursor(tMin); setPlaying((p) => !p); }} title={playing ? "Pausa" : "Reproducir"} style={{ ...ctrlBtn, background: "#2563eb", color: "#fff", border: "none", width: 42, height: 42 }}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
                <input type="range" min={tMin} max={tMax} value={cursor} step={1000} onChange={(e) => { setCursor(Number(e.target.value)); setPlaying(false); }} style={{ flex: 1, accentColor: "#2563eb", cursor: "pointer" }} aria-label="Línea de tiempo" />
                <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: F, fontSize: ".78rem", fontWeight: 700, color: "var(--adm-text2)" }}>
                  <Gauge size={14} />
                  <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} style={{ border: "1px solid var(--adm-card-border)", borderRadius: 8, padding: "4px 6px", background: "transparent", color: "var(--adm-text)", fontFamily: F, fontWeight: 700 }}>
                    {[0.5, 1, 2, 4, 8].map((s) => <option key={s} value={s}>×{s}</option>)}
                  </select>
                </label>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const ctrlBtn: React.CSSProperties = { width: 38, height: 38, borderRadius: 10, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2)", cursor: "pointer", display: "grid", placeItems: "center", flex: "none" };

const COL_OK = "#22c55e", COL_LATE = "#f59e0b", COL_LATE_TX = "#d97706", COL_PEND = "#94a3b8";

function destIcon(L: any, seq: number | null, delivered: boolean, late: boolean) {
  const bg = delivered ? (late ? COL_LATE : COL_OK) : COL_PEND;
  const inner = delivered
    ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.5"><polyline points="20 6 9 17 4 12"/></svg>`
    : `<span style="color:#fff;font-weight:800;font-size:12px;font-family:sans-serif">${seq ?? "·"}</span>`;
  return L.divIcon({ html: `<div style="width:26px;height:26px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${bg};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center"><span style="transform:rotate(45deg);display:flex">${inner}</span></div>`, className: "", iconSize: [26, 26], iconAnchor: [13, 24] });
}

function driverIcon(L: any, photo: string | null, name: string) {
  const inner = photo
    ? `<img src="${photo}" referrerpolicy="no-referrer" style="width:30px;height:30px;border-radius:50%;object-fit:cover"/>`
    : `<span style="color:#fff;font-weight:800;font-size:14px;font-family:sans-serif">${(name || "R").trim().charAt(0).toUpperCase()}</span>`;
  return L.divIcon({ html: `<div style="width:34px;height:34px;border-radius:50%;background:#2563eb;border:3px solid #fff;box-shadow:0 2px 8px rgba(37,99,235,.5);display:flex;align-items:center;justify-content:center;overflow:hidden">${inner}</div>`, className: "", iconSize: [34, 34], iconAnchor: [17, 17] });
}

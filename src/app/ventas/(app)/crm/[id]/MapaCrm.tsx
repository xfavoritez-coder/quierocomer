"use client";
import dynamic from "next/dynamic";

// Leaflet solo existe en el navegador: se carga aparte y únicamente cuando el local tiene ubicación.
const MapaLeaflet = dynamic(() => import("./MapaLeaflet"), {
  ssr: false,
  loading: () => <div style={{ width: "100%", height: "100%", background: "#F5F4F1" }} />,
});

export default function MapaCrm({ lat, lng }: { lat: number; lng: number }) {
  const g = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  return (
    <div style={{ marginTop: 14, display: "grid", gap: 8 }}>
      {/* zIndex 0: las capas de Leaflet quedan bajo los modales y el menú de /ventas */}
      <div style={{ position: "relative", zIndex: 0, height: 220, borderRadius: 14, overflow: "hidden", border: "1px solid var(--line)" }}>
        <MapaLeaflet key={`${lat},${lng}`} lat={lat} lng={lng} />
      </div>
      <a href={g} target="_blank" rel="noreferrer" style={{ fontSize: 13.5, fontWeight: 700, justifySelf: "start", color: "var(--brown)" }}>Abrir en Google Maps ↗</a>
    </div>
  );
}

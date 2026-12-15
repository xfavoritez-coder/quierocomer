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
    <>
      {/* zIndex 0: las capas de Leaflet quedan bajo los modales y el menú de /ventas */}
      <div className="cf-mapa" style={{ position: "relative", zIndex: 0 }}>
        <MapaLeaflet key={`${lat},${lng}`} lat={lat} lng={lng} />
      </div>
      <a className="cf-gmaps" href={g} target="_blank" rel="noreferrer">Abrir en Google Maps ↗</a>
    </>
  );
}

"use client";
// Mapa de la ficha del CRM (Leaflet + OpenStreetMap, sin llave): la ubicación del local con un pin ámbar.
import { MapContainer, TileLayer, Marker } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const pin = L.divIcon({
  className: "",
  html: '<svg width="34" height="44" viewBox="0 0 34 44" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 4px rgba(0,0,0,.28))"><path d="M17 43s15-14.2 15-26A15 15 0 0 0 2 17c0 11.8 15 26 15 26z" fill="#FEAC01" stroke="#fff" stroke-width="2.5"/><circle cx="17" cy="17" r="5.5" fill="#fff"/></svg>',
  iconSize: [34, 44],
  iconAnchor: [17, 42],
});

export default function MapaLeaflet({ lat, lng }: { lat: number; lng: number }) {
  // En pantallas táctiles el mapa no se arrastra con un dedo (así no atrapa el scroll de la página).
  const tactil = typeof window !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 0);
  return (
    <MapContainer center={[lat, lng]} zoom={16} style={{ width: "100%", height: "100%" }} scrollWheelZoom={false} dragging={!tactil} attributionControl>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Marker position={[lat, lng]} icon={pin} interactive={false} />
    </MapContainer>
  );
}

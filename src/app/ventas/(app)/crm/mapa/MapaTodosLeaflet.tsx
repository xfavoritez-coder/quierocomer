"use client";
// Mapa de todos los locales del CRM (Leaflet + OpenStreetMap, sin llave). Un punto por local con el color de su estado;
// al tocarlo se ve el nombre, el estado, la dirección y el enlace a su ficha. Se dibuja en canvas: aguanta miles de puntos.
import { useEffect } from "react";
import { MapContainer, TileLayer, CircleMarker, Popup, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export type PinCrm = { id: string; n: string; e: string; c: string; lat: number; lng: number; d: string };

function Encuadre({ pins }: { pins: PinCrm[] }) {
  const map = useMap();
  useEffect(() => {
    if (!pins.length) return;
    if (pins.length === 1) { map.setView([pins[0].lat, pins[0].lng], 15); return; }
    map.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng] as [number, number])), { padding: [30, 30], maxZoom: 15 });
  }, [map, pins]);
  return null;
}

export default function MapaTodosLeaflet({ pins }: { pins: PinCrm[] }) {
  return (
    <MapContainer center={[-33.44, -70.64]} zoom={11} preferCanvas style={{ width: "100%", height: "100%" }} scrollWheelZoom attributionControl>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <Encuadre pins={pins} />
      {pins.map((p) => (
        <CircleMarker key={p.id} center={[p.lat, p.lng]} radius={8} pathOptions={{ color: "#fff", weight: 2, fillColor: p.c, fillOpacity: 0.95 }}>
          <Popup>
            <div className="crm-pop">
              <b>{p.n}</b>
              <span className="crm-pill" style={{ color: p.c, background: `${p.c}1A` }}>{p.e}</span>
              {p.d ? <small>{p.d}</small> : null}
              <a href={`/ventas/crm/${p.id}?volver=${encodeURIComponent("/ventas/crm/mapa")}`}>Abrir ficha →</a>
            </div>
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}

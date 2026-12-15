"use client";
import dynamic from "next/dynamic";
import type { PinCrm } from "./MapaTodosLeaflet";

// Leaflet solo existe en el navegador: se carga aparte, solo en esta pantalla.
const MapaTodosLeaflet = dynamic(() => import("./MapaTodosLeaflet"), {
  ssr: false,
  loading: () => <div style={{ width: "100%", height: "100%", display: "grid", placeItems: "center", color: "var(--ink-3)", fontSize: 14 }}>Cargando mapa…</div>,
});

export default function MapaTodos({ pins }: { pins: PinCrm[] }) {
  return <div className="crm-mapa"><MapaTodosLeaflet pins={pins} /></div>;
}

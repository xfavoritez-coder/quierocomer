"use client";

import { useState, useEffect, useRef } from "react";
import dynamic from "next/dynamic";
import { MapPin } from "lucide-react";

const FB = "var(--font-body)";

const MapView = dynamic(() => import("@/app/a/components/LocationMapView"), {
  ssr: false,
  loading: () => (
    <div style={{ width: "100%", height: "100%", background: "var(--adm-hover)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--adm-text3)", fontSize: 13 }}>
      Cargando mapa…
    </div>
  ),
});

interface Suggestion {
  place_id: string | number;
  display_name: string;
  lat?: string;
  lon?: string;
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  boxSizing: "border-box",
  background: "var(--adm-card)",
  border: "1px solid var(--adm-card-border)",
  borderRadius: 8,
  color: "var(--adm-text)",
  fontFamily: FB,
  fontSize: "0.88rem",
  outline: "none",
};


export default function AddressPicker({
  address,
  lat,
  lng,
  onChange,
  mapa = true,
  autoFocus,
}: {
  address: string;
  lat: number | null;
  lng: number | null;
  onChange: (address: string, lat: number | null, lng: number | null) => void;
  /** false: sin mapa (modales chicos); igual guarda lat/lng de la dirección elegida. */
  mapa?: boolean;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState(address);
  const [results, setResults] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Guardamos el texto en un ref para que select() lo lea sin stale closure
  const textRef = useRef(text);

  useEffect(() => { setText(address); textRef.current = address; }, [address]);

  const handleChange = (val: string) => {
    setText(val);
    textRef.current = val;
    // Dueño (dic 2026): la ubicación sale de la dirección elegida en la lista (Google), igual que en la
    // tienda online. Si se vuelve a escribir, la ubicación anterior ya no corresponde.
    onChange(val, null, null);

    if (timer.current) clearTimeout(timer.current);
    const q = val.trim();
    if (q.length < 3) { setResults([]); setOpen(false); return; }

    timer.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/geo/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        setResults(Array.isArray(data) ? data : []);
        setOpen(true);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 400);
  };

  const select = async (s: Suggestion) => {
    setOpen(false);
    setResults([]);
    try {
      let la: number | null = null;
      let ln: number | null = null;
      let dir = s.display_name;
      if (s.lat && s.lat !== "0") {
        la = Number(s.lat);
        ln = Number(s.lon);
      } else {
        const res = await fetch(`/api/geo/place?place_id=${encodeURIComponent(String(s.place_id))}`);
        const d = await res.json();
        if (d) { la = Number(d.lat); ln = Number(d.lon); if (d.display_name) dir = d.display_name; }
      }
      // La dirección queda escrita como la entrega Google (calle número, comuna, ciudad), igual que en la tienda online.
      setText(dir);
      textRef.current = dir;
      onChange(dir, la, ln);
    } catch { /* noop */ }
  };

  const handleDrag = async (la: number, ln: number) => {
    onChange(textRef.current, la, ln);
    try {
      const res = await fetch(`/api/geo/reverse?lat=${la}&lng=${ln}`);
      const d = await res.json();
      if (d?.display_name) {
        setText(d.display_name);
        textRef.current = d.display_name;
        onChange(d.display_name, la, ln);
      }
    } catch { /* mantiene coords */ }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ position: "relative" }}>
        <input
          value={text}
          onChange={(e) => handleChange(e.target.value)}
          onFocus={() => results.length && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Ej: Avenida Providencia 2550, Providencia"
          autoFocus={autoFocus}
          style={inputStyle}
          autoComplete="off"
        />
        {loading && (
          <span style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", fontSize: 11, color: "var(--adm-text3)" }}>
            Buscando…
          </span>
        )}
        {open && results.length > 0 && (
          <div style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 1500, background: "var(--adm-card)", border: "1px solid var(--adm-card-border)", borderRadius: 8, overflow: "hidden", boxShadow: "0 8px 24px rgba(0,0,0,0.35)" }}>
            {results.map((s) => (
              <button
                key={s.place_id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => select(s)}
                style={{ display: "flex", alignItems: "flex-start", gap: 8, width: "100%", textAlign: "left", padding: "10px 12px", background: "transparent", border: "none", borderBottom: "1px solid var(--adm-card-border)", cursor: "pointer", color: "var(--adm-text)", fontFamily: FB, fontSize: "0.82rem" }}
              >
                <MapPin size={14} color="var(--adm-text3)" style={{ marginTop: 2, flexShrink: 0 }} />
                <span>{s.display_name}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {lat != null && lng != null ? (mapa ? (
        <>
          <div style={{ position: "relative", zIndex: 0, height: 200, borderRadius: 10, overflow: "hidden", border: "1px solid var(--adm-card-border)" }}>
            <MapView lat={lat} lng={lng} onDragEnd={handleDrag} />
          </div>
          <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: 0 }}>
            Arrastra el pin para ajustar la ubicación exacta.
          </p>
        </>
      ) : (
        <p style={{ fontFamily: FB, fontSize: "0.74rem", color: "#15803D", margin: 0, display: "flex", alignItems: "center", gap: 5 }}>
          <MapPin size={13} /> Ubicación encontrada en el mapa.
        </p>
      )) : (
        <p style={{ fontFamily: FB, fontSize: "0.74rem", color: text.trim() ? "#A86E00" : "var(--adm-text3)", margin: 0 }}>
          {text.trim() ? "Elige tu dirección de la lista para ubicarla en el mapa." : "Escribe la dirección y elígela de la lista."}
        </p>
      )}
    </div>
  );
}

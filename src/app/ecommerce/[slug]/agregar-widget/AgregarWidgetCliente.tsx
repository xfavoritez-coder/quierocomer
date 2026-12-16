"use client";
import { useEffect, useState } from "react";

type Plat = "android-app" | "ios-app" | "android-web" | "ios-web" | "otro";

function detectar(): Plat {
  if (typeof navigator === "undefined") return "otro";
  const ua = navigator.userAgent || "";
  const esAndroid = /Android/i.test(ua);
  const esIOS = /iPhone|iPad|iPod/i.test(ua);
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  let enApp = false;
  try { enApp = !!cap && (typeof cap.isNativePlatform === "function" ? cap.isNativePlatform() : true); } catch { enApp = !!cap; }
  if (esAndroid) return enApp ? "android-app" : "android-web";
  if (esIOS) return enApp ? "ios-app" : "ios-web";
  return "otro";
}

const PASOS_IOS = [
  "Mantén presionada una zona vacía de la pantalla de inicio hasta que los íconos tiemblen.",
  "Toca el botón + (arriba a la izquierda).",
  "Busca «Hand Roll» en la lista de widgets.",
  "Elige el tamaño que prefieras y toca «Agregar widget».",
  "Ubícalo donde quieras y listo. 🎉",
];
const PASOS_ANDROID = [
  "Mantén presionada una zona vacía de la pantalla de inicio.",
  "Toca «Widgets».",
  "Busca «Hand Roll» en la lista.",
  "Mantén presionado el widget y arrástralo a tu pantalla. 🎉",
];

export default function AgregarWidgetCliente({ nombre, logo }: { nombre: string; logo: string | null }) {
  const [plat, setPlat] = useState<Plat>("otro");
  const [lanzado, setLanzado] = useState(false);
  useEffect(() => { setPlat(detectar()); }, []);

  const card: React.CSSProperties = { background: "#1b1b1b", border: "1px solid #2b2b2b", borderRadius: 18, padding: 22, color: "#fff", maxWidth: 440, margin: "0 auto", fontFamily: "system-ui, -apple-system, sans-serif" };
  const h1: React.CSSProperties = { fontSize: "1.35rem", fontWeight: 800, margin: "14px 0 4px", textAlign: "center" };
  const sub: React.CSSProperties = { fontSize: "0.9rem", color: "#b9b9b9", textAlign: "center", margin: 0, lineHeight: 1.5 };
  const paso: React.CSSProperties = { display: "flex", gap: 10, alignItems: "flex-start", fontSize: "0.92rem", lineHeight: 1.45, color: "#eaeaea" };
  const num: React.CSSProperties = { flexShrink: 0, width: 24, height: 24, borderRadius: 999, background: "#E50914", color: "#fff", fontWeight: 800, fontSize: "0.8rem", display: "flex", alignItems: "center", justifyContent: "center" };
  const btn: React.CSSProperties = { display: "block", width: "100%", boxSizing: "border-box", padding: "14px", borderRadius: 12, border: "none", background: "#E50914", color: "#fff", fontWeight: 800, fontSize: "1rem", cursor: "pointer", marginTop: 8 };

  const listaPasos = (pasos: string[]) => (
    <div style={{ display: "grid", gap: 12, marginTop: 18 }}>
      {pasos.map((p, i) => (
        <div key={i} style={paso}><span style={num}>{i + 1}</span><span>{p}</span></div>
      ))}
    </div>
  );

  return (
    <div style={{ minHeight: "100dvh", background: "#121212", display: "flex", alignItems: "center", padding: "28px 16px" }}>
      <div style={card}>
        <div style={{ display: "flex", justifyContent: "center" }}>
          {logo
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={logo} alt={nombre} style={{ width: 64, height: 64, borderRadius: 16, objectFit: "cover" }} />
            : <div style={{ width: 64, height: 64, borderRadius: 16, background: "#2b2b2b" }} />}
        </div>
        <h1 style={h1}>Agrega el widget de {nombre}</h1>
        <p style={sub}>Ten las ofertas del día y tu pedido en curso siempre a la vista, en tu pantalla de inicio.</p>

        {plat === "android-app" && (
          <>
            <button style={btn} onClick={() => { setLanzado(true); window.location.href = "handroll://add-widget"; }}>
              Agregar a mi pantalla
            </button>
            {lanzado && (
              <p style={{ ...sub, marginTop: 12 }}>
                Si no apareció el cuadro para agregarlo, tu teléfono no lo permite automáticamente. Hazlo así:
              </p>
            )}
            {lanzado && listaPasos(PASOS_ANDROID)}
          </>
        )}

        {plat === "ios-app" && listaPasos(PASOS_IOS)}

        {plat === "ios-web" && (
          <>
            <p style={{ ...sub, marginTop: 16 }}>El widget es parte de la app. Primero abre esta página desde la app de {nombre} y vuelve aquí; luego sigue estos pasos:</p>
            {listaPasos(PASOS_IOS)}
          </>
        )}

        {plat === "android-web" && (
          <>
            <p style={{ ...sub, marginTop: 16 }}>El widget es parte de la app. Ábrela y entra a esta pantalla desde ahí; luego sigue estos pasos:</p>
            {listaPasos(PASOS_ANDROID)}
          </>
        )}

        {plat === "otro" && (
          <p style={{ ...sub, marginTop: 16 }}>Abre la app de {nombre} en tu teléfono para agregar el widget a tu pantalla de inicio.</p>
        )}
      </div>
    </div>
  );
}

"use client";
// «Términos y condiciones» en el panel: el punto oficial donde cada dueño los acepta (dueño, dic 2026).
// Sale una sola vez por versión, encima de todo, y no se puede cerrar sin aceptar (es un clic). El servidor decide
// a quién mostrarlo: solo al dueño con su propia sesión (no al equipo, demos ni al superadmin mirando la cuenta).
import { useEffect, useState } from "react";
import { TERMINOS_VERSION } from "@/lib/legal/terminos";

const PUNTOS = [
  "Tú eres el vendedor frente a tus clientes: defines tus productos, precios y despacho, y emites tus boletas.",
  "Los planes son mensuales, sin permanencia: puedes dar de baja un módulo cuando quieras desde Mi suscripción.",
  "Los datos de tus clientes son tuyos: no los vendemos ni los usamos para otros locales.",
  "Si cambiamos algo de fondo, te lo avisaremos y te pediremos aceptarlo de nuevo.",
];

export default function AceptarTerminos({ local }: { local?: string | null }) {
  const [mostrar, setMostrar] = useState(false);
  const [marcado, setMarcado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let vivo = true;
    fetch("/api/panel/terminos", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo && d?.mostrar) setMostrar(true); })
      .catch(() => {});
    return () => { vivo = false; };
  }, []);

  if (!mostrar) return null;

  const aceptar = async () => {
    if (!marcado || enviando) return;
    setEnviando(true); setError("");
    const r = await fetch("/api/panel/terminos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: TERMINOS_VERSION }) }).catch(() => null);
    const d = r ? await r.json().catch(() => null) : null;
    setEnviando(false);
    if (d?.ok) setMostrar(false);
    else setError(d?.error || "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo.");
  };

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="qc-terminos-t" style={{ position: "fixed", inset: 0, zIndex: 10050, background: "rgba(41,37,36,.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, fontFamily: "var(--font-body, Inter, system-ui, sans-serif)" }}>
      <div style={{ width: "100%", maxWidth: 480, maxHeight: "calc(100dvh - 32px)", overflowY: "auto", background: "#fff", borderRadius: 20, boxShadow: "0 24px 60px rgba(0,0,0,.18)", padding: "26px 24px 22px", color: "#44403C" }}>
        <p style={{ fontSize: 12, fontWeight: 600, letterSpacing: ".06em", textTransform: "uppercase", color: "#A86E00", margin: 0 }}>Antes de seguir</p>
        <h2 id="qc-terminos-t" style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-.02em", color: "#292524", margin: "6px 0 0", lineHeight: 1.25 }}>Términos y condiciones de QuieroComer</h2>
        <p style={{ fontSize: 14.5, lineHeight: 1.55, margin: "10px 0 0", color: "#57534E" }}>
          Para usar tu panel{local ? <> de <b style={{ color: "#292524" }}>{local}</b></> : null} necesitamos que los aceptes una vez. Lo más importante, en simple:
        </p>
        <ul style={{ margin: "14px 0 0", padding: 0, listStyle: "none", display: "grid", gap: 10 }}>
          {PUNTOS.map((t) => (
            <li key={t} style={{ display: "flex", gap: 10, fontSize: 14, lineHeight: 1.5 }}>
              <span aria-hidden style={{ flexShrink: 0, width: 6, height: 6, borderRadius: 3, background: "#FEAC01", marginTop: 8 }} />
              <span>{t}</span>
            </li>
          ))}
        </ul>
        <p style={{ fontSize: 14, margin: "14px 0 0" }}>
          <a href="/terminos" target="_blank" rel="noopener" style={{ color: "#A86E00", fontWeight: 600, textDecoration: "none" }}>Leer los términos completos</a>
          <span style={{ color: "#A8A29E" }}> · </span>
          <a href="/privacidad" target="_blank" rel="noopener" style={{ color: "#A86E00", fontWeight: 600, textDecoration: "none" }}>Política de privacidad</a>
        </p>
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 18, padding: "12px 14px", border: `1px solid ${marcado ? "#F7DD9A" : "#E7E5E4"}`, background: marcado ? "#FFF9EA" : "#FAFAF9", borderRadius: 12, cursor: "pointer", fontSize: 14, lineHeight: 1.45 }}>
          <input type="checkbox" checked={marcado} onChange={(e) => setMarcado(e.target.checked)} style={{ width: 18, height: 18, marginTop: 1, accentColor: "#FEAC01", flexShrink: 0 }} />
          <span>Leí y acepto los Términos y condiciones y la Política de privacidad a nombre de mi local.</span>
        </label>
        {error && <p style={{ fontSize: 13, color: "#B91C1C", margin: "10px 0 0" }}>{error}</p>}
        <button type="button" onClick={aceptar} disabled={!marcado || enviando} style={{ marginTop: 16, width: "100%", border: 0, borderRadius: 12, padding: "13px 16px", fontSize: 15, fontWeight: 700, color: "#fff", background: "#FEAC01", opacity: !marcado || enviando ? 0.45 : 1, cursor: !marcado || enviando ? "default" : "pointer" }}>
          {enviando ? "Guardando…" : "Aceptar y continuar"}
        </button>
      </div>
    </div>
  );
}

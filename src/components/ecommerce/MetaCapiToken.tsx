"use client";
// Token de la API de conversiones de Meta (dic 2026), dentro de Tienda online › Configuración › Web › Meta Pixel.
// El token se guarda cifrado y nunca se vuelve a mostrar. API: /api/panel/ecommerce/meta-capi.
import { useEffect, useState } from "react";
import { toast } from "sonner";

const FB = "var(--font-body, Inter, system-ui, sans-serif)";
type Estado = { pixel: string | null; propio: boolean; deMarca: boolean };

export default function MetaCapiToken({ restaurantId }: { restaurantId: string }) {
  const [st, setSt] = useState<Estado | null>(null);
  const [token, setToken] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [ayuda, setAyuda] = useState(false);
  const cargar = () => fetch(`/api/panel/ecommerce/meta-capi?restaurantId=${restaurantId}`).then((r) => (r.ok ? r.json() : null)).then((d) => d && setSt(d)).catch(() => {});
  useEffect(() => { cargar(); }, [restaurantId]); // eslint-disable-line react-hooks/exhaustive-deps

  const guardar = async (t: string) => {
    setGuardando(true);
    try {
      const r = await fetch("/api/panel/ecommerce/meta-capi", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, token: t }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "No se pudo guardar");
      toast.success(t ? "Token guardado y comprobado con Meta" : "Token quitado");
      setToken(""); cargar();
    } catch (e) { toast.error((e as Error).message); }
    finally { setGuardando(false); }
  };

  const ok = st?.propio || st?.deMarca;
  return (
    <div style={{ borderTop: "1px solid var(--adm-card-border)", paddingTop: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <label style={{ fontFamily: FB, fontSize: "0.72rem", fontWeight: 700, color: "var(--adm-text3)" }}>Token de la API de conversiones</label>
        {st && <span style={{ fontFamily: FB, fontSize: "0.7rem", fontWeight: 700, padding: "3px 9px", borderRadius: 99, background: ok ? "#DCFCE7" : "#FFF6DD", color: ok ? "#15803D" : "#8A5A00" }}>
          {st.propio ? "Conectado" : st.deMarca ? "Conectado con el de tu marca" : "Sin conectar"}</span>}
      </div>

      <div style={{ marginTop: 10, background: "#FFFBF0", border: "1px solid #FDE7B0", borderRadius: 10, padding: "12px 14px", fontFamily: FB, fontSize: "0.78rem", color: "var(--adm-text2, #57534E)", lineHeight: 1.55 }}>
        <b style={{ color: "var(--adm-text)" }}>¿Por qué conviene?</b> Con solo el Pixel, la compra la avisa el navegador del cliente, y en iPhone, Safari o con bloqueadores de anuncios muchas veces no llega a Meta.
        Con este token, <b>cada compra se envía también desde nuestro servidor</b>: Meta ve más ventas, atribuye mejor tus campañas y optimiza para conseguir compras (no solo clics). Si llegan por los dos lados, Meta la cuenta una sola vez.
        {st?.deMarca && !st.propio && <><br /><br />Esta sucursal ya usa el token de otra sucursal de tu marca: no necesitas ponerlo aquí.</>}
        <div style={{ marginTop: 8 }}>
          <button type="button" onClick={() => setAyuda(!ayuda)} style={{ all: "unset", cursor: "pointer", fontWeight: 700, color: "#8A5A00", textDecoration: "underline", textUnderlineOffset: 3 }}>{ayuda ? "Ocultar cómo obtenerlo" : "¿Cómo obtengo el token?"}</button>
        </div>
        {ayuda && (
          <ol style={{ margin: "8px 0 0", paddingLeft: 18 }}>
            <li>Entra a <b>business.facebook.com</b> › <b>Administrador de eventos</b>.</li>
            <li>Elige tu Pixel{st?.pixel ? <> (<b style={{ fontFamily: "monospace" }}>{st.pixel}</b>)</> : null} en la lista de la izquierda.</li>
            <li>Ve a la pestaña <b>Configuración</b> y baja hasta <b>API de conversiones</b>.</li>
            <li>Toca <b>Generar token de acceso</b> (dentro de «Configurar la integración directa»).</li>
            <li>Copia el token completo (es largo, empieza con letras como «EAA…») y pégalo aquí abajo.</li>
          </ol>
        )}
      </div>

      <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        <input type="password" value={token} onChange={(e) => setToken(e.target.value.trim())}
          placeholder={st?.propio ? "Token guardado · pega uno nuevo para cambiarlo" : "Pega aquí el token (EAA…)"}
          autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false}
          style={{ flex: "1 1 260px", minWidth: 0, padding: "10px 12px", background: "var(--adm-input, var(--adm-card))", border: "1px solid var(--adm-input-border, var(--adm-card-border))", borderRadius: 8, color: "var(--adm-text)", fontFamily: "monospace", fontSize: "0.86rem", outline: "none", boxSizing: "border-box" }} />
        <button type="button" disabled={!token || guardando} onClick={() => guardar(token)}
          style={{ padding: "10px 16px", borderRadius: 8, border: 0, background: "#FEAC01", color: "#fff", fontFamily: FB, fontWeight: 700, fontSize: "0.82rem", cursor: token && !guardando ? "pointer" : "default", opacity: token && !guardando ? 1 : 0.55 }}>
          {guardando ? "Comprobando…" : "Guardar token"}</button>
        {st?.propio && <button type="button" disabled={guardando} onClick={() => guardar("")}
          style={{ padding: "10px 14px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text2, #57534E)", fontFamily: FB, fontWeight: 600, fontSize: "0.82rem", cursor: "pointer" }}>Quitar</button>}
      </div>
      <p style={{ fontFamily: FB, fontSize: "0.72rem", color: "var(--adm-text3)", margin: "8px 0 0", lineHeight: 1.5 }}>
        Lo comprobamos con Meta antes de guardarlo. Se guarda cifrado y no se vuelve a mostrar. Si tienes varias sucursales con la misma web, basta con ponerlo en una.
      </p>
    </div>
  );
}

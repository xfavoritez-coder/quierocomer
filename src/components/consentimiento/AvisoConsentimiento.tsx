"use client";
// Aviso de privacidad + casilla de marketing separada (004 «Cliente único» › Privacidad).
// Va justo antes del botón de enviar en: cumpleaños del menú digital, checkout de la tienda, registro de loyalty
// y pedido por WhatsApp. Hereda el color del texto de cada pantalla para no cambiar su diseño.
// El aviso se acepta al enviar; la casilla de marketing parte desmarcada y es opcional.
import { textoMarketing, textoPrivacidad, type CanalConsentimiento, type Idioma } from "@/lib/consentimiento";

export default function AvisoConsentimiento({ local, canal, lang = "es", marketing, onMarketing, accent, align = "left", style }: {
  local?: string | null; canal: CanalConsentimiento; lang?: Idioma; marketing: boolean; onMarketing: (v: boolean) => void;
  accent?: string; align?: "left" | "center"; style?: React.CSSProperties;
}) {
  return (
    <div style={{ fontSize: 12, lineHeight: 1.45, color: "inherit", textAlign: align, ...style }}>
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", cursor: "pointer", textAlign: "left" }}>
        <input
          type="checkbox" checked={marketing} onChange={(e) => onMarketing(e.target.checked)}
          style={{ width: 16, height: 16, margin: "1px 0 0", flex: "none", accentColor: accent || undefined, cursor: "pointer" }}
        />
        <span style={{ opacity: 0.85 }}>{textoMarketing(local, lang)}</span>
      </label>
      <p style={{ margin: "8px 0 0", opacity: 0.6 }}>{textoPrivacidad(local, canal, lang)}</p>
    </div>
  );
}

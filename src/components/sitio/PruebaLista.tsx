"use client";
// «Revisa tu correo»: página de éxito después de registrarse a la prueba de 7 días (/prueba-lista).
// Lee lo que dejó el formulario (sessionStorage qc_prueba_ok) y manda una sola vez los eventos de registro:
//   Meta: CompleteRegistration y Purchase en $0, con el mismo event_id que manda el servidor (Conversions API),
//         así Meta los junta y cuenta uno solo. Google: sign_up.
// El PageView de esta página lo manda el píxel global (src/components/MetaPixel.tsx), así que también sirve
// como conversión por URL en Meta.
import { useEffect, useState } from "react";
import { WHATSAPP_URL } from "./datos";

type Dato = { local: string; email: string; evento: string | null };
const FRASE: Record<string, string> = {
  a: "Todo tu restaurante, en un solo lugar.",
  b: "De dueño a dueño: bienvenido.",
  c: "Ya diste el primer paso. El resto es simple.",
};

function correoWeb(email: string): [string, string] | null {
  const d = email.split("@")[1]?.toLowerCase() || "";
  if (d === "gmail.com" || d === "googlemail.com") return ["Abrir Gmail", "https://mail.google.com/mail/u/0/#inbox"];
  if (/^(outlook|hotmail|live|msn)\./.test(d)) return ["Abrir Outlook", "https://outlook.live.com/mail/0/inbox"];
  if (d.startsWith("yahoo.")) return ["Abrir Yahoo Mail", "https://mail.yahoo.com"];
  if (d === "icloud.com" || d === "me.com") return ["Abrir iCloud Mail", "https://www.icloud.com/mail"];
  return null;
}

declare global { interface Window { fbq?: (...a: unknown[]) => void; gtag?: (...a: unknown[]) => void } }

export default function PruebaLista() {
  const [d, setD] = useState<Dato | null>(null);
  const [v, setV] = useState("a");
  useEffect(() => {
    let x: Dato | null = null;
    try { x = JSON.parse(sessionStorage.getItem("qc_prueba_ok") || "null"); } catch { /* noop */ }
    setD(x);
    setV(document.cookie.match(/(?:^|; )qc_lp=([abc])/)?.[1] || "a");
    if (!x) return;
    const clave = `qc_prueba_px:${x.evento || x.email}`;
    try { if (sessionStorage.getItem(clave)) return; sessionStorage.setItem(clave, "1"); } catch { /* noop */ }
    const ev = x.evento;
    // El píxel se carga al abrir la página; se espera un momento a que exista fbq.
    let n = 0;
    const t = setInterval(() => {
      if (!window.fbq && n++ < 20) return;
      clearInterval(t);
      try {
        window.fbq?.("track", "CompleteRegistration", { content_name: "Prueba 7 días (landing)", currency: "CLP", value: 49900 }, ...(ev ? [{ eventID: `${ev}_reg` }] : []));
        // Purchase en $0 (dueño, dic 2026): queda el evento, pero no suma como venta.
        window.fbq?.("track", "Purchase", { content_name: "Prueba 7 días (landing)", currency: "CLP", value: 0 }, ...(ev ? [{ eventID: `${ev}_pur` }] : []));
        window.gtag?.("event", "sign_up", { method: "landing" });
      } catch { /* noop */ }
    }, 150);
    return () => clearInterval(t);
  }, []);

  const web = d ? correoWeb(d.email) : null;
  return (
    <section className="pl-pag">
      <div className="pl-in">
        <div className="pl-ok" aria-hidden="true">
          <i /><i />
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7l9 6 9-6" /><rect x="3" y="5" width="18" height="14" rx="2.5" /></svg>
        </div>
        <span className="pl-ey">{d?.local ? `Tu panel de ${d.local} está listo` : "Tu panel está listo"}</span>
        <h1 className="pl-h">Revisa tu correo.</h1>
        <p className="pl-l">Estás a un paso de conectar todo tu local.{d?.email ? <> Te enviamos tu usuario y contraseña a <b>{d.email}</b>.</> : " Te enviamos tu usuario y contraseña."}</p>
        {web && <a className="btn lg pl-btn" href={web[1]} target="_blank" rel="noopener">{web[0]}</a>}
        <ol className="pl-pasos">
          <li className="hecho"><span>✓</span><b>Cuenta creada</b></li>
          <li className="on"><span>2</span><b>Abre el correo y entra</b></li>
          <li><span>3</span><b>Tu local, conectado</b></li>
        </ol>
        <p className="pl-fr">{FRASE[v] || FRASE.a}</p>
        <p className="pl-sm">¿No te llegó en un par de minutos? Revisa spam o promociones, o <a href={WHATSAPP_URL} target="_blank" rel="noopener">escríbenos por WhatsApp</a>.</p>
      </div>
    </section>
  );
}

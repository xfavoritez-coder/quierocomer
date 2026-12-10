"use client";
// Modal «Prueba 7 días gratis». Se abre con cualquier elemento [data-trial] y tiene su propia URL (#prueba-gratis).
// Envía a /api/activar/registrar (origen landing): crea el local con la carta de ejemplo y manda el correo con
// usuario, contraseña y el botón para entrar. El 409 «existe» lleva a /entrar.
import { useEffect, useRef, useState } from "react";

const HASH = "#prueba-gratis";
type Hecho = { local: string; email: string };

declare global {
  interface Window { fbq?: (...a: unknown[]) => void; gtag?: (...a: unknown[]) => void }
}

export default function ModalPrueba() {
  const [abierto, setAbierto] = useState(false);
  const [hecho, setHecho] = useState<Hecho | null>(null);
  const [error, setError] = useState<React.ReactNode>(null);
  const [enviando, setEnviando] = useState(false);
  const primero = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const sync = () => setAbierto(location.hash === HASH);
    const click = (e: MouseEvent) => {
      const t = (e.target as Element | null)?.closest?.("[data-trial]");
      if (!t) return;
      e.preventDefault();
      if (location.hash === HASH) setAbierto(true);
      else location.hash = HASH.slice(1);
    };
    sync();
    addEventListener("hashchange", sync);
    document.addEventListener("click", click);
    return () => { removeEventListener("hashchange", sync); document.removeEventListener("click", click); };
  }, []);

  useEffect(() => {
    if (!abierto) return;
    setHecho(null); setError(null);
    const t = setTimeout(() => { try { primero.current?.focus({ preventScroll: true }); } catch { /* noop */ } }, 60);
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") cerrar(); };
    addEventListener("keydown", k);
    document.documentElement.style.overflow = "hidden";
    return () => { clearTimeout(t); removeEventListener("keydown", k); document.documentElement.style.overflow = ""; };
  }, [abierto]);

  function cerrar() {
    setAbierto(false);
    if (location.hash === HASH) history.replaceState(null, "", location.pathname + location.search);
  }

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (enviando) return;
    const f = new FormData(e.currentTarget);
    const local = String(f.get("local") || "").trim(), nombre = String(f.get("nombre") || "").trim(), email = String(f.get("email") || "").trim();
    let tel = String(f.get("tel") || "").replace(/\D/g, "");
    if (tel.length === 11 && tel.startsWith("56")) tel = tel.slice(2);
    const m = !local ? "Escribe el nombre de tu local." : !nombre ? "Escribe tu nombre." : !/^9\d{8}$/.test(tel) ? "Revisa tu celular: son 9 dígitos y empieza con 9." : !/^\S+@\S+\.\S+$/.test(email) ? "Revisa tu correo." : "";
    setError(m || null);
    if (m) return;
    setEnviando(true);
    try {
      const r = await fetch("/api/activar/registrar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ localName: local, ownerName: nombre, email, whatsapp: tel, origen: "landing" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        setError(d.existe ? <>Ese correo ya tiene una cuenta. <a href="/entrar">Entra a tu panel</a>.</> : d.error || "No pudimos crear tu panel. Intenta de nuevo.");
        return;
      }
      try {
        // Mismo event_id que manda el servidor (Conversions API): Meta los junta y cuenta uno solo.
        const ev = typeof d.evento === "string" ? d.evento : null;
        window.fbq?.("track", "CompleteRegistration", { content_name: "Prueba 7 días (landing)", currency: "CLP", value: 49900 }, ...(ev ? [{ eventID: `${ev}_reg` }] : []));
        // Purchase en $0 (dueño, dic 2026): queda el evento, pero no suma como venta (no paga nada al registrarse).
        window.fbq?.("track", "Purchase", { content_name: "Prueba 7 días (landing)", currency: "CLP", value: 0 }, ...(ev ? [{ eventID: `${ev}_pur` }] : []));
        window.gtag?.("event", "sign_up", { method: "landing" });
      } catch { /* noop */ }
      setHecho({ local: d.localName || local, email: d.email || email });
    } catch {
      setError("Sin conexión. Revisa tu internet e intenta de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

  if (!abierto) return null;
  return (
    <div className="mdl on" role="dialog" aria-modal="true" aria-labelledby="m-t">
      <div className="bk" onClick={cerrar} />
      <div className="mbox">
        <button className="mx2" onClick={cerrar} aria-label="Cerrar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        {!hecho ? (
          <form onSubmit={enviar} noValidate>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <div className="mtop"><img src="/lp/logo.png" alt="" width={34} height={34} /><span className="badge">7 días gratis</span></div>
            <h2 id="m-t">Prueba QuieroComer con tu local</h2>
            <p className="sub">Déjanos tus datos y te abrimos tu panel con todo activado.</p>
            <label className="fld"><span>Nombre del local</span><input ref={primero} name="local" autoComplete="organization" placeholder="Ej: Alleria" /></label>
            <label className="fld"><span>Tu nombre</span><input name="nombre" autoComplete="name" placeholder="Nombre y apellido" /></label>
            <label className="fld"><span>Celular</span><div className="tel"><em><svg className="flag" viewBox="0 0 30 20" aria-label="Chile" role="img"><rect width="30" height="20" fill="#fff" /><rect y="10" width="30" height="10" fill="#D52B1E" /><rect width="10" height="10" fill="#0039A6" /><path d="M5 2.2l.9 2.8h2.9L6.5 6.7l.9 2.8L5 7.8 2.6 9.5l.9-2.8L1.2 5h2.9z" fill="#fff" /></svg>+56</em><input name="tel" inputMode="tel" autoComplete="tel-national" placeholder="9 1234 5678" /></div></label>
            <label className="fld"><span>Correo</span><input name="email" type="email" autoComplete="email" placeholder="tu@correo.cl" /></label>
            {error && <div className="err" role="alert">{error}</div>}
            <button className="btn full" disabled={enviando}>{enviando ? "Creando tu panel…" : "Empezar mi prueba gratis"}</button>
            <ul className="perks"><li>Sin tarjeta</li><li>Sin permanencia</li><li>Todo activado</li></ul>
            <p className="legal">Al continuar aceptas los términos y la política de privacidad.</p>
          </form>
        ) : (
          <div className="done">
            <div className="ok"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></div>
            <h2>Revisa tu correo</h2>
            <p className="sub">Te enviamos el acceso al panel de <b>{hecho.local}</b> a <b className="d-mail">{hecho.email}</b>. Ahí están tu usuario, tu contraseña y el botón para entrar.</p>
            <p className="hint">¿No te llegó? Revisa la carpeta de spam o promociones.</p>
            <button className="btn full" onClick={cerrar}>Entendido</button>
          </div>
        )}
      </div>
    </div>
  );
}

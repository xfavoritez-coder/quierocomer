"use client";
// Contacto del marketplace (/demo/contacto, dueño dic 2026). Formulario simple: motivo, nombre, correo, teléfono
// (opcional) y mensaje. Llega por correo al dueño (api/public/contacto). Turnstile solo aparece si Cloudflare duda.
import { useEffect, useRef, useState } from "react";
import { MOTIVOS_CONTACTO } from "@/lib/marketplace/contacto";

const TURNSTILE_SITE_KEY = "0x4AAAAAADSgtS72cIgDXl7r";

const PISTA: Record<string, string> = {
  "Un pedido": "Cuéntanos el local, la hora aproximada y qué pasó con tu pedido.",
  "Un local": "¿Qué local? Cuéntanos qué pasó o qué te gustaría que mejore.",
  "Una sugerencia": "¿Qué te gustaría ver en QuieroComer?",
  "Tengo un restaurante": "Cuéntanos el nombre de tu local y en qué te podemos ayudar.",
  "Otro": "Escribe tu mensaje.",
};

type TS = { render: (el: HTMLElement, o: Record<string, unknown>) => string; reset: (id?: string) => void };

export default function ContactoMk() {
  const [motivo, setMotivo] = useState<string>("");
  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [telefono, setTelefono] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [web, setWeb] = useState(""); // campo trampa
  const [token, setToken] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [listo, setListo] = useState(false);
  const tsRef = useRef<HTMLDivElement>(null);
  const tsId = useRef<string | null>(null);

  useEffect(() => {
    const pintar = () => {
      const ts = (window as unknown as { turnstile?: TS }).turnstile;
      if (!ts || !tsRef.current || tsId.current) return;
      tsId.current = ts.render(tsRef.current, {
        sitekey: TURNSTILE_SITE_KEY, appearance: "interaction-only", language: "es",
        callback: (t: string) => setToken(t), "expired-callback": () => setToken(""), "error-callback": () => setToken(""),
      });
    };
    if ((window as unknown as { turnstile?: TS }).turnstile) { pintar(); return; }
    let s = document.getElementById("cf-turnstile-script") as HTMLScriptElement | null;
    if (!s) {
      s = document.createElement("script");
      s.id = "cf-turnstile-script";
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      document.head.appendChild(s);
    }
    s.addEventListener("load", pintar);
    return () => s?.removeEventListener("load", pintar);
  }, [listo]);

  const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const valido = nombre.trim().length >= 2 && okEmail && mensaje.trim().length >= 5;

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    if (!valido) { setError(nombre.trim().length < 2 ? "Escribe tu nombre." : !okEmail ? "Revisa tu correo." : "Cuéntanos un poco más en el mensaje."); return; }
    if (!token) { setError("Estamos verificando que no eres un robot. Espera un segundo y vuelve a tocar Enviar."); return; }
    setEnviando(true); setError("");
    const r = await fetch("/api/public/contacto", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motivo: motivo || "Otro", nombre, email, telefono, mensaje, web, cfToken: token }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setEnviando(false);
    if (r?.ok && j?.ok) { setListo(true); tsId.current = null; setToken(""); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    setError(j?.error || "No se pudo enviar. Revisa tu conexión e intenta de nuevo.");
    try { (window as unknown as { turnstile?: TS }).turnstile?.reset(tsId.current || undefined); } catch { /* nada */ }
    setToken("");
  };

  const otro = () => { setListo(false); setMotivo(""); setMensaje(""); setError(""); };

  return (
    <div className="ct">
      <style>{CSS}</style>
      <header className="ct-h">
        <a className="ct-logo" href="/demo"><img src="/logo.png" alt="" /><span>Quiero<b>Comer</b></span></a>
        <a className="ct-vol" href="/demo">Volver</a>
      </header>

      <main className="ct-m">
        {listo ? (
          <section className="ct-ok" aria-live="polite">
            <span className="ct-okc" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#15803D" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
            <h1>Mensaje enviado</h1>
            <p>Gracias, {nombre.trim().split(" ")[0]}. Te vamos a responder a <b>{email.trim()}</b>.</p>
            <div className="ct-okb">
              <a className="ct-btn" href="/demo">Volver a QuieroComer</a>
              <button type="button" className="ct-lnk" onClick={otro}>Enviar otro mensaje</button>
            </div>
          </section>
        ) : (
          <>
            <h1>Contacto</h1>
            <p className="ct-lead">¿Tienes una duda, un problema con un pedido o una sugerencia? Escríbenos y te respondemos a tu correo.</p>

            <form className="ct-f" onSubmit={enviar} noValidate>
              <div className="ct-g">
                <span className="ct-l" id="ct-mot">¿Sobre qué nos escribes?</span>
                <div className="ct-chips" role="radiogroup" aria-labelledby="ct-mot">
                  {MOTIVOS_CONTACTO.map((m) => (
                    <button type="button" key={m} role="radio" aria-checked={motivo === m} className={`ct-chip${motivo === m ? " on" : ""}`} onClick={() => setMotivo(motivo === m ? "" : m)}>{m}</button>
                  ))}
                </div>
              </div>

              <label className="ct-g">
                <span className="ct-l">Nombre</span>
                <input value={nombre} onChange={(e) => { setNombre(e.target.value); setError(""); }} autoComplete="name" maxLength={80} placeholder="Tu nombre" />
              </label>

              <div className="ct-2">
                <label className="ct-g">
                  <span className="ct-l">Correo</span>
                  <input type="email" inputMode="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(""); }} autoComplete="email" maxLength={120} placeholder="tucorreo@ejemplo.com" />
                </label>
                <label className="ct-g">
                  <span className="ct-l">Teléfono <i>(opcional)</i></span>
                  <input type="tel" inputMode="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} autoComplete="tel" maxLength={30} placeholder="+56 9 1234 5678" />
                </label>
              </div>

              <label className="ct-g">
                <span className="ct-l">Mensaje</span>
                <textarea value={mensaje} onChange={(e) => { setMensaje(e.target.value); setError(""); }} maxLength={3000} rows={6} placeholder={PISTA[motivo || "Otro"]} />
              </label>

              {/* Campo trampa para bots: oculto para las personas. */}
              <input className="ct-hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={web} onChange={(e) => setWeb(e.target.value)} name="web" />

              <div ref={tsRef} className="ct-ts" />
              {error ? <p className="ct-err" role="alert">{error}</p> : null}
              <button type="submit" className="ct-btn" disabled={enviando}>{enviando ? "Enviando…" : "Enviar mensaje"}</button>
            </form>

            <p className="ct-pie">¿Tienes un restaurante? <a href="/entrar">Ingresa a tu panel</a> o mira <a href="/">cómo funciona QuieroComer</a>.</p>
          </>
        )}
      </main>
    </div>
  );
}

const CSS = `
.ct{--a:#FEAC01;--t:#57534E;--t1:#44403C;--t2:#78716C;--t3:#A8A29E;--b:#E7E5E4;--g:max(4vw,16px);min-height:100vh;min-height:100dvh;background:#FAFAF9;color:var(--t);font:15px/1.5 var(--f-inter),Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased;color-scheme:light}
.ct *{box-sizing:border-box}
.ct-h{position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:space-between;height:60px;padding:0 var(--g);padding-top:env(safe-area-inset-top);background:rgba(255,255,255,.92);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-bottom:1px solid #F1EFEE}
.ct-logo{display:flex;align-items:center;gap:8px;text-decoration:none;color:var(--t1);font-size:18px;font-weight:600;letter-spacing:-.01em}
.ct-logo img{width:28px;height:28px;object-fit:contain}
.ct-logo b{font-weight:800;color:var(--a)}
.ct-vol{color:var(--t);text-decoration:none;font-weight:600;font-size:14.5px;padding:8px 2px}
.ct-vol:hover{color:var(--t1)}
.ct-m{max-width:640px;margin:0 auto;padding:44px var(--g) 64px}
.ct h1{margin:0;font-size:34px;line-height:1.1;font-weight:800;letter-spacing:-.025em;color:var(--t1)}
.ct-lead{margin:12px 0 0;font-size:16.5px;color:var(--t2);max-width:46ch}
.ct-f{margin-top:28px;background:#fff;border:1px solid #EFECE8;border-radius:20px;padding:26px;box-shadow:0 1px 2px rgba(87,83,78,.05);display:flex;flex-direction:column;gap:20px}
.ct-g{display:flex;flex-direction:column;gap:8px;min-width:0}
.ct-l{font-size:13.5px;font-weight:600;color:var(--t)}
.ct-l i{font-style:normal;font-weight:500;color:var(--t3)}
.ct-chips{display:flex;flex-wrap:wrap;gap:8px}
.ct-chip{height:38px;padding:0 15px;border-radius:999px;border:1px solid var(--b);background:#fff;color:var(--t);font-family:inherit;font-weight:500;font-size:14px;line-height:1;cursor:pointer;transition:background .15s,border-color .15s,color .15s}
.ct-chip:hover{border-color:#D6D3D1}
.ct-chip.on{background:#FFF4D6;color:#A86E00;border-color:#F7DD9A}
.ct input,.ct textarea{width:100%;border:1px solid var(--b);border-radius:12px;background:#fff;color:var(--t1);font:inherit;font-size:16px;outline:none;transition:border-color .15s,box-shadow .15s;-webkit-appearance:none;appearance:none}
.ct input{height:48px;padding:0 14px}
.ct textarea{min-height:150px;padding:12px 14px;resize:vertical;line-height:1.5}
.ct input::placeholder,.ct textarea::placeholder{color:var(--t3)}
.ct input:focus,.ct textarea:focus{border-color:var(--a);box-shadow:0 0 0 3px #FFF4D6}
.ct-2{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.ct-hp{position:absolute!important;left:-9999px!important;width:1px!important;height:1px!important;opacity:0}
.ct-ts:empty{display:none}
.ct-err{margin:0;color:#B91C1C;font-size:14px;line-height:1.4}
.ct-btn{display:flex;align-items:center;justify-content:center;width:100%;height:52px;border:0;border-radius:14px;background:var(--a);color:#fff;font-family:inherit;font-weight:700;font-size:16px;line-height:1;text-decoration:none;cursor:pointer;transition:filter .15s,transform .1s}
.ct-btn:hover{filter:brightness(.97)}
.ct-btn:active{transform:scale(.99)}
.ct-btn:disabled{opacity:.6;cursor:default}
.ct-pie{margin:22px 0 0;text-align:center;font-size:14px;color:var(--t2)}
.ct-pie a{color:#A86E00;font-weight:600;text-decoration:none}
.ct-pie a:hover{text-decoration:underline}
.ct-ok{margin-top:24px;background:#fff;border:1px solid #EFECE8;border-radius:20px;padding:36px 26px;text-align:center;box-shadow:0 1px 2px rgba(87,83,78,.05)}
.ct-okc{display:inline-flex;align-items:center;justify-content:center;width:56px;height:56px;border-radius:50%;background:#E9F6EC;margin-bottom:16px}
.ct-ok h1{font-size:28px}
.ct-ok p{margin:10px auto 0;max-width:40ch;color:var(--t2);font-size:16px}
.ct-ok p b{color:var(--t1);font-weight:600;overflow-wrap:anywhere}
.ct-okb{margin:26px auto 0;max-width:340px;display:flex;flex-direction:column;gap:10px;align-items:center}
.ct-lnk{border:0;background:none;color:var(--t);font-family:inherit;font-weight:600;font-size:14.5px;line-height:1;padding:10px;cursor:pointer}
.ct-lnk:hover{color:var(--t1)}
@media (max-width:560px){
  .ct-m{padding-top:30px}
  .ct h1{font-size:30px}
  .ct-lead{font-size:15.5px}
  .ct-f{padding:18px;border-radius:18px;gap:18px}
  .ct-2{grid-template-columns:1fr}
}
`;

"use client";
// Login nuevo de los restaurantes (decisión 004, «Inicio, primer ingreso, login y lanzamiento»).
// Usa la misma API que /panel/login (/api/panel/login) y la misma recuperación de
// contraseña (/api/admin/forgot-password). Sin Google ni PIN en esta etapa
// («Revisión final», 4 dic 2026). Al entrar va directo a /panel, sin elegir sucursal.
import { useEffect, useRef, useState } from "react";
import { setUiVersion } from "@/lib/admin/uiVersion";

type View = "in" | "forgot" | "sent";

const IcoMail = () => <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 7 8 6 8-6" /></svg>;
const IcoLock = () => <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></svg>;
const IcoEye = ({ off }: { off?: boolean }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" />{off && <path d="m4 4 16 16" />}</svg>;
const IcoArrow = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;

export default function EntrarPage() {
  const [view, setView] = useState<View>("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const passRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("vista");
    if (v === "recuperar") setView("forgot");
  }, []);

  const go = (v: View) => {
    setError(""); setView(v);
    const u = new URL(window.location.href);
    if (v === "forgot") u.searchParams.set("vista", "recuperar"); else u.searchParams.delete("vista");
    window.history.replaceState(null, "", u.pathname + u.search);
  };

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) { setError("Escribe tu correo y tu contraseña."); return; }
    setError(""); setLoading(true);
    try {
      const res = await fetch("/api/panel/login", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "No pudimos entrar. Revisa tu correo y tu contraseña.");
        setPassword(""); setLoading(false);
        setTimeout(() => passRef.current?.focus(), 50);
        return;
      }
      // Igual que /panel/login, para no romper el resto del panel.
      if (remember) localStorage.setItem("qc_panel_remember", "1");
      else { localStorage.removeItem("qc_panel_remember"); sessionStorage.setItem("panel_session", "1"); }
      sessionStorage.setItem("panel_welcome", data.name || "");
      // Mientras se prueba (antes del lanzamiento): entrar por /entrar abre el diseño nuevo.
      // Desde el menú del usuario se puede volver al diseño anterior.
      setUiVersion("v2");
      const next = new URLSearchParams(window.location.search).get("next");
      window.location.href = next && next.startsWith("/panel") ? next : "/panel";
    } catch {
      setError("Error de conexión. Intenta de nuevo."); setLoading(false);
    }
  };

  const submitForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) { setError("Escribe tu correo."); return; }
    setError(""); setLoading(true);
    try {
      await fetch("/api/admin/forgot-password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      // Respuesta genérica: nunca revelamos si el correo existe.
      setView("sent");
    } catch {
      setError("Error de conexión. Intenta de nuevo.");
    }
    setLoading(false);
  };

  return (
    <div className="lg">
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap" precedence="default" />
      <div className="lgw">
        <div className="lgf">
          <div className="lgin">
            <div className="lgbrand"><span className="lghalo"><img className="logo" src="/logo.png" alt="" /></span><b>QuieroComer</b></div>

            {view === "in" && (
              <>
                <p className="lgeye"><span>Panel para restaurantes</span></p>
                <form className="lgcard" onSubmit={submitLogin} noValidate>
                  <label htmlFor="lgE">Correo</label>
                  <div className="lgfld"><IcoMail /><input id="lgE" type="email" autoComplete="email" placeholder="tu@restaurante.cl" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></div>
                  <label htmlFor="lgP">Contraseña</label>
                  <div className="lgfld lgpw"><IcoLock />
                    <input id="lgP" ref={passRef} type={show ? "text" : "password"} autoComplete="current-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
                    <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"} title={show ? "Ocultar" : "Mostrar"}><IcoEye off={show} /></button>
                  </div>
                  <div className="lgrow lgopts">
                    <label className="lgrem"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /><i aria-hidden="true" /> Recordarme</label>
                    <a href="/entrar?vista=recuperar" onClick={(e) => { e.preventDefault(); go("forgot"); }}>¿Olvidaste tu contraseña?</a>
                  </div>
                  {error && <p className="lgerr" role="alert">{error}</p>}
                  <button className="lgmain" type="submit" disabled={loading}>{loading ? <><span className="lgspin" aria-hidden="true" />Entrando…</> : <>Entrar<IcoArrow /></>}</button>
                </form>
                <p className="lgalt">¿Aún no tienes cuenta? <a href="/agregarlocal">Crea tu restaurante gratis<IcoArrow /></a></p>
              </>
            )}

            {view === "forgot" && (
              <>
                <h1>Recupera tu contraseña</h1>
                <p className="lgsub">Te enviamos un link a tu correo para crear una nueva.</p>
                <form className="lgcard" onSubmit={submitForgot} noValidate>
                  <label htmlFor="lgE">Correo</label>
                  <div className="lgfld"><IcoMail /><input id="lgE" type="email" autoComplete="email" placeholder="tu@restaurante.cl" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></div>
                  {error && <p className="lgerr" role="alert">{error}</p>}
                  <button className="lgmain" type="submit" disabled={loading}>{loading ? "Enviando…" : "Enviarme el link"}</button>
                </form>
                <p className="lgalt"><a href="/entrar" onClick={(e) => { e.preventDefault(); go("in"); }}>← Volver a entrar</a></p>
              </>
            )}

            {view === "sent" && (
              <>
                <div className="lgok">✉️</div>
                <h1>Revisa tu correo</h1>
                <p className="lgsub">Si <b>{email.trim()}</b> tiene una cuenta, te llegará un link en un par de minutos. Revisa también la carpeta de spam.</p>
                <button className="lgmain" onClick={() => go("in")}>Volver a entrar</button>
              </>
            )}
          </div>
          {/* Términos y Privacidad se agregan cuando existan esas páginas (hoy no hay). */}
          <div className="lgfoot"><span className="lgsec"><IcoLock />Conexión segura</span><span>© {new Date().getFullYear()} QuieroComer</span></div>
        </div>

        <div className="lgs" aria-hidden="true">
          <div className="lgs-in">
            <div className="lgs-t">Todo tu restaurante,<br />en un solo lugar.</div>
            <p>Punto de venta, tienda online, menú digital, clientes y reportes. Conectados y en tiempo real.</p>
            <div className="lgs-stage">
              <div className="aw">
                <div className="aw-s">
                  <div className="lo"><img src="/logo.png" alt="" />QuieroComer</div>
                  <span className="on">Inicio</span><span>Mi carta</span><span>Reportes</span><span>Punto de venta</span><span>Tienda online</span><span>Clientes</span>
                </div>
                <div className="aw-m">
                  <h6>Buenos días, Javiera</h6>
                  <div className="aw-k">
                    <div><small>Ventas de hoy</small><b>$1.284.500</b><em>▲ 12%</em></div>
                    <div><small>Pedidos</small><b>86</b><em>▲ 8</em></div>
                  </div>
                  <div className="aw-c">
                    {[30, 48, 82, 100, 58, 44, 52].map((h, i) => <i key={i} style={{ height: `${h}%`, animationDelay: `${i * 0.06}s` }} />)}
                    {[0, 1, 2].map((i) => <i key={`f${i}`} className="f" style={{ height: "8%", animationDelay: `${0.42 + i * 0.06}s` }} />)}
                  </div>
                </div>
              </div>
              <div className="fl fl1"><span className="lcdot" /><div><b>Nuevo pedido #5555</b><small>Tienda online · $13.800</small></div></div>
              <div className="fl fl2"><small>Raíz Club</small><div className="st">{[1, 1, 1, 1, 1, 0, 0, 0].map((f, i) => <i key={i} className={f ? "f" : ""} />)}</div><small>Martina ganó un brownie 🎉</small></div>
              <div className="fl fl3">🛵 Delivery <b>45 min</b></div>
            </div>
            <div className="lgs-ch"><span>Punto de venta</span><span>Tienda online</span><span>Menú digital</span><span>WhatsApp</span><span>Loyalty</span></div>
          </div>
        </div>
      </div>
      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.lg{--amber:#FEAC01;--amber-press:#EE9C00;--amber-ink:#A86E00;--amber-tint:#FFF1D1;--amber-tint2:#FFF8E8;--ink:#17160F;--ink2:#4C4A44;--ink3:#6B675F;--mute:#9a968d;--pline:#E2DFD8;--green:#16A34A;--mono:'JetBrains Mono',ui-monospace,monospace;
 min-height:100vh;background:#fff;color:var(--ink);font-family:Inter,system-ui,sans-serif;font-size:14px}
.lg *{box-sizing:border-box}
.lg button{font:inherit;cursor:pointer;border:0;background:none;color:inherit}
.lgw{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);min-height:100vh}
.lgf{display:flex;flex-direction:column;padding:28px 32px}
.lgin{width:min(380px,100%);margin:auto;padding:36px 0}
.lgbrand{display:flex;align-items:center;gap:11px;margin-bottom:10px}
.lgbrand .logo{width:38px;height:38px;border-radius:11px;background:var(--amber);color:#fff;display:grid;place-items:center;font-weight:800;font-size:19px;box-shadow:0 6px 14px -8px rgba(254,172,1,.6)}
.lgbrand b{font-size:21px;font-weight:800;letter-spacing:-.03em}
.lgbrand~h1{margin-top:22px}
.lgin h1{font-size:28px;letter-spacing:-.03em;margin:0 0 6px;font-weight:800}
.lgsub{color:var(--ink3);margin:0 0 22px;line-height:1.5}
.lgbrand+.lgsub{margin-bottom:26px}
.lgin label{display:block;font-size:13px;font-weight:600;margin:14px 0 6px}
.lgin input[type=email],.lgin input[type=password],.lgin input[type=text]{width:100%;font:inherit;font-size:15px;padding:12px 13px;border:1px solid var(--pline);border-radius:11px;background:#fff;outline:none;color:var(--ink);transition:border-color .12s,box-shadow .12s}
.lgin input:focus{border-color:var(--amber);box-shadow:0 0 0 4px var(--amber-tint2)}
.lgrow{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.lgrow a,.lgalt a{color:var(--amber-ink);font-weight:600;font-size:13px;text-decoration:none}
.lgrow a:hover,.lgalt a:hover{text-decoration:underline}
.lgpw{position:relative}.lgpw input{padding-right:78px!important}
.lgpw button{position:absolute;right:6px;top:6px;bottom:6px;padding:0 10px;border-radius:8px;font-size:12.5px;font-weight:600;color:var(--ink3)}
.lgpw button:hover{background:#F4F3F0}
.lgrem{display:flex!important;align-items:center;gap:8px;font-weight:500!important;color:var(--ink2)}
.lgrem input{accent-color:var(--amber);width:16px;height:16px;margin:0}
.lgerr{margin:14px 0 0;padding:10px 12px;border-radius:10px;background:#FEF2F2;color:#B91C1C;font-size:13px;font-weight:500}
.lgmain{display:flex;width:100%;justify-content:center;margin-top:18px;padding:13px;background:var(--amber)!important;color:#fff!important;font-size:15px!important;font-weight:700!important;border-radius:11px}
.lgmain:hover{background:var(--amber-press)!important}.lgmain:disabled{opacity:.7;cursor:default}
.lgalt{text-align:center;color:var(--ink3);font-size:13px;margin:18px 0 0}
.lgfoot{font:500 11.5px var(--mono);color:var(--mute);text-align:center}
.lgfoot a{color:var(--mute)}
.lgok{width:52px;height:52px;border-radius:14px;background:var(--amber-tint);display:grid;place-items:center;font-size:24px;margin:22px 0 14px}
.lgs{position:relative;background:linear-gradient(155deg,#FFC23D 0%,#FEAC01 45%,#F29A00 100%);display:flex;align-items:center;justify-content:center;padding:48px 40px;overflow:hidden;color:#fff}
.lgs::before{content:'';position:absolute;inset:0;background:radial-gradient(circle at 1px 1px,rgba(255,255,255,.16) 1px,transparent 0) 0 0/22px 22px;-webkit-mask:linear-gradient(180deg,#000,transparent 80%);mask:linear-gradient(180deg,#000,transparent 80%)}
.lgs::after{content:'';position:absolute;width:560px;height:560px;right:-180px;bottom:-220px;border-radius:50%;background:radial-gradient(circle,rgba(255,236,200,.45),transparent 65%)}
.lgs-in{position:relative;z-index:1;width:min(520px,100%)}
.lgs-t{font-size:38px;font-weight:800;letter-spacing:-.04em;line-height:1.06;color:#fff;text-shadow:0 2px 18px rgba(120,60,0,.18)}
.lgs p{color:rgba(255,255,255,.92);font-size:15.5px;margin:14px 0 0;max-width:420px;line-height:1.5}
.lgs-stage{position:relative;height:330px;margin-top:60px}
.lgs-ch{display:flex;flex-wrap:wrap;gap:7px;margin-top:26px}
.lgs-ch span{font-size:12px;font-weight:600;padding:6px 11px;border-radius:999px;background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.32);color:#fff}
.aw{position:absolute;left:0;right:34px;top:0;background:#fff;border-radius:16px;box-shadow:0 40px 80px -30px rgba(90,40,0,.55),0 0 0 1px rgba(255,255,255,.5);display:grid;grid-template-columns:118px 1fr;overflow:hidden;height:268px;color:var(--ink)}
.aw-s{background:#FAF9F7;border-right:1px solid #EEEBE5;padding:12px 10px;display:grid;align-content:start;gap:3px}
.aw-s .lo{display:flex;align-items:center;gap:6px;font-weight:800;font-size:11px;margin-bottom:8px}
.aw-s .lo img{width:16px;height:16px;object-fit:contain;flex:none}
.lgbrand img.logo{background:none!important;box-shadow:none!important;border-radius:0!important;object-fit:contain}
.aw-s span{font-size:10.5px;color:var(--ink2);padding:5px 7px;border-radius:6px}
.aw-s span.on{background:var(--amber-tint);color:var(--amber-ink);font-weight:700}
.aw-m{padding:14px 16px;min-width:0}.aw-m h6{margin:0 0 10px;font-size:13px}
.aw-k{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px}
.aw-k div{border:1px solid #EEEBE5;border-radius:10px;padding:8px 10px}
.aw-k small{display:block;font:600 8.5px var(--mono);letter-spacing:.06em;color:var(--mute);text-transform:uppercase}
.aw-k b{display:block;font:700 16px var(--mono);margin-top:2px}
.aw-k em{font-style:normal;font-size:9.5px;color:var(--green);font-weight:600}
.aw-c{display:flex;align-items:flex-end;gap:7px;height:96px;border-bottom:1px solid #EEEBE5;padding:0 2px}
.aw-c i{flex:1;background:var(--amber);border-radius:4px 4px 0 0;transform-origin:bottom;animation:awgrow 1.1s cubic-bezier(.2,.8,.2,1) both}
.aw-c i.f{background:#F1E9DA}
@keyframes awgrow{from{transform:scaleY(0)}}
@keyframes lgfloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
.fl{position:absolute;background:#fff;color:var(--ink);border-radius:14px;padding:11px 14px;box-shadow:0 24px 44px -18px rgba(90,40,0,.5);animation:lgfloat 6s ease-in-out infinite}
.fl small{display:block;color:var(--ink3);font-size:11.5px}.fl b{display:block;font-size:13.5px}
.fl1{right:-10px;top:-30px;width:236px;display:flex;gap:11px;align-items:center}
.lcdot{width:10px;height:10px;border-radius:50%;background:var(--green);box-shadow:0 0 0 5px #DCFCE7;flex:none}
.fl2{left:-14px;bottom:0;width:232px;display:grid;gap:7px;animation-delay:-3s}
.fl2 .st{display:grid;grid-template-columns:repeat(8,1fr);gap:4px}
.fl2 .st i{aspect-ratio:1;border-radius:50%;border:1.5px solid #E2C48F}.fl2 .st i.f{background:var(--amber);border-color:var(--amber)}
.fl3{right:12px;bottom:26px;display:flex;align-items:center;gap:7px;padding:9px 13px;font-size:12.5px;font-weight:600;animation-delay:-1.5s}
.fl3 b{font:700 13px var(--mono);color:var(--amber-ink);display:inline}
@media(prefers-reduced-motion:reduce){.fl,.aw-c i{animation:none}}
@media(max-width:900px){
 .lgw{grid-template-columns:1fr}.lgs{display:none}
 .lgf{padding:20px 18px}.lgin{padding:28px 0}
 .lgbrand{flex-direction:column;gap:10px;margin-bottom:8px}
 .lgbrand .logo{width:50px;height:50px;border-radius:14px;font-size:24px}.lgbrand b{font-size:22px}
 .lgin h1,.lgsub{text-align:center}.lgok{margin-left:auto;margin-right:auto}
}

/* ── Entrar premium: fondo cálido con aura, logo tipo app, formulario en tarjeta ── */
.lgf{position:relative;overflow:hidden;background:linear-gradient(180deg,#FFF7E8 0,#FBF9F5 340px,#FAF9F7)}
.lgf::before{content:'';position:absolute;left:50%;top:-220px;width:620px;height:520px;transform:translateX(-50%);background:radial-gradient(closest-side,rgba(254,172,1,.22),rgba(254,172,1,.07) 55%,transparent);filter:blur(8px);pointer-events:none}
.lgf::after{content:'';position:absolute;inset:0;background:radial-gradient(circle at 1px 1px,rgba(120,80,0,.07) 1px,transparent 0) 0 0/18px 18px;-webkit-mask:radial-gradient(ellipse 60% 38% at 50% 0,#000,transparent);mask:radial-gradient(ellipse 60% 38% at 50% 0,#000,transparent);pointer-events:none}
.lgin,.lgfoot{position:relative;z-index:1}
.lgin{width:min(400px,100%);animation:lgin .6s cubic-bezier(.2,.8,.2,1) both}
@keyframes lgin{from{opacity:0;transform:translateY(12px)}}
.lgin .lgbrand{flex-direction:row;align-items:center;justify-content:center;gap:11px;margin:0 auto}
.lghalo{display:grid;place-items:center;width:42px;height:42px}
.lghalo .logo{width:42px!important;height:42px!important;border-radius:0!important;filter:drop-shadow(0 8px 14px rgba(214,140,0,.35))}
.lgin .lgbrand b{font-size:27px;font-weight:800;letter-spacing:-.045em;line-height:1}
.lgeye{display:flex;align-items:center;justify-content:center;gap:10px;margin:14px 0 26px;font:600 10.5px var(--mono);letter-spacing:.16em;text-transform:uppercase;color:var(--amber-ink)}
.lgeye::before,.lgeye::after{content:'';width:22px;height:1px;background:linear-gradient(90deg,transparent,rgba(168,110,0,.45))}
.lgeye::after{transform:scaleX(-1)}
.lgin h1,.lgin h1+.lgsub{text-align:center}
.lgcard{background:#fff;border-radius:22px;padding:8px 22px 24px;box-shadow:0 0 0 1px rgba(23,22,15,.05),0 1px 2px rgba(23,22,15,.04),0 24px 48px -28px rgba(90,60,0,.28)}
.lgin label{font-size:12.5px;font-weight:600;color:var(--ink2);margin:16px 0 7px}
.lgfld{position:relative}
.lgfld>svg{position:absolute;left:14px;top:50%;width:18px;height:18px;transform:translateY(-50%);fill:none;stroke:#ADA79C;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;pointer-events:none;transition:stroke .15s}
.lgfld:focus-within>svg{stroke:var(--amber-ink)}
.lgin .lgfld input{height:50px;padding:0 14px 0 43px!important;font-size:15.5px!important;border:1px solid #EAE6DF!important;background:#FAF9F6!important;border-radius:13px!important;transition:background .15s,border-color .15s,box-shadow .15s}
.lgin .lgfld input::placeholder{color:#BEB9AF}
.lgin .lgfld input:hover{border-color:#DCD7CE!important}
.lgin .lgfld input:focus{background:#fff!important;border-color:var(--amber)!important;box-shadow:0 0 0 4px rgba(254,172,1,.14)!important}
.lgin .lgpw input{padding-right:52px!important}
.lgpw button{right:5px;top:5px;bottom:5px;width:40px;padding:0;display:grid;place-items:center;border-radius:10px}
.lgpw button svg{width:19px;height:19px;fill:none;stroke:var(--ink3);stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.lgpw button:hover{background:#F1EFEA}
.lgopts{align-items:center;margin-top:14px}
.lgopts a{font-size:13px}
.lgrem{position:relative;margin:0!important;font-size:13.5px!important;font-weight:500!important;color:var(--ink2);cursor:pointer;user-select:none}
.lgrem input{position:absolute;opacity:0;pointer-events:none}
.lgrem i{width:18px;height:18px;border-radius:6px;border:1.5px solid #D6D1C7;background:#fff;display:grid;place-items:center;flex:none;transition:background .15s,border-color .15s}
.lgrem input:checked+i{background:var(--amber);border-color:var(--amber)}
.lgrem input:checked+i::after{content:'';width:8px;height:4.5px;border:2px solid #fff;border-top:0;border-right:0;transform:translateY(-1px) rotate(-45deg)}
.lgrem input:focus-visible+i{box-shadow:0 0 0 4px rgba(254,172,1,.2)}
.lgmain{position:relative;overflow:hidden;align-items:center;gap:8px;height:52px;margin-top:20px!important;padding:0!important;border-radius:13px!important;background:linear-gradient(180deg,#FFBA22,#FEAC01 55%,#F6A300)!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 0 0 1px rgba(214,140,0,.35),0 10px 22px -10px rgba(214,140,0,.7);letter-spacing:-.01em;transition:transform .12s,box-shadow .15s,filter .15s}
.lgmain::after{content:'';position:absolute;top:0;bottom:0;left:-40%;width:30%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.35),transparent);transform:skewX(-20deg);transition:left .6s}
.lgmain:hover{filter:brightness(1.03)}
.lgmain:hover::after{left:120%}
.lgmain:active{transform:translateY(1px) scale(.995)}
.lgmain svg{width:18px;height:18px;fill:none;stroke:#fff;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;transition:transform .2s}
.lgmain:hover svg{transform:translateX(3px)}
.lgspin{width:16px;height:16px;border-radius:50%;border:2px solid rgba(255,255,255,.45);border-top-color:#fff;animation:lgsp .7s linear infinite}
@keyframes lgsp{to{transform:rotate(360deg)}}
.lgalt{margin-top:22px!important;font-size:13.5px!important}
.lgalt a{display:inline-flex;align-items:center;gap:4px;font-size:13.5px!important}
.lgalt a svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;transition:transform .2s}
.lgalt a:hover svg{transform:translateX(2px)}
.lgfoot{display:flex;flex-direction:column;align-items:center;gap:8px;font-size:11px}
.lgsec{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:999px;background:#fff;box-shadow:0 0 0 1px rgba(23,22,15,.06);color:var(--ink3);font:500 11.5px Inter,system-ui,sans-serif}
.lgsec svg{width:13px;height:13px;fill:none;stroke:#16A34A;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.lgerr{border:1px solid #FDE2E2}
.lgok{margin-left:auto;margin-right:auto}
@media(max-width:900px){
 .lgbrand .logo{border-radius:0}
 .lgin{padding:10px 0}
 .lgcard{padding:6px 18px 20px;border-radius:20px}
}
@media(prefers-reduced-motion:reduce){.lgin,.lgmain::after{animation:none;transition:none}}
`;

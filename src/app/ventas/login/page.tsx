"use client";
// Login del equipo de ventas. Mismo lenguaje visual que /entrar (fondo cálido con aura,
// tarjeta blanca, panel ámbar a la derecha en escritorio). La lógica no cambia: enlace al
// correo (/api/ventas/login) y el acceso rápido del administrador (d.directo).

import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";

const IcoMail = () => <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 7 8 6 8-6" /></svg>;
const IcoArrow = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>;
const IcoLock = () => <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></svg>;
const IcoSend = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 3 10 14" /><path d="m21 3-7 18-4-7-7-4 18-7Z" /></svg>;

function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(params.get("error") === "enlace" ? "El enlace no es válido o ya venció. Pide uno nuevo." : null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) { setState("error"); setMsg("Escribe tu correo."); return; }
    setState("sending"); setMsg(null);
    try {
      const r = await fetch("/api/ventas/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setState("error"); setMsg(d.error || "No se pudo enviar el enlace"); return; }
      // Acceso rápido del administrador: la sesión ya quedó abierta, se entra directo.
      if (d.directo) { window.location.href = "/ventas"; return; }
      setState("sent");
    } catch { setState("error"); setMsg("Error de conexión"); }
  };

  return (
    <div className="vl">
      <div className="vlw">
        <div className="vlf">
          <div className="vlin">
            <div className="vlbrand"><img src="/logo.png" alt="" /><b>QuieroComer</b></div>
            <p className="vleye"><span>Equipo de ventas</span></p>

            {state === "sent" ? (
              <div className="vlcard vlsent">
                <span className="vlok"><IcoSend /></span>
                <h1>Revisa tu correo</h1>
                <p>Si <b>{email.trim()}</b> es parte del equipo de ventas, te llegó un enlace para entrar. Vence en 15 minutos.</p>
                <button className="vlghost" onClick={() => setState("idle")}>Usar otro correo</button>
              </div>
            ) : (
              <form className="vlcard" onSubmit={submit} noValidate>
                <h1>Entrar</h1>
                <p className="vlsub">Te enviamos un enlace de acceso a tu correo. Sin contraseñas.</p>
                <label htmlFor="vlE">Correo</label>
                {/* type="text" (no "email") para que el campo también acepte el código de acceso del administrador. */}
                <div className="vlfld"><IcoMail /><input id="vlE" type="text" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} autoFocus placeholder="tu@correo.cl" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
                {msg && <p className="vlerr" role="alert">{msg}</p>}
                <button className="vlmain" type="submit" disabled={state === "sending"}>
                  {state === "sending" ? <><span className="vlspin" aria-hidden="true" />Enviando…</> : <>Enviarme el enlace<IcoArrow /></>}
                </button>
              </form>
            )}
          </div>
          <div className="vlfoot"><span className="vlsec"><IcoLock />Conexión segura</span><span>© {new Date().getFullYear()} QuieroComer</span></div>
        </div>

        <div className="vls" aria-hidden="true">
          <div className="vls-in">
            <div className="vls-t">Tu cartera de locales,<br />siempre al día.</div>
            <p>Seguimientos, demos, cotizaciones y comisiones. Todo en un solo lugar, también desde el celular.</p>
            <div className="vls-stage">
              <div className="vw">
                <div className="vw-s">
                  <div className="lo"><img src="/logo.png" alt="" />Ventas</div>
                  <span className="on">Inicio</span><span>CRM</span><span>Calculadora</span><span>Equipo</span>
                </div>
                <div className="vw-m">
                  <h6>Tu mes</h6>
                  <div className="vw-k">
                    <div><small>Locales activos</small><b>24</b><em>▲ 5 este mes</em></div>
                    <div><small>Comisión</small><b>$486.000</b><em>▲ 18%</em></div>
                  </div>
                  <div className="vw-l">
                    <div><i className="g" /><span>Sushi Kento</span><em>Activado</em></div>
                    <div><i className="a" /><span>Café Lumbre</span><em>Demo hoy</em></div>
                    <div><i /><span>La Picá del Puerto</span><em>Llamar</em></div>
                  </div>
                </div>
              </div>
              <div className="vfl vfl1"><span className="dot" /><div><b>Nuevo local activado</b><small>Plan Pro · 2 sucursales</small></div></div>
              <div className="vfl vfl2"><small>Próxima demo</small><b>Hoy · 16:00</b></div>
            </div>
            <div className="vls-ch"><span>CRM</span><span>Calculadora</span><span>Demos</span><span>Comisiones</span><span>Equipo</span></div>
          </div>
        </div>
      </div>
      <style>{CSS}</style>
    </div>
  );
}

export default function VentasLoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}

const CSS = `
.vl{--amber:#FEAC01;--amber-ink:#A86E00;--tint:#FFF4D6;--ink:#44403C;--ink2:#57534E;--ink3:#78716C;--mute:#A8A29E;--green:#16A34A;
 min-height:100dvh;background:#fff;color:var(--ink);font-family:Inter,system-ui,sans-serif;font-size:14px}
.vl *{box-sizing:border-box}
.vl button{font:inherit;cursor:pointer;border:0;background:none;color:inherit}
.vlw{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);min-height:100dvh}
.vlf{position:relative;overflow:hidden;display:flex;flex-direction:column;padding:28px 32px;background:linear-gradient(180deg,#FFF7E8 0,#FBF9F5 340px,#FAF9F7)}
.vlf::before{content:'';position:absolute;left:50%;top:-220px;width:620px;height:520px;transform:translateX(-50%);background:radial-gradient(closest-side,rgba(254,172,1,.22),rgba(254,172,1,.07) 55%,transparent);filter:blur(8px);pointer-events:none}
.vlf::after{content:'';position:absolute;inset:0;background:radial-gradient(circle at 1px 1px,rgba(120,80,0,.07) 1px,transparent 0) 0 0/18px 18px;-webkit-mask:radial-gradient(ellipse 60% 38% at 50% 0,#000,transparent);mask:radial-gradient(ellipse 60% 38% at 50% 0,#000,transparent);pointer-events:none}
.vlin,.vlfoot{position:relative;z-index:1}
.vlin{width:min(400px,100%);margin:auto;padding:36px 0;animation:vlin .6s cubic-bezier(.2,.8,.2,1) both}
@keyframes vlin{from{opacity:0;transform:translateY(12px)}}
.vlbrand{display:flex;align-items:center;justify-content:center;gap:11px}
.vlbrand img{width:42px;height:42px;object-fit:contain;filter:drop-shadow(0 8px 14px rgba(214,140,0,.35))}
.vlbrand b{font-size:27px;font-weight:800;letter-spacing:-.045em;line-height:1;color:var(--ink)}
.vleye{display:flex;align-items:center;justify-content:center;gap:10px;margin:14px 0 26px;font-size:10.5px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:var(--amber-ink)}
.vleye::before,.vleye::after{content:'';width:22px;height:1px;background:linear-gradient(90deg,transparent,rgba(168,110,0,.45))}
.vleye::after{transform:scaleX(-1)}
.vlcard{background:#fff;border-radius:22px;padding:26px 22px 24px;box-shadow:0 0 0 1px rgba(68,64,60,.06),0 1px 2px rgba(68,64,60,.04),0 24px 48px -28px rgba(90,60,0,.28)}
.vlcard h1{font-size:24px;font-weight:800;letter-spacing:-.03em;margin:0 0 6px;color:var(--ink)}
.vlsub{color:var(--ink3);margin:0 0 4px;line-height:1.5;font-size:14px}
.vlcard label{display:block;font-size:12.5px;font-weight:600;color:var(--ink2);margin:18px 0 7px}
.vlfld{position:relative}
.vlfld>svg{position:absolute;left:14px;top:50%;width:18px;height:18px;transform:translateY(-50%);fill:none;stroke:#ADA79C;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;pointer-events:none;transition:stroke .15s}
.vlfld:focus-within>svg{stroke:var(--amber-ink)}
.vlfld input{width:100%;height:50px;padding:0 14px 0 43px;font:inherit;font-size:16px;color:var(--ink);border:1px solid #EAE6DF;background:#FAF9F6;border-radius:13px;outline:none;transition:background .15s,border-color .15s,box-shadow .15s}
.vlfld input::placeholder{color:#BEB9AF}
.vlfld input:hover{border-color:#DCD7CE}
.vlfld input:focus{background:#fff;border-color:var(--amber);box-shadow:0 0 0 4px rgba(254,172,1,.14)}
.vlerr{margin:12px 0 0;padding:10px 12px;border-radius:10px;background:#FEF2F2;border:1px solid #FDE2E2;color:#B91C1C;font-size:13px;font-weight:500}
.vl .vlmain{position:relative;overflow:hidden;display:flex;width:100%;align-items:center;justify-content:center;gap:8px;height:52px;margin-top:18px;border-radius:13px;background:linear-gradient(180deg,#FFBA22,#FEAC01 55%,#F6A300)!important;color:#fff!important;font-size:15.5px;font-weight:700;letter-spacing:-.01em;box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 0 0 1px rgba(214,140,0,.35),0 10px 22px -10px rgba(214,140,0,.7);transition:transform .12s,filter .15s}
.vlmain::after{content:'';position:absolute;top:0;bottom:0;left:-40%;width:30%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.35),transparent);transform:skewX(-20deg);transition:left .6s}
.vlmain:hover{filter:brightness(1.03)}.vlmain:hover::after{left:120%}
.vlmain:active{transform:translateY(1px) scale(.995)}
.vlmain:disabled{opacity:.75;cursor:default}
.vlmain svg{width:18px;height:18px;fill:none;stroke:#fff;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round;transition:transform .2s}
.vlmain:hover svg{transform:translateX(3px)}
.vlspin{width:16px;height:16px;border-radius:50%;border:2px solid rgba(255,255,255,.45);border-top-color:#fff;animation:vlsp .7s linear infinite}
@keyframes vlsp{to{transform:rotate(360deg)}}
.vlsent{text-align:center}
.vlsent p{color:var(--ink3);line-height:1.55;margin:0;font-size:14.5px}
.vlsent p b{color:var(--ink2)}
.vlok{width:54px;height:54px;border-radius:16px;background:var(--tint);display:grid;place-items:center;margin:4px auto 16px}
.vlok svg{width:24px;height:24px;fill:none;stroke:var(--amber-ink);stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.vlghost{margin-top:20px;height:46px;width:100%;border-radius:13px!important;border:1px solid #EAE6DF!important;background:#fff!important;color:var(--ink2)!important;font-weight:600!important}
.vlghost:hover{background:#FAF9F6!important}
.vlfoot{display:flex;flex-direction:column;align-items:center;gap:8px;font-size:11px;color:var(--mute)}
.vlsec{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:999px;background:#fff;box-shadow:0 0 0 1px rgba(68,64,60,.06);color:var(--ink3);font-size:11.5px;font-weight:500}
.vlsec svg{width:13px;height:13px;fill:none;stroke:var(--green);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}

.vls{position:relative;background:linear-gradient(155deg,#FFC23D 0%,#FEAC01 45%,#F29A00 100%);display:flex;align-items:center;justify-content:center;padding:48px 40px;overflow:hidden;color:#fff}
.vls::before{content:'';position:absolute;inset:0;background:radial-gradient(circle at 1px 1px,rgba(255,255,255,.16) 1px,transparent 0) 0 0/22px 22px;-webkit-mask:linear-gradient(180deg,#000,transparent 80%);mask:linear-gradient(180deg,#000,transparent 80%)}
.vls::after{content:'';position:absolute;width:560px;height:560px;right:-180px;bottom:-220px;border-radius:50%;background:radial-gradient(circle,rgba(255,236,200,.45),transparent 65%)}
.vls-in{position:relative;z-index:1;width:min(520px,100%)}
.vls-t{font-size:38px;font-weight:800;letter-spacing:-.04em;line-height:1.06;text-shadow:0 2px 18px rgba(120,60,0,.18)}
.vls p{color:rgba(255,255,255,.92);font-size:15.5px;margin:14px 0 0;max-width:420px;line-height:1.5}
.vls-stage{position:relative;height:300px;margin-top:56px}
.vls-ch{display:flex;flex-wrap:wrap;gap:7px;margin-top:26px}
.vls-ch span{font-size:12px;font-weight:600;padding:6px 11px;border-radius:999px;background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.32)}
.vw{position:absolute;left:0;right:34px;top:0;height:250px;background:#fff;color:var(--ink);border-radius:16px;box-shadow:0 40px 80px -30px rgba(90,40,0,.55),0 0 0 1px rgba(255,255,255,.5);display:grid;grid-template-columns:112px 1fr;overflow:hidden}
.vw-s{background:#FAF9F7;border-right:1px solid #EEEBE5;padding:12px 10px;display:grid;align-content:start;gap:3px}
.vw-s .lo{display:flex;align-items:center;gap:6px;font-weight:800;font-size:11px;margin-bottom:8px}
.vw-s .lo img{width:16px;height:16px;object-fit:contain}
.vw-s span{font-size:10.5px;color:var(--ink2);padding:5px 7px;border-radius:6px}
.vw-s span.on{background:var(--tint);color:var(--amber-ink);font-weight:700}
.vw-m{padding:14px 16px;min-width:0}
.vw-m h6{margin:0 0 10px;font-size:13px}
.vw-k{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px}
.vw-k div{border:1px solid #EEEBE5;border-radius:10px;padding:8px 10px}
.vw-k small{display:block;font-size:8.5px;font-weight:700;letter-spacing:.06em;color:var(--mute);text-transform:uppercase}
.vw-k b{display:block;font-size:16px;font-weight:800;margin-top:2px;font-variant-numeric:tabular-nums}
.vw-k em{font-style:normal;font-size:9.5px;color:var(--green);font-weight:600}
.vw-l{display:grid;gap:6px}
.vw-l div{display:flex;align-items:center;gap:8px;font-size:11px;padding:6px 8px;border-radius:8px;background:#FAF9F7}
.vw-l i{width:7px;height:7px;border-radius:50%;background:#D6D1C7;flex:none}
.vw-l i.g{background:var(--green)}.vw-l i.a{background:var(--amber)}
.vw-l span{flex:1;min-width:0;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vw-l em{font-style:normal;font-size:9.5px;font-weight:700;color:var(--amber-ink);background:var(--tint);padding:2px 7px;border-radius:999px}
@keyframes vlfloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
.vfl{position:absolute;background:#fff;color:var(--ink);border-radius:14px;padding:11px 14px;box-shadow:0 24px 44px -18px rgba(90,40,0,.5);animation:vlfloat 6s ease-in-out infinite}
.vfl small{display:block;color:var(--ink3);font-size:11.5px}.vfl b{display:block;font-size:13.5px}
.vfl1{right:-10px;top:-30px;width:238px;display:flex;gap:11px;align-items:center}
.vfl1 .dot{width:10px;height:10px;border-radius:50%;background:var(--green);box-shadow:0 0 0 5px #DCFCE7;flex:none}
.vfl2{left:-14px;bottom:0;animation-delay:-3s}
.vfl2 b{color:var(--amber-ink)}
@media(prefers-reduced-motion:reduce){.vfl,.vlin,.vlmain::after{animation:none;transition:none}}
@media(max-width:900px){
 .vlw{grid-template-columns:1fr}.vls{display:none}
 .vlf{padding:20px 18px}.vlin{padding:18px 0}
 .vlcard{padding:24px 18px 20px;border-radius:20px}
}
`;

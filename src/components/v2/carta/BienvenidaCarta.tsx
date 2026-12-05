"use client";
// Mi carta › bienvenida: la primera vez que un local con la carta vacía entra a Mi carta le ofrecemos al tiro
// importarla (fotos, PDF o link) con la misma lectura que «Importar carta» (useLectorCarta). Si dice «la armo a
// mano», el modal se encoge y vuela hasta el botón «Importar carta» para que sepa dónde quedó.
// Se muestra una vez por local (localStorage). Dirección propia: ?bienvenida=1 (la abre siempre).

import { useEffect, useRef, useState } from "react";
import { Camera, Link2, Sparkles, X, ArrowLeft } from "lucide-react";
import { Btn } from "@/components/v2/ui";
import { useLectorCarta } from "@/components/v2/carta/ImportarCarta";

const CLAVE = "qc_bienvenida_carta";
export const bienvenidaVista = (rid: string) => { try { return localStorage.getItem(`${CLAVE}:${rid}`) != null; } catch { return true; } };
const marcarVista = (rid: string) => { try { localStorage.setItem(`${CLAVE}:${rid}`, new Date().toISOString()); } catch { /* sin almacenamiento */ } };
export const bienvenidaEnUrl = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("bienvenida") === "1";

function urlBienvenida(on: boolean) {
  const u = new URL(window.location.href);
  if (on) u.searchParams.set("bienvenida", "1"); else u.searchParams.delete("bienvenida");
  window.history.replaceState(window.history.state, "", u.pathname + u.search);
}

/** El botón «Importar carta» visible en pantalla (el de la cabecera en escritorio, el de la carta vacía en celular). */
function botonImportar(): HTMLElement | null {
  const els = Array.from(document.querySelectorAll<HTMLElement>("[data-imp-carta]"));
  return els.find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }) || null;
}

const DEMO: [string, string][] = [["Pizza Diavola", "$12.900"], ["Margarita", "$10.900"], ["Lasaña de la casa", "$11.500"], ["Tiramisú", "$5.900"]];

export default function BienvenidaCarta({ rid, ejemplo = false, onDone }: { rid: string; ejemplo?: boolean; onDone: (msg: string) => void }) {
  const [open, setOpen] = useState(true);
  const [sale, setSale] = useState(false);
  const [elegido, setElegido] = useState<"fotos" | "link" | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const ovRef = useRef<HTMLDivElement>(null);

  const terminar = () => { marcarVista(rid); urlBienvenida(false); setOpen(false); };
  const lector = useLectorCarta(rid, (m) => { marcarVista(rid); onDone(m); }, terminar, open);
  const { modo, setModo, link, setLink, files, setFiles, paso, error, setError, ref, hayFuente, importar } = lector;

  useEffect(() => { urlBienvenida(true); }, []);

  // «La armo a mano»: el modal vuela hasta el botón «Importar carta» y el botón late.
  function despues() {
    if (paso || sale) return;
    const card = cardRef.current, dest = botonImportar();
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!card || !dest || reducido) { terminar(); dest?.classList.add("q-imp-pulso"); return; }
    setSale(true);
    const a = card.getBoundingClientRect(), b = dest.getBoundingClientRect();
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
    const s = Math.max(b.width / a.width, 0.06);
    ovRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 560, easing: "ease", fill: "forwards" });
    const anim = card.animate([
      { transform: "translate(0,0) scale(1)", opacity: 1, borderRadius: "22px" },
      { transform: `translate(${dx * 0.35}px,${dy * 0.2}px) scale(.55)`, opacity: 1, borderRadius: "28px", offset: 0.45 },
      { transform: `translate(${dx}px,${dy}px) scale(${s},${Math.max(b.height / a.height, 0.03)})`, opacity: 0.15, borderRadius: "60px" },
    ], { duration: 680, easing: "cubic-bezier(.55,0,.25,1)", fill: "forwards" });
    anim.onfinish = () => {
      terminar();
      dest.classList.remove("q-imp-pulso"); void dest.offsetWidth; dest.classList.add("q-imp-pulso");
      setTimeout(() => dest.classList.remove("q-imp-pulso"), 3200);
    };
  }

  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") despues(); };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  });

  if (!open) return <style>{CSS}</style>; // queda montado para el latido del botón
  const elegir = (m: "fotos" | "link") => { setModo(m); setError(null); setElegido(m); if (m === "fotos" && !files.length) ref.current?.click(); };

  return (
    <div ref={ovRef} className="bc-ov" onMouseDown={(e) => { if (e.target === e.currentTarget) despues(); }}>
      <style>{CSS}</style>
      <div ref={cardRef} className="bc" role="dialog" aria-modal="true" aria-labelledby="bc-t">
        <button type="button" className="bc-x" onClick={despues} aria-label="Cerrar" disabled={!!paso}><X /></button>

        <div className={`bc-hero${paso ? " lee" : ""}`} aria-hidden="true">
          <div className="bc-hoja">
            <i className="t" /><i /><i className="c" /><i /><i className="c" /><i className="t" /><i /><i className="c" />
            <span className="bc-scan" />
          </div>
          <div className="bc-mag"><Sparkles /></div>
          <div className="bc-lista">
            {DEMO.map(([n, p], i) => <div key={n} className="bc-it" style={{ ["--d" as string]: `${0.9 + i * 0.35}s` }}><span className="bc-f" /><b>{n}</b><em>{p}</em></div>)}
          </div>
        </div>

        <div className="bc-b">
          {paso ? (
            <div className="bc-lee">
              <h2 id="bc-t">Leyendo tu carta…</h2>
              <p>{paso}</p>
              <div className="bc-bar"><i /></div>
              <small>No cierres esta pestaña. Al terminar verás tus productos acá mismo.</small>
            </div>
          ) : (
            <>
              <div className="bc-k">Bienvenido a tu carta</div>
              <h2 id="bc-t">Trae tu carta en un par de minutos</h2>
              <p className="bc-p">Sube fotos, un PDF o el link de tu carta. Leemos tus productos, precios y categorías por ti, sin tipear nada.{ejemplo && " Reemplaza la carta de ejemplo que te dejamos."}</p>

              <input ref={ref} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { setFiles(Array.from(e.target.files || []).slice(0, 15)); setModo("fotos"); setElegido("fotos"); }} />

              {!elegido ? (
                <div className="bc-ops">
                  <button type="button" className="bc-op" onClick={() => elegir("fotos")}>
                    <span className="bc-oi"><Camera /></span><b>Fotos o PDF</b><small>Sácale fotos a tu carta o sube el PDF</small>
                  </button>
                  <button type="button" className="bc-op" onClick={() => elegir("link")}>
                    <span className="bc-oi"><Link2 /></span><b>Link de tu carta</b><small>Tu web, una carta en línea o un Drive</small>
                  </button>
                </div>
              ) : (
                <div className="bc-form">
                  <button type="button" className="bc-vol" onClick={() => { setElegido(null); setError(null); }}><ArrowLeft />Otra forma</button>
                  {modo === "fotos" ? (
                    <button type="button" className="bc-drop" onClick={() => ref.current?.click()}>
                      <Camera />
                      {files.length
                        ? <><b>{files.length === 1 ? files[0].name : `${files.length} archivos listos`}</b><small>Toca para cambiarlos</small></>
                        : <><b>Elegir fotos o PDF</b><small>Hasta 15 archivos. Que se lean bien los precios.</small></>}
                    </button>
                  ) : (
                    <label className="bc-in"><Link2 /><input type="url" autoFocus placeholder="https://tu-local.cl/carta" value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && hayFuente) importar(); }} /></label>
                  )}
                  <Btn kind="pri" className="bc-go" disabled={!hayFuente} onClick={importar}><Sparkles />Importar mi carta</Btn>
                </div>
              )}
              {error && <p className="q-err">{error}</p>}

              <div className="bc-pie">
                <button type="button" className="bc-man" onClick={despues}>No, gracias, la armo a mano</button>
                <span>Si quieres hacerlo después, te queda el botón <b>Importar carta</b>.</span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const CSS = `
.bc-ov{position:fixed;inset:0;z-index:130;display:grid;place-items:center;padding:20px;background:rgba(23,22,15,.42);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);animation:bc-fade .3s ease both}
.bc{position:relative;width:100%;max-width:540px;max-height:calc(100dvh - 40px);overflow:auto;background:#fff;border-radius:22px;box-shadow:0 30px 80px -20px rgba(23,22,15,.45),0 0 0 1px rgba(23,22,15,.05);animation:bc-in .5s cubic-bezier(.2,.9,.3,1.15) both;transform-origin:center}
.q .bc-x{position:absolute;top:12px;right:12px;z-index:2;width:34px;height:34px;display:grid;place-items:center;border:0;border-radius:50%;background:rgba(255,255,255,.75);color:var(--ink2);cursor:pointer}
.bc-x:hover{background:#fff}.bc-x svg{width:17px;height:17px}
.bc-hero{position:relative;height:184px;display:flex;align-items:center;justify-content:center;gap:22px;overflow:hidden;background:radial-gradient(120% 90% at 50% 0%,#FFE7AE 0%,#FFF4D9 45%,#FFFAF0 100%)}
.bc-hero:after{content:"";position:absolute;inset:auto 0 0;height:40px;background:linear-gradient(transparent,#fff)}
.bc-hoja{position:relative;width:92px;height:122px;padding:14px 12px;background:#fff;border-radius:10px;box-shadow:0 12px 26px -10px rgba(120,80,0,.35);transform:rotate(-6deg);display:flex;flex-direction:column;gap:7px;overflow:hidden}
.bc-hoja i{display:block;height:5px;border-radius:3px;background:#ECE6DA;width:80%}.bc-hoja i.t{background:#E3B24D;width:55%;height:6px;margin-top:3px}.bc-hoja i.c{width:62%}
.bc-scan{position:absolute;left:0;right:0;top:0;height:26px;background:linear-gradient(rgba(254,172,1,0),rgba(254,172,1,.35));border-bottom:2px solid #FEAC01;animation:bc-scan 2.4s ease-in-out infinite}
.bc-mag{width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:#FEAC01;color:#fff;box-shadow:0 0 0 6px rgba(254,172,1,.2),0 8px 20px -6px rgba(254,172,1,.8);animation:bc-lat 1.6s ease-in-out infinite;flex:none}
.bc-mag svg{width:19px;height:19px}
.bc-lista{display:flex;flex-direction:column;gap:6px;width:178px}
.bc-it{display:flex;align-items:center;gap:8px;padding:6px 9px;background:#fff;border-radius:10px;box-shadow:0 6px 16px -8px rgba(120,80,0,.35);font-size:12px;opacity:0;animation:bc-pop 4.8s var(--d) ease infinite}
.bc-it .bc-f{width:18px;height:18px;border-radius:6px;background:linear-gradient(135deg,#FFD27A,#F29A3A);flex:none}
.bc-it b{flex:1;font-weight:600;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.bc-it em{font-style:normal;font-weight:600;color:#A86E00}
.bc-hero.lee .bc-scan{animation-duration:1.2s}.bc-hero.lee .bc-mag{animation-duration:.8s}
.bc-b{padding:6px 28px 24px}
.bc-k{font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#A86E00}
.bc h2{margin:6px 0 8px;font-size:24px;line-height:1.2;font-weight:750;letter-spacing:-.02em;color:var(--ink)}
.bc-p{margin:0 0 18px;font-size:14.5px;line-height:1.55;color:var(--ink3)}
.bc-ops{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.q button.bc-op{display:flex;flex-direction:column;align-items:flex-start;gap:4px;padding:16px;border:0;border-radius:16px;background:#FAF9F7;box-shadow:inset 0 0 0 1px var(--line);cursor:pointer;text-align:left;font:inherit;transition:box-shadow .15s,transform .15s,background .15s}
.q button.bc-op:hover{background:#FFFAF0;box-shadow:inset 0 0 0 1.5px #FEAC01;transform:translateY(-2px)}
.bc-oi{width:38px;height:38px;border-radius:12px;display:grid;place-items:center;background:#FFF1CC;color:#A86E00;margin-bottom:6px}.bc-oi svg{width:19px;height:19px}
.bc-op b{font-size:15px;font-weight:650;color:var(--ink)}.bc-op small{font-size:12.5px;line-height:1.4;color:var(--ink3)}
.bc-form{display:flex;flex-direction:column;gap:10px;animation:bc-fade .25s ease both}
.q button.bc-vol{align-self:flex-start;display:inline-flex;align-items:center;gap:5px;border:0;background:none;padding:0;font:inherit;font-size:13px;color:var(--ink3);cursor:pointer}.bc-vol svg{width:14px;height:14px}.bc-vol:hover{color:var(--ink)}
.q button.bc-drop{display:flex;flex-direction:column;align-items:center;gap:5px;width:100%;padding:22px 16px;border:1.5px dashed #EBCB85;border-radius:16px;background:#FFFCF5;cursor:pointer;font:inherit;text-align:center}
.bc-drop:hover{border-color:#FEAC01}.bc-drop svg{width:22px;height:22px;color:#A86E00}.bc-drop b{font-weight:600;color:var(--ink);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.bc-drop small{color:var(--ink3);font-size:12.5px}
.bc-in{display:flex;align-items:center;gap:8px;padding:0 14px;border-radius:14px;box-shadow:inset 0 0 0 1px var(--pline);background:#fff}
.bc-in:focus-within{box-shadow:inset 0 0 0 1.5px #FEAC01}.bc-in svg{width:17px;height:17px;color:var(--mute);flex:none}
.q .bc-in input{flex:1;min-width:0;border:0;outline:0;padding:13px 0;font:inherit;font-size:15px;background:transparent;color:var(--ink)}
.q .bc-go{justify-content:center;padding:12px 16px;border-radius:12px;font-size:15px}.bc-go:disabled{opacity:.45;cursor:default}
.bc-pie{display:flex;flex-direction:column;align-items:center;gap:4px;margin-top:18px;padding-top:16px;border-top:1px solid var(--line);text-align:center}
.q button.bc-man{border:0;background:none;padding:4px 8px;font:inherit;font-size:14px;font-weight:600;color:var(--ink2);cursor:pointer;border-radius:8px}.bc-man:hover{background:var(--hover)}
.bc-pie span{font-size:12.5px;color:var(--mute)}.bc-pie b{font-weight:600;color:var(--ink3)}
.bc-lee{padding:6px 0 4px;text-align:center}.bc-lee p{margin:0 0 16px;font-size:14px;color:var(--ink3)}.bc-lee small{display:block;margin-top:12px;font-size:12.5px;color:var(--mute)}
.bc-bar{height:6px;border-radius:6px;background:#F4EEE2;overflow:hidden}.bc-bar i{display:block;height:100%;width:40%;border-radius:6px;background:linear-gradient(90deg,#FFD27A,#FEAC01);animation:bc-bar 1.4s ease-in-out infinite}
.q .q-imp-pulso{position:relative;animation:bc-pulso 1s ease-out 3;box-shadow:inset 0 0 0 1.5px #FEAC01!important;background:#FFF8E6!important;color:#8A5A00!important}
@keyframes bc-fade{from{opacity:0}}
@keyframes bc-in{from{opacity:0;transform:translateY(16px) scale(.94)}}
@keyframes bc-scan{0%{transform:translateY(-26px)}50%{transform:translateY(110px)}100%{transform:translateY(-26px)}}
@keyframes bc-lat{50%{transform:scale(1.1);box-shadow:0 0 0 11px rgba(254,172,1,.12),0 8px 20px -6px rgba(254,172,1,.8)}}
@keyframes bc-pop{0%{opacity:0;transform:translateX(-14px) scale(.96)}8%,82%{opacity:1;transform:none}92%,100%{opacity:0;transform:none}}
@keyframes bc-bar{0%{transform:translateX(-100%)}100%{transform:translateX(260%)}}
@keyframes bc-pulso{0%{box-shadow:inset 0 0 0 1.5px #FEAC01,0 0 0 0 rgba(254,172,1,.55)}100%{box-shadow:inset 0 0 0 1.5px #FEAC01,0 0 0 12px rgba(254,172,1,0)}}
@media(max-width:560px){.bc-ov{padding:14px}.bc{border-radius:22px}.bc-hero{height:150px;gap:10px}.bc-hoja{width:62px;height:88px;padding:10px 9px;gap:5px}.bc-mag{width:32px;height:32px}.bc-lista{width:176px}.bc-it{font-size:11.5px}.bc-it:nth-child(4){display:none}.bc-b{padding:4px 20px 20px}.bc h2{font-size:21px}.bc-ops{grid-template-columns:1fr}.q button.bc-op{display:grid;grid-template-columns:38px 1fr;column-gap:12px;row-gap:1px;align-items:center;padding:13px 14px}.bc-op .bc-oi{grid-row:span 2;margin:0}}
@media(prefers-reduced-motion:reduce){.bc,.bc-ov,.bc-scan,.bc-mag,.bc-it,.bc-bar i,.q .q-imp-pulso{animation:none!important}.bc-it{opacity:1}}
`;

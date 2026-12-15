"use client";
import { useEffect, useRef, useState } from "react";

const TXT = ["", "Muy mal", "Mal", "Más o menos", "Bien", "¡Excelente!"];
const STAR = "m12 2.8 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z";

export default function Valorar({ token, ok, local, logo, inicial, guardarInicial, comentario }: {
  token: string; ok: boolean; local: string; logo: string | null; inicial: number; guardarInicial: boolean; comentario: string;
}) {
  const [e, setE] = useState(inicial);
  const [c, setC] = useState(comentario);
  const [estado, setEstado] = useState<"" | "guardando" | "nota" | "listo" | "error">("");
  const hecho = useRef(false);

  const guardar = async (est: number, com?: string) => {
    setEstado("guardando");
    const r = await fetch("/api/public/valorar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ k: token, e: est, c: com ?? c }) }).then((x) => x.ok).catch(() => false);
    setEstado(r ? (com !== undefined ? "listo" : "nota") : "error");
  };
  // La estrella que tocó en el correo se guarda apenas abre la página.
  useEffect(() => { if (guardarInicial && !hecho.current) { hecho.current = true; guardar(inicial); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  return (
    <main className="vq">
      <style>{`
.vq{min-height:100dvh;background:#FAFAF9;color:#57534E;font:15px/1.5 Inter,system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;padding:28px 16px 40px}
.vq *{box-sizing:border-box}
.vq .lg{height:34px;margin-bottom:18px}
.vq .cd{width:100%;max-width:440px;background:#fff;border:1px solid #E7E5E4;border-radius:20px;padding:26px 20px;text-align:center;box-shadow:0 14px 34px -26px rgba(87,83,78,.5)}
.vq .lc{width:60px;height:60px;border-radius:50%;object-fit:cover;border:1px solid #E7E5E4;margin:0 auto 10px;display:block}
.vq h1{font-size:21px;line-height:1.2;margin:0 0 4px;color:#44403C}
.vq p{margin:0;color:#78716C}
.vq .st{display:flex;justify-content:center;gap:4px;margin:18px 0 4px}
.vq .st button{border:0;background:none;padding:3px;cursor:pointer;line-height:0;border-radius:10px}
.vq .st button:focus-visible{outline:3px solid rgba(254,172,1,.4)}
.vq .st path{fill:#E7E5E4;transition:fill .12s}
.vq .st button.on path{fill:#FEAC01}
.vq .tx{font-weight:700;color:#A86E00;min-height:22px}
.vq textarea{width:100%;margin-top:14px;border:1px solid #E7E5E4;border-radius:14px;padding:11px 13px;font:inherit;font-size:16px;color:#57534E;resize:vertical;min-height:84px}
.vq .bt{margin-top:12px;width:100%;height:48px;border:0;border-radius:14px;background:#FEAC01;color:#fff;font:inherit;font-weight:800;font-size:16px;cursor:pointer}
.vq .bt:disabled{opacity:.6}
.vq .ok{margin-top:12px;font-weight:700;color:#15803D}
.vq .er{margin-top:12px;font-weight:600;color:#B91C1C}
.vq a.vl{display:inline-block;margin-top:18px;color:#A86E00;font-weight:700;text-decoration:underline;text-underline-offset:3px}
`}</style>
      <img className="lg" src="/logo.png" alt="QuieroComer" />
      <div className="cd">
        {!ok ? (
          <><h1>Este link ya no sirve</h1><p>Puede que haya expirado. ¡Gracias igual!</p></>
        ) : estado === "listo" ? (
          <><h1>¡Gracias!</h1><p>Tu opinión ayuda a otros a elegir dónde pedir.</p><a className="vl" href="/demo">Ir a QuieroComer</a></>
        ) : (
          <>
            {logo ? <img className="lc" src={logo} alt="" /> : null}
            <h1>¿Cómo salió tu pedido?</h1>
            <p>{local}</p>
            <div className="st" role="radiogroup" aria-label="Estrellas">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} role="radio" aria-checked={e === n} aria-label={`${n} estrella${n > 1 ? "s" : ""}`} className={n <= e ? "on" : ""} onClick={() => { setE(n); guardar(n); }}>
                  <svg width="40" height="40" viewBox="0 0 24 24"><path d={STAR} /></svg>
                </button>
              ))}
            </div>
            <div className="tx">{TXT[e] || "Toca las estrellas"}</div>
            {e ? (
              <>
                <textarea value={c} onChange={(x) => setC(x.target.value)} maxLength={500} placeholder={e >= 4 ? "¿Qué fue lo mejor? (opcional)" : "¿Qué pasó? Cuéntanos para mejorar (opcional)"} aria-label="Comentario" />
                <button className="bt" disabled={estado === "guardando"} onClick={() => guardar(e, c)}>{estado === "guardando" ? "Guardando…" : "Enviar"}</button>
                {estado === "nota" ? <div className="ok">Guardamos tu nota. Si quieres, deja un comentario.</div> : null}
                {estado === "error" ? <div className="er">No pudimos guardar. Prueba de nuevo.</div> : null}
              </>
            ) : null}
          </>
        )}
      </div>
    </main>
  );
}

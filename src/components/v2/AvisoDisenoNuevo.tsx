"use client";
// Aviso de lanzamiento «✨ Nuevo diseño · Renovamos QuieroComer» (decisión 004 · Lanzamiento).
// Tal cual el prototipo (openWelcome) y la captura docs/diseno/capturas/aviso-diseno-nuevo-*.png:
// cabecera ámbar suave, 4 novedades y dos botones: «Hacer el recorrido (2 min)» (marca visto,
// va a Inicio y abre el recorrido, ver Recorrido.tsx) y «Ahora no, ir al inicio» (marca visto
// y va a Inicio). Sin ✕ (la captura no la tiene); Esc lo cierra igual. Sale una sola vez por
// persona, justo después de entrar (vive en AdminLayoutV2, que se pinta después del cargando).
// Quién lo ve y dónde se guarda: ver src/lib/admin/avisoDiseno.ts y /api/panel/aviso-diseno.
// Para verlo de nuevo sin tocar la base: /panel?aviso=diseno-nuevo
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Btn, V2Styles } from "@/components/v2/ui";
import { abrirRecorrido } from "@/components/v2/Recorrido";

const CLAVE_LOCAL = "qc_aviso_diseno_visto"; // respaldo si la migración 08 no está corrida
const leerLocal = (persona: string) => { try { return localStorage.getItem(`${CLAVE_LOCAL}:${persona}`) != null; } catch { return false; } };
const guardarLocal = (persona: string) => { try { localStorage.setItem(`${CLAVE_LOCAL}:${persona}`, new Date().toISOString()); } catch { /* sin almacenamiento */ } };

const NOVEDADES: [string, string, string][] = [
  ["🧭", "Todo en un solo lugar", "Panel y punto de venta juntos, con un menú a la izquierda."],
  ["🍽️", "Mi carta manda en todos tus canales", "Cambias un precio una vez y se ve en todas partes."],
  ["👥", "Tus clientes en una sola ficha", "Lo que compran en tu local, tienda, WhatsApp y menú digital."],
  ["📊", "Reportes y sugerencias", "Te decimos qué mejorar para vender más."],
];

export default function AvisoDisenoNuevo({ basePath = "/panel" }: { basePath?: string }) {
  const router = useRouter();
  const [ver, setVer] = useState(false);
  const persona = useRef<string | null>(null);
  const forzado = useRef(false);

  useEffect(() => {
    // ?aviso=diseno-nuevo lo muestra igual (para probar), sin importar si ya lo vio.
    const u = new URL(window.location.href);
    if (u.searchParams.get("aviso") === "diseno-nuevo") {
      forzado.current = true;
      u.searchParams.delete("aviso");
      window.history.replaceState(null, "", u.pathname + u.search + u.hash);
    }
    let vivo = true;
    let t: ReturnType<typeof setTimeout> | undefined;
    // Pequeña pausa para que se alcance a ver Inicio debajo (como el prototipo).
    const abrir = () => { t = setTimeout(() => { if (vivo) setVer(true); }, 450); };
    fetch("/api/panel/aviso-diseno", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { mostrar?: boolean; persona?: string | null } | null) => {
        if (!vivo) return;
        persona.current = d?.persona || null;
        if (forzado.current) return abrir();
        if (!d?.mostrar) return;
        // Si la base no lo tiene marcado pero este navegador sí (migración 08 sin correr o el
        // guardado falló), no se repite.
        if (d.persona && leerLocal(d.persona)) return;
        abrir();
      })
      .catch(() => { if (vivo && forzado.current) abrir(); });
    return () => { vivo = false; if (t) clearTimeout(t); };
  }, []);

  const cerrar = useCallback((irAInicio: boolean, recorrido = false) => {
    setVer(false);
    if (!forzado.current) {
      if (persona.current) guardarLocal(persona.current);
      fetch("/api/panel/aviso-diseno", { method: "POST", keepalive: true }).catch(() => {});
    }
    if (irAInicio) router.push(basePath);
    // Como el prototipo (weltour): primero Inicio y medio segundo después arranca el recorrido.
    if (recorrido) setTimeout(abrirRecorrido, 500);
  }, [router, basePath]);

  useEffect(() => {
    if (!ver) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") cerrar(false); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [ver, cerrar]);

  if (!ver) return null;
  return (
    <div className="q qa-ov">
      <V2Styles />
      {/* El foco parte en la caja (no en un botón) para que no aparezca un anillo de foco que la captura no tiene. */}
      <div className="qa-box" role="dialog" aria-modal="true" aria-labelledby="qa-titulo" tabIndex={-1} ref={(el) => el?.focus({ preventScroll: true })}>
        <div className="qa-top">
          <span className="qa-pill">✨ Nuevo diseño</span>
          <h3 id="qa-titulo">Renovamos QuieroComer</h3>
          <p>Lo hicimos con mucho cariño para que trabajes más fácil. Tus clientes siguen viendo tu tienda y tu carta igual que siempre.</p>
        </div>
        <ul>
          {NOVEDADES.map(([ico, t, d]) => (
            <li key={t}><span aria-hidden="true">{ico}</span><div><b>{t}</b><small>{d}</small></div></li>
          ))}
        </ul>
        <Btn kind="pri" className="qa-btn" onClick={() => cerrar(true, true)}>Hacer el recorrido (2 min)</Btn>
        <Btn kind="ghost" className="qa-btn qa-gh" onClick={() => cerrar(true)}>Ahora no, ir al inicio</Btn>
      </div>
      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.qa-ov{position:fixed;inset:0;z-index:130;background:rgba(23,22,15,.45);display:grid;place-items:start center;padding:9vh 16px 16px;overflow-y:auto;animation:qaf .18s ease-out}
.qa-box{position:relative;width:min(540px,100%);background:#fff;border-radius:18px;box-shadow:0 24px 60px rgba(23,22,15,.25);padding:20px;text-align:left;animation:qau .22s ease-out;outline:none}
@keyframes qaf{from{opacity:0}}
@keyframes qau{from{transform:translateY(10px);opacity:.4}}
.qa-top{background:linear-gradient(135deg,#FFF4DE,#FDF7EC);border-radius:14px;padding:18px;margin-bottom:14px;text-align:center}
.qa-pill{display:inline-flex;align-items:center;gap:6px;font:600 11px var(--mono);letter-spacing:.06em;text-transform:uppercase;background:var(--amber-tint);color:var(--amber-press);border-radius:999px;padding:4px 10px}
.qa-top h3{font-size:21px;font-weight:700;letter-spacing:-.02em;margin:10px 0 6px;color:var(--ink)}
.qa-top p{color:var(--ink2);margin:0;line-height:1.5}
.qa-box ul{list-style:none;margin:0 0 16px;padding:0;display:grid;gap:10px}
.qa-box li{display:flex;gap:10px;align-items:flex-start}
.qa-box li>span{width:28px;height:28px;border-radius:8px;background:var(--amber-tint2);display:grid;place-items:center;flex:none;font-size:14px}
.qa-box li b{display:block;font-weight:600;color:var(--ink)}.qa-box li small{color:var(--ink3);font-size:12.5px;line-height:1.4}
/* Botones como el prototipo (.btn pri / .btn gh): 100% de ancho, 8 px entre ellos, mismo alto. */
.qa-btn{width:100%;justify-content:center;padding:12px!important;font-size:13.5px;line-height:1.4}
.qa-gh{margin-top:8px;color:var(--ink)!important}
/* Nada negro: sin anillo de foco del navegador; con teclado, anillo gris #57534E. */
.qa-btn:focus{outline:none}.qa-btn:focus-visible{outline:2px solid #F5C9A0;outline-offset:2px}
@media(max-width:600px){
 .qa-ov{padding:6vh 16px 16px}
 .qa-box{padding:16px}
 .qa-top{padding:16px 14px}
 .qa-top p{font-size:14px}
}
@media(prefers-reduced-motion:reduce){.qa-ov,.qa-box{animation:none}}
`;

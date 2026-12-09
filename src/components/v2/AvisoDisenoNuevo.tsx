"use client";
// Aviso de lanzamiento «✨ Nuevo diseño · Renovamos QuieroComer» (decisión 004 · Lanzamiento).
// Tal cual el prototipo (openWelcome) y la captura docs/diseno/capturas/aviso-diseno-nuevo-*.png:
// Rediseño: «Bienvenido a tu nuevo panel», cabecera ámbar con texto blanco, la caja nunca se corta
// (alto máximo de la pantalla y la lista hace scroll), 6 módulos nuevos y «Ver planes y módulos» (va a Mi
// suscripción), «Hacer el recorrido» (marca visto,
// va a Inicio y abre el recorrido, ver Recorrido.tsx) y «Ahora no, ir al inicio» (marca visto
// y va a Inicio). Sin ✕ (la captura no la tiene); Esc lo cierra igual. Sale una sola vez por
// persona, justo después de entrar (vive en AdminLayoutV2, que se pinta después del cargando).
// Quién lo ve y dónde se guarda: ver src/lib/admin/avisoDiseno.ts y /api/panel/aviso-diseno.
// Para verlo de nuevo sin tocar la base: /panel?aviso=diseno-nuevo
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Btn, V2Styles } from "@/components/v2/ui";
import { abrirRecorrido } from "@/components/v2/Recorrido";
import { ArrowRight, Check, Gift, LineChart, Monitor, Package, ShoppingBag, Smartphone, type LucideIcon } from "lucide-react";

const CLAVE_LOCAL = "qc_aviso_diseno_visto_lanz"; // «_lanz»: lo marcado en las pruebas no cuenta // respaldo si la migración 08 no está corrida
const leerLocal = (persona: string) => { try { return localStorage.getItem(`${CLAVE_LOCAL}:${persona}`) != null; } catch { return false; } };
const guardarLocal = (persona: string) => { try { localStorage.setItem(`${CLAVE_LOCAL}:${persona}`, new Date().toISOString()); } catch { /* sin almacenamiento */ } };

const NOVEDADES: [LucideIcon, string, string, boolean][] = [
  [Monitor, "Punto de venta", "Caja, mesas, comandas y cocina", true],
  [ShoppingBag, "Tu tienda online", "Con tu marca y 0% comisión", true],
  [LineChart, "Finanzas", "Flujo de caja y conciliación bancaria", true],
  [Package, "Bodega e inventario", "Stock, recetas, compras y mermas", true],
  [Smartphone, "App propia", "Tu marca en App Store y Google Play", true],
  [Gift, "Loyalty", "Premios para que tus clientes vuelvan", false],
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
    // Dueño (dic 2026): en vez del modal «Bienvenido a tu nuevo panel» se abre directo la portada del
    // recorrido (el ecosistema conectado, ver Recorrido.tsx). Se marca visto al abrirla, para no repetirla.
    const abrir = () => { t = setTimeout(() => { if (vivo) cerrarRef.current(true, true); }, 450); };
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

  const cerrarRef = useRef<(irAInicio: boolean | string, recorrido?: boolean) => void>(() => {});
  const cerrar = useCallback((irAInicio: boolean | string, recorrido = false) => {
    setVer(false);
    if (!forzado.current) {
      if (persona.current) guardarLocal(persona.current);
      fetch("/api/panel/aviso-diseno", { method: "POST", keepalive: true }).catch(() => {});
    }
    if (irAInicio) router.push(typeof irAInicio === "string" ? irAInicio : basePath);
    // Como el prototipo (weltour): primero Inicio y medio segundo después arranca el recorrido.
    if (recorrido) setTimeout(abrirRecorrido, 500);
  }, [router, basePath]);
  cerrarRef.current = cerrar;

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
          <span className="qa-pill">✨ Renovamos QuieroComer</span>
          <h3 id="qa-titulo">Bienvenido a tu<br />nuevo panel</h3>
          <p>Lo rediseñamos para que trabajes más fácil. Y ahora suma nuevos planes y módulos para manejar todo tu restaurante en un solo lugar.</p>
        </div>
        <div className="qa-body">
          <p className="qa-lbl">Lo nuevo que puedes sumar</p>
          <ul>
            {NOVEDADES.map(([Ico, t, d, nuevo]) => (
              <li key={t}><span aria-hidden="true"><Ico /></span><div><b>{t}{nuevo && <em>Nuevo</em>}</b><small>{d}</small></div></li>
            ))}
          </ul>
          <p className="qa-tb"><Check aria-hidden="true" />Tu carta y tu tienda siguen funcionando igual para tus clientes. Lo que ya tienes contratado no cambia.</p>
        </div>
        <div className="qa-foot">
          <Btn kind="pri" className="qa-btn" onClick={() => cerrar(`${basePath}/suscripcion`)}>Ver planes y módulos <ArrowRight aria-hidden="true" /></Btn>
          <Btn kind="ghost" className="qa-btn qa-gh" onClick={() => cerrar(true, true)}>Hacer el recorrido del nuevo panel</Btn>
          <button type="button" className="qa-no" onClick={() => cerrar(true)}>Ahora no</button>
        </div>
      </div>
      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.qa-ov{position:fixed;inset:0;z-index:130;background:rgba(68,64,60,.45);display:grid;place-items:center;padding:16px;overflow:hidden;animation:qaf .18s ease-out}
.qa-box{position:relative;width:min(580px,100%);background:#fff;border-radius:22px;box-shadow:0 30px 80px rgba(68,64,60,.3);overflow:hidden;max-height:calc(100dvh - 32px);display:flex;flex-direction:column;text-align:left;animation:qau .22s ease-out;outline:none}
@keyframes qaf{from{opacity:0}}
@keyframes qau{from{transform:translateY(10px);opacity:.4}}
.qa-top{flex:none;position:relative;padding:26px 26px 24px;background:radial-gradient(120% 140% at 100% 0%,#FFC23D 0%,#F59E0B 45%,#D97706 100%);color:#fff;overflow:hidden}
.qa-top:before,.qa-top:after{content:"";position:absolute;border-radius:50%;background:rgba(255,255,255,.16);pointer-events:none}
.qa-top:before{width:220px;height:220px;right:-70px;top:-90px}.qa-top:after{width:120px;height:120px;right:90px;bottom:-70px;background:rgba(255,255,255,.1)}
.qa-pill{position:relative;display:inline-flex;align-items:center;gap:6px;background:rgba(255,255,255,.95);color:#A86E00;font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;border-radius:999px;padding:5px 11px}
.qa-top h3{position:relative;font-size:27px;line-height:1.15;font-weight:800;letter-spacing:-.025em;margin:14px 0 8px;color:#fff;text-shadow:0 1px 2px rgba(120,60,0,.25)}
.qa-top p{position:relative;margin:0;font-size:14.5px;line-height:1.5;color:#FFF8EB;max-width:430px;text-shadow:0 1px 2px rgba(120,60,0,.2)}
.qa-body{padding:20px 22px 18px;overflow-y:auto;min-height:0;overscroll-behavior:contain}
.qa-lbl{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#A8A29E;margin:0 0 10px}
.qa-box ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:10px}
.qa-box li{display:flex;gap:11px;align-items:flex-start;border:1px solid #EFEDEA;border-radius:14px;padding:12px;background:#FFFDF8}
.qa-box li>span{width:36px;height:36px;border-radius:10px;background:#FFF1D1;color:#B07400;display:grid;place-items:center;flex:none}
.qa-box li>span svg{width:19px;height:19px}
.qa-box li b{display:block;font-size:13.5px;font-weight:650;color:#44403C;margin-top:1px}
.qa-box li em{font-style:normal;font-size:9.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#fff;background:#FEAC01;border-radius:999px;padding:2px 6px;margin-left:6px;vertical-align:2px}
.qa-box li small{display:block;font-size:12px;color:#78716C;line-height:1.35;margin-top:2px}
.qa-foot{flex:none;padding:12px 22px 14px;border-top:1px solid #F1EFEA;background:#fff}
.qa-tb{margin:14px 0 2px;display:flex;gap:10px;align-items:center;background:#FAFAF9;border-radius:12px;padding:10px 12px;font-size:12.5px;color:#78716C;line-height:1.4}
.qa-tb svg{flex:none;color:#A8A29E;width:18px;height:18px}
.qa-btn{width:100%;justify-content:center;gap:8px;padding:13px!important;font-size:14px;line-height:1.4;border-radius:12px!important}
.qa-btn svg{width:17px;height:17px}
.qa-gh{margin-top:8px;color:#57534E!important;box-shadow:inset 0 0 0 1px #E7E5E4}
.qa-no{display:block;margin:10px auto 0;border:0;background:none;font:inherit;font-size:13px;color:#A8A29E!important;cursor:pointer;padding:6px 10px}
.qa-no:hover{color:#78716C!important}
.qa-btn:focus{outline:none}.qa-btn:focus-visible,.qa-no:focus-visible{outline:2px solid #F5C9A0;outline-offset:2px}
@media(max-height:860px){
 .qa-top{padding:20px 24px 18px}.qa-top h3{font-size:24px;margin:10px 0 6px}.qa-top p{font-size:13.5px}
 .qa-body{padding:16px 20px 12px}.qa-box li{padding:9px 11px}.qa-box li>span{width:32px;height:32px}
 .qa-tb{margin:10px 0 0;padding:8px 12px}.qa-foot{padding:10px 20px 10px}.qa-btn{padding:11px!important}.qa-no{margin-top:4px}
}
@media(max-width:560px){
 .qa-ov{padding:12px}.qa-box{max-height:calc(100dvh - 24px)}
 .qa-top{padding:22px 18px 20px}
 .qa-top h3{font-size:23px}
 .qa-body{padding:14px 16px}.qa-foot{padding:10px 16px}
 .qa-box ul{grid-template-columns:1fr;gap:8px}.qa-box li{padding:9px 11px}.qa-box li>span{width:32px;height:32px}
 .qa-top p{font-size:13.5px}
}
@media(prefers-reduced-motion:reduce){.qa-ov,.qa-box{animation:none}}
`;

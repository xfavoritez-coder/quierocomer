"use client";
// Recorrido por la app (decisión 004 · «Recorrido por la app», aprobado por el dueño).
// Tal cual el prototipo docs/diseno/app-unificada-prototipo.html (TOUR, tourGo, tourCard) y las
// capturas docs/diseno/capturas/recorrido-paso-*.png: oscurece la pantalla, ilumina una parte de la
// app real con borde ámbar y al lado muestra una tarjeta que la explica.
//
// Cómo se abre (nunca solo, salvo desde el aviso «Renovamos QuieroComer»):
//  - abrirRecorrido() (lo usan el aviso y «tu usuario › Recorrido por la app» en AdminLayoutV2);
//  - la dirección /panel?recorrido=1.
// Pide al menú (AdminLayoutV2) con el evento "qc:menu" que se muestre completo (sin íconos ni
// secciones contraídas) y, en celular, que abra el cajón; al terminar le pide «restaurar» y el menú
// vuelve a como lo tenía la persona.
// Al terminar o cerrar se registra `tourSeenAt` (POST /api/panel/recorrido, solo para medir; nunca bloquea nada).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { X } from "lucide-react";
import { Btn, V2Styles } from "@/components/v2/ui";

const EVENTO = "qc:recorrido";
/** Abre el recorrido desde cualquier parte del panel nuevo. */
export const abrirRecorrido = () => window.dispatchEvent(new CustomEvent(EVENTO));
/** Le pide algo al menú lateral de AdminLayoutV2 (ver su listener de "qc:menu"). */
const menu = (detail: { abrir?: boolean; expandir?: boolean; restaurar?: boolean }) =>
  window.dispatchEvent(new CustomEvent("qc:menu", { detail }));

const CLAVE_LOCAL = "qc_recorrido_visto"; // respaldo si la migración 08 no está corrida
const MOVIL_MENU = 900; // bajo este ancho el menú es un cajón (CSS de AdminLayoutV2)
const MOVIL_TARJETA = 760; // bajo este ancho la tarjeta va de lado a lado (prototipo tourMob)

type Paso = { sel: string; menu?: boolean; pos?: boolean; t: string; d: React.ReactNode };

// Mismos 9 pasos, títulos y textos que el prototipo (TOUR). Los que no están en pantalla
// (permisos o módulos que el local no tiene) se saltan solos.
const PASOS: Paso[] = [
  { sel: ".v2-side .v2-ws", menu: true, t: "Tu sucursal", d: <>Aquí eliges la sucursal. Cambia <b>toda la app</b>: pedidos, carta, clientes y reportes de esa sucursal, o de todas juntas.</> },
  { sel: ".v2-side .v2-srch", menu: true, t: "Buscar o ir a…", d: <>Escribe el nombre de una pantalla y llegas al tiro.</> },
  { sel: '.v2-side [data-tour="carta"]', menu: true, t: "Mi carta", d: <>Tu carta manda en <b>todos tus canales</b>: cambias un precio o agotas un plato una vez y se ve en el local, la tienda, el menú digital y las apps.</> },
  // Pasos 4 y 5 del prototipo: viven dentro del punto de venta (/panel/punto-de-venta). El recorrido
  // abre el POS, espera a que se vean las pestañas o la franja de tiempos y las ilumina; si no
  // aparecen (sin Mesas, sin permiso de tiempos) el paso se salta.
  { sel: '[data-tour="pos-pestanas"]', pos: true, t: "Punto de venta", d: <>Todos tus pedidos en un solo tablero: mesas, retiro, delivery, tienda online, WhatsApp y apps. <b>Todos</b>, <b>Pedidos</b> o <b>Mesas</b>, como prefieras.</> },
  { sel: '[data-tour="pos-tiempos"]', pos: true, t: "Tiempos de entrega", d: <>Tócalos para cambiarlos en un segundo. Tus clientes ven el tiempo nuevo al tiro en la tienda y el menú.</> },
  { sel: '.v2-side [data-tour="clientes"]', menu: true, t: "Clientes", d: <>Una ficha por cliente con todo lo que hace en tu local, tienda, WhatsApp y menú digital. Ves quién vuelve y a quién recuperar.</> },
  { sel: '.v2-side [data-tour="reportes"]', menu: true, t: "Reportes", d: <>Cuánto vendes, qué platos dejan más y cómo van tus canales. En <b>✨ Sugerencias</b> te decimos qué hacer para vender más.</> },
  { sel: '.v2-side [data-sec="Canales de venta"]', menu: true, t: "Canales de venta", d: <>Tu tienda online, menú digital, WhatsApp y app. Con <b>↗</b> los abres tal como los ve tu cliente.</> },
  { sel: ".v2-side .v2-me", menu: true, t: "Tu usuario", d: <>Tu perfil y cerrar sesión. Si tienes dudas, <b>Soporte</b> está justo arriba. Aquí mismo, en <b>Recorrido por la app</b>, puedes repetir este recorrido cuando quieras.</> },
];

const visible = (el: Element | null): el is HTMLElement => !!el && (el as HTMLElement).getClientRects().length > 0;

export default function Recorrido({ basePath = "/panel" }: { basePath?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // null = cerrado · -1 = pantalla inicial · 0..N-1 = pasos · N = final
  const [paso, setPaso] = useState<number | null>(null);
  const [lista, setLista] = useState<Paso[]>([]);
  const [blanco, setBlanco] = useState<HTMLElement | null>(null);
  const [ancho, setAncho] = useState(1200);
  const pasoRef = useRef<number | null>(null);
  const dirRef = useRef(1);
  const listaRef = useRef<Paso[]>([]);
  const spotRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  pasoRef.current = paso;
  listaRef.current = lista;

  const iniciar = useCallback(() => {
    if (pasoRef.current != null) return;
    // Menú completo para saber qué pasos existen de verdad (permisos y módulos del local).
    menu({ expandir: true });
    setAncho(window.innerWidth);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const hayPos = !!document.querySelector('.v2-side [data-tour="pos"]');
      const l = PASOS.filter((p) => (p.pos ? hayPos : !!document.querySelector(p.sel)));
      dirRef.current = 1;
      setLista(l);
      setBlanco(null);
      setPaso(-1);
    }, 80);
  }, []);

  const terminar = useCallback((irAInicio: boolean) => {
    clearTimeout(timer.current);
    setPaso(null);
    setBlanco(null);
    menu({ restaurar: true });
    try { localStorage.setItem(CLAVE_LOCAL, new Date().toISOString()); } catch { /* sin almacenamiento */ }
    fetch("/api/panel/recorrido", { method: "POST", keepalive: true }).catch(() => {});
    if (irAInicio && pathname !== basePath) router.push(basePath);
  }, [pathname, basePath, router]);

  const ir = useCallback((n: number) => {
    const l = listaRef.current;
    clearTimeout(timer.current);
    if (n < 0) { setBlanco(null); setPaso(-1); return; }
    if (n >= l.length) { setBlanco(null); setPaso(l.length); return; }
    const st = l[n];
    let espera = 60;
    // En celular el menú es un cajón: se abre solo cuando el paso es del menú.
    const movil = window.innerWidth <= MOVIL_MENU;
    const cajonAbierto = !!document.querySelector(".v2-side.mob");
    const quiereCajon = movil && !!st.menu;
    if (movil && cajonAbierto !== quiereCajon) { menu({ abrir: quiereCajon }); espera = 260; }
    if (spotRef.current) spotRef.current.style.opacity = "0";
    if (cardRef.current) cardRef.current.style.opacity = "0";
    const enPos = window.location.pathname.startsWith(`${basePath}/punto-de-venta`);
    if (st.pos && !enPos) { router.push(`${basePath}/punto-de-venta`); espera = 300; }
    // Los pasos del POS esperan hasta 6 s a que cargue el tablero.
    let intentos = st.pos ? 40 : 0;
    const mostrar = () => {
      if (pasoRef.current == null) return;
      const el = document.querySelector(st.sel);
      if (!visible(el) && intentos-- > 0) { timer.current = setTimeout(mostrar, 150); return; }
      if (!visible(el)) { ir(n + dirRef.current); return; }
      el.scrollIntoView({ block: "nearest" });
      setBlanco(el);
      setPaso(n);
    };
    timer.current = setTimeout(mostrar, espera);
  }, [basePath, router]);

  // Desde el aviso o el menú del usuario.
  useEffect(() => {
    const h = () => iniciar();
    window.addEventListener(EVENTO, h);
    return () => window.removeEventListener(EVENTO, h);
  }, [iniciar]);

  // Dirección propia: /panel?recorrido=1
  useEffect(() => {
    if (searchParams?.get("recorrido") !== "1") return;
    const u = new URL(window.location.href);
    u.searchParams.delete("recorrido");
    window.history.replaceState(null, "", u.pathname + u.search + u.hash);
    iniciar();
  }, [searchParams, iniciar]);

  // Teclado: Esc cierra; flechas avanzan y retroceden. Mientras corre no se toca la app ([ y Ctrl K tampoco).
  useEffect(() => {
    if (paso == null) return;
    const h = (e: KeyboardEvent) => {
      const n = pasoRef.current;
      if (n == null) return;
      if (e.key === "Escape") terminar(false);
      else if (e.key === "ArrowRight") { dirRef.current = 1; ir(n + 1); }
      else if (e.key === "ArrowLeft" && n > -1) { dirRef.current = -1; ir(n - 1); }
      else if (!(e.key === "[" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k"))) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [paso != null, ir, terminar]); // eslint-disable-line react-hooks/exhaustive-deps

  // Al cambiar el tamaño de la ventana se vuelve a ubicar.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (paso == null) return;
    const h = () => { setAncho(window.innerWidth); setTick((t) => t + 1); };
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, [paso != null]); // eslint-disable-line react-hooks/exhaustive-deps

  const N = lista.length;
  const centrada = paso == null || paso < 0 || paso >= N || !blanco;
  const hoja = !centrada && ancho <= MOVIL_TARJETA;

  // Ubica el foco y la tarjeta (mismas cuentas que tourCard del prototipo).
  useLayoutEffect(() => {
    const sp = spotRef.current, c = cardRef.current;
    if (paso == null || !sp || !c) return;
    const W = window.innerWidth, H = window.innerHeight;
    if (!centrada && blanco) {
      const r = blanco.getBoundingClientRect(), pad = 6;
      // El marco no se sale de la pantalla (la franja de tiempos va pegada arriba).
      const L = Math.max(2, r.left - pad), T0 = Math.max(2, r.top - pad);
      const R = Math.min(W - 2, r.right + pad), B = Math.min(H - 2, r.bottom + pad);
      Object.assign(sp.style, { left: L + "px", top: T0 + "px", width: R - L + "px", height: B - T0 + "px" });
      const ch = c.offsetHeight || 200;
      if (W <= MOVIL_TARJETA) {
        // Pegada a lo iluminado: debajo o, si no cabe, encima; nunca pegada al borde de abajo (110 px libres).
        let T = r.bottom + 14;
        if (T + ch > H - 16) T = r.top - ch - 14;
        T = Math.max(12, Math.min(T, H - ch - 110));
        Object.assign(c.style, { top: T + "px", left: "", bottom: "", right: "" });
      } else {
        // Computador: a la derecha del menú si lo iluminado es del menú; si no, debajo o encima (90 px libres abajo).
        const cw = 340;
        const enMenu = !!blanco.closest(".v2-side");
        let L = r.right + 16, T = r.top + r.height / 2 - ch / 2;
        if (!enMenu || L + cw > W - 12) {
          L = Math.max(12, Math.min(r.left + r.width / 2 - cw / 2, W - cw - 12));
          T = r.bottom + 14;
          if (T + ch > H - 12) T = r.top - ch - 14;
        }
        T = Math.max(12, Math.min(T, H - ch - 90));
        Object.assign(c.style, { left: L + "px", top: T + "px", bottom: "", right: "" });
      }
    } else {
      Object.assign(sp.style, { left: "", top: "", width: "", height: "" });
      Object.assign(c.style, { left: "", top: "", bottom: "", right: "" });
    }
    sp.style.opacity = "1";
    c.style.opacity = "1";
    const b = c.querySelector<HTMLButtonElement>("[data-sig]");
    b?.focus({ preventScroll: true });
  });

  if (paso == null) return null;
  const siguiente = () => { dirRef.current = 1; ir(paso + 1); };
  const atras = () => { dirRef.current = -1; ir(paso - 1); };
  const cerrarX = <button type="button" className="qt-fx" onClick={() => terminar(false)} aria-label="Cerrar recorrido"><X /></button>;

  return (
    <div className="q qt">
      <V2Styles />
      {/* Mientras corre el recorrido no se puede tocar la app. */}
      <div className="qt-blk" />
      <div ref={spotRef} className={`qt-spot${centrada ? " full" : ""}`} />
      <div ref={cardRef} className={`qt-card${centrada ? " cen" : ""}${hoja ? " hoja" : ""}`} role="dialog" aria-live="polite" aria-label="Recorrido por la app">
        {paso === -1 ? (
          <>
            {cerrarX}
            <div className="qt-e">🧭</div>
            <h3>Conoce tu nueva app en 2 minutos</h3>
            <p>Te mostramos dónde está cada cosa, paso a paso, sobre tu propia app. Son {N} pasos y puedes salir cuando quieras.</p>
            <div className="qt-b"><Btn kind="ghost" onClick={() => terminar(false)}>Ahora no</Btn><Btn kind="pri" data-sig onClick={siguiente}>Empezar</Btn></div>
          </>
        ) : paso >= N ? (
          <>
            {cerrarX}
            <div className="qt-e">🎉</div>
            <h3>¡Listo! Ya conoces lo principal</h3>
            <p>Puedes repetirlo cuando quieras desde <b>tu usuario › Recorrido por la app</b>. Si algo no lo encuentras, escríbenos por WhatsApp.</p>
            <div className="qt-b"><Btn kind="ghost" onClick={atras}>Atrás</Btn><Btn kind="pri" data-sig onClick={() => terminar(true)}>Terminar</Btn></div>
          </>
        ) : (
          <>
            {cerrarX}
            <div className="qt-n">Paso {paso + 1} de {N}</div>
            <h3>{lista[paso].t}</h3>
            <p>{lista[paso].d}</p>
            <div className="qt-b">
              <div className="qt-dots" aria-hidden="true">{lista.map((_, i) => <i key={i} className={i === paso ? "on" : i < paso ? "ok" : ""} />)}</div>
              <span style={{ flex: 1 }} />
              {paso > 0 && <Btn kind="ghost" className="sm" onClick={atras}>Atrás</Btn>}
              <Btn kind="pri" className="sm" data-sig onClick={siguiente}>{paso === N - 1 ? "Terminar" : "Siguiente"}</Btn>
            </div>
          </>
        )}
      </div>
      <style>{CSS}</style>
    </div>
  );
}

// CSS del prototipo (#tblk, #tspot, #tcard, .tdots) con prefijo qt-.
const CSS = `
.qt-blk{position:fixed;inset:0;z-index:95}
.qt-spot{position:fixed;z-index:96;border-radius:12px;box-shadow:0 0 0 3px var(--amber),0 0 0 9999px rgba(28,25,23,.6);pointer-events:none;transition:all .25s ease,opacity .15s}
.qt-spot.full{left:-2px;top:-2px;width:1px;height:1px;box-shadow:0 0 0 9999px rgba(28,25,23,.6)}
.qt-card{position:fixed;z-index:97;width:340px;background:#fff;border-radius:16px;padding:18px 18px 14px;box-shadow:0 20px 50px -12px rgba(0,0,0,.35);transition:opacity .15s,top .25s,left .25s;text-align:left}
.qt-card.cen{left:50%!important;top:50%!important;transform:translate(-50%,-50%);width:min(400px,calc(100vw - 32px));text-align:center;padding:26px 22px 18px}
.qt-card.hoja{left:10px!important;right:10px;width:auto;transform:none}
.qt .qt-fx{position:absolute;top:10px;right:10px;width:30px;height:30px;border-radius:8px;display:grid;place-items:center;color:var(--ink3)}
.qt .qt-fx:hover{background:#F1EFEA;color:var(--ink2)}.qt-fx svg{width:16px;height:16px}
.qt-card h3{margin:0 0 6px;font-size:17px;font-weight:700;letter-spacing:-.01em;padding-right:26px;color:var(--ink)}
.qt-card.cen h3{font-size:20px;padding:0 10px}
.qt-card p{margin:0 0 14px;color:var(--ink2);font-size:14px;line-height:1.5}.qt-card p b{color:var(--ink)}
.qt-e{font-size:34px;margin-bottom:6px;line-height:1.2}
.qt-n{font:600 11px var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--amber-press);margin-bottom:4px}
.qt-b{display:flex;align-items:center;gap:8px}
.qt-card.cen .qt-b{justify-content:center}.qt-card.cen .qt-b .q-btn{flex:1;justify-content:center}
.qt-b .q-btn{padding:8px 14px;font-size:13.5px}
.qt-b .q-btn.sm{padding:5px 10px;font-size:12.5px}
.qt-dots{display:flex;gap:4px}.qt-dots i{width:6px;height:6px;border-radius:99px;background:#E7E5E4;transition:all .2s}
.qt-dots i.ok{background:#F2C27A}.qt-dots i.on{width:16px;background:var(--amber)}
/* Nada negro: sin anillo de foco del navegador; con teclado, anillo gris #57534E. */
.qt button:focus{outline:none}.qt button:focus-visible{outline:2px solid #F5C9A0;outline-offset:2px}
@media(max-width:${MOVIL_TARJETA}px){.qt-card p{font-size:15px}.qt-card h3{font-size:18px}}
@media(prefers-reduced-motion:reduce){.qt-spot,.qt-card{transition:opacity .15s}}
`;

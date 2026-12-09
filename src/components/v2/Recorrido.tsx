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
// Se registra al empezar, terminar o cerrar (POST /api/panel/recorrido, solo para medir en admin; nunca bloquea nada).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BarChart3, Bike, BookOpen, Check, ChefHat, Heart, LayoutGrid, Megaphone, MessageCircle, Monitor, Package, Plus, QrCode, Store, X, Zap } from "lucide-react";
import { usePanelSession } from "@/lib/admin/usePanelSession";
import { Btn, V2Styles } from "@/components/v2/ui";

const EVENTO = "qc:recorrido";
/** Abre el recorrido desde cualquier parte del panel nuevo. */
export const abrirRecorrido = () => window.dispatchEvent(new CustomEvent(EVENTO));
/** Le pide algo al menú lateral de AdminLayoutV2 (ver su listener de "qc:menu"). */
const menu = (detail: { abrir?: boolean; expandir?: boolean; restaurar?: boolean }) =>
  window.dispatchEvent(new CustomEvent("qc:menu", { detail }));

let recorridoPorUrlUsado = false; // ver «Dirección propia» más abajo
const CLAVE_LOCAL = "qc_recorrido_visto"; // respaldo si la migración 08 no está corrida
const MOVIL_MENU = 900; // bajo este ancho el menú es un cajón (CSS de AdminLayoutV2)
const MOVIL_TARJETA = 760; // bajo este ancho la tarjeta va de lado a lado (prototipo tourMob)

type Paso = { sel: string; menu?: boolean; pos?: boolean; t: string; d: React.ReactNode };

// Pasos cortos con lo más importante (dueño, dic 2026). Solo se muestran los que el local tiene activos:
// un grupo con «Activar» (.v2-lock) no cuenta, y los que no están en pantalla (permisos) se saltan solos.
const ACTIVO = ":not(.v2-lock)";
const PASOS: Paso[] = [
  { sel: ".v2-side .v2-ws", menu: true, t: "Tu local y tus sucursales", d: <>Aquí eliges el local y cambia <b>toda la app</b>. Si tienes más de uno, es <b>multisucursal</b>: pasas de una sucursal a otra o ves <b>todas juntas</b>, con ventas, pedidos y reportes sumados. Cada local con su carta, su caja y su equipo, en una sola cuenta.</> },
  { sel: `.v2-side [data-tour="carta"]${ACTIVO}`, menu: true, t: "Mi carta", d: <>Tu carta manda en <b>todos tus canales</b>: cambias un precio o agotas un plato una vez y se ve en todas partes.</> },
  { sel: `.v2-side [data-tour="reportes"]${ACTIVO}`, menu: true, t: "Reportes", d: <>Cuánto vendes, qué platos dejan más y cómo van tus canales. En <b>✨ Sugerencias</b> te decimos qué hacer para vender más.</> },
  { sel: `.v2-side [data-tour="clientes"]${ACTIVO}`, menu: true, t: "Clientes", d: <>Una ficha por cliente con todo lo que hace en tu local y tus canales. Ves quién vuelve y a quién recuperar.</> },
  // Dentro del punto de venta (/panel/punto-de-venta): solo si el local lo tiene activo.
  { sel: '[data-tour="pos-pestanas"]', pos: true, t: "Punto de venta", d: <>Todos tus pedidos en un solo tablero: retiro, delivery, tienda online, WhatsApp y apps.</> },
  { sel: `.v2-side [data-tour="masmod"]${ACTIVO}`, menu: true, t: "Más módulos", d: <>¿Quieres sumar algo nuevo, como Tienda online, Loyalty o Inventario? Lo activas aquí cuando quieras, y también desde los que dicen <b>Activar</b> en el menú.</> },
];

const visible = (el: Element | null): el is HTMLElement => !!el && (el as HTMLElement).getClientRects().length > 0;

export default function Recorrido({ basePath = "/panel" }: { basePath?: string }) {
  const router = useRouter();
  const { restaurants, selectedRestaurantId } = usePanelSession();
  const local = restaurants.find((r) => r.id === selectedRestaurantId) || restaurants[0];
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
      const hayPos = !!document.querySelector('.v2-side [data-tour="pos"]:not(.v2-lock)');
      const l = PASOS.filter((p) => (p.pos ? hayPos : !!document.querySelector(p.sel)));
      dirRef.current = 1;
      setLista(l);
      setBlanco(null);
      setPaso(-1);
    }, 80);
  }, []);

  // Para medir en admin (ficha del cliente): inicio, fin o en qué paso lo cerró. Nunca bloquea nada.
  const registrar = (evento: "inicio" | "fin" | "cerrado", pasoN?: number) =>
    fetch("/api/panel/recorrido", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ evento, paso: pasoN }) }).catch(() => {});

  const terminar = useCallback((irAInicio: boolean) => {
    const p = pasoRef.current;
    if (p != null) registrar(irAInicio ? "fin" : "cerrado", p < 0 ? 0 : p + 1);
    clearTimeout(timer.current);
    setPaso(null);
    setBlanco(null);
    menu({ restaurar: true });
    try { localStorage.setItem(CLAVE_LOCAL, new Date().toISOString()); } catch { /* sin almacenamiento */ }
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

  // Dirección propia: /panel?recorrido=1. Se usa una sola vez por carga de página: el menú (y con él este
  // componente) se vuelve a montar al navegar, y si el router aún tenía el ?recorrido=1 el recorrido
  // partía de nuevo al apretar «Terminar» (loop). Además se quita de la dirección con el router.
  useEffect(() => {
    if (searchParams?.get("recorrido") !== "1") return;
    const u = new URL(window.location.href);
    u.searchParams.delete("recorrido");
    router.replace(u.pathname + u.search + u.hash, { scroll: false });
    if (recorridoPorUrlUsado) return;
    recorridoPorUrlUsado = true;
    iniciar();
  }, [searchParams, iniciar, router]);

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
  const siguiente = () => { if (paso === -1) registrar("inicio"); dirRef.current = 1; ir(paso + 1); };
  const atras = () => { dirRef.current = -1; ir(paso - 1); };
  const cerrarX = <button type="button" className="qt-fx" onClick={() => terminar(false)} aria-label="Cerrar recorrido"><X /></button>;

  return (
    <div className="q qt">
      <V2Styles />
      {/* Mientras corre el recorrido no se puede tocar la app. */}
      <div className="qt-blk" />
      <div ref={spotRef} className={`qt-spot${centrada ? " full" : ""}`} />
      <div ref={cardRef} className={`qt-card${centrada ? " cen" : ""}${hoja ? " hoja" : ""}${paso != null && (paso < 0 || paso >= N) ? " big" : ""}${paso === -1 ? " intro" : ""}`} role="dialog" aria-live="polite" aria-label="Recorrido por la app">
        {paso === -1 ? (
          // Bienvenida «Renovamos tu panel» (dueño, dic 2026): red de módulos conectados entre sí y con el
          // local al centro (su logo y su nombre), sobre fondo oscuro; abajo tres puntos y los botones.
          <>
            <div className="qt-art">
              {cerrarX}
              <Red movil={ancho < 600} logo={local?.logoUrl || null} nombre={local?.name || "Tu restaurante"} />
              <div className="qt-tt">
                <span className="qt-ey"><i><img src="/logo.png" alt="" /></i>Renovamos tu panel</span>
                <b>Todo tu restaurante, ahora conectado</b>
              </div>
            </div>
            <div className="qt-ib">
              <ul className="qt-pts">
                <li><span><LayoutGrid /></span><div><b>Todo en un solo lugar</b>Ventas, carta, pedidos y clientes.</div></li>
                <li><span><Zap /></span><div><b>Más rápido y simple</b>Encuentra todo en menos clics.</div></li>
                <li><span><Plus /></span><div><b>Módulos nuevos</b>Inventario, finanzas, loyalty y más.</div></li>
              </ul>
              <div className="qt-b"><Btn kind="ghost" onClick={() => terminar(false)}>Ahora no</Btn><Btn kind="pri" data-sig onClick={siguiente}>Empezar recorrido →</Btn></div>
            </div>
          </>
        ) : paso >= N ? (
          <>
            {cerrarX}
            <Conectado logo={local?.logoUrl || null} nombre={local?.name || "Tu restaurante"} />
            <span className="qt-pill">Todo conectado</span>
            <h3>Desde ahora, tu restaurante está todo conectado</h3>
            <p>Bienvenido a tu nuevo <b>ecosistema gastronómico</b>: cada venta, plato y cliente, en un solo lugar.</p>
            <div className="qt-b"><Btn kind="ghost" onClick={atras}>Atrás</Btn><Btn kind="pri" data-sig onClick={() => terminar(true)}>¡Listo!</Btn></div>
            <small className="qt-rep">Puedes repetirlo desde tu usuario › Recorrido por la app.</small>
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

// ── Intro: una red donde todo se conecta. El local al centro (su logo y nombre); cada módulo se une al local,
// a sus vecinos y a otros del otro lado; por las líneas viajan pulsos y el módulo brilla cuando le llega uno.
const RED: [React.ComponentType<{ className?: string }>, string][] = [
  [Monitor, "Punto de venta"], [ChefHat, "Cocina"], [Package, "Inventario"], [BarChart3, "Reportes"], [Megaphone, "Marketing"],
  [Heart, "Loyalty"], [MessageCircle, "WhatsApp"], [Bike, "Delivery"], [Store, "Tienda online"], [QrCode, "Carta QR"],
];
const iniciales = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "QC";
function Red({ movil, logo, nombre }: { movil: boolean; logo: string | null; nombre: string }) {
  const W = 480, H = movil ? 400 : 412, CX = 240, CY = movil ? 138 : 148;
  const rx = movil ? 158 : 190, ry = movil ? 92 : 98;
  const pts = RED.map((_, i) => { const a = (i / RED.length) * Math.PI * 2 - Math.PI / 2; return [CX + Math.cos(a) * rx, CY + Math.sin(a) * ry]; });
  const n = pts.length;
  const aristas: [number, number, boolean][] = [];
  for (let i = 0; i < n; i++) { aristas.push([i, (i + 1) % n, true], [i, (i + 2) % n, false]); if (i % 2 === 0) aristas.push([i, (i + 4) % n, false]); }
  return (
    <div className="qt-red" style={{ height: H }} aria-hidden="true">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <defs><linearGradient id="qtgr"><stop offset="0" stopColor="#FEAC01" stopOpacity=".1" /><stop offset="1" stopColor="#FFD27A" /></linearGradient></defs>
        {aristas.map(([a, b, r], k) => {
          const [x1, y1] = pts[a], [x2, y2] = pts[b];
          const mx = (x1 + x2) / 2 + (CX - (x1 + x2) / 2) * .18, my = (y1 + y2) / 2 + (CY - (y1 + y2) / 2) * .18;
          const d = `M${x1} ${y1}Q${mx} ${my} ${x2} ${y2}`;
          return <g key={k}>
            <path d={d} className={`qt-nn${r ? " r" : ""}`} />
            {k % 2 === 0 && <circle r="2.2" className="qt-pz"><animateMotion dur={`${2.6 + (k % 5) * .55}s`} begin={`${(k * .37) % 3}s`} repeatCount="indefinite" path={k % 4 ? d : `M${x2} ${y2}Q${mx} ${my} ${x1} ${y1}`} /></circle>}
          </g>;
        })}
        {pts.map(([x, y], i) => <g key={i}>
          <path d={`M${CX} ${CY}L${x} ${y}`} className="qt-nc" />
          <circle r="2.8" className="qt-dot"><animateMotion dur={`${2 + (i % 3) * .6}s`} begin={`${i * .25}s`} repeatCount="indefinite" path={i % 2 ? `M${x} ${y}L${CX} ${CY}` : `M${CX} ${CY}L${x} ${y}`} /></circle>
        </g>)}
      </svg>
      {pts.map(([x, y], i) => { const [I, t] = RED[i]; return (
        <span key={t} className={`qt-md${i === 0 ? " on" : ""}`} style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` }}>
          <i style={{ animationDelay: `${i * .37}s` }}><I /></i><b>{t}</b>
        </span>
      ); })}
      <span className="qt-lc" style={{ top: `${(CY / H) * 100}%` }}>
        <i title={nombre}>{logo ? <img src={logo} alt={nombre} /> : <em>{iniciales(nombre)}</em>}</i>
      </span>
    </div>
  );
}
// ── Final: los módulos giran en órbitas alrededor del restaurante y se «encienden» con una onda y chispas.
function Conectado({ logo, nombre }: { logo: string | null; nombre: string }) {
  const orbitas: [number, React.ComponentType<{ className?: string }>[]][] = [
    [62, [Monitor, QrCode, MessageCircle]],
    [100, [ChefHat, Store, Heart, BarChart3]],
    [138, [Package, Bike, Megaphone, BookOpen, Store]],
  ];
  return (
    <div className="qt-fin" aria-hidden="true">
      {[0, 1, 2].map((k) => <span key={k} className="qt-wave" style={{ animationDelay: `${.6 + k * .9}s` }} />)}
      {orbitas.map(([r, ics], k) => (
        <div key={k} className={`qt-orb o${k}`} style={{ width: r * 2, height: r * 2 }}>
          {ics.map((I, i) => { const a = (i / ics.length) * 360 + k * 25; return (
            <span key={i} className="qt-sat" style={{ transform: `rotate(${a}deg) translate(${r}px) rotate(${-a}deg)`, animationDelay: `${.2 + k * .15 + i * .06}s` }}><i className={`qt-cr o${k}`}><I /></i></span>
          ); })}
        </div>
      ))}
      {Array.from({ length: 14 }).map((_, i) => <span key={i} className="qt-spk" style={{ ["--a" as string]: `${i * (360 / 14)}deg`, animationDelay: `${.45 + (i % 3) * .05}s` }} />)}
      {/* Al centro, el logo del local; arriba, el check de «listo». */}
      <span className="qt-core">{logo ? <img src={logo} alt="" /> : <em>{iniciales(nombre)}</em>}<i className="qt-ok"><Check /></i></span>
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
.qt-n{font:600 11px var(--mono);letter-spacing:.06em;text-transform:uppercase;color:var(--amber-ink);margin-bottom:4px}
.qt-b{display:flex;align-items:center;gap:8px}
.qt-card.cen .qt-b{justify-content:center}.qt-card.cen .qt-b .q-btn{flex:1;justify-content:center}
.qt-b .q-btn{padding:8px 14px;font-size:13.5px}
.qt-b .q-btn.sm{padding:5px 10px;font-size:12.5px}
.qt-dots{display:flex;gap:4px}.qt-dots i{width:6px;height:6px;border-radius:99px;background:#E7E5E4;transition:all .2s}
.qt-dots i.ok{background:#FBD786}.qt-dots i.on{width:16px;background:var(--amber)}
/* Nada negro: sin anillo de foco del navegador; con teclado, anillo gris #57534E. */
.qt button:focus{outline:none}.qt button:focus-visible{outline:2px solid #F5C9A0;outline-offset:2px}
@media(max-width:${MOVIL_TARJETA}px){.qt-card p{font-size:15px}.qt-card h3{font-size:18px}}
/* Intro y final: tarjeta grande, cálida y oscura (sin negro: tonos #57534E). */
.qt-card.big{width:min(580px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;padding:0 26px 22px;background:radial-gradient(120% 70% at 50% 18%,#6B5A3A 0%,#4A443E 48%,#3F3A36 100%);color:#fff}
.qt-card.big h3{color:#fff;font-size:24px;font-weight:800;letter-spacing:-.025em;line-height:1.2;margin:4px auto 8px;max-width:440px}
.qt-card.big p{color:#E7E1D8;max-width:440px;margin:0 auto 18px}.qt-card.big p b{color:#FFD27A}
.qt-card.big .qt-fx{color:#D6CFC4;z-index:2}.qt-card.big .qt-fx:hover{background:rgba(255,255,255,.1);color:#fff}
.qt-card.big .q-ghost{background:rgba(255,255,255,.08)!important;box-shadow:inset 0 0 0 1px rgba(255,255,255,.18);color:#F5F0E8!important}
.qt-card.big .q-ghost:hover{background:rgba(255,255,255,.14)!important}
.qt-card.big .qt-b .q-btn{padding:11px 16px;font-size:14.5px}
.qt-pill{display:inline-block;font-size:12px;font-weight:700;color:#FFD27A;background:rgba(254,172,1,.14);box-shadow:inset 0 0 0 1px rgba(254,172,1,.35);border-radius:99px;padding:4px 11px}
.qt-rep{display:block;margin-top:12px;font-size:12px;color:#BDB4A7}
.qt-eco{position:relative;width:100%;aspect-ratio:520/300;margin:14px 0 8px}
.qt-eco>svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.qt-glow{transform-origin:260px 150px;animation:qtGlow 3.2s ease-in-out infinite}
.qt-ln{stroke:#FEAC01;stroke-width:1.2;stroke-dasharray:4 5;fill:none;opacity:0;animation:qtLn .7s ease forwards,qtFlow 1.4s linear infinite}
.qt-ln2{stroke:#FEAC01;stroke-width:.8;fill:none;opacity:0;stroke-dasharray:420;stroke-dashoffset:420;animation:qtDraw 1.6s ease forwards}
.qt-dot{fill:#FFD27A;filter:drop-shadow(0 0 3px #FEAC01)}
.qt-nd,.qt-ctr{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:5px}
.qt-nd{opacity:0;animation:qtPop .5s cubic-bezier(.3,1.5,.5,1) forwards}
.qt-nd i{width:38px;height:38px;border-radius:11px;background:rgba(87,83,78,.85);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14),0 6px 14px -6px rgba(0,0,0,.4);display:grid;place-items:center;color:#EDE7DD}
.qt-nd.pri i{background:#FEAC01;color:#fff;box-shadow:0 0 0 5px rgba(254,172,1,.2),0 0 22px rgba(254,172,1,.6)}
.qt-nd i svg{width:18px;height:18px}
.qt-nd b{font-size:10.5px;font-weight:600;color:#D9D1C5;white-space:nowrap}
.qt-ctr{z-index:1;animation:qtCtr .8s cubic-bezier(.3,1.4,.5,1) both}
.qt-ctr i{width:78px;height:78px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#6E655C,#4A443E);box-shadow:0 0 0 2px #FEAC01,0 0 0 9px rgba(254,172,1,.16),0 0 40px rgba(254,172,1,.55);display:grid;place-items:center;color:#FEAC01}
.qt-ctr i svg{width:28px;height:28px}
.qt-ctr b{font-size:12px;font-weight:700;color:#fff;margin-top:2px}
.qt-fin{position:relative;height:300px;margin:12px 0 6px;display:grid;place-items:center;overflow:hidden}
.qt-orb{position:absolute;left:50%;top:50%;margin:0;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(254,172,1,.22);transform:translate(-50%,-50%);animation:qtSpin 18s linear infinite}
.qt-orb.o1{animation-duration:26s;animation-direction:reverse;box-shadow:inset 0 0 0 1px rgba(254,172,1,.16)}
.qt-orb.o2{animation-duration:36s;box-shadow:inset 0 0 0 1px rgba(254,172,1,.1)}
.qt-sat{position:absolute;left:50%;top:50%;width:0;height:0}
.qt-cr{position:absolute;left:-16px;top:-16px;width:32px;height:32px;border-radius:10px;display:grid;place-items:center;background:rgba(87,83,78,.9);color:#F5E6C8;box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);animation:qtSpinC 18s linear infinite}
.qt-cr.o1{animation-duration:26s;animation-direction:reverse}.qt-cr.o2{animation-duration:36s}
.qt-cr svg{width:15px;height:15px}
.qt-sat{animation:qtFade .5s ease both}
.qt-wave{position:absolute;left:50%;top:50%;width:90px;height:90px;margin:-45px 0 0 -45px;border-radius:50%;box-shadow:0 0 0 2px rgba(254,172,1,.7);opacity:0;animation:qtWave 2.7s ease-out infinite}
.qt-spk{position:absolute;left:50%;top:50%;width:3px;height:16px;margin:-8px 0 0 -1.5px;border-radius:3px;background:linear-gradient(#FFD27A,#FEAC01);opacity:0;animation:qtSpk 1s ease-out both}
.qt-core{position:relative;z-index:2;width:86px;height:86px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#FFC94A,#FEAC01 55%,#E39200);display:grid;place-items:center;color:#fff;box-shadow:0 0 0 8px rgba(254,172,1,.18),0 0 50px rgba(254,172,1,.7);animation:qtCore .9s cubic-bezier(.3,1.6,.5,1) both}
.qt-core svg{width:40px;height:40px;stroke-width:3;stroke-dasharray:30;stroke-dashoffset:30;animation:qtDrawCk .5s .55s ease forwards}
@keyframes qtGlow{50%{transform:scale(1.12);opacity:.8}}
@keyframes qtLn{to{opacity:.75}}
@keyframes qtFlow{to{stroke-dashoffset:-18}}
@keyframes qtDraw{to{stroke-dashoffset:0;opacity:.35}}
@keyframes qtDrawCk{to{stroke-dashoffset:0}}
@keyframes qtPop{from{opacity:0;transform:translate(-50%,-50%) scale(.4)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
@keyframes qtCtr{from{opacity:0;transform:translate(-50%,-50%) scale(.3)}to{opacity:1;transform:translate(-50%,-50%) scale(1)}}
@keyframes qtSpin{to{transform:translate(-50%,-50%) rotate(360deg)}}
@keyframes qtSpinC{to{transform:rotate(-360deg)}}
@keyframes qtFade{from{opacity:0}to{opacity:1}}
@keyframes qtWave{0%{opacity:.9;transform:scale(1)}100%{opacity:0;transform:scale(3.4)}}
@keyframes qtSpk{0%{opacity:0;transform:rotate(var(--a)) translateY(-46px)}25%{opacity:1}100%{opacity:0;transform:rotate(var(--a)) translateY(-150px)}}
@keyframes qtCore{from{transform:scale(0)}to{transform:scale(1)}}
/* Bienvenida «Renovamos tu panel» */
.qt-card.big.intro{padding:0;background:#fff;color:var(--ink);width:min(500px,calc(100vw - 24px));text-align:left;border-radius:26px}
.qt-art{position:relative;background:linear-gradient(165deg,#2A2118 0%,#4A3516 55%,#8A5A00 100%);overflow:hidden}
.qt-card.intro .qt-fx{z-index:6;background:rgba(255,255,255,.14);color:#fff;border-radius:50%;width:34px;height:34px;top:12px;right:12px}
.qt-red{position:relative;width:100%}
.qt-red>svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.qt-nn{stroke:#FEAC01;stroke-width:.9;fill:none;opacity:.32}.qt-nn.r{opacity:.5;stroke-width:1.1}
.qt-nc{stroke:url(#qtgr);stroke-width:1.3;fill:none;opacity:.75}
.qt-pz{fill:#FFE3A3;filter:drop-shadow(0 0 4px #FEAC01)}
.qt-red .qt-dot{fill:#FFD27A;filter:drop-shadow(0 0 4px #FEAC01)}
.qt-md{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:4px;z-index:2}
.qt-md i{position:relative;width:38px;height:38px;border-radius:12px;background:rgba(255,255,255,.1);backdrop-filter:blur(4px);box-shadow:inset 0 0 0 1px rgba(255,255,255,.22);display:grid;place-items:center;color:#FFE3A3;animation:qtFl 3.4s ease-in-out infinite}
.qt-md i::after{content:"";position:absolute;inset:-3px;border-radius:14px;animation:qtHit 3.6s ease-out infinite;animation-delay:inherit}
.qt-md.on i{background:#FEAC01;color:#fff;box-shadow:0 0 22px rgba(254,172,1,.7)}
.qt-md i svg{width:18px;height:18px}
.qt-md b{font-size:10px;font-weight:600;color:#E9DFCF;white-space:nowrap;text-shadow:0 1px 3px rgba(0,0,0,.6)}
@keyframes qtFl{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
@keyframes qtHit{0%,70%{box-shadow:0 0 0 0 rgba(254,172,1,0)}78%{box-shadow:0 0 0 2px rgba(254,172,1,.8),0 0 18px rgba(254,172,1,.7)}100%{box-shadow:0 0 0 8px rgba(254,172,1,0)}}
.qt-lc{position:absolute;left:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:7px;z-index:3}
.qt-lc i{width:80px;height:80px;border-radius:50%;background:#fff;padding:4px;box-shadow:0 0 0 3px #FEAC01,0 0 0 12px rgba(254,172,1,.18),0 0 60px rgba(254,172,1,.75);display:block}
.qt-lc img{width:100%;height:100%;border-radius:50%;object-fit:cover;display:block}
.qt-lc em{width:100%;height:100%;border-radius:50%;background:linear-gradient(145deg,#FFC94D,#FEAC01);display:grid;place-items:center;color:#fff;font-style:normal;font-weight:800;font-size:22px}
.qt-lc b{font-size:12.5px;font-weight:700;color:#fff;background:rgba(0,0,0,.35);padding:3px 10px;border-radius:99px;white-space:nowrap;max-width:200px;overflow:hidden;text-overflow:ellipsis}
.qt-tt{position:absolute;left:0;right:0;bottom:0;z-index:4;padding:34px 24px 20px;background:linear-gradient(180deg,transparent,rgba(30,22,12,.85));color:#fff;text-align:center}
.qt-ey{display:inline-flex;align-items:center;gap:7px;margin-bottom:9px;padding:3px 12px 3px 3px;border-radius:99px;background:rgba(254,172,1,.16);box-shadow:inset 0 0 0 1px rgba(254,172,1,.55),0 0 20px rgba(254,172,1,.22);backdrop-filter:blur(6px);font-size:14px;font-weight:800;color:#FFD27A;letter-spacing:-.01em}
.qt-ey i{width:22px;height:22px;border-radius:50%;background:#fff;display:grid;place-items:center}.qt-ey img{width:16px;height:16px;border-radius:50%}
.qt-tt b{display:block;font-size:25px;font-weight:800;letter-spacing:-.03em;line-height:1.12}
.qt-ib{padding:18px 24px 22px}
.qt-pts{list-style:none;margin:0 0 18px;padding:0;display:flex;flex-direction:column;gap:11px}
.qt-pts li{display:flex;align-items:center;gap:13px;font-size:15.5px;color:var(--ink2);line-height:1.35}.qt-pts li b{display:block;color:var(--ink);font-size:16.5px}
.qt-pts li>span{width:40px;height:40px;border-radius:12px;background:#FFF1D1;color:#C98500;display:grid;place-items:center;flex:none}.qt-pts svg{width:20px;height:20px}
.qt-card.big.intro .qt-b{display:flex;gap:10px;margin:0}
.qt-card.big.intro .qt-b .q-btn{flex:1;justify-content:center;padding:13px 12px;font-size:15px;border-radius:14px;white-space:nowrap}
.qt-card.big.intro .q-ghost{background:#fff!important;box-shadow:inset 0 0 0 1px var(--pline);color:var(--ink2)!important}
.qt-card.big.intro .q-pri{box-shadow:0 8px 20px -8px rgba(254,172,1,.8)}
@media(max-width:600px){.qt-md i{width:32px;height:32px;border-radius:10px}.qt-md i svg{width:15px;height:15px}.qt-md b{font-size:8.5px}.qt-lc i{width:64px;height:64px}.qt-lc em{font-size:18px}.qt-tt b{font-size:22px}.qt-ib{padding:16px 18px 20px}}
@media(max-width:370px){.qt-card.big.intro .qt-b .q-btn{font-size:14px;padding:12px 8px}}
.qt-core{background:#fff!important;padding:4px;overflow:visible}
.qt-core>img{width:100%;height:100%;border-radius:50%;object-fit:cover;display:block}
.qt-core>em{width:100%;height:100%;border-radius:50%;background:linear-gradient(145deg,#FFC94D,#FEAC01);display:grid;place-items:center;color:#fff;font-style:normal;font-weight:800;font-size:24px}
.qt-ok{position:absolute;top:-4px;right:-6px;width:32px;height:32px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#FFC94A,#FEAC01 55%,#E39200);display:grid;place-items:center;color:#fff;box-shadow:0 0 0 3px #4A443E,0 0 18px rgba(254,172,1,.8);animation:qtOk .45s .5s cubic-bezier(.3,1.5,.5,1) both}
@keyframes qtOk{from{opacity:0;transform:scale(.3)}to{opacity:1;transform:scale(1)}}
.qt-core .qt-ok svg{width:17px;height:17px;stroke-width:3.2}
.qt-fin{margin-bottom:20px!important}
@media(max-width:560px){.qt-nd b{display:none}.qt-nd i{width:30px;height:30px;border-radius:9px}.qt-nd i svg{width:15px;height:15px}.qt-ctr i{width:58px;height:58px}.qt-card.big h3{font-size:20px}.qt-fin{height:250px}.qt-orb{scale:.8}}
@media(prefers-reduced-motion:reduce){.qt-spot,.qt-card{transition:opacity .15s}.qt-card.big *{animation-duration:.01s!important;animation-iteration-count:1!important}}
`;

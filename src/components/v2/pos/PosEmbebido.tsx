"use client";
// Punto de venta DENTRO de la app (diseño nuevo, decisión 004 «El POS se abre dentro de la app»).
// Monta el MISMO POS de /pos (src/app/pos/page.tsx y sus componentes) con el contexto `PosEmbed`:
// el POS se ve como hoy, pero sin su hamburguesa, logo ni selector de sucursal (los reemplaza el
// menú lateral), sin la cinta roja de caja, con la franja de tiempos y con cada parte en su
// dirección (/panel/punto-de-venta, /historial, /cocina, /tiempos, /configuracion?seccion=).
//
// Sesión: el POS siempre usó la sesión del panel (/pos/login entra con /api/panel/login y el POS lee
// /api/panel/me), así que aquí funciona con la misma cookie, sin relajar nada.
// Sucursal: la elige el selector del menú; al cambiarla se vuelve a montar el POS con la nueva.
// «Todas las sucursales» / «Todas · {marca}» del menú pasan como `todas` (ids) y el POS usa su modo
// 'todas' de siempre: muestra la sucursal de cada pedido, Mesas pasa a resumen y no hay «Nuevo pedido».
//
// Estilos: los tokens del POS (que en /pos van en :root) se definen SOLO en `.pos-embed`, así no
// cambian el resto del panel. pos.css solo tiene clases `.pos-*`, por eso se puede cargar aquí.
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import PosHomePage from "@/app/pos/page";
import PosOrderSound from "@/app/pos/components/PosOrderSound";
import { PosEmbedProvider, type PosEmbed, type PosSub, type PosTiempo, type PosVista } from "@/app/pos/lib/posEmbed";
import { resetPosRestaurant } from "@/app/pos/lib/usePosRestaurant";
import { useSessionContext } from "@/lib/admin/SessionContext";
import { useVistaSucursal } from "@/components/v2/vistaSucursal";
import "@/app/pos/pos.css";

const PANEL = "/panel";
const BASE = `${PANEL}/punto-de-venta`;
const SUBS: PosSub[] = ["historial", "cocina", "tiempos", "configuracion", "agotar"];

export default function PosEmbebido() {
  const pathname = usePathname();
  const sp = useSearchParams();
  const router = useRouter();
  const session = useSessionContext();
  const sel = session?.selectedRestaurantId || null;
  const vistaSuc = useVistaSucursal();
  const idsVista = vistaSuc.tipo === "una" ? "" : vistaSuc.ids.join(",");
  const todas = useMemo(() => (idsVista ? idsVista.split(",") : null), [idsVista]);

  // Monta el POS recién cuando su estado quedó apuntando a la sucursal del menú (y lo vuelve a
  // montar si se cambia de sucursal en el menú lateral).
  const [montado, setMontado] = useState<string | null>(null);
  useEffect(() => {
    if (!sel) return;
    resetPosRestaurant();
    setMontado(sel);
  }, [sel]);

  const go = useCallback((url: string, replace?: boolean) => {
    if (replace) router.replace(url, { scroll: false }); else router.push(url, { scroll: false });
  }, [router]);

  const parte = pathname.startsWith(BASE) ? pathname.slice(BASE.length).replace(/^\//, "").split("/")[0] : "";
  const sub: PosSub = (SUBS as string[]).includes(parte) ? (parte as PosSub) : "tablero";
  const v = sp?.get("vista");
  const vista: PosVista | null = v === "pedidos" || v === "mesas" || v === "todos" ? v : null;
  const t = sp?.get("tiempo");
  const tiempo: PosTiempo | null = t === "delivery" || t === "retiro" || t === "motoristas" ? t : null;
  const seccion = sp?.get("seccion") || null;
  const embed = useMemo<PosEmbed>(() => ({ panel: PANEL, base: BASE, sub, vista, seccion, tiempo, todas, go }), [sub, vista, seccion, tiempo, todas, go]);

  return (
    <div className="pos-embed">
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600;700&display=swap" precedence="default" />
      {montado && montado === sel && (
        <PosEmbedProvider value={embed} key={`${montado}|${idsVista}`}>
          {/* Sonido de pedido nuevo: igual que en el POS de siempre (lo monta su layout). */}
          <PosOrderSound />
          <PosHomePage />
        </PosEmbedProvider>
      )}
      <style>{CSS}</style>
    </div>
  );
}

const CSS = `
.pos-embed{
  --bg:#F5F4F1;--surface:#FFFFFF;--sunk:#FAF9F7;--ink:#17160F;--ink-2:#4C4A44;--ink-3:#6B675F;--line:#D8D4CB;--line-strong:#C4BFB4;
  --amber:#FEAC01;--amber-press:#EE9C00;--amber-ink:#A86E00;--amber-tint:#FFF1D1;--amber-tint-2:#FFF8E8;
  --jade:#2F8F6B;--jade-tint:#E7F1EC;--slate:#3B6FB0;--slate-tint:#EAF0F8;
  --r-card:16px;--r-btn:12px;--r-chip:999px;
  --sh-1:0 1px 2px rgba(27,26,23,.04),0 1px 3px rgba(27,26,23,.03);--sh-2:0 2px 4px rgba(27,26,23,.05),0 6px 16px rgba(27,26,23,.06);
  --sans:'Inter',system-ui,sans-serif;--mono:'IBM Plex Mono',monospace;
  flex:1;min-height:0;display:flex;flex-direction:column;font-family:var(--sans);color:var(--ink);font-size:16px;line-height:normal;-webkit-font-smoothing:antialiased;background:var(--bg)}
.pos-embed :focus-visible{outline:2px solid var(--amber);outline-offset:2px}
.pos-embed .pos-shell{height:auto;flex:1;min-height:0}
/* Nada negro: el contador de las pestañas es #57534E (ámbar en la activa, con número blanco). */
.pos-embed .pos-tab-badge{background:#57534E}
.pos-embed .pos-tab.on .pos-tab-badge{background:var(--amber)}

/* Barra de una línea (prototipo .pbar): pestañas al centro; hamburguesa del menú solo en celular. */
.pos-ebar{height:54px;flex:none;display:flex;align-items:center;justify-content:center;gap:10px;padding:0 14px;background:var(--surface);border-bottom:1px solid var(--line);position:relative}
.pos-eham{position:absolute;left:12px;display:none!important}
.pos-ettl{font-weight:700;font-size:15px}
.pos-eright{position:absolute;right:14px;display:flex;gap:8px;align-items:center}
.pos-efoco{display:grid;place-items:center;width:40px;height:34px;border-radius:9px;border:1px solid var(--line);background:var(--surface);color:var(--ink-2);cursor:pointer}
.pos-efoco:hover{background:var(--sunk);color:var(--ink)}

/* Franja de tiempos (prototipo .tstrip / .tcell / .tone). */
.pos-tstrip{position:relative;display:flex;align-items:center;justify-content:center;gap:6px;flex:none;height:38px;padding:0 10px;background:#FAF9F7;border-bottom:1px solid #ECEAE5;z-index:35}
.pos-tcell{display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border-radius:9px;font-size:13px;color:var(--ink-3);white-space:nowrap;background:transparent;border:0;cursor:pointer;font-family:var(--sans)}
.pos-tcell:hover{background:#F1EFEA}.pos-tcell.on{background:var(--amber-tint-2);box-shadow:inset 0 0 0 1px #F3DDB0}
.pos-tcell .tn{font-weight:500;color:#A8A29E}
.pos-tcell b{display:inline-flex;align-items:center;gap:2px;font:600 13px var(--sans);color:var(--ink-3)}
.pos-tcell:hover b,.pos-tcell.on b{color:var(--ink)}
.pos-tcell b{gap:4px}
.pos-tcell b svg{width:16px;height:16px;padding:2px;border-radius:50%;background:#EFECE6;color:#57534E;stroke-width:2.6;margin-left:1px}
.pos-tcell:hover b svg,.pos-tcell.on b svg{background:#FFF4D6;color:#A86E00}
.pos-tdot{width:3px;height:3px;border-radius:50%;background:#CFCAC0;flex:none}
.pos-tone{position:absolute;top:calc(100% + 2px);z-index:70;width:min(300px,calc(100vw - 32px));box-sizing:border-box;background:#fff;border:1px solid #ECEAE5;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.14);padding:10px 10px 8px;text-align:left}
.pos-tone .t2{padding:6px 40px 2px 8px;font-weight:700;font-size:15px;color:var(--ink)}
.pos-tone p{margin:0;padding:0 8px 12px;color:var(--ink-2);font-size:12.5px;line-height:1.45}
.pos-fx{position:absolute;top:8px;right:8px;width:30px;height:30px;border-radius:8px;display:grid;place-items:center;color:var(--ink-3);background:transparent;border:0;cursor:pointer}
.pos-fx:hover{background:#F1EFEA;color:var(--ink)}.pos-fx svg{width:16px;height:16px}
.pos-tstep{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 8px 8px;border-top:1px solid #ECEAE5}
.pos-tstep>button{width:52px;height:52px;border-radius:14px;border:1px solid var(--line);background:#fff;display:grid;place-items:center;color:var(--ink);font:500 26px var(--sans);line-height:1;cursor:pointer}
.pos-tstep>button:hover{border-color:#C4BFB4;background:#FAF9F7}.pos-tstep>button:active{background:var(--amber-tint-2)}
.pos-tval{flex:1;display:flex;align-items:baseline;justify-content:center;gap:5px;border-radius:12px;padding:4px 0;cursor:text}
.pos-tval:hover{background:#FAF9F7}
.pos-tval input{width:3ch;border:0;background:transparent;text-align:right;font:800 38px var(--sans);letter-spacing:-.03em;color:var(--ink);padding:0;outline:none;-moz-appearance:textfield;appearance:textfield}
.pos-tval input::-webkit-outer-spin-button,.pos-tval input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.pos-tval input:focus{color:var(--amber-ink)}
.pos-tval span{font:600 15px var(--sans);color:var(--ink-3)}
.pos-tquick{display:flex;gap:6px;justify-content:center;padding:4px 8px 8px}
.pos-tquick button{height:30px;padding:0 12px;border-radius:999px;border:1px solid var(--line);background:#fff;font:600 12.5px var(--sans);color:var(--ink-2);cursor:pointer}
.pos-tquick button:hover{border-color:#E9A548;color:var(--amber-ink)}
.pos-tsaved{text-align:center;font-size:12px;color:#15803D;padding:2px 8px 8px;min-height:16px}

/* Buscador · filtros · «Nuevo pedido» en una línea (prototipo .ptools). */
.pos-embed .pos-ptools{display:flex;align-items:center;gap:8px;margin:0 auto 18px;max-width:640px}
.pos-embed .pos-psearch{height:40px!important;border-radius:10px!important}
.pos-embed .pos-picon{width:40px!important;height:40px!important;padding:0!important;border-radius:10px!important;display:grid!important;place-items:center}
.pos-pnew{display:flex;align-items:center;justify-content:center;gap:6px;flex:none;border:1.5px solid #FBD786;background:var(--amber-tint-2);color:var(--amber-ink);border-radius:10px;padding:0 14px;font:700 14px var(--sans);height:40px;white-space:nowrap;cursor:pointer}
.pos-pnew:hover{background:var(--amber-tint)}
.pos-pnew .lbs{display:none}

/* Cocina (KDS) dentro de la app. */
.pos-ekds{flex:1;min-height:0;overflow-y:auto;background:#fff}
.pos-embed .kds-root{--text:#17160F}
.pos-embed .kds-root .kds-num,.pos-embed .kds-root .kds-keyhint{background:#57534E}

@media(max-width:900px){
 .pos-eham{display:flex!important}
 .pos-ebar{padding:0 60px;justify-content:center}
 .pos-ebar .pos-tabs-bar{min-width:0;overflow-x:auto;scrollbar-width:none}
 .pos-efoco{display:none}
}
@media(max-width:760px){
 .pos-eright .pos-pending-btn{display:none}
 .pos-ebar .pos-tab{padding:7px 10px;font-size:13.5px}
}
@media(max-width:600px){
 .pos-tstrip{gap:2px;padding:0 4px}.pos-tcell{padding:0 7px;gap:5px}.pos-tdot{display:none}
 .pos-embed .pos-ptools{margin-bottom:14px}
 .pos-embed .pos-psearch{height:44px!important}
 .pos-embed .pos-picon{width:44px!important;height:44px!important}
 .pos-pnew{height:44px;padding:0 12px;background:#FBE3B8;border-color:#E9A548;color:#8A5A00}
 .pos-pnew .pnl{display:none}.pos-pnew .lbs{display:inline}
}
`;

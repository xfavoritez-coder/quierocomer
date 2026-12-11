"use client";
// «Tu año en [local]» (estilo Spotify Wrapped · dueño, dic 2026). Aviso arriba de la carta que abre un resumen del año
// en láminas tipo historias (se avanza tocando, o solo cada 6 s). Solo con sesión, en diciembre y la primera quincena
// de enero, y si pidió al menos 2 veces ese año. Ver src/lib/ecommerce/tuAnio.ts.
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { StoreProduct } from "@/lib/ecommerce/storefront-data";
import { conSesion, cuentaLite } from "@/lib/ecommerce/cuentaCliente";

type Resumen = {
  anio: number; pedidos: number; platos: number; total: number;
  top: { id: string | null; nombre: string; veces: number } | null;
  dia: string | null; momento: string | null; primero: string; topPct: number | null;
};

const cache = new Map<string, Promise<Resumen | null>>();
function pedirResumen(rid: string): Promise<Resumen | null> {
  if (!conSesion()) return Promise.resolve(null);
  let p = cache.get(rid);
  if (!p) {
    const forzar = typeof location !== "undefined" && new URLSearchParams(location.search).has("tuanio") ? "&forzar=1" : "";
    p = fetch(`/api/ecommerce/mi-cuenta?restaurantId=${encodeURIComponent(rid)}&anio=1${forzar}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).then((j) => j?.resumen ?? null).catch(() => null);
    cache.set(rid, p);
  }
  return p;
}

export default function TuAnioCliente({ restaurantId, local, logo = null, products, color, tema = "claro" }: {
  restaurantId: string; local: string; logo?: string | null; products: StoreProduct[]; color: string; tema?: "claro" | "oscuro"; onAbrir: (p: StoreProduct) => void;
}) {
  const [r, setR] = useState<Resumen | null>(null);
  const [nombre, setNombre] = useState<string | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [cerrado, setCerrado] = useState(true);

  useEffect(() => {
    let vivo = true;
    const t = window.setTimeout(() => {
      pedirResumen(restaurantId).then((x) => {
        if (!vivo || !x) return;
        try { setCerrado(localStorage.getItem(`qc-tuanio:${restaurantId}:${x.anio}`) === "1"); } catch { setCerrado(false); }
        setR(x);
      });
      cuentaLite(restaurantId).then((c) => { if (vivo) setNombre(c?.user?.nombre || null); });
    }, 700);
    return () => { vivo = false; window.clearTimeout(t); };
  }, [restaurantId]);

  if (!r) return null;
  const oscuro = tema === "oscuro";
  const cerrar = () => { setCerrado(true); try { localStorage.setItem(`qc-tuanio:${restaurantId}:${r.anio}`, "1"); } catch {} };
  const topProd = r.top?.id ? products.find((p) => p.id === r.top!.id) || null : null;

  return (
    <>
      {!cerrado && (
        <div className="relative rounded-2xl p-3.5 flex items-center gap-3 overflow-hidden"
          style={{ background: `linear-gradient(120deg, ${color}, color-mix(in srgb, ${color} 55%, #2a0f3d))`, boxShadow: oscuro ? "none" : `0 6px 18px ${color}33` }}>
          <span className="text-[30px] leading-none shrink-0">🎉</span>
          <button onClick={() => setAbierto(true)} className="min-w-0 flex-1 text-left">
            <span className="block text-[15px] font-extrabold text-white leading-tight">Tu {r.anio} en {local}</span>
            <span className="block text-[12.5px] text-white/85">{nombre ? `${nombre}, mira` : "Mira"} tu resumen del año</span>
          </button>
          <button onClick={() => setAbierto(true)} className="shrink-0 rounded-xl px-3.5 py-2 text-[13px] font-bold whitespace-nowrap" style={{ background: "rgba(255,255,255,.22)", color: "#fff", border: "1px solid rgba(255,255,255,.35)" }}>Ver</button>
          <button onClick={cerrar} aria-label="Cerrar" className="shrink-0 w-7 h-7 -mr-1 rounded-full flex items-center justify-center text-white/75"><X className="w-4 h-4" /></button>
        </div>
      )}
      {abierto && <Historias r={r} local={local} logo={logo} nombre={nombre} color={color} topProd={topProd}
        onCerrar={() => setAbierto(false)} />}
    </>
  );
}

function Historias({ r, local, logo, nombre, color, topProd, onCerrar }: {
  r: Resumen; local: string; logo: string | null; nombre: string | null; color: string; topProd: StoreProduct | null; onCerrar: () => void;
}) {
  // Las historias se abren sobre <body>, que no tiene la letra de la tienda: la copiamos de la carta.
  const [fuente, setFuente] = useState<string | undefined>(undefined);
  useEffect(() => { const el = document.querySelector(".qc-storefront"); if (el) setFuente(getComputedStyle(el).fontFamily); }, []);
  const Logo = ({ size }: { size: number }) => logo
    ? <img src={logo} alt="" className="rounded-full object-cover shrink-0 bg-white" style={{ width: size, height: size, boxShadow: "0 0 0 2px rgba(255,255,255,.35)" }} />
    : <span className="rounded-full shrink-0 flex items-center justify-center font-black text-white" style={{ width: size, height: size, background: "rgba(255,255,255,.18)", fontSize: size * 0.42 }}>{(local.trim()[0] || "·").toUpperCase()}</span>;
  const fecha = new Date(r.primero).toLocaleDateString("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" });
  const laminas: { k: string; el: React.ReactNode }[] = [
    { k: "intro", el: <>
      <p className="text-[15px] font-semibold text-white/80">{nombre ? `${nombre}, este fue` : "Este fue"}</p>
      <p className="text-[84px] font-black leading-none text-white tracking-tight mt-1">{r.anio}</p>
      <p className="text-[24px] font-extrabold text-white mt-2 leading-tight">Tu año en {local}</p>
      <p className="text-[15px] text-white/80 mt-3">Mira todo lo que comiste con nosotros 🎉</p>
    </> },
    { k: "pedidos", el: <>
      <p className="text-[18px] font-semibold text-white/85">Este año pediste</p>
      <p className="text-[96px] font-black leading-none text-white mt-1">{r.pedidos}</p>
      <p className="text-[26px] font-extrabold text-white">veces</p>
      <p className="text-[15px] text-white/80 mt-4">Tu primer pedido del año fue el {fecha}.</p>
    </> },
    { k: "platos", el: <>
      <p className="text-[18px] font-semibold text-white/85">Probaste</p>
      <p className="text-[96px] font-black leading-none text-white mt-1">{r.platos}</p>
      <p className="text-[26px] font-extrabold text-white">{r.platos === 1 ? "plato" : "platos distintos"}</p>
      <p className="text-[15px] text-white/80 mt-4">{r.platos >= 10 ? "Eres de los que se atreven con todo 😎" : "Todavía te quedan sorpresas en la carta 😉"}</p>
    </> },
  ];
  if (r.top) laminas.push({ k: "top", el: <>
    <p className="text-[18px] font-semibold text-white/85">Tu plato del año</p>
    {topProd?.image_url && <img src={topProd.image_url} alt="" className="w-44 h-44 rounded-3xl object-cover mx-auto mt-4 shadow-2xl" />}
    <p className="text-[30px] font-black text-white mt-4 leading-tight">{r.top.nombre}</p>
    <p className="text-[16px] text-white/85 mt-2">Lo pediste {r.top.veces} veces. Ya es parte de ti 🧡</p>
  </> });
  if (r.momento) laminas.push({ k: "momento", el: <>
    <p className="text-[18px] font-semibold text-white/85">Tu momento favorito</p>
    <p className="text-[40px] font-black text-white mt-3 leading-tight">{r.dia ? <>Los {r.dia}<br />en {r.momento}</> : <>En {r.momento}</>}</p>
    <p className="text-[15px] text-white/80 mt-4">Ya sabemos cuándo esperarte 😄</p>
  </> });
  // Si está entre los mejores clientes, se lo contamos en su propia lámina.
  if (r.topPct) laminas.push({ k: "toppct", el: <>
    <p className="text-[64px] leading-none">🏆</p>
    <p className="text-[18px] font-semibold text-white/85 mt-3">Estás en el</p>
    <p className="text-[56px] font-black text-white leading-none mt-1">top {r.topPct}%</p>
    <p className="text-[20px] font-extrabold text-white mt-2">de los clientes de {local}</p>
  </> });
  // Despedida (dueño, dic 2026): sin botones, solo las gracias.
  laminas.push({ k: "fin", el: <>
    <Logo size={84} />
    <p className="text-[30px] font-black text-white mt-6 leading-tight">Gracias por ser parte de {local}</p>
    <p className="text-[17px] text-white/85 mt-3 leading-snug">y por confiar en nosotros todo {r.anio}.</p>
    <p className="text-[17px] font-bold text-white mt-6">Nos vemos en {r.anio + 1} 🧡</p>
  </> });

  const [i, setI] = useState(0);
  const ultimo = laminas.length - 1;
  const sig = useCallback(() => setI((x) => Math.min(ultimo, x + 1)), [ultimo]);
  const ant = () => setI((x) => Math.max(0, x - 1));
  useEffect(() => { if (i >= ultimo) return; const t = window.setTimeout(sig, 6000); return () => window.clearTimeout(t); }, [i, ultimo, sig]);
  useEffect(() => {
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); if (e.key === "ArrowRight") sig(); if (e.key === "ArrowLeft") ant(); };
    window.addEventListener("keydown", k);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", k); };
  }, [onCerrar, sig]);

  const fondos = [
    `linear-gradient(160deg, ${color}, color-mix(in srgb, ${color} 45%, #1d0b33))`,
    `linear-gradient(160deg, color-mix(in srgb, ${color} 70%, #3b0764), #140b24)`,
    `linear-gradient(160deg, #1e1b4b, color-mix(in srgb, ${color} 60%, #1e1b4b))`,
  ];
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80" style={{ fontFamily: fuente }}>
      <div className="relative w-full h-full sm:h-[min(760px,92dvh)] sm:max-w-[420px] sm:rounded-3xl overflow-hidden select-none"
        style={{ background: fondos[i % fondos.length], transition: "background .4s" }}
        onClick={(e) => { const x = e.clientX - (e.currentTarget as HTMLElement).getBoundingClientRect().left; if (x < (e.currentTarget as HTMLElement).clientWidth * 0.3) ant(); else sig(); }}>
        <div className="absolute top-0 inset-x-0 px-3 pt-[calc(10px+env(safe-area-inset-top))] flex gap-1.5 z-10">
          {laminas.map((l, j) => (
            <span key={l.k} className="h-[3px] flex-1 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,.3)" }}>
              <span className="block h-full bg-white origin-left" style={{ transform: j <= i ? "scaleX(1)" : "scaleX(0)", animation: j === i && i < ultimo ? "qcTuBar 6s linear" : "none" }} key={`${l.k}-${i}`} />
            </span>
          ))}
        </div>
        <div className="absolute top-[calc(22px+env(safe-area-inset-top))] inset-x-0 flex items-center justify-between gap-3 z-10" style={{ padding: "0 16px" }}>
          <span className="flex items-center gap-2.5 min-w-0"><Logo size={32} /><span className="text-[15px] font-extrabold text-white truncate">{local}</span></span>
          <button onClick={(e) => { e.stopPropagation(); onCerrar(); }} aria-label="Cerrar" className="w-9 h-9 rounded-full flex items-center justify-center text-white" style={{ background: "rgba(0,0,0,.2)" }}><X className="w-5 h-5" /></button>
        </div>
        <div key={laminas[i].k} className="qc-tuanio-in h-full flex flex-col items-center justify-center text-center px-8">{laminas[i].el}</div>
        {i < ultimo && <p className="absolute bottom-[calc(18px+env(safe-area-inset-bottom))] inset-x-0 text-center text-[12px] text-white/60">Toca para seguir</p>}
        <style>{`@keyframes qcTuAnio{from{opacity:0;transform:translateY(14px) scale(.98)}to{opacity:1;transform:none}}.qc-tuanio-in{animation:qcTuAnio .45s ease-out}@keyframes qcTuBar{from{transform:scaleX(0)}to{transform:scaleX(1)}}`}</style>
      </div>
    </div>,
    document.body,
  );
}

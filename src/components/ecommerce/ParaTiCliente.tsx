"use client";
// Cuenta del cliente, etapa 2 (dueño, dic 2026). Va debajo del saludo, arriba de la carta, en los 3 diseños:
//   · «Juan, mira esto 👀»: QUITADO de la carta (dueño, dic 2026); el código queda apagado con verMira.
//   · «👯 Quienes piden como tú también piden»: lo que piden clientes con pedidos parecidos (anónimo; ≥3 parecidos).
//   · «❤️ Tus favoritos»: los platos que guardó con el corazón (con sesión).
//   · «🔥 Lo más pedido hoy/esta semana»: QUITADO de la carta (dueño, dic 2026); ya no se pide al servidor.
//   · «Viste hace poco»: platos que abrió, con «Borrar». Con sesión también se guarda en su cuenta (otro dispositivo).
// Todo se pide después de mostrar la carta. Máximo 3 filas, para no empujar la carta muy abajo.
import { useEffect, useMemo, useState } from "react";
import { UtensilsCrossed, X } from "lucide-react";
import type { StoreProduct } from "@/lib/ecommerce/storefront-data";
import { clp } from "@/lib/ecommerce/format";
import { borrarVistos, cuentaLite, guardarVistosEnCuenta, juntarVistos, leerVistos, paraTi, type MasPedidos, type ParaTi } from "@/lib/ecommerce/cuentaCliente";

const hoy = () => new Date().toISOString().slice(0, 10);

export default function ParaTiCliente({ restaurantId, products, color, tema = "claro", onAbrir, className = "" }: {
  restaurantId: string; products: StoreProduct[]; color: string; tema?: "claro" | "oscuro"; onAbrir: (p: StoreProduct) => void; className?: string;
}) {
  const [data, setData] = useState<ParaTi | null>(null);
  const [mas] = useState<MasPedidos | null>(null); // «Lo más pedido»: quitado de la carta
  const reco = data?.reco ?? null;
  const [nombre, setNombre] = useState<string | null>(null);
  const [vistosIds, setVistosIds] = useState<string[]>([]);
  const [miraCerrado, setMiraCerrado] = useState(true);
  const claveMira = `qc-miraesto:${restaurantId}`;

  useEffect(() => {
    setVistosIds(leerVistos());
    try { setMiraCerrado(localStorage.getItem(claveMira) === hoy()); } catch { setMiraCerrado(false); }
    let vivo = true;
    const t = window.setTimeout(() => {
      paraTi(restaurantId).then((r) => { if (vivo) setData(r); });
      // «Lo más pedido» se quitó de la carta (dueño, dic 2026): no se pide.
      cuentaLite(restaurantId).then((c) => { if (vivo) setNombre(c?.user?.nombre || null); });
    }, 600);
    return () => { vivo = false; window.clearTimeout(t); };
  }, [restaurantId, claveMira]);

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // «Viste hace poco» de la cuenta: se junta con lo del navegador (solo platos de esta carta) y se guarda si cambió.
  useEffect(() => {
    if (!data) return;
    const deAqui = (xs: string[]) => xs.filter((id) => byId.has(id));
    const cuenta = deAqui(data.vistos);
    const juntos = juntarVistos(deAqui(leerVistos()), cuenta);
    setVistosIds(juntos);
    if (juntos.join() !== cuenta.join()) guardarVistosEnCuenta(restaurantId, juntos);
  }, [data, byId, restaurantId]);
  const disponible = (id: string) => { const p = byId.get(id); return p && !p.is_sold_out ? p : null; };

  // Las salsas, bebidas y agregados (bajo el 35% del precio típico de la carta) no se recomiendan.
  const piso = useMemo(() => {
    const ps = products.map((p) => p.price).filter((x) => x > 0).sort((a, b) => a - b);
    return ps.length ? ps[Math.floor(ps.length / 2)] * 0.35 : 0;
  }, [products]);
  const { mira, gemelo, top } = useMemo(() => {
    if (!reco) return { mira: null as StoreProduct | null, gemelo: [] as StoreProduct[], top: null as StoreProduct | null };
    const pedidos = new Set([...reco.pedidos, ...(data?.favoritos || [])]); // ni lo que ya pide ni sus favoritos
    const plato = (id: string) => { const p = disponible(id); return p && p.price >= piso ? p : null; };
    // Lo que más pide, sin contar salsas ni bebidas (para «Como sueles pedir X»).
    const t = reco.masPedidos.map((x) => byId.get(x.id)).find((p) => p && p.price >= piso) || null;
    const cand = [...new Set([...(reco.gemelo?.ids || []), ...reco.populares])]
      .filter((id) => !pedidos.has(id)).map(plato).filter(Boolean) as StoreProduct[];
    // «Mira esto» solo si ya pidió algo: prefiere el mismo tipo (categoría) que lo que más pide.
    const m = reco.masPedidos.length ? (cand.find((p) => t && p.category_id === t.category_id) || cand[0] || null) : null;
    const g = (reco.gemelo?.ids || []).filter((id) => !pedidos.has(id) && id !== m?.id).map(plato).filter(Boolean).slice(0, 6) as StoreProduct[];
    return { mira: m, gemelo: g.length >= 2 ? g : [], top: t };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reco, data, byId, piso]);

  const vistos = useMemo(() => vistosIds.map(disponible).filter(Boolean).slice(0, 8) as StoreProduct[],
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [vistosIds, byId]);
  const favoritos = useMemo(() => (data?.favoritos || []).map(disponible).filter(Boolean).slice(0, 10) as StoreProduct[],
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [data, byId]);
  // Sin repetir lo que ya sale arriba (mira esto, favoritos, quienes piden como tú).
  const populares = useMemo(() => {
    const ya = new Set([...favoritos.map((p) => p.id), ...gemelo.map((p) => p.id)]);
    return (mas?.ids || []).filter((id) => !ya.has(id)).map(disponible).filter((p): p is StoreProduct => !!p && p.price >= piso).slice(0, 8);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mas, byId, piso, favoritos, gemelo]);

  const oscuro = tema === "oscuro";
  const tx = oscuro ? "#fff" : "#292524";
  const tx2 = oscuro ? "rgba(255,255,255,.62)" : "#78716C";
  // El aviso «mira esto» se quitó de la carta (dueño, dic 2026).
  const verMira = false && mira && !miraCerrado;
  // Filas en orden de importancia; se muestran máximo 3.
  const filas = ([
    favoritos.length >= 1 && "fav",
    gemelo.length > 0 && "gemelo",
    false && populares.length >= 3 && mas?.periodo && "mas", // quitado (dueño, dic 2026)
    vistos.length >= 2 && "vistos",
  ].filter(Boolean) as string[]).slice(0, 3);
  const ver = (k: string) => filas.includes(k);
  if (!verMira && !filas.length) return null;
  const borrar = () => {
    const ids = vistos.map((p) => p.id);
    borrarVistos(ids);
    const quedan = vistosIds.filter((id) => !ids.includes(id));
    setVistosIds(quedan);
    guardarVistosEnCuenta(restaurantId, quedan);
  };

  const cerrarMira = () => { setMiraCerrado(true); try { localStorage.setItem(claveMira, hoy()); } catch {} };
  const porque = top ? `Como sueles pedir ${top.name}, pensamos que te puede gustar:` : "Pensamos que te puede gustar:";

  return (
    <div className={`flex flex-col gap-5 ${className}`}>
      {verMira && mira && (
        <div className="relative rounded-2xl p-3.5"
          style={oscuro
            ? { background: `linear-gradient(135deg, color-mix(in srgb, ${color} 22%, #1a1a1a), #1a1a1a)`, border: "1px solid rgba(255,255,255,.1)" }
            : { background: `linear-gradient(135deg, ${color}14, #fff)`, border: `1px solid ${color}33` }}>
          <button onClick={cerrarMira} aria-label="Cerrar" className="absolute top-2 right-2 w-7 h-7 rounded-full flex items-center justify-center"
            style={{ color: oscuro ? "rgba(255,255,255,.55)" : "#A8A29E" }}><X className="w-4 h-4" /></button>
          <p className="text-[15px] font-extrabold pr-8" style={{ color: tx }}>{nombre ? `${nombre}, mira esto 👀` : "Mira esto 👀"}</p>
          <p className="text-[12.5px] mt-0.5 mb-2.5 pr-6" style={{ color: tx2 }}>{porque}</p>
          <button onClick={() => onAbrir(mira)} className="w-full flex items-center gap-3 rounded-xl p-2 text-left" style={{ background: oscuro ? "rgba(255,255,255,.07)" : "#fff" }}>
            <Foto p={mira} size={48} color={color} />
            <span className="min-w-0 flex-1">
              <span className="block text-[13.5px] font-bold truncate" style={{ color: tx }}>{mira.name}</span>
              <span className="block text-[12.5px]" style={{ color: tx2 }}>{clp(mira.price)}</span>
            </span>
            <span className="shrink-0 rounded-xl px-3.5 py-2 text-[13px] font-bold text-white whitespace-nowrap" style={{ background: color }}>Ver</span>
          </button>
        </div>
      )}

      {ver("fav") && (
        <Fila titulo="❤️ Tus favoritos" items={favoritos} color={color} oscuro={oscuro} onAbrir={onAbrir} />
      )}

      {ver("gemelo") && (
        <Fila titulo="👯 Quienes piden como tú también piden" sub="Clientes con gustos parecidos a los tuyos" items={gemelo} color={color} oscuro={oscuro} onAbrir={onAbrir} />
      )}

      {ver("mas") && (
        <Fila titulo={mas?.periodo === "hoy" ? "🔥 Lo más pedido hoy" : "🔥 Lo más pedido esta semana"} items={populares} color={color} oscuro={oscuro} onAbrir={onAbrir} />
      )}

      {ver("vistos") && (
        <Fila titulo="Viste hace poco" items={vistos} color={color} oscuro={oscuro} onAbrir={onAbrir} accion={{ texto: "Borrar", fn: borrar }} />
      )}
    </div>
  );
}

function Foto({ p, size, color }: { p: StoreProduct; size: number; color: string }) {
  return p.image_url
    ? <img src={p.image_url} alt="" loading="lazy" className="rounded-xl object-cover shrink-0" style={{ width: size, height: size }} />
    : <span className="rounded-xl flex items-center justify-center shrink-0" style={{ width: size, height: size, background: `${color}18`, color }}><UtensilsCrossed className="w-5 h-5" /></span>;
}

function Fila({ titulo, sub, items, color, oscuro, onAbrir, accion }: {
  titulo: string; sub?: string; items: StoreProduct[]; color: string; oscuro: boolean; onAbrir: (p: StoreProduct) => void;
  accion?: { texto: string; fn: () => void };
}) {
  const tx = oscuro ? "#fff" : "#292524";
  const tx2 = oscuro ? "rgba(255,255,255,.62)" : "#78716C";
  return (
    <div>
      <div className="flex items-end justify-between gap-3 mb-2">
        <div className="min-w-0">
          <p className="text-[15px] font-extrabold" style={{ color: tx }}>{titulo}</p>
          {sub && <p className="text-[12px]" style={{ color: tx2 }}>{sub}</p>}
        </div>
        {accion && <button onClick={accion.fn} className="text-[12.5px] font-semibold shrink-0" style={{ color: tx2 }}>{accion.texto}</button>}
      </div>
      <div className="flex gap-2.5 overflow-x-auto pb-1 -mx-1 px-1" style={{ scrollbarWidth: "none" }}>
        {items.map((p) => (
          <button key={p.id} onClick={() => onAbrir(p)} className="shrink-0 w-[128px] text-left rounded-xl p-1.5"
            style={oscuro ? { background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.08)" } : { background: "#fff", border: "1px solid #EEEBE6" }}>
            {p.image_url
              ? <img src={p.image_url} alt="" loading="lazy" className="w-full h-[84px] rounded-lg object-cover" />
              : <span className="w-full h-[84px] rounded-lg flex items-center justify-center" style={{ background: `${color}14`, color }}><UtensilsCrossed className="w-6 h-6" /></span>}
            <span className="block mt-1.5 px-0.5 text-[12.5px] font-bold leading-tight line-clamp-2" style={{ color: tx, minHeight: 31 }}>{p.name}</span>
            <span className="block px-0.5 pb-0.5 text-[12px] font-semibold" style={{ color }}>{clp(p.price)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

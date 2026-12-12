"use client";
// Cuenta del cliente, etapa 2 (dueño, dic 2026). Va debajo del saludo, arriba de la carta, en los 3 diseños:
//   · «Juan, mira esto 👀»: QUITADO de la carta (dueño, dic 2026); el código queda apagado con verMira.
//   · «👯 Quienes piden como tú también piden»: lo que piden clientes con pedidos parecidos (anónimo; ≥3 parecidos).
//   · «❤️ Tus favoritos»: los platos que guardó con el corazón (con sesión).
//   · «🔥 Lo más pedido hoy/esta semana»: QUITADO de la carta (dueño, dic 2026); ya no se pide al servidor.
//   · «Viste hace poco»: platos que abrió, con «Borrar». Con sesión también se guarda en su cuenta (otro dispositivo).
// Todo se pide después de mostrar la carta. Máximo 3 filas, para no empujar la carta muy abajo.
import { useEffect, useMemo, useState } from "react";
import { Heart, History, Minus, Plus, Users, UtensilsCrossed, X } from "lucide-react";
import { useCartStore } from "@/lib/ecommerce/cart-store";
import { liquido } from "./BienvenidaCliente";
import type { StoreProduct } from "@/lib/ecommerce/storefront-data";
import { clp } from "@/lib/ecommerce/format";
import { borrarVistos, cuentaLite, guardado, guardarVistosEnCuenta, juntarVistos, leerVistos, paraTi, type MasPedidos, type ParaTi } from "@/lib/ecommerce/cuentaCliente";

const hoy = () => new Date().toISOString().slice(0, 10);

export default function ParaTiCliente({ restaurantId, products, color, tema = "claro", onAbrir, onAgregar, className = "" }: {
  restaurantId: string; products: StoreProduct[]; color: string; tema?: "claro" | "oscuro"; onAbrir: (p: StoreProduct) => void; className?: string;
  /** «+» de cada producto: lo suma al carrito con la lógica de cada diseño (si tiene opciones obligatorias, se abre su ficha). */
  onAgregar?: (p: StoreProduct, el?: HTMLElement | null) => void;
}) {
  const [data, setData] = useState<ParaTi | null>(null);
  const [mas] = useState<MasPedidos | null>(null); // «Lo más pedido»: quitado de la carta
  const reco = data?.reco ?? null;
  const [nombre, setNombre] = useState<string | null>(null);
  const [vistosIds, setVistosIds] = useState<string[]>([]);
  const [miraCerrado, setMiraCerrado] = useState(true);
  const claveMira = `qc-miraesto:${restaurantId}`;
  // «Han pedido lo mismo que tú» se puede quitar para siempre en este local (con la X del título).
  const claveGemelo = `qc-ocultar-gemelo:${restaurantId}`;
  const [gemeloOculto, setGemeloOculto] = useState(false);
  // Cada visita muestra una mezcla distinta de las recomendaciones (las más parecidas siguen saliendo más seguido).
  const [semilla] = useState(() => Math.random());

  useEffect(() => {
    setVistosIds(leerVistos());
    try { setMiraCerrado(localStorage.getItem(claveMira) === hoy()); } catch { setMiraCerrado(false); }
    try { setGemeloOculto(localStorage.getItem(claveGemelo) === "1"); } catch {}
    let vivo = true;
    // Lo guardado de la visita anterior sale al tiro, junto con la carta. La consulta al servidor va por detrás y
    // queda guardada para la próxima visita (así no cambian los platos mientras el cliente los está mirando).
    const g = guardado<ParaTi>("reco", restaurantId);
    if (g) setData(g);
    const t = window.setTimeout(() => {
      paraTi(restaurantId).then((r) => { if (vivo && !g) setData(r); });
      // «Lo más pedido» se quitó de la carta (dueño, dic 2026): no se pide.
      cuentaLite(restaurantId).then((c) => { if (vivo) setNombre(c?.user?.nombre || null); });
    }, g ? 600 : 0);
    return () => { vivo = false; window.clearTimeout(t); };
  }, [restaurantId, claveMira, claveGemelo]);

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
    // Mezcla por visita: puesto en la lista + un poco de azar (los más parecidos igual tienden a salir primero).
    let x = Math.floor(semilla * 2147483647) || 1;
    const azar = () => { x = (x * 48271) % 2147483647; return x / 2147483647; };
    const g = ((reco.gemelo?.ids || []).filter((id) => !pedidos.has(id) && id !== m?.id).map(plato).filter(Boolean) as StoreProduct[])
      .map((p, i) => ({ p, k: i + azar() * 6 })).sort((a, b) => a.k - b.k).map((o) => o.p).slice(0, 6);
    return { mira: m, gemelo: g.length >= 2 ? g : [], top: t };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reco, data, byId, piso, semilla]);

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
    gemelo.length > 0 && !gemeloOculto && "gemelo",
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
    <div className={`flex flex-col gap-7 ${className}`}>
      <style>{`.qc-fila{margin-left:calc(-1 * var(--qc-gut,16px));margin-right:calc(-1 * var(--qc-gut,16px));padding-left:var(--qc-gut,16px);padding-right:var(--qc-gut,16px);scroll-padding-left:var(--qc-gut,16px)}@media (min-width:768px){.qc-fila{margin-left:0;margin-right:0;padding-left:0;padding-right:0}}`}</style>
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
        <Fila icono={Heart} titulo="Tus favoritos" items={favoritos} color={color} oscuro={oscuro} onAbrir={onAbrir} onAgregar={onAgregar} />
      )}

      {ver("gemelo") && (
        <Fila icono={Users} titulo="Han pedido lo mismo que tú" sub="…y además se llevaron esto" items={gemelo} color={color} oscuro={oscuro} onAbrir={onAbrir} onAgregar={onAgregar}
          onOcultar={() => { setGemeloOculto(true); try { localStorage.setItem(claveGemelo, "1"); } catch {} }} />
      )}

      {ver("mas") && (
        <Fila titulo={mas?.periodo === "hoy" ? "Lo más pedido hoy" : "Lo más pedido esta semana"} items={populares} color={color} oscuro={oscuro} onAbrir={onAbrir} onAgregar={onAgregar} />
      )}

      {ver("vistos") && (
        <Fila icono={History} titulo="Viste hace poco" items={vistos} color={color} oscuro={oscuro} onAbrir={onAbrir} onAgregar={onAgregar} accion={{ texto: "Borrar", fn: borrar }} />
      )}
    </div>
  );
}

function Foto({ p, size, color }: { p: StoreProduct; size: number; color: string }) {
  return p.image_url
    ? <img src={p.image_url} alt="" loading="lazy" className="rounded-xl object-cover shrink-0" style={{ width: size, height: size }} />
    : <span className="rounded-xl flex items-center justify-center shrink-0" style={{ width: size, height: size, background: `${color}18`, color }}><UtensilsCrossed className="w-5 h-5" /></span>;
}

// Diseño A (dueño, dic 2026): foto grande con «+» encima (al sumar pasa a «− 1 +»), nombre y precio. Títulos con
// ícono de línea sin color (nada de emojis). En Impact todo es vidrio («liquid glass»).
type Icono = React.ComponentType<{ className?: string; strokeWidth?: number; style?: React.CSSProperties }>;
function Fila({ icono: Ico, titulo, sub, items, color, oscuro, onAbrir, onAgregar, accion, onOcultar }: {
  icono?: Icono; titulo: string; sub?: string; items: StoreProduct[]; color: string; oscuro: boolean; onAbrir: (p: StoreProduct) => void;
  onAgregar?: (p: StoreProduct, el?: HTMLElement | null) => void; accion?: { texto: string; fn: () => void };
  /** X del título: quita la fila y no vuelve a salir. */
  onOcultar?: () => void;
}) {
  const tx = oscuro ? "#fff" : "#292524";
  const tx2 = oscuro ? "rgba(255,255,255,.6)" : "#78716C";
  return (
    <div>
      <div className="flex items-end justify-between gap-3" style={{ marginBottom: 12 }}>
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[17px] font-extrabold tracking-[-.01em]" style={{ color: tx }}>
            {Ico && <Ico className="w-[18px] h-[18px] shrink-0" strokeWidth={2.2} style={{ color: oscuro ? "rgba(255,255,255,.85)" : "#57534E" }} />}
            <span className="truncate">{titulo}</span>
          </p>
          {sub && <p className="text-[13px]" style={{ color: tx2, marginTop: 2 }}>{sub}</p>}
        </div>
        {accion && <button onClick={accion.fn} className="text-[13px] font-semibold shrink-0" style={{ color: tx2 }}>{accion.texto}</button>}
        {onOcultar && <button onClick={onOcultar} aria-label="No mostrar más" title="No mostrar más" className="self-start w-8 h-8 rounded-full flex items-center justify-center shrink-0" style={{ color: oscuro ? "rgba(255,255,255,.55)" : "#A8A29E", marginRight: -7 }}><X className="w-[18px] h-[18px]" /></button>}
      </div>
      {/* La fila llega hasta el borde de la pantalla para deslizarse, pero la primera foto parte en la misma línea que todo
          lo demás (dueño, dic 2026). Con clase propia: en la tienda un «* { margin: 0 }» global anula el -mx-4 de Tailwind. */}
      <div className="qc-fila flex gap-3 overflow-x-auto pb-1" style={{ scrollbarWidth: "none" }}>
        {items.map((p) => <Tarjeta key={p.id} p={p} color={color} oscuro={oscuro} onAbrir={onAbrir} onAgregar={onAgregar} />)}
      </div>
    </div>
  );
}

function Tarjeta({ p, color, oscuro, onAbrir, onAgregar }: {
  p: StoreProduct; color: string; oscuro: boolean; onAbrir: (p: StoreProduct) => void; onAgregar?: (p: StoreProduct, el?: HTMLElement | null) => void;
}) {
  // Cuántos hay en el carrito de este producto sin opciones (los que suma el «+»).
  const cant = useCartStore((s) => s.items.reduce((a, i) => a + (i.product_id === p.id && !i.options?.length && !i.comment ? i.quantity : 0), 0));
  const updateQty = useCartStore((s) => s.updateQty);
  const conOpciones = !!p.option_groups?.some((g) => g.is_required);
  const sumar = (e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    if (conOpciones || !onAgregar) { onAbrir(p); return; }
    onAgregar(p, e.currentTarget);
  };
  const restar = (e: React.MouseEvent) => { e.stopPropagation(); updateQty(p.id, [], -1); };
  const vidrio: React.CSSProperties = {
    background: "rgba(255,255,255,.16)", backdropFilter: "blur(14px) saturate(180%)", WebkitBackdropFilter: "blur(14px) saturate(180%)",
    border: "1px solid rgba(255,255,255,.28)", boxShadow: "inset 0 1px 0 rgba(255,255,255,.35), 0 6px 18px rgba(0,0,0,.35)", color: "#fff",
  };
  return (
    <div role="button" tabIndex={0} onClick={() => onAbrir(p)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onAbrir(p); }}
      className="shrink-0 w-[150px] md:w-[168px] text-left cursor-pointer select-none">
      <div className="relative">
        {p.image_url
          ? <img src={p.image_url} alt="" loading="lazy" className="w-full h-[118px] md:h-[128px] object-cover" style={{ borderRadius: oscuro ? 20 : 18, ...(oscuro ? { border: "1px solid rgba(255,255,255,.08)" } : {}) }} />
          : <span className="w-full h-[118px] md:h-[128px] flex items-center justify-center" style={{ borderRadius: oscuro ? 20 : 18, background: oscuro ? "rgba(255,255,255,.06)" : `color-mix(in srgb, ${color} 10%, #fff)`, color: oscuro ? "rgba(255,255,255,.6)" : color }}><UtensilsCrossed className="w-7 h-7" /></span>}
        {cant > 0 && !conOpciones ? (
          <span className="absolute right-2 bottom-2 flex items-center gap-1 h-[34px] px-1 rounded-full text-[14px] font-extrabold"
            style={oscuro ? { ...liquido(color), borderRadius: 999 } : { background: color, color: "#fff", boxShadow: "0 2px 8px rgba(0,0,0,.18)" }}>
            <button onClick={restar} aria-label="Quitar uno" className="w-[26px] h-[26px] rounded-full flex items-center justify-center"><Minus className="w-4 h-4" strokeWidth={2.6} /></button>
            <span className="min-w-[12px] text-center">{cant}</span>
            <button onClick={sumar} aria-label="Agregar otro" className="w-[26px] h-[26px] rounded-full flex items-center justify-center"><Plus className="w-4 h-4" strokeWidth={2.6} /></button>
          </span>
        ) : (
          <button onClick={sumar} aria-label={`Agregar ${p.name}`} className="absolute right-2 bottom-2 w-[34px] h-[34px] rounded-full flex items-center justify-center active:scale-90 transition"
            style={oscuro ? vidrio : { background: "#fff", color, boxShadow: "0 2px 8px rgba(0,0,0,.18)" }}>
            <Plus className="w-[18px] h-[18px]" strokeWidth={2.8} />
          </button>
        )}
      </div>
      <span className="block mt-2 text-[14px] font-bold leading-tight line-clamp-2" style={{ color: oscuro ? "#fff" : "#292524" }}>{p.name}</span>
      <span className="block mt-0.5 text-[13.5px] font-bold" style={{ color: oscuro ? `color-mix(in srgb, ${color} 55%, #fff)` : color }}>{clp(p.price)}</span>
    </div>
  );
}

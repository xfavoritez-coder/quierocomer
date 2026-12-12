"use client";
// Saludo del cliente con sesión, arriba de la carta (dueño, dic 2026): «Hola, Juan 👋» y su último pedido con
// «Repetir» (vuelve a poner esos productos en el carrito con los precios de hoy). Va en los 3 diseños (Modern,
// Impact y Classic). Solo consulta si hay sesión (cookie qr_user_id) y después de mostrar la carta; se puede cerrar
// y no vuelve a salir en esa visita.
import { useEffect, useMemo, useState } from "react";
import { Gift, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";
import type { StoreProduct } from "@/lib/ecommerce/storefront-data";
import { useCartStore } from "@/lib/ecommerce/cart-store";
import { cuentaLite, guardado, reordenar, resumenItems, haceCuanto, type CuentaLite } from "@/lib/ecommerce/cuentaCliente";
import { guardarCuponPendiente } from "@/lib/ecommerce/pendingCoupon";
import { registrarActividad } from "@/lib/ecommerce/actividadCliente";

export default function BienvenidaCliente({ restaurantId, products, color, tema = "claro", onAgregado, className = "" }: {
  restaurantId: string; products: StoreProduct[]; color: string; tema?: "claro" | "oscuro"; onAgregado?: () => void; className?: string;
}) {
  const [c, setC] = useState<CuentaLite | null>(null);
  const [cerrado, setCerrado] = useState(false);
  const clave = `qc-bienvenida:${restaurantId}`;
  const addItem = useCartStore((s) => s.addItem);

  useEffect(() => {
    try { if (sessionStorage.getItem(clave) === "1") { setCerrado(true); return; } } catch {}
    let vivo = true;
    // Lo de la visita anterior sale al tiro, junto con la carta; después se refresca por detrás (no frena la página).
    const g = guardado<CuentaLite>("lite", restaurantId);
    if (g?.user) setC(g);
    const t = window.setTimeout(() => { cuentaLite(restaurantId).then((d) => { if (vivo && d?.user) setC(d); }); }, g ? 300 : 0);
    return () => { vivo = false; window.clearTimeout(t); };
  }, [restaurantId, clave]);

  const ultimo = c?.ultimo || null;
  // Foto del primer producto del pedido que siga en la carta.
  const foto = useMemo(() => {
    if (!ultimo) return null;
    const byId = new Map(products.map((p) => [p.id, p]));
    for (const it of ultimo.items || []) { const p = it.product_id ? byId.get(it.product_id) : undefined; if (p?.image_url) return p.image_url; }
    return null;
  }, [ultimo, products]);
  // ¿Queda algo de ese pedido que se pueda volver a pedir?
  const repetible = useMemo(() => {
    if (!ultimo) return false;
    const ids = new Set(products.filter((p) => !p.is_sold_out).map((p) => p.id));
    return (ultimo.items || []).some((it) => it.product_id && ids.has(it.product_id));
  }, [ultimo, products]);

  if (cerrado || !c?.user) return null;
  const oscuro = tema === "oscuro";
  if (c.cumple) return <Cumple c={c} color={color} oscuro={oscuro} className={className} onCerrar={() => { setCerrado(true); try { sessionStorage.setItem(clave, "1"); } catch {} }} />;
  const cerrar = () => { setCerrado(true); try { sessionStorage.setItem(clave, "1"); } catch {} };
  const repetir = () => {
    if (!ultimo) return;
    registrarActividad(restaurantId, "repetir_pedido", { desde: "saludo" });
    const r = reordenar(ultimo.items, products, addItem);
    if (r.agregados) { toast.success(r.omitidos ? `Agregamos tu pedido (${r.omitidos} ya no está${r.omitidos > 1 ? "n" : ""} disponible${r.omitidos > 1 ? "s" : ""})` : "Agregamos tu último pedido al carrito"); onAgregado?.(); }
    else toast.error("Esos productos ya no están disponibles");
  };

  const nombre = c.user.nombre;
  const its = (ultimo?.items || []).filter((it) => (it.name || it.dishName || "").trim());
  const primero = its[0];
  const nomPrimero = primero ? `${primero.quantity > 1 ? `${primero.quantity}× ` : ""}${(primero.name || primero.dishName || "").trim()}` : "";
  const resto = its.length > 1 ? `+ ${resumenItems(its.slice(1), 1)}` : "";
  const total = ultimo && Number(ultimo.total) > 0 ? `$${Math.round(Number(ultimo.total)).toLocaleString("es-CL")}` : "";
  const tx = oscuro ? "#fff" : "#292524";
  const tx2 = oscuro ? "rgba(255,255,255,.6)" : "#78716C";

  // Diseño A v2 (dueño, dic 2026): saludo grande arriba y, debajo, la tarjeta del último pedido con «Repetir pedido» en
  // un tono suave del color de la tienda (no el color fuerte del encabezado). Oscuro (Impact): todo en vidrio «liquid glass».
  return (
    <div className={`@container relative ${className}`} style={{ color: tx }}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[24px] font-extrabold leading-tight tracking-[-.02em] truncate" style={{ color: tx }}>{nombre ? `Hola, ${nombre} 👋` : "¡Hola de nuevo! 👋"}</p>
          <p className="text-[14px]" style={{ color: tx2, marginTop: 2 }}>{ultimo && repetible ? "¿Lo de siempre o algo nuevo?" : "¿Qué se te antoja hoy?"}</p>
        </div>
        <button onClick={cerrar} aria-label="Cerrar" className="shrink-0 rounded-full flex items-center justify-center transition"
          style={oscuro
            ? { width: 32, height: 32, background: "rgba(255,255,255,.10)", border: "1px solid rgba(255,255,255,.16)", boxShadow: "inset 0 1px 0 rgba(255,255,255,.25)", color: "#eaeaea", backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)" }
            : { width: 32, height: 32, color: "#A8A29E", marginRight: -7 }}>
          <X className="w-[18px] h-[18px]" />
        </button>
      </div>
      {ultimo && repetible && (
        <div className="grid grid-cols-[72px_minmax(0,1fr)] @lg:grid-cols-[72px_minmax(0,1fr)_auto] gap-x-3 gap-y-3 items-center"
          style={{ ...(oscuro
            ? { borderRadius: 24, background: "linear-gradient(135deg, rgba(255,255,255,.10), rgba(255,255,255,.035))", border: "1px solid rgba(255,255,255,.13)", boxShadow: "inset 0 1px 0 rgba(255,255,255,.14), 0 12px 32px rgba(0,0,0,.3)", backdropFilter: "blur(20px) saturate(160%)", WebkitBackdropFilter: "blur(20px) saturate(160%)" }
            : { borderRadius: 22, background: "#fff", boxShadow: "0 1px 2px rgba(0,0,0,.04), 0 8px 24px rgba(30,25,15,.06)" }),
            // Relleno de 16 px: la foto y el botón quedan en la misma línea interior que la tarjeta de la sucursal.
            padding: 16, marginTop: 14 }}>
          {foto
            ? <img src={foto} alt="" className="w-[72px] h-[72px] object-cover" style={{ borderRadius: 16 }} loading="lazy" />
            : <div className="w-[72px] h-[72px] flex items-center justify-center" style={{ borderRadius: 16, background: `color-mix(in srgb, ${color} 14%, transparent)`, color: oscuro ? "#fff" : color }}><RotateCcw className="w-6 h-6" /></div>}
          <div className="min-w-0">
            <p className="text-[11.5px] font-bold uppercase tracking-[.08em]" style={{ color: tx2 }}>Tu último pedido · {haceCuanto(ultimo.createdAt)}</p>
            <p className="text-[16.5px] font-bold leading-snug mt-0.5 truncate" style={{ color: tx }}>{nomPrimero || resumenItems(ultimo.items)}</p>
            {(resto || total) && <p className="text-[13.5px] mt-0.5 truncate" style={{ color: tx2 }}>{[resto, total].filter(Boolean).join(" · ")}</p>}
          </div>
          <button onClick={repetir} className={`col-span-2 @lg:col-span-1 inline-flex items-center justify-center gap-2 rounded-full whitespace-nowrap active:scale-[.97] transition h-12 px-6 text-[15.5px] font-bold${oscuro ? "" : " qc-repetir"}`}
            style={oscuro ? { ...liquido(color), fontWeight: 800 } : ({ ["--qc" as string]: color } as React.CSSProperties)}>
            <RotateCcw className="w-[18px] h-[18px]" strokeWidth={2.5} /> Repetir pedido
          </button>
        </div>
      )}
      {/* Tono suave del color de la tienda: con oklch queda más vivo (un verde menta si la tienda es verde); si el
          navegador no lo entiende, usa la mezcla con blanco. */}
      {!oscuro && <style>{`.qc-repetir{background:color-mix(in srgb,var(--qc) 14%,#fff);color:var(--qc)}@supports (color:oklch(from red l c h)){.qc-repetir{background:oklch(from var(--qc) .935 clamp(.025,c,.045) h);color:oklch(from var(--qc) min(l,.42) c h)}}.qc-repetir:hover{filter:brightness(.97)}`}</style>}
    </div>
  );
}

/** Botón «liquid glass» del tema Impact (igual al botón del carrito de ImpactStoreFront). */
export function liquido(accent: string): React.CSSProperties {
  return {
    color: "#fff",
    background: `color-mix(in srgb, ${accent} 26%, rgba(255,255,255,0.10))`,
    backdropFilter: "blur(18px) saturate(185%) brightness(1.06)", WebkitBackdropFilter: "blur(18px) saturate(185%) brightness(1.06)",
    border: `1px solid color-mix(in srgb, ${accent} 30%, rgba(255,255,255,0.22))`,
    boxShadow: `inset 0 1px 0 rgba(255,255,255,0.32), 0 10px 28px color-mix(in srgb, ${accent} 30%, rgba(0,0,0,0.4))`,
    textShadow: "0 1px 6px rgba(0,0,0,0.35)", borderRadius: 999,
  };
}

/** X de cerrar: en Impact es un círculo de vidrio; en claro, solo el ícono. */
export function BotonCerrar({ oscuro, onClick, sobreColor = false }: { oscuro: boolean; onClick: (e: React.MouseEvent) => void; sobreColor?: boolean }) {
  return (
    <button onClick={onClick} aria-label="Cerrar" className="absolute top-2.5 right-2.5 z-[3] rounded-full flex items-center justify-center transition"
      style={oscuro
        ? { width: 30, height: 30, background: "rgba(255,255,255,.12)", border: "1px solid rgba(255,255,255,.16)", boxShadow: "inset 0 1px 0 rgba(255,255,255,.3), 0 2px 8px rgba(0,0,0,.28)", color: "#eaeaea" }
        : { width: 28, height: 28, color: sobreColor ? "rgba(255,255,255,.75)" : "#A8A29E" }}>
      <X className={oscuro ? "w-3.5 h-3.5" : "w-4 h-4"} />
    </button>
  );
}

// Semana de su cumpleaños: saludo (gratis para todos) + el regalo que el local configuró en Mi restaurante, con
// «Usar mi regalo» que lo deja listo para aplicarse solo al pagar.
function Cumple({ c, color, oscuro, className, onCerrar }: { c: CuentaLite; color: string; oscuro: boolean; className: string; onCerrar: () => void }) {
  const [usado, setUsado] = useState(false);
  const cu = c.cumple!;
  const rg = cu.regalo && cu.regalo.codigo && !cu.regalo.usado ? cu.regalo : null;
  const nombre = c.user?.nombre;
  const hasta = rg ? new Date(new Date(rg.vence).getTime() - 5 * 3600e3).toLocaleDateString("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" }) : "";
  const unDia = rg ? new Date(rg.vence).getTime() - Date.now() < 30 * 3600e3 : false;
  const que = rg ? (rg.tipo === "pct" ? `${rg.pct}% de descuento en tu pedido` : `${rg.texto} de regalo`) : "";
  const usar = () => {
    if (!rg?.codigo) return;
    guardarCuponPendiente(rg.codigo);
    setUsado(true);
    toast.success("¡Listo! Tu regalo se aplica solo al pagar");
  };
  const tx2 = oscuro ? "rgba(255,255,255,.7)" : "#57534E";
  return (
    <div className={`relative rounded-2xl p-4 text-center overflow-hidden ${className}`}
      style={oscuro
        ? { background: `linear-gradient(150deg, color-mix(in srgb, ${color} 28%, #1a1a1a), #1a1a1a 70%)`, border: "1px solid rgba(255,255,255,.12)", color: "#fff" }
        : { background: "linear-gradient(150deg,#FFF1C7,#FFE3EA 60%,#EEE6FF)", border: "1px solid #F3E3C8" }}>
      <BotonCerrar oscuro={oscuro} onClick={onCerrar} />
      <div className="text-[34px] leading-none">🎂</div>
      <p className="mt-1.5 text-[17px] font-extrabold leading-tight" style={{ color: oscuro ? "#fff" : "#292524" }}>
        {cu.esHoy ? `¡Feliz cumpleaños${nombre ? `, ${nombre}` : ""}!` : `¡Feliz semana de cumpleaños${nombre ? `, ${nombre}` : ""}!`}
      </p>
      <p className="mt-0.5 text-[13px]" style={{ color: tx2 }}>Que tengas un día increíble. Gracias por ser parte de esta casa.</p>
      {rg && (
        <div className="mt-3 flex items-center gap-3 rounded-xl p-2.5 text-left" style={{ background: oscuro ? "rgba(255,255,255,.08)" : "#fff" }}>
          <span className="w-10 h-10 rounded-full flex items-center justify-center shrink-0" style={{ background: `${color}1F`, color }}><Gift className="w-5 h-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-bold" style={{ color: oscuro ? "#fff" : "#292524" }}>Te regalamos {que}</span>
            <span className="block text-[12px]" style={{ color: oscuro ? "rgba(255,255,255,.6)" : "#78716C" }}>{unDia ? "Válido hoy" : `Válido hasta el ${hasta}`} · {rg.codigo}</span>
          </span>
          <button onClick={usar} disabled={usado} className="shrink-0 rounded-xl px-3.5 py-2.5 text-[13px] font-bold text-white whitespace-nowrap active:scale-95 transition disabled:opacity-60" style={{ background: color }}>
            {usado ? "Listo ✓" : "Usar mi regalo"}
          </button>
        </div>
      )}
    </div>
  );
}

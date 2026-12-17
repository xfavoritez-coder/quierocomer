"use client";
import { useState, useEffect, useRef } from "react";
import { anotarVisto } from "@/lib/ecommerce/cuentaCliente";
import { parseIncludes } from "@/lib/ecommerce/includes";
import { X, Plus, Minus, UtensilsCrossed, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import type { StoreProduct } from "@/lib/ecommerce/storefront-data";
import { useCartStore, type CartItemOption } from "@/lib/ecommerce/cart-store";
import { clp } from "@/lib/ecommerce/format";
import { useCloseAnimation } from "@/lib/ecommerce/useCloseAnimation";
import JuntoCon from "./JuntoCon";

interface Props {
  product: StoreProduct;
  primaryColor: string;
  onClose: () => void;
  // Tema base: la foto se scrollea junto con la descripción y sin degradado.
  scrollImage?: boolean;
  /** La imagen baja junto con el detalle (sin cambiar su tamaño ni el degradado). Tema Impact (dueño, dic 2026). */
  scrollJunto?: boolean;
  // Modo marca: aún no se eligió sucursal. En vez de agregar, se intercepta el
  // botón para que el cliente elija primero dónde pedir (dirección / retiro).
  intercept?: boolean;
  onIntercept?: () => void;
  /** «Notas por producto» activado en Configuración de la tienda online: muestra el campo de nota. */
  itemNotes?: boolean;
  /** Venta cruzada «Suelen pedirlo con»: la carta completa, el local y cómo abrir otro producto. Sin esto no se muestra. */
  crossSell?: { products: StoreProduct[]; restaurantId: string; onOpen: (p: StoreProduct) => void; catNombre?: (id: string) => string };
}

export default function ProductModal({ product, primaryColor, onClose, scrollImage, scrollJunto, intercept, onIntercept, itemNotes, crossSell }: Props) {
  const [qty, setQty] = useState(1);
  const [nota, setNota] = useState("");
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [errorGroupId, setErrorGroupId] = useState<string | null>(null);
  const groupRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const addItem = useCartStore((s) => s.addItem);
  const { closing, requestClose } = useCloseAnimation(onClose);

  const groups = product.option_groups ?? [];
  const includeItems = parseIncludes(product.detailed_description);

  // «Viste hace poco» (cuenta del cliente): se anota en este navegador, sin consultar nada.
  useEffect(() => { anotarVisto(product.id); }, [product.id]);

  // Bloquear scroll del body sin salto por la barra de scroll
  useEffect(() => {
    const scrollbarW = window.innerWidth - document.documentElement.clientWidth;
    const prevOverflow = document.body.style.overflow;
    const prevPadding = document.body.style.paddingRight;
    document.body.style.overflow = "hidden";
    if (scrollbarW > 0) document.body.style.paddingRight = `${scrollbarW}px`;
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPadding;
    };
  }, []);

  function toggleOption(groupId: string, valueId: string, maxSelect: number) {
    setErrorGroupId((cur) => (cur === groupId ? null : cur));
    setSelectedOptions((prev) => {
      const current = prev[groupId];
      if (maxSelect === 1) return { ...prev, [groupId]: valueId };
      const ids = current ? current.split(",").filter(Boolean) : [];
      if (ids.includes(valueId)) return { ...prev, [groupId]: ids.filter((id) => id !== valueId).join(",") };
      if (ids.length >= maxSelect) return prev;
      return { ...prev, [groupId]: [...ids, valueId].join(",") };
    });
  }

  // Preguntas «repetibles» (allow_repeat): la misma opción puede ir varias veces ("a,a,a,b").
  const idsDe = (groupId: string) => (selectedOptions[groupId] ?? "").split(",").filter(Boolean);
  const cantidad = (groupId: string, valueId: string) => idsDe(groupId).filter((x) => x === valueId).length;
  function cambiarCantidad(groupId: string, valueId: string, delta: number, maxSelect: number) {
    setErrorGroupId((cur) => (cur === groupId ? null : cur));
    setSelectedOptions((prev) => {
      const ids = (prev[groupId] ?? "").split(",").filter(Boolean);
      if (delta > 0) { if (ids.length >= maxSelect) return prev; ids.push(valueId); }
      else { const i = ids.lastIndexOf(valueId); if (i < 0) return prev; ids.splice(i, 1); }
      return { ...prev, [groupId]: ids.join(",") };
    });
  }

  function isSelected(groupId: string, valueId: string): boolean {
    return (selectedOptions[groupId] ?? "").split(",").includes(valueId);
  }

  const optionsDelta = groups.reduce((sum, g) => {
    // Cada vez que aparece la opción suma su precio (las repetibles pueden venir varias veces).
    const selected = (selectedOptions[g.id] ?? "").split(",").filter(Boolean);
    return sum + selected.reduce((s, id) => s + (g.values.find((v) => v.id === id)?.price_delta ?? 0), 0);
  }, 0);
  const unitPrice = product.price + optionsDelta;

  function handleAdd() {
    // Modo marca sin sucursal elegida: no agregamos; disparamos la elección de
    // sucursal (dirección / retiro). El catálogo cambiará al de esa sucursal y el
    // cliente volverá a agregar con los ids correctos.
    if (intercept) { onIntercept?.(); return; }
    for (const g of groups) {
      const count = (selectedOptions[g.id] ?? "").split(",").filter(Boolean).length;
      const needed = Math.max(g.is_required ? 1 : 0, g.min_select);
      if (count < needed) {
        toast.error(needed > 1 ? `Elige al menos ${needed} en ${g.name}` : `Debes seleccionar ${g.name}`);
        // Desliza el modal hasta el grupo que falta y lo resalta un momento.
        setErrorGroupId(g.id);
        groupRefs.current[g.id]?.scrollIntoView({ behavior: "smooth", block: "center" });
        setTimeout(() => setErrorGroupId((cur) => (cur === g.id ? null : cur)), 2000);
        return;
      }
    }

    const options: CartItemOption[] = [];
    for (const g of groups) {
      const ids = (selectedOptions[g.id] ?? "").split(",").filter(Boolean);
      for (const id of ids) {
        const v = g.values.find((vv) => vv.id === id);
        if (v) options.push({ group_id: g.id, group_name: g.name, value_id: v.id, value: v.name, price_delta: v.price_delta, toteat_modifier_code: v.toteat_modifier_code });
      }
    }

    addItem({
      product_id: product.id,
      name: product.name,
      unit_price: unitPrice,
      base_price: product.price,
      quantity: qty,
      image_url: product.image_url,
      toteat_code: product.toteat_code,
      is_happy_hour: product.is_happy_hour === true,
      promo_id: product.promo_id ?? null,
      options,
      ...(itemNotes && nota.trim() ? { comment: nota.replace(/\s+/g, " ").trim().slice(0, 140) } : {}),
    });
    window.dispatchEvent(new CustomEvent("cart:item-added"));
    onClose(); // cierre inmediato al agregar: solo se anima el carrito, no el modal
  }

  // Imagen del producto. En el tema base (scrollImage) tiene SIEMPRE la misma
  // altura (1/2 de la pantalla) y va sin degradado; se desplaza junto con la
  // descripción (por eso shrink-0: nunca se comprime según el texto).
  const imgSizeCls = scrollImage ? "h-[50vh] shrink-0" : "aspect-square sm:aspect-auto sm:h-52 shrink-0";
  const imageBlock = product.image_url ? (
    <div className={`relative ${imgSizeCls} sm:rounded-t-3xl overflow-hidden`}>
      <img src={product.image_url} alt={product.name} className="w-full h-full object-cover" />
      {!scrollImage && (
        <div className="absolute inset-x-0 bottom-0 pointer-events-none" style={{ height: "45%", background: "linear-gradient(to bottom, transparent, var(--carta-surface, #ffffff))" }} />
      )}
    </div>
  ) : (
    <div className={`${scrollImage ? "h-[50vh] shrink-0" : "h-32 shrink-0"} sm:rounded-t-3xl bg-gray-100 flex items-center justify-center`}><UtensilsCrossed size={44} className="text-gray-300" strokeWidth={1.5} /></div>
  );

  const details = (
    <>
      <div>
        <h2 className="text-xl font-black text-gray-900 leading-tight">{product.name}</h2>
        {product.original_price ? (
          <div className="mt-1 flex items-center gap-2">
            <span className="text-lg font-black" style={{ color: primaryColor }}>{clp(product.price)}</span>
            <span className="text-sm text-gray-400 line-through">{clp(product.original_price)}</span>
          </div>
        ) : (
          <p className="mt-1 text-lg font-black" style={{ color: primaryColor }}>{clp(product.price)}</p>
        )}
        {product.description && <p className="mt-2 text-sm text-gray-500 leading-relaxed whitespace-pre-line">{product.description}</p>}
        {includeItems.length > 0 && (
          <div className="mt-4">
            <p className="text-[11px] font-black uppercase tracking-wider text-gray-500 mb-2">Incluye</p>
            <div className="flex flex-col gap-1.5">
              {includeItems.map((it, i) => (
                <div key={i} className="bg-gray-50 rounded-xl pl-3 pr-3 py-2.5" style={{ borderLeft: `3px solid ${primaryColor}` }}>
                  <p className="text-sm font-bold text-gray-900 leading-snug">{it.title}</p>
                  {it.detail && <p className="text-xs text-gray-500 mt-0.5 leading-snug">{it.detail}</p>}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Grupos de opciones */}
      {groups.map((group) => (
        <div
          key={group.id}
          ref={(el) => { groupRefs.current[group.id] = el; }}
          className={`scroll-mt-4 rounded-2xl transition-all ${errorGroupId === group.id ? "ring-2 ring-red-400 bg-red-50/60 p-3 -mx-1" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <span className="font-bold text-sm text-gray-800">{group.name}</span>
            {group.is_required && (
              <span className="text-[10px] font-black bg-red-50 text-red-600 border border-red-200 rounded-full px-2 py-0.5">Obligatorio</span>
            )}
            {group.max_select > 1 && (
              group.allow_repeat
                ? <span className="ml-auto text-[11px] font-semibold" style={{ color: idsDe(group.id).length >= group.max_select ? primaryColor : "#9CA3AF" }}>{idsDe(group.id).length >= group.max_select ? "Completo" : `${idsDe(group.id).length} de ${group.max_select}`}</span>
                : !new RegExp(`(^|\\D)${group.max_select}(\\D|$)`).test(group.name) && <span className="text-[10px] font-semibold text-gray-400">Hasta {group.max_select}</span>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            {group.values.map((v) => {
              const sel = isSelected(group.id, v.id);
              const soldOut = v.is_sold_out === true;
              if (group.allow_repeat) {
                const n = cantidad(group.id, v.id);
                const lleno = idsDe(group.id).length >= group.max_select;
                return (
                  <div key={v.id} className={`flex items-center justify-between rounded-xl border px-3 py-2 transition ${soldOut ? "border-gray-200 opacity-50" : n ? "border-2" : "border-gray-200"}`} style={n && !soldOut ? { borderColor: primaryColor, background: `${primaryColor}10` } : {}}>
                    <span className="min-w-0">
                      <span className={`block text-sm font-medium ${soldOut ? "text-gray-400 line-through" : "text-gray-700"}`}>{v.name}</span>
                      {!soldOut && v.price_delta !== 0 && <span className="text-xs text-gray-500">{v.price_delta > 0 ? "+" : ""}{clp(v.price_delta)}</span>}
                    </span>
                    {soldOut ? (
                      <span className="text-[10px] font-black bg-gray-100 text-gray-500 border border-gray-200 rounded-full px-2 py-0.5">Agotado</span>
                    ) : (
                      <span className="flex items-center gap-2.5 shrink-0">
                        <button type="button" aria-label={`Quitar ${v.name}`} disabled={!n} onClick={() => cambiarCantidad(group.id, v.id, -1, group.max_select)} className="grid h-8 w-8 place-items-center rounded-full border-[1.5px] text-lg leading-none disabled:opacity-30" style={{ borderColor: n ? primaryColor : "#D1D5DB", color: n ? primaryColor : "#9CA3AF" }}>−</button>
                        <span className="w-4 text-center text-sm font-bold text-gray-800 tabular-nums">{n}</span>
                        <button type="button" aria-label={`Agregar ${v.name}`} disabled={lleno} onClick={() => cambiarCantidad(group.id, v.id, 1, group.max_select)} className="grid h-8 w-8 place-items-center rounded-full border-[1.5px] text-lg leading-none disabled:opacity-30" style={{ borderColor: primaryColor, color: primaryColor }}>+</button>
                      </span>
                    )}
                  </div>
                );
              }
              return (
                <label key={v.id} className={`flex items-center justify-between rounded-xl border px-3 py-2.5 transition ${soldOut ? "border-gray-200 opacity-50 cursor-not-allowed" : `cursor-pointer ${sel ? "border-2" : "border-gray-200 hover:border-gray-300"}`}`} style={sel && !soldOut ? { borderColor: primaryColor, background: `${primaryColor}10` } : {}}>
                  <span className={`text-sm font-medium ${soldOut ? "text-gray-400 line-through" : "text-gray-700"}`}>{v.name}</span>
                  <div className="flex items-center gap-2">
                    {soldOut ? (
                      <span className="text-[10px] font-black bg-gray-100 text-gray-500 border border-gray-200 rounded-full px-2 py-0.5">Agotado</span>
                    ) : (
                      <>
                        {v.price_delta !== 0 && (
                          <span className="text-xs text-gray-500">{v.price_delta > 0 ? "+" : ""}{clp(v.price_delta)}</span>
                        )}
                        <input
                          type={group.max_select === 1 ? "radio" : "checkbox"}
                          name={`group-${group.id}`}
                          checked={sel}
                          onChange={() => toggleOption(group.id, v.id, group.max_select)}
                          style={{ accentColor: primaryColor }}
                        />
                      </>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      ))}

      {/* Nota para este producto (solo si el local lo activó en Configuración) */}
      {itemNotes && (
        <div>
          <label htmlFor={`nota-${product.id}`} className="flex items-center gap-2 mb-2">
            <span className="font-bold text-sm text-gray-800">Nota para este producto</span>
            <span className="text-[10px] font-semibold text-gray-400">Opcional</span>
          </label>
          <textarea
            id={`nota-${product.id}`}
            value={nota}
            onChange={(e) => setNota(e.target.value.slice(0, 140))}
            maxLength={140}
            rows={2}
            placeholder="Ej: sin cebolla, salsa aparte"
            className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-[16px] sm:text-sm text-gray-700 placeholder:text-gray-400 resize-none focus:outline-none"
            onFocus={(e) => { e.currentTarget.style.borderColor = primaryColor; }}
            onBlur={(e) => { e.currentTarget.style.borderColor = ""; }}
          />
          {nota.length > 100 && <p className="text-[11px] text-gray-400 text-right mt-0.5">{nota.length}/140</p>}
        </div>
      )}

      {/* Venta cruzada: lo que se pide junto con este producto (en modo marca sin sucursal no, porque no se puede agregar) */}
      {crossSell && !intercept && crossSell.products.length > 1 && (
        <JuntoCon product={product} products={crossSell.products} restaurantId={crossSell.restaurantId} primaryColor={primaryColor} onOpen={crossSell.onOpen} catNombre={crossSell.catNombre} />
      )}
    </>
  );

  // ── Arrastrar hacia abajo para cerrar (solo mobile / touch) ──────────────
  // Se arma solo si el área de scroll está arriba del todo, para no pelear con el
  // scroll interno. Al soltar: si se arrastró lo suficiente, cierra; si no, vuelve.
  const dragStartY = useRef<number | null>(null);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const onTouchStart = (e: React.TouchEvent) => {
    if ((scrollerRef.current?.scrollTop ?? 0) > 0) { dragStartY.current = null; return; }
    dragStartY.current = e.touches[0].clientY;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (dragStartY.current == null) return;
    const dy = e.touches[0].clientY - dragStartY.current;
    if (dy <= 0) { if (!dragging) dragStartY.current = null; return; }
    if (!dragging) setDragging(true);
    setDragY(dy);
  };
  const onTouchEnd = () => {
    if (dragStartY.current == null) { setDragging(false); return; }
    const shouldClose = dragY > 110;
    dragStartY.current = null;
    setDragging(false);
    if (shouldClose) { setDragY(typeof window !== "undefined" ? window.innerHeight : 1000); setTimeout(onClose, 220); }
    else setDragY(0);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      {/* Overlay — solo visible en desktop */}
      <div className={`absolute inset-0 bg-black/50 hidden sm:block ${closing ? "qc-fade-out" : "qc-fade-in"}`} onClick={requestClose} />

      {/* Modal — pantalla completa en mobile, centrado en desktop */}
      <div
        className={`relative bg-white w-full h-full sm:h-auto sm:rounded-3xl sm:max-w-md sm:max-h-[90vh] flex flex-col shadow-2xl ${closing ? "qc-modal-out" : "qc-modal-in"}`}
        style={dragY ? { transform: `translateY(${dragY}px)`, transition: dragging ? "none" : "transform .22s ease-out" } : undefined}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        <button onClick={requestClose} className="qc-glass-x absolute right-3 z-10 bg-white/90 rounded-full p-1.5 shadow active:scale-90 transition" style={{ top: "calc(0.75rem + env(safe-area-inset-top))" }}>
          <X className="w-5 h-5 text-gray-700" />
        </button>

        {scrollImage || scrollJunto ? (
          // Tema base: imagen + detalle scrollean juntos; solo el footer queda fijo.
          <div ref={scrollerRef} className="flex-1 overflow-y-auto overscroll-contain flex flex-col">
            {imageBlock}
            <div className="p-5 flex flex-col gap-4">{details}</div>
          </div>
        ) : (
          // Otros temas: imagen fija arriba y detalle con scroll propio.
          <>
            {imageBlock}
            <div ref={scrollerRef} className="flex-1 overflow-y-auto overscroll-contain p-5 flex flex-col gap-4">{details}</div>
          </>
        )}

        {/* Footer — cantidad + agregar */}
        <div className="border-t border-gray-100 p-4 flex items-center gap-3 shrink-0" style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}>
          <div className="flex items-center gap-2 bg-gray-100 rounded-xl px-2">
            <button onClick={() => setQty((q) => Math.max(1, q - 1))} className="p-2 text-gray-600">
              <Minus className="w-4 h-4" />
            </button>
            <span className="w-6 text-center font-black text-sm text-gray-900">{qty}</span>
            <button onClick={() => setQty((q) => q + 1)} className="p-2 text-gray-600">
              <Plus className="w-4 h-4" />
            </button>
          </div>
          <button onClick={handleAdd} className="flex-1 py-3 rounded-xl text-white font-black text-sm transition hover:opacity-90 active:scale-[0.98] inline-flex items-center justify-center gap-2" style={{ background: primaryColor }}>
            <ShoppingCart className="w-4 h-4" /> Agregar · {clp(unitPrice * qty)}
          </button>
        </div>
      </div>
    </div>
  );
}

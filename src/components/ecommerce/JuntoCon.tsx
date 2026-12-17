"use client";
// Venta cruzada en la ficha del producto (dueño, dic 2026): «Suelen pedirlo con» (pedidos reales de la marca) y, si
// todavía no hay suficientes pedidos, «Combina bien con» (bebidas, postres, entradas: otra categoría y precio menor).
// Cada tarjeta abre ese producto; el «+» lo agrega directo al carrito si no tiene preguntas obligatorias.
// Se pide recién al abrir la ficha y queda guardado en el navegador mientras la página esté abierta.
import { useEffect, useRef, useState } from "react";
import { Plus, Check, UtensilsCrossed, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import type { StoreProduct } from "@/lib/ecommerce/storefront-data";
import { useCartStore } from "@/lib/ecommerce/cart-store";
import { clp } from "@/lib/ecommerce/format";

const memo = new Map<string, Promise<string[]>>();
function juntoDe(restaurantId: string, productId: string): Promise<string[]> {
  const k = `${restaurantId}:${productId}`;
  let p = memo.get(k);
  if (!p) {
    p = fetch(`/api/ecommerce/junto?restaurantId=${encodeURIComponent(restaurantId)}&productId=${encodeURIComponent(productId)}`)
      .then((r) => (r.ok ? r.json() : { ids: [] }))
      .then((d: { ids?: unknown }) => (Array.isArray(d.ids) ? d.ids.filter((x): x is string => typeof x === "string") : []))
      .catch(() => { memo.delete(k); return []; });
    memo.set(k, p);
  }
  return p;
}

const COMPLEMENTO = /entrada|acompa|bebida|bebestible|drink|jugo|agua|gaseosa|cerveza|vino|limonada|te |café|cafe|postre|helado|mochi|gyoza|edamame|salsa|agregad|extra|side|complement|dip|papas|fritas|ensalada|sopa/i;
const sinPreguntas = (p: StoreProduct) => !p.option_groups.some((g) => g.is_required || g.min_select > 0);

/** Arma la lista: primero lo que de verdad se pide junto; si faltan, complementos de la carta. Máx. 6. */
export function elegirJuntoCon(product: StoreProduct, products: StoreProduct[], idsJuntos: string[], catNombre?: (id: string) => string) {
  const porId = new Map(products.map((p) => [p.id, p]));
  const sirve = (p: StoreProduct | undefined): p is StoreProduct => !!p && p.id !== product.id && !p.is_sold_out && !p.hidden && p.price > 0;
  const juntos = idsJuntos.map((id) => porId.get(id)).filter(sirve).slice(0, 6);
  if (juntos.length >= 2) return { titulo: "Suelen pedirlo con", lista: juntos };
  const usados = new Set(juntos.map((p) => p.id));
  const tope = Math.max(product.price * 0.75, 1);
  const candidatos = products
    .filter((p) => sirve(p) && !usados.has(p.id) && p.category_id !== product.category_id)
    .map((p) => {
      const cat = catNombre?.(p.category_id) ?? "";
      let s = 0;
      if (COMPLEMENTO.test(p.name) || COMPLEMENTO.test(cat)) s += 14;
      if (p.price <= tope) s += 8;
      if (p.image_url) s += 6;
      if (sinPreguntas(p)) s += 4;
      return { p, s };
    })
    .filter((x) => x.s >= 14)
    .sort((a, b) => b.s - a.s || a.p.price - b.p.price);
  // No más de 2 por categoría, para que se vea variado (una bebida, un postre, una entrada…).
  const porCat = new Map<string, number>();
  const extra: StoreProduct[] = [];
  for (const { p } of candidatos) {
    const n = porCat.get(p.category_id) || 0;
    if (n >= 2) continue;
    porCat.set(p.category_id, n + 1);
    extra.push(p);
    if (juntos.length + extra.length >= 6) break;
  }
  const lista = [...juntos, ...extra];
  return { titulo: juntos.length ? "Suelen pedirlo con" : "Combina bien con", lista: lista.length >= 2 ? lista : [] };
}

export default function JuntoCon({ product, products, restaurantId, primaryColor, onOpen, catNombre }: {
  product: StoreProduct;
  products: StoreProduct[];
  restaurantId: string;
  primaryColor: string;
  onOpen?: (p: StoreProduct) => void;
  catNombre?: (id: string) => string;
}) {
  const [ids, setIds] = useState<string[] | null>(null);
  const [listo, setListo] = useState<Set<string>>(new Set());
  const addItem = useCartStore((s) => s.addItem);
  const filaRef = useRef<HTMLDivElement>(null);
  const mover = (dir: number) => filaRef.current?.scrollBy({ left: dir * 256, behavior: "smooth" });

  useEffect(() => {
    let vivo = true;
    setIds(null);
    juntoDe(restaurantId, product.id).then((x) => { if (vivo) setIds(x); });
    return () => { vivo = false; };
  }, [restaurantId, product.id]);

  if (ids === null) return null;
  const { titulo, lista } = elegirJuntoCon(product, products, ids, catNombre);
  if (!lista.length) return null;

  const agregar = (p: StoreProduct) => {
    if (!sinPreguntas(p)) { onOpen?.(p); return; }
    addItem({ product_id: p.id, name: p.name, unit_price: p.price, base_price: p.price, quantity: 1, image_url: p.image_url, toteat_code: p.toteat_code, is_happy_hour: p.is_happy_hour === true, promo_id: p.promo_id ?? null, options: [] });
    window.dispatchEvent(new CustomEvent("cart:item-added", { detail: { productId: p.id } }));
    toast.success(`Agregaste ${p.name}`);
    setListo((s) => new Set(s).add(p.id));
    setTimeout(() => setListo((s) => { const n = new Set(s); n.delete(p.id); return n; }), 1600);
  };

  return (
    <div className="qc-junto -mx-5 pt-1">
      <div className="px-5 mb-2.5 flex items-center justify-between gap-2">
        <p className="text-[11px] font-black uppercase tracking-wider text-gray-500">{titulo}</p>
        {lista.length > 3 && (
          // En computador no hay deslizar con el dedo: flechas sutiles para recorrer la fila.
          <div className="hidden sm:flex items-center gap-1">
            <button type="button" onClick={() => mover(-1)} aria-label="Anteriores" className="w-6 h-6 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:bg-gray-200 transition"><ChevronLeft className="w-3.5 h-3.5" /></button>
            <button type="button" onClick={() => mover(1)} aria-label="Siguientes" className="w-6 h-6 rounded-full bg-gray-100 flex items-center justify-center text-gray-500 hover:bg-gray-200 transition"><ChevronRight className="w-3.5 h-3.5" /></button>
          </div>
        )}
      </div>
      <div ref={filaRef} className="flex gap-2.5 overflow-x-auto px-5 pb-1 qc-junto-row" style={{ scrollbarWidth: "none", WebkitOverflowScrolling: "touch" }}>
        <style>{`.qc-junto-row::-webkit-scrollbar{display:none}`}</style>
        {lista.map((p) => {
          const ok = listo.has(p.id);
          return (
            <div key={p.id} className="shrink-0 w-[118px]">
              <div className="relative">
                <button type="button" onClick={() => onOpen?.(p)} className="block w-full rounded-xl overflow-hidden bg-gray-100 aspect-square" aria-label={`Ver ${p.name}`}>
                  {p.image_url
                    ? <img src={p.image_url} alt="" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                    : <span className="w-full h-full flex items-center justify-center"><UtensilsCrossed size={26} className="text-gray-300" strokeWidth={1.5} /></span>}
                </button>
                <button
                  type="button"
                  onClick={() => agregar(p)}
                  aria-label={sinPreguntas(p) ? `Agregar ${p.name}` : `Elegir opciones de ${p.name}`}
                  className="absolute bottom-1.5 right-1.5 w-8 h-8 rounded-full flex items-center justify-center shadow-md transition active:scale-90"
                  style={{ background: ok ? "#16a34a" : primaryColor }}
                >
                  {ok ? <Check className="w-4 h-4 text-white" strokeWidth={3} /> : <Plus className="w-4 h-4 text-white" strokeWidth={2.75} />}
                </button>
              </div>
              <button type="button" onClick={() => onOpen?.(p)} className="block w-full text-left">
                <span className="mt-1.5 block text-[12px] font-semibold text-gray-800 line-clamp-2" style={{ lineHeight: "16px", height: 32 }}>{p.name}</span>
                <span className="block text-[13px] font-black mt-0.5" style={{ color: primaryColor }}>{clp(p.price)}</span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

import { NextRequest, NextResponse } from "next/server";
import { getEcommerceStorefront } from "@/lib/ecommerce/storefront-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/widget/offers?slug=hand-roll
 *
 * Ofertas vigentes HOY de una tienda, para los widgets nativos (Home Screen) de la
 * app Hand Roll — Android e iOS. Datos PÚBLICOS (catálogo), sin login ni datos del
 * cliente. Reutiliza el mismo motor del storefront (getEcommerceStorefront), que ya
 * aplica el filtro de día de la semana (Chile) y calcula el precio tachado.
 *
 * Fuente de datos (en orden):
 *  1) OFERTAS DEL DÍA: platos con una oferta de la sección "Ofertas" del panel
 *     (/panel/menus?tab=ofertas) activa HOY → `promo_id != null`.
 *  2) FALLBACK (si hoy no hay oferta del día): los platos de la carta con descuento
 *     (`original_price` > `price`), ordenados por el MAYOR % de descuento.
 *
 * En ambos casos se excluye lo agotado/oculto. El widget descarga `imagen` (URL
 * absoluta de Supabase) por su cuenta. `slug` acepta el slug de la tienda o su
 * dominio propio (igual que /api/ecommerce/storefront/[slug]).
 */
export async function GET(req: NextRequest) {
  const slug = (req.nextUrl.searchParams.get("slug") || "hand-roll").trim();
  const data = await getEcommerceStorefront(slug);
  if (!data) return NextResponse.json({ error: "no encontrado" }, { status: 404 });

  // Platos visibles con descuento (precio tachado), con su % de descuento.
  const conDescuento = data.products
    .filter(
      (p) =>
        typeof p.original_price === "number" &&
        p.original_price > p.price &&
        !p.is_sold_out &&
        !p.hidden &&
        !p.hide_from_ordering &&
        p.is_active !== false,
    )
    .map((p) => ({ p, pct: (p.original_price! - p.price) / p.original_price! }))
    // Mayor % de descuento primero (lo que más llama la atención en el widget).
    .sort((a, b) => b.pct - a.pct);

  // 1) Ofertas del día (sección Ofertas del panel activa hoy). 2) Si no hay, la carta.
  const ofertasDelDia = conDescuento.filter(({ p }) => p.promo_id != null);
  const fuente = ofertasDelDia.length > 0 ? "ofertas" : "carta";
  const lista = ofertasDelDia.length > 0 ? ofertasDelDia : conDescuento;

  const ofertas = lista.slice(0, 6).map(({ p }) => ({
    id: p.id,
    nombre: p.name,
    precio: Math.round(p.price),
    precioAntes: Math.round(p.original_price!),
    imagen: p.image_url || null,
    promoId: p.promo_id ?? null,
  }));

  return NextResponse.json(
    { ofertas, fuente, actualizado: new Date().toISOString() },
    { headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } },
  );
}

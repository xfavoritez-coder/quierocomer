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
 * Una "oferta de hoy" = producto visible con `original_price` > `price` y no agotado.
 * El widget consulta este endpoint y descarga `imagen` (URL absoluta de Supabase)
 * por su cuenta. `slug` acepta el slug de la tienda o su dominio propio (igual que
 * /api/ecommerce/storefront/[slug]).
 */
export async function GET(req: NextRequest) {
  const slug = (req.nextUrl.searchParams.get("slug") || "hand-roll").trim();
  const data = await getEcommerceStorefront(slug);
  if (!data) return NextResponse.json({ error: "no encontrado" }, { status: 404 });

  const ofertas = data.products
    .filter(
      (p) =>
        typeof p.original_price === "number" &&
        p.original_price > p.price &&
        !p.is_sold_out &&
        !p.hidden &&
        !p.hide_from_ordering &&
        p.is_active !== false,
    )
    // Mayor descuento primero (lo que más llama la atención en el widget).
    .sort((a, b) => (b.original_price! - b.price) - (a.original_price! - a.price))
    .slice(0, 6)
    .map((p) => ({
      id: p.id,
      nombre: p.name,
      precio: Math.round(p.price),
      precioAntes: Math.round(p.original_price!),
      imagen: p.image_url || null,
      promoId: p.promo_id ?? null,
    }));

  return NextResponse.json(
    { ofertas, actualizado: new Date().toISOString() },
    { headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } },
  );
}

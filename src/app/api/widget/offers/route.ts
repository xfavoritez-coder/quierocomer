import { NextRequest, NextResponse } from "next/server";
import { getEcommerceStorefront } from "@/lib/ecommerce/storefront-data";
import { chileWallString } from "@/lib/ecommerce/hours";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/widget/offers?slug=hand-roll
 *
 * Datos para los widgets nativos (Home Screen) de la app Hand Roll — Android e iOS.
 * PÚBLICOS (catálogo + estado abierto/cerrado), sin login ni datos del cliente.
 * Reutiliza el motor del storefront (getEcommerceStorefront), que ya aplica el filtro
 * de día (Chile) y calcula el precio tachado + el estado de apertura.
 *
 * Fuente de ofertas (en orden):
 *  1) OFERTAS DEL DÍA: platos con una oferta de la sección "Ofertas" del panel
 *     (/panel/menus?tab=ofertas) activa HOY → `promo_id != null`.
 *  2) FALLBACK (si hoy no hay oferta del día): los platos de la carta con descuento,
 *     ordenados por el MAYOR % de descuento.
 *
 * `titulo` es un mensaje DINÁMICO según la hora de Chile y si el local está abierto:
 *   antes de abrir → "Hoy abrimos a las HH:MM"
 *   almuerzo (–15h) → "Promoción de almuerzo"
 *   media tarde (15–19h) → "¿Antojo de sushi?"
 *   cena (19h–) → "Promoción destacada del día"
 *   cerrado → "Descubre las promos de mañana"
 * (Los estados "pedido activo" y "volver a pedir favorito" requieren identidad del
 *  cliente en el widget — sesión compartida + endpoint autenticado — y NO se cubren aquí.)
 */

type Estado = "abierto" | "antes_abrir" | "cerrado";

function mensajeDinamico(estado: Estado, horaChile: number, opensAt: string | null): string {
  if (estado === "antes_abrir") return opensAt ? `Hoy abrimos a las ${opensAt}` : "Pronto abrimos";
  if (estado === "cerrado") return "Descubre las promos de mañana";
  // Abierto → según la hora de Chile.
  if (horaChile < 15) return "Promoción de almuerzo";
  if (horaChile < 19) return "¿Antojo de sushi?";
  return "Promoción destacada del día";
}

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

  // Estado abierto/cerrado + mensaje dinámico (hora de Chile).
  const t = data.tenant;
  const os = t.openStatus;
  const wall = chileWallString(); // "YYYY-MM-DDTHH:MM"
  const horaChile = parseInt(wall.slice(11, 13), 10) || 0;
  const estado: Estado = os.open ? "abierto" : os.opensAt ? "antes_abrir" : "cerrado";
  const titulo = mensajeDinamico(estado, horaChile, os.opensAt);

  return NextResponse.json(
    {
      ofertas,
      fuente,
      titulo,
      estado,
      opensAt: os.opensAt,
      local: { nombre: t.name, logo: t.logoUrl },
      actualizado: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } },
  );
}

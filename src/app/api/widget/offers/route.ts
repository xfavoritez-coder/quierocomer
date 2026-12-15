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
 * Se consulta con `fromApp: true` (igual que la app nativa): aplica precio exclusivo
 * de app e identifica los platos "solo app" (category_id === "app-exclusive") para
 * poder mostrar el sello "EXCLUSIVA EN LA APP" sólo cuando es verdad.
 *
 * Fuente de ofertas (en orden):
 *  1) OFERTAS DEL DÍA: platos con una oferta de la sección "Ofertas" del panel
 *     (/panel/menus?tab=ofertas) activa HOY → `promo_id != null`.
 *  2) FALLBACK (si hoy no hay oferta del día): los platos de la carta con descuento,
 *     ordenados por el MAYOR % de descuento.
 *
 * Campos extra para la cabecera del widget:
 *  - estado: abierto | antes_abrir | cerrado (color del punto en el widget).
 *  - estadoTexto: "Abierto" | "Abre HH:MM" | "Cerrado".
 *  - titulo: mensaje dinámico por hora de Chile (almuerzo / antojo / destacada / mañana).
 *  - local: { nombre, logo } del local.
 */

type Estado = "abierto" | "antes_abrir" | "cerrado";

const APP_EXCLUSIVE_ID = "app-exclusive"; // marca de category_id para platos solo-app

function estadoTexto(estado: Estado, opensAt: string | null): string {
  if (estado === "abierto") return "Abierto";
  if (estado === "antes_abrir") return opensAt ? `Abre ${opensAt}` : "Abre pronto";
  return "Cerrado";
}

function mensajeDinamico(estado: Estado, horaChile: number): string {
  if (estado === "antes_abrir") return "Ofertas de hoy"; // el chip ya dice "Abre HH:MM"
  if (estado === "cerrado") return "Descubre las promos de mañana";
  // Abierto → según la hora de Chile.
  if (horaChile < 15) return "Promoción de almuerzo";
  if (horaChile < 19) return "¿Antojo de sushi?";
  return "Promoción destacada del día";
}

export async function GET(req: NextRequest) {
  const slug = (req.nextUrl.searchParams.get("slug") || "hand-roll").trim();
  const data = await getEcommerceStorefront(slug, { fromApp: true });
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
    exclusiva: p.category_id === APP_EXCLUSIVE_ID, // "EXCLUSIVA EN LA APP"
  }));

  // Estado abierto/cerrado + mensaje dinámico (hora de Chile).
  const t = data.tenant;
  const os = t.openStatus;
  const wall = chileWallString(); // "YYYY-MM-DDTHH:MM"
  const horaChile = parseInt(wall.slice(11, 13), 10) || 0;
  const estado: Estado = os.open ? "abierto" : os.opensAt ? "antes_abrir" : "cerrado";

  return NextResponse.json(
    {
      ofertas,
      fuente,
      estado,
      estadoTexto: estadoTexto(estado, os.opensAt),
      titulo: mensajeDinamico(estado, horaChile),
      opensAt: os.opensAt,
      local: { nombre: t.name, logo: t.logoUrl },
      actualizado: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "public, max-age=300, s-maxage=300" } },
  );
}

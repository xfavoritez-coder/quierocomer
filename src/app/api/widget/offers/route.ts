import { NextRequest, NextResponse } from "next/server";
import { getEcommerceStorefront } from "@/lib/ecommerce/storefront-data";
import { chileWallString, parseHours, nextOpening } from "@/lib/ecommerce/hours";
import { parseWidgetConfig, type ResolvedWidgetConfig } from "@/lib/ecommerce/config";
import { prisma } from "@/lib/prisma";
import { recordWidgetInstall } from "@/lib/ecommerce/widgetRegistry";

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
 * El dueño administra el comportamiento en el panel → Mi app → Widget. Esa config
 * vive en Restaurant.ecommerceConfig.widget y aquí se lee (parseWidgetConfig):
 *  - messages: textos por situación (antes de abrir / almuerzo / media tarde / cena
 *    / cerrado) + franjas horarias configurables.
 *  - offerMode: "auto" (ofertas del día → carta) o "manual" (los platos elegidos).
 *
 * Fuente de ofertas (modo auto):
 *  1) OFERTAS DEL DÍA: platos con una oferta de la sección "Ofertas" del panel
 *     activa HOY → `promo_id != null`.
 *  2) FALLBACK (si hoy no hay oferta del día): los platos de la carta con descuento,
 *     ordenados por el MAYOR % de descuento.
 *
 * Campos extra para la cabecera del widget:
 *  - estado: abierto | antes_abrir | cerrado (color del punto en el widget).
 *  - estadoTexto: "Abierto" | "Abre HH:MM" | "Abre mañana HH:MM".
 *  - titulo: mensaje dinámico (configurable) por hora/estado de Chile.
 *  - reorder: texto del botón "volver a pedir" del cliente frecuente.
 *  - local: { nombre, logo } del local.
 */

type Estado = "abierto" | "antes_abrir" | "cerrado";

const APP_EXCLUSIVE_ID = "app-exclusive"; // marca de category_id para platos solo-app

/** Mensaje dinámico (subtítulo del widget) según estado/hora y la config del dueño.
 *  `horaApertura` sustituye el placeholder {hora} en los textos que lo usan. */
function mensajeDinamico(
  estado: Estado,
  horaChile: number,
  cfg: ResolvedWidgetConfig,
  horaApertura: string | null,
): string {
  const m = cfg.messages;
  const conHora = (s: string) => s.replace(/\{hora\}/g, horaApertura || "").replace(/\s{2,}/g, " ").trim();
  if (estado === "antes_abrir") return conHora(m.antesAbrir);
  if (estado === "cerrado") return conHora(m.cerrado);
  // Abierto → según la hora de Chile y las franjas configuradas.
  if (horaChile < cfg.almuerzoHasta) return m.almuerzo;
  if (horaChile < cfg.mediaTardeHasta) return m.mediaTarde;
  return m.cena;
}

export async function GET(req: NextRequest) {
  const slug = (req.nextUrl.searchParams.get("slug") || "hand-roll").trim();
  const data = await getEcommerceStorefront(slug, { fromApp: true });
  if (!data) return NextResponse.json({ error: "no encontrado" }, { status: 404 });

  // Config del widget + horario (lectura viva, para reflejar cambios del panel al
  // instante; el storefront está cacheado pero esto no).
  const row = await prisma.restaurant.findUnique({
    where: { id: data.tenant.id },
    select: { ecommerceConfig: true, ecommerceHours: true },
  });
  const cfg = parseWidgetConfig((row?.ecommerceConfig as { widget?: unknown } | null)?.widget);
  const hours = parseHours(row?.ecommerceHours);

  // Registro de instalación del widget (anónimo): si el dispositivo manda su id.
  const device = (req.nextUrl.searchParams.get("device") || "").trim();
  const platform = (req.nextUrl.searchParams.get("platform") || "").trim();
  if (device && platform) {
    await recordWidgetInstall({ restaurantId: data.tenant.id, deviceId: device, platform });
  }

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

  // Selección de ofertas:
  //  - manual: solo los platos elegidos por el dueño (en su orden), que sigan con
  //    descuento vigente.
  //  - auto: 1) ofertas del día (promo_id); 2) si no hay, la carta con descuento.
  let fuente: "manual" | "ofertas" | "carta";
  let lista: typeof conDescuento;
  if (cfg.offerMode === "manual" && cfg.manualDishIds.length) {
    const byId = new Map(conDescuento.map((x) => [x.p.id, x]));
    const picked = cfg.manualDishIds.map((id) => byId.get(id)).filter((x): x is typeof conDescuento[number] => !!x);
    if (picked.length) {
      lista = picked;
      fuente = "manual";
    } else {
      // Los elegidos ya no tienen descuento: cae al comportamiento automático.
      const ofertasDelDia = conDescuento.filter(({ p }) => p.promo_id != null);
      lista = ofertasDelDia.length > 0 ? ofertasDelDia : conDescuento;
      fuente = ofertasDelDia.length > 0 ? "ofertas" : "carta";
    }
  } else {
    const ofertasDelDia = conDescuento.filter(({ p }) => p.promo_id != null);
    lista = ofertasDelDia.length > 0 ? ofertasDelDia : conDescuento;
    fuente = ofertasDelDia.length > 0 ? "ofertas" : "carta";
  }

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
  const os = data.tenant.openStatus;
  const wall = chileWallString(); // "YYYY-MM-DDTHH:MM"
  const horaChile = parseInt(wall.slice(11, 13), 10) || 0;
  const estado: Estado = os.open ? "abierto" : os.opensAt ? "antes_abrir" : "cerrado";

  // Hora de apertura a mostrar: si abre más tarde hoy → opensAt; si ya cerró el día
  // → la apertura del próximo día que atiende.
  let horaApertura: string | null = null;
  let estadoTexto: string;
  if (estado === "abierto") {
    estadoTexto = "Abierto";
  } else if (estado === "antes_abrir") {
    horaApertura = os.opensAt;
    estadoTexto = os.opensAt ? `Abre ${os.opensAt}` : "Abre pronto";
  } else {
    const nx = nextOpening(hours);
    if (nx) {
      horaApertura = nx.from;
      const label = nx.dayLabel === "mañana" ? "mañana" : nx.dayLabel.slice(0, 3);
      estadoTexto = `Abre ${label} ${nx.from}`;
    } else {
      estadoTexto = "Cerrado";
    }
  }

  return NextResponse.json(
    {
      ofertas,
      fuente,
      estado,
      estadoTexto,
      titulo: mensajeDinamico(estado, horaChile, cfg, horaApertura),
      reorder: cfg.messages.reorder,
      opensAt: horaApertura,
      local: { nombre: data.tenant.name, logo: data.tenant.logoUrl },
      actualizado: new Date().toISOString(),
    },
    // Con device (petición del widget con telemetría) → sin caché de CDN, para que el
    // registro de instalación llegue siempre al origen. Sin device → cacheable 5 min.
    { headers: { "Cache-Control": device ? "no-store" : "public, max-age=300, s-maxage=300" } },
  );
}

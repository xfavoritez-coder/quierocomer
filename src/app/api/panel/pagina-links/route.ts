import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/adminAuth";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { SELECT_LINKS, disponiblesDe, guardarConfigLinks, horasDe, leerConfigLinks, redesPorDefecto } from "@/lib/paginaLinks/server";
import { normalizar, type ConfigLinks } from "@/lib/paginaLinks/tipos";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { localesDelDominio } from "@/lib/qr/cartaDominio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Panel › Canales de venta › Página de links (dic 2026).
// GET  ?restaurantId=X → configuración, lo que el local tiene activo y datos para la vista previa.
// PUT  { restaurantId, config } → guarda (PlatformSetting «paginalinks:<id>») y refresca la página pública.

async function acceso(req: NextRequest, restaurantId: string) {
  return isSuperAdmin(req) || (await assertOwnership(req, restaurantId));
}
const cargar = (id: string) => prisma.restaurant.findUnique({ where: { id }, select: { ...SELECT_LINKS, name: true, logoUrl: true, cartaColorMode: true, cartaAccentColor: true } });

export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await acceso(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const r = await cargar(restaurantId);
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  const [config, disponibles, guardada] = await Promise.all([
    leerConfigLinks(r), disponiblesDe(r),
    prisma.platformSetting.findUnique({ where: { key: `paginalinks:${r.id}` }, select: { key: true } }).catch(() => null),
  ]);
  // Como se comportan hoy los QR impresos si el dueño no ha elegido: página de links si tiene algo más que la carta.
  const qrHoy: "links" | "carta" = disponibles.whatsapp || disponibles.fidelidad || disponibles.resena ? "links" : "carta";
  // Dominio propio de la tienda (o de la marca): permite abrir la carta allá (handroll.cl/carta-qr).
  const sc = r.ecommerceEnabled ? parseStoreConfig(r.ecommerceStoreConfig) : null;
  const dominio = sc?.customDomain || sc?.brandDomain || null;
  const unico = dominio ? (await localesDelDominio(dominio)).length === 1 : false;
  return NextResponse.json({
    config, disponibles, guardada: !!guardada, qrHoy,
    cartaDominio: dominio ? `${dominio}/carta-qr${unico ? "" : `/${r.slug}`}` : null,
    local: { nombre: r.name, slug: r.slug, address: r.address || "", lat: r.lat ?? null, lng: r.lng ?? null, logoUrl: r.logoUrl, oscuro: r.cartaColorMode === "DARK", acento: r.cartaAccentColor || "#F4A623", horas: horasDe(r) },
  });
}

export async function PUT(req: NextRequest) {
  // La cuenta demo sí puede editar su Página de links (dueño, dic 2026): es un ajuste más del panel, no una
  // credencial ni un envío real.
  let body: { restaurantId?: string; config?: Partial<ConfigLinks> };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Body inválido" }, { status: 400 }); }
  const restaurantId = body.restaurantId || "";
  if (!restaurantId || !body.config) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
  if (!(await acceso(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const r = await cargar(restaurantId);
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  const config = normalizar(body.config, redesPorDefecto(r));
  await guardarConfigLinks(restaurantId, config);
  revalidatePath(`/${r.slug}`);
  revalidatePath(`/qr/${r.slug}`);
  return NextResponse.json({ ok: true, config });
}

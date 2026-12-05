import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { loadEcommerceStorefront } from "@/lib/ecommerce/storefront-data";
import { parseCentroPedidosConfig } from "@/lib/ecommerce/config";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";

// Verifica que el panel_id de la cookie tenga acceso al restaurante (owner o team member).
async function verifyAccess(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) {
    return teamMemberCanAccess(panelId.slice(3), restaurantId);
  }
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

// Acceso a la carta COMPARTIDA: el usuario tiene acceso a su local (viaRestaurantId) y
// ese local tiene habilitada la carta de `restaurantId` (sellsMenuFromRestaurantId),
// ambos del mismo dueño. Así cualquier usuario del local puede cargar la carta compartida
// aunque no tenga acceso directo al local dueño de la carta.
async function verifySharedMenuAccess(req: NextRequest, restaurantId: string, viaRestaurantId: string): Promise<boolean> {
  if (!viaRestaurantId || viaRestaurantId === restaurantId) return false;
  if (!(await verifyAccess(req, viaRestaurantId))) return false;
  const [via, target] = await Promise.all([
    prisma.restaurant.findUnique({ where: { id: viaRestaurantId }, select: { ownerId: true, centroPedidosConfig: true } }),
    prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } }),
  ]);
  if (!via || !target || !via.ownerId || via.ownerId !== target.ownerId) return false;
  return parseCentroPedidosConfig(via.centroPedidosConfig).sellsMenuFromRestaurantId === restaurantId;
}

/**
 * GET /api/panel/ecommerce/menu?restaurantId=…
 * Devuelve el catálogo del ecommerce (tenant + categorías + productos con
 * modificadores) para la pantalla "Tomar pedidos". Mismo shape que el storefront.
 */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId");
  if (!restaurantId) return NextResponse.json({ error: "restaurantId requerido" }, { status: 400 });

  // forRestaurantId: cuando se pide la carta COMPARTIDA, el local del usuario (que tiene
  // habilitada esa carta). Permite el acceso aunque el usuario no tenga acceso directo.
  const forRestaurantId = req.nextUrl.searchParams.get("forRestaurantId");
  const allowed = (await verifyAccess(req, restaurantId)) || (!!forRestaurantId && await verifySharedMenuAccess(req, restaurantId, forRestaurantId));
  if (!allowed) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { slug: true, ecommerceEnabled: true } });
  if (!r || !r.ecommerceEnabled) return NextResponse.json({ error: "Ecommerce no habilitado" }, { status: 404 });

  // includeHidden: la gestión de carta (asignar códigos Toteat) necesita ver
  // también productos inactivos/ocultos (p. ej. ofertas de otro día). Tomar
  // pedidos no lo pide → sigue viendo solo lo activo.
  const includeHidden = req.nextUrl.searchParams.get("includeHidden") === "1";
  // forPos: la carta la pide el POS (Nuevo pedido/mesa) → incluye productos ocultos
  // de "Pedidos online" (se venden en el local), pero no los inactivos/borrados.
  const forPos = req.nextUrl.searchParams.get("forPos") === "1";
  const data = await loadEcommerceStorefront(r.slug, { includeHidden, forPos });
  if (!data) return NextResponse.json({ error: "No se pudo cargar el catálogo" }, { status: 404 });

  return NextResponse.json(data);
}

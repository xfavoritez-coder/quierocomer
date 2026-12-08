import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseCentroPedidosConfig } from "@/lib/ecommerce/config";

/**
 * Checks admin auth via cookie-based auth.
 * Accepts both admin_* cookies (superadmin) and panel_* cookies (owner panel).
 * Returns null if authenticated, or a 401 response.
 */
export function checkAdminAuth(req: NextRequest): NextResponse | null {
  const adminToken = req.cookies.get("admin_token")?.value;
  const adminId = req.cookies.get("admin_id")?.value;
  if (adminToken && adminId) return null;

  // Also accept panel cookies for shared API routes
  const panelToken = req.cookies.get("panel_token")?.value;
  const panelId = req.cookies.get("panel_id")?.value;
  if (panelToken && panelId) return null;

  return NextResponse.json({ error: "No autorizado" }, { status: 401 });
}

/** Get admin role from cookies (checks admin_* first, then panel_*) */
export function getAdminRole(req: NextRequest): string | null {
  return req.cookies.get("admin_role")?.value || req.cookies.get("panel_role")?.value || null;
}

/** Get admin ID from cookies (checks admin_* first, then panel_*) */
export function getAdminId(req: NextRequest): string | null {
  return req.cookies.get("admin_id")?.value || req.cookies.get("panel_id")?.value || null;
}

/** Returns true if the current user is SUPERADMIN */
export function isSuperAdmin(req: NextRequest): boolean {
  return getAdminRole(req) === "SUPERADMIN";
}

/**
 * Returns the list of restaurant IDs owned by the current admin.
 * Returns null for SUPERADMIN (meaning "all restaurants").
 * Handles both RestaurantOwner (panel_id) and TeamMember (panel_id = "tm_<id>").
 */
export async function getOwnedRestaurantIds(req: NextRequest): Promise<string[] | null> {
  if (isSuperAdmin(req)) return null;

  const rawId = getAdminId(req);
  if (!rawId) return [];

  // Team member: panel_id is prefixed with "tm_"
  if (rawId.startsWith("tm_")) {
    const memberId = rawId.slice(3);
    const member = await prisma.teamMember.findUnique({
      where: { id: memberId },
      select: { restaurantId: true },
    });
    return member?.restaurantId ? [member.restaurantId] : [];
  }

  const owner = await prisma.restaurantOwner.findUnique({
    where: { id: rawId },
    include: { restaurants: { select: { id: true } } },
  });

  return owner?.restaurants.map((r) => r.id) ?? [];
}

/**
 * Verifies that the authenticated user owns the given restaurant.
 * SUPERADMIN always passes. OWNER must have the restaurant in their list.
 * Throws an error with a message suitable for the client.
 */
export async function assertOwnsRestaurant(req: NextRequest, restaurantId: string): Promise<void> {
  if (isSuperAdmin(req)) return;

  const ownedIds = await getOwnedRestaurantIds(req);
  if (!ownedIds || !ownedIds.includes(restaurantId)) {
    const err: any = new Error("No tienes permisos para este restaurant");
    err.status = 403;
    throw err;
  }
}

/**
 * For GET endpoints: ensures OWNER provides a restaurantId and owns it.
 * SUPERADMIN can pass null (gets all) or a specific one.
 * Returns the validated restaurantId or null (for superadmin with no filter).
 */
export async function requireRestaurantForOwner(
  req: NextRequest,
  restaurantId: string | null,
): Promise<string | null> {
  if (isSuperAdmin(req)) {
    // Superadmin can optionally filter
    return restaurantId;
  }

  // Owner MUST provide restaurantId
  if (!restaurantId) {
    const err: any = new Error("Debes especificar un restaurant");
    err.status = 400;
    throw err;
  }

  await assertOwnsRestaurant(req, restaurantId);
  return restaurantId;
}

/**
 * Carta COMPARTIDA (multimarca): ¿el usuario puede gestionar la carta de `cartaRestaurantId`
 * PORQUE opera un local (`viaRestaurantId`) que vende esa carta?
 * Se cumple cuando: el usuario tiene acceso a `viaRestaurantId` (dueño o staff, o superadmin),
 * ambos locales son del MISMO dueño, y `viaRestaurantId` tiene `sellsMenuFromRestaurantId` =
 * `cartaRestaurantId`. Mismo criterio que la lectura de la carta compartida
 * (verifySharedMenuAccess en /api/panel/ecommerce/menu). Pensado SOLO para agotar/reponer.
 */
export async function sellsSharedCarta(
  req: NextRequest,
  cartaRestaurantId: string,
  viaRestaurantId: string | null | undefined,
): Promise<boolean> {
  if (!viaRestaurantId || viaRestaurantId === cartaRestaurantId) return false;
  // El usuario debe tener acceso al local que vende la carta (via).
  if (!isSuperAdmin(req)) {
    const owned = await getOwnedRestaurantIds(req);
    if (!owned || !owned.includes(viaRestaurantId)) return false;
  }
  const [via, target] = await Promise.all([
    prisma.restaurant.findUnique({ where: { id: viaRestaurantId }, select: { ownerId: true, centroPedidosConfig: true } }),
    prisma.restaurant.findUnique({ where: { id: cartaRestaurantId }, select: { ownerId: true } }),
  ]);
  if (!via || !target || !via.ownerId || via.ownerId !== target.ownerId) return false;
  return parseCentroPedidosConfig(via.centroPedidosConfig).sellsMenuFromRestaurantId === cartaRestaurantId;
}

/**
 * Helper to catch assertOwnsRestaurant / requireRestaurantForOwner errors
 * and return the appropriate HTTP response.
 */
export function authErrorResponse(err: any): NextResponse {
  const status = err.status || 500;
  const message = err.message || "Error de autorización";
  return NextResponse.json({ error: message }, { status });
}

/**
 * Solo el superadmin (cookies verificadas por src/proxy.ts). Devuelve la respuesta de error o null.
 * Para rutas /api/admin que solo usa el panel de superadmin.
 */
export function soloSuperadmin(req: NextRequest): NextResponse | null {
  if (isSuperAdmin(req)) return null;
  return NextResponse.json({ error: "No autorizado" }, { status: 401 });
}

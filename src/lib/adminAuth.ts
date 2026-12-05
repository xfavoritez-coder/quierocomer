import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sesionAdmin, sesionPanel } from "@/lib/sesionServidor";

/**
 * Sesión verificada: admin_* (superadmin) o panel_* (dueño/equipo), solo si el token firmado calza con
 * el id y el rol (src/lib/sesionServidor.ts). Ya no basta con que las cookies existan.
 * Returns null if authenticated, or a 401 response.
 */
export function checkAdminAuth(req: NextRequest): NextResponse | null {
  if (sesionAdmin(req) || sesionPanel(req)) return null;
  return NextResponse.json({ error: "No autorizado" }, { status: 401 });
}

/** Rol de la sesión verificada (admin_* primero, luego panel_*). */
export function getAdminRole(req: NextRequest): string | null {
  return sesionAdmin(req)?.role || sesionPanel(req)?.role || null;
}

/** Id de la sesión verificada (admin_* primero, luego panel_*). */
export function getAdminId(req: NextRequest): string | null {
  return sesionAdmin(req)?.id || sesionPanel(req)?.id || null;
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
 * Helper to catch assertOwnsRestaurant / requireRestaurantForOwner errors
 * and return the appropriate HTTP response.
 */
export function authErrorResponse(err: any): NextResponse {
  const status = err.status || 500;
  const message = err.message || "Error de autorización";
  return NextResponse.json({ error: message }, { status });
}

/**
 * Solo el superadmin (rol tomado de la sesión firmada). Devuelve la respuesta de error o null.
 * Para rutas /api/admin que solo usa el panel de superadmin.
 */
export function soloSuperadmin(req: NextRequest): NextResponse | null {
  if (isSuperAdmin(req)) return null;
  return NextResponse.json({ error: "No autorizado" }, { status: 401 });
}

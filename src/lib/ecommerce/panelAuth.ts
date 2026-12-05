import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { sesionAdmin, sesionPanel } from "@/lib/sesionServidor";

/**
 * ¿El miembro de equipo `memberId` puede acceder al restaurante `restaurantId`?
 * Un usuario de equipo puede tener acceso a VARIAS sucursales (una fila TeamMember
 * por local, mismo email, del mismo dueño). El panel_id de la sesión apunta a UNA
 * sola fila, así que además del match directo se verifica si el MISMO email tiene
 * una membresía ACTIVA para el restaurante pedido, bajo el mismo dueño. Esto hace
 * que un admin multi-sucursal (p.ej. dueño de Kojo Recoleta + La Florida) vea los
 * datos de ambas, no solo la de su fila de sesión. Misma lógica que /api/panel/me.
 */
export async function teamMemberCanAccess(memberId: string, restaurantId: string): Promise<boolean> {
  const m = await prisma.teamMember.findUnique({
    where: { id: memberId },
    select: { email: true, status: true, restaurantId: true, restaurant: { select: { ownerId: true } } },
  });
  if (!m || m.status !== "ACTIVE") return false;
  if (m.restaurantId === restaurantId) return true;
  const ownerId = m.restaurant?.ownerId;
  const sibling = await prisma.teamMember.findFirst({
    where: {
      email: { equals: m.email, mode: "insensitive" },
      status: "ACTIVE",
      restaurantId,
      ...(ownerId ? { restaurant: { ownerId } } : {}),
    },
    select: { id: true },
  });
  return !!sibling;
}

/** Verifica que el panel_id de la sesión FIRMADA sea dueño o miembro (multi-sucursal) del restaurante. */
export async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) {
    return teamMemberCanAccess(panelId.slice(3), restaurantId);
  }
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/**
 * Sesión demo (panel_id "demo", de /api/panel/demo-auth): solo puede tocar SU local demo sin dueño
 * (panel_demo_slug, firmado junto con la sesión; ver src/lib/sesion.ts y src/proxy.ts).
 * Antes «demo» podía leer y cambiar todos los locales.
 */
export async function demoPuede(req: NextRequest, restaurantId: string): Promise<boolean> {
  const ses = sesionPanel(req);
  const slug = ses?.id === "demo" ? ses.demoSlug : "";
  if (!slug || !restaurantId) return false;
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { slug: true, isDemo: true, ownerId: true } });
  return !!r && r.slug === slug && r.isDemo && !r.ownerId;
}

/**
 * Dueño o equipo del local (assertOwnership) o superadmin. Para APIs que también abre el superadmin
 * (p. ej. /admin/locales) además del panel y el POS. Rol y id salen de la sesión firmada.
 */
export async function puedeVerLocal(req: NextRequest, restaurantId: string): Promise<boolean> {
  if (!restaurantId) return false;
  const rol = sesionAdmin(req)?.role || sesionPanel(req)?.role;
  if (rol === "SUPERADMIN") return true;
  return assertOwnership(req, restaurantId);
}

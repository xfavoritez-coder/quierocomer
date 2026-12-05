import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth, assertOwnsRestaurant, authErrorResponse, isSuperAdmin } from "@/lib/adminAuth";
import { sesionPanel } from "@/lib/sesionServidor";

// Quién puede administrar el equipo: superadmin, el dueño o un miembro ADMIN,
// y solo sobre sucursales propias. Antes PUT/DELETE/GET no verificaban sesión.
export async function guardRestaurant(req: NextRequest, restaurantId: string): Promise<NextResponse | null> {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  if (!isSuperAdmin(req)) {
    const panelId = sesionPanel(req)?.id || "";
    if (panelId.startsWith("tm_")) {
      const me = await prisma.teamMember.findUnique({ where: { id: panelId.slice(3) }, select: { role: true } });
      if (me?.role !== "ADMIN") return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }
  }
  try { await assertOwnsRestaurant(req, restaurantId); } catch (e) { return authErrorResponse(e); }
  return null;
}
export async function guardMember(req: NextRequest, memberId: string): Promise<NextResponse | null> {
  const m = await prisma.teamMember.findUnique({ where: { id: memberId }, select: { restaurantId: true } });
  if (!m) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  return guardRestaurant(req, m.restaurantId);
}


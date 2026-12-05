import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { guardRestaurant } from "@/lib/team/guard";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/panel/equipo?restaurantId=… — Usuarios v2 (004).
 * Solo lectura. Agrupa por correo los TeamMember del mismo dueño: una persona
 * que trabaja en 3 sucursales son 3 registros hoy, pero en pantalla es una sola.
 * Las escrituras siguen yendo a /api/panel/team (mismas reglas de siempre).
 */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId");
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  const denied = await guardRestaurant(req, restaurantId);
  if (denied) return denied;

  const base = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: {
      ownerId: true, weeklyEmailEnabled: true,
      owner: { select: { id: true, name: true, email: true, lastLoginAt: true, createdAt: true } },
    },
  });
  if (!base) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  // Un admin del equipo solo ve la sucursal donde trabaja; el dueño ve todas.
  const panelId = sesionPanel(req)?.id || "";
  const soloEsta = panelId.startsWith("tm_");
  const sucursales = await prisma.restaurant.findMany({
    where: soloEsta ? { id: restaurantId } : { ownerId: base.ownerId },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, ecommerceStoreConfig: true },
  });
  const ids = sucursales.map((r) => r.id);
  const miembros = await prisma.teamMember.findMany({
    where: { restaurantId: { in: ids } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, restaurantId: true, name: true, email: true, role: true, status: true, weeklyEmailEnabled: true,
      lastLoginAt: true, createdAt: true, menuSections: true, posSections: true, isGarzon: true,
      inviteToken: true, inviteExpiresAt: true,
    },
  });

  type Persona = {
    email: string; name: string; role: string; status: string; weeklyEmailEnabled: boolean;
    lastLoginAt: Date | null; createdAt: Date; invitadoEl: Date | null;
    menuSections: string[] | null; posSections: string[] | null; isGarzon: boolean;
    inviteToken: string | null; registros: { id: string; restaurantId: string; status: string }[];
  };
  const porCorreo = new Map<string, Persona>();
  for (const m of miembros) {
    const k = m.email.toLowerCase();
    let p = porCorreo.get(k);
    if (!p) {
      p = {
        email: m.email, name: m.name, role: m.role, status: m.status, weeklyEmailEnabled: m.weeklyEmailEnabled,
        lastLoginAt: m.lastLoginAt, createdAt: m.createdAt, invitadoEl: null,
        menuSections: Array.isArray(m.menuSections) ? (m.menuSections as string[]) : null,
        posSections: Array.isArray(m.posSections) ? (m.posSections as string[]) : null,
        isGarzon: !!m.isGarzon, inviteToken: null, registros: [],
      };
      porCorreo.set(k, p);
    }
    p.registros.push({ id: m.id, restaurantId: m.restaurantId, status: m.status });
    if (m.lastLoginAt && (!p.lastLoginAt || m.lastLoginAt > p.lastLoginAt)) p.lastLoginAt = m.lastLoginAt;
    // Pendiente si todos sus registros lo están; suspendido si todos lo están.
    if (m.status === "ACTIVE") p.status = "ACTIVE";
    else if (p.status !== "ACTIVE" && m.status === "PENDING") p.status = "PENDING";
    if (m.status === "PENDING" && m.inviteToken) {
      p.inviteToken ||= m.inviteToken;
      // La invitación dura 7 días: la fecha de envío es el vencimiento menos 7 días.
      if (m.inviteExpiresAt) {
        const env = new Date(m.inviteExpiresAt.getTime() - 7 * 864e5);
        if (!p.invitadoEl || env > p.invitadoEl) p.invitadoEl = env;
      }
    }
  }

  return NextResponse.json({
    sucursales: sucursales.map((r) => ({
      id: r.id,
      name: (r.ecommerceStoreConfig as { branchName?: string | null } | null)?.branchName || r.name,
    })),
    dueno: base.owner ? { ...base.owner, weeklyEmailEnabled: base.weeklyEmailEnabled } : null,
    personas: [...porCorreo.values()].map((p) => ({ ...p, inviteToken: p.status === "PENDING" ? p.inviteToken : null })),
  });
}

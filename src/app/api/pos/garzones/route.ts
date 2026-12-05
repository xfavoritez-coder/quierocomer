import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { isSuperAdmin } from "@/lib/adminAuth";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertAccess(req: NextRequest, restaurantId: string): Promise<boolean> {
  if (isSuperAdmin(req)) return true;
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

// GET /api/pos/garzones?restaurantId=…
// Devuelve los NOMBRES de los usuarios del panel (TeamMember) marcados como
// "Es garzón" y activos, para el selector de garzón al abrir una mesa en el POS.
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId");
  if (!restaurantId) return NextResponse.json({ error: "restaurantId requerido" }, { status: 400 });
  if (!(await assertAccess(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const members = await prisma.teamMember.findMany({
    where: { restaurantId, isGarzon: true, status: "ACTIVE" },
    select: { name: true },
    orderBy: { name: "asc" },
  });
  const garzones = Array.from(new Set(members.map((m) => (m.name || "").trim()).filter(Boolean)));
  return NextResponse.json({ garzones });
}

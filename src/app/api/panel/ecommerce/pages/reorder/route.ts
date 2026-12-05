import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { revalidateEcommerceCache } from "@/lib/ecommerce/revalidate";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/** PUT — reordenar páginas: { restaurantId, orderedIds: string[] } */
export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const { restaurantId, orderedIds } = body || {};
  if (!restaurantId || !Array.isArray(orderedIds)) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  await Promise.all(orderedIds.map((id: string, i: number) =>
    prisma.ecommercePage.updateMany({ where: { id, restaurantId }, data: { position: i } })
  ));

  revalidateEcommerceCache({ id: restaurantId });
  return NextResponse.json({ ok: true });
}

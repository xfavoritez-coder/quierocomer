import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess } from "@/lib/ecommerce/panelAuth";
import { sesionPanel } from "@/lib/sesionServidor";

export async function PATCH(req: NextRequest) {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: { restaurantId?: string; reviewMode?: string; googleReviewUrl?: string | null; reviewReward?: string | null };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Body inválido" }, { status: 400 }); }

  const { restaurantId, reviewMode, googleReviewUrl, reviewReward } = body;
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });

  // Verify ownership
  let allowed = false;
  if (panelId.startsWith("tm_")) {
    allowed = await teamMemberCanAccess(panelId.slice(3), restaurantId);
  } else {
    const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
    allowed = r?.ownerId === panelId;
  }
  if (!allowed) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const updated = await prisma.restaurant.update({
    where: { id: restaurantId },
    data: {
      ...(reviewMode && { reviewMode }),
      googleReviewUrl: googleReviewUrl ?? null,
      reviewReward: reviewReward ?? null,
    },
    select: { slug: true },
  });

  revalidatePath(`/${updated.slug}`);

  return NextResponse.json({ ok: true });
}

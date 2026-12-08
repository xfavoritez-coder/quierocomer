import { NextRequest, NextResponse } from "next/server";
import { isSuperAdmin } from "@/lib/adminAuth";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { prisma } from "@/lib/prisma";
import { solicitudApp } from "@/lib/billing/solicitudApp";

export const dynamic = "force-dynamic";

/** GET ?restaurantId= → si pagó la app y la estamos creando: desde cuándo y a qué teléfono lo contactamos. */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!isSuperAdmin(req) && !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  try {
    const s = await solicitudApp(restaurantId);
    if (!s) return NextResponse.json({ solicitud: null });
    const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { phone: true, whatsapp: true, appEnabled: true } });
    if (r?.appEnabled) return NextResponse.json({ solicitud: null });
    return NextResponse.json({ solicitud: { at: s.at, telefono: r?.phone || r?.whatsapp || null } });
  } catch { return NextResponse.json({ solicitud: null }); }
}

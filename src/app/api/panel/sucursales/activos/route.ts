import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 004 · Selector «Cambiar sucursal»: el número al lado de cada sucursal son sus pedidos activos
// (no cancelados ni entregados, sin cerrar, de las últimas 24 h), igual que cuenta el POS.
// Solo lectura. Cada id se revisa con assertOwnership; los que no son de la persona se ignoran.

/** GET /api/panel/sucursales/activos?ids=a,b,c → { activos: { [restaurantId]: number } } */
export async function GET(req: NextRequest) {
  const ids = (req.nextUrl.searchParams.get("ids") || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 30);
  if (!ids.length) return NextResponse.json({ activos: {} });
  const permitidos: string[] = [];
  for (const id of ids) if (await assertOwnership(req, id).catch(() => false)) permitidos.push(id);
  if (!permitidos.length) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const desde = new Date(Date.now() - 24 * 3600e3);
  const activos: Record<string, number> = Object.fromEntries(permitidos.map((id) => [id, 0]));
  try {
    const rows = await prisma.posOrder.groupBy({
      by: ["restaurantId"],
      where: { restaurantId: { in: permitidos }, posStatus: { notIn: ["canceled", "delivered"] }, opsStage: { not: "delivered" }, completedAt: null, createdAt: { gte: desde } },
      _count: { _all: true },
    });
    for (const r of rows) activos[r.restaurantId] = r._count._all;
  } catch {
    // Si falla, el selector se muestra sin números.
    return NextResponse.json({ activos: {} });
  }
  return NextResponse.json({ activos });
}

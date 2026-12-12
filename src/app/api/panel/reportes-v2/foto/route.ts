import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { idsDe, puedeTodas } from "../sucursales";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/panel/reportes-v2/foto?restaurantId=X (o ids=a,b)&nombre=Muelle
 *  SOLO LECTURA. Foto del producto estrella de Reportes › Resumen (dic 2026): el primer plato de la carta con ese
 *  nombre (sin importar mayúsculas) que tenga foto. Una sola consulta, liviana. Responde { url: string | null }. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const ids = idsDe(sp);
  const nombre = (sp.get("nombre") || "").trim().slice(0, 200);
  if (!ids.length || !nombre) return NextResponse.json({ url: null });
  if (!(await puedeTodas(req, ids))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const d = await prisma.dish.findFirst({
    where: { restaurantId: { in: ids }, name: { equals: nombre, mode: "insensitive" }, deletedAt: null, NOT: { photos: { isEmpty: true } } },
    select: { photos: true },
    orderBy: { isActive: "desc" },
  }).catch(() => null);
  const url = d?.photos.find((p) => typeof p === "string" && p.trim()) || null;
  return NextResponse.json({ url }, { headers: { "Cache-Control": "private, max-age=300" } });
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

// Dashboard del admin (dueño de QuieroComer, dic 2026): últimas encuestas de la tienda online y últimas
// reseñas privadas de la carta, de todos los locales (o de uno con ?restaurantId=). Sin filtro no entran los
// locales «Demos» (isInternal: los que QuieroComer usa como demo), igual que en el resto de las estadísticas.

const promedio = (ratings: unknown): number | null => {
  const vals = Object.values((ratings && typeof ratings === "object" ? ratings : {}) as Record<string, { v?: number }>)
    .map((r) => Number(r?.v)).filter((v) => v >= 1 && v <= 5);
  return vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 : null;
};

export async function GET(req: NextRequest) {
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const rid = (req.nextUrl.searchParams.get("restaurantId") || "").trim();
  const where = rid ? { restaurantId: rid } : { restaurant: { isInternal: false } };
  const [enc, res] = await Promise.all([
    prisma.ecommerceSurveyResponse.findMany({
      where, orderBy: { createdAt: "desc" }, take: 25,
      select: { id: true, customerName: true, ratings: true, comment: true, createdAt: true, restaurant: { select: { name: true } } },
    }).catch(() => []),
    prisma.privateReview.findMany({
      where, orderBy: { createdAt: "desc" }, take: 25,
      select: { id: true, authorName: true, rating: true, comment: true, createdAt: true, restaurant: { select: { name: true } } },
    }).catch(() => []),
  ]);
  return NextResponse.json({
    encuestas: enc.map((e) => ({ id: e.id, nombre: e.customerName || null, nota: promedio(e.ratings), comentario: e.comment?.trim() || null, local: e.restaurant?.name || "", at: e.createdAt.toISOString() })),
    resenas: res.map((r) => ({ id: r.id, nombre: r.authorName || null, nota: r.rating, comentario: r.comment?.trim() || null, local: r.restaurant?.name || "", at: r.createdAt.toISOString() })),
  }, { headers: { "Cache-Control": "no-store" } });
}

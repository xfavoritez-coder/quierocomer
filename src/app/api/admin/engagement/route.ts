import { NextRequest, NextResponse } from "next/server";
import { soloSuperadmin } from "@/lib/adminAuth";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { sesionAdmin } from "@/lib/sesionServidor";

/**
 * GET /api/admin/engagement
 *
 * Devuelve valoraciones y miembros loyalty por restaurante (solo los que tienen > 0).
 * Usado en el dashboard de admin para monitoreo rápido.
 */
export async function GET(req: NextRequest) {
  const noAuth = soloSuperadmin(req); if (noAuth) return noAuth;
  const adminId = sesionAdmin(req)?.id;
  if (!adminId) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  // Valoraciones por restaurante (agrupado)
  const reviewsRaw = await prisma.privateReview.groupBy({
    by: ["restaurantId"],
    _count: { id: true },
    _max: { createdAt: true },
    orderBy: { _count: { id: "desc" } },
  });

  // Loyalty members por restaurante (agrupado). Solo miembros activos
  // (revoked=false), para que coincida con lo que ve el panel de cada local.
  const loyaltyRaw = await prisma.loyaltyMember.groupBy({
    by: ["restaurantId"],
    where: { revoked: false },
    _count: { id: true },
    orderBy: { _count: { id: "desc" } },
  });

  // Obtener nombres de restaurantes involucrados
  const allRestaurantIds = Array.from(new Set([
    ...reviewsRaw.map(r => r.restaurantId),
    ...loyaltyRaw.map(r => r.restaurantId),
  ]));

  const restaurants = await prisma.restaurant.findMany({
    where: { id: { in: allRestaurantIds } },
    select: { id: true, name: true, slug: true },
  });
  const nameMap = new Map(restaurants.map(r => [r.id, r.name]));
  const slugMap = new Map(restaurants.map(r => [r.id, r.slug]));

  const reviews = reviewsRaw.map(r => ({
    restaurantId: r.restaurantId,
    name: nameMap.get(r.restaurantId) || r.restaurantId,
    slug: slugMap.get(r.restaurantId),
    count: r._count.id,
    lastAt: r._max.createdAt,
  }));

  // ¿El programa de fidelidad está activo en cada local?
  const programs = await prisma.loyaltyProgram.findMany({
    where: { restaurantId: { in: loyaltyRaw.map(r => r.restaurantId) } },
    select: { restaurantId: true, active: true },
  });
  const activeMap = new Map(programs.map(p => [p.restaurantId, p.active]));

  // Sellos aplicados por local: suma de transacciones STAMP_ADD (unidas al
  // miembro para obtener su restaurantId). Solo tarjetas activas (revoked=false),
  // para no contar sellos de tarjetas caducadas/revocadas y ser consistente con
  // el conteo de miembros.
  const stampsRaw = await prisma.$queryRaw<{ restaurantId: string; stamps: bigint; lastStampAt: Date | null }[]>(Prisma.sql`
    SELECT m."restaurantId" AS "restaurantId", COALESCE(SUM(t."amount"), 0) AS "stamps", MAX(t."createdAt") AS "lastStampAt"
    FROM "LoyaltyTransaction" t
    JOIN "LoyaltyMember" m ON m."id" = t."memberId"
    WHERE t."type" = 'STAMP_ADD' AND m."revoked" = false
    GROUP BY m."restaurantId"
  `);
  const stampsMap = new Map(stampsRaw.map(s => [s.restaurantId, Number(s.stamps)]));
  const lastStampMap = new Map(stampsRaw.map(s => [s.restaurantId, s.lastStampAt]));

  const loyalty = loyaltyRaw.map(r => ({
    restaurantId: r.restaurantId,
    name: nameMap.get(r.restaurantId) || r.restaurantId,
    slug: slugMap.get(r.restaurantId),
    members: r._count.id,
    active: activeMap.get(r.restaurantId) ?? false,
    stamps: stampsMap.get(r.restaurantId) ?? 0,
    lastStampAt: lastStampMap.get(r.restaurantId) ?? null,
  }));

  return NextResponse.json({ reviews, loyalty });
}

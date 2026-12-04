import { NextRequest, NextResponse } from "next/server";
import { soloSuperadmin } from "@/lib/adminAuth";
import { prisma } from "@/lib/prisma";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const noAuth = soloSuperadmin(_req); if (noAuth) return noAuth;
  const { id } = await params;
  const dishes = await prisma.dish.findMany({
    where: { restaurantId: id, isActive: true },
    select: { name: true, photos: true },
    orderBy: { position: "asc" },
    take: 5,
  });
  return NextResponse.json({ dishes: dishes.map(d => ({ name: d.name, photo: d.photos?.[0] || null })) });
}

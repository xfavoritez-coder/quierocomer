import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { puedeVerLocal } from "@/lib/ecommerce/panelAuth";
import { seedDefaultCategories } from "@/lib/defaultFinancialCategories";

const HORUS_ID = "cmo31qnls0000k004o6ry1wgq";

export async function GET(req: NextRequest) {
  if (!(await puedeVerLocal(req, HORUS_ID))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  // Auto-seed si no hay categorías aún
  const count = await prisma.financialCategory.count({ where: { restaurantId: HORUS_ID } });
  if (count === 0) await seedDefaultCategories(prisma, HORUS_ID);

  const categories = await prisma.financialCategory.findMany({
    where: { restaurantId: HORUS_ID, isActive: true },
    orderBy: [{ type: "asc" }, { group: "asc" }, { position: "asc" }],
  });
  return NextResponse.json(categories);
}

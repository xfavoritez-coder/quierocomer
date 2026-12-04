import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { flujoAutorizado } from "@/lib/flujoAuth";

const HORUS_ID = "cmo31qnls0000k004o6ry1wgq";

export async function GET(req: NextRequest) {
  if (!(await flujoAutorizado(req, HORUS_ID))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const stats = await prisma.$queryRaw<{ categoryId: string; uses: bigint }[]>`
    SELECT "categoryId", COUNT(*) as uses
    FROM "FinancialEntry"
    WHERE "restaurantId" = ${HORUS_ID}
      AND source = 'FLUJO'
    GROUP BY "categoryId"
    ORDER BY uses DESC
  `;
  return NextResponse.json(
    stats.map(s => ({ categoryId: s.categoryId, uses: Number(s.uses) }))
  );
}

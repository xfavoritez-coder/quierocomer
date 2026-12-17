// Reservas › reseñas: lo que respondieron los comensales en «¿Qué te pareció?».
//   GET   ?restaurantId → promedio, cuántas fueron a Google, internas (≤ umbral) y la lista
//   PATCH { restaurantId, leidas: true } → marca todas como leídas
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { asegurarTablas, leerConfig } from "@/lib/reservas/db";
import { puede } from "../comun";

export const dynamic = "force-dynamic";

type Op = { id: string; nombre: string; email: string; personas: number; fecha: string; hora: string; nota: number; opinion: string | null; opinionAt: Date; fueGoogle: boolean; opinionLeida: boolean };

export async function GET(req: NextRequest) {
  const rid = req.nextUrl.searchParams.get("restaurantId");
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  await asegurarTablas();
  const [ops, env, { config: c }, rest] = await Promise.all([
    prisma.$queryRaw<Op[]>`SELECT "id","nombre","email","personas","fecha","hora","nota","opinion","opinionAt","fueGoogle","opinionLeida" FROM "Reserva"
      WHERE "restaurantId" = ${rid} AND "nota" IS NOT NULL ORDER BY "opinionAt" DESC NULLS LAST LIMIT 500`,
    prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "Reserva" WHERE "restaurantId" = ${rid} AND "encuestaEnviadaAt" IS NOT NULL`,
    leerConfig(rid),
    prisma.restaurant.findUnique({ where: { id: rid }, select: { googleReviewUrl: true } }),
  ]);
  const n = ops.length;
  const promedio = n ? ops.reduce((a, o) => a + o.nota, 0) / n : null;
  const dist = [1, 2, 3, 4, 5].map((k) => ops.filter((o) => o.nota === k).length);
  return NextResponse.json({
    promedio, total: n, enviadas: env[0]?.n || 0, aGoogle: ops.filter((o) => o.fueGoogle).length,
    internas: ops.filter((o) => o.nota < c.encuesta.googleDesde).length, sinLeer: ops.filter((o) => !o.opinionLeida && o.nota < c.encuesta.googleDesde).length,
    dist, googleDesde: c.encuesta.googleDesde, encuestaActiva: c.encuesta.activa, tieneGoogle: !!rest?.googleReviewUrl,
    lista: ops.map((o) => ({ ...o, opinionAt: o.opinionAt?.toISOString() || null })),
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(req: NextRequest) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const rid = String(b?.restaurantId || "");
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  await asegurarTablas();
  await prisma.$executeRaw`UPDATE "Reserva" SET "opinionLeida" = true WHERE "restaurantId" = ${rid} AND "nota" IS NOT NULL AND "opinionLeida" = false`;
  return NextResponse.json({ ok: true });
}

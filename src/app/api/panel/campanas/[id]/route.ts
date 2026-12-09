import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { atribuir, leerCampana } from "@/lib/campanas/envio";
import { puede } from "../comun";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/panel/campanas/[id]?restaurantId=X — detalle y resultados de una campaña (o automática). */
export async function GET(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const rid = req.nextUrl.searchParams.get("restaurantId");
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const c = await leerCampana(id);
  if (!c || c.restaurantId !== rid) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  await atribuir(rid).catch(() => {});
  const filas = await prisma.$queryRaw<{ nombre: string | null; email: string; estado: string; sentAt: Date | null; abierto: Date | null; clic: Date | null; convertidoAt: Date | null; ventas: number; cupon: string | null; cuponUsado: boolean }[]>`
    SELECT e."nombre", e."email", e."estado", e."sentAt", l."openedAt" AS abierto, l."clickedAt" AS clic, e."convertidoAt", e."ventas", e."cupon", e."cuponUsado"
    FROM "CampanaEnvio" e LEFT JOIN "EmailLog" l ON l."id" = e."emailLogId"
    WHERE e."campanaId" = ${id} ORDER BY e."convertidoAt" DESC NULLS LAST, l."openedAt" DESC NULLS LAST, e."sentAt" DESC NULLS LAST LIMIT 500`;
  const tot = await prisma.$queryRaw<{ enviados: number; pendientes: number; fallidos: number; abiertos: number; clics: number; pidieron: number; ventas: number; cupones: number }[]>`
    SELECT count(*) FILTER (WHERE e."estado" IN ('enviado','demo'))::int AS enviados,
      count(*) FILTER (WHERE e."estado" IN ('pendiente','enviando'))::int AS pendientes,
      count(*) FILTER (WHERE e."estado" = 'fallido')::int AS fallidos,
      count(l."openedAt")::int AS abiertos, count(l."clickedAt")::int AS clics,
      count(e."convertidoAt")::int AS pidieron, COALESCE(sum(e."ventas"),0)::int AS ventas, count(*) FILTER (WHERE e."cuponUsado")::int AS cupones
    FROM "CampanaEnvio" e LEFT JOIN "EmailLog" l ON l."id" = e."emailLogId" WHERE e."campanaId" = ${id}`;
  return NextResponse.json({
    campana: { id: c.id, tipo: c.tipo, autoKey: c.autoKey, nombre: c.nombre, estado: c.estado, filtros: c.filtros, asunto: c.asunto, cuerpo: c.cuerpo, cupon: c.cupon, programadaPara: c.programadaPara, enviadaAt: c.enviadaAt, createdAt: c.createdAt, total: c.total },
    totales: tot[0],
    destinatarios: filas.map((f) => ({
      nombre: f.nombre || f.email.split("@")[0], email: f.email,
      estado: f.convertidoAt ? "pidio" : f.clic ? "clic" : f.abierto ? "abrio" : f.estado,
      fecha: f.convertidoAt || f.abierto || f.sentAt, ventas: f.ventas, cupon: f.cupon, cuponUsado: f.cuponUsado,
    })),
  });
}

/** DELETE /api/panel/campanas/[id]?restaurantId=X — borra un borrador o cancela una programada (no se puede con una enviada). */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const rid = req.nextUrl.searchParams.get("restaurantId");
  if (!rid || !(await puede(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const c = await leerCampana(id);
  if (!c || c.restaurantId !== rid || c.tipo !== "manual") return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  if (!["borrador", "programada"].includes(c.estado)) return NextResponse.json({ error: "Una campaña enviada no se puede borrar" }, { status: 409 });
  await prisma.$executeRaw`DELETE FROM "Campana" WHERE "id" = ${id} AND "estado" IN ('borrador','programada')`;
  return NextResponse.json({ ok: true });
}

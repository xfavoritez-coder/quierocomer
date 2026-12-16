// ═══════════════════════════════════════════════════════════
//  Registro de instalaciones del widget (app Hand Roll) para el panel.
//  GET ?restaurantId= → { resumen, instalaciones }.
//  Los datos los alimentan /api/widget/offers · /mine · /registry (telemetría del
//  widget nativo). "Activo" = marcado activo Y visto en los últimos 14 días (iOS no
//  avisa al desinstalar, así que se infiere por frescura de lastSeenAt).
// ═══════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/adminAuth";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACTIVO_DIAS = 14;

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  if (isSuperAdmin(req)) return true;
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const cutoff = new Date(Date.now() - ACTIVO_DIAS * 864e5);
  let rows: {
    platform: string; active: boolean; firstSeenAt: Date; lastSeenAt: Date;
    qrUserId: string | null; customerName: string | null; customerEmail: string | null; customerPhone: string | null;
  }[] = [];
  try {
    rows = await prisma.widgetInstall.findMany({
      where: { restaurantId },
      orderBy: { lastSeenAt: "desc" },
      take: 1000,
      select: {
        platform: true, active: true, firstSeenAt: true, lastSeenAt: true,
        qrUserId: true, customerName: true, customerEmail: true, customerPhone: true,
      },
    });
  } catch {
    // La tabla aún no existe en prod (correr widget_installs.sql) → devuelve vacío.
    return NextResponse.json({ resumen: { total: 0, activos: 0, ios: 0, android: 0, identificados: 0, anonimos: 0 }, instalaciones: [] });
  }

  const esActivo = (r: (typeof rows)[number]) => r.active && r.lastSeenAt >= cutoff;
  const activos = rows.filter(esActivo);
  const resumen = {
    total: rows.length,
    activos: activos.length,
    ios: activos.filter((r) => r.platform === "ios").length,
    android: activos.filter((r) => r.platform === "android").length,
    identificados: activos.filter((r) => !!r.qrUserId).length,
    anonimos: activos.filter((r) => !r.qrUserId).length,
  };

  // Lista para la tabla: 200 más recientes, con la identidad si la hay.
  const instalaciones = rows.slice(0, 200).map((r) => ({
    platform: r.platform,
    activo: esActivo(r),
    nombre: r.customerName || null,
    email: r.customerEmail || null,
    telefono: r.customerPhone || null,
    identificado: !!r.qrUserId,
    primeraVez: r.firstSeenAt.toISOString(),
    ultimaVez: r.lastSeenAt.toISOString(),
  }));

  return NextResponse.json({ resumen, instalaciones });
}

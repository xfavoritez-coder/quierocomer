import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { isSuperAdmin } from "@/lib/adminAuth";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  if (isSuperAdmin(req)) return true;
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

const safe = async <T,>(p: Promise<T>, fb: T): Promise<T> => { try { return await p; } catch { return fb; } };

/** GET /api/panel/inicio?restaurantId=X
 *  «Requiere tu atención» del Inicio nuevo (004 · Inicio). Solo lectura, nunca crea nada.
 *  Las ventas del día las saca el Inicio del reporte existente (pos-orders/report). */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const now = Date.now();
  const hace24h = new Date(now - 24 * 3600e3);
  const hace2h = new Date(now - 2 * 3600e3);
  const hace6h = new Date(now - 6 * 3600e3);

  const rest = await safe(prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { bodegaId: true, slug: true, ecommerceStoreConfig: true, address: true, phone: true, scheduleJson: true, ecommerceHours: true, orderingBusinessHours: true, _count: { select: { dishes: true } } },
  }), null);

  const [porAceptar, garzon, mesasLargas, stockBajo, pedidosTotales] = await Promise.all([
    safe(prisma.onlineOrder.count({ where: { restaurantId, status: "PENDING", createdAt: { gte: hace24h } } }), 0),
    safe(prisma.waiterCall.count({ where: { restaurantId, answeredAt: null, calledAt: { gte: hace2h } } }), 0),
    safe(prisma.posOrder.count({ where: { restaurantId, posStatus: { notIn: ["canceled", "delivered"] }, completedAt: null, tableLabel: { not: null }, createdAt: { lt: hace6h, gte: new Date(now - 72 * 3600e3) } } }), 0),
    (async () => {
      if (!rest?.bodegaId) return 0;
      const [ins, cfg] = await Promise.all([
        prisma.insumo.findMany({ where: { bodegaId: rest.bodegaId, activo: true, familia: { not: null } }, select: { familia: true, stockActual: true } }),
        prisma.familiaConfig.findMany({ where: { bodegaId: rest.bodegaId, stockMinimo: { gt: 0 } }, select: { familia: true, stockMinimo: true } }),
      ]);
      const sum = new Map<string, number>();
      ins.forEach((i) => { const f = (i.familia || "").trim(); if (f) sum.set(f, (sum.get(f) || 0) + i.stockActual); });
      return cfg.filter((c) => (sum.get(c.familia) || 0) <= c.stockMinimo).length;
    })().catch(() => 0),
    safe(Promise.all([
      prisma.posOrder.count({ where: { restaurantId } }),
      prisma.onlineOrder.count({ where: { restaurantId } }),
    ]).then(([a, b]) => a + b), 0),
  ]);
  const horarios = !!(rest?.scheduleJson || rest?.ecommerceHours || rest?.orderingBusinessHours);

  return NextResponse.json({
    atencion: { porAceptar, garzon, mesasLargas, stockBajo },
    // Primeros pasos (004: solo 4). Se marcan solos con lo que ya hay en la base.
    pasos: {
      datos: !!(rest?.address && rest?.phone),
      productos: (rest?._count?.dishes || 0) > 0,
      horarios,
      pedidoPrueba: pedidosTotales > 0,
    },
    conVentas: pedidosTotales > 0,
    slug: rest?.slug || null,
    // Dominio propio de la tienda (haruna.cl) o, si no tiene, el de su marca (kojo.cl): Inicio lo muestra en «Tus links».
    dominio: (() => { const c = parseStoreConfig(rest?.ecommerceStoreConfig); return c.customDomain || c.brandDomain || null; })(),
  });
}

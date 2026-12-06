import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth, isSuperAdmin } from "@/lib/adminAuth";
import { branchFullName } from "@/lib/ecommerce/store-config";
import { cargarVentas } from "@/app/api/panel/reportes-v2/ventas";
import { parseCentroPedidosConfig } from "@/lib/ecommerce/config";
import { toChileDateStr } from "@/lib/promoDates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/admin/ventas-por-local?since=&days=
 * Venta TOTAL por local con la MISMA lógica del panel (cargarVentas): venta NETA
 * (total − delivery − propina) + atribución cruzada por marca. Endpoint APARTE para no
 * bloquear el dashboard (es la parte más pesada: corre por cada local con ventas).
 */
export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const sinceParam = req.nextUrl.searchParams.get("since");
  const days = Number(req.nextUrl.searchParams.get("days") || "30");
  const since = sinceParam ? new Date(sinceParam) : new Date(Date.now() - days * 86400000);

  try {
    const fromYmd = toChileDateStr(since);
    const toYmd = toChileDateStr(new Date());
    const [posSellers, onlineSellers, allRests] = await Promise.all([
      prisma.posOrder.groupBy({ by: ["restaurantId"], where: { createdAt: { gte: since }, posStatus: { not: "canceled" }, provider: { not: "legacy" } }, _count: { _all: true } }),
      prisma.onlineOrder.groupBy({ by: ["restaurantId"], where: { createdAt: { gte: since }, status: { not: "CANCELLED" } }, _count: { _all: true } }),
      prisma.restaurant.findMany({ select: { id: true, name: true, ecommerceStoreConfig: true, centroPedidosConfig: true, isInternal: true } }),
    ]);
    const nameOf = new Map(allRests.map((r) => [r.id, branchFullName(r)]));
    // Locales internos/de muestra (isInternal) no entran al ranking de venta total.
    const internalIds = new Set(allRests.filter((r) => r.isInternal).map((r) => r.id));
    const owners = new Set<string>();
    for (const r of allRests) { const c = parseCentroPedidosConfig(r.centroPedidosConfig); if (c.crossMenuAttributeToOwner && c.sellsMenuFromRestaurantId) owners.add(c.sellsMenuFromRestaurantId); }
    const ids = [...new Set<string>([...posSellers.map((s) => s.restaurantId), ...onlineSellers.map((s) => s.restaurantId), ...owners])].filter((id) => !internalIds.has(id));
    const list: { id: string; name: string; orders: number; revenue: number }[] = [];
    for (let i = 0; i < ids.length; i += 8) {
      const res = await Promise.all(ids.slice(i, i + 8).map(async (id) => {
        const vs = await cargarVentas(id, fromYmd, toYmd);
        return { id, name: nameOf.get(id) || id, orders: vs.length, revenue: vs.reduce((s, v) => s + (v.neto || 0), 0) };
      }));
      list.push(...res);
    }
    const ventaTotalPorLocal = list.filter((x) => x.orders > 0).sort((a, b) => b.revenue - a.revenue).slice(0, 20);
    return NextResponse.json({ ventaTotalPorLocal });
  } catch (e) {
    console.error("[ventas-por-local]", e);
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}

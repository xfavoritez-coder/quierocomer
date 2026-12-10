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
 * Además devuelve `resumen` (total, por canal y curva) para la tarjeta grande del Dashboard, con la misma
 * cuenta y sin consultas extra. `until` (ISO) corta la ventana (para comparar con la semana pasada).
 * Caché en memoria corto: volver a entrar al admin no recalcula todo.
 */
type Resumen = { total: number; ventas: number; porCanal: { local: number; online: number; apps: number }; serie: number[]; porHora: boolean };
type Resp = { ventaTotalPorLocal: { id: string; name: string; orders: number; revenue: number }[]; resumen: Resumen };
const cache = new Map<string, { t: number; ttl: number; v: Resp }>();
export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const sinceParam = req.nextUrl.searchParams.get("since");
  const days = Number(req.nextUrl.searchParams.get("days") || "30");
  const since = sinceParam ? new Date(sinceParam) : new Date(Date.now() - days * 86400000);
  const untilParam = req.nextUrl.searchParams.get("until");
  const until = untilParam ? new Date(untilParam) : null;
  const soloLocal = req.nextUrl.searchParams.get("restaurantId") || null;
  if (isNaN(since.getTime()) || (until && isNaN(until.getTime()))) return NextResponse.json({ error: "Fecha no válida" }, { status: 400 });

  // Ventanas pasadas no cambian: 10 min. La de hoy: 60 s.
  const key = `${since.toISOString()}|${until?.toISOString() || ""}|${soloLocal || ""}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < hit.ttl) return NextResponse.json(hit.v);

  try {
    const fromYmd = toChileDateStr(since);
    const toYmd = toChileDateStr(until || new Date());
    const rango = { gte: since, ...(until ? { lte: until } : {}) };
    const [posSellers, onlineSellers, allRests] = await Promise.all([
      prisma.posOrder.groupBy({ by: ["restaurantId"], where: { createdAt: rango, posStatus: { not: "canceled" }, provider: { not: "legacy" }, ...(soloLocal ? { restaurantId: soloLocal } : {}) }, _count: { _all: true } }),
      prisma.onlineOrder.groupBy({ by: ["restaurantId"], where: { createdAt: rango, status: { not: "CANCELLED" }, ...(soloLocal ? { restaurantId: soloLocal } : {}) }, _count: { _all: true } }),
      prisma.restaurant.findMany({ select: { id: true, name: true, ecommerceStoreConfig: true, centroPedidosConfig: true, isInternal: true } }),
    ]);
    const nameOf = new Map(allRests.map((r) => [r.id, branchFullName(r)]));
    // Locales internos/de muestra (isInternal) no entran al ranking de venta total.
    const internalIds = new Set(allRests.filter((r) => r.isInternal).map((r) => r.id));
    const owners = new Set<string>();
    for (const r of allRests) { const c = parseCentroPedidosConfig(r.centroPedidosConfig); if (c.crossMenuAttributeToOwner && c.sellsMenuFromRestaurantId) owners.add(c.sellsMenuFromRestaurantId); }
    const ids = [...new Set<string>([...posSellers.map((s) => s.restaurantId), ...onlineSellers.map((s) => s.restaurantId), ...(soloLocal ? [] : owners)])].filter((id) => !internalIds.has(id) && (!soloLocal || id === soloLocal));
    const list: { id: string; name: string; orders: number; revenue: number }[] = [];
    // Resumen para la tarjeta grande: por hora si la ventana es de 1 día, si no por día.
    const t0 = since.getTime(), t1 = (until || new Date()).getTime();
    const porHora = t1 - t0 <= 36 * 3600000;
    const dias = porHora ? 24 : Math.max(1, Math.min(62, Math.ceil((t1 - t0) / 86400000)));
    const resumen: Resumen = { total: 0, ventas: 0, porCanal: { local: 0, online: 0, apps: 0 }, serie: new Array(dias).fill(0), porHora };
    for (let i = 0; i < ids.length; i += 8) {
      const res = await Promise.all(ids.slice(i, i + 8).map(async (id) => {
        const vs = (await cargarVentas(id, fromYmd, toYmd)).filter((v) => v.t >= t0 && v.t <= t1);
        for (const v of vs) {
          const n = v.neto || 0;
          resumen.total += n; resumen.ventas++;
          if (v.canal === "apps") resumen.porCanal.apps += n;
          else if (v.canal === "tienda" || v.canal === "app" || v.canal === "ws") resumen.porCanal.online += n;
          else resumen.porCanal.local += n;
          const k = porHora ? v.hora : Math.floor((v.t - t0) / 86400000);
          if (k >= 0 && k < dias) resumen.serie[k] += n;
        }
        return { id, name: nameOf.get(id) || id, orders: vs.length, revenue: vs.reduce((s, v) => s + (v.neto || 0), 0) };
      }));
      list.push(...res);
    }
    const ventaTotalPorLocal = list.filter((x) => x.orders > 0).sort((a, b) => b.revenue - a.revenue).slice(0, 20);
    const v: Resp = { ventaTotalPorLocal, resumen };
    cache.set(key, { t: Date.now(), ttl: until && until.getTime() < Date.now() - 60000 ? 600000 : 60000, v });
    if (cache.size > 40) cache.delete(cache.keys().next().value as string);
    return NextResponse.json(v);
  } catch (e) {
    console.error("[ventas-por-local]", e);
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}

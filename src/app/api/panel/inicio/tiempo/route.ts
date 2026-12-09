import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { idsDe, puedeTodas } from "@/app/api/panel/reportes-v2/sucursales";
import { parseEcommerceConfig } from "@/lib/ecommerce/config";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { parseWaitMinutes } from "@/lib/ecommerce/scheduling";
import { chileDayEnd, chileDayStart, toChileDateStr } from "@/lib/promoDates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Inicio › «Tiempo de entrega» (dueño, dic 2026): cuánto tardaron en promedio los pedidos de delivery, desde
// que entró el pedido hasta que se marcó entregado. Con lo prometido al cliente y cuántos llegaron a tiempo.
// Solo para locales con repartidores propios (Centro de pedidos) o con Delifast; a los demás no se les muestra.
// Misma medición que Reportes › Tiempos de entrega (tiempos-cumplimiento). SOLO LECTURA.
// GET ?restaurantId=X (o ?ids=a,b,c)&from=YYYY-MM-DD&to=YYYY-MM-DD

const YMD = /^\d{4}-\d{2}-\d{2}$/;
/** Pedidos cerrados muchas horas después (olvidos) distorsionan el promedio. */
const MAX_MIN = 240;

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const hoy = toChileDateStr(new Date());
  const from = YMD.test(sp.get("from") || "") ? sp.get("from")! : hoy;
  const to = YMD.test(sp.get("to") || "") ? sp.get("to")! : from;
  // Una sucursal (?restaurantId) o varias marcadas (?ids=a,b,c): se suman las que tengan repartidores o Delifast.
  const ids = idsDe(sp);
  if (!ids.length || !(await puedeTodas(req, ids))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const rs = await prisma.restaurant.findMany({ where: { id: { in: ids } }, select: { id: true, centroPedidosEnabled: true, ecommerceConfig: true, ecommerceStoreConfig: true } });
  const conReparto = rs.filter((r) => {
    const df = parseEcommerceConfig(r.ecommerceConfig).delifast;
    return r.centroPedidosEnabled || !!(df?.enabled && df?.email && df?.password && df?.plataforma);
  });
  const desde = chileDayStart(from) ?? new Date(), hasta = chileDayEnd(to) ?? new Date();
  const todos = new Set(ids);
  // Pedidos ruteados (dueño, dic 2026: Kojo Recoleta no mostraba tiempo): una marca puede despachar desde la cocina de
  // OTRO local (OnlineOrder.fulfilledByRestaurantId). Ese reparto queda en el POS del local que cocina, con
  // rawPayload.brandOrigin = la marca. Se cuenta en la marca (igual que las ventas) y no en el local que cocina.
  const cocinas = await prisma.onlineOrder.findMany({
    where: { restaurantId: { in: ids }, createdAt: { gte: desde, lte: hasta }, fulfilledByRestaurantId: { not: null } },
    select: { fulfilledByRestaurantId: true }, distinct: ["fulfilledByRestaurantId"],
  }).then((xs) => xs.map((x) => x.fulfilledByRestaurantId!).filter(Boolean)).catch(() => [] as string[]);
  const marcaDe = (o: { restaurantId: string; rawPayload: unknown }): string => {
    const rp = o.rawPayload && typeof o.rawPayload === "object" ? (o.rawPayload as { brandOrigin?: { id?: string } }) : null;
    return rp?.brandOrigin?.id || o.restaurantId;
  };
  // Costo de despacho (dueño, dic 2026): cuánto pagaron los clientes por el delivery en el período, en cualquier
  // sucursal (tenga o no repartidores propios). Por sucursal para la vista de varias.
  const conCosto = await prisma.posOrder.findMany({
    where: { restaurantId: { in: [...new Set([...ids, ...cocinas])] }, isDelivery: true, posStatus: { not: "canceled" }, provider: { not: "legacy" }, createdAt: { gte: desde, lte: hasta }, deliveryFee: { gt: 0 } },
    select: { restaurantId: true, deliveryFee: true, rawPayload: true },
    take: 20000,
  }).catch(() => [] as { restaurantId: string; deliveryFee: number; rawPayload: unknown }[]);
  const dPor = new Map<string, { n: number; monto: number }>();
  for (const o of conCosto) {
    const m = marcaDe(o);
    if (!todos.has(m)) continue;
    const x = dPor.get(m) || { n: 0, monto: 0 }; x.n++; x.monto += o.deliveryFee; dPor.set(m, x);
  }
  const despacho = { monto: [...dPor.values()].reduce((a, x) => a + x.monto, 0), pedidos: [...dPor.values()].reduce((a, x) => a + x.n, 0), sucursales: Object.fromEntries(dPor) };
  if (!conReparto.length) return NextResponse.json({ mostrar: false, despacho });

  // Tiempo prometido (dueño, dic 2026): el que el local tiene configurado en el punto de venta para delivery
  // (el mismo que ve el cliente al pedir). Sin comparar con la semana pasada.
  const prom = new Map(conReparto.map((r) => [r.id, parseWaitMinutes(parseStoreConfig(r.ecommerceStoreConfig).waitTimeDelivery, 0) || null]));
  const propios = new Set(conReparto.map((r) => r.id));
  const os = await prisma.posOrder.findMany({
    where: {
      restaurantId: { in: [...new Set([...propios, ...cocinas])] }, isDelivery: true, posStatus: { not: "canceled" }, provider: { not: "legacy" },
      createdAt: { gte: desde, lte: hasta },
      OR: [{ opsDeliveredAt: { not: null } }, { completedAt: { not: null } }],
    },
    select: { restaurantId: true, createdAt: true, opsDeliveredAt: true, completedAt: true, rawPayload: true },
    take: 20000,
  });
  const por = new Map<string, { n: number; suma: number; ok: number }>();
  let n = 0, suma = 0, conProm = 0, sumProm = 0, aTiempo = 0;
  for (const o0 of os) {
    const o = { ...o0, restaurantId: marcaDe(o0) };
    if (!propios.has(o.restaurantId)) continue;
    const fin = o.opsDeliveredAt ?? o.completedAt;
    if (!fin) continue;
    const min = Math.round((fin.getTime() - o.createdAt.getTime()) / 60000);
    if (min <= 0 || min > MAX_MIN) continue;
    n++; suma += min;
    const x = por.get(o.restaurantId) || { n: 0, suma: 0, ok: 0 }; x.n++; x.suma += min;
    const p = prom.get(o.restaurantId);
    if (p) { conProm++; sumProm += p; if (min <= p) { aTiempo++; x.ok++; } }
    por.set(o.restaurantId, x);
  }
  const unaProm = conReparto.length === 1 ? prom.get(conReparto[0].id) ?? null : null;
  return NextResponse.json({
    mostrar: true,
    despacho,
    pedidos: n,
    promedio: n ? Math.round(suma / n) : null,
    // Con varias sucursales: el prometido promedio de los repartos (cada uno con el de su local).
    prometido: unaProm ?? (conProm ? Math.round(sumProm / conProm) : null),
    pctATiempo: conProm ? Math.round((aTiempo / conProm) * 100) : null,
    // Por sucursal (solo las que tienen reparto propio o Delifast), para «Ventas por sucursal».
    sucursales: Object.fromEntries(conReparto.map((r) => { const x = por.get(r.id); return [r.id, { pedidos: x?.n || 0, promedio: x?.n ? Math.round(x.suma / x.n) : null, prometido: prom.get(r.id) ?? null }]; })),
  });
}

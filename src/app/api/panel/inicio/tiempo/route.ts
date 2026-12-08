import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { parseEcommerceConfig } from "@/lib/ecommerce/config";
import { chileDayEnd, chileDayStart, toChileDateStr } from "@/lib/promoDates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Inicio › «Tiempo de entrega» (dueño, dic 2026): cuánto tardaron en promedio los pedidos de delivery, desde
// que entró el pedido hasta que se marcó entregado. Con lo prometido al cliente y cuántos llegaron a tiempo.
// Solo para locales con repartidores propios (Centro de pedidos) o con Delifast; a los demás no se les muestra.
// Misma medición que Reportes › Tiempos de entrega (tiempos-cumplimiento). SOLO LECTURA.
// GET ?restaurantId=X&from=YYYY-MM-DD&to=YYYY-MM-DD

const YMD = /^\d{4}-\d{2}-\d{2}$/;
/** Pedidos cerrados muchas horas después (olvidos) distorsionan el promedio. */
const MAX_MIN = 240;

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const restaurantId = sp.get("restaurantId") || "";
  const hoy = toChileDateStr(new Date());
  const from = YMD.test(sp.get("from") || "") ? sp.get("from")! : hoy;
  const to = YMD.test(sp.get("to") || "") ? sp.get("to")! : from;
  if (!restaurantId || !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { centroPedidosEnabled: true, ecommerceConfig: true } });
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  const df = parseEcommerceConfig(r.ecommerceConfig).delifast;
  const delifast = !!(df?.enabled && df?.email && df?.password && df?.plataforma);
  if (!r.centroPedidosEnabled && !delifast) return NextResponse.json({ mostrar: false });

  const os = await prisma.posOrder.findMany({
    where: {
      restaurantId, isDelivery: true, posStatus: { not: "canceled" }, provider: { not: "legacy" },
      createdAt: { gte: chileDayStart(from) ?? new Date(), lte: chileDayEnd(to) ?? new Date() },
      OR: [{ opsDeliveredAt: { not: null } }, { completedAt: { not: null } }],
    },
    select: { createdAt: true, opsDeliveredAt: true, completedAt: true, promisedMinutes: true },
    take: 5000,
  });
  let n = 0, suma = 0, conProm = 0, sumProm = 0, aTiempo = 0;
  for (const o of os) {
    const fin = o.opsDeliveredAt ?? o.completedAt;
    if (!fin) continue;
    const min = Math.round((fin.getTime() - o.createdAt.getTime()) / 60000);
    if (min <= 0 || min > MAX_MIN) continue;
    n++; suma += min;
    if (o.promisedMinutes && o.promisedMinutes > 0) { conProm++; sumProm += o.promisedMinutes; if (min <= o.promisedMinutes) aTiempo++; }
  }
  return NextResponse.json({
    mostrar: true,
    pedidos: n,
    promedio: n ? Math.round(suma / n) : null,
    prometido: conProm ? Math.round(sumProm / conProm) : null,
    pctATiempo: conProm ? Math.round((aTiempo / conProm) * 100) : null,
  });
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { chileDayStart, chileDayEnd, toChileDateStr } from "@/lib/promoDates";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

type Acc = { medidos: number; sumProm: number; sumReal: number; aTiempo: number };
const nuevo = (): Acc => ({ medidos: 0, sumProm: 0, sumReal: 0, aTiempo: 0 });
const cerrar = (a: Acc) => ({
  medidos: a.medidos,
  prometidoProm: a.medidos ? Math.round(a.sumProm / a.medidos) : null,
  realProm: a.medidos ? Math.round(a.sumReal / a.medidos) : null,
  aTiempo: a.aTiempo,
  tarde: a.medidos - a.aTiempo,
  pctATiempo: a.medidos ? Math.round((a.aTiempo / a.medidos) * 100) : null,
});

// Pedidos marcados pero cerrados muchas horas después (olvidos) distorsionan el promedio.
const MAX_REAL_MIN = 240; // 4 h

/**
 * GET /api/panel/ecommerce/tiempos-cumplimiento?restaurantId=&from=YYYY-MM-DD&to=YYYY-MM-DD
 * Compara el tiempo PROMETIDO al cliente (promisedMinutes, guardado al crear el pedido) con el
 * tiempo REAL. Cubre delivery Y retiro (y canales externos). Real por tipo:
 *   delivery → creado→entregado (opsDeliveredAt);  retiro → creado→listo (opsReadyForDeliveryAt).
 */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId");
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const hoy = toChileDateStr(new Date());
  const from = req.nextUrl.searchParams.get("from") || hoy;
  const to = req.nextUrl.searchParams.get("to") || from;
  const desde = chileDayStart(from) ?? new Date();
  const hasta = chileDayEnd(to) ?? new Date();

  const orders = await prisma.posOrder.findMany({
    where: {
      restaurantId,
      createdAt: { gte: desde, lte: hasta },
      promisedMinutes: { not: null },
      posStatus: { not: "canceled" },
      provider: { not: "legacy" },
    },
    select: {
      isDelivery: true, promisedMinutes: true, createdAt: true,
      opsDeliveredAt: true, opsReadyForDeliveryAt: true, completedAt: true,
    },
    take: 5000,
  });

  const total = nuevo();
  const delivery = nuevo();
  const retiro = nuevo();

  for (const o of orders) {
    const prom = o.promisedMinutes;
    if (prom == null || prom <= 0) continue;
    // Momento de cumplimiento según el tipo (lo que se le prometió al cliente).
    const fin = o.isDelivery
      ? (o.opsDeliveredAt ?? o.completedAt)
      : (o.opsReadyForDeliveryAt ?? o.opsDeliveredAt ?? o.completedAt);
    if (!fin) continue; // aún no se completa / no se marcó → no se puede medir
    const real = Math.round((fin.getTime() - o.createdAt.getTime()) / 60000);
    if (real < 0 || real > MAX_REAL_MIN) continue;

    const bucket = o.isDelivery ? delivery : retiro;
    for (const a of [total, bucket]) {
      a.medidos++; a.sumProm += prom; a.sumReal += real;
      if (real <= prom) a.aTiempo++;
    }
  }

  return NextResponse.json({
    from, to,
    ...cerrar(total),
    porTipo: { delivery: cerrar(delivery), retiro: cerrar(retiro) },
  });
}

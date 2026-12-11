import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/adminAuth";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { chileDayRangeUtc, chileTodayYmd } from "@/lib/driver/serialize";
import { movimientosDe, tablaMovimientos } from "./movimientos-db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Caja y turnos del diseño nuevo (004 · v49). SOLO LECTURA: lo que /api/pos/cash* no entrega
// (último turno, cajas agrupadas por turno, ventas por canal y movimientos de efectivo).
// Las acciones (abrir/cerrar turno y caja, eliminar cierre) siguen yendo a /api/pos/cash, sin cambios.

type Caja = Awaited<ReturnType<typeof prisma.posCashSession.findMany>>[number];
const cajaOut = (c: Caja) => ({
  id: c.id, shiftId: c.shiftId, openedAt: c.openedAt.toISOString(), openedBy: c.openedBy, closedAt: c.closedAt?.toISOString() ?? null, closedBy: c.closedBy,
  initialAmount: c.initialAmount, countedAmounts: (c.countedAmounts as Record<string, number> | null) ?? null, expectedAmounts: (c.expectedAmounts as Record<string, number> | null) ?? null,
  difference: c.difference, totalSales: c.totalSales, totalTips: c.totalTips, closedAccounts: c.closedAccounts, note: c.note, isOpen: c.isOpen,
});

// Canal de un PosOrder (mismas reglas de «pagado» que /api/pos/cash/sales).
function canalDe(provider: string, vendorName: string | null): string {
  const v = (vendorName || "").toLowerCase();
  if (provider === "toteat") return "Toteat";
  if (provider === "ubereats" || provider === "pya" || v.includes("uber") || v.includes("pedidosya") || v.includes("pedidos ya") || v.includes("rappi") || v.includes("didi")) return "Uber Eats y PedidosYa";
  if (provider === "ecommerce" && (v.endsWith("-web") || v.endsWith("-app"))) return "Tienda online";
  return "Mesa y venta rápida";
}

async function canales(restaurantId: string, desde: Date, hasta: Date) {
  // Rapidez (dueño, dic 2026): del rawPayload (el payload crudo, que puede ser muy pesado) solo se traen las dos
  // partes que se usan (brandOrigin y posPayment), en vez del JSON completo de cada pedido. Mismo resultado.
  const pos = await prisma.$queryRaw<{ provider: string; totalAmount: number; paidAmount: number; vendorName: string | null; updatedAt: Date; brandOrigin: unknown; posPayment: any }[]>`
    SELECT "provider","totalAmount","paidAmount","vendorName","updatedAt",
           "rawPayload"->'brandOrigin' AS "brandOrigin", "rawPayload"->'posPayment' AS "posPayment"
    FROM "PosOrder"
    WHERE "restaurantId" = ${restaurantId} AND "posStatus" <> 'canceled' AND "provider" <> 'legacy' AND "paidAmount" > 0
      AND "updatedAt" >= ${desde.toISOString()}::timestamp AND "updatedAt" <= ${hasta.toISOString()}::timestamp`
    // Si la consulta directa fallara por cualquier motivo, se usa la de siempre (más lenta, pero igual).
    .catch(() => prisma.posOrder.findMany({
      where: { restaurantId, posStatus: { not: "canceled" }, provider: { not: "legacy" }, paidAmount: { gt: 0 }, updatedAt: { gte: desde, lte: hasta } },
      select: { provider: true, totalAmount: true, paidAmount: true, vendorName: true, rawPayload: true, updatedAt: true },
    }).then((xs) => xs.map((o) => {
      const rp = o.rawPayload && typeof o.rawPayload === "object" && !Array.isArray(o.rawPayload) ? (o.rawPayload as Record<string, any>) : {};
      return { provider: o.provider, totalAmount: o.totalAmount, paidAmount: o.paidAmount, vendorName: o.vendorName, updatedAt: o.updatedAt, brandOrigin: rp.brandOrigin ?? null, posPayment: rp.posPayment ?? null };
    })));
  const m = new Map<string, number>();
  for (const o of pos) {
    const amount = o.totalAmount || 0;
    if (amount <= 0 || (o.paidAmount || 0) < amount) continue;
    const rp = { brandOrigin: o.brandOrigin, posPayment: o.posPayment && typeof o.posPayment === "object" ? o.posPayment : null } as Record<string, any>;
    if (rp?.brandOrigin) continue;
    const paidAt = rp?.posPayment?.at ? new Date(rp.posPayment.at) : o.updatedAt;
    if (paidAt < desde || paidAt > hasta) continue;
    const k = canalDe(o.provider, o.vendorName);
    m.set(k, (m.get(k) || 0) + amount);
  }
  return [...m.entries()].map(([canal, monto]) => ({ canal, monto }));
}

/** GET /api/panel/caja-v2?restaurantId=X
 *    → { arqueoCiego, movimientosOk, ultimoTurno, turnoActual, ultimaCaja, ultimaApertura, canales, movimientos }
 *  GET /api/panel/caja-v2?restaurantId=X&vista=historial&desde=YYYY-MM-DD&hasta=YYYY-MM-DD
 *    → { turnos: [{ id, openedAt, closedAt, openedBy, closedBy, isOpen, cajas: [...] }] } */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const restaurantId = sp.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!isSuperAdmin(req) && !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const headers = { "Cache-Control": "no-store" };

  if (sp.get("vista") === "historial") {
    const ymd = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
    const hasta = ymd(sp.get("hasta")) || chileTodayYmd();
    const desde = ymd(sp.get("desde")) || hasta;
    const from = chileDayRangeUtc(desde <= hasta ? desde : hasta).start;
    const to = chileDayRangeUtc(desde <= hasta ? hasta : desde).end;
    const [shifts, cajas] = await Promise.all([
      prisma.posShift.findMany({ where: { restaurantId, openedAt: { gte: from, lte: to } }, orderBy: { openedAt: "desc" }, take: 400 }),
      prisma.posCashSession.findMany({ where: { restaurantId, openedAt: { gte: from, lte: to } }, orderBy: { openedAt: "asc" }, take: 1500 }),
    ]);
    // Cajas de turnos que partieron antes del período (raro) también se muestran con su turno.
    const ids = new Set(shifts.map((s) => s.id));
    const faltan = [...new Set(cajas.map((c) => c.shiftId).filter((x): x is string => !!x && !ids.has(x)))];
    const extra = faltan.length ? await prisma.posShift.findMany({ where: { id: { in: faltan }, restaurantId } }) : [];
    const movs = await movimientosDe(cajas.map((c) => c.id));
    const turnos = [...shifts, ...extra].map((s) => ({
      id: s.id, openedAt: s.openedAt.toISOString(), closedAt: s.closedAt?.toISOString() ?? null, openedBy: s.openedBy, closedBy: s.closedBy, isOpen: s.isOpen,
      cajas: cajas.filter((c) => c.shiftId === s.id).map((c) => ({ ...cajaOut(c), movimientos: movs?.[c.id] ?? [] })),
    }));
    // Cajas antiguas sin turno (antes de que existieran los turnos): un «turno» por caja.
    for (const c of cajas.filter((c) => !c.shiftId)) {
      turnos.push({ id: "caja-" + c.id, openedAt: c.openedAt.toISOString(), closedAt: c.closedAt?.toISOString() ?? null, openedBy: c.openedBy, closedBy: c.closedBy, isOpen: c.isOpen, cajas: [{ ...cajaOut(c), movimientos: movs?.[c.id] ?? [] }] });
    }
    turnos.sort((a, b) => (a.openedAt < b.openedAt ? 1 : -1));
    return NextResponse.json({ turnos }, { headers });
  }

  // ── Estado de hoy (complementa GET /api/pos/cash) ──
  const [expande, abierta, ultimoTurno, ultimaCaja, turnoAbierto] = await Promise.all([
    prisma.billingSubscription.count({ where: { restaurantId, itemId: "pos-expande", status: { in: ["ACTIVE", "TRIALING"] } } }).catch(() => 0),
    prisma.posCashSession.findFirst({ where: { restaurantId, isOpen: true }, orderBy: { openedAt: "desc" } }),
    prisma.posShift.findFirst({ where: { restaurantId, isOpen: false }, orderBy: { closedAt: "desc" } }),
    prisma.posCashSession.findFirst({ where: { restaurantId, isOpen: false }, orderBy: { closedAt: "desc" } }),
    prisma.posShift.findFirst({ where: { restaurantId, isOpen: true }, orderBy: { openedAt: "desc" } }),
  ]);
  // Rapidez (dueño, dic 2026): lo que depende de lo anterior va en una sola tanda (antes eran 5 consultas una tras otra).
  const movIds = [abierta?.id, ultimaCaja?.id].filter((x): x is string => !!x);
  const [csAbierto, csUltimo, movOk, movs, canalesHoy] = await Promise.all([
    turnoAbierto ? prisma.posCashSession.findMany({ where: { shiftId: turnoAbierto.id, isOpen: false }, select: { difference: true, totalSales: true } }) : Promise.resolve([]),
    ultimoTurno ? prisma.posCashSession.findMany({ where: { shiftId: ultimoTurno.id }, select: { difference: true, totalSales: true } }) : Promise.resolve([]),
    tablaMovimientos(),
    movIds.length ? movimientosDe(movIds) : Promise.resolve(null),
    abierta ? canales(restaurantId, abierta.openedAt, new Date()) : Promise.resolve([]),
  ]);
  // Resumen del turno abierto (para la confirmación de «Cerrar turno»): sus cajas cerradas.
  let turnoActual = null;
  if (turnoAbierto) {
    const cs = csAbierto;
    turnoActual = { id: turnoAbierto.id, cajas: cs.length, total: cs.reduce((s, c) => s + (c.totalSales || 0), 0), diferencia: cs.reduce((s, c) => s + (c.difference || 0), 0) };
  }
  let ultimo = null;
  if (ultimoTurno) {
    const cs = csUltimo;
    ultimo = {
      id: ultimoTurno.id, openedAt: ultimoTurno.openedAt.toISOString(), closedAt: ultimoTurno.closedAt?.toISOString() ?? null, closedBy: ultimoTurno.closedBy,
      cajas: ultimoTurno.cajaCount ?? cs.length, total: ultimoTurno.totalSales ?? cs.reduce((s, c) => s + (c.totalSales || 0), 0),
      diferencia: cs.reduce((s, c) => s + (c.difference || 0), 0),
    };
  }
  return NextResponse.json({
    arqueoCiego: expande > 0,
    movimientosOk: movOk,
    ultimoTurno: ultimo,
    turnoActual,
    ultimaCaja: ultimaCaja ? { ...cajaOut(ultimaCaja), movimientos: movs?.[ultimaCaja.id] ?? [] } : null,
    ultimaApertura: ultimaCaja?.initialAmount ?? null,
    canales: canalesHoy,
    movimientos: abierta ? (movs?.[abierta.id] ?? []) : [],
  }, { headers });
}

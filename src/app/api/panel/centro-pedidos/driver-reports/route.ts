import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { chileDayRangeUtc } from "@/lib/driver/serialize";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Reporte de motoristas (panel → Centro de pedidos → Repartidores → Reportes).
 * Replica el dashboard de repartos de deliveryhandroll, pero leyendo los PosOrder
 * de QuieroComer. Devuelve KPIs, resumen por repartidor, gráfico mensual de
 * entregados y reenvíos. Todo acotado al local.
 */

const chileYmd = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

const DAY_NAMES_ES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

// Nombre de reparto: repartidor propio (assignedTo) o courier externo.
function driverLabel(o: { assignedTo: string | null; uberDeliveryId: string | null; pyaShippingId: string | null }): string {
  const name = (o.assignedTo || "").trim();
  if (name) return name;
  if (o.uberDeliveryId) return "Uber";
  if (o.pyaShippingId) return "PedidosYa";
  return "Sin repartir";
}

const secBetween = (a: Date | null, b: Date | null): number | null => {
  if (!a || !b) return null;
  const s = Math.round((b.getTime() - a.getTime()) / 1000);
  return s >= 0 ? s : null;
};

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  // Miembros del equipo (Admin/Visor): la cookie es "tm_<id>" (guion BAJO).
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return !!r && r.ownerId === panelId;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const restaurantId = (sp.get("restaurantId") || "").trim();
  if (!restaurantId) return NextResponse.json({ ok: false, error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 403 });

  const ymd = /^\d{4}-\d{2}-\d{2}$/;
  const today = chileYmd(new Date());
  const from = ymd.test(sp.get("from") || "") ? (sp.get("from") as string) : today;
  const to = ymd.test(sp.get("to") || "") ? (sp.get("to") as string) : today;
  const driverFilter = (sp.get("driver") || "").trim();
  const statusFilter = (sp.get("status") || "").trim(); // preparing|ready|out_for_delivery|delivered
  const tipFilter = sp.get("tip") === "1";
  let chartMonth = (sp.get("chart_month") || "").trim();
  if (!/^\d{4}-\d{2}$/.test(chartMonth)) chartMonth = today.slice(0, 7);

  const start = chileDayRangeUtc(from).start;
  const end = chileDayRangeUtc(to).end;

  const baseWhere = {
    restaurantId,
    isDelivery: true,
    posStatus: { not: "canceled" },
    createdAt: { gte: start, lte: end },
  } as const;

  const orders = await prisma.posOrder.findMany({
    where: baseWhere,
    select: {
      id: true, orderReference: true, customerName: true, createdAt: true,
      opsStage: true, assignedTo: true, uberDeliveryId: true, pyaShippingId: true,
      opsReadyForDeliveryAt: true, opsDispatchedAt: true, opsDeliveredAt: true,
      tipAmount: true, deliveryFee: true, rawPayload: true,
    },
    orderBy: { createdAt: "desc" },
  });

  type Row = {
    id: string; label: string; customer: string; driver: string; stage: string;
    secKitchen: number | null; secWait: number | null; secDelivery: number | null; secTotal: number | null;
    earnings: number; resend: number; resendCount: number; tip: number; dispatchMs: number | null; deliverMs: number | null;
  };

  const rowsAll: Row[] = orders.map((o) => {
    const resend = Number((o.rawPayload as { resend_extra?: number } | null)?.resend_extra || 0);
    const resendCount = Number((o.rawPayload as { resend_count?: number } | null)?.resend_count || 0) || (resend > 0 ? 1 : 0);
    return {
      id: o.id,
      label: o.orderReference || ("#" + o.id.slice(-6)),
      customer: o.customerName || "Cliente",
      driver: driverLabel(o),
      stage: o.opsStage || "",
      secKitchen: secBetween(o.createdAt, o.opsReadyForDeliveryAt),
      secWait: secBetween(o.opsReadyForDeliveryAt, o.opsDispatchedAt),
      secDelivery: secBetween(o.opsDispatchedAt, o.opsDeliveredAt),
      secTotal: secBetween(o.createdAt, o.opsDeliveredAt),
      earnings: (o.deliveryFee || 0) + (o.tipAmount || 0),
      resend,
      resendCount,
      tip: o.tipAmount || 0,
      dispatchMs: o.opsDispatchedAt ? o.opsDispatchedAt.getTime() : null,
      deliverMs: o.opsDeliveredAt ? o.opsDeliveredAt.getTime() : null,
    };
  });

  // Filtros (from/to ya aplicados en la query). Driver / estado / propina acá.
  let rows = rowsAll;
  if (driverFilter) rows = rows.filter((r) => r.driver === driverFilter);
  if (statusFilter) rows = rows.filter((r) => r.stage === statusFilter);
  if (tipFilter) rows = rows.filter((r) => r.tip > 0);

  // ── KPIs ──
  const kpi = {
    orders: rows.length,
    delivered: rows.filter((r) => r.stage === "delivered").length,
    out_for_delivery: rows.filter((r) => r.stage === "out_for_delivery").length,
    ready: rows.filter((r) => r.stage === "ready").length,
    resends: rows.reduce((n, r) => n + r.resendCount, 0),
    earnings: rows.reduce((n, r) => n + r.earnings, 0),
  };

  // ── Resumen por repartidor ──
  type Acc = {
    driver_name: string; total_orders: number;
    sumK: number; cntK: number; sumW: number; cntW: number; sumD: number; cntD: number; sumT: number; cntT: number;
    cntOnTime: number; sumEarnings: number;
    trips: { dep: number; deliv: number }[];
  };
  const map = new Map<string, Acc>();
  for (const r of rows) {
    let a = map.get(r.driver);
    if (!a) { a = { driver_name: r.driver, total_orders: 0, sumK: 0, cntK: 0, sumW: 0, cntW: 0, sumD: 0, cntD: 0, sumT: 0, cntT: 0, cntOnTime: 0, sumEarnings: 0, trips: [] }; map.set(r.driver, a); }
    a.total_orders++;
    a.sumEarnings += r.earnings;
    if (r.secKitchen !== null) { a.sumK += r.secKitchen; a.cntK++; }
    if (r.secWait !== null) { a.sumW += r.secWait; a.cntW++; }
    if (r.secDelivery !== null) { a.sumD += r.secDelivery; a.cntD++; }
    if (r.secTotal !== null) {
      a.sumT += r.secTotal; a.cntT++;
      if (r.secTotal < 3720) a.cntOnTime++; // a tiempo = total < 1:02:00
    }
    if (r.dispatchMs !== null && r.deliverMs !== null && r.deliverMs >= r.dispatchMs) {
      a.trips.push({ dep: r.dispatchMs, deliv: r.deliverMs });
    }
  }

  const avg = (sum: number, cnt: number) => (cnt > 0 ? Math.round(sum / cnt) : null);
  // Inactivo (aprox): tiempo entre que termina un viaje y sale el siguiente. Los
  // pedidos despachados dentro de un viaje en curso se agrupan (batch). No descuenta
  // el regreso al local (eso requeriría geolocalización), así que es una cota alta.
  const inactiveFor = (trips: { dep: number; deliv: number }[]): number | null => {
    if (trips.length < 2) return trips.length === 0 ? null : 0;
    const sorted = [...trips].sort((x, y) => x.dep - y.dep);
    const merged: { dep: number; ret: number }[] = [];
    for (const t of sorted) {
      const last = merged[merged.length - 1];
      if (last && t.dep <= last.ret) { last.ret = Math.max(last.ret, t.deliv); }
      else merged.push({ dep: t.dep, ret: t.deliv });
    }
    let idle = 0;
    for (let i = 1; i < merged.length; i++) {
      const gap = merged[i].dep - merged[i - 1].ret;
      if (gap > 0) idle += gap;
    }
    return Math.round(idle / 1000);
  };

  const summary = [...map.values()].map((a) => {
    const lessPerOrder = a.total_orders * 400;
    const baseAfter400 = Math.max(0, a.sumEarnings - lessPerOrder);
    const amountToCharge = Math.max(0, baseAfter400 - baseAfter400 * 0.05);
    return {
      driver_name: a.driver_name,
      total_orders: a.total_orders,
      pct_on_time: a.cntT > 0 ? Math.round((a.cntOnTime / a.cntT) * 100) : null,
      cnt_on_time: a.cntOnTime,
      cnt_with_delivery: a.cntT,
      avg_kitchen_sec: avg(a.sumK, a.cntK),
      avg_wait_driver_sec: avg(a.sumW, a.cntW),
      avg_delivery_sec: avg(a.sumD, a.cntD),
      avg_total_sec: avg(a.sumT, a.cntT),
      inactive_sec: inactiveFor(a.trips),
      sum_earnings: a.sumEarnings,
      amount_to_charge: Math.round(amountToCharge),
    };
  }).sort((x, y) => (y.total_orders - x.total_orders) || x.driver_name.localeCompare(y.driver_name));

  // ── Gráfico: entregados por día del mes elegido (respeta driver) ──
  const chartStart = chileDayRangeUtc(chartMonth + "-01").start;
  const lastDay = new Date(Number(chartMonth.slice(0, 4)), Number(chartMonth.slice(5, 7)), 0).getDate();
  const chartEnd = chileDayRangeUtc(`${chartMonth}-${String(lastDay).padStart(2, "0")}`).end;
  const chartWhere: Record<string, unknown> = {
    restaurantId, isDelivery: true, posStatus: { not: "canceled" }, opsStage: "delivered",
    opsDeliveredAt: { gte: chartStart, lte: chartEnd },
  };
  if (driverFilter) {
    if (driverFilter === "Uber") chartWhere.uberDeliveryId = { not: null };
    else if (driverFilter === "PedidosYa") chartWhere.pyaShippingId = { not: null };
    else chartWhere.assignedTo = driverFilter;
  }
  const chartOrders = await prisma.posOrder.findMany({ where: chartWhere, select: { opsDeliveredAt: true } });
  const counts: Record<string, number> = {};
  for (let d = 1; d <= lastDay; d++) counts[`${chartMonth}-${String(d).padStart(2, "0")}`] = 0;
  for (const o of chartOrders) {
    if (!o.opsDeliveredAt) continue;
    const k = chileYmd(o.opsDeliveredAt);
    if (k in counts) counts[k]++;
  }
  const labels: [string, string][] = [];
  for (let d = 1; d <= lastDay; d++) {
    const dow = new Date(`${chartMonth}-${String(d).padStart(2, "0")}T12:00:00`).getDay();
    labels.push([DAY_NAMES_ES[dow], String(d)]);
  }
  const chart = { month: chartMonth, labels, counts: Object.values(counts) };

  // ── Reenvíos (pedidos con monto de reenvío) ──
  const resends = rows
    .filter((r) => r.resend > 0 || r.resendCount > 0)
    .map((r) => ({ order_label: r.label, customer: r.customer, driver: r.driver, amount: r.resend }));

  // ── Lista de repartidores para el filtro ──
  const drivers = [...new Set(rowsAll.map((r) => r.driver).filter((d) => d && d !== "Sin repartir"))].sort();

  return NextResponse.json({ ok: true, from, to, driver: driverFilter, status: statusFilter, tip: tipFilter, kpi, summary, chart, resends, drivers });
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPlatformSetting } from "@/lib/platformSettings";
import { chileDayRangeUtc } from "@/lib/driver/serialize";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Resumen de reparto por repartidor y día, para el módulo de PROPINAS de
 * asistenciarestaurante.cl (reemplaza la lectura directa al MySQL viejo de
 * deliveryhandroll). Devuelve, por día, nº de pedidos, delivery, propina (real)
 * y reenvíos — mismo shape que dh_fetch_motorista_summary.
 *
 * Auth: Authorization: Bearer <token>  (token = platform setting asistencia_tips_token)
 * GET /api/integrations/driver-tips-summary?restaurant=hand-roll&driver=<nombre|@uber|@pedidosya>&from=YYYY-MM-DD&to=YYYY-MM-DD
 */
const chileYmd = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export async function GET(req: NextRequest) {
  // ── Auth por token compartido ──
  const expected = (await getPlatformSetting("asistencia_tips_token")) || "";
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : (req.nextUrl.searchParams.get("token") || "").trim();
  if (!expected || token !== expected) {
    return NextResponse.json({ ok: false, error: "No autorizado" }, { status: 401 });
  }

  const sp = req.nextUrl.searchParams;
  const slug = (sp.get("restaurant") || "hand-roll").trim();
  const driver = (sp.get("driver") || "").trim();
  const from = (sp.get("from") || "").trim();
  const to = (sp.get("to") || "").trim();
  const ymd = /^\d{4}-\d{2}-\d{2}$/;
  if (!driver) return NextResponse.json({ ok: false, error: "Falta driver" }, { status: 400 });
  if (!ymd.test(from) || !ymd.test(to)) return NextResponse.json({ ok: false, error: "Fechas inválidas (YYYY-MM-DD)" }, { status: 400 });

  const rest = await prisma.restaurant.findUnique({ where: { slug }, select: { id: true } });
  if (!rest) return NextResponse.json({ ok: false, error: "Local no encontrado" }, { status: 404 });

  // Match del repartidor: por nombre (assignedTo); "@uber"/"@pedidosya" = courier
  // externo; "*" = TODOS los repartidores (totales por día del local).
  let driverWhere: Record<string, unknown>;
  if (driver === "*" || driver === "__all__") {
    driverWhere = {};
  } else if (driver[0] === "@") {
    const prov = driver.slice(1).toLowerCase().replace(/\s+/g, "");
    if (prov === "uber") driverWhere = { uberDeliveryId: { not: null } };
    else if (prov === "pedidosya") driverWhere = { pyaShippingId: { not: null } };
    else return NextResponse.json({ ok: false, error: `Proveedor desconocido: ${driver}` }, { status: 400 });
  } else {
    driverWhere = { assignedTo: driver };
  }

  const start = chileDayRangeUtc(from).start;
  const end = chileDayRangeUtc(to).end;

  const orders = await prisma.posOrder.findMany({
    where: {
      restaurantId: rest.id,
      opsStage: "delivered",
      posStatus: { not: "canceled" },
      ...driverWhere,
      createdAt: { gte: start, lte: end },
    },
    select: { createdAt: true, tipAmount: true, tipManual: true, deliveryFee: true, rawPayload: true },
  });

  const byDay = new Map<string, { fecha: string; num_pedidos: number; sum_delivery: number; sum_tips: number; sum_resend: number }>();
  for (const o of orders) {
    const fecha = chileYmd(o.createdAt);
    // En los legacy el reenvío quedó sumado al deliveryFee; lo separamos para el
    // desglose, leyéndolo de rawPayload.resend_extra. En pedidos futuros = 0.
    const resend = Number((o.rawPayload as { resend_extra?: number } | null)?.resend_extra || 0);
    const delivery = Math.max(0, (o.deliveryFee || 0) - resend);
    const cur = byDay.get(fecha) || { fecha, num_pedidos: 0, sum_delivery: 0, sum_tips: 0, sum_resend: 0 };
    cur.num_pedidos += 1;
    cur.sum_delivery += delivery;
    // Propina efectiva: la manual (override durable del POS) manda sobre la de Toteat.
    cur.sum_tips += (o.tipManual ?? o.tipAmount) || 0;
    cur.sum_resend += resend;
    byDay.set(fecha, cur);
  }
  const days = [...byDay.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));

  return NextResponse.json({ ok: true, restaurant: slug, driver, from, to, days });
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { deriveHourly, type OpenRange } from "@/lib/ecommerce/tiemposLog";
import { parseHours } from "@/lib/ecommerce/hours";
import { toChileDateStr, chileDayEnd } from "@/lib/promoDates";

/** Rango de atención (apertura→cierre, en horas enteras) del local para un día
 *  YYYY-MM-DD, según su horario de ecommerce. null si no hay horario habilitado
 *  o el día está cerrado. "00:00" de cierre = medianoche (24). */
function openRangeForDay(hoursRaw: unknown, day: string): OpenRange | null {
  const hours = parseHours(hoursRaw);
  if (!hours.enabled) return null;
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return null;
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Domingo
  const cfg = hours.days[String(dow)];
  if (!cfg || !cfg.open) return null;
  const mins = (hhmm: string, fb: number) => {
    const [h, mm] = (hhmm || "").split(":").map(Number);
    return Number.isFinite(h) ? h * 60 + (Number.isFinite(mm) ? mm : 0) : fb;
  };
  const fromMin = mins(cfg.from, 10 * 60);
  const toRaw = cfg.to === "00:00" ? "24:00" : cfg.to;
  const toMin = mins(toRaw, 22 * 60);
  if (toMin <= fromMin) return null; // horario nocturno (cruza medianoche): usa el default
  return { openHour: Math.floor(fromMin / 60), closeHour: Math.ceil(toMin / 60) };
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/**
 * GET /api/panel/ecommerce/tiempos-historial?restaurantId=…&day=YYYY-MM-DD
 * Serie "por hora" (escalón) de los tiempos Delivery/Retiro/Motoristas del día pedido.
 * Lee UNA fila (el JSON ecommerceStoreConfig con su waitTimeLog) → sin polling, muy barato.
 */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId");
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ecommerceStoreConfig: true, ecommerceHours: true } });
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const dayParam = req.nextUrl.searchParams.get("day");
  const day = dayParam && /^\d{4}-\d{2}-\d{2}$/.test(dayParam) ? dayParam : toChileDateStr(new Date());

  const cfg = parseStoreConfig(r.ecommerceStoreConfig);

  // Cambios registrados hasta el fin del día pedido (los últimos ~300 bastan: incluye el
  // vigente antes del día para el arrastre + todos los del día). Historial permanente.
  const dayEnd = chileDayEnd(day)?.getTime() ?? Date.now();
  const rows = await prisma.waitTimeChange.findMany({
    where: { restaurantId, changedAt: { lte: new Date(dayEnd) } },
    orderBy: { changedAt: "desc" },
    take: 300,
    select: { changedAt: true, deliveryMin: true, pickupMin: true, driverMin: true },
  });
  const log = rows.reverse().map((x) => ({
    t: x.changedAt.getTime(),
    d: x.deliveryMin != null ? String(x.deliveryMin) : "",
    r: x.pickupMin != null ? String(x.pickupMin) : "",
    m: x.driverMin != null ? String(x.driverMin) : "",
  }));
  const openRange = openRangeForDay(r.ecommerceHours, day);
  const series = deriveHourly(log, day, { d: cfg.waitTimeDelivery, r: cfg.waitTimePickup, m: cfg.waitTimeDriver }, openRange);

  return NextResponse.json(series);
}

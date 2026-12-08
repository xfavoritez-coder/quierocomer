import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { isSuperAdmin } from "@/lib/adminAuth";
import { chileDayRangeUtc } from "@/lib/driver/serialize";

/** Busca sucursales hermanas por brandSlug. Devuelve [viewIds, allBrandIds]. */
async function resolveBrandIds(restaurantId: string, extraIds: string[]): Promise<[string[], string[]]> {
  const viewIds = Array.from(new Set([restaurantId, ...extraIds]));
  if (extraIds.length > 0) return [viewIds, viewIds]; // ya viene "todas"
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { brandSlug: true } });
  if (!r?.brandSlug) return [viewIds, viewIds];
  const siblings = await prisma.restaurant.findMany({ where: { brandSlug: r.brandSlug }, select: { id: true } });
  return [viewIds, siblings.length > 1 ? siblings.map(s => s.id) : viewIds];
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  if (isSuperAdmin(req)) return true;
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

type Granularity = "day" | "week" | "month";
type RangeParam = "today" | "7d" | "30d" | "90d" | "365d";

function chileDate(d: Date): string {
  // Use proper IANA timezone so DST is handled correctly
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(d);
}

function getGranularity(range: RangeParam): Granularity {
  if (range === "today" || range === "7d" || range === "30d") return "day";
  if (range === "90d") return "week";
  return "month";
}

function getRangeDates(range: RangeParam): { from: Date; to: Date } {
  const now = new Date();
  const to = new Date(now);
  let from: Date;
  if (range === "today") {
    const todayStr = chileDate(now);
    // Find the first UTC hour where the Santiago date == todayStr
    // Chile is UTC-3 (DST) or UTC-4 (standard), so midnight Santiago = 03:00 or 04:00 UTC
    from = new Date(`${todayStr}T05:00:00Z`); // safe fallback
    for (let h = 0; h <= 5; h++) {
      const candidate = new Date(`${todayStr}T0${h}:00:00Z`);
      if (chileDate(candidate) === todayStr) { from = candidate; break; }
    }
    return { from, to };
  }
  const days = range === "7d" ? 7 : range === "30d" ? 30 : range === "90d" ? 90 : 365;
  from = new Date(now.getTime() - days * 24 * 3600000);
  return { from, to };
}

function bucketExprForCol(col: string, gran: Granularity): string {
  // Prisma stores DateTime as TIMESTAMP(3) (no tz) with UTC values.
  // AT TIME ZONE 'UTC' first casts TIMESTAMP → TIMESTAMPTZ (telling PG it's UTC),
  // then AT TIME ZONE 'America/Santiago' converts to Santiago local time.
  const localTs = `(${col} AT TIME ZONE 'UTC' AT TIME ZONE 'America/Santiago')`;
  if (gran === "day") return `${localTs}::date`;
  if (gran === "week") return `date_trunc('week', ${localTs})::date`;
  return `date_trunc('month', ${localTs})::date`;
}

function generateExpectedBuckets(from: Date, to: Date, gran: Granularity): string[] {
  const buckets: string[] = [];

  if (gran === "day") {
    // Walk day by day
    const cur = new Date(from);
    while (cur <= to) {
      buckets.push(chileDate(cur));
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
  } else if (gran === "week") {
    // Find Monday of the week containing `from`
    const fromStr = chileDate(from);
    const d = new Date(`${fromStr}T12:00:00Z`);
    const dow = d.getUTCDay(); // 0=Sun
    d.setUTCDate(d.getUTCDate() + (dow === 0 ? -6 : 1 - dow)); // back to Monday
    while (d <= to) {
      buckets.push(d.toISOString().slice(0, 10));
      d.setUTCDate(d.getUTCDate() + 7);
    }
  } else {
    // month
    const fromStr = chileDate(from);
    const year = parseInt(fromStr.slice(0, 4));
    const month = parseInt(fromStr.slice(5, 7));
    let y = year, m = month;
    while (true) {
      const bucket = `${y}-${String(m).padStart(2, "0")}-01`;
      buckets.push(bucket);
      m++;
      if (m > 12) { m = 1; y++; }
      const toStr = chileDate(to);
      if (bucket > toStr) break;
      if (`${y}-${String(m).padStart(2, "0")}-01` > toStr) break;
    }
  }

  return buckets;
}

function formatLabel(dateStr: string, gran: Granularity, prevDateStr: string | null): string {
  // dateStr is YYYY-MM-DD
  try {
    const d = new Date(`${dateStr}T12:00:00Z`);
    if (gran === "month") {
      const year = dateStr.slice(0, 4);
      const prevYear = prevDateStr ? prevDateStr.slice(0, 4) : null;
      const monthName = new Intl.DateTimeFormat("es-CL", { month: "short", timeZone: "UTC" }).format(d).replace(".", "");
      if (prevYear !== null && prevYear !== year) {
        return `${monthName} '${year.slice(2)}`;
      }
      return monthName;
    }
    // day or week: "4 nov"
    const day = d.getUTCDate();
    const monthName = new Intl.DateTimeFormat("es-CL", { month: "short", timeZone: "UTC" }).format(d).replace(".", "");
    return `${day} ${monthName}`;
  } catch {
    return dateStr;
  }
}

/** GET /api/panel/ecommerce/pos-orders/clients/chart
 *  Params: restaurantId (required)
 *          branchIds    (optional, comma-separated)
 *          range        (today|7d|30d|90d|365d, default 30d)
 *          from, to     (opcional, YYYY-MM-DD en hora de Chile; reemplazan a range. Lo usa Reportes › Clientes
 *                        para seguir el selector de fechas principal; la barra es por día, semana o mes según el largo)
 */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const range = (req.nextUrl.searchParams.get("range") || "30d") as RangeParam;
  const rawBranchIds = req.nextUrl.searchParams.get("branchIds") || "";
  const extraIds = rawBranchIds ? rawBranchIds.split(",").map(s => s.trim()).filter(Boolean) : [];
  const [viewIds, allBrandIds] = await resolveBrandIds(restaurantId, extraIds);

  const ymd = /^\d{4}-\d{2}-\d{2}$/;
  const qFrom = req.nextUrl.searchParams.get("from") || "", qTo = req.nextUrl.searchParams.get("to") || "";
  const custom = ymd.test(qFrom) && ymd.test(qTo) && qFrom <= qTo;
  let gran: Granularity, from: Date, to: Date;
  if (custom) {
    from = chileDayRangeUtc(qFrom).start;
    to = chileDayRangeUtc(qTo).end;
    const dias = Math.round((to.getTime() - from.getTime()) / 864e5);
    gran = dias <= 35 ? "day" : dias <= 120 ? "week" : "month";
  } else {
    gran = getGranularity(range);
    ({ from, to } = getRangeDates(range));
  }

  // viewIdsLiteral: sucursales que se están viendo (filtro del gráfico)
  // brandIdsLiteral: todas las sucursales de la marca (para saber primer pedido global)
  const viewIdsLiteral = viewIds.map(id => `'${id.replace(/'/g, "''")}'`).join(", ");
  const brandIdsLiteral = allBrandIds.map(id => `'${id.replace(/'/g, "''")}'`).join(", ");

  const bucketExprCreatedAt = bucketExprForCol(`"createdAt"`, gran);
  const firstBucketExpr = bucketExprForCol(`fo.first_at`, gran);

  // Combina PosOrder + OnlineOrder. Clave de cliente: email normalizado, o en su
  // defecto los últimos 9 dígitos del teléfono (para agrupar +56912345678 con 912345678).
  // NOTA: la agrupación transitiva email↔phone solo está en el endpoint principal
  // de clientes (Union-Find en JS); aquí usamos la clave simple normalizada, que
  // es suficiente una vez que el backfill de teléfonos se ejecute.
  // all_orders: TODA la marca (para saber cuándo pidió por primera vez globalmente)
  // view_orders: solo las sucursales vistas (para el gráfico de rango)
  const phoneNorm = `RIGHT(REGEXP_REPLACE("customerPhone", '[^0-9]', '', 'g'), 9)`;
  const clientKeyExpr = `COALESCE(NULLIF(LOWER(TRIM("customerEmail")), ''), NULLIF(${phoneNorm}, ''))`;
  const sql = `
    WITH
    brand_orders AS (
      SELECT ${clientKeyExpr} AS client_key, "createdAt"
      FROM "PosOrder"
      WHERE "restaurantId" IN (${brandIdsLiteral})
        AND "posStatus" != 'canceled'
        AND "saleType" NOT IN ('dine-in', 'dinein', 'quick', 'QUICK')
        AND ("rawPayload"->'brandOrigin') IS NULL
        AND ${clientKeyExpr} IS NOT NULL
      UNION ALL
      SELECT ${clientKeyExpr} AS client_key, "createdAt"
      FROM "OnlineOrder"
      WHERE "restaurantId" IN (${brandIdsLiteral})
        AND "status" != 'CANCELLED'
        AND "source" = 'ecommerce'
    ),
    first_orders AS (
      SELECT client_key, MIN("createdAt") as first_at
      FROM brand_orders
      WHERE client_key IS NOT NULL
      GROUP BY client_key
    ),
    view_orders AS (
      SELECT ${clientKeyExpr} AS client_key, "createdAt"
      FROM "PosOrder"
      WHERE "restaurantId" IN (${viewIdsLiteral})
        AND "posStatus" != 'canceled'
        AND "saleType" NOT IN ('dine-in', 'dinein', 'quick', 'QUICK')
        AND ("rawPayload"->'brandOrigin') IS NULL
        AND ${clientKeyExpr} IS NOT NULL
      UNION ALL
      SELECT ${clientKeyExpr} AS client_key, "createdAt"
      FROM "OnlineOrder"
      WHERE "restaurantId" IN (${viewIdsLiteral})
        AND "status" != 'CANCELLED'
        AND "source" = 'ecommerce'
    ),
    range_data AS (
      SELECT client_key, ${bucketExprCreatedAt} as order_bucket
      FROM view_orders
      WHERE "createdAt" >= $1::timestamptz
        AND "createdAt" <= $2::timestamptz
    )
    SELECT
      rd.order_bucket::text as bucket,
      COUNT(DISTINCT CASE WHEN rd.client_key IS NOT NULL AND ${firstBucketExpr} = rd.order_bucket THEN rd.client_key END)::int as new_clients,
      COUNT(DISTINCT CASE WHEN rd.client_key IS NOT NULL AND ${firstBucketExpr} < rd.order_bucket THEN rd.client_key END)::int as recurring_clients,
      COUNT(CASE WHEN rd.client_key IS NULL THEN 1 END)::int as unknown_orders
    FROM range_data rd
    LEFT JOIN first_orders fo ON rd.client_key = fo.client_key
    GROUP BY rd.order_bucket
    ORDER BY rd.order_bucket
  `;

  interface RawRow {
    bucket: string;
    new_clients: number;
    recurring_clients: number;
    unknown_orders: number;
  }

  const rows = (await prisma.$queryRawUnsafe<RawRow[]>(sql, from, to)).map(r => ({
    bucket: r.bucket,
    newClients: Number(r.new_clients),
    recurringClients: Number(r.recurring_clients),
    unknownOrders: Number(r.unknown_orders),
  }));

  // Fill in missing buckets
  const rowMap = new Map(rows.map(r => [r.bucket, r]));
  const expectedBuckets = generateExpectedBuckets(from, to, gran);

  const buckets = expectedBuckets.map((dateStr, idx) => {
    const existing = rowMap.get(dateStr);
    const prevDateStr = idx > 0 ? expectedBuckets[idx - 1] : null;
    return {
      date: dateStr,
      label: formatLabel(dateStr, gran, prevDateStr),
      newClients: existing?.newClients ?? 0,
      recurringClients: existing?.recurringClients ?? 0,
      unknownOrders: existing?.unknownOrders ?? 0,
    };
  });

  return NextResponse.json({ buckets, gran });
}

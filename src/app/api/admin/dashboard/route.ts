import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  checkAdminAuth,
  isSuperAdmin,
  getOwnedRestaurantIds,
  requireRestaurantForOwner,
  authErrorResponse,
} from "@/lib/adminAuth";
import { branchFullName } from "@/lib/ecommerce/store-config";

/** Medianoche en Chile (America/Santiago, con horario de verano) del día y/m/d. */
function medianocheChile(y: number, m: number, d: number) {
  const guess = Date.UTC(y, m - 1, d, 0, 0, 0);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })
    .formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const comoUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return new Date(guess - (comoUtc - guess));
}

/** «Esta semana» = desde el lunes; «Este mes» = desde el día 1 (calendario de Chile, no 7 o 30 días hacia atrás). */
function getDateRange(period: string | null, from: string | null, to: string | null) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", year: "numeric", month: "numeric", day: "numeric", weekday: "short" })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  const y = +p.year, m = +p.month, d = +p.day;
  const todayStart = medianocheChile(y, m, d);
  const dow = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(p.weekday); // 0 = lunes

  switch (period) {
    case "yesterday": {
      const ay = new Date(Date.UTC(y, m - 1, d - 1));
      return { from: medianocheChile(ay.getUTCFullYear(), ay.getUTCMonth() + 1, ay.getUTCDate()), to: todayStart };
    }
    case "week": {
      const lu = new Date(Date.UTC(y, m - 1, d - Math.max(0, dow)));
      return { from: medianocheChile(lu.getUTCFullYear(), lu.getUTCMonth() + 1, lu.getUTCDate()), to: new Date() };
    }
    case "month":
      return { from: medianocheChile(y, m, 1), to: new Date() };
    case "custom":
      if (from && to) return { from: new Date(from), to: new Date(to) };
      return { from: new Date(todayStart.getTime() - 7 * 86400000), to: new Date() };
    case "today":
    default:
      return { from: todayStart, to: new Date() };
  }
}

// Build a Prisma-compatible restaurant filter fragment for raw SQL
function buildRestaurantSQL(restaurantFilter: any): { clause: string; values: string[] } {
  if (!restaurantFilter.restaurantId) return { clause: "", values: [] };
  if (typeof restaurantFilter.restaurantId === "string") {
    return { clause: `AND "restaurantId" = $RFILTER`, values: [restaurantFilter.restaurantId] };
  }
  if (restaurantFilter.restaurantId?.in) {
    const ids = restaurantFilter.restaurantId.in as string[];
    return { clause: `AND "restaurantId" = ANY($RFILTER::text[])`, values: ids };
  }
  return { clause: "", values: [] };
}

export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  try {
    const url = new URL(req.url);
    const filterRestaurantId = url.searchParams.get("restaurantId");
    const period = url.searchParams.get("period") || "today";
    const customFrom = url.searchParams.get("from");
    const customTo = url.searchParams.get("to");
    const adminMode = url.searchParams.get("mode") === "admin";

    const { from: rangeFrom, to: rangeTo } = getDateRange(period, customFrom, customTo);

    const isSuper = isSuperAdmin(req);
    let restaurantFilter: any = {};

    if (filterRestaurantId) {
      await requireRestaurantForOwner(req, filterRestaurantId);
      restaurantFilter = { restaurantId: filterRestaurantId };
    } else if (!isSuper) {
      const ownerIds = await getOwnedRestaurantIds(req);
      if (!ownerIds || ownerIds.length === 0) {
        return NextResponse.json({ error: "No tienes restaurantes asignados" }, { status: 403 });
      }
      restaurantFilter = { restaurantId: { in: ownerIds } };
    } else {
      // Superadmin sin filtro: todos los restaurantes con owner (excluye Google Maps/importados sin dueño)
      // y los internos/de muestra (isInternal), que no deben ensuciar las estadísticas.
      const realRestaurants = await prisma.restaurant.findMany({
        where: { ownerId: { not: null }, isInternal: false },
        select: { id: true },
      });
      const realIds = realRestaurants.map((r) => r.id);
      restaurantFilter = { restaurantId: { in: realIds } };
    }

    const dateFilter = { gte: rangeFrom, lte: rangeTo };

    // Chile "today" + "week" boundaries
    const chileNow = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" }));
    const ymd = `${chileNow.getFullYear()}-${String(chileNow.getMonth() + 1).padStart(2, "0")}-${String(chileNow.getDate()).padStart(2, "0")}`;
    const todayStart = new Date(ymd + "T00:00:00.000-04:00");
    const weekAgo = new Date(todayStart.getTime() - 7 * 86400000);
    const twoWeeksAgo = new Date(todayStart.getTime() - 14 * 86400000);

    // ── Admin-mode: only the queries needed for /admin/dashboard (fast) ──
    if (adminMode) {
      const [
        totalSessions,
        uniqueGuestsCount,
        birthdaysSaved,
        restaurantRankingRaw,
        birthdaysByRestaurantRaw,
        periodDurationAgg,
        filterUsageRaw,
        langUsageRaw,
      ] = await Promise.all([
        prisma.session.count({ where: { ...restaurantFilter, startedAt: dateFilter } }),
        prisma.session.groupBy({ by: ["guestId"], where: { ...restaurantFilter, startedAt: dateFilter }, _count: { id: true } }).then(r => r.length),
        prisma.statEvent.count({ where: { ...restaurantFilter, eventType: "BIRTHDAY_SAVED" as any, createdAt: dateFilter } }),
        prisma.session.groupBy({ by: ["restaurantId"], where: { ...restaurantFilter, startedAt: dateFilter }, _count: { guestId: true }, orderBy: { _count: { guestId: "desc" } }, take: 20 }),
        prisma.statEvent.groupBy({ by: ["restaurantId"], where: { ...restaurantFilter, eventType: "BIRTHDAY_SAVED" as any, createdAt: dateFilter }, _count: { id: true }, orderBy: { _count: { id: "desc" } } }),
        prisma.session.aggregate({ where: { ...restaurantFilter, startedAt: dateFilter, durationMs: { gt: 0 } }, _avg: { durationMs: true } }),
        prisma.statEvent.groupBy({ by: ["restaurantId", "query"], where: { ...restaurantFilter, eventType: "FILTER_APPLIED" as any, query: { in: ["popular", "estrella", "veggie", "gluten-free"] }, createdAt: { gte: weekAgo } }, _count: { id: true } }),
        prisma.session.groupBy({ by: ["restaurantId", "cartaLang"], where: { ...restaurantFilter, startedAt: dateFilter, cartaLang: { not: null } }, _count: { id: true } }),
      ]);

      const uniqueGuests = uniqueGuestsCount as number;
      const avgDurationSec = Math.round((periodDurationAgg._avg?.durationMs || 0) / 1000);

      // Resolve restaurant names
      const restIds = [...new Set([
        ...restaurantRankingRaw.map((r: any) => r.restaurantId),
        ...(birthdaysByRestaurantRaw as any[]).map((r: any) => r.restaurantId),
      ])];
      const restRecords = restIds.length ? await prisma.restaurant.findMany({ where: { id: { in: restIds } }, select: { id: true, name: true, ecommerceStoreConfig: true } }) : [];
      const restMap = Object.fromEntries(restRecords.map(r => [r.id, branchFullName(r)]));

      // Filter usage
      const filterUsage: Record<string, number> = { popular: 0, estrella: 0, veggie: 0, "gluten-free": 0 };
      const filterByRestaurantMap: Record<string, { popular: number; estrella: number; veggie: number; "gluten-free": number }> = {};
      for (const row of filterUsageRaw as any[]) {
        const fv = row.query as string | undefined;
        const rid = row.restaurantId as string | undefined;
        if (!fv || !(fv in filterUsage)) continue;
        filterUsage[fv] += row._count.id;
        if (rid) {
          if (!filterByRestaurantMap[rid]) filterByRestaurantMap[rid] = { popular: 0, estrella: 0, veggie: 0, "gluten-free": 0 };
          (filterByRestaurantMap[rid] as any)[fv] += row._count.id;
        }
      }
      // Resolve extra restaurant names needed (filter + lang usage)
      const langRestIds = (langUsageRaw as any[]).map((r: any) => r.restaurantId);
      const filterRestIds = Object.keys(filterByRestaurantMap).filter(id => !restMap[id]);
      const extraIds = [...new Set([...filterRestIds, ...langRestIds.filter((id: string) => !restMap[id])])];
      const extraRests = extraIds.length ? await prisma.restaurant.findMany({ where: { id: { in: extraIds } }, select: { id: true, name: true, ecommerceStoreConfig: true } }) : [];
      for (const r of extraRests) restMap[r.id] = branchFullName(r);

      const filterUsageByRestaurant = Object.entries(filterByRestaurantMap)
        .map(([rid, counts]) => ({ name: restMap[rid] || rid, ...counts, total: counts.popular + counts.estrella + counts.veggie + (counts["gluten-free"] || 0) }))
        .sort((a, b) => b.total - a.total);

      // Build lang usage by restaurant: { name, total, es, en, pt, enPct, ptPct, foreignPct }
      const langByRestMap: Record<string, { es: number; en: number; pt: number; other: number }> = {};
      for (const row of langUsageRaw as any[]) {
        const rid = row.restaurantId as string;
        const lang = (row.cartaLang as string) || "es";
        if (!langByRestMap[rid]) langByRestMap[rid] = { es: 0, en: 0, pt: 0, other: 0 };
        if (lang === "es") langByRestMap[rid].es += row._count.id;
        else if (lang === "en") langByRestMap[rid].en += row._count.id;
        else if (lang === "pt") langByRestMap[rid].pt += row._count.id;
        else langByRestMap[rid].other += row._count.id;
      }
      const langUsageByRestaurant = Object.entries(langByRestMap)
        .map(([rid, counts]) => {
          const total = counts.es + counts.en + counts.pt + counts.other;
          const foreign = counts.en + counts.pt + counts.other;
          return {
            name: restMap[rid] || rid,
            total, es: counts.es, en: counts.en, pt: counts.pt,
            enPct: total > 0 ? Math.round((counts.en / total) * 100) : 0,
            ptPct: total > 0 ? Math.round((counts.pt / total) * 100) : 0,
            foreignPct: total > 0 ? Math.round((foreign / total) * 100) : 0,
          };
        })
        .filter(r => r.total > 0)
        .sort((a, b) => b.foreignPct - a.foreignPct || b.total - a.total);

      return NextResponse.json({
        period, from: rangeFrom.toISOString(), to: rangeTo.toISOString(),
        totalSessions, uniqueGuests, avgDurationSec, birthdaysSaved,
        registeredGuests: 0, conversionRate: 0,
        topDishesViewed: [], viewDistribution: {}, deviceDistribution: {},
        dietDistribution: [], restrictionsList: [],
        genio: { starts: 0, dietMarked: 0, completed: 0, completionRate: 0, dietRate: 0 },
        restaurantRanking: restaurantRankingRaw.map((r: any) => ({ name: restMap[r.restaurantId] || r.restaurantId, uniqueGuests: r._count.guestId })),
        birthdaysByRestaurant: (birthdaysByRestaurantRaw as any[]).map((r: any) => ({ name: restMap[r.restaurantId] || r.restaurantId, count: r._count.id })),
        filterUsage, filterUsageByRestaurant, langUsageByRestaurant,
      });
    }

    // ── Full mode: all queries (for /panel/dashboard) ──
    const [
      // Period-based
      totalSessions,
      uniqueGuestsCount,
      viewDeviceDistRaw,
      birthdaysSaved,
      topDishesViewedPeriod,
      genioStartsPeriod,
      genioStepDietPeriod,
      genioCompletePeriod,
      restaurantRankingRaw,
      genioGuestIdsRaw,
      birthdaysByRestaurantRaw,
      // Panel: today
      todaySessionCount,
      todayUniqueCount,
      todayBirthdays,
      genioToday,
      todayDurationAgg,
      todayWaiterCalls,
      todayWaiterPending,
      // Panel: week
      visitsThisWeek,
      visitsLastWeek,
      weekBirthdays,
      genioUsedThisWeek,
      weekTopDishes,
      weekAvgDuration,
      weekGenioDiet,
      weekGenioComplete,
      weekGenioGuestIdsRaw,
      // Misc
      lastScan,
      activePromos,
      topSearches,
      // Period avg duration
      periodDurationAgg,
      // Filter usage week
      filterUsageRaw,
      // Page hits by page type
      pageHitsTodayRaw,
      pageHitsWeekRaw,
    ] = await Promise.all([
      // ── Period-based (using groupBy/count/aggregate instead of findMany) ──
      prisma.session.count({ where: { ...restaurantFilter, startedAt: dateFilter } }),
      // Unique guests: groupBy guestId then count length (avoids fetching all rows)
      prisma.session.groupBy({
        by: ["guestId"],
        where: { ...restaurantFilter, startedAt: dateFilter },
        _count: { id: true },
      }).then(rows => rows.length),
      // View + device distribution via groupBy (replaces fetching 10k rows)
      prisma.session.groupBy({
        by: ["viewUsed", "deviceType"],
        where: { ...restaurantFilter, startedAt: dateFilter },
        _count: { id: true },
      }),
      prisma.statEvent.count({ where: { ...restaurantFilter, eventType: "BIRTHDAY_SAVED" as any, createdAt: dateFilter } }),
      prisma.statEvent.groupBy({ by: ["dishId"], where: { ...restaurantFilter, eventType: "DISH_VIEW", dishId: { not: null }, createdAt: dateFilter }, _count: { id: true }, orderBy: { _count: { id: "desc" } }, take: 10 }),
      prisma.statEvent.count({ where: { ...restaurantFilter, eventType: "GENIO_START", createdAt: dateFilter } }),
      prisma.statEvent.count({ where: { ...restaurantFilter, eventType: "GENIO_STEP_RESTRICTIONS" as any, createdAt: dateFilter } }),
      prisma.statEvent.count({ where: { ...restaurantFilter, eventType: "GENIO_COMPLETE", createdAt: dateFilter } }),
      // Restaurant ranking: groupBy + count distinct via groupBy (replaces 50k row fetch)
      prisma.session.groupBy({
        by: ["restaurantId"],
        where: { ...restaurantFilter, startedAt: dateFilter },
        _count: { guestId: true },
        orderBy: { _count: { guestId: "desc" } },
        take: 20,
      }),
      // All genio guest IDs in period (complete + restrictions) — single query
      prisma.statEvent.findMany({
        where: { ...restaurantFilter, eventType: { in: ["GENIO_COMPLETE", "GENIO_STEP_RESTRICTIONS"] as any }, createdAt: dateFilter },
        select: { guestId: true, eventType: true },
        take: 5000,
      }),
      prisma.statEvent.groupBy({ by: ["restaurantId"], where: { ...restaurantFilter, eventType: "BIRTHDAY_SAVED" as any, createdAt: dateFilter }, _count: { id: true }, orderBy: { _count: { id: "desc" } } }),

      // ── Panel: today ──
      prisma.session.count({ where: { ...restaurantFilter, startedAt: { gte: todayStart } } }),
      prisma.session.groupBy({ by: ["guestId"], where: { ...restaurantFilter, startedAt: { gte: todayStart } }, _count: { id: true } }).then(r => r.length),
      prisma.statEvent.count({ where: { ...restaurantFilter, eventType: "BIRTHDAY_SAVED" as any, createdAt: { gte: todayStart } } }),
      prisma.statEvent.count({ where: { ...restaurantFilter, eventType: "GENIO_START", createdAt: { gte: todayStart } } }),
      prisma.session.aggregate({ where: { ...restaurantFilter, startedAt: { gte: todayStart }, durationMs: { gt: 0 } }, _avg: { durationMs: true } }),
      prisma.waiterCall.count({ where: { ...restaurantFilter, calledAt: { gte: todayStart }, answeredAt: { not: null } } }),
      prisma.waiterCall.count({ where: { ...restaurantFilter, calledAt: { gte: todayStart }, answeredAt: null } }),

      // ── Panel: week ──
      prisma.statEvent.count({ where: { ...restaurantFilter, eventType: "SESSION_START", createdAt: { gte: weekAgo } } }),
      prisma.statEvent.count({ where: { ...restaurantFilter, eventType: "SESSION_START", createdAt: { gte: twoWeeksAgo, lt: weekAgo } } }),
      prisma.statEvent.count({ where: { ...restaurantFilter, eventType: "BIRTHDAY_SAVED" as any, createdAt: { gte: weekAgo } } }),
      prisma.statEvent.count({ where: { ...restaurantFilter, eventType: "GENIO_START", createdAt: { gte: weekAgo } } }),
      prisma.statEvent.groupBy({ by: ["dishId"], where: { ...restaurantFilter, eventType: "DISH_VIEW", dishId: { not: null }, createdAt: { gte: weekAgo } }, _count: { id: true }, orderBy: { _count: { id: "desc" } }, take: 5 }),
      prisma.session.aggregate({ where: { ...restaurantFilter, startedAt: { gte: weekAgo }, durationMs: { gt: 0 } }, _avg: { durationMs: true } }),
      prisma.statEvent.count({ where: { ...restaurantFilter, eventType: "GENIO_STEP_RESTRICTIONS" as any, createdAt: { gte: weekAgo } } }),
      prisma.statEvent.count({ where: { ...restaurantFilter, eventType: "GENIO_COMPLETE", createdAt: { gte: weekAgo } } }),
      prisma.statEvent.findMany({ where: { ...restaurantFilter, eventType: { in: ["GENIO_COMPLETE"] as any }, createdAt: { gte: weekAgo } }, select: { guestId: true }, take: 2000 }),

      // ── Misc ──
      prisma.session.findFirst({ where: restaurantFilter, orderBy: { startedAt: "desc" }, select: { startedAt: true } }),
      prisma.promotion.count({ where: { ...restaurantFilter, status: "ACTIVE" } }),
      prisma.statEvent.groupBy({ by: ["query"], where: { ...restaurantFilter, eventType: "SEARCH_PERFORMED" as any, query: { not: null }, createdAt: { gte: weekAgo } }, _count: { id: true }, orderBy: { _count: { id: "desc" } }, take: 5 }),
      // Period avg duration (via aggregate, not fetching 10k rows)
      prisma.session.aggregate({ where: { ...restaurantFilter, startedAt: dateFilter, durationMs: { gt: 0 } }, _avg: { durationMs: true } }),
      // Filter usage this week (popular, estrella/recomendados, veggie) — grouped by restaurantId + filter
      prisma.statEvent.groupBy({ by: ["restaurantId", "query"], where: { ...restaurantFilter, eventType: "FILTER_APPLIED" as any, query: { in: ["popular", "estrella", "veggie", "gluten-free"] }, createdAt: { gte: weekAgo } }, _count: { id: true } }),
      // Page hits today (landing / pedir / fidelidad / resena)
      prisma.pageHit.groupBy({ by: ["page"], where: { ...restaurantFilter, createdAt: { gte: todayStart } }, _count: { id: true } }),
      // Page hits this week
      prisma.pageHit.groupBy({ by: ["page"], where: { ...restaurantFilter, createdAt: { gte: weekAgo } }, _count: { id: true } }),
    ]);

    // ── Loyalty (programa de fidelidad) esta semana ──
    const [loyaltyActiveCount, weekNewMembers, weekStampsAgg] = await Promise.all([
      prisma.loyaltyProgram.count({ where: { ...restaurantFilter, active: true } }),
      prisma.loyaltyMember.count({ where: { ...restaurantFilter, revoked: false, enrolledAt: { gte: weekAgo } } }),
      prisma.loyaltyTransaction.aggregate({ where: { type: "STAMP_ADD", createdAt: { gte: weekAgo }, member: { ...restaurantFilter } }, _sum: { amount: true } }),
    ]);
    const loyaltyActive = loyaltyActiveCount > 0;
    const weekStamps = weekStampsAgg._sum.amount || 0;

    const uniqueGuests = uniqueGuestsCount as number;

    // Build view + device distributions from groupBy (no 10k row fetch needed)
    const viewDist: Record<string, number> = {};
    const deviceDist: Record<string, number> = {};
    for (const row of viewDeviceDistRaw) {
      if (row.viewUsed) viewDist[row.viewUsed] = (viewDist[row.viewUsed] || 0) + row._count.id;
      if (row.deviceType) deviceDist[row.deviceType] = (deviceDist[row.deviceType] || 0) + row._count.id;
    }

    // Collect all dish IDs for name resolution (period + week in one batch)
    const allDishIds = [...new Set([
      ...topDishesViewedPeriod.filter(d => d.dishId).map(d => d.dishId!),
      ...weekTopDishes.filter((d: any) => d.dishId).map((d: any) => d.dishId!),
    ])];

    // Collect all restaurant IDs for name resolution
    const restIds = [...new Set([
      ...restaurantRankingRaw.map((r: any) => r.restaurantId),
      ...(birthdaysByRestaurantRaw as any[]).map((r: any) => r.restaurantId),
    ])];

    // Collect all genio guest IDs (period + week combined)
    const periodCompleteGuestIds = new Set<string>();
    const periodRestrictionGuestIds = new Set<string>();
    for (const e of genioGuestIdsRaw as any[]) {
      if (!e.guestId) continue;
      if (e.eventType === "GENIO_COMPLETE") periodCompleteGuestIds.add(e.guestId);
      if (e.eventType === "GENIO_STEP_RESTRICTIONS") periodRestrictionGuestIds.add(e.guestId);
    }
    const weekGenioGuestIds = [...new Set((weekGenioGuestIdsRaw as any[]).filter(e => e.guestId).map(e => e.guestId))];
    const allGenioGuestIds = [...new Set([...periodCompleteGuestIds, ...periodRestrictionGuestIds, ...weekGenioGuestIds])];

    // ── Second parallel batch: resolve names (dish, restaurant, guest profiles) ──
    const [dishRecords, restRecords, guestProfiles] = await Promise.all([
      allDishIds.length
        ? prisma.dish.findMany({ where: { id: { in: allDishIds } }, select: { id: true, name: true, photos: true } })
        : [],
      restIds.length
        ? prisma.restaurant.findMany({ where: { id: { in: restIds } }, select: { id: true, name: true, ecommerceStoreConfig: true } })
        : [],
      allGenioGuestIds.length
        ? prisma.guestProfile.findMany({ where: { id: { in: allGenioGuestIds } }, select: { id: true, preferences: true } })
        : [],
    ]);

    const dishMap = Object.fromEntries(dishRecords.map(d => [d.id, d]));
    const restMap = Object.fromEntries(restRecords.map(r => [r.id, branchFullName(r)]));
    const guestMap = Object.fromEntries(guestProfiles.map(g => [g.id, g.preferences]));

    // Period diet/restrictions distribution
    const dietCounts: Record<string, number> = {};
    const restrictionCounts: Record<string, number> = {};
    for (const gid of [...periodCompleteGuestIds, ...periodRestrictionGuestIds]) {
      const prefs = guestMap[gid] as any;
      if (!prefs) continue;
      if (prefs.dietType) dietCounts[prefs.dietType] = (dietCounts[prefs.dietType] || 0) + 1;
      if (Array.isArray(prefs.restrictions)) {
        for (const r of prefs.restrictions) {
          if (r && r !== "ninguna") restrictionCounts[r] = (restrictionCounts[r] || 0) + 1;
        }
      }
    }
    const dietDistribution = Object.entries(dietCounts).sort((a, b) => b[1] - a[1]).map(([type, count]) => ({ type, count }));
    const restrictionsList = Object.entries(restrictionCounts).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));

    // Week diet/restrictions distribution (reuses same guestMap)
    const wDietCounts: Record<string, number> = {};
    const wResCounts: Record<string, number> = {};
    for (const gid of weekGenioGuestIds) {
      const prefs = guestMap[gid] as any;
      if (!prefs) continue;
      if (prefs.dietType) wDietCounts[prefs.dietType] = (wDietCounts[prefs.dietType] || 0) + 1;
      if (Array.isArray(prefs.restrictions)) {
        for (const r of prefs.restrictions) {
          if (r && r !== "ninguna") wResCounts[r] = (wResCounts[r] || 0) + 1;
        }
      }
    }
    const weekDietDistribution = Object.entries(wDietCounts).sort((a, b) => b[1] - a[1]).map(([type, count]) => ({ type, count }));
    const weekRestrictionsList = Object.entries(wResCounts).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));

    // Star dish (week)
    const starDishId = weekTopDishes[0]?.dishId;
    const starDish = starDishId && dishMap[starDishId]
      ? { name: dishMap[starDishId].name, count: (weekTopDishes[0] as any)._count.id, photo: dishMap[starDishId].photos?.[0] || null }
      : null;

    const avgDurationSec = Math.round((periodDurationAgg._avg?.durationMs || 0) / 1000);

    // Aggregate filter clicks by restaurant + query field (popular | estrella | veggie)
    const filterUsage: Record<string, number> = { popular: 0, estrella: 0, veggie: 0, "gluten-free": 0 };
    const filterByRestaurantMap: Record<string, { popular: number; estrella: number; veggie: number; "gluten-free": number }> = {};
    for (const row of filterUsageRaw as any[]) {
      const fv = row.query as string | undefined;
      const rid = row.restaurantId as string | undefined;
      if (!fv || !(fv in filterUsage)) continue;
      filterUsage[fv] += row._count.id;
      if (rid) {
        if (!filterByRestaurantMap[rid]) filterByRestaurantMap[rid] = { popular: 0, estrella: 0, veggie: 0, "gluten-free": 0 };
        (filterByRestaurantMap[rid] as any)[fv] += row._count.id;
      }
    }
    // Collect restaurant IDs from filter usage that may not be in restMap yet
    const filterRestIds = Object.keys(filterByRestaurantMap).filter(id => !restMap[id]);
    const extraRests = filterRestIds.length
      ? await prisma.restaurant.findMany({ where: { id: { in: filterRestIds } }, select: { id: true, name: true, ecommerceStoreConfig: true } })
      : [];
    for (const r of extraRests) restMap[r.id] = branchFullName(r);
    const filterUsageByRestaurant = Object.entries(filterByRestaurantMap)
      .map(([rid, counts]) => ({ name: restMap[rid] || rid, ...counts, total: counts.popular + counts.estrella + counts.veggie + (counts["gluten-free"] || 0) }))
      .sort((a, b) => b.total - a.total);
    const weekAvgDurationSec = Math.round((weekAvgDuration._avg?.durationMs || 0) / 1000);

    // Page hits by type
    const toHitMap = (rows: { page: string; _count: { id: number } }[]) => {
      const m: Record<string, number> = { landing: 0, pedir: 0, fidelidad: 0, resena: 0, ecommerce: 0 };
      for (const r of rows) if (r.page in m) m[r.page] = r._count.id;
      return m;
    };
    const pageHitsToday = toHitMap(pageHitsTodayRaw as any[]);
    const pageHitsWeek = toHitMap(pageHitsWeekRaw as any[]);

    return NextResponse.json({
      // ── Period-based data ──
      period,
      from: rangeFrom.toISOString(),
      to: rangeTo.toISOString(),
      totalSessions,
      uniqueGuests,
      avgDurationSec,
      birthdaysSaved,
      topDishesViewed: topDishesViewedPeriod.map(d => ({
        name: dishMap[d.dishId!]?.name || d.dishId,
        photo: dishMap[d.dishId!]?.photos?.[0] || null,
        count: d._count.id,
      })),
      viewDistribution: viewDist,
      deviceDistribution: deviceDist,
      dietDistribution,
      restrictionsList,
      genio: {
        starts: genioStartsPeriod,
        dietMarked: genioStepDietPeriod,
        completed: genioCompletePeriod,
        completionRate: genioStartsPeriod > 0 ? Math.round((genioCompletePeriod / genioStartsPeriod) * 100) : 0,
        dietRate: genioStartsPeriod > 0 ? Math.round((genioStepDietPeriod / genioStartsPeriod) * 100) : 0,
      },
      restaurantRanking: restaurantRankingRaw.map((r: any) => ({
        name: restMap[r.restaurantId] || r.restaurantId,
        uniqueGuests: r._count.guestId,
      })),
      birthdaysByRestaurant: (birthdaysByRestaurantRaw as any[]).map((r: any) => ({
        name: restMap[r.restaurantId] || r.restaurantId,
        count: r._count.id,
      })),

      // ── Panel compat fields ──
      todayScans: todaySessionCount,
      todayUniqueVisitors: todayUniqueCount,
      todayBirthdays,
      genioToday,
      todayAvgDuration: Math.round((todayDurationAgg._avg?.durationMs || 0) / 1000),
      todayWaiterCalls,
      todayWaiterPending,
      visitsThisWeek,
      visitsLastWeek,
      visitsDelta: visitsLastWeek > 0 ? Math.round(((visitsThisWeek - visitsLastWeek) / visitsLastWeek) * 100) : null,
      weekBirthdays,
      genioUsedThisWeek,
      weekGenio: {
        starts: genioUsedThisWeek,
        dietMarked: weekGenioDiet as number,
        completed: weekGenioComplete as number,
        completionRate: genioUsedThisWeek > 0 ? Math.round(((weekGenioComplete as number) / genioUsedThisWeek) * 100) : 0,
        dietRate: genioUsedThisWeek > 0 ? Math.round(((weekGenioDiet as number) / genioUsedThisWeek) * 100) : 0,
      },
      weekDietDistribution,
      weekRestrictionsList,
      avgSessionDuration: weekAvgDurationSec,
      starDish,
      lastScanAt: lastScan?.startedAt || null,
      activePromos,
      topSearches: (topSearches as any[]).map((s: any) => ({ name: s.query || "—", count: s._count.id })),
      totalGuests: uniqueGuests,
      registeredGuests: 0,
      conversionRate: 0,
      filterUsage,
      filterUsageByRestaurant,
      // Visitas por sección (hoy y semana)
      pageHitsToday: { ...pageHitsToday, carta: todaySessionCount },
      pageHitsWeek: { ...pageHitsWeek, carta: visitsThisWeek },
      // Loyalty esta semana (solo si el programa está activo)
      loyaltyActive,
      weekNewMembers,
      weekStamps,
    });
  } catch (e: any) {
    if (e.status === 400 || e.status === 403) return authErrorResponse(e);
    console.error("Dashboard error:", e);
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}

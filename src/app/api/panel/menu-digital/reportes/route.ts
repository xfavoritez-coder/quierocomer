import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/adminAuth";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { chileDayRangeUtc, fmtChile } from "@/lib/driver/serialize";
import { chileHourOf } from "@/lib/toteat/timezone";
import {
  getVisitorMetrics, getClientesAnalytics, getGenioImpact, getTopCategoriesByDwell, getPopularByTimeOfDay, getMenuHealth,
} from "@/lib/admin/analyticsQueries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Menú digital › Reportes (diseño nuevo). Toma lo del Analytics antiguo (/api/admin/analytics) y lo junta por
// pestaña, con el período en hora de Chile y comparación. SOLO LECTURA: no escribe nada en ninguna tabla.
// GET /api/panel/menu-digital/reportes?restaurantId=X&que=resumen|platos|visitas|visitantes|genio|busquedas|garzon
//     &from=YYYY-MM-DD&to=YYYY-MM-DD[&cfrom=&cto=]

const YMD = /^\d{4}-\d{2}-\d{2}$/;
type Rango = { start: Date; end: Date; from: string; to: string };
const ymdCL = (d: Date) => (fmtChile(d) || "").slice(0, 10);
const diasDe = (from: string, to: string) => {
  const out: string[] = []; const d = new Date(from + "T12:00:00Z"); const fin = new Date(to + "T12:00:00Z");
  while (d <= fin && out.length < 400) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
};
type Visto = { dishId?: string; detailMs?: number };
const abiertos = (dv: unknown) => (Array.isArray(dv) ? (dv as Visto[]).filter((d) => d?.dishId && (d.detailMs || 0) > 0) : []);

/** Visitas por día (o por hora si el período es un solo día): visitas y visitantes distintos. */
async function serie(restaurantId: string, r: Rango) {
  const ses = await prisma.session.findMany({ where: { restaurantId, startedAt: { gte: r.start, lte: r.end } }, select: { startedAt: true, guestId: true }, take: 30000 });
  const unDia = r.from === r.to;
  const keys = unDia ? Array.from({ length: 24 }, (_, h) => String(h)) : diasDe(r.from, r.to);
  const m = new Map(keys.map((k) => [k, { visitas: 0, g: new Set<string>() }]));
  const horas = Array.from({ length: 24 }, () => 0);
  for (const s of ses) {
    const h = chileHourOf(s.startedAt); horas[h]++;
    const x = m.get(unDia ? String(h) : ymdCL(s.startedAt)); if (!x) continue;
    x.visitas++; x.g.add(s.guestId);
  }
  return { puntos: keys.map((k) => ({ k, visitas: m.get(k)!.visitas, visitantes: m.get(k)!.g.size })), horas };
}

async function resumen(restaurantId: string, r: Rango, c: Rango | null) {
  const where = { restaurantId, startedAt: { gte: r.start, lte: r.end } };
  const [m, mc, s, sc, conCuenta, llamadas, ses] = await Promise.all([
    getVisitorMetrics(restaurantId, r.start, r.end),
    c ? getVisitorMetrics(restaurantId, c.start, c.end) : Promise.resolve(null),
    serie(restaurantId, r),
    c ? serie(restaurantId, c) : Promise.resolve(null),
    prisma.session.count({ where: { ...where, tickets: { some: {} } } }),
    prisma.waiterCall.count({ where: { restaurantId, calledAt: { gte: r.start, lte: r.end } } }),
    prisma.session.findMany({ where, select: { dishesViewed: true }, take: 20000 }),
  ]);
  const por = new Map<string, number>();
  for (const x of ses) for (const id of new Set(abiertos(x.dishesViewed).map((d) => d.dishId as string))) por.set(id, (por.get(id) || 0) + 1);
  const topIds = [...por.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const dishes = topIds.length ? await prisma.dish.findMany({ where: { id: { in: topIds.map((t) => t[0]) } }, select: { id: true, name: true } }) : [];
  const nombre = new Map(dishes.map((d) => [d.id, d.name]));
  const k = (x: typeof m) => ({
    visitantes: x.totalVisitors, visitas: x.totalSessions, duracionMs: x.avgDurationMs, platosPorVisita: x.avgDishesViewed,
    volvieron: x.returningVisitors, registrados: x.convertedCount, cumpleanos: x.birthdaysSaved, miraron: x.engagedVisitors, genio: x.genioUsers,
  });
  return {
    actual: { ...k(m), conCuenta, llamadas }, comparar: mc ? k(mc) : null,
    serie: s.puntos, serieComparar: sc?.puntos || null, horas: s.horas,
    top: topIds.filter(([id]) => nombre.has(id)).map(([id, n]) => ({ name: nombre.get(id) as string, visitas: n })),
  };
}

async function platos(restaurantId: string, r: Rango) {
  const [ses, categorias, porHorario, salud] = await Promise.all([
    prisma.session.findMany({ where: { restaurantId, startedAt: { gte: r.start, lte: r.end } }, select: { dishesViewed: true }, take: 20000 }),
    getTopCategoriesByDwell(restaurantId, r.start, r.end),
    getPopularByTimeOfDay(restaurantId, r.start, r.end),
    getMenuHealth(restaurantId),
  ]);
  const st = new Map<string, { opens: number; ms: number; ses: number }>();
  for (const s of ses) {
    const vistos = new Set<string>();
    for (const d of abiertos(s.dishesViewed)) {
      const id = d.dishId as string; const x = st.get(id) || { opens: 0, ms: 0, ses: 0 };
      x.opens++; x.ms += d.detailMs || 0; if (!vistos.has(id)) { x.ses++; vistos.add(id); }
      st.set(id, x);
    }
  }
  const hace7 = new Date(Date.now() - 7 * 864e5);
  const dishes = await prisma.dish.findMany({
    where: { restaurantId, OR: [{ isActive: true, deletedAt: null }, { id: { in: [...st.keys()] } }] },
    select: { id: true, name: true, photos: true, isActive: true, createdAt: true, category: { select: { name: true } } },
  });
  const total = ses.length;
  const filas = dishes.map((d) => {
    const x = st.get(d.id);
    return {
      id: d.id, name: d.name, categoria: d.category?.name || null, foto: d.photos?.[0] || null, activo: d.isActive, nuevo: d.createdAt > hace7,
      aperturas: x?.opens || 0, visitas: x?.ses || 0, pct: total ? Math.round(((x?.ses || 0) / total) * 1000) / 10 : 0,
      promMs: x && x.opens ? Math.round(x.ms / x.opens) : null,
    };
  });
  return { visitas: total, filas, categorias, porHorario, salud };
}

async function visitantes(restaurantId: string, r: Rango) {
  const [m, cl] = await Promise.all([getVisitorMetrics(restaurantId, r.start, r.end), getClientesAnalytics(restaurantId, r.start, r.end)]);
  return {
    visitantes: m.totalVisitors, visitas: m.totalSessions, volvieron: m.returningVisitors, registrados: m.convertedCount,
    cumpleanos: m.birthdaysSaved, miraron: m.engagedVisitors, visitasPorPersona: m.avgVisitsPerGuest,
    momentos: cl.timeOfDay, llegada: cl.acquisition, dietas: cl.dietProfile, idiomas: cl.languages,
  };
}

async function genio(restaurantId: string, r: Rango) {
  const range = { restaurantId, createdAt: { gte: r.start, lte: r.end } };
  const [g, mostradas, tocadas, favoritos] = await Promise.all([
    getGenioImpact(restaurantId, r.start, r.end),
    prisma.statEvent.count({ where: { ...range, eventType: "RECOMMENDATION_SHOWN" } }),
    prisma.statEvent.count({ where: { ...range, eventType: "RECOMMENDATION_TAPPED" } }),
    prisma.dishFavorite.count({ where: { restaurantId, createdAt: { gte: r.start, lte: r.end } } }).catch(() => 0),
  ]);
  return { ...g, recomendaciones: { mostradas, tocadas }, favoritos };
}

async function busquedas(restaurantId: string, r: Rango) {
  const ev = await prisma.statEvent.findMany({
    where: { restaurantId, eventType: "SEARCH_PERFORMED", createdAt: { gte: r.start, lte: r.end }, query: { not: null } },
    select: { query: true, guestId: true, createdAt: true, resultsCount: true, metadata: true }, take: 10000,
  });
  const m = new Map<string, { veces: number; sinResultado: number; personas: Set<string>; ultima: Date }>();
  let total = 0, vacias = 0;
  for (const e of ev) {
    if ((e.metadata as { context?: string } | null)?.context === "dislike_search") continue;
    const q = (e.query || "").toLowerCase().trim(); if (q.length < 2) continue;
    const x = m.get(q) || { veces: 0, sinResultado: 0, personas: new Set<string>(), ultima: new Date(0) };
    x.veces++; total++;
    if (e.resultsCount === 0) { x.sinResultado++; vacias++; }
    if (e.guestId) x.personas.add(e.guestId);
    if (e.createdAt > x.ultima) x.ultima = e.createdAt;
    m.set(q, x);
  }
  const filas = [...m.entries()].map(([query, x]) => ({ query, veces: x.veces, sinResultado: x.sinResultado, personas: x.personas.size, ultima: fmtChile(x.ultima) }))
    .sort((a, b) => b.veces - a.veces).slice(0, 300);
  return { total, sinResultado: vacias, distintas: m.size, filas };
}

async function garzon(restaurantId: string, r: Rango) {
  const calls = await prisma.waiterCall.findMany({
    where: { restaurantId, calledAt: { gte: r.start, lte: r.end } }, orderBy: { calledAt: "desc" }, take: 10000,
    select: { id: true, tableName: true, calledAt: true, answeredAt: true },
  });
  const seg = (c: { calledAt: Date; answeredAt: Date | null }) => (c.answeredAt ? Math.max(0, Math.round((c.answeredAt.getTime() - c.calledAt.getTime()) / 1000)) : null);
  const atendidas = calls.filter((c) => c.answeredAt);
  const prom = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  const unDia = r.from === r.to;
  const keys = unDia ? Array.from({ length: 24 }, (_, h) => String(h)) : diasDe(r.from, r.to);
  const porK = new Map(keys.map((k) => [k, { n: 0, sin: 0 }]));
  const horas = Array.from({ length: 24 }, () => 0);
  const mesas = new Map<string, { n: number; sin: number; t: number[] }>();
  for (const c of calls) {
    const h = chileHourOf(c.calledAt); horas[h]++;
    const x = porK.get(unDia ? String(h) : ymdCL(c.calledAt)); if (x) { x.n++; if (!c.answeredAt) x.sin++; }
    const nm = c.tableName || "Sin mesa"; const y = mesas.get(nm) || { n: 0, sin: 0, t: [] };
    y.n++; const s = seg(c); if (s == null) y.sin++; else y.t.push(s); mesas.set(nm, y);
  }
  return {
    total: calls.length, atendidas: atendidas.length, promSeg: prom(atendidas.map((c) => seg(c) as number)),
    serie: keys.map((k) => ({ k, n: porK.get(k)!.n, sin: porK.get(k)!.sin })), horas,
    mesas: [...mesas.entries()].map(([mesa, x]) => ({ mesa, llamadas: x.n, sinAtender: x.sin, promSeg: prom(x.t) })).sort((a, b) => b.llamadas - a.llamadas),
    recientes: calls.slice(0, 30).map((c) => ({ id: c.id, mesa: c.tableName, hora: fmtChile(c.calledAt), seg: seg(c) })),
  };
}

/** Visitas una por una (lo de «Sesiones» del Analytics antiguo), 40 por página, con nombres de platos. */
async function visitas(restaurantId: string, r: Rango, pagina: number, soloActivas: boolean, guestId: string | null) {
  const POR = 40;
  const where = {
    restaurantId,
    ...(guestId ? { guestId } : { startedAt: { gte: r.start, lte: r.end } }),
    ...(soloActivas ? { durationMs: { gt: 3000 } } : {}),
  };
  const [total, ses] = await Promise.all([
    prisma.session.count({ where }),
    prisma.session.findMany({
      where, orderBy: { startedAt: "desc" }, take: POR, skip: (pagina - 1) * POR,
      select: {
        id: true, guestId: true, startedAt: true, durationMs: true, viewUsed: true, deviceType: true, dishesViewed: true, categoriesViewed: true,
        language: true, cartaLang: true, isBot: true, isQrScan: true, tableId: true, qrUser: { select: { name: true } },
      },
    }),
  ]);
  const ids = ses.map((s) => s.id);
  const guests = [...new Set(ses.map((s) => s.guestId))];
  const [eventos, llamadas, dias] = await Promise.all([
    ids.length ? prisma.statEvent.findMany({ where: { dbSessionId: { in: ids }, eventType: { in: ["GENIO_START", "GENIO_COMPLETE", "BIRTHDAY_SAVED", "SEARCH_PERFORMED"] } }, select: { dbSessionId: true, eventType: true, query: true } }) : [],
    ids.length ? prisma.waiterCall.findMany({ where: { sessionId: { in: ids } }, select: { sessionId: true, calledAt: true, answeredAt: true, tableName: true } }) : [],
    guests.length ? prisma.$queryRaw<{ guestId: string; days: number }[]>`
      SELECT "guestId", COUNT(DISTINCT DATE("startedAt"))::int AS days FROM "Session"
      WHERE "guestId" = ANY(${guests}) AND "restaurantId" = ${restaurantId} GROUP BY "guestId"` : [],
  ]);
  const dishIds = new Set<string>();
  for (const s of ses) for (const d of abiertos(s.dishesViewed)) dishIds.add(d.dishId as string);
  const dishes = dishIds.size ? await prisma.dish.findMany({ where: { id: { in: [...dishIds] } }, select: { id: true, name: true } }) : [];
  const nombre = new Map(dishes.map((d) => [d.id, d.name]));
  const tIds = [...new Set(ses.map((s) => s.tableId).filter(Boolean) as string[])];
  const mesas = new Map((tIds.length ? await prisma.restaurantTable.findMany({ where: { id: { in: tIds } }, select: { id: true, name: true } }) : []).map((t) => [t.id, t.name]));
  const diasDeG = new Map((dias as { guestId: string; days: number }[]).map((x) => [x.guestId, x.days]));
  const filas = ses.map((s) => {
    const ev = eventos.filter((e) => e.dbSessionId === s.id);
    const ll = llamadas.filter((w) => w.sessionId === s.id);
    const pl = abiertos(s.dishesViewed).map((d) => ({ name: nombre.get(d.dishId as string) || "Plato borrado", ms: d.detailMs || 0 }));
    const cats = Array.isArray(s.categoriesViewed) ? (s.categoriesViewed as { name?: string; dwellMs?: number }[]).filter((c) => c?.name).map((c) => ({ name: c.name as string, ms: c.dwellMs || 0 })) : [];
    return {
      id: s.id, guestId: s.guestId, nombre: s.qrUser?.name || null, anon: s.guestId.slice(0, 6).toUpperCase(), hora: fmtChile(s.startedAt),
      duracionMs: s.durationMs, vista: s.viewUsed, dispositivo: s.deviceType, idioma: s.cartaLang || (s.language ? s.language.split(/[-_]/)[0] : null),
      qr: s.isQrScan, mesa: (s.tableId && mesas.get(s.tableId)) || null, diasQueVino: diasDeG.get(s.guestId) || 1,
      sospechosa: s.isBot || (s.durationMs != null && s.durationMs < 2000 && pl.length === 0),
      platos: pl, categorias: cats,
      genio: ev.some((e) => e.eventType === "GENIO_COMPLETE") ? "completo" : ev.some((e) => e.eventType === "GENIO_START") ? "abrio" : null,
      cumpleanos: ev.some((e) => e.eventType === "BIRTHDAY_SAVED"),
      busquedas: ev.filter((e) => e.eventType === "SEARCH_PERFORMED" && e.query).map((e) => e.query as string),
      llamadas: ll.map((w) => ({ mesa: w.tableName, hora: fmtChile(w.calledAt), seg: w.answeredAt ? Math.max(0, Math.round((w.answeredAt.getTime() - w.calledAt.getTime()) / 1000)) : null })),
    };
  });
  return { total, pagina, paginas: Math.max(1, Math.ceil(total / POR)), filas };
}

// Versión liviana para Inicio › «Tu carta digital» (?ligero=1, dic 2026): solo lo que muestra ese bloque
// (visitas, visitantes, platos por visita, volvieron, llamadas al garzón, visitas por día/hora y los platos
// más vistos), en 4 consultas por período en vez de ~20. Mismas reglas que el reporte completo:
// «volvieron» = visitantes del período con alguna visita anterior al período; un plato cuenta como visto
// si lo abrieron (detailMs > 0), una vez por visita. Se guarda 60 s por sucursal y período.
type K = { visitantes: number; visitas: number; platosPorVisita: number; volvieron: number };
async function kpisLigero(rid: string, r: Rango): Promise<K> {
  const [x] = await prisma.$queryRaw<{ visitas: bigint; visitantes: bigint; platos: number | null; volvieron: bigint }[]>`
    SELECT count(*)::bigint AS visitas, count(DISTINCT s."guestId")::bigint AS visitantes,
      avg(CASE WHEN jsonb_typeof(s."dishesViewed") = 'array' THEN jsonb_array_length(s."dishesViewed") ELSE 0 END)::float8 AS platos,
      (SELECT count(DISTINCT v."guestId") FROM "Session" v
        WHERE v."restaurantId" = ${rid} AND v."startedAt" >= ${r.start} AND v."startedAt" <= ${r.end}
          AND EXISTS (SELECT 1 FROM "Session" p WHERE p."guestId" = v."guestId" AND p."restaurantId" = ${rid} AND p."startedAt" < ${r.start}))::bigint AS volvieron
    FROM "Session" s WHERE s."restaurantId" = ${rid} AND s."startedAt" >= ${r.start} AND s."startedAt" <= ${r.end}`;
  return { visitas: Number(x?.visitas || 0), visitantes: Number(x?.visitantes || 0), volvieron: Number(x?.volvieron || 0), platosPorVisita: Math.round((x?.platos || 0) * 10) / 10 };
}
const CACHE_LIG = new Map<string, { t: number; d: unknown }>();
async function resumenLigero(rid: string, r: Rango, c: Rango | null) {
  const key = `${rid}|${r.start.toISOString()}|${r.end.toISOString()}|${c?.start.toISOString() || ""}`;
  const hit = CACHE_LIG.get(key);
  if (hit && Date.now() - hit.t < 60_000) return hit.d;
  const unDia = r.from === r.to;
  const [a, b, llamadas, filas, top] = await Promise.all([
    kpisLigero(rid, r),
    c ? kpisLigero(rid, c) : Promise.resolve(null),
    prisma.waiterCall.count({ where: { restaurantId: rid, calledAt: { gte: r.start, lte: r.end } } }),
    prisma.$queryRaw<{ k: string; visitas: number }[]>`
      SELECT CASE WHEN ${unDia} THEN extract(hour FROM (s."startedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Santiago')::int::text
        ELSE to_char((s."startedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Santiago', 'YYYY-MM-DD') END AS k, count(*)::int AS visitas
      FROM "Session" s WHERE s."restaurantId" = ${rid} AND s."startedAt" >= ${r.start} AND s."startedAt" <= ${r.end} GROUP BY 1`,
    prisma.$queryRaw<{ id: string; n: number }[]>`
      SELECT e->>'dishId' AS id, count(DISTINCT s.id)::int AS n
      FROM "Session" s CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s."dishesViewed") = 'array' THEN s."dishesViewed" ELSE '[]'::jsonb END) e
      WHERE s."restaurantId" = ${rid} AND s."startedAt" >= ${r.start} AND s."startedAt" <= ${r.end}
        AND e->>'dishId' IS NOT NULL AND jsonb_typeof(e->'detailMs') = 'number' AND (e->>'detailMs')::numeric > 0
      GROUP BY 1 ORDER BY 2 DESC LIMIT 6`,
  ]);
  const keys = unDia ? Array.from({ length: 24 }, (_, h) => String(h)) : diasDe(r.from, r.to);
  const por = new Map(filas.map((f) => [f.k, f.visitas]));
  const dishes = top.length ? await prisma.dish.findMany({ where: { id: { in: top.map((t) => t.id) } }, select: { id: true, name: true } }) : [];
  const nombre = new Map(dishes.map((d) => [d.id, d.name]));
  const d = {
    actual: { ...a, llamadas }, comparar: b,
    serie: keys.map((k) => ({ k, visitas: por.get(k) || 0 })),
    top: top.filter((t) => nombre.has(t.id)).map((t) => ({ name: nombre.get(t.id) as string, visitas: t.n })),
  };
  if (CACHE_LIG.size > 500) CACHE_LIG.clear();
  CACHE_LIG.set(key, { t: Date.now(), d });
  return d;
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const restaurantId = sp.get("restaurantId") || "";
  const que = sp.get("que") || "";
  const from = sp.get("from") || "", to = sp.get("to") || "";
  const cfrom = sp.get("cfrom") || "", cto = sp.get("cto") || "";
  if (!restaurantId || !YMD.test(from) || !YMD.test(to) || from > to) return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 });
  if (!isSuperAdmin(req) && !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const r: Rango = { start: chileDayRangeUtc(from).start, end: chileDayRangeUtc(to).end, from, to };
  const c: Rango | null = YMD.test(cfrom) && YMD.test(cto) && cfrom <= cto ? { start: chileDayRangeUtc(cfrom).start, end: chileDayRangeUtc(cto).end, from: cfrom, to: cto } : null;
  try {
    if (que === "resumen" && sp.get("ligero") === "1") return NextResponse.json(await resumenLigero(restaurantId, r, c));
    if (que === "resumen") return NextResponse.json(await resumen(restaurantId, r, c));
    if (que === "platos") return NextResponse.json(await platos(restaurantId, r));
    if (que === "visitantes") return NextResponse.json(await visitantes(restaurantId, r));
    if (que === "genio") return NextResponse.json(await genio(restaurantId, r));
    if (que === "busquedas") return NextResponse.json(await busquedas(restaurantId, r));
    if (que === "garzon") return NextResponse.json(await garzon(restaurantId, r));
    if (que === "visitas") {
      const pagina = Math.max(1, Math.min(500, parseInt(sp.get("pagina") || "1", 10) || 1));
      return NextResponse.json(await visitas(restaurantId, r, pagina, sp.get("solo") === "1", sp.get("visitante")));
    }
    return NextResponse.json({ error: "Falta «que»" }, { status: 400 });
  } catch (e) {
    console.error("[menu-digital/reportes]", e);
    return NextResponse.json({ error: "No se pudo armar el reporte" }, { status: 500 });
  }
}

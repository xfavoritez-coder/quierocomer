import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { phoneKey } from "@/lib/ecommerce/phoneCL";
import { chileDayRangeUtc } from "@/lib/driver/serialize";
import { cargarVentas } from "../ventas";
import { idsDe, puedeTodas } from "../sucursales";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** Menú digital: escaneos, cuántos abrieron un plato, cuántos terminaron en una cuenta cobrada (boleta ligada a la
 *  visita), llamadas al garzón, platos más abiertos y búsquedas sin resultado. */
async function menu(ids: string[], start: Date, end: Date) {
  const restaurantId = ids.length === 1 ? ids[0] : { in: ids };
  const where = { restaurantId, isBot: false, startedAt: { gte: start, lte: end } };
  const [visitas, sesiones, conCuenta, llamadas, busquedas] = await Promise.all([
    prisma.session.count({ where }),
    prisma.session.findMany({ where, select: { dishesViewed: true }, take: 20000 }),
    prisma.session.count({ where: { ...where, tickets: { some: {} } } }),
    prisma.waiterCall.count({ where: { restaurantId, calledAt: { gte: start, lte: end } } }),
    prisma.statEvent.findMany({ where: { restaurantId, eventType: "SEARCH_PERFORMED", createdAt: { gte: start, lte: end }, resultsCount: 0, query: { not: null } }, select: { query: true, metadata: true }, take: 5000 }),
  ]);
  const porPlato = new Map<string, number>();
  let miraron = 0;
  for (const s of sesiones) {
    const v = Array.isArray(s.dishesViewed) ? (s.dishesViewed as { dishId?: string; detailMs?: number }[]) : [];
    const abiertos = new Set(v.filter((d) => d?.dishId && (d.detailMs || 0) > 0).map((d) => d.dishId as string));
    if (abiertos.size) miraron++;
    for (const id of abiertos) porPlato.set(id, (porPlato.get(id) || 0) + 1);
  }
  const platoIds = [...porPlato.keys()];
  const dishes = platoIds.length ? await prisma.dish.findMany({ where: { id: { in: platoIds } }, select: { id: true, name: true } }) : [];
  const nombre = new Map(dishes.map((d) => [d.id, d.name]));
  const vistas = [...porPlato.entries()].filter(([id]) => nombre.has(id)).map(([id, n]) => ({ name: nombre.get(id) as string, vistas: n })).sort((a, b) => b.vistas - a.vistas);
  const q = new Map<string, number>();
  for (const b of busquedas) {
    if ((b.metadata as { context?: string } | null)?.context === "dislike_search") continue;
    const k = (b.query || "").toLowerCase().trim(); if (k.length >= 2) q.set(k, (q.get(k) || 0) + 1);
  }
  return {
    visitas, miraron, conCuenta, llamadas, vistas: vistas.slice(0, 200),
    sinResultado: [...q.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([query, n]) => ({ query, n })),
  };
}

/** Tienda online: embudo por visitante (sessionId de StatEvent), carritos abandonados, cupones que fallaron y encuestas. */
async function tienda(ids: string[], start: Date, end: Date) {
  const restaurantId = ids.length === 1 ? ids[0] : { in: ids };
  const pasos = ["STORE_VIEW", "STORE_DISH_VIEW", "STORE_CART_ADD", "STORE_CHECKOUT_START", "STORE_ORDER_PLACED"] as const;
  const range = { restaurantId, createdAt: { gte: start, lte: end } };
  const [embudo, abandonos, cupones, encuestas] = await Promise.all([
    Promise.all(pasos.map((p) => prisma.statEvent.groupBy({ by: ["sessionId"], where: { ...range, eventType: p }, _count: true }).then((r) => r.length))),
    prisma.statEvent.findMany({ where: { ...range, eventType: "STORE_CHECKOUT_ABANDON" }, select: { metadata: true }, take: 5000 }),
    prisma.statEvent.findMany({ where: { ...range, eventType: "STORE_COUPON_ATTEMPT" }, select: { metadata: true }, take: 5000 }),
    prisma.ecommerceSurveyResponse.findMany({ where: { restaurantId, createdAt: { gte: start, lte: end } }, select: { ratings: true } }).catch(() => [] as { ratings: unknown }[]),
  ]);
  let montoAbandonado = 0;
  for (const a of abandonos) {
    const items = ((a.metadata || {}) as { cartItems?: { price?: number; unitPrice?: number; quantity?: number; qty?: number }[] }).cartItems || [];
    for (const it of items) montoAbandonado += (Number(it.price ?? it.unitPrice) || 0) * (Number(it.quantity ?? it.qty) || 1);
  }
  const fallidos = new Map<string, number>();
  for (const c of cupones) {
    const m = (c.metadata || {}) as { code?: string; success?: boolean };
    if (m.success === false && m.code) fallidos.set(String(m.code).toUpperCase(), (fallidos.get(String(m.code).toUpperCase()) || 0) + 1);
  }
  const notas = encuestas.map((e) => {
    const v = Object.values((e.ratings || {}) as Record<string, { v?: number }>).map((r) => Number(r?.v)).filter((x) => x >= 1 && x <= 5);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }).filter((x): x is number => x != null);
  return {
    embudo: pasos.map((p, i) => ({ paso: p, n: embudo[i] })),
    abandonos: abandonos.length, montoAbandonado: Math.round(montoAbandonado),
    cuponesFallidos: [...fallidos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([codigo, n]) => ({ codigo, n })),
    satisfaccion: notas.length ? { promedio: notas.reduce((a, b) => a + b, 0) / notas.length, n: notas.length } : null,
  };
}

/** Loyalty: miembros, sellos y canjes del período, y cuánto gasta un miembro vs un cliente que no es miembro. */
async function loyalty(restaurantId: string, start: Date, end: Date, from: string, to: string) {
  const program = await prisma.loyaltyProgram.findUnique({ where: { restaurantId }, select: { active: true, stampGoal: true } });
  if (!program) return { activo: false };
  const [miembros, nuevos, sellos, canjes, members, ventas] = await Promise.all([
    prisma.loyaltyMember.count({ where: { restaurantId, revoked: false } }),
    prisma.loyaltyMember.count({ where: { restaurantId, revoked: false, enrolledAt: { gte: start, lte: end } } }),
    prisma.loyaltyTransaction.aggregate({ where: { member: { restaurantId }, type: "STAMP_ADD", createdAt: { gte: start, lte: end } }, _sum: { amount: true } }),
    prisma.loyaltyTransaction.count({ where: { member: { restaurantId }, type: "REWARD_REDEEM", createdAt: { gte: start, lte: end } } }),
    prisma.loyaltyMember.findMany({ where: { restaurantId, revoked: false }, select: { email: true, phone: true } }),
    cargarVentas(restaurantId, from, to),
  ]);
  const esMiembro = new Set<string>();
  for (const m of members) { if (m.email) esMiembro.add("e:" + m.email.trim().toLowerCase()); const t = phoneKey(m.phone); if (t.length >= 8) esMiembro.add("t:" + t); }
  const grupo = { m: new Map<string, { g: number; n: number }>(), no: new Map<string, { g: number; n: number }>() };
  for (const v of ventas) {
    const ks = [v.email && "e:" + v.email, phoneKey(v.phone).length >= 8 && "t:" + phoneKey(v.phone)].filter(Boolean) as string[];
    if (!ks.length) continue;
    const dest = ks.some((k) => esMiembro.has(k)) ? grupo.m : grupo.no;
    const x = dest.get(ks[0]) || { g: 0, n: 0 }; x.g += v.neto; x.n++; dest.set(ks[0], x);
  }
  const prom = (m: Map<string, { g: number; n: number }>) => (m.size ? { clientes: m.size, gasto: Math.round([...m.values()].reduce((s, x) => s + x.g, 0) / m.size), visitas: [...m.values()].reduce((s, x) => s + x.n, 0) / m.size } : null);
  return { activo: program.active, meta: program.stampGoal, miembros, nuevos, sellos: sellos._sum.amount || 0, canjes, miembro: prom(grupo.m), noMiembro: prom(grupo.no) };
}

/** GET /api/panel/reportes-v2/modulos?restaurantId=X&que=menu|tienda|loyalty&from=YYYY-MM-DD&to=YYYY-MM-DD — SOLO LECTURA.
 *  Menú digital y tienda online también con ?ids=a,b,c (suma de varias sucursales); estado y loyalty, de una sucursal. */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const ids = idsDe(sp);
  const restaurantId = ids[0] || "";
  const que = sp.get("que") || "";
  const from = sp.get("from") || "", to = sp.get("to") || "";
  if (!restaurantId || !YMD.test(from) || !YMD.test(to) || from > to) return NextResponse.json({ error: "Parámetros inválidos" }, { status: 400 });
  if (ids.length > 1 && que !== "menu" && que !== "tienda") return NextResponse.json({ error: "Este reporte es de una sucursal" }, { status: 400 });
  if (!(await puedeTodas(req, ids))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const start = chileDayRangeUtc(from).start, end = chileDayRangeUtc(to).end;
  try {
    if (que === "estado") {
      const p = await prisma.loyaltyProgram.findUnique({ where: { restaurantId }, select: { id: true } });
      return NextResponse.json({ loyalty: !!p });
    }
    if (que === "menu") return NextResponse.json(await menu(ids, start, end));
    if (que === "tienda") return NextResponse.json(await tienda(ids, start, end));
    if (que === "loyalty") return NextResponse.json(await loyalty(restaurantId, start, end, from, to));
    return NextResponse.json({ error: "Falta «que»" }, { status: 400 });
  } catch (e) {
    console.error("[reportes-v2/modulos]", e);
    return NextResponse.json({ error: "No se pudo armar el reporte" }, { status: 500 });
  }
}

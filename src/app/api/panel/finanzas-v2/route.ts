// Finanzas en la vista «Todas las sucursales» / «Todas · {marca}» del panel nuevo.
// Suma el flujo de caja (FinancialEntry) de varias sucursales y lo devuelve por sucursal y
// por categoría (las categorías son de cada sucursal: se juntan por tipo + grupo + nombre).
// Solo lectura. Mismos cálculos que /panel/administracion/flujo: los retiros de agentes sin
// justificar del período cuentan como egreso (igual que /api/flujo/resumen?month=).
//
// GET ?ids=a,b,c&month=YYYY-MM   → un mes
// GET ?ids=a,b,c&year=YYYY       → el año, con los totales de cada mes
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { idsDe, puedeTodas } from "@/app/api/panel/reportes-v2/sucursales";

type Cat = { tipo: "INCOME" | "EXPENSE"; grupo: string | null; nombre: string; icono: string | null; total: number; porSucursal: Record<string, number> };

/** Retiros de agentes aún sin justificar en [from, to) — mismo cálculo que /api/flujo/resumen. */
async function sinJustificar(restaurantId: string, from: Date, to: Date): Promise<number> {
  const agents = await prisma.cashAgent.findMany({ where: { restaurantId, isActive: true }, select: { id: true } });
  if (!agents.length) return 0;
  const [mov, rep] = await Promise.all([
    prisma.bankMovement.aggregate({ where: { restaurantId, agentId: { in: agents.map((a) => a.id) }, date: { gte: from, lt: to }, status: { not: "RECONCILED" } }, _sum: { debit: true } }),
    prisma.financialEntry.aggregate({ where: { restaurantId, source: "FLUJO", date: { gte: from, lt: to } }, _sum: { amount: true } }),
  ]);
  return Math.max(0, (mov._sum.debit || 0) - (rep._sum.amount || 0));
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const ids = idsDe(sp);
  if (!ids.length) return NextResponse.json({ error: "Faltan sucursales" }, { status: 400 });
  if (!(await puedeTodas(req, ids))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const month = sp.get("month");
  const yearP = sp.get("year");
  let from: Date, to: Date, anual = false, year: number;
  if (month && /^\d{4}-\d{2}$/.test(month)) {
    const [y, m] = month.split("-").map(Number);
    year = y; from = new Date(y, m - 1, 1); to = new Date(y, m, 1);
  } else if (yearP && /^\d{4}$/.test(yearP)) {
    year = Number(yearP); anual = true; from = new Date(year, 0, 1); to = new Date(year + 1, 0, 1);
  } else {
    return NextResponse.json({ error: "Falta month=YYYY-MM o year=YYYY" }, { status: 400 });
  }

  const entries = await prisma.financialEntry.findMany({
    where: { restaurantId: { in: ids }, date: { gte: from, lt: to } },
    select: { restaurantId: true, amount: true, type: true, date: true, category: { select: { name: true, group: true, icon: true } } },
  });

  // Retiros sin justificar: por mes (como lo muestra el flujo mes a mes).
  const meses = anual ? Array.from({ length: 12 }, (_, i) => i) : [from.getMonth()];
  const pend: Record<string, number[]> = {};
  await Promise.all(ids.map(async (id) => {
    pend[id] = await Promise.all(meses.map((mi) => sinJustificar(id, new Date(year, mi, 1), new Date(year, mi + 1, 1))));
  }));

  const suc: Record<string, { id: string; ingresos: number; egresos: number; agentes: number }> = {};
  for (const id of ids) suc[id] = { id, ingresos: 0, egresos: 0, agentes: pend[id].reduce((a, b) => a + b, 0) };
  const cats = new Map<string, Cat>();
  const porMes = Array.from({ length: anual ? 12 : 0 }, (_, i) => ({ mes: i + 1, ingresos: 0, egresos: 0 }));
  for (const e of entries) {
    const s = suc[e.restaurantId];
    if (e.type === "INCOME") s.ingresos += e.amount; else s.egresos += e.amount;
    const k = `${e.type}|${(e.category?.group || "").trim().toLowerCase()}|${(e.category?.name || "").trim().toLowerCase()}`;
    const c = cats.get(k) || { tipo: e.type as Cat["tipo"], grupo: e.category?.group || null, nombre: e.category?.name || "Sin categoría", icono: e.category?.icon || null, total: 0, porSucursal: {} };
    c.total += e.amount; c.porSucursal[e.restaurantId] = (c.porSucursal[e.restaurantId] || 0) + e.amount;
    cats.set(k, c);
    if (anual) { const pm = porMes[new Date(e.date).getMonth()]; if (e.type === "INCOME") pm.ingresos += e.amount; else pm.egresos += e.amount; }
  }
  if (anual) for (const id of ids) pend[id].forEach((v, i) => { porMes[i].egresos += v; });

  const sucursales = ids.map((id) => {
    const s = suc[id];
    const egresos = s.egresos + s.agentes;
    return { id, ingresos: s.ingresos, egresos, agentes: s.agentes, resultado: s.ingresos - egresos };
  });
  const ingresos = sucursales.reduce((n, s) => n + s.ingresos, 0);
  const egresos = sucursales.reduce((n, s) => n + s.egresos, 0);
  const agentes = sucursales.reduce((n, s) => n + s.agentes, 0);
  return NextResponse.json({
    ingresos, egresos, agentes, resultado: ingresos - egresos,
    sucursales,
    categorias: [...cats.values()].sort((a, b) => b.total - a.total),
    ...(anual ? { meses: porMes.map((m) => ({ ...m, resultado: m.ingresos - m.egresos })) } : {}),
  });
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth, assertOwnsRestaurant, authErrorResponse } from "@/lib/adminAuth";

/**
 * GET /api/admin/financial/annual?restaurantId=X&year=2026
 * Returns monthly totals (income, expense) for each month of the year,
 * plus annual totals and category breakdown.
 */
export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  const restaurantId = req.nextUrl.searchParams.get("restaurantId");
  const year = parseInt(req.nextUrl.searchParams.get("year") || String(new Date().getFullYear()));
  if (!restaurantId) return NextResponse.json({ error: "restaurantId requerido" }, { status: 400 });
  // Solo el dueño (o su equipo) ve el resumen anual de su local.
  try { await assertOwnsRestaurant(req, restaurantId); } catch (e: any) { return authErrorResponse(e); }

  const yearStart = new Date(`${year}-01-01T00:00:00.000Z`);
  const yearEnd = new Date(`${year + 1}-01-01T00:00:00.000Z`);

  const entries = await prisma.financialEntry.findMany({
    where: { restaurantId, date: { gte: yearStart, lt: yearEnd } },
    select: { amount: true, type: true, date: true, categoryId: true, category: { select: { name: true, group: true, icon: true } } },
  });

  // Monthly totals
  const months: { month: number; income: number; expense: number; result: number }[] = [];
  for (let m = 1; m <= 12; m++) {
    const monthEntries = entries.filter(e => new Date(e.date).getMonth() + 1 === m);
    const income = monthEntries.filter(e => e.type === "INCOME").reduce((s, e) => s + e.amount, 0);
    const expense = monthEntries.filter(e => e.type === "EXPENSE").reduce((s, e) => s + e.amount, 0);
    months.push({ month: m, income, expense, result: income - expense });
  }

  // Annual totals
  const totalIncome = months.reduce((s, m) => s + m.income, 0);
  const totalExpense = months.reduce((s, m) => s + m.expense, 0);
  const totalResult = totalIncome - totalExpense;
  const margin = totalIncome > 0 ? Math.round((totalResult / totalIncome) * 100) : 0;

  // Category breakdown (annual)
  const catMap: Record<string, { name: string; group: string | null; icon: string | null; type: string; total: number }> = {};
  for (const e of entries) {
    if (!catMap[e.categoryId]) {
      catMap[e.categoryId] = { name: e.category.name, group: e.category.group, icon: e.category.icon, type: e.type, total: 0 };
    }
    catMap[e.categoryId].total += e.amount;
  }
  const categoryBreakdown = Object.values(catMap).sort((a, b) => b.total - a.total);

  return NextResponse.json({
    year, months,
    totalIncome, totalExpense, totalResult, margin,
    categoryBreakdown,
  });
}

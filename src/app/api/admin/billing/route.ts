import { comunaDe } from "@/lib/communeUtils";
import { nombreItem } from "@/lib/precios/catalogo";
import { NextRequest, NextResponse } from "next/server";
import { checkAdminAuth } from "@/lib/adminAuth";
import { prisma } from "@/lib/prisma";
import { planNetAmount } from "@/lib/billing/plans-config";
import { calculateMonthlyTotal } from "@/lib/billing/subscription-helpers";

export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  const restaurants = await prisma.restaurant.findMany({
    where: {
      ownerId: { not: null },
      isDemo: false,
      isInternal: false, // locales internos/de muestra no entran en facturación
      OR: [
        { plan: { not: "FREE" } },
        { subscriptionStatus: { not: "NONE" } },
        { billingExempt: true },
      ],
    },
    select: {
      id: true, name: true, plan: true, subscriptionStatus: true,
      currentPeriodEnd: true, lastPaymentAt: true, trialEndsAt: true,
      billingExempt: true, mpPayerEmail: true, customPlanPriceNet: true,
      flowPlanId: true, flowSubscriptionId: true, billingRut: true,
      logoUrl: true, commune: true, address: true, ecommerceStoreConfig: true,
    },
    orderBy: { currentPeriodEnd: "desc" },
  });

  const restaurantIds = restaurants.map(r => r.id);

  // Detect manual payments via PanelActivity log
  const manualPaymentLogs = await prisma.panelActivity.findMany({
    where: { restaurantId: { in: restaurantIds }, action: "manual_payment" },
    select: { restaurantId: true, details: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });

  const manualMethodByRestaurant = new Map<string, { method: string; createdAt: Date }>();
  for (const log of manualPaymentLogs) {
    if (!manualMethodByRestaurant.has(log.restaurantId)) {
      const d = log.details as any;
      const label = d?.methodLabel || d?.method || "Manual";
      manualMethodByRestaurant.set(log.restaurantId, { method: label, createdAt: log.createdAt });
    }
  }

  // Último pago real de cada local (pagos online del plan y pagos manuales registrados).
  const pagos = await prisma.panelActivity.findMany({
    where: { restaurantId: { in: restaurantIds }, action: { in: ["payment_received", "manual_payment"] } },
    select: { restaurantId: true, details: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  const ultimoPago = new Map<string, { monto: number | null; tipo: string | null; at: string }>();
  for (const p of pagos) {
    if (ultimoPago.has(p.restaurantId)) continue;
    const d = (p.details || {}) as any;
    const monto = Number(d.amountGross ?? d.amount ?? d.monto ?? NaN);
    ultimoPago.set(p.restaurantId, { monto: Number.isFinite(monto) ? monto : null, tipo: d.plan || d.methodLabel || null, at: p.createdAt.toISOString() });
  }
  // Lo que paga hoy al mes según su suscripción (módulos, combo y descuentos); el plan antiguo solo si no tiene ítems.
  const totales = new Map<string, { net: number; gross: number; items: string[] }>();
  await Promise.all(restaurants.map(async (r) => {
    try {
      const t = await calculateMonthlyTotal(r.id);
      if (t.items.length) totales.set(r.id, { net: t.totalNet, gross: t.totalGross, items: t.items.map((i) => nombreItem(i.itemId, i.name)) });
    } catch { /* se usa el plan antiguo */ }
  }));

  const now = Date.now();

  const rows = restaurants.map(r => {
    const tot = totales.get(r.id);
    const net = tot ? tot.net : (r.customPlanPriceNet ?? planNetAmount(r.plan as any));
    const iva = Math.round(net * 0.19);
    const gross = tot ? tot.gross : net + iva;
    const daysLeft = r.currentPeriodEnd
      ? Math.ceil((new Date(r.currentPeriodEnd).getTime() - now) / 86400000)
      : null;

    let method: string;
    const manualEntry = manualMethodByRestaurant.get(r.id);
    const lastPayAt = r.lastPaymentAt ? new Date(r.lastPaymentAt) : null;
    // Si el último pago automático (Flow/MP) es más reciente que el último manual, priorizar auto-detección
    const autoIsNewer = lastPayAt && manualEntry && lastPayAt > manualEntry.createdAt;

    if (manualEntry && !autoIsNewer) {
      method = manualEntry.method;
    } else if (r.flowPlanId || r.flowSubscriptionId) {
      method = "Flow";
    } else if (r.mpPayerEmail) {
      method = "MercadoPago";
    } else {
      method = "—";
    }

    // Logo de la tabla de facturación: el ícono de la tienda (favicon) o el logo del local.
    const sc = (r.ecommerceStoreConfig || {}) as { faviconUrl?: string | null; branchName?: string | null };
    return {
      id: r.id,
      name: r.name,
      logo: sc.faviconUrl || r.logoUrl || null,
      sucursal: sc.branchName || comunaDe(r.commune, r.address) || null,
      plan: r.plan,
      subscriptionStatus: r.subscriptionStatus,
      currentPeriodEnd: r.currentPeriodEnd?.toISOString() ?? null,
      lastPaymentAt: r.lastPaymentAt?.toISOString() ?? null,
      trialEndsAt: r.trialEndsAt?.toISOString() ?? null,
      billingExempt: r.billingExempt,
      daysLeft,
      // Con suscripción Flow el cron de holgura no la pausa (Flow reintenta el cobro).
      autoRenew: !!r.flowSubscriptionId,
      netAmount: net,
      grossAmount: gross,
      method,
      billingRut: r.billingRut ?? null,
      items: tot?.items ?? null,
      lastPayment: ultimoPago.get(r.id) ?? null,
    };
  });

  const totalMonthlyRevenue = rows
    .filter(r => r.subscriptionStatus === "ACTIVE" && !r.billingExempt)
    .reduce((sum, r) => sum + r.netAmount, 0);

  // Ingreso real del mes en curso (dueño, dic 2026): lo que de verdad entró, sumando los pagos exitosos del plan
  // (online y manuales) desde el día 1 del mes en Chile. Neto: si el registro trae solo el bruto, se le quita el IVA.
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const inicioMes = new Date(`${ymd.slice(0, 8)}01T00:00:00-03:00`);
  const netoDe = (d: Record<string, unknown>) => {
    const n = Number(d.amountNet ?? NaN);
    if (Number.isFinite(n) && n > 0) return n;
    const g = Number(d.amountGross ?? d.amount ?? d.monto ?? NaN);
    return Number.isFinite(g) && g > 0 ? Math.round(g / 1.19) : 0;
  };
  // Con IVA (dueño, dic 2026): el bruto que trae el pago; si solo trae el neto, se le suma el IVA.
  const brutoDe = (d: Record<string, unknown>) => {
    const g = Number(d.amountGross ?? d.amount ?? d.monto ?? NaN);
    if (Number.isFinite(g) && g > 0) return Math.round(g);
    const n = netoDe(d);
    return n > 0 ? Math.round(n * 1.19) : 0;
  };
  const delMes = pagos.filter((p) => p.createdAt >= inicioMes);
  const nombre = new Map(rows.map((r) => [r.id, r.name]));
  const sucursal = new Map(rows.map((r) => [r.id, r.sucursal]));
  const ingresoMes = {
    neto: delMes.reduce((s, p) => s + netoDe((p.details || {}) as Record<string, unknown>), 0),
    bruto: delMes.reduce((s, p) => s + brutoDe((p.details || {}) as Record<string, unknown>), 0),
    pagos: delMes.length,
    locales: new Set(delMes.map((p) => p.restaurantId)).size,
    desde: inicioMes.toISOString(),
    lista: delMes.map((p) => ({ restaurantId: p.restaurantId, nombre: nombre.get(p.restaurantId) || "", sucursal: sucursal.get(p.restaurantId) || null, neto: netoDe((p.details || {}) as Record<string, unknown>), bruto: brutoDe((p.details || {}) as Record<string, unknown>), at: p.createdAt.toISOString() })),
  };

  return NextResponse.json({ restaurants: rows, totalMonthlyRevenue, ingresoMes });
}

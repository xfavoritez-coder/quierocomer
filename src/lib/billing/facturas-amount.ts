import { prisma } from "@/lib/prisma";
import { grossOf, type PlanKey } from "@/lib/billing/plans-central";
import { planNetAmount } from "@/lib/billing/plans-config";
import { calculateMonthlyTotal } from "@/lib/billing/subscription-helpers";
import { pctMultisucursal } from "@/lib/billing/multisucursal";

export type MontoLocal = { id: string; plan: string; customPlanPriceNet: number | null };
export type PagoPeriodo = { monto: number | null; montoNet: number | null };

/**
 * Lo que paga hoy al mes el local: el total real de la suscripción (módulos + add-ons
 * − descuentos − bonos, o billingCustomPrice) vía calculateMonthlyTotal; solo si no
 * tiene ítems cae al precio de lista del plan. NO incluye el descuento multisucursal.
 */
export async function montoFor(r: MontoLocal): Promise<{ net: number; gross: number }> {
  try {
    const t = await calculateMonthlyTotal(r.id);
    if (t.items.length) return { net: t.totalNet, gross: t.totalGross };
  } catch { /* se usa el plan antiguo */ }
  const net = r.customPlanPriceNet ?? planNetAmount(r.plan as PlanKey);
  return { net, gross: grossOf(net) };
}

/**
 * Monto a facturar del período: si ya pagó, lo que EFECTIVAMENTE pagó (ya trae el
 * descuento multisucursal y ajustes del día del cobro); si está pendiente, el precio
 * de hoy (montoFor) con el descuento multisucursal vigente aplicado. `fullNet/fullGross`
 * = precio lleno (sin multisucursal) para poder mostrar cuánto se descontó.
 */
export async function montoFacturar(
  r: MontoLocal,
  pago: PagoPeriodo | null,
): Promise<{ net: number; gross: number; fullNet: number; fullGross: number }> {
  const base = await montoFor(r);
  if (pago && pago.monto != null) {
    return { gross: pago.monto, net: pago.montoNet ?? Math.round(pago.monto / 1.19), fullNet: base.net, fullGross: base.gross };
  }
  let pct = 0;
  try { pct = (await pctMultisucursal([r.id])).pct; } catch { /* sin descuento si falla */ }
  const net = Math.round(base.net * (1 - pct / 100));
  return { net, gross: grossOf(net), fullNet: base.net, fullGross: base.gross };
}

/** Rango [inicio, fin) del período "YYYY-MM" en hora de Chile. */
export function periodoRange(periodo: string): { start: Date; end: Date } {
  const [py, pm] = periodo.split("-").map(Number);
  const start = new Date(`${periodo}-01T00:00:00-03:00`);
  const end = new Date(`${pm === 12 ? py + 1 : py}-${String(pm === 12 ? 1 : pm + 1).padStart(2, "0")}-01T00:00:00-03:00`);
  return { start, end };
}

/** Último pago (online o manual) registrado en el período, o null. */
export async function pagoDelPeriodo(restaurantId: string, periodo: string): Promise<PagoPeriodo | null> {
  const { start, end } = periodoRange(periodo);
  const pay = await prisma.panelActivity.findFirst({
    where: { restaurantId, action: { in: ["payment_received", "manual_payment"] }, createdAt: { gte: start, lt: end } },
    select: { details: true }, orderBy: { createdAt: "desc" },
  });
  if (!pay) return null;
  const d = (pay.details || {}) as Record<string, unknown>;
  const g = Number(d.amountGross ?? d.amount ?? d.monto ?? NaN);
  if (!Number.isFinite(g)) return null;
  const n = Number(d.amountNet ?? NaN);
  return { monto: Math.round(g), montoNet: Number.isFinite(n) ? Math.round(n) : Math.round(g / 1.19) };
}

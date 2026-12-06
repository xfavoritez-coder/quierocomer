import { prisma } from "@/lib/prisma";

// Pago automático de los planes por módulos (dic 2026).
// Los planes antiguos (Gold/Premium) usan suscripciones de Flow con monto fijo; los planes por
// módulos tienen monto variable, así que aquí se registra la tarjeta del dueño en Flow
// (/customer/register) y cada mes el cron /api/cron/autopago cobra el monto del mes con
// /customer/charge. La marca se guarda en `flowSubscriptionId` como «card:<customerId>:<sufijo>»
// para que el resto del sistema la trate como «se paga sola» (no manda recordatorios ni pausa).
export const PREFIJO_TARJETA = "card:";

export const esTarjeta = (v: string | null | undefined) => !!v && v.startsWith(PREFIJO_TARJETA);
export const marcaTarjeta = (customerId: string, restaurantId: string) => `${PREFIJO_TARJETA}${customerId}:${restaurantId.slice(-10)}`;
export const clienteDeMarca = (v: string) => v.slice(PREFIJO_TARJETA.length).split(":")[0];


/**
 * Deja la sucursal al día después de un cobro automático confirmado (estado 2 en Flow).
 * Idempotente: si ese flowOrder ya se registró como pago, no hace nada.
 */
export async function aplicarCobroAutomatico(restaurantId: string, flowOrder: number, monto: number) {
  const ya = await prisma.panelActivity.count({ where: { restaurantId, action: "payment_received", details: { path: ["flowOrder"], equals: flowOrder } } });
  if (ya) return false;
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { currentPeriodEnd: true } });
  if (!r) return false;
  const DIA = 24 * 60 * 60 * 1000;
  const now = Date.now();
  // Desde el fin del período (si se cobró justo a tiempo); si venció hace días, desde ayer como máximo.
  const base = Math.max(r.currentPeriodEnd ? r.currentPeriodEnd.getTime() : now, now - DIA);
  const periodEnd = new Date(base + 30 * DIA);
  await prisma.restaurant.update({ where: { id: restaurantId }, data: { subscriptionStatus: "ACTIVE", isActive: true, orderingEnabled: true, currentPeriodEnd: periodEnd, lastPaymentAt: new Date() } });
  await prisma.billingSubscription.updateMany({ where: { restaurantId, status: "TRIALING" }, data: { status: "ACTIVE" } });
  await prisma.panelActivity.create({ data: { restaurantId, action: "payment_received", details: { amountGross: monto, plan: "Mensualidad", method: "Pago automático", flowOrder, periodEnd: periodEnd.toISOString(), source: "autopago" } } });
  return true;
}

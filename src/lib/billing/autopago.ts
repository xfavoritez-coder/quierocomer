/**
 * Pago automático para planes por módulos (montos variables).
 *
 * Sistema NUEVO y separado del pago automático antiguo (suscripción a planes fijos de Flow
 * con /subscription/create, y el cobro 4.7c del cron diario con Restaurant.flowCustomerId).
 *
 * Por qué va aparte: los locales por módulos tienen plan "PREMIUM" guardado. Si su tarjeta
 * se guardara en Restaurant.flowCustomerId, el cron diario les cobraría el monto fijo del plan
 * PREMIUM antiguo, además de este cobro. Por eso aquí la tarjeta NO se guarda en el restaurante:
 * se guarda como actividad del panel («autopago_activado» con el customerId de Flow), que el
 * código antiguo nunca lee.
 *
 * Reglas para no chocar con lo que ya existe:
 *  - Un local con flowSubscriptionId o flowCustomerId lo maneja el sistema antiguo: aquí se omite.
 *  - Solo cobra renovaciones de locales ACTIVOS, 1-2 días antes de que venza su período,
 *    por el total del mes (calculateMonthlyTotal, el mismo del pago manual).
 *  - El commerceOrder incluye el período y el intento: Flow rechaza un commerceOrder repetido,
 *    así que dos ejecuciones simultáneas del cron no pueden cobrar dos veces.
 *  - La confirmación es idempotente (por token).
 */
import { prisma } from "@/lib/prisma";
import { flowPost } from "@/lib/billing/flow";

export const AP_ON = "autopago_activado";
export const AP_OFF = "autopago_desactivado";
export const AP_COBRO = "autopago_cobro";
export const AP_MAX_INTENTOS = 3;
const DIA = 24 * 60 * 60 * 1000;

export type Inscripcion = { customerId: string; tarjeta: string | null; desde: Date };

/** Inscripción vigente de cada local (la última acción entre activar/desactivar manda). */
export async function inscripciones(restaurantIds?: string[]): Promise<Map<string, Inscripcion>> {
  const acts = await prisma.panelActivity.findMany({
    where: { action: { in: [AP_ON, AP_OFF] }, ...(restaurantIds ? { restaurantId: { in: restaurantIds } } : {}) },
    select: { restaurantId: true, action: true, details: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  const vistos = new Set<string>();
  const res = new Map<string, Inscripcion>();
  for (const a of acts) {
    if (vistos.has(a.restaurantId)) continue;
    vistos.add(a.restaurantId);
    const d = (a.details || {}) as { customerId?: string; tarjeta?: string };
    if (a.action === AP_ON && d.customerId) res.set(a.restaurantId, { customerId: d.customerId, tarjeta: d.tarjeta || null, desde: a.createdAt });
  }
  return res;
}

/** ¿Este local lo maneja el pago automático antiguo? (entonces el nuevo no se mete). */
export const esAntiguo = (r: { flowSubscriptionId: string | null; flowCustomerId: string | null }) => !!(r.flowSubscriptionId || r.flowCustomerId);

/**
 * ¿Puede inscribirse en este pago automático? Solo se excluye a quien tiene la suscripción automática de Flow
 * (flowSubscriptionId: Flow le cobra solo). Quien tiene solo una tarjeta antigua (flowCustomerId sin suscripción)
 * sí puede: al registrar su tarjeta aquí, la antigua se desliga (ver autopago/return) para que el cobro antiguo
 * del cron diario no le cobre también. El cron de este sistema sigue usando esAntiguo: mientras la tarjeta antigua
 * siga ligada, no le cobra (nunca dos cobros).
 */
export const tieneSuscripcionFlow = (r: { flowSubscriptionId: string | null }) => !!r.flowSubscriptionId;
export const AP_DESLIGA = "autopago_desliga_tarjeta_antigua";

/**
 * Aplica un cobro automático pagado (status 2 en Flow). Idempotente por token.
 * El local queda al día 30 días más desde el fin de su período (o desde hoy si ya venció).
 */
export async function aplicarCobro(token: string, commerceOrder?: string): Promise<"ok" | "repetido" | "no_encontrado"> {
  const cobro = await prisma.panelActivity.findFirst({ where: { action: AP_COBRO, details: { path: ["token"], equals: token } } });
  if (!cobro) return "no_encontrado";
  const ya = await prisma.panelActivity.count({ where: { action: "payment_received", details: { path: ["token"], equals: token } } });
  if (ya) return "repetido";
  const d = cobro.details as { amountNet?: number; amountGross?: number; commerceOrder?: string };
  const r = await prisma.restaurant.findUnique({ where: { id: cobro.restaurantId }, select: { subscriptionStatus: true, currentPeriodEnd: true } });
  if (!r) return "no_encontrado";
  const now = new Date();
  const fin = r.currentPeriodEnd ? new Date(r.currentPeriodEnd) : null;
  const base = r.subscriptionStatus === "ACTIVE" && fin && fin > now ? fin : now;
  const periodEnd = new Date(base.getTime() + 30 * DIA);
  await prisma.restaurant.update({
    where: { id: cobro.restaurantId },
    data: { subscriptionStatus: "ACTIVE", isActive: true, currentPeriodEnd: periodEnd, lastPaymentAt: now },
  });
  await prisma.panelActivity.create({
    data: {
      restaurantId: cobro.restaurantId, action: "payment_received",
      details: {
        token, commerceOrder: d.commerceOrder || commerceOrder || null, amountNet: d.amountNet || 0, amountGross: d.amountGross || 0,
        plan: "Mensualidad · pago automático", method: "Pago online · automático", periodEnd: periodEnd.toISOString(), source: "autopago",
      },
    },
  });
  return "ok";
}

/** Consulta a Flow un cobro y, si quedó pagado, lo aplica. Devuelve el status de Flow (1 pendiente, 2 pagado, 3 rechazado, 4 anulado). */
export async function revisarCobro(token: string): Promise<number> {
  const p = await flowPost<{ status: number; commerceOrder: string }>("/payment/getStatus", { token });
  if (p.status === 2) await aplicarCobro(token, p.commerceOrder);
  return p.status;
}

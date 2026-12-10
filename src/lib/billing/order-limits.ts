import { prisma } from "@/lib/prisma";

/**
 * Límite de pedidos de la tienda online (dueño, dic 2026).
 * - Se cuenta por CICLO DE PAGO (no por mes calendario): el ciclo de 30 días que termina en currentPeriodEnd.
 *   Sin currentPeriodEnd se usa el mes calendario de Chile.
 * - Cuentan solo los pedidos de la tienda online (source "ecommerce", canal online) que no se cancelaron y cuyo
 *   pago online no falló ni quedó pendiente. Los de WhatsApp, manuales, POS y apps de delivery no cuentan.
 * - Al llegar al límite se cierra la tienda online hasta que suba de plan (el cambio libera el cupo al instante).
 */
const PLAN_LIMITS: Record<string, number | null> = {
  "tienda-pequeno": 100,
  "tienda-crecer": 500,
  "tienda-alto": null, // ilimitada
};
const DIA = 864e5;

/** Plan siguiente cuando se queda corto. */
export const PLAN_SIGUIENTE: Record<string, { id: string; n: string }> = {
  "tienda-pequeno": { id: "tienda-crecer", n: "Tienda 500" },
  "tienda-crecer": { id: "tienda-alto", n: "Tienda ilimitada" },
};

/** Inicio y fin del ciclo actual. */
export function cicloDe(currentPeriodEnd: Date | null, ahora = new Date()): { inicio: Date; fin: Date } {
  if (currentPeriodEnd) {
    const end = new Date(currentPeriodEnd);
    // k ciclos de 30 días hacia atrás (o adelante si ya venció) hasta que el ciclo contenga «ahora».
    const k = Math.floor((ahora.getTime() - end.getTime()) / (30 * DIA));
    const fin = new Date(end.getTime() + (k + 1) * 30 * DIA);
    return { inicio: new Date(fin.getTime() - 30 * DIA), fin };
  }
  const cl = new Date(ahora.toLocaleString("en-US", { timeZone: "America/Santiago" }));
  const off = ahora.getTime() - cl.getTime();
  return { inicio: new Date(new Date(cl.getFullYear(), cl.getMonth(), 1).getTime() + off), fin: new Date(new Date(cl.getFullYear(), cl.getMonth() + 1, 1).getTime() + off) };
}

/** Pedidos de la tienda online que cuentan para el límite, desde `desde`. */
export function contarPedidosTienda(restaurantId: string, desde: Date): Promise<number> {
  return prisma.onlineOrder.count({
    where: {
      restaurantId,
      source: "ecommerce",
      channel: "online",
      status: { not: "CANCELLED" },
      createdAt: { gte: desde },
      NOT: { paymentStatus: { in: ["failed", "pending"] } },
    },
  });
}

export type UsoTienda = {
  usados: number;
  limite: number | null; // null = ilimitado
  plan: string | null; // itemId del plan de tienda
  siguiente: { id: string; n: string } | null;
  inicio: string; fin: string;
  proyeccion: number; // pedidos al cierre del ciclo al ritmo actual
  pct: number;
};

/** Uso de la tienda en el ciclo actual (también para planes ilimitados, que igual ven su contador). */
export async function usoTienda(restaurantId: string): Promise<UsoTienda | null> {
  const r = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { billingMaxOrders: true, billingExempt: true, currentPeriodEnd: true },
  });
  if (!r) return null;
  const sub = await prisma.billingSubscription.findFirst({
    where: { restaurantId, categoryId: "tienda-online", status: { in: ["ACTIVE", "TRIALING"] } },
    select: { itemId: true },
  });
  const plan = sub?.itemId ?? null;
  let limite: number | null = r.billingMaxOrders ?? (plan ? PLAN_LIMITS[plan] ?? null : null);
  if (r.billingExempt) limite = null;
  const { inicio, fin } = cicloDe(r.currentPeriodEnd);
  const usados = await contarPedidosTienda(restaurantId, inicio);
  const ahora = Date.now();
  const pasado = Math.max(DIA, ahora - inicio.getTime());
  const total = fin.getTime() - inicio.getTime();
  const proyeccion = Math.round((usados * total) / pasado);
  return {
    usados, limite, plan, siguiente: plan ? PLAN_SIGUIENTE[plan] ?? null : null,
    inicio: inicio.toISOString(), fin: fin.toISOString(), proyeccion,
    pct: limite ? Math.round((usados / limite) * 100) : 0,
  };
}

/**
 * Límite del ciclo para el checkout y el cron. null = sin límite (sin plan de tienda, ilimitado o exento).
 */
export async function getOrderLimit(restaurantId: string): Promise<{ limit: number; used: number; remaining: number; pct: number } | null> {
  const u = await usoTienda(restaurantId);
  if (!u || u.limite == null) return null;
  return { limit: u.limite, used: u.usados, remaining: Math.max(0, u.limite - u.usados), pct: u.pct };
}

/** Texto que ve el comensal cuando la tienda no recibe pedidos (límite o plan vencido): neutro, sin hablar de pagos. */
export const TEXTO_TIENDA_CERRADA = "No estamos recibiendo pedidos online por ahora";

/** Plan vencido pasada la holgura (dueño, dic 2026): la tienda online se cierra para los comensales. Bonificados y demo, nunca. */
export async function planPausado(restaurantId: string): Promise<boolean> {
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { subscriptionStatus: true, billingExempt: true, isDemo: true } });
  return !!r && !r.billingExempt && !r.isDemo && (r.subscriptionStatus === "PAST_DUE" || r.subscriptionStatus === "UNPAID");
}

/** ¿Puede entrar un pedido nuevo de la tienda online? */
export async function canPlaceOrder(restaurantId: string): Promise<{ allowed: boolean; reason?: string }> {
  if (await planPausado(restaurantId).catch(() => false)) {
    return { allowed: false, reason: `${TEXTO_TIENDA_CERRADA}. ¡Vuelve pronto!` };
  }
  const limits = await getOrderLimit(restaurantId);
  if (!limits) return { allowed: true };
  if (limits.remaining <= 0) {
    return { allowed: false, reason: "Este local no está recibiendo pedidos online en este momento. Puedes llamarlo o escribirle directamente." };
  }
  return { allowed: true };
}

/**
 * ¿La tienda llegó al tope de pedidos de su plan? Devuelve hasta cuándo (fin del ciclo, «YYYY-MM-DDTHH:MM» en hora
 * de Chile, como los cierres programados) o null. La usa el storefront para mostrar la tienda cerrada.
 */
export async function tiendaLlena(restaurantId: string): Promise<string | null> {
  const u = await usoTienda(restaurantId);
  if (!u || u.limite == null || u.usados < u.limite) return null;
  const f = new Date(u.fin);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(f).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
}

/**
 * Descuento multisucursal (dueño, dic 2026): cuenta TODAS las sucursales del mismo dueño que están al día,
 * se paguen juntas o no. Cada una sigue con su fecha; el tramo se calcula al momento de cada cobro.
 * Ej.: Kojo paga sus 3 y Horus (mismo dueño) está al día → 4 sucursales → 15%. Si una deja de pagar, las demás
 * bajan de tramo en su próximo cobro (nunca en un mes ya pagado).
 *
 * «Al día» = plan ACTIVO con el período vigente o dentro de sus 5 días de holgura (dueño, dic 2026: una sucursal
 * que todavía está en plazo para pagar sigue contando), sin exención y que no sea demo. Pasada la holgura queda
 * PAST_DUE («no siguió pagando») y deja de contar.
 *
 * Anti sucursales fantasma (dueño, dic 2026): además, cada sucursal tiene que pagar por su cuenta al menos el mínimo
 * mensual (neto, por defecto $19.900 = el plan más barato; editable en /admin/planes). Así crear sucursales vacías
 * o casi vacías para subir de tramo siempre cuesta más que el descuento. Las de $0 (activadas a mano) no suman.
 */
import { prisma } from "@/lib/prisma";

export const HOLGURA_MULTI_DIAS = 5; // mismo plazo que el cron grace-period y Mi suscripción
/** Desde qué fecha de vencimiento una sucursal sigue contando (vigente o en holgura). */
export const desdeAlDia = (ahora = new Date()) => new Date(ahora.getTime() - HOLGURA_MULTI_DIAS * 864e5);
import { dctoMulti } from "@/lib/precios/catalogo";
import { getPricing } from "@/lib/pricing";
import { calculateMonthlyTotal } from "@/lib/billing/subscription-helpers";

export const MINIMO_MULTI_DEF = 19900;
/** Neto mensual mínimo para que una sucursal cuente en el descuento multisucursal. */
export async function minimoMulti(): Promise<number> {
  const cfg = await getPricing().catch(() => null);
  const m = cfg?.multisucursalMinimo;
  return typeof m === "number" && Number.isFinite(m) && m >= 0 ? m : MINIMO_MULTI_DEF;
}
/** ¿Esta sucursal paga lo suficiente para contar? (neto mensual propio, sin descuentos multisucursal) */
async function pagaMinimo(id: string, min: number, neto?: number): Promise<boolean> {
  if (min <= 0) return true;
  const n = neto ?? (await calculateMonthlyTotal(id).catch(() => null))?.totalNet ?? 0;
  return n >= min;
}

/** Sucursales del dueño de `ids` que están al día y NO están en `ids` (las que van en este cobro). */
export async function otrasAlDia(ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const owners = await prisma.restaurant.findMany({ where: { id: { in: ids } }, select: { ownerId: true } });
  const ownerIds = [...new Set(owners.map((o) => o.ownerId).filter((x): x is string => !!x))];
  if (!ownerIds.length) return 0;
  const rs = await prisma.restaurant.findMany({
    where: {
      ownerId: { in: ownerIds }, id: { notIn: ids }, isDemo: false, billingExempt: false,
      subscriptionStatus: "ACTIVE", currentPeriodEnd: { gt: desdeAlDia() },
    },
    select: { id: true },
  });
  const min = await minimoMulti();
  const ok = await Promise.all(rs.map((r) => pagaMinimo(r.id, min)));
  return ok.filter(Boolean).length;
}

/** % de descuento para un cobro de las sucursales `ids` más las otras al día del dueño. Solo cuentan las que pagan
 *  al menos el mínimo: `netos` trae el neto mensual de las de este cobro cuando ya se conoce (p. ej. con cambio de plan). */
export async function pctMultisucursal(ids: string[], netos?: Record<string, number>): Promise<{ pct: number; n: number; otras: number }> {
  await getPricing().catch(() => null); // tramos editados en /admin/planes
  const min = await minimoMulti();
  const [otras, propias] = await Promise.all([
    otrasAlDia(ids).catch(() => 0),
    Promise.all(ids.map((id) => pagaMinimo(id, min, netos?.[id]))).then((x) => x.filter(Boolean).length).catch(() => ids.length),
  ]);
  const n = propias + otras;
  return { pct: dctoMulti(n), n, otras };
}

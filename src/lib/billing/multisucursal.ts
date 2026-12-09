/**
 * Descuento multisucursal (dueño, dic 2026): cuenta TODAS las sucursales del mismo dueño que están al día,
 * se paguen juntas o no. Cada una sigue con su fecha; el tramo se calcula al momento de cada cobro.
 * Ej.: Kojo paga sus 3 y Horus (mismo dueño) está al día → 4 sucursales → 15%. Si una deja de pagar, las demás
 * bajan de tramo en su próximo cobro (nunca en un mes ya pagado).
 *
 * «Al día» = plan ACTIVO con el período vigente (no en holgura), sin exención y que no sea demo.
 */
import { prisma } from "@/lib/prisma";
import { dctoMulti } from "@/lib/precios/catalogo";
import { getPricing } from "@/lib/pricing";

/** Sucursales del dueño de `ids` que están al día y NO están en `ids` (las que van en este cobro). */
export async function otrasAlDia(ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const owners = await prisma.restaurant.findMany({ where: { id: { in: ids } }, select: { ownerId: true } });
  const ownerIds = [...new Set(owners.map((o) => o.ownerId).filter((x): x is string => !!x))];
  if (!ownerIds.length) return 0;
  return prisma.restaurant.count({
    where: {
      ownerId: { in: ownerIds }, id: { notIn: ids }, isDemo: false, billingExempt: false,
      subscriptionStatus: "ACTIVE", currentPeriodEnd: { gt: new Date() },
    },
  });
}

/** % de descuento para un cobro de `enEsteCobro` sucursales (las de `ids`) más las otras al día del dueño. */
export async function pctMultisucursal(ids: string[], enEsteCobro = ids.length): Promise<{ pct: number; n: number; otras: number }> {
  await getPricing().catch(() => null); // tramos editados en /admin/planes
  const otras = await otrasAlDia(ids).catch(() => 0);
  const n = enEsteCobro + otras;
  return { pct: dctoMulti(n), n, otras };
}

// Cupones de Campañas (NOMBRE-XXXXX): uno por cliente, un solo uso, % fijo, con fecha de vencimiento y válidos en
// cualquier sucursal de la marca que envió la campaña. Se validan desde CampanaEnvio (no se agregan al JSON de cupones
// del local). Mismo contrato que los cupones de recuperación (validateRecoveryCoupon).
import { prisma } from "@/lib/prisma";
import type { Result } from "@/lib/ecommerce/recoveryCoupon";
import { sucursalesMarca } from "./db";

export async function validarCuponCampana(code: string, restaurantId: string): Promise<Result> {
  let fila: { id: string; restaurantId: string; cuponPct: number | null; cuponVence: Date | null } | undefined;
  try {
    const rs = await prisma.$queryRaw<{ id: string; restaurantId: string; cuponPct: number | null; cuponVence: Date | null }[]>`
      SELECT "id","restaurantId","cuponPct","cuponVence" FROM "CampanaEnvio" WHERE "cupon" = ${code} AND "estado" IN ('enviado','demo') LIMIT 1`;
    fila = rs[0];
  } catch {
    fila = undefined; // la tabla aún no existe: no hay cupones de campaña
  }
  if (!fila || !fila.cuponPct) return { ok: false, error: "Cupón no encontrado" };
  if (fila.restaurantId !== restaurantId && !(await sucursalesMarca(fila.restaurantId)).includes(restaurantId)) {
    return { ok: false, error: "Este cupón no es válido en esta tienda" };
  }
  if (fila.cuponVence && new Date(fila.cuponVence).getTime() < Date.now()) return { ok: false, error: "Este cupón ya venció" };
  const usado = await prisma.ecommerceCouponUse.count({ where: { couponCode: code } });
  if (usado > 0) return { ok: false, error: "Este cupón ya fue utilizado" };
  const pct = Math.min(100, Math.max(1, fila.cuponPct));
  return {
    ok: true,
    coupon: {
      id: fila.id, code, type: "discount", label: `${pct}% de descuento`, freeProductId: null,
      discountType: "percent", discountValue: pct, maxDiscountAmount: null, discountIncludesDelivery: false,
    },
  };
}

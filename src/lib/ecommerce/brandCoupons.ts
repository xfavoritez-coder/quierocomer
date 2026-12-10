import { prisma } from "@/lib/prisma";
import { parseCoupons, type Coupon } from "@/lib/ecommerce/coupons";
import { resolveBrandIds } from "@/lib/ecommerce/client-segmentation";

/**
 * Cupones de tienda de TODA la marca (todas las sucursales con el mismo brandSlug).
 * Las DEFINICIONES se comparten entre sucursales; los LÍMITES de uso se cuentan
 * por sucursal (eso lo hace cada endpoint con EcommerceCouponUse, no aquí).
 *
 * Locales sin brandSlug = marca independiente → solo sus propios cupones.
 * Dedupe por código: si dos sucursales tuvieran el mismo código, gana el habilitado.
 */
export async function loadBrandCoupons(restaurantId: string): Promise<Coupon[]> {
  const ids = await resolveBrandIds(restaurantId);
  const rs = await prisma.restaurant.findMany({
    where: { id: { in: ids } },
    select: { ecommerceCoupons: true },
  });
  if (rs.length <= 1) return parseCoupons(rs[0]?.ecommerceCoupons);

  const byCode = new Map<string, Coupon>();
  for (const r of rs) {
    for (const c of parseCoupons(r.ecommerceCoupons)) {
      const prev = byCode.get(c.code);
      if (!prev || (!prev.isEnabled && c.isEnabled)) byCode.set(c.code, c);
    }
  }
  return [...byCode.values()];
}

/** Un cupón de marca por código (o null). */
export async function findBrandCoupon(restaurantId: string, code: string): Promise<Coupon | null> {
  const normal = String(code).toUpperCase().trim();
  return (await loadBrandCoupons(restaurantId)).find((c) => c.code === normal) || null;
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validateCoupon, computeDiscount } from "@/lib/ecommerce/coupons";
import { customerHasPriorOrders } from "@/lib/ecommerce/couponUse";
import { findBrandCoupon } from "@/lib/ecommerce/brandCoupons";
import { isRecoveryCouponCode, validateRecoveryCoupon } from "@/lib/ecommerce/recoveryCoupon";

export const runtime = "nodejs";

/**
 * POST /api/ecommerce/coupons/validate
 * Body: { restaurantSlug|restaurantId, code, subtotal, orderType, phone? }
 * Valida el cupón (vigencia, aplicabilidad, mínimo, usos) y devuelve el descuento.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { restaurantSlug, restaurantId, code, subtotal, deliveryFee, orderType, phone, email, fromApp } = body as {
      restaurantSlug?: string; restaurantId?: string; code?: string; subtotal?: number; deliveryFee?: number; orderType?: string; phone?: string; email?: string; fromApp?: boolean;
    };
    if ((!restaurantSlug && !restaurantId) || !code) return NextResponse.json({ valid: false, error: "Datos incompletos" });

    const restaurant = await (restaurantId
      ? prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { id: true, ecommerceEnabled: true, ecommerceCoupons: true } })
      : prisma.restaurant.findUnique({ where: { slug: restaurantSlug! }, select: { id: true, ecommerceEnabled: true, ecommerceCoupons: true } }));
    if (!restaurant || !restaurant.ecommerceEnabled) return NextResponse.json({ valid: false, error: "Tienda no disponible" });

    const normalCode = String(code).toUpperCase().trim();
    // Cupones de tienda compartidos por marca (mismo brandSlug). Las definiciones
    // valen en todas las sucursales; los límites de uso se cuentan por sucursal.
    const coupon = await findBrandCoupon(restaurant.id, normalCode);

    // Cupones de recuperación (VUELVE-*): viven en RecoveryEnrollment, no en el JSON.
    // Misma validación que el checkout (misma marca + un solo uso).
    if (!coupon && isRecoveryCouponCode(normalCode)) {
      const r = await validateRecoveryCoupon(normalCode, restaurant.id);
      if (!r.ok) return NextResponse.json({ valid: false, error: r.error });
      return NextResponse.json({ valid: true, discount: computeDiscount(r.coupon, Number(subtotal) || 0, Number(deliveryFee) || 0), coupon: r.coupon });
    }

    if (!coupon) return NextResponse.json({ valid: false, error: "Cupón no encontrado" });

    const oType = orderType === "DELIVERY" ? "DELIVERY" : "PICKUP";
    const base = validateCoupon(coupon, { subtotal: Number(subtotal) || 0, orderType: oType, fromApp: fromApp === true });
    if (!base.valid) return NextResponse.json({ valid: false, error: base.error });

    // Usos totales
    if (coupon.maxUses) {
      const used = await prisma.ecommerceCouponUse.count({ where: { restaurantId: restaurant.id, couponCode: coupon.code } });
      if (used >= coupon.maxUses) return NextResponse.json({ valid: false, error: "Este cupón ya llegó al límite de usos" });
    }
    // Usos por usuario (por teléfono)
    if (coupon.maxUsesPerUser && phone) {
      const usedByUser = await prisma.ecommerceCouponUse.count({ where: { restaurantId: restaurant.id, couponCode: coupon.code, customerPhone: phone } });
      if (usedByUser >= coupon.maxUsesPerUser) return NextResponse.json({ valid: false, error: "Ya usaste este cupón el máximo de veces" });
    }
    // Solo primera compra: se rechaza si el teléfono o el correo ya tienen pedidos.
    // Sin ninguno de los dos se deja pasar aquí (preview) — el checkout lo vuelve a
    // validar con el teléfono y correo finales.
    if (coupon.firstOrderOnly && (phone || email) && (await customerHasPriorOrders(restaurant.id, phone, email))) {
      return NextResponse.json({ valid: false, error: "Este cupón solo aplica en tu primera compra 🎉" });
    }

    const discount = computeDiscount(coupon, Number(subtotal) || 0, Number(deliveryFee) || 0);
    return NextResponse.json({
      valid: true,
      discount,
      coupon: {
        id: coupon.id, code: coupon.code, type: coupon.type, label: coupon.label, freeProductId: coupon.freeProductId,
        discountType: coupon.discountType, discountValue: coupon.discountValue,
        maxDiscountAmount: coupon.maxDiscountAmount, discountIncludesDelivery: coupon.discountIncludesDelivery,
      },
    });
  } catch (e) {
    console.error("[ecommerce/coupons/validate]", e);
    return NextResponse.json({ valid: false, error: "Error al validar" });
  }
}

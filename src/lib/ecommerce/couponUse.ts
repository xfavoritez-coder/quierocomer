import { prisma } from "@/lib/prisma";
import { normalizePhoneCL } from "@/lib/ecommerce/phoneCL";

/**
 * True si el cliente ya tiene al menos un pedido online real en esta sucursal —
 * para cupones de "solo primera compra". Identifica al cliente por teléfono O por
 * correo (el correo va verificado y siempre se pide al canjear un cupón, así que
 * detecta al cliente aunque cambie de número). Un pedido cuenta si su pago no está
 * fallido y no fue cancelado. Sin teléfono ni correo no se puede saber: se deja
 * pasar (igual que el límite de usos por usuario).
 */
export async function customerHasPriorOrders(
  restaurantId: string,
  phone: string | null | undefined,
  email?: string | null | undefined,
): Promise<boolean> {
  const p = (phone ?? "").trim();
  const e = (email ?? "").trim();
  const or: Array<Record<string, unknown>> = [];
  if (p) or.push({ customerPhone: normalizePhoneCL(p) || p });
  if (e) or.push({ customerEmail: { equals: e, mode: "insensitive" } });
  if (or.length === 0) return false;
  const n = await prisma.onlineOrder.count({
    where: { restaurantId, paymentStatus: { not: "failed" }, status: { not: "CANCELLED" }, OR: or },
  });
  return n > 0;
}

/**
 * Registra el uso de un cupón para una orden, de forma idempotente (a lo sumo un
 * registro por orderId). Se llama al CONFIRMARSE el pago (online) o al crear el
 * pedido (offline) — nunca en pagos online pendientes, para no "quemar" el cupón
 * si el cliente abandona el pago.
 */
export async function registerCouponUse(order: {
  id: string;
  restaurantId: string;
  couponCode: string | null;
  customerPhone: string | null;
}): Promise<void> {
  if (!order.couponCode) return;
  try {
    const exists = await prisma.ecommerceCouponUse.findFirst({ where: { orderId: order.id }, select: { id: true } });
    if (exists) return;
    await prisma.ecommerceCouponUse.create({
      data: {
        restaurantId: order.restaurantId,
        couponCode: order.couponCode,
        orderId: order.id,
        customerPhone: (order.customerPhone ?? "").trim(),
      },
    });
    // Cupón de recuperación (VUELVE-*): el cliente volvió usando el cupón → marcarlo
    // como recuperado ya (no esperar la atribución del cron diario).
    if (order.couponCode.toUpperCase().startsWith("VUELVE-")) {
      await prisma.recoveryEnrollment.updateMany({
        where: { couponCode: order.couponCode.toUpperCase(), automation: "recovery_incentive", convertedAt: null },
        // Con el pedido: así el aviso y la pantalla saben cuánto pagó.
        data: { status: "converted", convertedAt: new Date(), convertedOrderId: order.id },
      });
    }
  } catch {
    /* best-effort: los límites de uso no deben bloquear la confirmación del pago */
  }
}

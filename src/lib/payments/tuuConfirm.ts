import { prisma } from "@/lib/prisma";
import { tuuSettingsFor, tuuVerify } from "@/lib/payments/tuu";
import { dispatchOrderToPos } from "@/lib/ecommerce/pos";
import { mirrorOnlineOrderToCentro } from "@/lib/ecommerce/centroMirror";
import { registerCouponUse } from "@/lib/ecommerce/couponUse";
import { sendOrderStatusEmail } from "@/lib/ecommerce/orderEmails";
import { notifyNewEcommerceOrder } from "@/lib/ecommerce/notifyOrder";

export interface TuuConfirmResult {
  ok: boolean;        // firma válida y pedido encontrado (procesable)
  paid: boolean;      // el pago quedó confirmado
  orderId?: string;
  result?: string;    // x_result recibido (completed/failed/pending)
  error?: string;
}

/**
 * Procesa una notificación de TUU (callback server-to-server o retorno del
 * navegador). Ambos traen los mismos parámetros `x_` firmados. Verifica la firma
 * con la llave del local, valida monto/referencia y, si el resultado es
 * `completed`, marca la orden pagada y la envía al POS. Idempotente.
 *
 * `params` debe contener todos los campos `x_` recibidos (incluyendo x_signature).
 */
export async function confirmTuuPayment(params: Record<string, string>): Promise<TuuConfirmResult> {
  const reference = (params.x_reference || "").trim();
  if (!reference) return { ok: false, paid: false, error: "Falta x_reference" };

  const order = await prisma.onlineOrder.findUnique({
    where: { id: reference },
    include: { restaurant: { select: { ecommerceConfig: true } } },
  });
  if (!order) return { ok: false, paid: false, error: "Pedido no encontrado" };

  // Solo procesamos pedidos que realmente iniciaron pago con TUU.
  if (order.paymentGateway !== "tuu") return { ok: false, paid: false, orderId: order.id, error: "Pedido no es de TUU" };

  const settings = tuuSettingsFor(order.restaurant);
  if (!settings.secretKey) return { ok: false, paid: false, orderId: order.id, error: "TUU no configurado" };

  // Firma inválida → no confiamos en la notificación.
  if (!tuuVerify(params, settings.secretKey)) return { ok: false, paid: false, orderId: order.id, error: "Firma inválida" };

  // El monto notificado debe coincidir con el del pedido (anti-manipulación).
  const notifiedAmount = Math.round(Number(params.x_amount));
  if (!Number.isFinite(notifiedAmount) || notifiedAmount !== Math.round(order.total)) {
    return { ok: false, paid: false, orderId: order.id, error: "Monto no coincide" };
  }

  const result = (params.x_result || "").trim().toLowerCase();

  // Idempotencia: si ya está pagado, no reprocesar.
  if (order.paymentStatus === "paid") return { ok: true, paid: true, orderId: order.id, result };

  if (result === "completed") {
    await prisma.onlineOrder.update({ where: { id: order.id }, data: { paymentStatus: "paid", paidAt: new Date(), status: "ACCEPTED" } });
    await registerCouponUse(order);
    void sendOrderStatusEmail(order.id, "ACCEPTED");
    // Programado: queda pagado pero NO se despacha; el cron lo libera a su hora.
    if (!order.scheduledFor || order.scheduledReleasedAt) {
      await dispatchOrderToPos(order.id, { channel: "web" }).catch((e) => console.error("[tuuConfirm] POS:", e));
      await mirrorOnlineOrderToCentro(order.id, "web").catch((e) => console.error("[tuuConfirm] mirror:", e));
      if (order.source === "ecommerce") notifyNewEcommerceOrder({ id: order.id, restaurantId: order.restaurantId, customerName: order.customerName, total: order.total, orderType: order.orderType }).catch(() => {});
    }
    return { ok: true, paid: true, orderId: order.id, result };
  }

  if (result === "failed") {
    if (order.paymentStatus === "pending") {
      await prisma.onlineOrder.update({ where: { id: order.id }, data: { paymentStatus: "failed" } }).catch(() => {});
    }
    return { ok: true, paid: false, orderId: order.id, result };
  }

  // pending u otro: no cambiamos el estado.
  return { ok: true, paid: false, orderId: order.id, result };
}

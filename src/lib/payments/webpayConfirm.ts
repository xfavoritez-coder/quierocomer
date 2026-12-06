import { prisma } from "@/lib/prisma";
import { webpayStatus, webpayConfirm, webpaySettingsFor } from "@/lib/payments/webpay";
import { dispatchOrderToPos } from "@/lib/ecommerce/pos";
import { mirrorOnlineOrderToCentro } from "@/lib/ecommerce/centroMirror";
import { registerCouponUse } from "@/lib/ecommerce/couponUse";
import { sendOrderStatusEmail } from "@/lib/ecommerce/orderEmails";
import { notifyNewEcommerceOrder } from "@/lib/ecommerce/notifyOrder";
import { autoCancelIfAfterHours } from "@/lib/ecommerce/autoCancelAfterHours";

/**
 * Red de seguridad para Webpay (análogo a confirmFlowPayment para Flow).
 * Si una orden sigue "por pagar" pero su transacción en Transbank ya está
 * autorizada —porque el POST de retorno nunca llegó o se perdió a mitad de camino
 * (el navegador del cliente se cerró / se le cayó la señal)— la confirma y la
 * procesa (POS, espejo, email). Idempotente: corta si ya está pagada y el despacho
 * al POS tiene su propio lock atómico anti-duplicado.
 *
 * Estrategia en 2 pasos, segura ante dobles llamadas (la página hace polling):
 *   1) status(): consulta SIN capturar. Cubre el caso en que el retorno SÍ confirmó
 *      en Transbank pero nuestra BD no alcanzó a reflejarlo (o el commit ya ocurrió).
 *   2) Si en Transbank aún no está confirmada (INITIALIZED), recién ahí intentamos
 *      commit() para capturar el pago mientras la ventana siga abierta.
 */
export async function confirmWebpayPayment(token: string | null): Promise<boolean> {
  if (!token) return false;
  const order = await prisma.onlineOrder.findFirst({
    where: { webpayToken: token },
    include: { restaurant: { select: { ecommerceConfig: true } } },
  });
  if (!order) return false;
  if (order.paymentStatus === "paid") return true;
  if (order.paymentStatus === "failed") return false;
  // Ya anulado/reembolsado (p. ej. por la anulación automática fuera de horario): no
  // volver a confirmar ni re-despachar aunque Transbank reporte la tx como autorizada.
  if (order.paymentStatus === "refunding" || order.paymentStatus === "refunded" || order.paymentStatus === "partial_refund" || order.status === "CANCELLED") return false;

  const settings = webpaySettingsFor({ ecommerceConfig: order.restaurant.ecommerceConfig });

  // 1) Estado actual en Transbank (sin capturar).
  let res = await webpayStatus(token, settings);
  // 2) Si todavía no está confirmada (el retorno nunca hizo el commit), lo hacemos
  //    acá. Solo si status la reporta no-autorizada y aún capturable (INITIALIZED).
  if (res.ok && !res.authorized && (res.status === "INITIALIZED" || res.status == null)) {
    res = await webpayConfirm(token, settings);
  }
  if (!(res.ok && res.authorized)) return false;

  // Captura confirmada → marcar pagada + procesar (mismo flujo que el retorno).
  await prisma.onlineOrder.update({
    where: { id: order.id },
    data: { paymentStatus: "paid", paidAt: new Date(), status: "ACCEPTED", webpayPaymentType: res.paymentTypeCode ?? null },
  });
  const dispatchNow = !order.scheduledFor || order.scheduledReleasedAt;
  // Anulación automática fuera de horario: reembolsa + anula + avisa al cliente y
  // corta acá (sin cupón, sin correo de confirmación ni despacho al POS).
  if (dispatchNow && (await autoCancelIfAfterHours(order.id))) return true;
  await registerCouponUse(order);
  void sendOrderStatusEmail(order.id, "ACCEPTED");
  // Programado: queda pagado pero NO se despacha; el cron lo libera a su hora.
  if (dispatchNow) {
    await dispatchOrderToPos(order.id, { channel: "web" }).catch((e) => console.error("[webpayConfirm] POS:", e));
    await mirrorOnlineOrderToCentro(order.id, "web").catch((e) => console.error("[webpayConfirm] mirror:", e));
    if (order.source === "ecommerce") notifyNewEcommerceOrder({ id: order.id, restaurantId: order.restaurantId, customerName: order.customerName, total: order.total, orderType: order.orderType }).catch(() => {});
  }
  return true;
}

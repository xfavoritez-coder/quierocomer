import { prisma } from "@/lib/prisma";
import { esLocalDemo } from "@/lib/cuentaDemo";
import { sendAdminEmail, orderAcceptedEmailHtml, orderInDeliveryEmailHtml, orderCancelledRefundEmailHtml } from "@/lib/email/sendAdminEmail";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";

export type OrderEmailStatus = "ACCEPTED" | "IN_DELIVERY" | "READY";

/**
 * Envía al cliente el correo de estado del pedido (con el nombre del restaurante
 * en el asunto y el cuerpo, y el link de seguimiento en vivo). Best-effort:
 * nunca lanza. Se usa tanto al confirmarse el pedido (ACCEPTED) como en los
 * cambios de estado desde el panel.
 */
export async function sendOrderStatusEmail(orderId: string, status: OrderEmailStatus): Promise<void> {
  try {
    const order = await prisma.onlineOrder.findUnique({
      where: { id: orderId },
      select: {
        id: true, orderNumber: true, customerName: true, customerEmail: true, total: true, orderType: true, restaurantId: true,
        restaurant: { select: { name: true, orderingWaitTime: true, logoUrl: true, cartaAccentColor: true, ecommerceStoreConfig: true } },
      },
    });
    if (!order?.customerEmail) return;
    if (await esLocalDemo(order.restaurantId)) return; // local demo: sin correos reales

    const restaurantName = order.restaurant?.name ?? "";
    const rn = restaurantName || "el local";
    const orderNumber = String(order.orderNumber ?? order.id.slice(-6));
    const trackingUrl = `https://quierocomer.com/pedido/${order.id}`;
    const estimatedTime = order.restaurant?.orderingWaitTime ?? null;
    const storeCfg = parseStoreConfig(order.restaurant?.ecommerceStoreConfig, { accent: order.restaurant?.cartaAccentColor });
    // Si el local desactivó el correo de seguimiento, no se envía.
    if (!storeCfg.trackingEmailEnabled) return;
    const logoUrl = storeCfg.storeLogoUrl ?? order.restaurant?.logoUrl ?? null;
    const primaryColor = storeCfg.primaryColor ?? null;
    const fromSender = restaurantName ? `${restaurantName} <hola@quierocomer.cl>` : undefined;

    const opts =
      status === "ACCEPTED"
        ? {
            subject: `Pedido #${orderNumber} confirmado · ${rn} ✅`,
            html: orderAcceptedEmailHtml({
              customerName: order.customerName,
              restaurantName,
              total: order.total,
              orderType: order.orderType,
              orderNumber,
              estimatedTime,
              trackingUrl,
              logoUrl,
              primaryColor,
            }),
          }
        : {
            subject:
              status === "IN_DELIVERY"
                ? `Pedido #${orderNumber} en camino · ${rn} 🛵`
                : `Pedido #${orderNumber} listo · ${rn} ✅`,
            html: orderInDeliveryEmailHtml({
              customerName: order.customerName,
              restaurantName,
              total: order.total,
              orderType: order.orderType,
              orderNumber,
              estimatedTime,
              logoUrl,
              primaryColor,
            }),
          };

    await sendAdminEmail({ to: order.customerEmail, ...opts, from: fromSender, purpose: "order" });
  } catch (err) {
    console.error(`[orderEmails] envío falló para ${orderId}:`, err instanceof Error ? err.message : err);
  }
}

/**
 * Avisa al cliente que su pedido se anuló y se le reembolsó el total (porque el
 * pago se confirmó con la tienda ya cerrada). Es un correo TRANSACCIONAL sobre
 * su dinero, así que se envía aunque el local tenga apagado el correo de
 * seguimiento (trackingEmailEnabled). Best-effort: nunca lanza.
 */
export async function sendOrderCancelledRefundEmail(orderId: string): Promise<void> {
  try {
    const order = await prisma.onlineOrder.findUnique({
      where: { id: orderId },
      select: {
        id: true, orderNumber: true, customerName: true, customerEmail: true, total: true, restaurantId: true,
        restaurant: { select: { name: true, logoUrl: true, cartaAccentColor: true, ecommerceStoreConfig: true } },
      },
    });
    if (!order?.customerEmail) return;
    if (await esLocalDemo(order.restaurantId)) return; // local demo: sin correos reales

    const restaurantName = order.restaurant?.name ?? "";
    const rn = restaurantName || "el local";
    const orderNumber = String(order.orderNumber ?? order.id.slice(-6));
    const storeCfg = parseStoreConfig(order.restaurant?.ecommerceStoreConfig, { accent: order.restaurant?.cartaAccentColor });
    const logoUrl = storeCfg.storeLogoUrl ?? order.restaurant?.logoUrl ?? null;
    const primaryColor = storeCfg.primaryColor ?? null;
    const fromSender = restaurantName ? `${restaurantName} <hola@quierocomer.cl>` : undefined;

    await sendAdminEmail({
      to: order.customerEmail,
      subject: `Pedido #${orderNumber} anulado y reembolsado · ${rn}`,
      html: orderCancelledRefundEmailHtml({
        customerName: order.customerName,
        restaurantName,
        total: order.total,
        orderNumber,
        logoUrl,
        primaryColor,
      }),
      from: fromSender,
      purpose: "order",
    });
  } catch (err) {
    console.error(`[orderEmails] correo de anulación/reembolso falló para ${orderId}:`, err instanceof Error ? err.message : err);
  }
}

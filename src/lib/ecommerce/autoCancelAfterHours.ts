// ═══════════════════════════════════════════════════════════
//  Anulación automática de pedidos fuera de horario.
//
//  Caso: un cliente agrega al carrito a las 21:59, el local cierra a las 22:00
//  y el pago (Webpay) se confirma a las 22:01 → el pedido llegaría a la cocina
//  con el local ya cerrado. Si el local activó la opción, en vez de dejar entrar
//  ese pedido lo ANULAMOS y le REEMBOLSAMOS el total al cliente de forma
//  automática, le avisamos por correo, y el pedido solo queda en el HISTORIAL
//  del POS (marcado anulado + reembolsado), nunca en el board activo.
//
//  Solo aplica a pedidos pagados con Webpay (es el único medio con el que
//  sabemos reembolsar automáticamente) y solo si el local habilitó la opción
//  (ecommerceStoreConfig.autoCancelAfterHours). Si el reembolso falla, NO se
//  anula: el pedido sigue su curso normal para que el local lo resuelva a mano.
// ═══════════════════════════════════════════════════════════
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { webpayRefund, webpaySettingsFor } from "@/lib/payments/webpay";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { parseHours, getOpenStatus } from "@/lib/ecommerce/hours";
import { mirrorOnlineOrderToCentro } from "@/lib/ecommerce/centroMirror";
import { sendOrderCancelledRefundEmail } from "@/lib/ecommerce/orderEmails";

// El detalle del POS lo muestra como "Anulado · <motivo>", así que el motivo no
// empieza con "Anulado" para no repetir.
const CANCEL_REASON = "Reembolsado automáticamente: pedido ingresado fuera del horario de atención.";

/**
 * Si corresponde, anula y reembolsa automáticamente un pedido cuyo pago se
 * confirmó con la tienda ya cerrada. Devuelve `true` si lo anuló (el caller debe
 * SALTARSE el despacho normal al POS/correo de confirmación), `false` si no
 * aplicó o si el reembolso falló (el caller sigue con el flujo normal).
 *
 * Best-effort: nunca lanza.
 */
export async function autoCancelIfAfterHours(orderId: string): Promise<boolean> {
  try {
    const order = await prisma.onlineOrder.findUnique({
      where: { id: orderId },
      select: {
        id: true, total: true, status: true, paymentStatus: true, paymentGateway: true,
        webpayToken: true, scheduledFor: true, scheduledReleasedAt: true, statusHistory: true,
        restaurant: { select: { ecommerceHours: true, ecommerceStoreConfig: true, ecommerceConfig: true } },
      },
    });
    if (!order) return false;

    // Solo pedidos Webpay pagados (único medio con reembolso automático).
    if (order.paymentGateway !== "webpay" || !order.webpayToken) return false;
    if (order.paymentStatus !== "paid") return false;
    if (order.status === "CANCELLED") return false;
    // Programado: es un pedido querido para más tarde; lo libera el cron a su hora.
    if (order.scheduledFor && !order.scheduledReleasedAt) return false;

    // ¿El local habilitó la anulación automática fuera de horario?
    const storeCfg = parseStoreConfig(order.restaurant?.ecommerceStoreConfig);
    if (!storeCfg.autoCancelAfterHours) return false;

    // ¿La tienda está CERRADA ahora mismo (según el horario semanal)? Si el local no
    // tiene horario activado (siempre abierto), getOpenStatus.open = true → no aplica.
    const open = getOpenStatus(parseHours(order.restaurant?.ecommerceHours)).open;
    if (open) return false;

    // ── Candado atómico: solo UN proceso reembolsa (el retorno de Webpay y la red de
    // seguridad por polling pueden correr casi a la vez). Pasamos "paid" → "refunding".
    const claim = await prisma.onlineOrder.updateMany({
      where: { id: orderId, paymentStatus: "paid" },
      data: { paymentStatus: "refunding" },
    });
    if (claim.count === 0) {
      // Otro proceso ya lo tomó. Si quedó en estado de reembolso/anulación, ese
      // proceso se encarga → el caller NO debe despachar.
      const cur = await prisma.onlineOrder.findUnique({ where: { id: orderId }, select: { paymentStatus: true, status: true } });
      return cur?.paymentStatus === "refunding" || cur?.paymentStatus === "refunded" || cur?.paymentStatus === "partial_refund" || cur?.status === "CANCELLED";
    }

    // Reembolso TOTAL vía Transbank (fuente de verdad del dinero). Las credenciales
    // Webpay son las del local que recibió el pago (order.restaurant = marca de origen).
    const amount = Math.round(order.total);
    const res = await webpayRefund(order.webpayToken, amount, webpaySettingsFor({ ecommerceConfig: order.restaurant?.ecommerceConfig }));
    if (!res.ok) {
      // No se pudo reembolsar → revertir a "paid" y dejar que el flujo normal lo maneje
      // (el local lo verá en su board y decidirá qué hacer). NO anulamos a ciegas.
      await prisma.onlineOrder.update({ where: { id: orderId }, data: { paymentStatus: "paid" } }).catch(() => {});
      console.error(`[autoCancelAfterHours] reembolso falló para ${orderId}:`, res.error || "sin detalle");
      return false;
    }

    // Reembolsado → anular el pedido. Queda CANCELLED + refunded con el motivo.
    const hist = Array.isArray(order.statusHistory) ? (order.statusHistory as unknown[]) : [];
    hist.push({ status: "PAYMENT_LOG", type: "REFUND_LOG", ts: new Date().toISOString(), amount, refundType: res.type || null, full: true, source: "auto-after-hours", reason: CANCEL_REASON });
    await prisma.onlineOrder.update({
      where: { id: orderId },
      data: {
        paymentStatus: "refunded",
        status: "CANCELLED",
        cancellationReason: CANCEL_REASON,
        statusHistory: hist as unknown as Prisma.InputJsonValue,
      },
    });

    // Registro en el historial del POS (board del local que prepara estos pedidos):
    // se crea YA anulado, así solo aparece en "Historial" marcado anulado + reembolsado.
    await mirrorOnlineOrderToCentro(orderId, "web", { canceled: { reason: CANCEL_REASON } }).catch((e) =>
      console.error(`[autoCancelAfterHours] espejo historial falló para ${orderId}:`, e),
    );

    // Aviso al cliente: pedido anulado + dinero reembolsado.
    await sendOrderCancelledRefundEmail(orderId).catch(() => {});

    console.log(`[autoCancelAfterHours] pedido ${orderId} anulado y reembolsado ($${amount}) por ingreso fuera de horario`);
    return true;
  } catch (err) {
    console.error(`[autoCancelAfterHours] error inesperado para ${orderId}:`, err instanceof Error ? err.message : err);
    return false;
  }
}

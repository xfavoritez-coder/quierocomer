// ═══════════════════════════════════════════════════════════
//  Sincroniza el estado del OnlineOrder (ecommerce/manual) según
//  cómo se mueva su pedido en el Centro de pedidos (PosOrder).
//  Así la página /panel/ecommerce/pedidos refleja el avance real:
//  Activos = no entregados; Historial = todos.
//
//  Vínculo PosOrder → OnlineOrder:
//   - Espejo (local sin POS): PosOrder.externalId = "oo-<onlineOrderId>".
//   - POS Toteat: OnlineOrder.toteatOrderId === PosOrder.externalId (best-effort).
// ═══════════════════════════════════════════════════════════
import { prisma } from "@/lib/prisma";

export const STAGE_TO_STATUS: Record<string, string> = {
  preparing: "PREPARING",
  ready: "READY",
  out_for_delivery: "IN_DELIVERY",
  delivered: "DONE",
};

export async function syncOnlineOrderFromPos(
  posOrder: { restaurantId: string; externalId: string; opsStage: string; posStatus?: string | null; rawPayload?: unknown },
  opts?: { emailOnCancel?: boolean },
): Promise<void> {
  try {
    let onlineId: string | null = null;
    if (posOrder.externalId.startsWith("oo-")) {
      onlineId = posOrder.externalId.slice(3);
    } else {
      const oo = await prisma.onlineOrder.findFirst({
        where: { restaurantId: posOrder.restaurantId, toteatOrderId: posOrder.externalId },
        select: { id: true },
      });
      onlineId = oo?.id ?? null;
    }
    if (!onlineId) return;

    const status = posOrder.posStatus === "canceled" ? "CANCELLED" : STAGE_TO_STATUS[posOrder.opsStage];
    if (!status) return;

    const current = await prisma.onlineOrder.findUnique({ where: { id: onlineId }, select: { status: true, statusHistory: true, orderType: true } });
    if (!current || current.status === status) return; // sin cambios

    const history = Array.isArray(current.statusHistory) ? (current.statusHistory as any[]) : [];
    // Extraer motivo de cancelación del PosOrder.rawPayload.posCancel.reason
    const cancelReason = status === "CANCELLED" && posOrder.rawPayload && typeof posOrder.rawPayload === "object"
      ? (posOrder.rawPayload as any)?.posCancel?.reason || null : null;
    await prisma.onlineOrder.update({
      where: { id: onlineId },
      data: {
        status,
        statusHistory: [...history, { status, ts: new Date().toISOString() }] as unknown as object,
        ...(cancelReason ? { cancellationReason: cancelReason } : {}),
      },
    });
    // Push al cliente (PWA) con el cambio de estado.
    void import("@/lib/ecommerce/orderStatusPush").then((m) => m.sendOrderStatusPush(onlineId, status)).catch(() => {});
    // Anulación manual desde el Centro de pedidos: correo al cliente (solo si el
    // caller lo pide; los webhooks de proveedores NO lo piden para no duplicar).
    if (status === "CANCELLED" && opts?.emailOnCancel) {
      const oid = onlineId;
      void import("@/lib/ecommerce/orderEmails").then((m) => m.sendOrderCancelledEmail(oid)).catch(() => {});
    }
    // Retiro LISTO / Delivery EN REPARTO: correo al cliente. Se dispara aquí
    // gestione quien gestione el pedido (board POS, KDS, repartidor o courier),
    // y como el panel escribe su espejo con prisma directo no hay doble envío.
    if ((status === "READY" && current.orderType === "PICKUP") || (status === "IN_DELIVERY" && current.orderType === "DELIVERY")) {
      const oid = onlineId;
      void import("@/lib/ecommerce/orderEmails").then((m) => m.sendOrderStatusEmail(oid, status as "READY" | "IN_DELIVERY")).catch(() => {});
    }
  } catch { /* best-effort */ }
}

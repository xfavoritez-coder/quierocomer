import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPlatformSetting } from "@/lib/platformSettings";
import { parseTrackingTexts } from "@/lib/ecommerce/trackingTexts";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { datosTransferenciaDe, linkComprobante } from "@/lib/ecommerce/transferencia";
import { pixelConMarca } from "@/lib/meta/pixelMarca";
import { confirmFlowPayment } from "@/lib/payments/flowConfirm";
import { confirmWebpayPayment } from "@/lib/payments/webpayConfirm";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  const { orderId } = await params;
  if (!orderId) return NextResponse.json({ error: "orderId required" }, { status: 400 });

  const order = await prisma.onlineOrder.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      restaurantId: true,
      orderNumber: true,
      customerName: true,
      orderType: true,
      deliveryAddress: true,
      paymentMethod: true,
      paymentStatus: true,
      paymentGateway: true,
      flowToken: true,
      webpayToken: true,
      items: true,
      total: true,
      notes: true,
      cancellationReason: true,
      status: true,
      statusHistory: true,
      scheduledFor: true,
      createdAt: true,
      updatedAt: true,
      restaurant: {
        select: {
          name: true,
          slug: true,
          logoUrl: true,
          orderingWaitTime: true,
          whatsapp: true,
          phone: true,
          address: true,
          cartaColorMode: true,
          cartaAccentColor: true,
          ecommerceStoreConfig: true,
        },
      },
    },
  });

  if (!order) return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });

  let status = order.status;
  let statusHistory = Array.isArray(order.statusHistory) ? (order.statusHistory as unknown[]) : [];
  let paymentStatus = order.paymentStatus;

  // Red de seguridad para Flow (Apple/Google Pay liquidan async): si la orden es
  // de gateway Flow y sigue sin pagar, re-consultamos Flow en cada polling del
  // seguimiento. Así un pago que confirma tarde se auto-marca en segundos aunque
  // el webhook/return no haya llegado. Idempotente (confirmFlowPayment corta si ya
  // está pagado) y acotado a la ventana pendiente.
  if (order.paymentGateway === "flow" && order.flowToken && paymentStatus !== "paid" && paymentStatus !== "failed") {
    const paid = await confirmFlowPayment(order.flowToken).catch(() => false);
    if (paid) {
      const fresh = await prisma.onlineOrder.findUnique({ where: { id: order.id }, select: { paymentStatus: true, status: true, statusHistory: true } });
      if (fresh) {
        paymentStatus = fresh.paymentStatus;
        status = fresh.status;
        statusHistory = Array.isArray(fresh.statusHistory) ? (fresh.statusHistory as unknown[]) : statusHistory;
      }
    }
  }

  // Red de seguridad para Webpay: si el POST de retorno de Transbank nunca llegó
  // (el navegador del cliente se cerró / perdió señal), el pedido se queda "por
  // pagar" aunque el pago esté autorizado. Al abrir el seguimiento re-consultamos
  // Transbank y, si corresponde, lo confirmamos y procesamos. Así la pantalla "aún
  // no confirmamos tu pago… se actualizará en unos segundos" se cumple también para
  // Webpay (antes solo Flow se auto-curaba). Idempotente.
  if (order.paymentGateway === "webpay" && order.webpayToken && paymentStatus !== "paid" && paymentStatus !== "failed") {
    const paid = await confirmWebpayPayment(order.webpayToken).catch(() => false);
    if (paid) {
      const fresh = await prisma.onlineOrder.findUnique({ where: { id: order.id }, select: { paymentStatus: true, status: true, statusHistory: true } });
      if (fresh) {
        paymentStatus = fresh.paymentStatus;
        status = fresh.status;
        statusHistory = Array.isArray(fresh.statusHistory) ? (fresh.statusHistory as unknown[]) : statusHistory;
      }
    }
  }

  // Auto-avance: si el local lo activó, al abrir el seguimiento el pedido pasa
  // de ACCEPTED a PREPARING (solo una vez; después queda en PREPARING).
  try {
    const cfg = parseStoreConfig(order.restaurant.ecommerceStoreConfig);
    if (cfg.autoPreparingOnTrack && status === "ACCEPTED") {
      status = "PREPARING";
      statusHistory = [...statusHistory, { status: "PREPARING", ts: new Date().toISOString(), auto: "track" }];
      await prisma.onlineOrder.update({ where: { id: order.id }, data: { status, statusHistory: statusHistory as unknown as object } });
    }
  } catch { /* noop: no bloquear el seguimiento por esto */ }

  // Textos configurables del seguimiento (superadmin en /admin/ajustes)
  let trackingTexts;
  try {
    const raw = await getPlatformSetting("tracking_texts");
    trackingTexts = parseTrackingTexts(raw ? JSON.parse(raw) : null);
  } catch {
    trackingTexts = parseTrackingTexts(null);
  }

  const storeCfg = parseStoreConfig(order.restaurant.ecommerceStoreConfig);

  return NextResponse.json({
    trackingTexts,
    id: order.id,
    orderNumber: order.orderNumber ?? null,
    restaurantName: order.restaurant.name,
    restaurantLogoUrl: order.restaurant.logoUrl ?? null,
    restaurantFaviconUrl: storeCfg.faviconUrl,
    customerName: order.customerName,
    orderType: order.orderType as "PICKUP" | "DELIVERY",
    items: order.items,
    total: order.total,
    deliveryAddress: order.deliveryAddress ?? null,
    paymentMethod: order.paymentMethod,
    paymentStatus: paymentStatus ?? null,
    paymentGateway: order.paymentGateway ?? null,
    restaurantSlug: order.restaurant.slug,
    status,
    statusHistory,
    scheduledFor: order.scheduledFor ? order.scheduledFor.toISOString() : null,
    notes: order.notes ?? null,
    cancellationReason: order.cancellationReason ?? null,
    estimatedTime: order.restaurant.orderingWaitTime ?? null,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    restaurantPhone: order.restaurant.whatsapp || order.restaurant.phone || null,
    restaurantAddress: storeCfg.hideTrackingAddress ? null : (order.restaurant.address ?? null),
    colorMode: order.restaurant.cartaColorMode ?? "LIGHT",
    accentColor: order.restaurant.cartaAccentColor ?? null,
    // Pixel de Meta (público) para el Purchase del navegador al volver de un pago online (?pagado=1).
    metaPixelId: await pixelConMarca(order.restaurantId, storeCfg.metaPixelId),
    // Transferencia por confirmar (dueño, dic 2026): datos bancarios del local y link para mandar el comprobante.
    ...(order.paymentMethod === "transferencia" && paymentStatus !== "paid" && status !== "CANCELLED" ? (() => {
      const datos = datosTransferenciaDe(order.restaurant.ecommerceStoreConfig);
      return datos ? { transferencia: datos, comprobanteHref: linkComprobante(order.restaurant.whatsapp || order.restaurant.phone, { numero: order.orderNumber, total: order.total, nombre: order.customerName }) } : {};
    })() : {}),
  });
}

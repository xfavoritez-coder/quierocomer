import { NextRequest, NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { webpayConfirm, webpaySettingsFor } from "@/lib/payments/webpay";
import type { Prisma } from "@prisma/client";
import { dispatchOrderToPos } from "@/lib/ecommerce/pos";
import { mirrorOnlineOrderToCentro } from "@/lib/ecommerce/centroMirror";
import { registerCouponUse } from "@/lib/ecommerce/couponUse";
import { sendOrderStatusEmail } from "@/lib/ecommerce/orderEmails";
import { autoCancelIfAfterHours } from "@/lib/ecommerce/autoCancelAfterHours";
import { notifyNewEcommerceOrder } from "@/lib/ecommerce/notifyOrder";
import { parseStoreConfig, storeBasePath } from "@/lib/ecommerce/store-config";
import { fireMetaPurchase } from "@/lib/meta/capi";

export const runtime = "nodejs";
// El cliente se redirige apenas se confirma el pago; el trabajo pesado (Toteat,
// espejo) corre en after(), así que le damos margen para completarse en background.
export const maxDuration = 30;

/**
 * Retorno de Webpay (Transbank redirige aquí por POST tras el pago).
 *  - token_ws presente → confirmamos (commit) y marcamos la orden pagada/fallida.
 *  - TBK_TOKEN sin token_ws → el usuario canceló/abandonó el pago.
 */
// Agrega una entrada de diagnóstico al historial del pedido (no afecta el stepper,
// que solo lee entradas con `status` conocido). Sirve para revisar por pedido el
// motivo real del "Pago fallido".
function withPaymentLog(statusHistory: unknown, entry: Record<string, unknown>): Prisma.InputJsonValue {
  const hist = Array.isArray(statusHistory) ? (statusHistory as unknown[]) : [];
  return [...hist, { status: "PAYMENT_LOG", ts: new Date().toISOString(), ...entry }] as unknown as Prisma.InputJsonValue;
}
const secsSince = (d?: Date | null) => (d ? Math.round((Date.now() - d.getTime()) / 1000) : null);

async function handle(req: NextRequest) {
  const baseUrl = req.nextUrl.origin;

  let tokenWs: string | null = null;
  let tbkToken: string | null = null;
  let tbkOrden: string | null = null;
  let tbkSesion: string | null = null;
  if (req.method === "POST") {
    const form = await req.formData().catch(() => null);
    tokenWs = (form?.get("token_ws") as string) || null;
    tbkToken = (form?.get("TBK_TOKEN") as string) || null;
    tbkOrden = (form?.get("TBK_ORDEN_COMPRA") as string) || null;
    tbkSesion = (form?.get("TBK_ID_SESION") as string) || null;
  } else {
    tokenWs = req.nextUrl.searchParams.get("token_ws");
    tbkToken = req.nextUrl.searchParams.get("TBK_TOKEN");
    tbkOrden = req.nextUrl.searchParams.get("TBK_ORDEN_COMPRA");
    tbkSesion = req.nextUrl.searchParams.get("TBK_ID_SESION");
  }

  // base = "" en dominio propio (haruna.cl/checkout) o /ecommerce/<slug> en el principal.
  const checkoutFor = (base: string, q: string) => `${baseUrl}${base}/checkout?${q}`;
  // Pago EXITOSO → directo al seguimiento (página liviana), sin el rodeo pesado por
  // /checkout (que recargaba toda la tienda solo para mostrar "Confirmando…" y
  // saltar). `pagado=1` le indica a /pedido que vacíe el carrito. El Purchase de
  // Meta ya se dispara server-side (CAPI) en el handler, así que no se pierde.
  const pedidoFor = (id: string) => `${baseUrl}/pedido/${id}?pagado=1`;

  // Pago no completado en el formulario de Webpay (no es falla de la pasarela):
  //  - "Anular compra" → Transbank devuelve TBK_TOKEN (sin token_ws).
  //  - Timeout (~10 min sin completar) → devuelve solo TBK_ORDEN_COMPRA / TBK_ID_SESION,
  //    sin token_ws ni TBK_TOKEN.
  //  - Error en el formulario de pago ("cuarto flujo", doc. Transbank): llegan
  //    token_ws Y los TBK_* JUNTOS. Antes commiteábamos igual y Transbank respondía
  //    422 "Invalid status '…' while authorizing" (quedaba como commit_error). La
  //    regla oficial es NO hacer commit salvo en un retorno de flujo normal: commit
  //    solo cuando viene token_ws SIN ninguno de los TBK_*. Verificado contra
  //    Transbank: estos pagos NO quedan cobrados, así que se marcan fallidos sin commit.
  const hasAbortParams = !!(tbkToken || tbkSesion || tbkOrden);
  if (hasAbortParams) {
    const isFormError = !!tokenWs; // token_ws + TBK_* juntos = error en el formulario (cuarto flujo)
    const isTimeout = !tokenWs && !tbkToken && !!tbkOrden;
    const lookup = tokenWs ? { webpayToken: tokenWs } : tbkToken ? { webpayToken: tbkToken } : tbkOrden ? { webpayBuyOrder: tbkOrden } : null;
    const order = lookup ? await prisma.onlineOrder.findFirst({
      where: lookup,
      select: { id: true, total: true, createdAt: true, webpayBuyOrder: true, statusHistory: true, paymentStatus: true, restaurant: { select: { slug: true, ecommerceStoreConfig: true } } },
    }) : null;
    // Si ese pedido ya quedó pagado (p.ej. un retorno de flujo normal llegó primero),
    // no lo tocamos: respetamos el pago y lo mandamos al seguimiento.
    if (order?.paymentStatus === "paid") return NextResponse.redirect(pedidoFor(order.id), 303);
    const secs = secsSince(order?.createdAt);
    const category = isFormError ? "form_error" : isTimeout ? "timeout" : "user_aborted";
    const reason = isFormError
      ? "Error o cancelación en el formulario de Webpay (no se completó el pago)"
      : isTimeout ? "Se agotó el tiempo del formulario de Webpay" : "Cancelado por el cliente en el formulario de Webpay";
    console.warn(`[webpay-return] ${category}`, JSON.stringify({ orderId: order?.id, buyOrder: order?.webpayBuyOrder, amount: order?.total, secondsOnForm: secs, hadTokenWs: !!tokenWs, tbkToken: !!tbkToken, tbkOrdenCompra: tbkOrden, tbkIdSesion: tbkSesion }));
    if (order) await prisma.onlineOrder.update({
      where: { id: order.id },
      data: { paymentStatus: "failed", statusHistory: withPaymentLog(order.statusHistory, { category, reason, secondsOnForm: secs }) },
    });
    const base = order ? storeBasePath({ host: req.nextUrl.host, slug: order.restaurant.slug, customDomain: parseStoreConfig(order.restaurant.ecommerceStoreConfig).customDomain, brandDomain: parseStoreConfig(order.restaurant.ecommerceStoreConfig).brandDomain }) : "";
    return NextResponse.redirect(order ? checkoutFor(base, "pago=fallido") : `${baseUrl}/?pago=cancelado`, 303);
  }

  if (!tokenWs) return NextResponse.redirect(`${baseUrl}/?pago=error`, 303);

  const order = await prisma.onlineOrder.findFirst({ where: { webpayToken: tokenWs }, include: { restaurant: { select: { slug: true, ecommerceConfig: true, ecommerceStoreConfig: true } } } });
  if (!order) return NextResponse.redirect(`${baseUrl}/?pago=error`, 303);
  const base = storeBasePath({ host: req.nextUrl.host, slug: order.restaurant.slug, customDomain: parseStoreConfig(order.restaurant.ecommerceStoreConfig).customDomain, brandDomain: parseStoreConfig(order.restaurant.ecommerceStoreConfig).brandDomain });

  // Si ya se confirmó antes, redirigir según su estado (idempotente)
  if (order.paymentStatus === "paid") {
    return NextResponse.redirect(pedidoFor(order.id), 303);
  }

  const result = await webpayConfirm(tokenWs, webpaySettingsFor({ ecommerceConfig: order.restaurant.ecommerceConfig }));
  const secsOnForm = secsSince(order.createdAt);

  if (result.ok && result.authorized) {
    console.log("[webpay-return] approved", JSON.stringify({ orderId: order.id, buyOrder: order.webpayBuyOrder, amount: result.amount, secondsOnForm: secsOnForm }));
    // Lo ÚNICO crítico antes de responderle al cliente es dejar el pedido PAGADO.
    // Lo marcamos y lo redirigimos de INMEDIATO a su seguimiento. Todo el resto
    // (Toteat, espejo al Centro, cupón, email, Meta, avisos) corre DESPUÉS de la
    // respuesta con after(): así el navegador del cliente ya no se queda "dando
    // vueltas" esperando a que responda Toteat. El pedido quedó pagado, por lo que
    // la comanda y el seguimiento se completan en segundo plano en 1–2 s. Antes
    // estos pasos se await-eaban antes del redirect: si Toteat tardaba (o la función
    // llegaba a su límite de tiempo), el cobro se hacía pero el cliente nunca veía
    // la confirmación y creía que había fallado.
    await prisma.onlineOrder.update({
      where: { id: order.id },
      data: { paymentStatus: "paid", paidAt: new Date(), status: "ACCEPTED", webpayPaymentType: result.paymentTypeCode ?? null },
    });
    const dispatchNow = !order.scheduledFor || order.scheduledReleasedAt;
    after(async () => {
      // Anulación automática fuera de horario: si el local la activó y la tienda está
      // cerrada, se reembolsa + anula + avisa al cliente aquí y se SALTA todo lo demás
      // (sin cupón consumido, sin Purchase a Meta, sin correo de confirmación ni despacho).
      if (dispatchNow && await autoCancelIfAfterHours(order.id)) return;
      try { await registerCouponUse(order); } catch (e) { console.error("[webpay-return/after] cupon:", e); }
      fireMetaPurchase(order.id, req).catch(() => {}); // venta pagada → Purchase a Meta (CAPI)
      sendOrderStatusEmail(order.id, "ACCEPTED").catch(() => {});
      // Pago confirmado → enviar el pedido al POS (Toteat) si está configurado.
      // Programado: queda pagado pero NO se despacha; el cron lo libera a su hora.
      if (dispatchNow) {
        await dispatchOrderToPos(order.id, { channel: "web" }).catch((e) => console.error("[webpay-return/after] POS:", e));
        await mirrorOnlineOrderToCentro(order.id, "web").catch((e) => console.error("[webpay-return/after] mirror:", e));
        if (order.source === "ecommerce") notifyNewEcommerceOrder({ id: order.id, restaurantId: order.restaurantId, customerName: order.customerName, total: order.total, orderType: order.orderType }).catch(() => {});
      }
    });
    return NextResponse.redirect(pedidoFor(order.id), 303);
  }

  // Falló: puede ser rechazo real del banco (commit ok pero no autorizado, con
  // response_code negativo) o un error al confirmar con Transbank (commit lanzó).
  const category = result.ok ? "rejected_by_bank" : "commit_error";
  const reason = result.ok ? (result.reason || "Rechazado") : (result.error || "Error al confirmar con Webpay");
  console.warn("[webpay-return] failed", JSON.stringify({
    orderId: order.id, buyOrder: order.webpayBuyOrder, amount: order.total,
    category, reason, responseCode: result.responseCode, status: result.status,
    secondsOnForm: secsOnForm,
  }));
  await prisma.onlineOrder.update({
    where: { id: order.id },
    data: { paymentStatus: "failed", statusHistory: withPaymentLog(order.statusHistory, { category, reason, responseCode: result.responseCode ?? null, trStatus: result.status ?? null, secondsOnForm: secsOnForm }) },
  });
  return NextResponse.redirect(checkoutFor(base, "pago=fallido"), 303);
}

export async function GET(req: NextRequest) { return handle(req); }
export async function POST(req: NextRequest) { return handle(req); }

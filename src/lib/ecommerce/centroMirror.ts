// ═══════════════════════════════════════════════════════════
//  Espejo de pedidos del Ecommerce / Tomar pedidos hacia el
//  Centro de pedidos (PosOrder), cuando el local NO gestiona por
//  POS (Toteat). Así el board, repartidores y tracking (que ya
//  trabajan sobre PosOrder) funcionan igual para locales sin POS.
//  Si el local SÍ usa POS, no se espeja: los pedidos llegan por el
//  webhook de Toteat (evita duplicados).
// ═══════════════════════════════════════════════════════════
import crypto from "crypto";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseEcommerceConfig, parseCentroPedidosConfig, effectivePosMode } from "@/lib/ecommerce/config";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { notifyNewPosOrder } from "@/lib/ecommerce/notifyPosOrder";
import { emitBoletaForPosOrder } from "@/lib/sharkpos/emit-sale";
import { programarDescuentoVenta } from "@/lib/bodega/descontarVenta";

interface StoredItemOpt { value?: string; optionName?: string; value_id?: string }
interface StoredItem {
  name?: string; dishName?: string; quantity?: number; product_id?: string | null;
  unit_price?: number; unitTotal?: number; price?: number;
  options?: StoredItemOpt[]; selectedOptions?: StoredItemOpt[];
  comment?: string; note?: string;
  // Cuentas por cliente (mesa): nº de comensal al que pertenece el ítem (1..N; null = compartido).
  seat?: number | null;
  // Carta compartida: marca dueña del ítem (para el/los pill(s) multimarca de la tarjeta).
  menuRestaurantId?: string | null; menuBrandName?: string | null; menuBrandLogo?: string | null;
}

/** Espeja un OnlineOrder (ecommerce/manual) al Centro de pedidos como PosOrder,
 *  solo si el local NO está en modo POS. Idempotente por externalId "oo-<id>".
 *  `canceled`: crea el PosOrder YA anulado (posStatus "canceled" + rawPayload.posCancel),
 *  para que el pedido solo aparezca en el HISTORIAL (nunca en el board activo). Lo usa la
 *  anulación automática por pedido fuera de horario; implica force (se espeja aunque el
 *  local use Toteat, porque el pedido NO se envía a Toteat: solo queda el registro). */
export async function mirrorOnlineOrderToCentro(
  orderId: string,
  channel: "web" | "manual",
  opts?: { force?: boolean; canceled?: { reason: string; byName?: string } },
): Promise<void> {
  const canceled = opts?.canceled ?? null;
  const order = await prisma.onlineOrder.findUnique({
    where: { id: orderId },
    include: { restaurant: { select: { name: true, logoUrl: true, ownerId: true, centroPedidosConfig: true, ecommerceConfig: true, ecommerceStoreConfig: true } } },
  });
  if (!order) return;

  // force=true: espejar SIEMPRE (pedido tomado en el POS nativo, que reemplaza a
  // Toteat; no se envía a Toteat, así que el PosOrder debe crearse acá).
  if (!opts?.force && !canceled) {
    const posMode = effectivePosMode(
      parseCentroPedidosConfig(order.restaurant.centroPedidosConfig),
      parseEcommerceConfig(order.restaurant.ecommerceConfig),
    );
    if (posMode) return; // el POS (Toteat) gestiona estos pedidos; no espejar
  }

  // Dine-in (mesa): el tomador de pedidos marca la mesa en deliveryAddressParts
  // ({dineIn:true, tableLabel}) para no tocar el schema del OnlineOrder. Se crea
  // como PosOrder saleType="dine-in" + tableLabel → el board lo pinta como "Salón"
  // con su mesa y SIN correlativo. Luego se le agregan rondas (cuenta corriente).
  const dineParts = (order.deliveryAddressParts && typeof order.deliveryAddressParts === "object" && !Array.isArray(order.deliveryAddressParts))
    ? (order.deliveryAddressParts as Record<string, unknown>) : null;
  const isDineIn = !!dineParts?.dineIn;

  // Ruteo por marca: los pedidos de ecommerce/online (NO mesas) pueden prepararse en
  // el POS de OTRO local del mismo dueño (ecommerceConfig.fulfillmentRestaurantId). El
  // PosOrder se crea en el board de ese local, guardando la marca de origen (pill).
  const originStoreCfg = parseStoreConfig(order.restaurant.ecommerceStoreConfig);
  const fulfillmentId = originStoreCfg.fulfillmentRestaurantId;
  let restaurantId = order.restaurantId;
  let brandOrigin: { id: string; name: string; logoUrl: string | null } | null = null;
  if (!isDineIn && fulfillmentId && fulfillmentId !== order.restaurantId) {
    const target = await prisma.restaurant.findFirst({
      where: { id: fulfillmentId, ownerId: order.restaurant.ownerId ?? undefined },
      select: { id: true },
    });
    if (target) {
      restaurantId = target.id;
      // Label de la marca de origen: "Nombre · Sucursal" (ej. "Kojo Sushi · Recoleta")
      // cuando hay branchName, si no solo el nombre.
      const originName = (order.restaurant.name || "").trim();
      const brandLabel = originStoreCfg.branchName ? `${originName} · ${originStoreCfg.branchName}` : originName;
      // Ícono de la marca en el pill = FAVICON del local (no el logo). Sin favicon → null
      // (el board muestra la inicial en mayúscula).
      brandOrigin = { id: order.restaurantId, name: brandLabel, logoUrl: originStoreCfg.faviconUrl || null };
    }
  }
  // Marca el OnlineOrder con el local que lo prepara → su cola de impresión lo imprime
  // (y el local de origen NO lo imprime). Ver /api/print/queue.
  if (brandOrigin && order.fulfilledByRestaurantId !== restaurantId) {
    await prisma.onlineOrder.update({ where: { id: order.id }, data: { fulfilledByRestaurantId: restaurantId } }).catch(() => {});
  }
  const externalId = `oo-${order.id}`;

  const existing = await prisma.posOrder.findUnique({
    where: { restaurantId_externalId: { restaurantId, externalId } },
    select: { id: true },
  });
  if (existing) return; // ya espejado
  const tableLabel = isDineIn ? (String(dineParts?.tableLabel ?? "").trim() || null) : null;
  const covers = isDineIn && Number(dineParts?.covers) > 0 ? Math.round(Number(dineParts?.covers)) : null;
  const garzon = isDineIn ? (String(dineParts?.garzon ?? "").trim() || null) : null;
  // Cuentas por cliente (mesa): nombres opcionales por comensal ({ "1": "Ana", ... }).
  const guestNames = isDineIn && dineParts?.guestNames && typeof dineParts.guestNames === "object" && !Array.isArray(dineParts.guestNames)
    ? (dineParts.guestNames as Record<string, string>) : null;
  const hasGuestNames = guestNames && Object.keys(guestNames).length > 0;
  const isDelivery = !isDineIn && order.orderType === "DELIVERY";
  const base = `QC-${(order.restaurant.name || "").trim() || "QuieroComer"}`;
  // Origen del pedido en el nombre de canal: App (desde la app Capacitor) o Web.
  // Pedido por WhatsApp (pedir-online): canal propio → el POS muestra la pastilla «WhatsApp».
  const isWhatsApp = order.source === "pedir-online";
  const vendorName = isWhatsApp ? `${base}-WhatsApp` : order.fromApp ? `${base}-App` : channel === "web" ? `${base}-Web` : base;
  // WhatsApp llega «por confirmar»: el POS muestra Aceptar (rechazar se hace en el detalle).
  const waPendingAccept = isWhatsApp && order.status === "PENDING" && !canceled;

  const items = Array.isArray(order.items)
    ? (order.items as unknown as StoredItem[]).map((it) => ({
        productName: it.name || it.dishName || "Ítem",
        quantity: Number(it.quantity) || 1,
        unit_price: Number(it.unit_price || it.unitTotal || it.price) || undefined,
        // Conservar las opciones/modificadores elegidos (antes se descartaban, por
        // eso no salían en el Centro de pedidos ni en la comanda).
        options: (it.options ?? it.selectedOptions ?? []).map((o) => o?.value || o?.optionName).filter(Boolean),
        // Plato y opciones elegidas (ids): los usa el descuento automático de bodega (recetas).
        product_id: it.product_id ?? null,
        optionIds: (it.options ?? []).map((o) => o?.value_id).filter(Boolean),
        note: it.comment || it.note || undefined,
        // Cuentas por cliente (mesa): conservar el nº de comensal del ítem.
        seat: typeof it.seat === "number" && it.seat > 0 ? Math.round(it.seat) : null,
        // Carta compartida: conservar la marca dueña del ítem (pill multimarca en la tarjeta).
        menuRestaurantId: it.menuRestaurantId ?? null,
        menuBrandName: it.menuBrandName ?? null,
        menuBrandLogo: it.menuBrandLogo ?? null,
      }))
    : [];

  // Pedido ya pagado por la web (webpay/mercadopago/flow): llega PAGADO al POS,
  // así solo hay que cerrarlo (no cobrarlo). Se registra el monto y el medio.
  const total = order.total || 0;
  const alreadyPaid = order.paymentStatus === "paid";
  const payMethod = (order.paymentMethod || order.paymentGateway || "").toString().toLowerCase();

  try {
    const created = await prisma.posOrder.create({
      data: {
        restaurantId,
        externalId,
        provider: "ecommerce",
        posStatus: canceled ? "canceled" : "new",
        opsStage: "preparing",
        saleType: isDineIn ? "dine-in" : isDelivery ? "delivery" : "pickup",
        isDelivery,
        ...(tableLabel ? { tableLabel } : {}),
        customerName: order.customerName || "",
        customerPhone: order.customerPhone || "",
        customerEmail: order.customerEmail || "",
        addressLine: isDelivery ? (order.deliveryAddress || "") : "",
        addressParts: isDelivery && order.deliveryAddressParts ? (order.deliveryAddressParts as object) : undefined,
        totalAmount: total,
        paidAmount: alreadyPaid ? total : 0,
        rawPayload: ({
          ...(waPendingAccept ? { waPendingAccept: true } : {}),
          ...(alreadyPaid ? { webPayment: { method: payMethod || "online", at: new Date().toISOString() } } : {}),
          ...(order.notes?.trim() ? { orderNotes: order.notes.trim() } : {}),
          ...(order.customerNote?.trim() ? { customerNote: order.customerNote.trim() } : {}),
          ...(isDineIn && (covers || garzon || hasGuestNames) ? { mesa: { ...(covers ? { covers } : {}), ...(garzon ? { garzon } : {}), ...(hasGuestNames ? { guestNames } : {}) } } : {}),
          // Marca de origen (si el pedido se preparó en el POS de otro local): pill en el board.
          ...(brandOrigin ? { brandOrigin } : {}),
          // Anulación automática (pedido fuera de horario): queda registrado como anulado
          // para que el detalle del POS muestre "Anulado por ..." y el motivo.
          ...(canceled ? { posCancel: { reason: canceled.reason, at: new Date().toISOString(), auto: true, ...(canceled.byName ? { byName: canceled.byName } : {}) } } : {}),
        } as object),
        deliveryFee: order.deliveryFee || 0,
        discountAmount: order.discount || 0,
        currency: "CLP",
        vendorName,
        orderReference: isDineIn ? null : (order.orderNumber != null ? String(order.orderNumber) : null),
        items: items as unknown as object,
        customerLat: isDelivery ? order.deliveryLat : null,
        customerLng: isDelivery ? order.deliveryLng : null,
        trackingToken: crypto.randomBytes(20).toString("hex"),
        // Tiempo prometido al cliente (heredado del OnlineOrder: delivery/retiro vigente al pedir).
        promisedMinutes: order.promisedMinutes ?? null,
      },
      select: { id: true },
    });
    // Pedido anulado automáticamente (fuera de horario): solo queda el registro en el
    // historial. No se avisa al board, no se descuenta bodega ni se emite boleta.
    if (canceled) return;
    void notifyNewPosOrder({ restaurantId, id: created.id, customerName: order.customerName || "", total: order.total || 0, isDelivery }).catch(() => {});
    // Bodega: descuenta los insumos de la receta (en segundo plano; nunca bloquea el pedido).
    programarDescuentoVenta(created.id);
    // Boleta SII (SharkPOS): si el pedido llega YA PAGADO desde la web (Webpay/Flow/
    // MercadoPago), no pasa por el "cobrar" del POS (que es donde se emite normalmente),
    // así que la emitimos aquí. El gate (local habilitado + sin Toteat + sin boleta) va
    // dentro de emitBoletaForPosOrder; es idempotente por venta-<id>. after() = no bloquea
    // la respuesta (RUT recién dado de alta puede reintentar folios ~2,5 min).
    if (alreadyPaid) {
      try { after(() => emitBoletaForPosOrder(created.id).catch((e) => console.error("[sharkpos] emit web venta", created.id, e))); }
      catch { void emitBoletaForPosOrder(created.id).catch(() => {}); }
    }
  } catch { /* noop (carrera de duplicado, etc.) */ }
}

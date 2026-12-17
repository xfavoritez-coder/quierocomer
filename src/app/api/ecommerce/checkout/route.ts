import { guardarConsentimiento, registrarDispositivo } from "@/lib/clienteUnico";
import { esLocalDemo, MSG_DEMO } from "@/lib/cuentaDemo";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { webpayInit, webpaySettingsFor } from "@/lib/payments/webpay";
import { flowInit, flowSettingsFor } from "@/lib/payments/flow";
import { mpCreatePreference, mercadopagoSettingsFor } from "@/lib/payments/mercadopago";
import { tuuInit, tuuSettingsFor } from "@/lib/payments/tuu";
import { dispatchOrderToPos } from "@/lib/ecommerce/pos";
import { mirrorOnlineOrderToCentro } from "@/lib/ecommerce/centroMirror";
import { notifyNewEcommerceOrder } from "@/lib/ecommerce/notifyOrder";
import { COOKIE_PREVIA, enVistaPrevia, conPagoDePrueba } from "@/lib/ecommerce/vistaPrevia";
import { parseDeliveryZones, parseDeliveryConfig, computeDistanceFee } from "@/lib/ecommerce/delivery";
import { uberSettingsFor, uberConfigured, uberCreateQuote, uberQuoteErrorEs } from "@/lib/ecommerce/uberDirect";
import { getSurchargeTiers, computeSurcharge } from "@/lib/ecommerce/deliverySurcharge";
import { parseCentroPedidosConfig } from "@/lib/ecommerce/config";
import { isValidPhoneCL, normalizePhoneCL, PHONE_CL_ERROR } from "@/lib/ecommerce/phoneCL";
import { fireMetaPurchase } from "@/lib/meta/capi";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { validateCoupon, computeDiscount } from "@/lib/ecommerce/coupons";
import { findBrandCoupon } from "@/lib/ecommerce/brandCoupons";
import { isRecoveryCouponCode, validateRecoveryCoupon } from "@/lib/ecommerce/recoveryCoupon";
import { registerCouponUse, customerHasPriorOrders } from "@/lib/ecommerce/couponUse";
import { sendOrderStatusEmail } from "@/lib/ecommerce/orderEmails";
import { nextOrderNumber } from "@/lib/ecommerce/orderNumber";
import { parseHours, resolveAvailability } from "@/lib/ecommerce/hours";
import { activeHappyHours, bestHappyHourPrice, appliesToChannel } from "@/lib/happyHour";
import { validateScheduledFor, parseWaitMinutes } from "@/lib/ecommerce/scheduling";
import { leerNavidad, validarHoraNavidad } from "@/lib/ecommerce/navidad";
import { preciosEnCanal, precioRegular } from "@/lib/carta/canales";

export const runtime = "nodejs";

const ONLINE_METHODS = ["webpay", "flow", "mercadopago", "tuu"];

// Firma estable de un carrito (nombre+cantidad+opciones de cada ítem, normalizado e
// independiente del orden) para detectar un pedido IDÉNTICO. Funciona tanto con los
// `storedItems` recién armados como con el JSON `items` de un pedido ya guardado.
function cartSignature(items: unknown): string {
  const arr = Array.isArray(items) ? items : [];
  return arr
    .map((raw) => {
      const it = (raw ?? {}) as { name?: string; dishName?: string; quantity?: number; options?: { value?: string }[]; comment?: string };
      const name = String(it.name ?? it.dishName ?? "").trim().toLowerCase();
      const qty = Number(it.quantity) || 0;
      const opts = Array.isArray(it.options) ? it.options.map((o) => String(o?.value ?? "").trim().toLowerCase()).sort().join(",") : "";
      const nota = typeof it.comment === "string" ? it.comment.trim().toLowerCase() : "";
      return nota ? `${name}|${qty}|${opts}|${nota}` : `${name}|${qty}|${opts}`;
    })
    .sort()
    .join(";");
}

interface CartItemIn {
  product_id: string;
  name: string;
  unit_price: number;
  quantity: number;
  image_url?: string | null;
  toteat_code?: string | null;
  promo_id?: string | null;
  options?: { group_id: string; group_name: string; value_id: string; value: string; price_delta: number; toteat_modifier_code?: string | null }[];
  comment?: string | null; // nota del cliente para este producto (solo si el local activó «Notas por producto»)
}

// Nota por producto: texto plano, una línea, máx. 140 caracteres.
function limpiarNotaItem(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.replace(/[\u0000-\u001F\u007F]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 140);
  return s || undefined;
}

/**
 * POST /api/ecommerce/checkout
 * Crea la OnlineOrder del ecommerce con sus items (incluidas las opciones).
 * - Pago online (webpay): inicia la transacción y devuelve { url, token } para
 *   redirigir al formulario de Transbank. El envío al POS ocurre al confirmarse
 *   el pago (en /api/ecommerce/webpay/return).
 * - Pago offline (efectivo/transferencia/tarjeta): confirma el pedido y lo envía
 *   al POS de inmediato; devuelve { orderId } para ir al seguimiento.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { restaurantSlug, restaurantId, customerName, customerPhone, customerEmail, orderType, deliveryAddress, deliveryAddressParts, deliveryZone, deliveryLat, deliveryLng, items, notes, customerNote, paymentMethod, couponCode, scheduledFor, fromApp, guestId, confirmDuplicate, navidad } = body as {
      restaurantSlug?: string; restaurantId?: string; customerName?: string; customerPhone?: string; customerEmail?: string;
      orderType?: string; deliveryAddress?: string; deliveryAddressParts?: Record<string, string> | null; deliveryZone?: string; deliveryLat?: number; deliveryLng?: number; items?: CartItemIn[]; notes?: string; customerNote?: string; paymentMethod?: string; couponCode?: string; scheduledFor?: string; fromApp?: boolean; guestId?: string; confirmDuplicate?: boolean; navidad?: boolean;
    };

    if (!restaurantId && !restaurantSlug) return NextResponse.json({ error: "restaurante requerido" }, { status: 400 });
    if (!customerName || !customerPhone || !orderType || !Array.isArray(items) || !items.length || !paymentMethod) {
      return NextResponse.json({ error: "Faltan datos del pedido" }, { status: 400 });
    }

    // Resolver restaurante + validar que el pilar esté activo y el método permitido.
    const sel = { id: true, name: true, slug: true, isDemo: true, address: true, ecommerceEnabled: true, ecommerceConfig: true, orderingPaymentMethods: true, orderingMinAmount: true, ecommerceDeliveryZones: true, ecommerceDeliveryConfig: true, ecommerceStoreConfig: true, centroPedidosConfig: true, cartaAccentColor: true, ecommerceCoupons: true, ecommerceHours: true, happyHours: { where: { isActive: true }, select: { id: true, days: true, startTime: true, endTime: true, discountType: true, discountValue: true, categoryIds: true, dishIds: true, channels: true, isActive: true } } } as const;
    const restaurant = await (restaurantId
      ? prisma.restaurant.findUnique({ where: { id: restaurantId }, select: sel })
      : prisma.restaurant.findUnique({ where: { slug: restaurantSlug! }, select: sel }));
    // Vista previa del dueño (lib/ecommerce/vistaPrevia): pedido de prueba que se valida igual que uno real,
    // pero NO se guarda ni sale a ninguna parte (POS, Toteat, avisos, Meta, cupones).
    const previa = !!restaurant && req.cookies.has(COOKIE_PREVIA) && (await enVistaPrevia(restaurant.id));
    if (!restaurant || (!restaurant.ecommerceEnabled && !previa)) return NextResponse.json({ error: "Tienda no disponible" }, { status: 404 });

    // Check order limit
    if (!previa) {
      const { canPlaceOrder } = await import("@/lib/billing/order-limits");
      const orderCheck = await canPlaceOrder(restaurant.id);
      if (!orderCheck.allowed) return NextResponse.json({ error: orderCheck.reason }, { status: 429 });
    }

    const store0 = parseStoreConfig(restaurant.ecommerceStoreConfig, { accent: restaurant.cartaAccentColor, paymentMethods: (restaurant.orderingPaymentMethods || "").split(",").map((s) => s.trim()).filter(Boolean), minOrder: restaurant.orderingMinAmount ?? null });
    const store = previa ? conPagoDePrueba(store0) : store0;
    if (!store.paymentMethods.includes(paymentMethod)) return NextResponse.json({ error: "Método de pago no disponible" }, { status: 400 });
    // Local demo: nunca un cobro real (Webpay/Flow/MercadoPago/Tuu).
    if (ONLINE_METHODS.includes(paymentMethod) && (await esLocalDemo(restaurant.id))) {
      return NextResponse.json({ error: `${MSG_DEMO} Elige efectivo o transferencia.`, demo: true }, { status: 403 });
    }

    const ecHours = parseHours(restaurant.ecommerceHours);
    const estimatedMinutes = parseWaitMinutes(orderType === "DELIVERY" ? store.waitTimeDelivery : store.waitTimePickup);

    // Pedido programado: el cliente elige una hora futura y puede comprar aunque
    // el local esté cerrado ahora. Validamos la fecha/hora contra el horario y la
    // ventana permitida, en vez del estado abierto/cerrado actual.
    const wantsSchedule = typeof scheduledFor === "string" && scheduledFor.trim().length > 0;
    let scheduledDate: Date | null = null;
    // Pedido de Navidad (página /navidad): programado para uno de los días que eligió el
    // local, con pago online obligatorio, aunque el local no tenga activados los pedidos
    // programados. Se valida igual contra su horario (src/lib/ecommerce/navidad.ts).
    const esNavidad = navidad === true && wantsSchedule;
    if (esNavidad) {
      if (!ONLINE_METHODS.includes(paymentMethod)) return NextResponse.json({ error: "Los pedidos de Navidad se pagan online al reservar." }, { status: 400 });
      const metodoConfig = orderType === "DELIVERY" ? store.deliveryEnabled : store.pickupEnabled;
      if (!metodoConfig) return NextResponse.json({ error: `El ${orderType === "DELIVERY" ? "delivery" : "retiro"} no está disponible` }, { status: 400 });
      const cfgNav = await leerNavidad({ id: restaurant.id, slug: restaurant.slug, brandSlug: store.brandSlug });
      if (!cfgNav.activa) return NextResponse.json({ error: "Los pedidos de Navidad ya no están disponibles." }, { status: 400 });
      const v = validarHoraNavidad({ iso: scheduledFor!, dias: cfgNav.dias, hours: ecHours, estimatedMinutes });
      if (!v.ok) return NextResponse.json({ error: v.error || "Hora de Navidad inválida" }, { status: 400 });
      scheduledDate = v.date!;
    } else if (wantsSchedule) {
      if (!store.scheduledOrdersEnabled) return NextResponse.json({ error: "El local no acepta pedidos programados" }, { status: 400 });
      const metodoConfig = orderType === "DELIVERY" ? store.deliveryEnabled : store.pickupEnabled;
      if (!metodoConfig) return NextResponse.json({ error: `El ${orderType === "DELIVERY" ? "delivery" : "retiro"} no está disponible` }, { status: 400 });
      const v = validateScheduledFor({ iso: scheduledFor!, hours: ecHours, maxDaysAhead: store.scheduleMaxDaysAhead, estimatedMinutes });
      if (!v.ok) return NextResponse.json({ error: v.error || "Hora programada inválida" }, { status: 400 });
      scheduledDate = v.date!;
    } else {
      // Tienda cerrada según horario o cierre programado. El cierre puede afectar
      // sólo un método de entrega → validamos contra el método del pedido.
      const avail = resolveAvailability(ecHours, { deliveryEnabled: store.deliveryEnabled, pickupEnabled: store.pickupEnabled });
      if (!avail.openStatus.open) {
        const motivo = avail.openStatus.closure?.reason;
        return NextResponse.json({ error: motivo ? `Cerrado: ${motivo}` : "La tienda está cerrada en este momento" }, { status: 400 });
      }
      const metodoDisponible = orderType === "DELIVERY" ? avail.deliveryEnabled : avail.pickupEnabled;
      if (!metodoDisponible) {
        const motivo = avail.openStatus.closure?.reason;
        const metodoTxt = orderType === "DELIVERY" ? "delivery" : "retiro";
        return NextResponse.json({ error: motivo ? `${metodoTxt === "delivery" ? "Delivery" : "Retiro"} no disponible: ${motivo}` : `El ${metodoTxt} no está disponible en este momento` }, { status: 400 });
      }
    }
    if (!customerPhone?.trim()) return NextResponse.json({ error: "El teléfono es obligatorio" }, { status: 400 });
    // Rechaza teléfonos mal formados: debe ser un celular chileno válido (9 dígitos
    // empezando en 9, o +56 + ese celular). Evita pedidos con número inutilizable.
    if (!isValidPhoneCL(customerPhone)) return NextResponse.json({ error: PHONE_CL_ERROR }, { status: 400 });
    // Email obligatorio si paga con Flow o usa cupón.
    const emailRequired = paymentMethod === "flow" || !!couponCode;
    if (emailRequired && !customerEmail?.trim()) return NextResponse.json({ error: paymentMethod === "flow" ? "El email es obligatorio para pagar con Flow" : "El email es obligatorio para usar un cupón" }, { status: 400 });
    // Solo exigimos email verificado cuando es obligatorio (Flow o cupón). Para el
    // resto de métodos el correo es opcional (comprobante) y no requiere verificación.
    if (emailRequired && customerEmail?.trim()) {
      const verified = await prisma.qRUser.findUnique({ where: { email: customerEmail.trim().toLowerCase() }, select: { verifiedAt: true } });
      if (!verified?.verifiedAt) return NextResponse.json({ error: "Verifica tu email con el código que te enviamos antes de continuar" }, { status: 400 });
    }

    const isDelivery = orderType === "DELIVERY";

    // ── Precios recalculados en el servidor desde la BD ──────────────────────
    // Nunca se confía en el `unit_price` del cliente: un carrito viejo (precio de
    // una oferta pasada) o manipulado traería un precio incorrecto. Para cada
    // producto se usa el precio real del plato (oferta vigente discountPrice, si
    // es menor, o price) más los ajustes reales de las opciones elegidas.
    const productIds = Array.from(new Set(items.map((it) => String(it.product_id)).filter(Boolean)));
    const dishes = await prisma.dish.findMany({
      where: { id: { in: productIds }, restaurantId: restaurant.id, isActive: true, deletedAt: null, hideFromOrdering: false },
      select: {
        id: true, categoryId: true, price: true, discountPrice: true, appPrice: true, appOnly: true, name: true,
        modifierTemplates: { select: { groups: { select: { options: { select: { id: true, priceAdjustment: true } } } } } },
      },
    });

    // Platos exclusivos de la app: no se pueden pedir desde la web (solo con fromApp).
    if (fromApp !== true) {
      const appOnlyDish = dishes.find((d) => d.appOnly === true);
      if (appOnlyDish) return NextResponse.json({ error: `"${appOnlyDish.name}" solo se puede pedir desde la app 📲`, appOnlyBlocked: true }, { status: 400 });
    }
    // Happy hours activos ahora (canal ecommerce): pueden ser varios; cada
    // producto toma el mejor precio. Compiten con la oferta; se cobra el menor.
    const activeHHs = activeHappyHours((restaurant.happyHours as any[]).filter((h) => appliesToChannel(h, "ecommerce")));
    // Precio propio de la tienda (Mi carta › Tabla de precios, ProductoCanal.precio canal «tienda»): reemplaza a
    // d.price como precio regular, igual que en el storefront (dishEffectivePricing). Sin filas → Map vacío → como siempre.
    const preciosTienda = await preciosEnCanal(restaurant.id, "tienda");
    const dishMap = new Map<string, { base: number; opt: Map<string, number> }>();
    for (const d of dishes) {
      const regular = precioRegular(d.id, d.price, preciosTienda);
      const offer = d.discountPrice != null && d.discountPrice > 0 && d.discountPrice < regular ? d.discountPrice : null;
      const hhPrice = activeHHs.length ? bestHappyHourPrice({ id: d.id, categoryId: d.categoryId, price: regular }, activeHHs) : null;
      // Precio exclusivo app: si la request viene de la app y el plato lo tiene, ES
      // el precio (reemplaza oferta/HH). Debe coincidir con dishEffectivePricing.
      const base = (fromApp === true && d.appPrice != null && d.appPrice > 0)
        ? d.appPrice
        : Math.min(offer ?? regular, hhPrice ?? regular);
      const opt = new Map<string, number>();
      for (const t of d.modifierTemplates) for (const g of t.groups) for (const o of g.options) opt.set(o.id, o.priceAdjustment || 0);
      dishMap.set(d.id, { base, opt });
    }
    // Precio unitario y cantidad saneados por ítem (cantidad 1..99).
    const priced: { it: CartItemIn; qty: number; unit: number }[] = [];
    for (const it of items) {
      const d = dishMap.get(String(it.product_id));
      if (!d) return NextResponse.json({ error: "Algún producto ya no está disponible o cambió de precio. Vuelve a cargar la tienda e inténtalo de nuevo." }, { status: 409 });
      let unit = d.base;
      for (const o of it.options ?? []) unit += d.opt.get(String(o.value_id)) ?? 0;
      const qty = Math.min(99, Math.max(1, Math.round(Number(it.quantity) || 1)));
      priced.push({ it, qty, unit: Math.max(0, Math.round(unit)) });
    }

    // Subtotal + fee de delivery, todo calculado en el servidor (nunca confiar en el cliente).
    const subtotal = Math.round(priced.reduce((s, p) => s + p.unit * p.qty, 0));
    if (!Number.isFinite(subtotal) || subtotal < 50) return NextResponse.json({ error: "Monto inválido" }, { status: 400 });

    // Mínimo de compra por tipo de entrega (0 = sin mínimo).
    const minReq = isDelivery ? store.minOrderDelivery : store.minOrderPickup;
    if (minReq > 0 && subtotal < minReq) {
      return NextResponse.json({ error: `El monto mínimo para ${isDelivery ? "delivery" : "retiro"} es $${minReq.toLocaleString("es-CL")}` }, { status: 400 });
    }

    let deliveryFee = 0;
    if (isDelivery) {
      const dcfg = parseDeliveryConfig(restaurant.ecommerceDeliveryConfig);
      const zones = parseDeliveryZones(restaurant.ecommerceDeliveryZones).filter((z) => z.active);
      const effectiveDistance = dcfg.mode === "distance" || (dcfg.mode === "zones" && zones.length === 0 && dcfg.polygonIncluded.length >= 3);
      if (effectiveDistance) {
        // Recalcular el fee desde la ubicación (no confiar en el cliente).
        if (!Number.isFinite(Number(deliveryLat)) || !Number.isFinite(Number(deliveryLng))) {
          return NextResponse.json({ error: "Falta la ubicación de entrega" }, { status: 400 });
        }
        const res = computeDistanceFee(dcfg, { lat: Number(deliveryLat), lng: Number(deliveryLng) });
        if (!res.available) return NextResponse.json({ error: res.reason || "Fuera de la zona de reparto" }, { status: 400 });
        deliveryFee = res.fee;
      } else if (dcfg.mode === "uber") {
        // Cotización en vivo de Uber Direct (no confiar en el fee del cliente).
        const creds = uberSettingsFor({ ecommerceConfig: restaurant.ecommerceConfig });
        if (!uberConfigured(creds)) return NextResponse.json({ error: "El despacho no está disponible en este momento" }, { status: 400 });
        const addr = (deliveryAddress || "").toString().trim();
        if (!addr && !(Number.isFinite(Number(deliveryLat)) && Number.isFinite(Number(deliveryLng)))) {
          return NextResponse.json({ error: "Falta la dirección de entrega" }, { status: 400 });
        }
        const q = await uberCreateQuote(creds, {
          pickupAddress: dcfg.originAddress || restaurant.address || "",
          pickupLat: dcfg.origin?.lat ?? null, pickupLng: dcfg.origin?.lng ?? null,
          dropoffAddress: addr,
          dropoffLat: Number.isFinite(Number(deliveryLat)) ? Number(deliveryLat) : null,
          dropoffLng: Number.isFinite(Number(deliveryLng)) ? Number(deliveryLng) : null,
        });
        if (!q.ok || q.fee == null) return NextResponse.json({ error: uberQuoteErrorEs(q.error) }, { status: 400 });
        // Si el restaurante traslada el cargo de servicio al cliente, se suma al despacho.
        const absorbs = parseCentroPedidosConfig(restaurant.centroPedidosConfig).customerAbsorbsSurcharge === true;
        deliveryFee = q.fee + (absorbs ? computeSurcharge(await getSurchargeTiers(), q.fee) : 0);
      } else {
        const zones = parseDeliveryZones(restaurant.ecommerceDeliveryZones).filter((z) => z.active);
        const zone = zones.find((z) => z.name === deliveryZone);
        if (!zone) return NextResponse.json({ error: "Zona de delivery no válida" }, { status: 400 });
        if (zone.minOrder && subtotal < zone.minOrder) return NextResponse.json({ error: `Pedido mínimo en ${zone.name}: ${zone.minOrder}` }, { status: 400 });
        deliveryFee = zone.fee;
      }
    }
    // Cupón: revalidar en el servidor (nunca confiar en el cliente).
    let discount = 0;
    let appliedCoupon: { code: string; type: string; label?: string | null } | null = null;
    let couponNote: string | null = null;
    let couponError: string | null = null;
    if (couponCode) {
      // Cupón de tienda compartido por marca (mismo brandSlug): la definición vale
      // en todas las sucursales; los límites de uso se cuentan por sucursal (abajo).
      const found = await findBrandCoupon(restaurant.id, String(couponCode));
      if (!found && isRecoveryCouponCode(String(couponCode))) {
        // Cupón de recuperación (VUELVE-*): vive en RecoveryEnrollment; vale en cualquier sucursal de la marca.
        const r = await validateRecoveryCoupon(String(couponCode), restaurant.id);
        if (!r.ok) couponError = r.error;
        else {
          appliedCoupon = r.coupon;
          discount = computeDiscount(r.coupon, subtotal, deliveryFee);
          // Regalo de cumpleaños que no es descuento (p. ej. «Un postre»): queda escrito en el pedido para cocina.
          if (r.coupon.type === "product") couponNote = `🎂 Regalo de cumpleaños (${r.coupon.code}): ${r.coupon.label || "regalo"}`;
        }
      } else if (!found) {
        couponError = "El cupón ya no existe";
      } else {
        const v = validateCoupon(found, { subtotal, orderType: isDelivery ? "DELIVERY" : "PICKUP", fromApp: fromApp === true });
        if (!v.valid) {
          couponError = v.error || "El cupón no es válido";
        } else {
          // Chequear límites de uso.
          let okUses = true;
          if (found.maxUses) okUses = (await prisma.ecommerceCouponUse.count({ where: { restaurantId: restaurant.id, couponCode: found.code } })) < found.maxUses;
          if (okUses && found.maxUsesPerUser) okUses = (await prisma.ecommerceCouponUse.count({ where: { restaurantId: restaurant.id, couponCode: found.code, customerPhone: String(customerPhone).trim() } })) < found.maxUsesPerUser;
          if (okUses && found.firstOrderOnly && (await customerHasPriorOrders(restaurant.id, customerPhone, customerEmail))) {
            couponError = "Este cupón solo aplica en tu primera compra 🎉";
          } else if (!okUses) {
            couponError = "Este cupón ya alcanzó su límite de usos";
          } else {
            appliedCoupon = found;
            discount = computeDiscount(found, subtotal, deliveryFee);
            if (found.type === "product") couponNote = `🎁 Cupón ${found.code}: producto gratis${found.label ? ` (${found.label})` : ""}`;
          }
        }
      }
    }
    // Si se envió un cupón pero no se pudo aplicar, NO seguir en silencio a precio
    // completo: avisar para que el cliente lo quite o corrija (evita cobrar de más).
    if (couponCode && !appliedCoupon) {
      return NextResponse.json({ error: `No se pudo aplicar el cupón: ${(couponError || "no es válido").replace(/\.\s*$/, "")}. Quítalo e inténtalo de nuevo.`, couponInvalid: true }, { status: 400 });
    }

    const total = Math.max(0, subtotal + deliveryFee - discount);
    const finalNotes = [esNavidad ? "Pedido de Navidad" : null, notes?.trim(), couponNote].filter(Boolean).join(" · ") || null;

    if (previa) return NextResponse.json({ ok: true, previa: true, orderId: null, total });

    // Correlativo por restaurante (atómico; ver nextOrderNumber).
    const orderNumber = await nextOrderNumber(restaurant.id);

    const isOnline = ONLINE_METHODS.includes(paymentMethod);
    // Local demo (pedido de prueba durante una demo de ventas): nunca pagos reales.
    if (restaurant.isDemo && isOnline) return NextResponse.json({ error: "Tienda de demostración: elige pago en efectivo." }, { status: 400 });

    // Guardar cada item como superset: campos del visor/panel (dishName, unitTotal,
    // selectedOptions) + campos que necesita el POS (name, unit_price, toteat_code, options).
    const storedItems = priced.map(({ it, qty, unit }) => ({
      dishName: it.name,
      quantity: qty,
      unitTotal: unit,
      selectedOptions: (it.options ?? []).map((o) => ({ optionName: o.value })),
      // datos para el POS (Toteat)
      name: it.name,
      product_id: it.product_id,
      unit_price: unit,
      toteat_code: it.toteat_code ?? null,
      promo_id: it.promo_id ?? null,
      options: it.options ?? [],
      // Nota del cliente para este producto. Se guarda como `comment` (el mismo campo
      // que usan los pedidos manuales y las mesas), así la leen el POS, la cocina (KDS),
      // la impresión de comandas y Toteat sin cambios.
      ...(store.itemNotesEnabled && limpiarNotaItem(it.comment) ? { comment: limpiarNotaItem(it.comment) } : {}),
    }));

    // ── Candado anti-doble-pedido ──
    // Evita que el MISMO cliente envíe (y pague) un carrito IDÉNTICO dos veces en pocos
    // minutos (doble submit / "creí que no pasó"). No aplica a pedidos programados ni si
    // el cliente confirma explícitamente que quiere pedir otro igual (confirmDuplicate).
    // Reintentos legítimos NO se bloquean: solo cuenta un pedido previo cuyo pago NO está
    // fallido y que no fue cancelado.
    const guardMin = store.duplicateGuardMinutes;
    if (guardMin > 0 && !scheduledDate && confirmDuplicate !== true) {
      const normPhone = normalizePhoneCL(customerPhone) || String(customerPhone).trim();
      const sig = cartSignature(storedItems);
      const since = new Date(Date.now() - guardMin * 60 * 1000);
      const who: Array<{ customerPhone: string } | { guestId: string }> = [{ customerPhone: normPhone }];
      if (guestId && typeof guestId === "string" && guestId.length > 10) who.push({ guestId });
      const recents = await prisma.onlineOrder.findMany({
        where: {
          restaurantId: restaurant.id,
          createdAt: { gte: since },
          total,
          paymentStatus: { not: "failed" },
          status: { not: "CANCELLED" },
          OR: who,
        },
        orderBy: { createdAt: "desc" },
        select: { id: true, orderNumber: true, items: true, paymentStatus: true, createdAt: true },
        take: 10,
      });
      const dup = recents.find((o) => cartSignature(o.items) === sig);
      if (dup) {
        return NextResponse.json({
          error: "Ya enviaste un pedido idéntico hace unos minutos. Si fue sin querer, no vuelvas a pagar.",
          code: "DUPLICATE_ORDER",
          existingOrderNumber: dup.orderNumber ?? null,
          existingPaid: dup.paymentStatus === "paid",
        }, { status: 409 });
      }
    }

    const order = await prisma.onlineOrder.create({
      data: {
        restaurantId: restaurant.id,
        source: "ecommerce",
        customerName: String(customerName).trim(),
        customerPhone: normalizePhoneCL(customerPhone) || String(customerPhone).trim(),
        customerEmail: customerEmail?.trim() || null,
        orderType: orderType === "DELIVERY" ? "DELIVERY" : "PICKUP",
        deliveryAddress: deliveryAddress?.trim() || null,
        deliveryAddressParts: isDelivery && deliveryAddressParts && typeof deliveryAddressParts === "object" ? (deliveryAddressParts as object) : undefined,
        deliveryLat: isDelivery && Number.isFinite(Number(deliveryLat)) ? Number(deliveryLat) : null,
        deliveryLng: isDelivery && Number.isFinite(Number(deliveryLng)) ? Number(deliveryLng) : null,
        paymentMethod,
        paymentStatus: isOnline ? "pending" : "unpaid",
        paymentGateway: isOnline ? paymentMethod : null,
        items: storedItems as unknown as object,
        total,
        deliveryFee,
        discount,
        couponCode: appliedCoupon?.code ?? null,
        notes: finalNotes,
        customerNote: customerNote?.trim() || null,
        orderNumber,
        status: isOnline ? "PENDING" : "ACCEPTED",
        statusHistory: [{ status: isOnline ? "PENDING" : "ACCEPTED", ts: new Date().toISOString() }],
        scheduledFor: scheduledDate,
        guestId: guestId && typeof guestId === "string" && guestId.length > 10 ? guestId : null,
        fromApp: fromApp === true,
        // Tiempo prometido al cliente = el waitTime (delivery/retiro) vigente al pedir.
        promisedMinutes: estimatedMinutes,
      },
    });

    // Cliente único (004): otros ids del dispositivo (?gid= desde otro dominio) y consentimiento.
    // Nunca bloquea el pedido; si falta la migración 09 no guarda nada.
    try {
      const otros: unknown[] = Array.isArray((body as { guestIdsOtros?: unknown }).guestIdsOtros) ? ((body as { guestIdsOtros: unknown[] }).guestIdsOtros).slice(0, 5) : [];
      for (const g of otros) await registrarDispositivo({ restaurantId: restaurant.id, guestId: g, canal: "tienda", refId: order.id, email: customerEmail, telefono: customerPhone });
      await guardarConsentimiento({
        restaurantId: restaurant.id, canal: "tienda", consentimiento: (body as { consentimiento?: unknown }).consentimiento, local: restaurant.name,
        refId: order.id, guestId, email: customerEmail, telefono: customerPhone, ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
      });
    } catch { /* best-effort */ }

    // Registrar el uso del cupón (para los límites de uso) SOLO si el pago es
    // offline (el pedido ya queda ACCEPTED). En pagos online el uso se registra al
    // confirmarse el pago, para no "quemar" el cupón si el cliente abandona el pago.
    if (appliedCoupon && !isOnline) {
      await registerCouponUse({ id: order.id, restaurantId: restaurant.id, couponCode: appliedCoupon.code, customerPhone: String(customerPhone).trim() });
    }

    // Guardar la dirección en el perfil del cliente logueado (para "Mis direcciones").
    if (isDelivery && deliveryAddress?.trim()) {
      const qrUserId = req.cookies.get("qr_user_id")?.value;
      if (qrUserId) {
        try {
          const u = await prisma.qRUser.findUnique({ where: { id: qrUserId }, select: { savedAddresses: true } });
          if (u) {
            const addr = deliveryAddress.trim();
            const todas = Array.isArray(u.savedAddresses) ? (u.savedAddresses as { address: string; lat?: number | null; lng?: number | null; label?: string | null }[]) : [];
            // Si ya estaba guardada conserva su nombre (Casa, Trabajo… que el cliente le puso en Mi cuenta).
            const label = todas.find((a) => a?.address === addr)?.label ?? null;
            const prev = todas.filter((a) => a?.address && a.address !== addr);
            const next = [{ address: addr, lat: Number.isFinite(Number(deliveryLat)) ? Number(deliveryLat) : null, lng: Number.isFinite(Number(deliveryLng)) ? Number(deliveryLng) : null, label }, ...prev].slice(0, 8);
            await prisma.qRUser.update({ where: { id: qrUserId }, data: { savedAddresses: next as unknown as object } });
          }
        } catch { /* best-effort */ }
      }
    }

    // ── Pago offline ──
    // Pedido de prueba en un local DEMO: solo se guarda y se pasa a su propio POS.
    // Sin Purchase a Meta, sin envío a Toteat, sin correos ni notificaciones.
    if (restaurant.isDemo) {
      await mirrorOnlineOrderToCentro(order.id, "web").catch((e) => console.error("[ecommerce/checkout] demo mirror:", e));
      return NextResponse.json({ ok: true, orderId: order.id, paid: false, demo: true, total });
    }

    if (!isOnline) {
      // Pedido colocado (efectivo/transferencia = se paga al recibir) → Purchase a Meta (CAPI).
      void fireMetaPurchase(order.id, req);
      if (scheduledDate) {
        // Pedido programado: NO se envía al POS ni se imprime todavía. El cron
        // de liberación lo despacha (POS + impresión + aviso) `estimado` minutos
        // antes de la hora objetivo. Solo confirmamos al cliente.
        if (customerEmail?.trim()) void sendOrderStatusEmail(order.id, "ACCEPTED");
        return NextResponse.json({ ok: true, orderId: order.id, paid: false, scheduled: true });
      }
      const pos = await dispatchOrderToPos(order.id, { channel: "web" }).catch((e) => ({ ok: false, message: String(e) }));
      await mirrorOnlineOrderToCentro(order.id, "web").catch((e) => console.error("[ecommerce/checkout] mirror:", e));
      notifyNewEcommerceOrder({ id: order.id, restaurantId: restaurant.id, customerName: order.customerName, total, orderType: order.orderType }).catch(() => {});
      // Correo de confirmación al cliente (con el link de seguimiento).
      if (customerEmail?.trim()) void sendOrderStatusEmail(order.id, "ACCEPTED");
      return NextResponse.json({ ok: true, orderId: order.id, paid: false, pos, total });
    }

    const origin = req.nextUrl.origin;

    // ── Pago online: Flow ──
    if (paymentMethod === "flow") {
      const email = customerEmail!.trim();
      const init = await flowInit(
        order.id,
        `Pedido #${orderNumber}`,
        total,
        email,
        `${origin}/api/ecommerce/flow/confirm`,
        `${origin}/api/ecommerce/flow/return`,
        flowSettingsFor(restaurant),
      );
      if (!init.ok || !init.redirectUrl || !init.token) {
        await prisma.onlineOrder.update({ where: { id: order.id }, data: { paymentStatus: "failed" } });
        return NextResponse.json({ error: init.error || "No se pudo iniciar el pago con Flow" }, { status: 502 });
      }
      await prisma.onlineOrder.update({ where: { id: order.id }, data: { flowToken: init.token } });
      return NextResponse.json({ ok: true, orderId: order.id, redirectUrl: init.redirectUrl, total });
    }

    // ── Pago online: MercadoPago ──
    if (paymentMethod === "mercadopago") {
      const back = `${origin}/api/ecommerce/mercadopago/return?order=${order.id}`;
      const init = await mpCreatePreference(
        {
          title: `Pedido #${orderNumber}`,
          amount: total,
          email: customerEmail?.trim() || undefined,
          externalReference: order.id,
          successUrl: back,
          failureUrl: back,
          pendingUrl: back,
          notificationUrl: `${origin}/api/ecommerce/mercadopago/confirm?order=${order.id}`,
          autoReturn: origin.startsWith("https://"), // MP exige back_urls https para auto_return
        },
        mercadopagoSettingsFor(restaurant),
      );
      if (!init.ok || !init.redirectUrl) {
        await prisma.onlineOrder.update({ where: { id: order.id }, data: { paymentStatus: "failed" } });
        return NextResponse.json({ error: init.error || "No se pudo iniciar el pago con MercadoPago" }, { status: 502 });
      }
      return NextResponse.json({ ok: true, orderId: order.id, redirectUrl: init.redirectUrl, total });
    }

    // ── Pago online: TUU (Haulmer) ──
    if (paymentMethod === "tuu") {
      const email = customerEmail?.trim();
      if (!email) {
        await prisma.onlineOrder.update({ where: { id: order.id }, data: { paymentStatus: "failed" } });
        return NextResponse.json({ error: "El email es obligatorio para pagar con TUU" }, { status: 400 });
      }
      const nameParts = String(customerName).trim().split(/\s+/).filter(Boolean);
      const firstName = nameParts[0] || "Cliente";
      const lastName = nameParts.slice(1).join(" ") || firstName;
      const init = await tuuInit(
        {
          amount: total,
          reference: order.id,
          description: `Pedido #${orderNumber}`,
          shopName: restaurant.name || "Tienda",
          customer: { email, firstName, lastName, phone: normalizePhoneCL(customerPhone) || undefined },
          urlCallback: `${origin}/api/ecommerce/tuu/callback`,
          urlComplete: `${origin}/api/ecommerce/tuu/return`,
          urlCancel: `${origin}/api/ecommerce/tuu/return?cancel=1`,
        },
        tuuSettingsFor(restaurant),
      );
      if (!init.ok || !init.redirectUrl) {
        await prisma.onlineOrder.update({ where: { id: order.id }, data: { paymentStatus: "failed" } });
        return NextResponse.json({ error: init.error || "No se pudo iniciar el pago con TUU" }, { status: 502 });
      }
      return NextResponse.json({ ok: true, orderId: order.id, redirectUrl: init.redirectUrl, total });
    }

    // ── Pago online: Webpay ──
    const buyOrder = `qc${order.id.slice(-22)}`; // máx 26 chars
    const returnUrl = `${origin}/api/ecommerce/webpay/return`;
    const init = await webpayInit(buyOrder, order.id, total, returnUrl, webpaySettingsFor(restaurant));
    if (!init.ok || !init.url || !init.token) {
      await prisma.onlineOrder.update({ where: { id: order.id }, data: { paymentStatus: "failed" } });
      return NextResponse.json({ error: init.error || "No se pudo iniciar el pago" }, { status: 502 });
    }
    await prisma.onlineOrder.update({ where: { id: order.id }, data: { webpayToken: init.token, webpayBuyOrder: buyOrder } });

    return NextResponse.json({ ok: true, orderId: order.id, url: init.url, token: init.token, total });
  } catch (e) {
    console.error("[ecommerce/checkout]", e);
    return NextResponse.json({ error: "Error al procesar el pedido" }, { status: 500 });
  }
}

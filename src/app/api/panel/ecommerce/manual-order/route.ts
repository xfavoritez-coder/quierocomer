import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess } from "@/lib/ecommerce/panelAuth";
import { dispatchOrderToPos } from "@/lib/ecommerce/pos";
import { mirrorOnlineOrderToCentro } from "@/lib/ecommerce/centroMirror";
import { normalizePhoneCL } from "@/lib/ecommerce/phoneCL";
import { nextOrderNumber } from "@/lib/ecommerce/orderNumber";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { parseWaitMinutes, validateScheduledFor } from "@/lib/ecommerce/scheduling";
import { parseHours } from "@/lib/ecommerce/hours";
import { parseCoupons, validateCoupon, computeDiscount } from "@/lib/ecommerce/coupons";
import { isRecoveryCouponCode, validateRecoveryCoupon } from "@/lib/ecommerce/recoveryCoupon";
import { registerCouponUse } from "@/lib/ecommerce/couponUse";
import { parseCentroPedidosConfig, posScheduleSettings } from "@/lib/ecommerce/config";

export const runtime = "nodejs";

async function verifyAccess(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId.startsWith("tm_")) {
    return teamMemberCanAccess(panelId.slice(3), restaurantId);
  }
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

interface ManualItem {
  product_id: string;
  name: string;
  unit_price: number; // ya viene 0 si es cortesía
  quantity: number;
  toteat_code?: string | null;
  comment?: string;
  courtesy?: boolean;
  courtesyReason?: string;
  // Cuentas por cliente (mesa): nº de comensal al que pertenece el ítem (1..N; null = compartido).
  seat?: number | null;
  options?: { group_id: string; group_name: string; value_id: string; value: string; price_delta: number; toteat_modifier_code?: string | null }[];
  // Carta compartida: id del local DUEÑO de la carta de la que salió este ítem (null = carta de este local).
  menu_restaurant_id?: string | null;
  menu_brand_name?: string | null;
  menu_brand_logo?: string | null;
}

/**
 * POST /api/panel/ecommerce/manual-order
 * Crea un pedido tomado en mostrador ("Tomar pedidos") dentro del pilar Ecommerce.
 * - source='ecommerce' → aparece en /panel/ecommerce/pedidos (y llega por Realtime).
 * - Queda ACCEPTED (offline, por pagar). Descuento y envío los ingresa el staff.
 * - Opcionalmente lo despacha al POS (Toteat).
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      restaurantId, customerName, customerPhone, orderType, deliveryAddress, deliveryAddressParts,
      deliveryLat, deliveryLng, items, notes, paymentMethod, discount, deliveryFee, sendToPos, posNative, tableLabel, covers, garzon, guestNames,
      cashPaysWith, cashExact, couponCode, couponRestaurantId, scheduledFor,
    } = body as {
      restaurantId?: string; customerName?: string; customerPhone?: string; orderType?: string;
      deliveryAddress?: string; deliveryAddressParts?: Record<string, string> | null; deliveryLat?: number; deliveryLng?: number; items?: ManualItem[];
      notes?: string; paymentMethod?: string; discount?: number; deliveryFee?: number; sendToPos?: boolean; posNative?: boolean; tableLabel?: string; covers?: number; garzon?: string; guestNames?: Record<string, string> | null;
      cashPaysWith?: number | null; cashExact?: boolean; couponCode?: string; couponRestaurantId?: string; scheduledFor?: string;
    };

    // Venta rápida: no requiere nombre del cliente; el nombre es un correlativo
    // diario ("Rápida #N") que se reinicia cada día. Se guarda como retiro.
    const isQuick = orderType === "QUICK";
    // Mesa (dine-in): el pedido se ancla a una mesa (tableLabel), SIN correlativo
    // visible y sin requerir nombre de cliente. Se guarda como PosOrder dine-in
    // (ver centroMirror) al que luego se le agregan rondas (cuenta corriente).
    const isDineIn = orderType === "DINEIN";
    const tableLbl = String(tableLabel ?? "").trim();

    if (!restaurantId) return NextResponse.json({ error: "restaurantId requerido" }, { status: 400 });
    if (!(await verifyAccess(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (isDineIn && !tableLbl) return NextResponse.json({ error: "Falta la mesa" }, { status: 400 });
    if (!isQuick && !isDineIn && !customerName?.trim()) return NextResponse.json({ error: "Falta el nombre del cliente" }, { status: 400 });
    if (!Array.isArray(items) || !items.length) return NextResponse.json({ error: "El pedido no tiene productos" }, { status: 400 });
    if (!isDineIn && !paymentMethod) return NextResponse.json({ error: "Falta el medio de pago" }, { status: 400 });

    // Check order limit (only for online orders, not POS dine-in/quick)
    if (!isDineIn && !isQuick) {
      const { canPlaceOrder } = await import("@/lib/billing/order-limits");
      const orderCheck = await canPlaceOrder(restaurantId);
      if (!orderCheck.allowed) return NextResponse.json({ error: orderCheck.reason }, { status: 429 });
    }

    // ¿Este pedido del POS debe enviarse a Toteat?
    //  - Flujo clásico: el cliente pide `sendToPos` y el local NO es POS nativo.
    //  - Modo híbrido Toteat (flag por local): el POS nativo (tomador) TAMBIÉN manda a
    //    Toteat los pedidos NO dine-in (los dine-in se cierran aparte, al pagar).
    const restCfg = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { centroPedidosConfig: true, ecommerceStoreConfig: true, ecommerceCoupons: true, ecommerceHours: true } });
    const centroCfg = (restCfg?.centroPedidosConfig && typeof restCfg.centroPedidosConfig === "object" && !Array.isArray(restCfg.centroPedidosConfig)) ? (restCfg.centroPedidosConfig as Record<string, unknown>) : {};
    const posSendToToteat = centroCfg.posSendToToteat === true;
    const dispatchToToteat = (!!sendToPos && !posNative) || (!!posNative && posSendToToteat && !isDineIn);
    // El flujo CLÁSICO (ecommerce/manual con sendToPos, no nativo) BLOQUEA si falta
    // código: el pedido no debe existir sin comandarse. El flujo HÍBRIDO (POS nativo)
    // NO bloquea: el pedido vive en el POS igual; el envío a Toteat es best-effort
    // (si falta código o Toteat falla, se crea igual y queda el error para reintentar).
    const blockOnMissingCode = !!sendToPos && !posNative;

    if (blockOnMissingCode) {
      const missing = Array.from(new Set(items.filter((it) => !it.toteat_code || !String(it.toteat_code).trim()).map((it) => it.name)));
      if (missing.length) return NextResponse.json({ error: `No se puede comandar al POS: falta el código producto POS externo en: ${missing.join(", ")}. Asígnalo en la carta.` }, { status: 400 });
    }

    const isDelivery = orderType === "DELIVERY";

    // Tiempo prometido al cliente (solo delivery/retiro; venta rápida y mesa no aplican):
    // el waitTime vigente en la config del local al momento de tomar el pedido.
    const storeCfgMO = parseStoreConfig(restCfg?.ecommerceStoreConfig);
    const estimatedMinutesMO = parseWaitMinutes(isDelivery ? storeCfgMO.waitTimeDelivery : storeCfgMO.waitTimePickup);
    const promisedMinutes = (!isDineIn && !isQuick) ? estimatedMinutesMO : null;

    // Pedido programado tomado por el cajero: el cliente dijo a qué hora lo quiere. Se
    // guarda scheduledFor y el pedido NO entra a cocina/POS ahora: el cron lo libera en
    // "hora objetivo − tiempo del local" (igual que los del ecommerce). Solo delivery/
    // retiro; mesa y venta rápida no se programan. Usa la config de programación del POS
    // (habilitado + días de anticipación), que hereda la del ecommerce si no se definió.
    let scheduledDate: Date | null = null;
    const wantsSchedule = !isDineIn && !isQuick && typeof scheduledFor === "string" && scheduledFor.trim().length > 0;
    if (wantsSchedule) {
      const posSched = posScheduleSettings(parseCentroPedidosConfig(centroCfg));
      if (!posSched.enabled) return NextResponse.json({ error: "La programación de pedidos está desactivada en el POS." }, { status: 400 });
      const v = validateScheduledFor({ iso: scheduledFor!.trim(), hours: parseHours(restCfg?.ecommerceHours), maxDaysAhead: posSched.maxDaysAhead, estimatedMinutes: estimatedMinutesMO });
      if (!v.ok) return NextResponse.json({ error: v.error || "Hora programada inválida" }, { status: 400 });
      scheduledDate = v.date!;
    }

    // Venta rápida: si el cajero escribió un nombre (opción "Pedir nombre en venta
    // rápida"), se respeta; si no, nombre = correlativo diario "Venta rápida #N"
    // (se reinicia cada día, hora de Chile). N = cuántas ventas rápidas ANÓNIMAS van hoy + 1.
    let effectiveName = String(customerName ?? "").trim();
    if (isQuick && !effectiveName) {
      const now = new Date();
      const chileWall = new Date(now.toLocaleString("en-US", { timeZone: "America/Santiago" }));
      const offsetMs = now.getTime() - chileWall.getTime();
      const startWall = new Date(chileWall); startWall.setHours(0, 0, 0, 0);
      const startUtc = new Date(startWall.getTime() + offsetMs);
      const todayCount = await prisma.onlineOrder.count({
        where: { restaurantId, customerName: { startsWith: "Venta rápida #" }, createdAt: { gte: startUtc } },
      });
      effectiveName = `Venta rápida #${todayCount + 1}`;
    }
    // Mesa: el "nombre" es la mesa (el board igual muestra tableLabel para dine-in).
    if (isDineIn) effectiveName = String(customerName ?? "").trim() || `Mesa ${tableLbl}`;

    // Subtotal server-side (nunca confiar en el total del cliente). El staff sí
    // define descuento y envío manualmente (endpoint autenticado por panel).
    const subtotal = Math.round(items.reduce((s, it) => s + Number(it.unit_price) * Number(it.quantity), 0));
    const fee = isDelivery ? Math.max(0, Math.round(Number(deliveryFee) || 0)) : 0;

    // Cupón escrito por el cajero en el tomador: se valida y canjea server-side con
    // EXACTAMENTE la misma lógica que el checkout del ecommerce (cupones manuales del
    // local + cupones de recuperación VUELVE-*), para que pase por toda la trazabilidad
    // (EcommerceCouponUse + conversión de RecoveryEnrollment). Solo aplica a delivery/
    // retiro con cliente; no en mesa ni venta rápida anónima. Si el cupón se aplica,
    // su descuento REEMPLAZA al descuento manual.
    let disc = Math.min(Math.max(0, Math.round(Number(discount) || 0)), subtotal);
    let appliedCouponCode: string | null = null;
    let couponOwnerId = restaurantId; // local contra el que se canjea (puede ser el dueño de la carta compartida)
    let couponNote: string | null = null;
    const rawCoupon = String(couponCode ?? "").toUpperCase().trim();
    if (rawCoupon && !isDineIn && !isQuick) {
      // Intenta resolver el cupón contra un local dueño (ownerId). Devuelve el descuento
      // y la nota si es válido; si no, si el código EXISTE en ese local (para preferir su
      // error específico sobre un simple "no encontrado" de otra marca).
      const resolveFor = async (ownerId: string): Promise<{ ok: true; discount: number; note: string | null; code: string } | { ok: false; exists: boolean; error: string }> => {
        const owner = await prisma.restaurant.findUnique({ where: { id: ownerId }, select: { ecommerceCoupons: true } });
        const found = parseCoupons(owner?.ecommerceCoupons).find((c) => c.code === rawCoupon);
        if (!found && isRecoveryCouponCode(rawCoupon)) {
          const r = await validateRecoveryCoupon(rawCoupon, ownerId);
          if (r.ok) return { ok: true, discount: computeDiscount(r.coupon, subtotal, fee), note: null, code: r.coupon.code };
          return { ok: false, exists: r.error !== "Cupón no encontrado", error: r.error };
        }
        if (!found) return { ok: false, exists: false, error: "El cupón ya no existe" };
        const v = validateCoupon(found, { subtotal, orderType: isDelivery ? "DELIVERY" : "PICKUP", fromApp: false });
        if (!v.valid) return { ok: false, exists: true, error: v.error || "El cupón no es válido" };
        if (found.maxUses && (await prisma.ecommerceCouponUse.count({ where: { restaurantId: ownerId, couponCode: found.code } })) >= found.maxUses) {
          return { ok: false, exists: true, error: "Este cupón ya alcanzó su límite de usos" };
        }
        if (found.maxUsesPerUser && customerPhone && (await prisma.ecommerceCouponUse.count({ where: { restaurantId: ownerId, couponCode: found.code, customerPhone: String(customerPhone).trim() } })) >= found.maxUsesPerUser) {
          return { ok: false, exists: true, error: "Este cupón ya alcanzó su límite de usos" };
        }
        const note = found.type === "product" ? `🎁 Cupón ${found.code}: producto gratis${found.label ? ` (${found.label})` : ""}` : null;
        return { ok: true, discount: computeDiscount(found, subtotal, fee), note, code: found.code };
      };

      // Candidatos: primero el local que toma el pedido; luego, si vende la carta de otra
      // marca (carta compartida con atribución al dueño), ese dueño. Así un VUELVE-* de la
      // marca de la carta se acepta aunque lo tome físicamente otro local, y un cupón del
      // propio local también. Se canjea contra el dueño donde resultó válido.
      const candidates = [restaurantId];
      const sharedOwner = String(couponRestaurantId ?? "").trim();
      if (sharedOwner && sharedOwner !== restaurantId) candidates.push(sharedOwner);

      let resolved: { discount: number; note: string | null; code: string; ownerId: string } | null = null;
      let bestErr: string | null = null;
      let bestErrFromExisting = false;
      for (const ownerId of candidates) {
        const r = await resolveFor(ownerId);
        if (r.ok) { resolved = { discount: r.discount, note: r.note, code: r.code, ownerId }; break; }
        if (!bestErr || (r.exists && !bestErrFromExisting)) { bestErr = r.error; bestErrFromExisting = r.exists; }
      }
      if (!resolved) return NextResponse.json({ error: `No se pudo aplicar el cupón: ${(bestErr || "no es válido").replace(/\.\s*$/, "")}.`, couponInvalid: true }, { status: 400 });
      disc = resolved.discount;
      couponNote = resolved.note;
      appliedCouponCode = resolved.code;
      couponOwnerId = resolved.ownerId;
    }

    const total = Math.max(0, subtotal + fee - disc);

    // Correlativo por restaurante (atómico; ver nextOrderNumber).
    const orderNumber = await nextOrderNumber(restaurantId);

    // Nota general: solo notas generales + cortesías. El comentario por ítem NO
    // va aquí (iría junto a los acompañamientos); se guarda en el ítem y se
    // muestra en su propia línea (comanda del agente) y junto al producto en Toteat.
    const extraNotes: string[] = [];
    for (const it of items) {
      if (it.courtesy) extraNotes.push(`🎁 Cortesía: ${it.name}${it.courtesyReason ? ` (${it.courtesyReason})` : ""}`);
    }
    const finalNotes = [notes?.trim(), ...extraNotes, couponNote].filter(Boolean).join(" · ") || null;

    // Items en formato superset (visor/panel + POS), igual que el checkout.
    const storedItems = items.map((it) => ({
      dishName: it.name,
      quantity: it.quantity,
      unitTotal: it.unit_price,
      selectedOptions: (it.options ?? []).map((o) => ({ optionName: o.value })),
      courtesy: !!it.courtesy,
      comment: it.comment?.trim() || null,
      // datos para el POS (Toteat)
      name: it.name,
      product_id: it.product_id,
      unit_price: it.unit_price,
      toteat_code: it.toteat_code ?? null,
      // Cuentas por cliente (mesa): nº de comensal del ítem.
      seat: typeof it.seat === "number" && it.seat > 0 ? Math.round(it.seat) : null,
      options: it.options ?? [],
      // Carta compartida: marca dueña del ítem (para atribución de ventas por ítem + pill).
      menuRestaurantId: it.menu_restaurant_id ?? null,
      menuBrandName: it.menu_brand_name ?? null,
      menuBrandLogo: it.menu_brand_logo ?? null,
    }));

    const order = await prisma.onlineOrder.create({
      data: {
        restaurantId,
        source: "ecommerce",
        channel: "manual", // creado desde el tomador de pedidos (no es de la tienda pública)
        customerName: effectiveName,
        customerPhone: normalizePhoneCL(customerPhone) || customerPhone?.trim() || "",
        customerEmail: null,
        orderType: isDelivery ? "DELIVERY" : "PICKUP",
        deliveryAddress: isDelivery ? (deliveryAddress?.trim() || null) : null,
        // Dine-in: marcamos la mesa en deliveryAddressParts ({dineIn,tableLabel})
        // para que el espejo (centroMirror) cree el PosOrder como dine-in SIN tocar
        // el schema del OnlineOrder. `lastRound` = los ítems de esta ronda, que la
        // cola de impresión (Path B) usa para la comanda de cocina (solo esta ronda).
        deliveryAddressParts: isDineIn
          ? ({
              dineIn: true,
              tableLabel: tableLbl,
              ...(covers != null && Number(covers) > 0 ? { covers: Math.max(1, Math.round(Number(covers))) } : {}),
              ...(String(garzon ?? "").trim() ? { garzon: String(garzon).trim() } : {}),
              ...(guestNames && typeof guestNames === "object" && Object.keys(guestNames).length > 0 ? { guestNames } : {}),
              lastRound: items.map((it) => ({ name: it.name, quantity: it.quantity, options: (it.options ?? []).map((o) => o.value), note: it.comment || null })),
            } as object)
          : isDelivery && deliveryAddressParts && typeof deliveryAddressParts === "object" ? (deliveryAddressParts as object) : undefined,
        // Dine-in: pide imprimir la comanda ya (el agente la toma de la cola y la
        // enruta a la impresora de cocina configurada), sin depender del printMode.
        ...(isDineIn ? { printRequestedAt: new Date() } : {}),
        deliveryLat: isDelivery && Number.isFinite(Number(deliveryLat)) ? Number(deliveryLat) : null,
        deliveryLng: isDelivery && Number.isFinite(Number(deliveryLng)) ? Number(deliveryLng) : null,
        paymentMethod: paymentMethod || "pendiente",
        paymentStatus: "unpaid",
        paymentGateway: null,
        items: storedItems as unknown as object,
        total,
        deliveryFee: fee,
        discount: disc,
        couponCode: appliedCouponCode,
        notes: finalNotes,
        orderNumber,
        status: "ACCEPTED",
        statusHistory: [{ status: "ACCEPTED", ts: new Date().toISOString() }],
        promisedMinutes,
        // Programado: queda en espera; el cron lo libera a su hora. scheduledReleasedAt
        // nulo = aún no entró a cocina/POS.
        ...(scheduledDate ? { scheduledFor: scheduledDate } : {}),
      },
    });

    // Despacho a Toteat + espejo al Centro: SOLO si NO es programado. Un pedido
    // programado se queda en espera (sin PosOrder, sin comanda) hasta que el cron lo
    // libere a su hora — ahí recién se despacha, se espeja y se imprime.
    let pos: { ok: boolean; message: string; skipped?: boolean } | null = null;
    if (!scheduledDate) {
      // Despacho a Toteat: flujo clásico (no nativo) o modo híbrido (nativo + flag).
      if (dispatchToToteat) pos = await dispatchOrderToPos(order.id, { channel: "manual" }).catch((e) => ({ ok: false, message: String(e) }));
      // Espeja el pedido al Centro de pedidos (PosOrder). Normalmente solo cuando el
      // local NO gestiona por POS; con posNative se fuerza (el POS nativo no envía a
      // Toteat, así que el PosOrder debe crearse acá para verse en el board y chips).
      // Se AWAITea (antes era void fire-and-forget): en serverless, al enviar la
      // respuesta la función se congela y la promesa pendiente se mataba a mitad →
      // a veces no se creaba el PosOrder y la mesa salía vacía aunque la comanda
      // se imprimiera. Awaiteando garantiza que el PosOrder exista antes de responder.
      await mirrorOnlineOrderToCentro(order.id, "manual", { force: !!posNative }).catch((e) => {
        console.error("[ecommerce/manual-order] mirror falló", order.id, e);
      });
    }

    // Canje del cupón: el pedido del tomador es offline (por pagar), así que el uso se
    // registra al crearlo — igual que el checkout offline. Esto marca EcommerceCouponUse
    // (límites de uso) y, si es un VUELVE-*, convierte el RecoveryEnrollment (cliente
    // recuperado), sin esperar al cron. Best-effort: nunca debe tumbar la toma del pedido.
    if (appliedCouponCode) {
      // Se canjea contra el dueño del cupón (couponOwnerId): para la carta compartida es
      // la marca de la carta, no el local físico. El EcommerceCouponUse queda con ese
      // restaurantId para que los límites de uso se cuenten donde vive el cupón.
      await registerCouponUse({
        id: order.id,
        restaurantId: couponOwnerId,
        couponCode: appliedCouponCode,
        customerPhone: normalizePhoneCL(customerPhone) || customerPhone?.trim() || "",
      }).catch((e) => console.error("[ecommerce/manual-order] registerCouponUse", order.id, e));
    }

    // Efectivo: guardar "con cuánto paga" / "monto justo" en el PosOrder para que el
    // motorista sepa el vuelto (se muestra en su app vía payment_method_label). Solo
    // aplica a pedidos en efectivo con dato (paga con N o justo).
    const paysWith = Number(cashPaysWith);
    if (!scheduledDate && paymentMethod === "efectivo" && (cashExact === true || (Number.isFinite(paysWith) && paysWith > 0))) {
      const change = Number.isFinite(paysWith) && paysWith > total ? Math.round(paysWith - total) : 0;
      const cashPayment = { paysWith: Number.isFinite(paysWith) && paysWith > 0 ? Math.round(paysWith) : null, exact: cashExact === true, change };
      try {
        const po = await prisma.posOrder.findUnique({
          where: { restaurantId_externalId: { restaurantId, externalId: `oo-${order.id}` } },
          select: { id: true, rawPayload: true },
        });
        if (po) {
          const prev = (po.rawPayload && typeof po.rawPayload === "object" && !Array.isArray(po.rawPayload)) ? (po.rawPayload as Record<string, unknown>) : {};
          await prisma.posOrder.update({ where: { id: po.id }, data: { rawPayload: { ...prev, cashPayment } as object } });
        }
      } catch (e) { console.error("[manual-order] cashPayment", order.id, e); }
    }

    return NextResponse.json({ ok: true, orderId: order.id, orderNumber, displayName: effectiveName, isQuick, pos, scheduled: !!scheduledDate, scheduledFor: scheduledDate ? scheduledDate.toISOString() : null });
  } catch (e) {
    // Log con el código Prisma/Postgres explícito para poder diagnosticar el 500
    // intermitente (deadlock P2034, timeout, etc.) desde los logs de Vercel.
    const code = (e as { code?: string } | null)?.code;
    const meta = (e as { meta?: unknown } | null)?.meta;
    console.error("[ecommerce/manual-order] fallo al crear pedido", { code, message: String((e as any)?.message ?? e), meta });
    return NextResponse.json({ error: "Error al registrar el pedido", code: code ?? null }, { status: 500 });
  }
}

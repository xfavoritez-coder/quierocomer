import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess } from "@/lib/ecommerce/panelAuth";
import { dispatchOrderToPos } from "@/lib/ecommerce/pos";
import { mirrorOnlineOrderToCentro } from "@/lib/ecommerce/centroMirror";
import { normalizePhoneCL } from "@/lib/ecommerce/phoneCL";
import { nextOrderNumber } from "@/lib/ecommerce/orderNumber";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { parseWaitMinutes } from "@/lib/ecommerce/scheduling";
import { parseCoupons, validateCoupon, computeDiscount } from "@/lib/ecommerce/coupons";
import { isRecoveryCouponCode, validateRecoveryCoupon } from "@/lib/ecommerce/recoveryCoupon";
import { registerCouponUse } from "@/lib/ecommerce/couponUse";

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
      deliveryLat, deliveryLng, items, notes, paymentMethod, discount, deliveryFee, sendToPos, posNative, tableLabel, covers, garzon,
      cashPaysWith, cashExact, couponCode,
    } = body as {
      restaurantId?: string; customerName?: string; customerPhone?: string; orderType?: string;
      deliveryAddress?: string; deliveryAddressParts?: Record<string, string> | null; deliveryLat?: number; deliveryLng?: number; items?: ManualItem[];
      notes?: string; paymentMethod?: string; discount?: number; deliveryFee?: number; sendToPos?: boolean; posNative?: boolean; tableLabel?: string; covers?: number; garzon?: string;
      cashPaysWith?: number | null; cashExact?: boolean; couponCode?: string;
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
    const restCfg = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { centroPedidosConfig: true, ecommerceStoreConfig: true, ecommerceCoupons: true } });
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
      if (missing.length) return NextResponse.json({ error: `No se puede comandar a Toteat: sin código de producto: ${missing.join(", ")}. Asigna el código en la carta.` }, { status: 400 });
    }

    const isDelivery = orderType === "DELIVERY";

    // Tiempo prometido al cliente (solo delivery/retiro; venta rápida y mesa no aplican):
    // el waitTime vigente en la config del local al momento de tomar el pedido.
    const storeCfgMO = parseStoreConfig(restCfg?.ecommerceStoreConfig);
    const promisedMinutes = (!isDineIn && !isQuick)
      ? parseWaitMinutes(isDelivery ? storeCfgMO.waitTimeDelivery : storeCfgMO.waitTimePickup)
      : null;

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
    let couponNote: string | null = null;
    const rawCoupon = String(couponCode ?? "").toUpperCase().trim();
    if (rawCoupon && !isDineIn && !isQuick) {
      const found = parseCoupons(restCfg?.ecommerceCoupons).find((c) => c.code === rawCoupon);
      let applied: { code: string; type: string } | null = null;
      let cErr: string | null = null;
      if (!found && isRecoveryCouponCode(rawCoupon)) {
        const r = await validateRecoveryCoupon(rawCoupon, restaurantId);
        if (r.ok) { applied = r.coupon; disc = computeDiscount(r.coupon, subtotal, fee); }
        else cErr = r.error;
      } else if (!found) {
        cErr = "El cupón ya no existe";
      } else {
        const v = validateCoupon(found, { subtotal, orderType: isDelivery ? "DELIVERY" : "PICKUP", fromApp: false });
        if (!v.valid) cErr = v.error || "El cupón no es válido";
        else {
          let okUses = true;
          if (found.maxUses) okUses = (await prisma.ecommerceCouponUse.count({ where: { restaurantId, couponCode: found.code } })) < found.maxUses;
          if (okUses && found.maxUsesPerUser && customerPhone) {
            okUses = (await prisma.ecommerceCouponUse.count({ where: { restaurantId, couponCode: found.code, customerPhone: String(customerPhone).trim() } })) < found.maxUsesPerUser;
          }
          if (!okUses) cErr = "Este cupón ya alcanzó su límite de usos";
          else {
            applied = found;
            disc = computeDiscount(found, subtotal, fee);
            if (found.type === "product") couponNote = `🎁 Cupón ${found.code}: producto gratis${found.label ? ` (${found.label})` : ""}`;
          }
        }
      }
      if (!applied) return NextResponse.json({ error: `No se pudo aplicar el cupón: ${(cErr || "no es válido").replace(/\.\s*$/, "")}.`, couponInvalid: true }, { status: 400 });
      appliedCouponCode = applied.code;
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
      },
    });

    // Despacho a Toteat: flujo clásico (no nativo) o modo híbrido (nativo + flag).
    let pos: { ok: boolean; message: string; skipped?: boolean } | null = null;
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

    // Canje del cupón: el pedido del tomador es offline (por pagar), así que el uso se
    // registra al crearlo — igual que el checkout offline. Esto marca EcommerceCouponUse
    // (límites de uso) y, si es un VUELVE-*, convierte el RecoveryEnrollment (cliente
    // recuperado), sin esperar al cron. Best-effort: nunca debe tumbar la toma del pedido.
    if (appliedCouponCode) {
      await registerCouponUse({
        id: order.id,
        restaurantId,
        couponCode: appliedCouponCode,
        customerPhone: normalizePhoneCL(customerPhone) || customerPhone?.trim() || "",
      }).catch((e) => console.error("[ecommerce/manual-order] registerCouponUse", order.id, e));
    }

    // Efectivo: guardar "con cuánto paga" / "monto justo" en el PosOrder para que el
    // motorista sepa el vuelto (se muestra en su app vía payment_method_label). Solo
    // aplica a pedidos en efectivo con dato (paga con N o justo).
    const paysWith = Number(cashPaysWith);
    if (paymentMethod === "efectivo" && (cashExact === true || (Number.isFinite(paysWith) && paysWith > 0))) {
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

    return NextResponse.json({ ok: true, orderId: order.id, orderNumber, displayName: effectiveName, isQuick, pos });
  } catch (e) {
    // Log con el código Prisma/Postgres explícito para poder diagnosticar el 500
    // intermitente (deadlock P2034, timeout, etc.) desde los logs de Vercel.
    const code = (e as { code?: string } | null)?.code;
    const meta = (e as { meta?: unknown } | null)?.meta;
    console.error("[ecommerce/manual-order] fallo al crear pedido", { code, message: String((e as any)?.message ?? e), meta });
    return NextResponse.json({ error: "Error al registrar el pedido", code: code ?? null }, { status: 500 });
  }
}

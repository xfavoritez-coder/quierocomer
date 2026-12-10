import { NextRequest, NextResponse, after } from "next/server";
import { mirrorOnlineOrderToCentro } from "@/lib/ecommerce/centroMirror";
import { prisma } from "@/lib/prisma";
import { guardarConsentimiento, guestIdValido, registrarDispositivo } from "@/lib/clienteUnico";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { restaurantId, restaurantSlug, customerName, customerPhone, customerEmail, orderType, deliveryAddress, paymentMethod, items, total, notes } = body;

    if (!restaurantId && !restaurantSlug) return NextResponse.json({ error: "restaurantId required" }, { status: 400 });
    if (!customerName || !customerPhone || !orderType || !paymentMethod || !items || total == null) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    let resId = restaurantId;
    if (!resId && restaurantSlug) {
      const r = await prisma.restaurant.findUnique({ where: { slug: restaurantSlug }, select: { id: true } });
      if (!r) return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
      resId = r.id;
    }

    // Business hours check (Chile timezone)
    // Only enforce if at least one day has open:true — if all days are off, the feature is disabled
    const restaurant = await prisma.restaurant.findUnique({ where: { id: resId }, select: { orderingBusinessHours: true } });
    const rawBH = (restaurant as any)?.orderingBusinessHours;
    if (rawBH && typeof rawBH === "object") {
      const bhDays = Object.values(rawBH as Record<string, any>);
      const anyDayOpen = bhDays.some(d => d?.open === true);
      if (anyDayOpen) {
        const chileNow = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" }));
        const day = String(chileNow.getDay());
        const dayConfig = (rawBH as any)[day];
        if (!dayConfig || !dayConfig.open) {
          return NextResponse.json({ error: "El local está cerrado" }, { status: 409 });
        } else {
          const nowMins = chileNow.getHours() * 60 + chileNow.getMinutes();
          const parseMins = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
          const fromMins = parseMins(dayConfig.from || "00:00");
          const rawTo = dayConfig.to || "23:59";
          const toMins = rawTo === "00:00" ? 1440 : parseMins(rawTo);
          const isClosed = fromMins <= toMins
            ? nowMins < fromMins || nowMins >= toMins
            : nowMins < fromMins && nowMins >= toMins;
          if (isClosed) {
            return NextResponse.json({ error: "El local está cerrado" }, { status: 409 });
          }
        }
      }
    }

    const order = await prisma.onlineOrder.create({
      data: {
        restaurantId: resId,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail?.trim() || null,
        orderType,
        deliveryAddress: deliveryAddress?.trim() || null,
        paymentMethod,
        items,
        total: Math.round(total),
        notes: notes?.trim() || null,
        status: "PENDING",
        statusHistory: [{ status: "PENDING", ts: new Date().toISOString() }],
        // Cliente único (004): cookie del dispositivo (misma columna que usa la tienda online).
        guestId: guestIdValido(body.guestId) ? body.guestId : null,
      },
    });

    // Cliente único: otros ids de este dispositivo (llegaron por ?gid= desde otro dominio) y consentimiento.
    // No bloquea el pedido: si falta la migración 09 no se guarda nada.
    try {
      const otros: unknown[] = Array.isArray(body.guestIdsOtros) ? body.guestIdsOtros.slice(0, 5) : [];
      for (const g of [body.guestId, ...otros]) {
        await registrarDispositivo({ restaurantId: resId, guestId: g, canal: "whatsapp", refId: order.id, email: customerEmail, telefono: customerPhone });
      }
      if (body.consentimiento) {
        const r = await prisma.restaurant.findUnique({ where: { id: resId }, select: { name: true } });
        await guardarConsentimiento({ restaurantId: resId, canal: "whatsapp", consentimiento: body.consentimiento, local: r?.name, refId: order.id, guestId: body.guestId, email: customerEmail, telefono: customerPhone, ip: req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null });
      }
    } catch { /* nunca bloquea el pedido */ }

    // Punto de venta: el pedido de WhatsApp también llega al POS («por confirmar»), igual que
    // los de la tienda online. Si el local usa Toteat no se espeja (lo decide el espejo).
    try { after(() => mirrorOnlineOrderToCentro(order.id, "web").catch((e) => console.error("[orders] mirror POS:", e))); }
    catch { void mirrorOnlineOrderToCentro(order.id, "web").catch(() => {}); }

    // Send push notifications to subscribed panel devices (non-blocking)
    prisma.orderPushSubscription.findMany({ where: { restaurantId: resId, isActive: true } })
      .then(async (subs) => {
        if (subs.length === 0) return;
        const { sendOrderNotification } = await import("@/lib/qr/utils/orderPush");
        for (const sub of subs) {
          try {
            await sendOrderNotification(
              { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
              order.id,
              customerName.trim(),
              Math.round(total),
              orderType
            );
          } catch (e: any) {
            if (e?.statusCode === 410) {
              await prisma.orderPushSubscription.update({ where: { id: sub.id }, data: { isActive: false } });
            }
          }
        }
      })
      .catch(() => {});

    return NextResponse.json({ id: order.id });
  } catch (e) {
    console.error("[POST /api/orders]", e);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}

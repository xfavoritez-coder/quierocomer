import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recordWidgetInstall } from "@/lib/ecommerce/widgetRegistry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/widget/mine   body: { slug, userId }
 *
 * Datos PERSONALES del cliente para los widgets nativos de Hand Roll:
 *  - favorito: el plato que más pide (o su favorito marcado), para "Volver a pedir".
 *  - pedidoActivo: su pedido en curso (estado + seguimiento), si lo hay.
 *
 * Identidad: `userId` = valor de la cookie `qr_user_id` de la tienda (el mismo que
 * identifica al cliente en /api/ecommerce/mi-cuenta). La app nativa lee esa cookie de
 * la WebView y la guarda en almacenamiento compartido para que el widget la mande aquí.
 * Sin userId válido → { favorito: null, pedidoActivo: null } (el widget cae a ofertas).
 */

const ACTIVOS = ["PENDING", "ACCEPTED", "PREPARING", "READY", "IN_DELIVERY"];
// Métodos de pago online (gateway). Un pedido con uno de estos SOLO cuenta como
// "en curso" si ya está pagado; si no, es un intento con pago pendiente/fallido y NO
// debe mostrarse en el widget. Pago contra entrega (efectivo/transferencia) sí cuenta.
const ONLINE_METHODS = ["webpay", "flow", "mercadopago", "tuu"];

function estadoTexto(status: string, orderType: string): string {
  switch (status) {
    case "PENDING":
    case "ACCEPTED": return "Pedido recibido";
    case "PREPARING": return "En preparación";
    case "READY": return orderType === "DELIVERY" ? "Listo, esperando repartidor" : "Listo para retirar";
    case "IN_DELIVERY": return "En camino";
    default: return "En curso";
  }
}

function precioEfectivo(d: { price: number; discountPrice: number | null; appPrice: number | null }): number {
  if (d.appPrice != null && d.appPrice > 0) return d.appPrice;
  if (d.discountPrice != null && d.discountPrice > 0 && d.discountPrice < d.price) return d.discountPrice;
  return d.price;
}

/** Id del plato más pedido por el cliente (según sus últimos pedidos). */
function masPedido(orders: { items: unknown }[]): string | null {
  const conteo = new Map<string, number>();
  for (const o of orders) {
    const items = Array.isArray(o.items) ? (o.items as Record<string, unknown>[]) : [];
    for (const it of items) {
      const id = (it?.dishId ?? it?.id ?? (it?.dish as Record<string, unknown>)?.id) as string | undefined;
      if (!id || typeof id !== "string") continue;
      const qty = Number(it?.quantity ?? it?.qty ?? 1) || 1;
      conteo.set(id, (conteo.get(id) ?? 0) + qty);
    }
  }
  let best: string | null = null;
  let max = 0;
  for (const [id, n] of conteo) if (n > max) { max = n; best = id; }
  return best;
}

export async function POST(req: NextRequest) {
  let body: { slug?: string; userId?: string; device?: string; platform?: string } = {};
  try { body = await req.json(); } catch { /* vacío */ }
  const slug = (body.slug || "hand-roll").trim();
  const userId = (body.userId || "").trim();
  const device = (body.device || "").trim();
  const platform = (body.platform || "").trim();

  const vacio = { favorito: null, pedidoActivo: null, nombre: null as string | null };
  if (!userId) return NextResponse.json(vacio, { headers: { "Cache-Control": "private, no-store" } });

  const [rest, user] = await Promise.all([
    prisma.restaurant.findFirst({
      where: { OR: [{ slug }, { ecommerceStoreConfig: { path: ["customDomain"], equals: slug } }] },
      select: { id: true },
    }),
    prisma.qRUser.findUnique({ where: { id: userId }, select: { id: true, email: true, name: true } }),
  ]);
  if (!rest || !user) return NextResponse.json(vacio, { headers: { "Cache-Control": "private, no-store" } });

  // Registro de instalación del widget, ya identificado con el cliente.
  if (device && platform) {
    await recordWidgetInstall({
      restaurantId: rest.id,
      deviceId: device,
      platform,
      qrUserId: user.id,
      customerName: user.name,
      customerEmail: user.email,
    });
  }

  const donde = { restaurantId: rest.id, source: "ecommerce", customerEmail: { equals: user.email, mode: "insensitive" as const } };

  // Pedido activo (en curso) + últimos pedidos (para el favorito), en paralelo.
  const haceDosDias = new Date(Date.now() - 2 * 864e5);
  const [activo, ultimos, favMarcado] = await Promise.all([
    prisma.onlineOrder.findFirst({
      where: {
        ...donde,
        status: { in: ACTIVOS },
        createdAt: { gte: haceDosDias },
        // Excluye pedidos con pago online no confirmado (pendiente/fallido): solo cuenta
        // si está pagado, o si es pago contra entrega (sin gateway online y método no-online).
        OR: [
          { paymentStatus: "paid" },
          { AND: [{ paymentGateway: null }, { paymentMethod: { notIn: ONLINE_METHODS } }] },
        ],
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, orderNumber: true, status: true, orderType: true },
    }),
    prisma.onlineOrder.findMany({
      where: { ...donde, status: { not: "CANCELLED" } },
      orderBy: { createdAt: "desc" }, take: 30, select: { items: true },
    }),
    prisma.dishFavorite.findFirst({
      where: { qrUserId: user.id, restaurantId: rest.id },
      orderBy: { createdAt: "desc" }, select: { dishId: true },
    }),
  ]);

  // Favorito: el más pedido; si no hay, el marcado como favorito.
  const favDishId = masPedido(ultimos) ?? favMarcado?.dishId ?? null;
  let favorito: { id: string; nombre: string; precio: number; imagen: string | null } | null = null;
  if (favDishId) {
    const d = await prisma.dish.findFirst({
      where: { id: favDishId, restaurantId: rest.id, isActive: true, deletedAt: null },
      select: { id: true, name: true, price: true, discountPrice: true, appPrice: true, photos: true },
    });
    if (d) {
      favorito = { id: d.id, nombre: d.name, precio: Math.round(precioEfectivo(d)), imagen: d.photos?.[0] ?? null };
    }
  }

  const pedidoActivo = activo
    ? { orderId: activo.id, orderNumber: activo.orderNumber, estado: activo.status, texto: estadoTexto(activo.status, activo.orderType) }
    : null;

  const nombre = (user.name || "").trim().split(/\s+/)[0] || null;
  return NextResponse.json({ nombre, favorito, pedidoActivo }, { headers: { "Cache-Control": "private, no-store" } });
}

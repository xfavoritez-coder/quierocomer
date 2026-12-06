// ═══════════════════════════════════════════════════════════
//  Webhook de Fudo (Integrations API). Fudo notifica el avance de los
//  pedidos que NOSOTROS inyectamos por la API (ver src/lib/ecommerce/fudo.ts):
//    ORDER-REJECTED · ORDER-CONFIRMED · ORDER-READY-TO-DELIVER ·
//    ORDER-DELIVERY-SENT · ORDER-CLOSED
//
//  Flujo: lee el body CRUDO → ubica el pedido (por externalId = nuestro
//  orderNumber, o por el id de Fudo guardado) → verifica la firma
//  `fudo-signature` (HMAC-SHA256 del body con el clientSecret del local) →
//  mapea el evento a nuestro estado interno.
//
//  ⚠️ ESQUELETO: la forma exacta del payload (dónde viene el evento, el
//  externalId y el id de Fudo) se confirma contra el sandbox/partner de Fudo.
//  La APLICACIÓN del estado al pedido (avanzar opsStage / anular / push al
//  cliente) queda marcada como TODO, igual que hace el webhook de Uber Eats.
// ═══════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseEcommerceConfig } from "@/lib/ecommerce/config";
import { decryptEcommerceSecrets } from "@/lib/ecommerce/configSecrets";
import { verifyFudoSignature, type FudoWebhookEvent } from "@/lib/ecommerce/fudo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type J = Record<string, unknown>;
const obj = (v: unknown): J => (v && typeof v === "object" && !Array.isArray(v) ? (v as J) : {});
const str = (v: unknown): string => (v == null ? "" : String(v)).trim();

/** Mapea el evento de Fudo a nuestro estado interno de pedido. */
function mapEventToStatus(event: string): string | null {
  switch (event as FudoWebhookEvent) {
    case "ORDER-CONFIRMED": return "ACCEPTED";
    case "ORDER-READY-TO-DELIVER": return "READY";
    case "ORDER-DELIVERY-SENT": return "ON_THE_WAY";
    case "ORDER-CLOSED": return "DELIVERED";
    case "ORDER-REJECTED": return "CANCELLED";
    default: return null;
  }
}

export async function POST(req: NextRequest) {
  // Body CRUDO: la firma se calcula sobre estos bytes, ANTES de parsear.
  const rawBody = await req.text();
  const signature = req.headers.get("fudo-signature");

  let payload: J = {};
  try { payload = obj(JSON.parse(rawBody)); } catch { /* body no-JSON → 400 abajo */ }

  // Evento + referencias del pedido. Nombres tentativos: se ajustan al payload real.
  const event = str(payload.event || payload.type || (obj(payload.data).event));
  const data = obj(payload.data ?? payload.order ?? payload);
  const externalId = str(data.externalId ?? data.external_id ?? payload.externalId);
  const fudoOrderId = str(data.id ?? data.orderId ?? payload.orderId);

  if (!event) return NextResponse.json({ error: "sin evento" }, { status: 400 });

  // Ubicar el pedido: por externalId (= nuestro orderNumber) o por el id de Fudo
  // que guardamos al despachar (reutilizamos la columna toteatOrderId como marcador
  // genérico de "id del pedido en el POS externo").
  const order = externalId
    ? await prisma.onlineOrder.findFirst({
        where: { orderNumber: Number.isFinite(Number(externalId)) ? Number(externalId) : -1 },
        select: { id: true, restaurant: { select: { ecommerceConfig: true } } },
      })
    : fudoOrderId
      ? await prisma.onlineOrder.findFirst({
          where: { toteatOrderId: fudoOrderId },
          select: { id: true, restaurant: { select: { ecommerceConfig: true } } },
        })
      : null;

  if (!order) {
    // No lo ubicamos: respondemos 200 para que Fudo no reintente infinitamente,
    // pero no hacemos nada (puede ser un pedido que no inyectamos nosotros).
    return NextResponse.json({ ok: true, ignored: "pedido no encontrado" });
  }

  // Verificar la firma con el clientSecret del local (descifrado).
  const cfg = decryptEcommerceSecrets(parseEcommerceConfig(order.restaurant.ecommerceConfig));
  const clientSecret = cfg.pos?.fudo?.clientSecret || "";
  if (!verifyFudoSignature(rawBody, signature, clientSecret)) {
    return NextResponse.json({ error: "firma inválida" }, { status: 401 });
  }

  const status = mapEventToStatus(event);
  if (!status) return NextResponse.json({ ok: true, ignored: `evento no manejado: ${event}` });

  // TODO(fudo): aplicar `status` al pedido — avanzar opsStage / anular (REJECTED) /
  // marcar entregado (CLOSED) + push al cliente, espejando lo que hace
  // applyUberDeliveryState en el webhook de Uber Eats. Por ahora solo se registra.
  console.log(`[fudo/webhook] ${event} → ${status} para pedido ${order.id} (fudoId=${fudoOrderId || "?"})`);

  return NextResponse.json({ ok: true });
}

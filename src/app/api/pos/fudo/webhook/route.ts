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
import { verifyFudoSignature, applyFudoWebhookEvent } from "@/lib/ecommerce/fudo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type J = Record<string, unknown>;
const obj = (v: unknown): J => (v && typeof v === "object" && !Array.isArray(v) ? (v as J) : {});
const str = (v: unknown): string => (v == null ? "" : String(v)).trim();

export async function POST(req: NextRequest) {
  // Body CRUDO: la firma se calcula sobre estos bytes, ANTES de parsear.
  const rawBody = await req.text();
  const signature = req.headers.get("fudo-signature");

  let payload: J = {};
  try { payload = obj(JSON.parse(rawBody)); } catch { /* body no-JSON → 400 abajo */ }

  // Evento + referencias del pedido. Nombres tentativos: se ajustan al payload real.
  const event = str(payload.event || payload.type || (obj(payload.data).event));
  const data = obj(payload.data ?? payload.order ?? payload);
  // externalId = nuestro OnlineOrder.id (único global, lo mandamos al crear el pedido).
  const externalId = str(data.externalId ?? data.external_id ?? payload.externalId);
  // id de Fudo del pedido (lo guardamos al despachar en toteatOrderId, también único).
  const fudoOrderId = str(data.id ?? data.orderId ?? payload.orderId);

  if (!event) return NextResponse.json({ error: "sin evento" }, { status: 400 });

  // Ubicar el pedido por el id de Fudo (toteatOrderId) o por nuestro id (externalId).
  // Ambos son únicos globales → sin ambigüedad entre locales.
  const order =
    (fudoOrderId
      ? await prisma.onlineOrder.findFirst({
          where: { toteatOrderId: fudoOrderId },
          select: { id: true, restaurantId: true, restaurant: { select: { ecommerceConfig: true } } },
        })
      : null) ??
    (externalId
      ? await prisma.onlineOrder.findUnique({
          where: { id: externalId },
          select: { id: true, restaurantId: true, restaurant: { select: { ecommerceConfig: true } } },
        })
      : null);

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

  // Aplicar el estado al pedido: avanza el status que ve el cliente + push, o cancela
  // (ORDER-REJECTED). Monotónico y best-effort.
  const result = await applyFudoWebhookEvent(order.id, order.restaurantId, event);
  return NextResponse.json({ ok: true, ...result });
}

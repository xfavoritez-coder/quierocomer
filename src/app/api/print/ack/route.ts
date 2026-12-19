import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// El agente confirma que imprimió una comanda → se marca printedAt para no repetir.
// POST /api/print/ack  { token, orderId }
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const token = (body?.token || "").toString().trim();
  const orderId = (body?.orderId || "").toString().trim();
  if (!token || !orderId) return NextResponse.json({ ok: false, error: "Faltan datos" }, { status: 400 });

  const restaurant = await prisma.restaurant.findFirst({
    where: { ecommerceStoreConfig: { path: ["printToken"], equals: token } },
    select: { id: true, ecommerceStoreConfig: true },
  });
  if (!restaurant) return NextResponse.json({ ok: false, error: "Token inválido" }, { status: 401 });

  // Impresión de prueba: no hay pedido real; marcamos printTestAckAt en la config
  // para que la cola deje de ofrecer el ticket sintético.
  if (orderId.startsWith("test-")) {
    // Sobre el JSON crudo (no sobre parseStoreConfig, que bota las claves extra como los correos importados de
    // Recuperación, anuncios o datos de transferencia).
    const raw = restaurant.ecommerceStoreConfig && typeof restaurant.ecommerceStoreConfig === "object" && !Array.isArray(restaurant.ecommerceStoreConfig)
      ? (restaurant.ecommerceStoreConfig as Record<string, unknown>) : {};
    const next = { ...raw, printTestAckAt: new Date().toISOString() };
    await prisma.restaurant.update({ where: { id: restaurant.id }, data: { ecommerceStoreConfig: next as unknown as object } });
    return NextResponse.json({ ok: true });
  }

  // Limpia el flag efímero `kitchenOnly` de los parts (reimpresión solo-cocina ya
  // cumplida): si queda pegado no causa daño hoy, pero deja los parts inconsistentes.
  // Se conserva todo lo demás (dineIn/tableLabel/covers/garzon/lastRound).
  const existing = await prisma.onlineOrder.findFirst({
    where: { id: orderId, OR: [{ restaurantId: restaurant.id }, { fulfilledByRestaurantId: restaurant.id }] },
    select: { deliveryAddressParts: true },
  });
  let partsClear: object | undefined;
  const parts = existing?.deliveryAddressParts;
  const p = parts as Record<string, unknown> | null | undefined;
  if (p && typeof p === "object" && !Array.isArray(p) && (p.kitchenOnly || p.precuentaEscpos || p.annulment || p.removedRound)) {
    const rest = { ...p };
    delete rest.kitchenOnly;
    delete rest.precuentaEscpos; // precuenta reenviada ya impresa → quitar el ESC/POS efímero
    delete rest.annulment;       // comanda de anulación ya impresa → quitar flag efímero
    delete rest.removedRound;    // y los ítems eliminados que la acompañaban
    partsClear = rest;
  }

  // Solo marca si el pedido pertenece a ese local o está ruteado a él (POS multimarca).
  const res = await prisma.onlineOrder.updateMany({
    where: { id: orderId, OR: [{ restaurantId: restaurant.id }, { fulfilledByRestaurantId: restaurant.id }] },
    data: { printedAt: new Date(), printRequestedAt: null, reprintTicketOnly: false, ...(partsClear ? { deliveryAddressParts: partsClear } : {}) },
  });
  return NextResponse.json({ ok: res.count > 0 });
}

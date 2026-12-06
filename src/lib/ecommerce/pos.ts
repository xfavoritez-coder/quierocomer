// ═══════════════════════════════════════════════════════════
//  Despacho de pedidos del Ecommerce al POS del restaurante.
//  Proveedores: Toteat o Fudo. Lee el proveedor y credenciales de
//  Restaurant.ecommerceConfig.pos. Idempotente (no reenvía).
// ═══════════════════════════════════════════════════════════
import { prisma } from "@/lib/prisma";
import { parseEcommerceConfig } from "@/lib/ecommerce/config";
import { decryptEcommerceSecrets } from "@/lib/ecommerce/configSecrets";
import { sendOrderToToteat, type PosOrder, type PosOrderItem } from "@/lib/ecommerce/toteat";
import { sendOrderToFudo, type FudoOrderItem } from "@/lib/ecommerce/fudo";

interface StoredCartItem {
  name: string;
  quantity: number;
  unit_price: number;
  // Código de producto del POS externo (Dish.toteatProductId). El nombre del campo
  // es histórico (Toteat), pero es COMPARTIDO: Toteat lo usa como código de texto y
  // Fudo como id numérico de producto. Un solo campo "código producto POS externo".
  toteat_code?: string | null;
  comment?: string | null;
  options?: {
    value: string;
    price_delta: number;
    toteat_modifier_code?: string | null;
  }[];
}

/** Canal de origen del pedido, para distinguir el vendorName en Toteat:
 *  - "manual": lo tomó el staff en "Tomar pedidos" → QC-<Local>
 *  - "web":    lo hizo el cliente en el ecommerce   → QC-<Local>-Web  */
export type PosOrderChannel = "manual" | "web";

export async function dispatchOrderToPos(
  orderId: string,
  opts?: { channel?: PosOrderChannel },
): Promise<{ ok: boolean; message: string; skipped?: boolean }> {
  const order = await prisma.onlineOrder.findUnique({
    where: { id: orderId },
    include: { restaurant: { select: { ecommerceConfig: true, name: true } } },
  });
  if (!order) return { ok: false, message: "orden no encontrada" };
  if (order.toteatOrderId) return { ok: true, message: "ya enviada al POS", skipped: true };

  const cfg = parseEcommerceConfig(order.restaurant.ecommerceConfig);
  const provider = cfg.pos?.provider;
  if (provider !== "toteat" && provider !== "fudo") return { ok: false, message: "POS no configurado", skipped: true };

  const storedItems = (order.items as unknown as StoredCartItem[]) ?? [];

  // ── Mapeo de ítems + validación de códigos según el proveedor ──
  // Ambos POS exigen que cada plato tenga su referencia (toteat_code / fudo_id);
  // si falta, NO se comanda (hay que mapearlo en la carta). Falla con detalle.
  let toteatItems: PosOrderItem[] = [];
  let fudoItems: FudoOrderItem[] = [];
  let missing: string[] = [];

  if (provider === "toteat") {
    toteatItems = storedItems.map((it) => ({
      product_name: it.name,
      quantity: it.quantity,
      unit_price: it.unit_price,
      toteat_code: it.toteat_code ?? null,
      comment: it.comment ?? null,
      options: (it.options ?? []).map((o) => ({ value: o.value, price_delta: o.price_delta, toteat_modifier_code: o.toteat_modifier_code ?? null })),
    }));
    missing = Array.from(new Set(toteatItems.filter((it) => !it.toteat_code || !String(it.toteat_code).trim()).map((it) => it.product_name)));
    if (missing.length) {
      const msg = `Sin código producto POS externo: ${missing.join(", ")}`;
      await prisma.onlineOrder.update({ where: { id: order.id }, data: { posError: msg.slice(0, 300) } });
      return { ok: false, message: msg };
    }
  } else {
    // Fudo usa el MISMO código de producto POS externo (toteat_code), pero como id
    // NUMÉRICO (product.id). Los modificadores no van como subitems (Fudo los pide con
    // productId+productGroupId, que no mapeamos): se adjuntan como comentario de la línea.
    fudoItems = storedItems.map((it) => {
      const codeStr = String(it.toteat_code ?? "").trim();
      const codeNum = /^\d+$/.test(codeStr) ? Number(codeStr) : null;
      const mods = (it.options ?? []).map((o) => o.value).filter(Boolean);
      const parts: string[] = [];
      if (mods.length) parts.push(mods.join(", "));
      if (it.comment?.trim()) parts.push(it.comment.trim());
      return {
        product_name: it.name,
        fudo_id: codeNum,
        quantity: it.quantity,
        unit_price: it.unit_price,
        comment: parts.join(" · ") || null,
      };
    });
    missing = Array.from(new Set(fudoItems.filter((it) => typeof it.fudo_id !== "number").map((it) => it.product_name)));
    if (missing.length) {
      const msg = `Sin código producto POS externo (id numérico de Fudo): ${missing.join(", ")}`;
      await prisma.onlineOrder.update({ where: { id: order.id }, data: { posError: msg.slice(0, 300) } });
      return { ok: false, message: msg };
    }
  }

  const posOrder: PosOrder = {
    orderNumber: String(order.orderNumber ?? order.id.slice(-6)),
    externalRef: order.id, // id único global → externalId en Fudo (para el webhook)
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    orderType: order.orderType === "DELIVERY" ? "DELIVERY" : "PICKUP",
    deliveryAddress: order.deliveryAddress,
    deliveryFee: order.deliveryFee ?? 0,
    notes: order.notes,
    total: order.total,
    discount: order.discount ?? 0,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    // Distintivo de origen en Toteat: "QC-<nombre del local>" para pedidos
    // tomados por el staff, y "QC-<nombre del local>-Web" para los que hace el
    // cliente en el ecommerce. Nunca vacío.
    vendorName: (() => {
      const base = `QC-${(order.restaurant.name || "").trim() || "QuieroComer"}`;
      return opts?.channel === "web" ? `${base}-Web` : base;
    })(),
  };

  // CLAIM ATÓMICO anti-duplicado: solo UNA llamada concurrente gana el envío. El guard
  // `if (order.toteatOrderId)` de arriba NO es atómico, así que dos envíos simultáneos
  // (p.ej. el return de Webpay disparado dos veces, o checkout + return) podían crear 2
  // pedidos en Toteat. Aquí un updateMany condicional "reserva" el envío de forma atómica;
  // si otra llamada ya lo tomó (o lo tomó hace <2min y sigue en curso) → se salta.
  const LOCK_STALE_MS = 2 * 60 * 1000;
  const claimAt = new Date();
  const claim = await prisma.onlineOrder.updateMany({
    where: {
      id: order.id,
      toteatOrderId: null,
      OR: [{ posDispatchAt: null }, { posDispatchAt: { lt: new Date(claimAt.getTime() - LOCK_STALE_MS) } }],
    },
    data: { posDispatchAt: claimAt },
  });
  if (claim.count === 0) return { ok: true, message: "ya enviada o en proceso (anti-duplicado)", skipped: true };

  // Envío al proveedor. `toteatOrderId` se reutiliza como marcador genérico de
  // "ya despachado al POS" (guarda el id devuelto, sea de Toteat o de Fudo).
  let res: { ok: boolean; message: string; externalId: string | null };
  if (provider === "toteat") {
    const r = await sendOrderToToteat(posOrder, toteatItems, cfg.pos!.toteat ?? {});
    res = { ok: r.ok, message: r.message, externalId: r.toteat_id };
  } else {
    // Fudo cifra clientSecret/integratorToken en reposo → descifrar antes de usar.
    const fudoCreds = decryptEcommerceSecrets(cfg).pos?.fudo ?? {};
    const r = await sendOrderToFudo(posOrder, fudoItems, fudoCreds);
    res = { ok: r.ok, message: r.message, externalId: r.fudo_id };
  }

  if (res.ok) {
    await prisma.onlineOrder.update({ where: { id: order.id }, data: { toteatOrderId: res.externalId, posError: null } });
  } else {
    // Falló el envío: liberar el lock para permitir reintento (retryPos/resend).
    await prisma.onlineOrder.update({ where: { id: order.id }, data: { posError: res.message.slice(0, 300), posDispatchAt: null } });
  }
  return { ok: res.ok, message: res.message };
}

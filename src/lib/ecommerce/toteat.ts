// ═══════════════════════════════════════════════════════════
//  Toteat POS — envío de pedidos del Ecommerce.
//  Portado de Servio (que a su vez sigue la implementación PHP de
//  deliveryhandroll.cl que envía pedidos con éxito a Toteat).
//  Adaptado a quierocomer: credenciales desde ecommerceConfig.pos.toteat.
// ═══════════════════════════════════════════════════════════
import { TOTEAT_DEFAULT_API_URL, type ToteatPosCreds } from "@/lib/ecommerce/config";
import { fetchToteatProducts } from "@/lib/toteat/fetchProducts";
import { normalizeName, modifierSimilarity } from "@/lib/toteat/mapping";

export interface PosOrderItemOption {
  value: string;
  price_delta: number;
  toteat_modifier_code?: string | null;
}

export interface PosOrderItem {
  product_name: string;
  quantity: number;
  unit_price: number; // precio unitario ya incluye deltas de las opciones
  toteat_code?: string | null;
  comment?: string | null; // nota por producto (ej. "SIN CEBOLLIN")
  options: PosOrderItemOption[];
}

export interface PosOrder {
  orderNumber: string;
  // Referencia única y global del pedido (OnlineOrder.id). Fudo la usa como
  // `externalId` para correlacionar el webhook de estado. Toteat la ignora.
  externalRef?: string;
  customerName: string;
  customerPhone: string | null;
  orderType: "PICKUP" | "DELIVERY";
  deliveryAddress: string | null;
  deliveryFee: number;
  notes: string | null;
  total: number;
  discount: number; // descuento del cupón (se manda como línea negativa a Toteat)
  paymentMethod: string;
  paymentStatus: string; // "paid" | "pending" | ...
  vendorName?: string; // distintivo de origen que se ve en Toteat (ej: "QC-Hand Roll")
}

export interface ToteatResult {
  ok: boolean;
  toteat_id: string | null;
  message: string;
  raw?: unknown;
}

interface ToteatLine {
  lineNumber: number;
  productCode?: string;
  productName: string;
  quantity: number;
  unitPriceAfterTax: number;
  unitPriceBeforeTax: number;
  amountAfterTax: number;
  amountBeforeTax: number;
  tax: Array<{ name: string; value: number }>;
  isExtra: boolean;
  referenceLine: number | null;
  comment?: string; // nota por producto (modificadores sin código + comentario del ítem). Toteat la imprime bajo el producto.
}

/** Construye una línea con IVA (19%). Si amount=0 → tax:[] (Toteat lo exige). */
function buildLine(fields: {
  lineNumber: number;
  productCode?: string;
  productName: string;
  quantity: number;
  amountAfterTax: number;
  isExtra?: boolean;
  referenceLine?: number | null;
  comment?: string;
}): ToteatLine {
  const after = fields.amountAfterTax;
  const before = after === 0 ? 0 : Math.round((after / 1.19) * 100) / 100;
  const iva = after === 0 ? 0 : Math.round((after - before) * 100) / 100;
  const unitAfter = fields.quantity > 0 ? after / fields.quantity : after;
  const unitBefore = fields.quantity > 0 ? before / fields.quantity : before;
  return {
    lineNumber: fields.lineNumber,
    ...(fields.productCode ? { productCode: fields.productCode } : {}),
    productName: fields.productName,
    quantity: fields.quantity,
    unitPriceAfterTax: Math.round(unitAfter * 100) / 100,
    unitPriceBeforeTax: Math.round(unitBefore * 100) / 100,
    amountAfterTax: after,
    amountBeforeTax: before,
    tax: after === 0 ? [] : [{ name: "IVA", value: iva }],
    isExtra: fields.isExtra ?? false,
    referenceLine: fields.referenceLine ?? null,
    ...(fields.comment?.trim() ? { comment: fields.comment.trim() } : {}),
  };
}

// IDs de forma de pago de Toteat (doc oficial "Métodos de Pago Disponibles").
// Web Pay = 5000. Mapea el método de pago de QuieroComer → ID de Toteat para que
// el pedido llegue PAGADO (document.payments). Un local puede sobreescribirlos en
// creds.paymentTypeIds si usa medios de pago customizados con otros IDs.
const TOTEAT_PAYMENT_IDS: Record<string, number> = {
  efectivo: 1000,
  debito: 3000,
  credito: 2000,
  tarjeta: 2000,
  transferencia: 9001,
  webpay: 5000, // "Web Pay"
  flow: 5000, // pasarela online → Web Pay
  mercadopago: 5000, // pasarela online → Web Pay
};

/** Envía un pedido al POS Toteat. Devuelve el id del pedido en Toteat si tuvo éxito. */
export async function sendOrderToToteat(order: PosOrder, items: PosOrderItem[], creds: ToteatPosCreds): Promise<ToteatResult> {
  const apiUrl = (creds.apiUrl || TOTEAT_DEFAULT_API_URL).replace(/\/$/, "");
  const xir = creds.xir || "";
  const xil = creds.xil || "";
  const xiu = creds.xiu || xil;
  const token = creds.token || "";

  if (!xir || !xil || !token) {
    return { ok: false, toteat_id: null, message: "Toteat no configurado (faltan xir/xil/token)" };
  }

  const isDelivery = order.orderType === "DELIVERY";
  const lines: ToteatLine[] = [];
  let lineNum = 1;

  // Catálogo Toteat (cacheado 5 min) para resolver el código de los modificadores por
  // NOMBRE, igual que deliveryhandroll. Los modificadores (ej. envoltura "Queso Crema")
  // están cargados como PRODUCTOS en Toteat; así se envían como línea de producto (no texto).
  let catalog: { name: string; id: string; isModifier: boolean }[] = [];
  try {
    const catRes = await fetchToteatProducts({ credentials: { base: apiUrl, xir, xil, xiu, token } });
    catalog = (catRes.data ?? []).map((p) => ({ name: p.name, id: p.id, isModifier: p.isModifier }));
  } catch { /* si el catálogo falla, los modificadores sin código caen al comentario */ }
  const bestMatch = (name: string, pool: typeof catalog): string | null => {
    const norm = normalizeName(name);
    if (!norm || !pool.length) return null;
    let best: { code: string; score: number } | null = null;
    for (const p of pool) {
      const score = modifierSimilarity(norm, normalizeName(p.name));
      if (score >= 85 && (!best || score > best.score)) best = { code: p.id, score };
    }
    return best?.code ?? null;
  };
  const catalogMods = catalog.filter((p) => p.isModifier);
  // Prefiere los productos marcados como MODIFICADOR en Toteat (ej. "Queso Crema" = M072,
  // gratis) sobre un producto normal parecido ("Extra Queso Crema"). Solo si no hay
  // modificador que calce, cae a cualquier producto.
  const resolveModifierCode = (name: string): string | null => bestMatch(name, catalogMods) ?? bestMatch(name, catalog);

  for (const item of items) {
    const qty = Math.max(1, item.quantity);
    const options = item.options ?? [];

    // Código Toteat de cada modificador: el configurado, o resuelto por NOMBRE.
    const withCode: { name: string; code: string; delta: number }[] = [];
    const noCode: string[] = [];
    for (const o of options) {
      const name = o.value || "";
      if (!name) continue;
      const code = o.toteat_modifier_code || resolveModifierCode(name);
      if (code) withCode.push({ name, code, delta: o.price_delta ?? 0 });
      else noCode.push(name);
    }

    // Precio base = unit_price menos SOLO los deltas de los modificadores que van como
    // línea propia (los que tienen código). Los modificadores SIN código no generan
    // línea (solo van como comentario), así que su precio DEBE quedar dentro del
    // precio base — si no, se perdía y el total enviado a Toteat salía corto por el
    // valor de esos modificadores (ej. "Pollo Apanado" +$1.500).
    const codedDelta = withCode.reduce((s, m) => s + (m.delta ?? 0), 0);
    const basePrice = item.unit_price - codedDelta;

    // Comentario de LA LÍNEA: comentario del ítem ("Sin palta") +, como respaldo, los
    // modificadores que no se pudieron resolver a un código. Toteat lo imprime entre
    // comillas debajo del producto.
    const notes: string[] = [];
    if (noCode.length) notes.push(noCode.join(", "));
    if (item.comment?.trim()) notes.push(item.comment.trim());
    const lineComment = notes.join(" · ");

    lines.push(buildLine({
      lineNumber: lineNum++,
      productName: item.product_name,
      quantity: qty,
      amountAfterTax: basePrice * qty,
      // Toteat EXIGE productCode en cada línea. La validación previa
      // (dispatchOrderToPos) garantiza que todo plato tenga código.
      ...(item.toteat_code ? { productCode: item.toteat_code } : {}),
      isExtra: false,
      referenceLine: null,
      ...(lineComment ? { comment: lineComment } : {}),
    }));

    // Modificadores CON código → línea de PRODUCTO normal, justo después del padre.
    // Toteat los asocia al producto anterior por posición (igual que deliveryhandroll:
    // NO usa isExtra/referenceLine, que no se imprimía en la comanda de cocina).
    for (const m of withCode) {
      lines.push(buildLine({
        lineNumber: lineNum++,
        productCode: m.code,
        productName: m.name,
        quantity: qty,
        amountAfterTax: m.delta * qty,
      }));
    }
  }

  // Descuento (cupón) — Toteat EXIGE productCode en líneas con monto negativo
  // (sin él rechaza el pedido). Default "DESCUENTO": crea ese producto a $0 en el
  // catálogo Toteat para que la comanda lo muestre limpio. Configurable en creds.
  if (order.discount > 0) {
    lines.push(buildLine({
      lineNumber: lineNum++,
      productCode: creds.discountCode || "DESCUENTO",
      productName: "Descuento",
      quantity: 1,
      amountAfterTax: -order.discount,
      isExtra: false,
      referenceLine: null,
    }));
  }

  // Costo de envío — código oficial Toteat para delivery.
  if (isDelivery && order.deliveryFee > 0) {
    lines.push(buildLine({
      lineNumber: lineNum++,
      productCode: "TOTEATDVYCOST",
      productName: "Delivery",
      quantity: 1,
      amountAfterTax: order.deliveryFee,
      isExtra: false,
      referenceLine: null,
    }));
  }

  // Cliente
  const phoneDigits = parseInt((order.customerPhone ?? "").replace(/\D+/g, ""), 10) || 0;
  const customer: Record<string, unknown> = { name: order.customerName ?? "", phoneNumber: phoneDigits };
  if (isDelivery && order.deliveryAddress) {
    customer.delivery = { address: order.deliveryAddress, city: "Santiago", country: "Chile" };
  }

  // Nota de pago
  const payLabels: Record<string, string> = {
    efectivo: "Efectivo", credito: "Tarjeta crédito", debito: "Tarjeta débito",
    transferencia: "Transferencia", tarjeta: "Tarjeta", webpay: "Webpay", flow: "Flow (online)",
  };
  const payLabel = payLabels[order.paymentMethod] ?? order.paymentMethod.toUpperCase();
  const isPaid = order.paymentStatus === "paid" || ["flow", "webpay"].includes(order.paymentMethod);
  const payNote = isPaid ? `PAGADO: ${payLabel}` : `POR PAGAR: ${payLabel}`;

  // Pago real a Toteat: si el pedido está pagado y conocemos el ID de la forma de pago,
  // se envía document.payments para que el pedido llegue PAGADO a la caja (no solo como
  // nota). amount = amountPaid = total de las líneas (lo que Toteat computa), así siempre
  // calza. paymentType = ID de Toteat (webpay → 5000 "Web Pay").
  const paymentTypeId =
    creds.paymentTypeIds?.[order.paymentMethod] ??
    TOTEAT_PAYMENT_IDS[order.paymentMethod] ??
    creds.paymentTypeDefault ??
    null;
  const linesTotal = Math.round(lines.reduce((s, l) => s + l.amountAfterTax, 0) * 100) / 100;
  const payments =
    isPaid && paymentTypeId != null && linesTotal > 0
      ? [{ amount: linesTotal, amountPaid: linesTotal, paymentType: paymentTypeId }]
      : null;

  // Origen: "QC-<local>". Va en vendorName y, además, al inicio del comentario para
  // que sea visible en la comanda aunque Toteat muestre el canal en la columna vendor.
  const vendorName = order.vendorName?.trim() || "QuieroComer";

  let comment = `${vendorName} | Pedido ${order.orderNumber} | ${payNote}`;
  if (order.notes) comment += ` | ${order.notes}`;

  const now = new Date().toLocaleString("sv-SE", {
    timeZone: "America/Santiago",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).replace(" ", "T");

  const payload: Record<string, unknown> = {
    restaurantId: parseInt(xir),
    localNumber: parseInt(xil),
    orderReference: order.orderNumber,
    status: "new",
    type: isDelivery ? "delivery" : "takeaway",
    // Toteat valida el canal: "app" es el que acepta la cuenta (probado en
    // deliveryhandroll con el mismo Toteat). "webstore" devuelve "Invalid Parameters".
    channel: "app",
    vendorName,
    comment,
    document: { customer, line: lines, ...(payments ? { payments } : {}) },
    operationDate: now,
    modifiedDate: now,
  };

  const url = `${apiUrl}/orders?xir=${xir}&xil=${xil}&xiu=${xiu}&xapitoken=${token}`;

  // Un intento de POST + detección de error (equivalente al PHP de referencia).
  async function postOnce(p: Record<string, unknown>): Promise<{ hasError: boolean; msgTexto: string; status: number; data: Record<string, unknown> }> {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(p),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({} as Record<string, unknown>));
    const msgTexto = ((data as { msg?: { texto?: string } })?.msg?.texto as string) ?? "";
    const errorsField = (data as { errors?: unknown }).errors;
    const errorsIsNonEmptyArray = Array.isArray(errorsField) && errorsField.length > 0;
    const hasError =
      !res.ok ||
      (data as { ok?: boolean }).ok === false ||
      errorsIsNonEmptyArray ||
      (typeof (data as { error?: string }).error === "string" && (data as { error?: string }).error !== "") ||
      (msgTexto !== "" && /\berror\b/i.test(msgTexto));
    return { hasError, msgTexto, status: res.status, data };
  }

  try {
    let { hasError, msgTexto, status, data } = await postOnce(payload);

    // Red de seguridad: si falló CON pagos, reintenta SIN pagos para que el pedido
    // igual llegue (aunque sea impago) en vez de no llegar. Así, si Toteat rechaza el
    // formato de document.payments, no se cae todo el envío.
    if (hasError && payments) {
      const fallbackDoc = { ...(payload.document as Record<string, unknown>) };
      delete fallbackDoc.payments;
      const retry = await postOnce({ ...payload, document: fallbackDoc });
      if (!retry.hasError) {
        const d = retry.data as Record<string, unknown> & { data?: Record<string, unknown> };
        const toteatId = String(d.id ?? d.orderId ?? d.data?.id ?? d.data?.orderId ?? "");
        return { ok: true, toteat_id: toteatId || null, message: "OK (sin pago: Toteat rechazó document.payments)", raw: retry.data };
      }
      ({ hasError, msgTexto, status, data } = retry);
    }

    if (!hasError) {
      const d = data as Record<string, unknown> & { data?: Record<string, unknown> };
      const toteatId = String(d.id ?? d.orderId ?? d.data?.id ?? d.data?.orderId ?? "");
      return { ok: true, toteat_id: toteatId || null, message: "OK", raw: data };
    }
    return { ok: false, toteat_id: null, message: msgTexto || `HTTP ${status}`, raw: data };
  } catch (err) {
    return { ok: false, toteat_id: null, message: err instanceof Error ? err.message : "Error Toteat" };
  }
}

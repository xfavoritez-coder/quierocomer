// ═══════════════════════════════════════════════════════════
//  Cupones de descuento del Ecommerce (portado de Servio).
//  Se guardan en Restaurant.ecommerceCoupons (JSON). Los usos se
//  registran en la tabla EcommerceCouponUse para los límites.
// ═══════════════════════════════════════════════════════════

export type CouponType = "discount" | "product";
export type DiscountType = "fixed" | "percent";

// Códigos de día (Domingo primero, como Servio).
export const DAY_CODES = ["D", "L", "M", "Mi", "J", "V", "S"] as const;

export interface Coupon {
  id: string;
  code: string;
  label?: string | null;
  isEnabled: boolean;
  type: CouponType;
  discountType: DiscountType;
  discountValue: number; // $ si fixed, % si percent
  maxDiscountAmount?: number | null; // tope del descuento (opcional)
  // Si es true, el descuento se calcula también sobre el costo de despacho
  // (delivery). Si es false (por defecto), el despacho se cobra completo y el
  // descuento aplica solo sobre la comida (subtotal de productos).
  discountIncludesDelivery: boolean;
  startDate?: string | null; // "YYYY-MM-DD"
  endDate?: string | null;
  startTime?: string | null; // "HH:MM"
  endTime?: string | null;
  daysOfWeek: string[]; // subconjunto de DAY_CODES; vacío = todos
  appliesDelivery: boolean;
  appliesPickup: boolean;
  // Si es true, el cupón solo se puede canjear desde la app nativa (WebView de
  // Capacitor). En la web normal se rechaza. Sirve para incentivar la descarga.
  appOnly: boolean;
  // Si es true, el cupón solo aplica en la PRIMERA compra del cliente: se rechaza
  // si el teléfono ya tiene al menos un pedido online real en la sucursal. Sirve
  // para captar clientes nuevos.
  firstOrderOnly: boolean;
  minOrderAmount?: number | null;
  maxUses?: number | null; // total
  maxUsesPerUser?: number | null;
  freeProductId?: string | null; // para type "product"
}

function num(v: unknown): number | null {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}

export function parseCoupons(raw: unknown): Coupon[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c) => c && typeof c === "object")
    .map((c) => {
      const o = c as Record<string, unknown>;
      return {
        id: String(o.id ?? Math.random().toString(36).slice(2, 9)),
        code: String(o.code ?? "").toUpperCase().trim(),
        label: o.label ? String(o.label) : null,
        isEnabled: o.isEnabled !== false,
        type: o.type === "product" ? "product" : "discount",
        discountType: o.discountType === "percent" ? "percent" : "fixed",
        discountValue: Math.max(0, num(o.discountValue) ?? 0),
        maxDiscountAmount: num(o.maxDiscountAmount),
        discountIncludesDelivery: o.discountIncludesDelivery === true, // default false (solo comida)
        startDate: o.startDate ? String(o.startDate) : null,
        endDate: o.endDate ? String(o.endDate) : null,
        startTime: o.startTime ? String(o.startTime) : null,
        endTime: o.endTime ? String(o.endTime) : null,
        daysOfWeek: Array.isArray(o.daysOfWeek) ? (o.daysOfWeek as unknown[]).map(String).filter((d) => (DAY_CODES as readonly string[]).includes(d)) : [],
        appliesDelivery: o.appliesDelivery !== false,
        appliesPickup: o.appliesPickup !== false,
        appOnly: o.appOnly === true, // default false (sirve en web y app)
        firstOrderOnly: o.firstOrderOnly === true, // default false (sirve en cualquier compra)
        minOrderAmount: num(o.minOrderAmount),
        maxUses: num(o.maxUses),
        maxUsesPerUser: num(o.maxUsesPerUser),
        freeProductId: o.freeProductId ? String(o.freeProductId) : null,
      } as Coupon;
    })
    .filter((c) => c.code);
}

/** Fecha/hora actual en Santiago (para vigencias). */
export function nowInChile(): { dateStr: string; timeStr: string; dayCode: string } {
  const s = new Date().toLocaleString("sv-SE", { timeZone: "America/Santiago" }); // "YYYY-MM-DD HH:MM:SS"
  const [datePart, timePart] = s.split(" ");
  const d = new Date(s.replace(" ", "T"));
  return { dateStr: datePart, timeStr: timePart.slice(0, 5), dayCode: DAY_CODES[d.getDay()] };
}

export interface CouponContext {
  subtotal: number;
  orderType: "DELIVERY" | "PICKUP";
  fromApp?: boolean; // true si el pedido viene desde la app nativa (WebView)
}

/** Valida un cupón (sin contar usos — eso lo hace el servidor con la tabla). */
export function validateCoupon(c: Coupon, ctx: CouponContext): { valid: boolean; error?: string } {
  if (!c.isEnabled) return { valid: false, error: "Este cupón no está activo" };
  if (c.appOnly && !ctx.fromApp) return { valid: false, error: "Este cupón solo se puede usar desde la app 📲" };

  const { dateStr, timeStr, dayCode } = nowInChile();
  if (c.startDate && dateStr < c.startDate) return { valid: false, error: `Cupón válido desde ${c.startDate}` };
  if (c.endDate && dateStr > c.endDate) return { valid: false, error: "Este cupón ya expiró" };
  if (c.startTime && timeStr < c.startTime) return { valid: false, error: `Disponible desde las ${c.startTime}` };
  if (c.endTime && timeStr > c.endTime) return { valid: false, error: `Disponible hasta las ${c.endTime}` };
  if (c.daysOfWeek.length > 0 && !c.daysOfWeek.includes(dayCode)) return { valid: false, error: "Cupón no disponible hoy" };

  if (ctx.orderType === "DELIVERY" && !c.appliesDelivery) return { valid: false, error: "Cupón solo válido para retiro" };
  if (ctx.orderType === "PICKUP" && !c.appliesPickup) return { valid: false, error: "Cupón solo válido para delivery" };

  if (c.minOrderAmount && ctx.subtotal < c.minOrderAmount) return { valid: false, error: `Monto mínimo: $${c.minOrderAmount.toLocaleString("es-CL")}` };

  return { valid: true };
}

/**
 * Descuento en pesos que aplica un cupón.
 * La base es el subtotal de productos (comida). Solo si el cupón tiene
 * `discountIncludesDelivery`, se suma el costo de despacho a esa base (así el
 * descuento puede reducir también el delivery). Por defecto el despacho NO
 * entra: se cobra completo y el descuento aplica solo sobre la comida.
 */
export function computeDiscount(
  c: Pick<Coupon, "type" | "discountType" | "discountValue" | "maxDiscountAmount" | "discountIncludesDelivery">,
  subtotal: number,
  deliveryFee = 0,
): number {
  if (c.type !== "discount") return 0; // "product" → producto gratis, no descuenta $
  const base = c.discountIncludesDelivery ? subtotal + Math.max(0, deliveryFee) : subtotal;
  let d = c.discountType === "percent" ? Math.round((base * c.discountValue) / 100) : c.discountValue;
  if (c.maxDiscountAmount) d = Math.min(d, c.maxDiscountAmount);
  return Math.max(0, Math.min(d, base));
}

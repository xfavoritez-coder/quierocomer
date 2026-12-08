// Descuento especial con nombre por local (p. ej. «Cliente inicial»). Lo pone el superadmin en /admin/clientes.
// Puede ser un % sobre lo que el local elija (después del combo) o un monto fijo neto al mes.
// Se guarda en PlatformSetting (clave `promo:<restaurantId>`, valor JSON { nombre, monto, pct?, aplicado }) para
// no tocar el esquema de Restaurant. Se cobra sumado al descuento fijo del local (billingDiscount, tipo "fixed"),
// el mismo que ya usa calculateMonthlyTotal: así el pago automático y los cobros siguientes salen con el descuento.
// Con %, el monto se recalcula cada vez que el local guarda o paga su plan (plan/pagar y plan/confirmar).
// Solo servidor.
import { prisma } from "@/lib/prisma";
import { calculateMonthlyTotal } from "@/lib/billing/subscription-helpers";
import type { Promo } from "@/lib/precios/catalogo";

const KEY = (rid: string) => `promo:${rid}`;
export const ACCION_PROMO = "plan_descuento_especial";

/** `aplicado`: monto ya sumado a billingDiscount (para poder restarlo si se cambia o se quita). */
type Guardada = Promo & { aplicado: number };

function leer(value: string | null | undefined): Guardada | null {
  if (!value) return null;
  try {
    const v = JSON.parse(value) as Partial<Guardada>;
    const pct = Number(v.pct) > 0 ? Math.min(100, Number(v.pct)) : 0;
    const monto = Math.round(Number(v.monto) || 0);
    if (typeof v.nombre !== "string" || !v.nombre || (!pct && monto <= 0)) return null;
    return { nombre: v.nombre, monto, ...(pct ? { pct } : {}), aplicado: Math.round(Number(v.aplicado) || 0) };
  } catch { return null; }
}

export async function leerPromo(restaurantId: string): Promise<Guardada | null> {
  const s = await prisma.platformSetting.findUnique({ where: { key: KEY(restaurantId) } }).catch(() => null);
  return leer(s?.value);
}

const publica = (p: Guardada): Promo => ({ nombre: p.nombre, monto: p.monto, ...(p.pct ? { pct: p.pct } : {}) });

export async function getPromo(restaurantId: string): Promise<Promo | null> {
  const p = await leerPromo(restaurantId);
  return p ? publica(p) : null;
}

/** Todas las promos (para mostrarlas en la lista de clientes del admin). */
export async function todasLasPromos(): Promise<Record<string, Promo>> {
  const rows = await prisma.platformSetting.findMany({ where: { key: { startsWith: "promo:" } } });
  const out: Record<string, Promo> = {};
  for (const r of rows) { const p = leer(r.value); if (p) out[r.key.slice(6)] = publica(p); }
  return out;
}

/**
 * Pone, cambia o quita (promo = null) el descuento especial de un local.
 * Ajusta billingDiscount al tiro (resta lo aplicado antes y suma lo nuevo) para que el próximo cobro ya lo traiga.
 * Con %, el monto se calcula sobre lo que tiene contratado hoy (después del combo).
 */
export async function guardarPromo(restaurantId: string, promo: Promo | null, autor?: string | null) {
  const antes = await leerPromo(restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { billingDiscount: true, billingDiscountType: true } });
  if (!r) throw new Error("Local no encontrado");
  // Solo se suma sobre un descuento fijo (o ninguno). Un descuento en % antiguo se deja como está.
  const fijo = !r.billingDiscount || r.billingDiscountType === "fixed";
  const base = Math.max(0, (fijo ? r.billingDiscount || 0 : 0) - (antes?.aplicado || 0)); // el combo
  let nuevo = 0;
  if (promo?.pct) {
    const { subtotal } = await calculateMonthlyTotal(restaurantId);
    nuevo = Math.round((Math.max(0, subtotal - base) * promo.pct) / 100);
  } else if (promo) nuevo = Math.round(promo.monto);
  if (fijo) {
    const total = base + nuevo;
    await prisma.restaurant.update({ where: { id: restaurantId }, data: total > 0 ? { billingDiscount: total, billingDiscountType: "fixed" } : { billingDiscount: null, billingDiscountType: null } });
  }
  if (promo) {
    const value = JSON.stringify({ nombre: promo.nombre.trim(), monto: promo.pct ? 0 : nuevo, ...(promo.pct ? { pct: promo.pct } : {}), aplicado: fijo ? nuevo : 0 });
    await prisma.platformSetting.upsert({ where: { key: KEY(restaurantId) }, update: { value }, create: { key: KEY(restaurantId), value } });
  } else {
    await prisma.platformSetting.deleteMany({ where: { key: KEY(restaurantId) } });
  }
  await prisma.panelActivity.create({ data: { restaurantId, action: ACCION_PROMO, details: { antes: antes ? publica(antes) : null, ahora: promo, autor: autor || null } } });
}

/** Al guardar el combo en un cobro: queda registrado cuánto de billingDiscount es la promo. */
export async function marcarPromoAplicada(restaurantId: string, aplicado: number) {
  const p = await leerPromo(restaurantId);
  if (!p) return;
  await prisma.platformSetting.update({ where: { key: KEY(restaurantId) }, data: { value: JSON.stringify({ ...publica(p), aplicado }) } });
}

// Descuento especial con nombre por local (p. ej. «Cliente inicial»). Lo pone el superadmin en /admin/clientes.
// Se guarda en PlatformSetting (clave `promo:<restaurantId>`, valor JSON { nombre, monto }) para no tocar el
// esquema de Restaurant. Se cobra sumado al descuento fijo del local (billingDiscount, tipo "fixed"), el mismo
// que ya usa calculateMonthlyTotal: así el pago automático y los cobros siguientes salen con el descuento.
// Solo servidor.
import { prisma } from "@/lib/prisma";
import type { Promo } from "@/lib/precios/catalogo";

const KEY = (rid: string) => `promo:${rid}`;
export const ACCION_PROMO = "plan_descuento_especial";

/** Monto ya sumado a billingDiscount (para poder restarlo si se cambia o se quita). */
type Guardada = Promo & { aplicado?: number };

export async function leerPromo(restaurantId: string): Promise<Guardada | null> {
  const s = await prisma.platformSetting.findUnique({ where: { key: KEY(restaurantId) } }).catch(() => null);
  if (!s?.value) return null;
  try {
    const v = JSON.parse(s.value) as Guardada;
    return v && typeof v.nombre === "string" && Number(v.monto) > 0 ? { nombre: v.nombre, monto: Math.round(Number(v.monto)), aplicado: Math.round(Number(v.aplicado) || 0) } : null;
  } catch { return null; }
}

export async function getPromo(restaurantId: string): Promise<Promo | null> {
  const p = await leerPromo(restaurantId);
  return p ? { nombre: p.nombre, monto: p.monto } : null;
}

/** Todas las promos (para mostrarlas en la lista de clientes del admin). */
export async function todasLasPromos(): Promise<Record<string, Promo>> {
  const rows = await prisma.platformSetting.findMany({ where: { key: { startsWith: "promo:" } } });
  const out: Record<string, Promo> = {};
  for (const r of rows) {
    try { const v = JSON.parse(r.value || "") as Promo; if (v?.nombre && v.monto > 0) out[r.key.slice(6)] = { nombre: v.nombre, monto: v.monto }; } catch { /* nada */ }
  }
  return out;
}

/**
 * Pone, cambia o quita (promo = null) el descuento especial de un local.
 * Ajusta billingDiscount al tiro (resta lo aplicado antes y suma lo nuevo) para que el próximo cobro ya lo traiga.
 */
export async function guardarPromo(restaurantId: string, promo: Promo | null, autor?: string | null) {
  const antes = await leerPromo(restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { billingDiscount: true, billingDiscountType: true } });
  if (!r) throw new Error("Local no encontrado");
  // Solo se suma sobre un descuento fijo (o ninguno). Un descuento en % antiguo se deja como está.
  const fijo = !r.billingDiscount || r.billingDiscountType === "fixed";
  const base = Math.max(0, (fijo ? r.billingDiscount || 0 : 0) - (antes?.aplicado || 0));
  const nuevo = promo ? Math.round(promo.monto) : 0;
  if (fijo) {
    const total = base + nuevo;
    await prisma.restaurant.update({ where: { id: restaurantId }, data: total > 0 ? { billingDiscount: total, billingDiscountType: "fixed" } : { billingDiscount: null, billingDiscountType: null } });
  }
  if (promo) {
    const value = JSON.stringify({ nombre: promo.nombre.trim(), monto: nuevo, aplicado: fijo ? nuevo : 0 });
    await prisma.platformSetting.upsert({ where: { key: KEY(restaurantId) }, update: { value }, create: { key: KEY(restaurantId), value } });
  } else {
    await prisma.platformSetting.deleteMany({ where: { key: KEY(restaurantId) } });
  }
  await prisma.panelActivity.create({ data: { restaurantId, action: ACCION_PROMO, details: { antes: antes ? { nombre: antes.nombre, monto: antes.monto } : null, ahora: promo, autor: autor || null } } });
}

/** Al guardar el combo en un cobro: queda registrado que la promo va incluida en billingDiscount. */
export async function marcarPromoAplicada(restaurantId: string, aplicado: number) {
  const p = await leerPromo(restaurantId);
  if (!p) return;
  await prisma.platformSetting.update({ where: { key: KEY(restaurantId) }, data: { value: JSON.stringify({ nombre: p.nombre, monto: p.monto, aplicado }) } });
}

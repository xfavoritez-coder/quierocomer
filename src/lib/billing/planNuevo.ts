// Cobro de la vitrina nueva de Mi suscripción (planes por producto + módulos, combos y pago anual).
// Código aparte: NO modifica subscription-pay, su confirmación, el pago automático ni los webhooks de Flow.
// - Precios: src/lib/precios/catalogo.ts (los mismos del sitio).
// - Lo contratado queda en BillingSubscription como siempre. Los módulos que vienen incluidos en un plan se
//   guardan con priceOverride = 0, así el total mensual de siempre (calculateMonthlyTotal) no los cobra y
//   los módulos que se encienden por suscripción (Inventario, Finanzas) igual quedan activos.
// - El descuento por combo se guarda como descuento fijo del local (billingDiscount, tipo "fixed"), que es lo
//   que ya usa calculateMonthlyTotal: el pago automático y los cobros siguientes salen con el combo aplicado.
// Solo servidor.
import { prisma } from "@/lib/prisma";
import { sincronizarModulos } from "@/lib/billing/subscription-helpers";
import { CONFIG_ID, PRODUCTOS_CAT, categoriaDe, creditoPosTienda, idConfig, modulo, type Cuenta, type ProductoId, type Seleccion } from "@/lib/precios/catalogo";

export const IVA = 0.19;
export const ACCION_PENDIENTE = "plan_pago_pendiente";
export const ACCION_COMBO = "plan_combo_descuento";

export type ItemPlan = { itemId: string; itemType: "plan" | "addon"; categoryId: string | null; priceOverride: number | null };

/** Valida la selección que manda el panel contra el catálogo (ids desconocidos se descartan). */
export function limpiarSeleccion(raw: unknown): Seleccion {
  const r = (raw || {}) as { planes?: Record<string, unknown>; modulos?: unknown; anual?: unknown };
  const planes: Seleccion["planes"] = {};
  PRODUCTOS_CAT.forEach((pr) => {
    const v = r.planes?.[pr.k];
    if (typeof v === "string" && pr.planes.some((x) => x.id === v)) planes[pr.k] = v;
  });
  const modulos = Array.isArray(r.modulos) ? [...new Set(r.modulos.filter((x): x is string => typeof x === "string" && !!modulo(x)))] : [];
  return { planes, modulos, anual: r.anual === true };
}

/** Ítems a guardar en BillingSubscription para una selección. */
export function itemsDe(sel: Seleccion, cuenta: Cuenta): ItemPlan[] {
  const out: ItemPlan[] = [];
  (Object.entries(sel.planes) as [ProductoId, string | null | undefined][]).forEach(([k, id]) => {
    if (!id) return;
    const pl = PRODUCTOS_CAT.find((p) => p.k === k)?.planes.find((x) => x.id === id);
    if (!pl || pl.p <= 0) return; // Carta gratis: no se contrata nada
    // Con tienda, el POS Básico va incluido: el plan de POS se guarda con su precio menos el del Básico.
    const credito = k === "pos" ? creditoPosTienda(sel) : 0;
    out.push({ itemId: idConfig(id), itemType: k === "pos" || k === "tienda" ? "plan" : "addon", categoryId: categoriaDe(k), priceOverride: credito ? Math.max(0, pl.p - credito) : null });
  });
  cuenta.incluidos.forEach((m) => out.push({ itemId: idConfig(m), itemType: "addon", categoryId: null, priceOverride: 0 }));
  sel.modulos.filter((m) => !cuenta.incluidos.has(m)).forEach((m) => {
    // El dominio se cobra una vez al año (o gratis con pago anual): nunca suma al total mensual.
    out.push({ itemId: idConfig(m), itemType: "addon", categoryId: null, priceOverride: modulo(m)?.anual ? 0 : null });
  });
  return out;
}

/** Aplica los ítems: cancela lo que ya no va, activa lo nuevo y ajusta el precio de los incluidos. */
export async function aplicarItems(restaurantId: string, items: ItemPlan[]) {
  const now = new Date();
  const nuevos = new Map(items.map((i) => [i.itemId, i]));
  const actuales = await prisma.billingSubscription.findMany({ where: { restaurantId, status: { in: ["ACTIVE", "TRIALING"] } } });
  // Solo se cancelan ítems del catálogo actual: los ids antiguos (carta-qr, pedidos-wa, pos-expande…) se dejan como están.
  const conocidos = new Set([...PRODUCTOS_CAT.flatMap((p) => p.planes.map((x) => idConfig(x.id))), ...Object.values(CONFIG_ID)]);
  for (const s of actuales) {
    if (!nuevos.has(s.itemId) && conocidos.has(s.itemId)) await prisma.billingSubscription.update({ where: { id: s.id }, data: { status: "CANCELED", canceledAt: now } });
  }
  for (const it of items) {
    const ya = actuales.find((s) => s.itemId === it.itemId);
    // Un precio especial puesto por el superadmin (distinto de 0) se respeta si el módulo se paga aparte.
    // Un precio que viene en el ítem (incluido = 0, o POS con el Básico de la tienda descontado) manda.
    const override = it.priceOverride != null ? it.priceOverride : ya && ya.priceOverride != null && ya.priceOverride !== 0 ? ya.priceOverride : null;
    if (ya) {
      if (ya.priceOverride !== override) await prisma.billingSubscription.update({ where: { id: ya.id }, data: { priceOverride: override } });
      continue;
    }
    await prisma.billingSubscription.upsert({
      where: { restaurantId_itemId: { restaurantId, itemId: it.itemId } },
      update: { status: "ACTIVE", canceledAt: null, activatedAt: now, priceOverride: override, itemType: it.itemType, categoryId: it.categoryId },
      create: { restaurantId, itemId: it.itemId, itemType: it.itemType, categoryId: it.categoryId, status: "ACTIVE", priceOverride: override },
    });
  }
  await sincronizarModulos(restaurantId, actuales.map((s) => s.itemId), items.map((i) => i.itemId));
}

/** ¿El descuento actual del local es el de un combo que pusimos nosotros (o no tiene)? */
export async function descuentoEsNuestro(r: { id: string; billingDiscount: number | null; billingDiscountType: string | null }) {
  if (!r.billingDiscount) return true;
  if (r.billingDiscountType !== "fixed") return false;
  const ult = await prisma.panelActivity.findFirst({ where: { restaurantId: r.id, action: ACCION_COMBO }, orderBy: { createdAt: "desc" }, select: { details: true } });
  return (ult?.details as { monto?: number } | null)?.monto === r.billingDiscount;
}

/** Guarda el descuento por combo como descuento fijo del local (o lo quita si ya no hay combo). */
export async function guardarCombo(restaurantId: string, monto: number) {
  await prisma.restaurant.update({ where: { id: restaurantId }, data: monto > 0 ? { billingDiscount: monto, billingDiscountType: "fixed" } : { billingDiscount: null, billingDiscountType: null } });
  await prisma.panelActivity.create({ data: { restaurantId, action: ACCION_COMBO, details: { monto } } });
}

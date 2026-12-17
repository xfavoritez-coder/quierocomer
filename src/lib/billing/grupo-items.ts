/**
 * Cambios de plan/módulos de varias sucursales dentro del pago conjunto («Todas las sucursales»).
 *
 * Archivo nuevo: no modifica /api/billing/subscription-pay ni su lógica. Reproduce lo mismo que ya hacen:
 *  - totalConItems  → igual que calculateMonthlyTotal, pero con la selección nueva.
 *  - aplicarItems   → igual que applyItems de subscription-pay (activa los nuevos, cancela los quitados).
 */
import { prisma } from "@/lib/prisma";
import { getPricing } from "@/lib/pricing";
import { calculateMonthlyTotal, sincronizarModulos } from "@/lib/billing/subscription-helpers";
import { bonosDe, montoBono } from "@/lib/billing/bonos";
import { incluidosDePlanes } from "@/lib/precios/catalogo";

const IVA_RATE = 0.19;
export type ItemSel = { itemId: string; itemType: string; categoryId: string | null };

/**
 * Valida la selección contra el catálogo (no confía en lo que manda el navegador): reconstruye tipo y
 * categoría, deja un solo plan por categoría y rechaza módulos «Próximamente» que la sucursal no tenga ya.
 */
export async function validarItems(restaurantId: string, ids: unknown): Promise<ItemSel[] | null> {
  if (!Array.isArray(ids)) return null;
  const cfg = await getPricing();
  const vigentes = await prisma.billingSubscription.findMany({ where: { restaurantId, status: { in: ["ACTIVE", "TRIALING"] } }, select: { itemId: true, itemType: true, categoryId: true } });
  const actuales = new Set(vigentes.map((s) => s.itemId));
  const out: ItemSel[] = [];
  const categorias = new Set<string>();
  for (const id of new Set(ids.filter((x): x is string => typeof x === "string"))) {
    const plan = cfg.plans.find((p) => p.id === id);
    const addon = plan ? null : cfg.addons.find((p) => p.id === id);
    const item = plan || addon;
    if (!item) {
      // Ítem antiguo que ya no está en el catálogo (ej. «carta-qr», «pos-expande»): si la sucursal ya lo tiene
      // activo se mantiene tal cual (no se cancela al pagar); si no lo tiene, la selección no es válida.
      const v = vigentes.find((s) => s.itemId === id);
      if (!v) return null;
      out.push({ itemId: id, itemType: v.itemType, categoryId: v.categoryId ?? null });
      continue;
    }
    if (item.comingSoon && !actuales.has(id)) return null;
    if (plan) {
      const cat = plan.categoryId && plan.categoryId !== "__plans" ? plan.categoryId : "__plans";
      if (categorias.has(cat)) return null;
      categorias.add(cat);
      out.push({ itemId: id, itemType: "plan", categoryId: cat });
    } else out.push({ itemId: id, itemType: "addon", categoryId: null });
  }
  // Los módulos que trae el plan elegido van siempre (en $0), igual que en Mi suscripción de una sucursal.
  const ya = new Set(out.map((i) => i.itemId));
  incluidosDePlanes(out.filter((i) => i.itemType === "plan").map((i) => i.itemId)).forEach((m) => { if (!ya.has(m)) out.push({ itemId: m, itemType: "addon", categoryId: null }); });
  return out;
}

/** Total mensual que tendría la sucursal con esta selección (misma regla que calculateMonthlyTotal). */
export async function totalConItems(restaurantId: string, items: ItemSel[]): Promise<{ totalNet: number; totalGross: number }> {
  const [r, cfg, subs, bonos] = await Promise.all([
    prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { billingExempt: true, billingCustomPrice: true, billingDiscount: true, billingDiscountType: true } }),
    getPricing(),
    prisma.billingSubscription.findMany({ where: { restaurantId }, select: { itemId: true, priceOverride: true, status: true } }),
    bonosDe(restaurantId),
  ]);
  if (!r || r.billingExempt) return { totalNet: 0, totalGross: 0 };
  const catalogo = new Map([...cfg.plans, ...cfg.addons].map((p) => [p.id, p.price]));
  // El precio especial por ítem se respeta solo si el ítem ya estaba activo (como en calculateMonthlyTotal).
  const override = new Map(subs.filter((s) => s.status === "ACTIVE" || s.status === "TRIALING").map((s) => [s.itemId, s.priceOverride]));
  // Incluido en un plan elegido: $0 (como planNuevo, que lo guarda con priceOverride = 0).
  const inc = incluidosDePlanes(items.filter((i) => i.itemType === "plan").map((i) => i.itemId));
  // priceOverride = 0 solo lo escribe «incluido en el plan»: si ya no lo incluye, vuelve a su precio.
  const precio = (id: string) => { if (inc.has(id)) return 0; const o = override.get(id); return (o === 0 ? null : o) ?? catalogo.get(id) ?? 0; };
  const subtotal = items.reduce((s, i) => s + precio(i.itemId), 0);
  let totalNet: number;
  if (r.billingCustomPrice != null) totalNet = r.billingCustomPrice;
  else {
    let descuento = 0;
    if (r.billingDiscount && r.billingDiscountType) descuento = r.billingDiscountType === "percent" ? Math.round((subtotal * r.billingDiscount) / 100) : r.billingDiscount;
    totalNet = Math.max(0, subtotal - descuento);
    // Ítems bonificados por QuieroComer: misma regla que calculateMonthlyTotal (lib/billing/bonos.ts).
    const bonif = new Set(bonos.map((b) => b.itemId));
    totalNet -= montoBono(subtotal, totalNet, items.filter((i) => bonif.has(i.itemId)).reduce((s, i) => s + precio(i.itemId), 0));
  }
  return { totalNet, totalGross: Math.round(totalNet * (1 + IVA_RATE)) };
}

/**
 * Cambio de plan con el período pagado vigente (dueño, dic 2026: «Todas las sucursales» cobraba el mes completo al
 * sumar un módulo). Misma regla que Mi suscripción de una sucursal (/api/billing/plan/pagar, «prorrateo»): se cobra
 * solo la diferencia mensual por los días que quedan de su ciclo y el período no se mueve.
 * null = no corresponde (vencida, en prueba, sin plan o precio acordado): se cobra el mes completo como siempre.
 */
export async function prorrateoCambio(
  r: { id: string; subscriptionStatus: string; currentPeriodEnd: Date | null; billingCustomPrice: number | null; billingExempt?: boolean },
  nuevoNet: number,
): Promise<{ neto: number; bruto: number; quedan: number; hasta: string } | null> {
  const fin = r.currentPeriodEnd ? new Date(r.currentPeriodEnd) : null;
  const ahora = Date.now();
  if (r.billingExempt || r.billingCustomPrice != null || r.subscriptionStatus !== "ACTIVE" || !fin || fin.getTime() <= ahora) return null;
  const actual = (await calculateMonthlyTotal(r.id)).totalNet;
  if (actual <= 0) return null;
  const quedan = Math.min(30, Math.max(1, Math.ceil((fin.getTime() - ahora) / 864e5)));
  const neto = Math.round((Math.max(0, nuevoNet - actual) * quedan) / 30);
  return { neto, bruto: Math.round(neto * (1 + IVA_RATE)), quedan, hasta: fin.toISOString() };
}

/** Deja activa exactamente esta selección (igual que applyItems de subscription-pay). Idempotente. */
export async function aplicarItems(restaurantId: string, items: ItemSel[]) {
  await getPricing(); // deja aplicados los módulos incluidos que se marcan en /admin/planes (incluidosDePlanes)
  const now = new Date();
  const nuevos = new Set(items.map((i) => i.itemId));
  const current = await prisma.billingSubscription.findMany({ where: { restaurantId, status: { in: ["ACTIVE", "TRIALING"] } } });
  for (const s of current) {
    if (!nuevos.has(s.itemId)) await prisma.billingSubscription.update({ where: { id: s.id }, data: { status: "CANCELED", canceledAt: now } });
  }
  const actuales = new Set(current.map((s) => s.itemId));
  // Módulos que trae el plan elegido: en $0 (priceOverride = 0), igual que planNuevo de Mi suscripción.
  const inc = incluidosDePlanes(items.filter((i) => i.itemType === "plan").map((i) => i.itemId));
  for (const item of items) {
    if (!actuales.has(item.itemId)) {
      const po = inc.has(item.itemId) ? 0 : undefined;
      const antes = await prisma.billingSubscription.findUnique({ where: { restaurantId_itemId: { restaurantId, itemId: item.itemId } }, select: { priceOverride: true } });
      // Vuelve a activarse fuera de un plan: si quedó en $0 por haber venido incluido antes, recupera su precio.
      const reset = po !== 0 && antes?.priceOverride === 0 ? { priceOverride: null } : {};
      await prisma.billingSubscription.upsert({
        where: { restaurantId_itemId: { restaurantId, itemId: item.itemId } },
        update: { status: "ACTIVE", canceledAt: null, activatedAt: now, itemType: item.itemType, categoryId: item.categoryId, ...(po === 0 ? { priceOverride: 0 } : reset) },
        create: { restaurantId, itemId: item.itemId, itemType: item.itemType, categoryId: item.categoryId, status: "ACTIVE", ...(po === 0 ? { priceOverride: 0 } : {}) },
      });
    } else {
      const s = current.find((c) => c.itemId === item.itemId);
      if (s && inc.has(item.itemId) && s.priceOverride !== 0) await prisma.billingSubscription.update({ where: { id: s.id }, data: { priceOverride: 0 } });
      // Ya no lo trae el plan (cambió de plan y lo mantiene): pasa a cobrarse a precio normal.
      else if (s && !inc.has(item.itemId) && s.priceOverride === 0) await prisma.billingSubscription.update({ where: { id: s.id }, data: { priceOverride: null } });
    }
  }
  await sincronizarModulos(restaurantId, [...actuales], [...nuevos]);
}

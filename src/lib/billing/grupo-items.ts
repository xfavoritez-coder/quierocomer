/**
 * Cambios de plan/módulos de varias sucursales dentro del pago conjunto («Todas las sucursales»).
 *
 * Archivo nuevo: no modifica /api/billing/subscription-pay ni su lógica. Reproduce lo mismo que ya hacen:
 *  - totalConItems  → igual que calculateMonthlyTotal, pero con la selección nueva.
 *  - aplicarItems   → igual que applyItems de subscription-pay (activa los nuevos, cancela los quitados).
 */
import { prisma } from "@/lib/prisma";
import { getPricing } from "@/lib/pricing";
import { sincronizarModulos } from "@/lib/billing/subscription-helpers";

const IVA_RATE = 0.19;
export type ItemSel = { itemId: string; itemType: string; categoryId: string | null };

/**
 * Valida la selección contra el catálogo (no confía en lo que manda el navegador): reconstruye tipo y
 * categoría, deja un solo plan por categoría y rechaza módulos «Próximamente» que la sucursal no tenga ya.
 */
export async function validarItems(restaurantId: string, ids: unknown): Promise<ItemSel[] | null> {
  if (!Array.isArray(ids)) return null;
  const cfg = await getPricing();
  const actuales = new Set((await prisma.billingSubscription.findMany({ where: { restaurantId, status: { in: ["ACTIVE", "TRIALING"] } }, select: { itemId: true } })).map((s) => s.itemId));
  const out: ItemSel[] = [];
  const categorias = new Set<string>();
  for (const id of new Set(ids.filter((x): x is string => typeof x === "string"))) {
    const plan = cfg.plans.find((p) => p.id === id);
    const addon = plan ? null : cfg.addons.find((p) => p.id === id);
    const item = plan || addon;
    if (!item) return null;
    if (item.comingSoon && !actuales.has(id)) return null;
    if (plan) {
      const cat = plan.categoryId && plan.categoryId !== "__plans" ? plan.categoryId : "__plans";
      if (categorias.has(cat)) return null;
      categorias.add(cat);
      out.push({ itemId: id, itemType: "plan", categoryId: cat });
    } else out.push({ itemId: id, itemType: "addon", categoryId: null });
  }
  return out;
}

/** Total mensual que tendría la sucursal con esta selección (misma regla que calculateMonthlyTotal). */
export async function totalConItems(restaurantId: string, items: ItemSel[]): Promise<{ totalNet: number; totalGross: number }> {
  const [r, cfg, subs] = await Promise.all([
    prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { billingExempt: true, billingCustomPrice: true, billingDiscount: true, billingDiscountType: true } }),
    getPricing(),
    prisma.billingSubscription.findMany({ where: { restaurantId }, select: { itemId: true, priceOverride: true, status: true } }),
  ]);
  if (!r || r.billingExempt) return { totalNet: 0, totalGross: 0 };
  const catalogo = new Map([...cfg.plans, ...cfg.addons].map((p) => [p.id, p.price]));
  // El precio especial por ítem se respeta solo si el ítem ya estaba activo (como en calculateMonthlyTotal).
  const override = new Map(subs.filter((s) => s.status === "ACTIVE" || s.status === "TRIALING").map((s) => [s.itemId, s.priceOverride]));
  const subtotal = items.reduce((s, i) => s + (override.get(i.itemId) ?? catalogo.get(i.itemId) ?? 0), 0);
  let totalNet: number;
  if (r.billingCustomPrice != null) totalNet = r.billingCustomPrice;
  else {
    let descuento = 0;
    if (r.billingDiscount && r.billingDiscountType) descuento = r.billingDiscountType === "percent" ? Math.round((subtotal * r.billingDiscount) / 100) : r.billingDiscount;
    totalNet = Math.max(0, subtotal - descuento);
  }
  return { totalNet, totalGross: Math.round(totalNet * (1 + IVA_RATE)) };
}

/** Deja activa exactamente esta selección (igual que applyItems de subscription-pay). Idempotente. */
export async function aplicarItems(restaurantId: string, items: ItemSel[]) {
  const now = new Date();
  const nuevos = new Set(items.map((i) => i.itemId));
  const current = await prisma.billingSubscription.findMany({ where: { restaurantId, status: { in: ["ACTIVE", "TRIALING"] } } });
  for (const s of current) {
    if (!nuevos.has(s.itemId)) await prisma.billingSubscription.update({ where: { id: s.id }, data: { status: "CANCELED", canceledAt: now } });
  }
  const actuales = new Set(current.map((s) => s.itemId));
  for (const item of items) {
    if (!actuales.has(item.itemId)) {
      await prisma.billingSubscription.upsert({
        where: { restaurantId_itemId: { restaurantId, itemId: item.itemId } },
        update: { status: "ACTIVE", canceledAt: null, activatedAt: now },
        create: { restaurantId, itemId: item.itemId, itemType: item.itemType, categoryId: item.categoryId, status: "ACTIVE" },
      });
    }
  }
  await sincronizarModulos(restaurantId, [...actuales], [...nuevos]);
}

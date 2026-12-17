// Módulo «Reservas» (dic 2026, $14.900). Aquí se decide si un local lo puede usar.
//
// Lo tiene si:
//  · tiene el módulo contratado (o en TRIALING) en billing_subscription, o un plan que lo trae incluido
//    (lo que marque /admin/planes);
//  · tiene la marca «encendido» en ReservaConfig: la prueba gratis de 7 días la enciende (y la apaga al vencer);
//  · es una cuenta demo o está exenta de cobro.
// Solo servidor.
import { prisma } from "@/lib/prisma";
import { getPricing } from "@/lib/pricing";
import { idConfig, incluidosDePlanes } from "@/lib/precios/catalogo";
import { encendidos } from "@/lib/reservas/db";

/** Ids de billing_subscription del módulo. */
export const ITEMS_RESERVAS = ["reservas"];

type LocalMin = { id: string; billingExempt?: boolean | null; isDemo?: boolean | null };

/** Locales (de la lista) que pueden usar Reservas. Una consulta para todos. */
export async function localesConReservas(locales: LocalMin[] | string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (!locales.length) return out;
  let ls: LocalMin[];
  if (typeof locales[0] === "string") {
    ls = await prisma.restaurant.findMany({ where: { id: { in: locales as string[] } }, select: { id: true, billingExempt: true, isDemo: true } });
  } else ls = locales as LocalMin[];
  for (const l of ls) if (l.billingExempt || l.isDemo) out.add(l.id);
  let faltan = ls.filter((l) => !out.has(l.id)).map((l) => l.id);
  if (!faltan.length) return out;
  (await encendidos(faltan)).forEach((id) => out.add(id));
  faltan = faltan.filter((id) => !out.has(id));
  if (!faltan.length) return out;
  const subs = await prisma.billingSubscription.findMany({
    where: { restaurantId: { in: faltan }, status: { in: ["ACTIVE", "TRIALING"] } },
    select: { restaurantId: true, itemId: true },
  }).catch(() => []);
  if (!subs.length) return out;
  await getPricing().catch(() => null); // aplica los módulos incluidos de /admin/planes al catálogo
  const res = idConfig("reservas");
  const por = new Map<string, string[]>();
  subs.forEach((s) => por.set(s.restaurantId, [...(por.get(s.restaurantId) || []), s.itemId]));
  por.forEach((items, rid) => {
    if (items.some((i) => ITEMS_RESERVAS.includes(i) || i === res) || incluidosDePlanes(items).has(res)) out.add(rid);
  });
  return out;
}

export const tieneReservas = async (rid: string) => (await localesConReservas([rid])).has(rid);

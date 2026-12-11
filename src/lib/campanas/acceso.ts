// Módulo «Campañas y recuperación» (dueño, dic 2026): Recuperación de clientes + Campañas + Automáticas se venden
// juntos como un solo módulo (ítem de cobro «recuperacion», $14.900). Aquí se decide si un local lo puede usar.
//
// Lo tiene si:
//  · tiene el módulo contratado (o en TRIALING) en billing_subscription, o un plan que lo trae incluido
//    (Tienda ilimitada, o lo que marque /admin/planes);
//  · tiene la recuperación encendida (recovery.enabled): la prueba gratis de 7 días la enciende y los locales que ya
//    la usaban (Kojo, Hand Roll) siguen igual;
//  · es una cuenta demo o está exenta de cobro (igual que Loyalty).
// Solo servidor.
import { prisma } from "@/lib/prisma";
import { getPricing } from "@/lib/pricing";
import { idConfig, incluidosDePlanes } from "@/lib/precios/catalogo";

/** Ids de billing_subscription del módulo (el del catálogo y el que creó el superadmin en producción). */
export const ITEMS_CAMPANAS = ["recuperacion", "87bd789c-a022-431b-a6ff-6c663e113b0c"];

type LocalMin = { id: string; billingExempt?: boolean | null; isDemo?: boolean | null; ecommerceStoreConfig?: unknown };

const recOn = (cfg: unknown) => !!(cfg as { recovery?: { enabled?: boolean } } | null)?.recovery?.enabled;

/** Locales (de la lista) que pueden usar Campañas y recuperación. Si ya se tienen los datos del local se pasan
 *  completos y solo se consulta la suscripción (una sola consulta para todos). */
export async function localesConCampanas(locales: LocalMin[] | string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (!locales.length) return out;
  let ls: LocalMin[];
  if (typeof locales[0] === "string") {
    ls = await prisma.restaurant.findMany({ where: { id: { in: locales as string[] } }, select: { id: true, billingExempt: true, isDemo: true, ecommerceStoreConfig: true } });
  } else ls = locales as LocalMin[];
  for (const l of ls) if (l.billingExempt || l.isDemo || recOn(l.ecommerceStoreConfig)) out.add(l.id);
  const faltan = ls.filter((l) => !out.has(l.id)).map((l) => l.id);
  if (!faltan.length) return out;
  const subs = await prisma.billingSubscription.findMany({
    where: { restaurantId: { in: faltan }, status: { in: ["ACTIVE", "TRIALING"] } },
    select: { restaurantId: true, itemId: true },
  }).catch(() => []);
  if (!subs.length) return out;
  await getPricing().catch(() => null); // aplica los módulos incluidos de /admin/planes al catálogo
  const rec = idConfig("recuperacion");
  const por = new Map<string, string[]>();
  subs.forEach((s) => por.set(s.restaurantId, [...(por.get(s.restaurantId) || []), s.itemId]));
  por.forEach((items, rid) => {
    if (items.some((i) => ITEMS_CAMPANAS.includes(i)) || incluidosDePlanes(items).has(rec)) out.add(rid);
  });
  return out;
}

export const tieneCampanas = async (rid: string) => (await localesConCampanas([rid])).has(rid);

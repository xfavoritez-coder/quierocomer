// Pixel de Meta por sucursal con respaldo de la marca (dic 2026). Si una sucursal no tiene su propio Pixel ID,
// usa el de otra sucursal de la misma marca (p. ej. kojo.cl: solo Recoleta lo tenía y las ventas de
// Providencia y La Florida no llegaban a Facebook). Solo servidor.
import { prisma } from "@/lib/prisma";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";

export async function pixelConMarca(restaurantId: string, propio: string | null | undefined): Promise<string | null> {
  if (propio) return propio;
  try {
    const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { brandSlug: true } });
    if (!r?.brandSlug) return null;
    const hs = await prisma.restaurant.findMany({ where: { brandSlug: r.brandSlug, id: { not: restaurantId } }, select: { ecommerceStoreConfig: true }, orderBy: { createdAt: "asc" } });
    for (const h of hs) { const p = parseStoreConfig(h.ecommerceStoreConfig).metaPixelId; if (p) return p; }
  } catch { /* sin respaldo */ }
  return null;
}

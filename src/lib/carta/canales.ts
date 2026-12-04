// Canales de venta de un producto (004 · Mi carta «Se ve en»).
// El Menú digital se guarda en Dish.ecommerceOnly (como siempre). El resto en ProductoCanal.
// Las lecturas NUNCA rompen: si la tabla aún no existe (migración 04 sin correr), no ocultan nada.
import { prisma } from "@/lib/prisma";

export const CANALES = ["menu", "tienda", "whatsapp", "pos", "uber", "pedidosya"] as const;
export type Canal = (typeof CANALES)[number];
export const CANAL_LABEL: Record<Canal, string> = { menu: "Menú", tienda: "Tienda", whatsapp: "WhatsApp", pos: "POS", uber: "Uber", pedidosya: "PedidosYa" };

/** Ids de productos del local ocultos en ese canal (por ProductoCanal). */
export async function ocultosEnCanal(restaurantId: string, canal: Exclude<Canal, "menu">): Promise<Set<string>> {
  try {
    const rows = await prisma.productoCanal.findMany({ where: { canal, visible: false, dish: { restaurantId } }, select: { dishId: true } });
    return new Set(rows.map((r) => r.dishId));
  } catch {
    return new Set();
  }
}

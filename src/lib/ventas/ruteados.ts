import { prisma } from "@/lib/prisma";

/**
 * POS multimarca (dueño, dic 2026): un pedido de la tienda online de OTRA marca puede prepararse en el POS de este local
 * (ej. la tienda de Kojo Recoleta se prepara en el POS de Horus Vegan). En el POS queda como espejo «oo-<id>» con
 * rawPayload.brandOrigin, pero la venta y el cliente son del local de origen, que ya los cuenta por su OnlineOrder.
 *
 * Devuelve los PosOrder que SÍ son de estos locales: quita los espejos de pedidos online de un local que no está en `propios`.
 * Sirve para consultas largas (clientes, segmentación) donde traer rawPayload sería pesado.
 */
export async function sinRuteados<T extends { externalId: string | null }>(pos: T[], propios: string[]): Promise<T[]> {
  const ids = [...new Set(pos.filter((o) => o.externalId?.startsWith("oo-")).map((o) => o.externalId!.slice(3)))];
  if (!ids.length) return pos;
  const ajenos = new Set<string>();
  for (let i = 0; i < ids.length; i += 2000) {
    const rs = await prisma.onlineOrder.findMany({ where: { id: { in: ids.slice(i, i + 2000) } }, select: { id: true, restaurantId: true } });
    for (const x of rs) if (!propios.includes(x.restaurantId)) ajenos.add(x.id);
  }
  return ajenos.size ? pos.filter((o) => !(o.externalId?.startsWith("oo-") && ajenos.has(o.externalId.slice(3)))) : pos;
}

/** Para consultas con rawPayload ya cargado: true si el pedido fue ruteado desde otra marca. */
export const esRuteado = (rawPayload: unknown): boolean =>
  !!rawPayload && typeof rawPayload === "object" && !Array.isArray(rawPayload) && !!(rawPayload as Record<string, unknown>).brandOrigin;

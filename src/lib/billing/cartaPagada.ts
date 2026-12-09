// ¿El local tiene la Carta inteligente (la carta QR pagada)? (dueño, dic 2026)
// Hay locales que la contrataron por Mi suscripción (BillingSubscription) pero su Restaurant.plan quedó en FREE o GOLD,
// y el panel les mostraba «Activar Premium» en Anuncios, Ofertas o Llamar al garzón. Para el panel, quien tiene la
// carta pagada (activa) cuenta como PREMIUM. Solo lee: no cambia nada en la base.
import { prisma } from "@/lib/prisma";
import { CONFIG_ID } from "@/lib/precios/catalogo";

/** Ids con que se guarda la Carta inteligente en billing_subscription (el actual y el antiguo «carta-qr»). */
export const IDS_CARTA = [CONFIG_ID["carta-inteligente"], "carta-inteligente", "carta-qr"];

/** Locales (de `ids`) con la Carta inteligente activa (las filas TRIALING de billing_subscription son restos de la
 *  migración del 3 dic y no cuentan: la prueba real de la carta cambia Restaurant.plan a PREMIUM). Si la consulta falla, devuelve vacío (queda como antes). */
export async function localesConCarta(ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  try {
    const subs = await prisma.billingSubscription.findMany({
      where: { restaurantId: { in: ids }, itemId: { in: IDS_CARTA }, status: "ACTIVE" },
      select: { restaurantId: true },
    });
    return new Set(subs.map((s) => s.restaurantId));
  } catch {
    return new Set();
  }
}

/** El plan que usa el panel: PREMIUM si tiene la Carta inteligente; si no, el de siempre. */
export function planDelPanel(plan: string | null | undefined, conCarta: boolean): string {
  return conCarta ? "PREMIUM" : (plan || "FREE");
}

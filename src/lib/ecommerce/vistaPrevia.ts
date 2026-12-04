// Vista previa de la Tienda online (dic 2026).
// El dueño o un miembro del equipo puede ver SU tienda tal como la verían sus clientes,
// aunque el módulo no esté activado, y hacer pedidos de prueba (retiro, delivery…).
// Se entra por /api/panel/vista-tienda?slug=…: revisa la sesión del panel y deja la cookie
// qc_tienda_previa con el id del local. Cada página o API vuelve a revisar la sesión:
// la cookie sola no abre nada. Los pedidos de prueba NO se guardan (ni POS, ni Toteat, ni avisos).
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { verificar } from "@/lib/sesion";

export const COOKIE_PREVIA = "qc_tienda_previa";

/** Locales que la sesión del panel (dueño o miembro) puede ver. null = sin sesión válida. */
export async function localesDeLaSesion(c: { get(n: string): { value: string } | undefined }): Promise<string[] | null> {
  const v = (n: string) => c.get(n)?.value;
  const id = v("panel_id");
  const ok = await verificar("panel", v("panel_token"), id, v("panel_role"), v("panel_demo_slug") || "");
  if (!ok || !id) return null;
  if (id.startsWith("tm_")) {
    const m = await prisma.teamMember.findUnique({ where: { id: id.slice(3) }, select: { restaurantId: true } });
    return m?.restaurantId ? [m.restaurantId] : [];
  }
  const o = await prisma.restaurantOwner.findUnique({ where: { id }, select: { restaurants: { select: { id: true } } } });
  return o?.restaurants.map((r) => r.id) ?? [];
}

/** ¿Esta visita está en vista previa del local `restaurantId`? (cookie + sesión válida y dueña del local) */
export async function enVistaPrevia(restaurantId: string | null | undefined): Promise<boolean> {
  if (!restaurantId) return false;
  const c = await cookies();
  if (c.get(COOKIE_PREVIA)?.value !== restaurantId) return false;
  const ids = await localesDeLaSesion(c);
  return !!ids?.includes(restaurantId);
}

/** Igual que enVistaPrevia, pero partiendo del slug (o dominio propio) de la tienda. Sin la cookie no toca la base. */
export async function enVistaPreviaSlug(key: string): Promise<boolean> {
  const c = await cookies();
  const id = c.get(COOKIE_PREVIA)?.value;
  if (!id) return false;
  const r = await prisma.restaurant.findFirst({ where: { id, OR: [{ slug: key }, { ecommerceStoreConfig: { path: ["customDomain"], equals: key } }] }, select: { id: true } });
  return r ? enVistaPrevia(r.id) : false;
}

/** En la vista previa siempre hay al menos una forma de pago para probar (efectivo). */
export function conPagoDePrueba<T extends { paymentMethods: string[] }>(t: T): T {
  return t.paymentMethods.length ? t : { ...t, paymentMethods: ["efectivo"] };
}

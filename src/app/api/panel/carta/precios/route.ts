import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth, assertOwnsRestaurant, authErrorResponse } from "@/lib/adminAuth";
import { revalidateQrCache } from "@/lib/qr/revalidateQrCache";
import { revalidateEcommerceCache } from "@/lib/ecommerce/revalidate";
import { CANALES_PRECIO, type CanalPrecio } from "@/lib/carta/canales";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PRECIO = 100_000_000;
const MAX_ITEMS = 1000;

/** PATCH /api/panel/carta/precios  { restaurantId, canal, precios: [{ dishId, precio: number | null }] }
 *  Mi carta › Tabla de precios: guarda el precio propio de cada producto en un canal (ProductoCanal.precio).
 *  - precio null = se borra el precio propio y el canal vuelve a usar el precio base. La fila NO se borra si guarda
 *    «Se ve en» (visible=false); si queda sin nada (visible=true y sin precio) se elimina, que es lo mismo que no tenerla.
 *  - Uber Eats no pasa por aquí: su precio vive en Dish.uberEatsPrice (PUT /api/admin/dishes/[id]), como siempre.
 *  - canal «app»: el precio exclusivo de la app vive en Dish.appPrice (como siempre; null = usa el de la tienda). Manda en
 *    la app sobre oferta y happy hour (dishEffectivePricing y el checkout con fromApp).
 *  Misma verificación de dueño que /api/panel/carta, y cada producto debe ser del local. */
export async function PATCH(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  const body = await req.json().catch(() => ({}));
  const restaurantId: string = typeof body.restaurantId === "string" ? body.restaurantId : "";
  const canal = body.canal as CanalPrecio | "app";
  if (!restaurantId) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
  if (canal !== "app" && !CANALES_PRECIO.includes(canal)) return NextResponse.json({ error: "Canal inválido" }, { status: 400 });
  try { await assertOwnsRestaurant(req, restaurantId); } catch (e) { return authErrorResponse(e); }

  // Normaliza y valida la lista (último valor gana si un producto viene repetido).
  const lista: unknown[] = Array.isArray(body.precios) ? body.precios : [];
  if (!lista.length || lista.length > MAX_ITEMS) return NextResponse.json({ error: "Nada que cambiar" }, { status: 400 });
  const cambios = new Map<string, number | null>();
  for (const raw of lista) {
    const it = (raw ?? {}) as { dishId?: unknown; precio?: unknown };
    if (typeof it.dishId !== "string" || !it.dishId) return NextResponse.json({ error: "Producto inválido" }, { status: 400 });
    if (it.precio === null || it.precio === undefined || it.precio === "") { cambios.set(it.dishId, null); continue; }
    const n = Math.round(Number(it.precio));
    if (!Number.isFinite(n) || n <= 0 || n > MAX_PRECIO) return NextResponse.json({ error: "Precio inválido" }, { status: 400 });
    cambios.set(it.dishId, n);
  }

  // Solo productos de este local (y no borrados).
  const dishes = await prisma.dish.findMany({ where: { id: { in: [...cambios.keys()] }, restaurantId, deletedAt: null }, select: { id: true } });
  if (dishes.length !== cambios.size) return NextResponse.json({ error: "Productos no encontrados" }, { status: 404 });

  try {
    const ops = [];
    for (const [dishId, precio] of cambios) {
      if (canal === "app") {
        ops.push(prisma.dish.update({ where: { id: dishId }, data: { appPrice: precio } }));
      } else if (precio != null) {
        ops.push(prisma.productoCanal.upsert({ where: { dishId_canal: { dishId, canal } }, create: { dishId, canal, precio }, update: { precio } }));
      } else {
        ops.push(prisma.productoCanal.updateMany({ where: { dishId, canal }, data: { precio: null } }));
        ops.push(prisma.productoCanal.deleteMany({ where: { dishId, canal, visible: true, precio: null } }));
      }
    }
    await prisma.$transaction(ops);
  } catch (e) {
    console.error("[panel/carta/precios PATCH]", e);
    return NextResponse.json({ error: "No se pudo guardar" }, { status: 500 });
  }

  // Carta QR / WhatsApp (getRestaurantBySlug) y catálogo cacheado de la tienda.
  try { revalidateQrCache(); } catch {}
  try { revalidateEcommerceCache({ id: restaurantId }); } catch {}
  return NextResponse.json({ ok: true, count: cambios.size });
}

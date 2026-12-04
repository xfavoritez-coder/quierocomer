import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth, assertOwnsRestaurant, authErrorResponse } from "@/lib/adminAuth";
import { parseEcommerceConfig } from "@/lib/ecommerce/config";
import { revalidateQrCache } from "@/lib/qr/revalidateQrCache";
import { revalidateEcommerceCache } from "@/lib/ecommerce/revalidate";
import { CANALES, CANALES_PRECIO, type Canal } from "@/lib/carta/canales";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Vis = Record<Canal, boolean>;
type Row = { canal: string; visible: boolean; precio: number | null };

/** Visibilidad efectiva por canal: campos de siempre + ProductoCanal. */
function visDe(d: { ecommerceOnly: boolean; hideFromOrdering: boolean }, rows: Row[]): Vis {
  const r = (c: string) => rows.find((x) => x.canal === c)?.visible !== false;
  return {
    menu: !d.ecommerceOnly,
    tienda: !d.hideFromOrdering && r("tienda"),
    whatsapp: !d.hideFromOrdering && r("whatsapp"),
    uber: !d.hideFromOrdering && r("uber"),
    pos: r("pos"),
    pedidosya: r("pedidosya"),
  };
}

async function canalesRows(ids: string[]): Promise<Row[] & { dishId?: string }[]> {
  try {
    return (await prisma.productoCanal.findMany({ where: { dishId: { in: ids } }, select: { dishId: true, canal: true, visible: true, precio: true } })) as never;
  } catch {
    return [] as never; // migración 04 sin correr: todo visible
  }
}

/** GET /api/panel/carta?restaurantId=X
 *  Lista liviana de Mi carta (004): nombre, foto, precio, estado y canales. El detalle se pide al abrir el editor. */
export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  try { await assertOwnsRestaurant(req, restaurantId); } catch (e) { return authErrorResponse(e); }

  const [rest, cats, dishes] = await Promise.all([
    prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ecommerceEnabled: true, orderingEnabled: true, posEnabled: true, ecommerceConfig: true } }),
    prisma.category.findMany({ where: { restaurantId }, orderBy: { position: "asc" }, select: { id: true, name: true, position: true, isActive: true } }),
    prisma.dish.findMany({
      where: { restaurantId, deletedAt: null },
      orderBy: [{ category: { position: "asc" } }, { position: "asc" }],
      select: {
        id: true, name: true, photos: true, price: true, discountPrice: true, uberEatsPrice: true, categoryId: true, position: true, updatedAt: true,
        tags: true, isSpicy: true, isGlutenFree: true, dishDiet: true, newBadge: true, isActive: true, soldOut: true, soldOutHoy: true,
        ecommerceOnly: true, hideFromOrdering: true, toteatProductId: true,
      },
      take: 1000,
    }).catch(async () =>
      // Si la columna soldOutHoy aún no existe (migración 04 sin correr), se pide sin ella.
      (await prisma.dish.findMany({
        where: { restaurantId, deletedAt: null },
        orderBy: [{ category: { position: "asc" } }, { position: "asc" }],
        select: { id: true, name: true, photos: true, price: true, discountPrice: true, uberEatsPrice: true, categoryId: true, position: true, updatedAt: true, tags: true, isSpicy: true, isGlutenFree: true, dishDiet: true, newBadge: true, isActive: true, soldOut: true, ecommerceOnly: true, hideFromOrdering: true, toteatProductId: true },
        take: 1000,
      })).map((d) => ({ ...d, soldOutHoy: false })),
    ),
  ]);
  if (!rest) return NextResponse.json({ error: "Local no encontrado" }, { status: 404 });

  const rows = await canalesRows(dishes.map((d) => d.id));
  const byDish = new Map<string, Row[]>();
  for (const r of rows as unknown as (Row & { dishId: string })[]) { const a = byDish.get(r.dishId) || []; a.push(r); byDish.set(r.dishId, a); }

  const activos: Canal[] = ["menu"];
  if (rest.ecommerceEnabled) activos.push("tienda");
  if (rest.orderingEnabled) activos.push("whatsapp");
  if (rest.posEnabled) activos.push("pos");
  if (parseEcommerceConfig(rest.ecommerceConfig).ubereats?.enabled) activos.push("uber");

  return NextResponse.json({
    canalesActivos: activos,
    categorias: cats.map((c) => ({ id: c.id, name: c.name, activa: c.isActive })),
    productos: dishes.map((d) => {
      const rs = byDish.get(d.id) || [];
      return {
        id: d.id, name: d.name, foto: d.photos?.[0] || null, price: d.price, discountPrice: d.discountPrice, categoryId: d.categoryId,
        codigo: d.toteatProductId, updatedAt: d.updatedAt, position: d.position,
        tags: d.tags, isSpicy: d.isSpicy, isGlutenFree: d.isGlutenFree, dishDiet: d.dishDiet, nuevo: d.newBadge,
        estado: !d.isActive ? "oculto" : d.soldOut ? (d.soldOutHoy ? "hoy" : "agotado") : "disponible",
        canales: visDe(d, rs),
        // Precio propio por canal (null = usa el precio base). Uber sale de Dish.uberEatsPrice; el resto de ProductoCanal.precio.
        precios: {
          uber: d.uberEatsPrice ?? null,
          ...Object.fromEntries(CANALES_PRECIO.map((c) => [c, rs.find((r) => r.canal === c)?.precio ?? null])),
        } as Record<Canal, number | null>,
      };
    }),
  });
}

/** PATCH /api/panel/carta  { restaurantId, ids: string[], canal?, visible?, estado?, categoryId? }
 *  Acciones rápidas de la lista y de la barra de selección. */
export async function PATCH(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  const body = await req.json().catch(() => ({}));
  const restaurantId: string = body.restaurantId || "";
  const ids: string[] = Array.isArray(body.ids) ? body.ids.filter((x: unknown) => typeof x === "string") : [];
  if (!restaurantId || !ids.length) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
  try { await assertOwnsRestaurant(req, restaurantId); } catch (e) { return authErrorResponse(e); }

  const dishes = await prisma.dish.findMany({ where: { id: { in: ids }, restaurantId, deletedAt: null }, select: { id: true, ecommerceOnly: true, hideFromOrdering: true } });
  if (!dishes.length) return NextResponse.json({ error: "Productos no encontrados" }, { status: 404 });
  const dIds = dishes.map((d) => d.id);

  try {
    if (body.estado) {
      const e = String(body.estado);
      if (!["disponible", "hoy", "agotado", "oculto"].includes(e)) return NextResponse.json({ error: "Estado inválido" }, { status: 400 });
      // «Oculto» apaga el producto en todos lados (isActive=false); los otros estados lo vuelven a prender.
      const data = e === "oculto" ? { isActive: false }
        : e === "disponible" ? { isActive: true, soldOut: false, soldOutHoy: false } : e === "hoy" ? { isActive: true, soldOut: true, soldOutHoy: true } : { isActive: true, soldOut: true, soldOutHoy: false };
      await prisma.dish.updateMany({ where: { id: { in: dIds } }, data }).catch(async (err) => {
        // Sin la migración 04 no existe soldOutHoy: «Agotado hoy» no se puede guardar todavía.
        if (e === "hoy") throw new Error("Falta correr la migración 04 para «Agotado hoy»");
        await prisma.dish.updateMany({ where: { id: { in: dIds } }, data: e === "oculto" ? { isActive: false } : { isActive: true, soldOut: e !== "disponible" } });
        void err;
      });
    } else if (body.categoryId) {
      const cat = await prisma.category.findFirst({ where: { id: body.categoryId, restaurantId }, select: { id: true } });
      if (!cat) return NextResponse.json({ error: "Categoría no encontrada" }, { status: 400 });
      await prisma.dish.updateMany({ where: { id: { in: dIds } }, data: { categoryId: cat.id } });
    } else if (body.canal && typeof body.visible === "boolean") {
      const canal = body.canal as Canal;
      if (!CANALES.includes(canal)) return NextResponse.json({ error: "Canal inválido" }, { status: 400 });
      const visible: boolean = body.visible;
      const rows = (await prisma.productoCanal.findMany({ where: { dishId: { in: dIds } }, select: { dishId: true, canal: true, visible: true, precio: true } })) as (Row & { dishId: string })[];
      for (const d of dishes) {
        if (canal === "menu") { await prisma.dish.update({ where: { id: d.id }, data: { ecommerceOnly: !visible } }); continue; }
        const v = visDe(d, rows.filter((r) => r.dishId === d.id));
        v[canal] = visible;
        // hideFromOrdering apagaba tienda, WhatsApp y Uber juntos. Al prender uno, se suelta
        // y los otros dos quedan apagados con su propia fila (no cambia nada de lo que se ve).
        const ops = [];
        if (d.hideFromOrdering && visible && ["tienda", "whatsapp", "uber"].includes(canal)) {
          ops.push(prisma.dish.update({ where: { id: d.id }, data: { hideFromOrdering: false } }));
          for (const c of ["tienda", "whatsapp", "uber"] as const) ops.push(prisma.productoCanal.upsert({ where: { dishId_canal: { dishId: d.id, canal: c } }, create: { dishId: d.id, canal: c, visible: v[c] }, update: { visible: v[c] } }));
        } else {
          ops.push(prisma.productoCanal.upsert({ where: { dishId_canal: { dishId: d.id, canal } }, create: { dishId: d.id, canal, visible }, update: { visible } }));
        }
        await prisma.$transaction(ops);
      }
    } else {
      return NextResponse.json({ error: "Nada que cambiar" }, { status: 400 });
    }
  } catch (e) {
    const msg = e instanceof Error && e.message.includes("migración") ? e.message : "No se pudo guardar";
    console.error("[panel/carta PATCH]", e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }

  try { revalidateQrCache(); } catch {}
  try { revalidateEcommerceCache({ id: restaurantId }); } catch {}
  return NextResponse.json({ ok: true, count: dIds.length });
}

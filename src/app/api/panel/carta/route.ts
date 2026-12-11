import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth, assertOwnsRestaurant, authErrorResponse } from "@/lib/adminAuth";
import { parseEcommerceConfig } from "@/lib/ecommerce/config";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { revalidateQrCache } from "@/lib/qr/revalidateQrCache";
import { revalidateEcommerceCache } from "@/lib/ecommerce/revalidate";
import { CANALES, CANALES_PRECIO, visibleEnApp, type Canal } from "@/lib/carta/canales";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Vis = Record<Canal, boolean>;
type Row = { canal: string; visible: boolean; precio: number | null };
type Flags = { ecommerceOnly: boolean; hideFromOrdering: boolean; appOnly: boolean };

/** Visibilidad efectiva por canal: campos de siempre + ProductoCanal.
 *  - appOnly («Solo en la app»): no sale en ningún otro canal (carta QR, WhatsApp, tienda web, POS, Uber).
 *  - App: misma regla que el storefront con fromApp (visibleEnApp): sin «Ocultar de pedidos online» y la fila «app»
 *    si existe; si no, sigue a la tienda (lo de siempre). */
function visDe(d: Flags, rows: Row[]): Vis {
  const fila = (c: string) => rows.find((x) => x.canal === c)?.visible;
  const r = (c: string) => fila(c) !== false;
  const web = !d.appOnly;
  return {
    menu: web && !d.ecommerceOnly,
    tienda: web && !d.hideFromOrdering && r("tienda"),
    app: !d.hideFromOrdering && visibleEnApp(fila("app"), !r("tienda")),
    whatsapp: web && !d.hideFromOrdering && r("whatsapp"),
    uber: web && !d.hideFromOrdering && r("uber"),
    pos: web && r("pos"),
    pedidosya: web && r("pedidosya"),
  };
}

/** Canales que hideFromOrdering apaga juntos. */
const GRUPO_PEDIDOS: Canal[] = ["tienda", "whatsapp", "uber", "app"];
/** Canales que viven en ProductoCanal.visible (el menú vive en Dish.ecommerceOnly). «app» al final: depende de «tienda». */
const CANALES_FILA: Canal[] = ["tienda", "whatsapp", "uber", "pos", "pedidosya", "app"];

/** Cambios para dejar un producto visible/oculto en UN canal sin mover lo que se ve en los demás.
 *  Si un campo de siempre (appOnly, hideFromOrdering) apagaba ese canal, se suelta y los otros canales que apagaba
 *  quedan apagados con su propia fila. Devuelve los cambios del plato y las filas a escribir. */
function planCanal(d: Flags, rows: Row[], canal: Canal, visible: boolean, appActiva: boolean) {
  const antes = visDe(d, rows);
  const despues: Vis = { ...antes, [canal]: visible };
  const f: Flags = { ...d };
  // Prender cualquier canal que no sea la App = deja de ser «Solo en la app».
  if (visible && canal !== "app") f.appOnly = false;
  if (visible && GRUPO_PEDIDOS.includes(canal)) f.hideFromOrdering = false;
  if (canal === "menu") f.ecommerceOnly = !visible;
  else if (d.appOnly && !f.appOnly && !despues.menu && canal !== "whatsapp") f.ecommerceOnly = true;
  // (ecommerceOnly también oculta /pedir de WhatsApp: si se prende WhatsApp no se toca y el menú queda visible.)
  const filas = rows.map((r) => ({ ...r }));
  const escribir: { canal: Canal; visible: boolean }[] = [];
  for (const c of CANALES_FILA) {
    if (c === "app" && canal !== "app" && !appActiva) continue; // sin App en el local no se fija nada de la App
    const hoy = visDe(f, filas)[c];
    if (c !== canal && hoy === despues[c]) continue;
    const i = filas.findIndex((r) => r.canal === c);
    if (i >= 0) filas[i].visible = despues[c]; else filas.push({ canal: c, visible: despues[c], precio: null });
    escribir.push({ canal: c, visible: despues[c] });
  }
  const dish: Partial<Flags> = {};
  for (const k of ["ecommerceOnly", "hideFromOrdering", "appOnly"] as const) if (f[k] !== d[k]) dish[k] = f[k];
  return { dish, escribir };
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
    prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ecommerceEnabled: true, orderingEnabled: true, posEnabled: true, appEnabled: true, ecommerceConfig: true, ecommerceStoreConfig: true, cartaAccentColor: true } }),
    prisma.category.findMany({ where: { restaurantId }, orderBy: { position: "asc" }, select: { id: true, name: true, position: true, isActive: true } }),
    prisma.dish.findMany({
      where: { restaurantId, deletedAt: null },
      orderBy: [{ category: { position: "asc" } }, { position: "asc" }],
      select: {
        id: true, name: true, photos: true, price: true, discountPrice: true, uberEatsPrice: true, categoryId: true, position: true, updatedAt: true,
        tags: true, isSpicy: true, isGlutenFree: true, dishDiet: true, newBadge: true, isActive: true, soldOut: true, soldOutHoy: true,
        ecommerceOnly: true, hideFromOrdering: true, appOnly: true, appPrice: true, toteatProductId: true,
      },
      take: 1000,
    }).catch(async () =>
      // Si la columna soldOutHoy aún no existe (migración 04 sin correr), se pide sin ella.
      (await prisma.dish.findMany({
        where: { restaurantId, deletedAt: null },
        orderBy: [{ category: { position: "asc" } }, { position: "asc" }],
        select: { id: true, name: true, photos: true, price: true, discountPrice: true, uberEatsPrice: true, categoryId: true, position: true, updatedAt: true, tags: true, isSpicy: true, isGlutenFree: true, dishDiet: true, newBadge: true, isActive: true, soldOut: true, ecommerceOnly: true, hideFromOrdering: true, appOnly: true, appPrice: true, toteatProductId: true },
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
  // La App muestra la tienda: solo con la tienda y el módulo App activos.
  if (rest.ecommerceEnabled && rest.appEnabled) activos.push("app");
  if (rest.orderingEnabled) activos.push("whatsapp");
  if (rest.posEnabled) activos.push("pos");
  if (parseEcommerceConfig(rest.ecommerceConfig).ubereats?.enabled) activos.push("uber");

  return NextResponse.json({
    canalesActivos: activos,
    colorTienda: parseStoreConfig(rest.ecommerceStoreConfig, { accent: rest.cartaAccentColor }).primaryColor,
    categorias: cats.map((c) => ({ id: c.id, name: c.name, activa: c.isActive })),
    productos: dishes.map((d) => {
      const rs = byDish.get(d.id) || [];
      return {
        id: d.id, name: d.name, foto: d.photos?.[0] || null, price: d.price, discountPrice: d.discountPrice, categoryId: d.categoryId,
        codigo: d.toteatProductId, updatedAt: d.updatedAt, position: d.position,
        tags: d.tags, isSpicy: d.isSpicy, isGlutenFree: d.isGlutenFree, dishDiet: d.dishDiet, nuevo: d.newBadge,
        estado: !d.isActive ? "oculto" : d.soldOut ? (d.soldOutHoy ? "hoy" : "agotado") : "disponible",
        canales: visDe(d, rs),
        soloApp: d.appOnly === true,
        // Dónde saldría si se quita «Solo en la app» (para el editor). Solo en los productos «Solo en la app».
        ...(d.appOnly ? { canalesSinSoloApp: visDe({ ...d, appOnly: false }, rs) } : {}),
        // Precio propio por canal (null = usa el precio base). Uber sale de Dish.uberEatsPrice, App de Dish.appPrice
        // (vacío = el de la tienda); el resto de ProductoCanal.precio.
        precios: {
          uber: d.uberEatsPrice ?? null,
          app: d.appPrice != null && d.appPrice > 0 ? d.appPrice : null,
          ...Object.fromEntries(CANALES_PRECIO.map((c) => [c, rs.find((r) => r.canal === c)?.precio ?? null])),
        } as Record<Canal, number | null>,
      };
    }),
  });
}

/** PATCH /api/panel/carta  { restaurantId, ids: string[], canal?, visible?, estado?, categoryId?, soloApp? }
 *  Acciones rápidas de la lista, de la barra de selección y del editor («Dónde se ve»).
 *  soloApp true = «Solo en la app» (Dish.appOnly) y el chip App prendido (fila «app» visible); false = vuelve a salir
 *  en los demás canales que tenía, y en la App sigue como estaba. */
export async function PATCH(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  const body = await req.json().catch(() => ({}));
  const restaurantId: string = body.restaurantId || "";
  const ids: string[] = Array.isArray(body.ids) ? body.ids.filter((x: unknown) => typeof x === "string") : [];
  if (!restaurantId || !ids.length) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
  try { await assertOwnsRestaurant(req, restaurantId); } catch (e) { return authErrorResponse(e); }

  const dishes = await prisma.dish.findMany({ where: { id: { in: ids }, restaurantId, deletedAt: null }, select: { id: true, ecommerceOnly: true, hideFromOrdering: true, appOnly: true } });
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
    } else if (typeof body.soloApp === "boolean") {
      const soloApp: boolean = body.soloApp;
      const rows = (await prisma.productoCanal.findMany({ where: { dishId: { in: dIds } }, select: { dishId: true, canal: true, visible: true, precio: true } })) as (Row & { dishId: string })[];
      for (const d of dishes) {
        if (d.appOnly === soloApp) continue;
        const ops = [];
        if (soloApp) {
          // «Ocultar de pedidos online» también apagaba la App: se suelta y tienda, WhatsApp y Uber quedan apagados con su
          // fila, para que al quitar «Solo en la app» vuelva a salir exactamente donde salía.
          if (d.hideFromOrdering) {
            ops.push(prisma.dish.update({ where: { id: d.id }, data: { hideFromOrdering: false } }));
            for (const c of ["tienda", "whatsapp", "uber"] as const) ops.push(prisma.productoCanal.upsert({ where: { dishId_canal: { dishId: d.id, canal: c } }, create: { dishId: d.id, canal: c, visible: false }, update: { visible: false } }));
          }
          ops.push(prisma.productoCanal.upsert({ where: { dishId_canal: { dishId: d.id, canal: "app" } }, create: { dishId: d.id, canal: "app", visible: true }, update: { visible: true } }));
        } else {
          // Sin fila «app» la App sigue a la tienda: se fija como estaba para que no cambie al soltar «Solo en la app».
          const v = visDe(d, rows.filter((r) => r.dishId === d.id));
          if (!rows.some((r) => r.dishId === d.id && r.canal === "app")) ops.push(prisma.productoCanal.create({ data: { dishId: d.id, canal: "app", visible: v.app } }));
        }
        ops.push(prisma.dish.update({ where: { id: d.id }, data: { appOnly: soloApp } }));
        await prisma.$transaction(ops);
      }
    } else if (body.canal && typeof body.visible === "boolean") {
      const canal = body.canal as Canal;
      if (!CANALES.includes(canal)) return NextResponse.json({ error: "Canal inválido" }, { status: 400 });
      const visible: boolean = body.visible;
      const rest = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { appEnabled: true, ecommerceEnabled: true } });
      const appActiva = !!(rest?.appEnabled && rest?.ecommerceEnabled);
      const rows = (await prisma.productoCanal.findMany({ where: { dishId: { in: dIds } }, select: { dishId: true, canal: true, visible: true, precio: true } })) as (Row & { dishId: string })[];
      for (const d of dishes) {
        // Solo cambia el canal tocado. Si un campo de siempre lo apagaba (hideFromOrdering apaga tienda, WhatsApp, Uber
        // y App; appOnly apaga todo menos la App) se suelta y los demás canales quedan como estaban con su propia fila.
        const { dish, escribir } = planCanal(d, rows.filter((r) => r.dishId === d.id), canal, visible, appActiva);
        const ops = [];
        if (Object.keys(dish).length) ops.push(prisma.dish.update({ where: { id: d.id }, data: dish }));
        for (const w of escribir) ops.push(prisma.productoCanal.upsert({ where: { dishId_canal: { dishId: d.id, canal: w.canal } }, create: { dishId: d.id, canal: w.canal, visible: w.visible }, update: { visible: w.visible } }));
        if (ops.length) await prisma.$transaction(ops);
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
  // Cómo quedó cada producto en cada canal (soltar un campo de siempre puede mover más de un canal).
  let productos: { id: string; canales: Vis; soloApp: boolean }[] | undefined;
  if (body.soloApp !== undefined || body.canal) {
    try {
      const [ds, rs] = await Promise.all([
        prisma.dish.findMany({ where: { id: { in: dIds } }, select: { id: true, ecommerceOnly: true, hideFromOrdering: true, appOnly: true } }),
        canalesRows(dIds),
      ]);
      const filas = rs as unknown as (Row & { dishId: string })[];
      productos = ds.map((d) => ({ id: d.id, canales: visDe(d, filas.filter((r) => r.dishId === d.id)), soloApp: d.appOnly }));
    } catch { /* la respuesta sigue siendo ok; el panel recarga */ }
  }
  return NextResponse.json({ ok: true, count: dIds.length, ...(productos ? { productos } : {}) });
}

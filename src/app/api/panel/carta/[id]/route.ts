import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth, getOwnedRestaurantIds } from "@/lib/adminAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/panel/carta/[id]: detalle de un producto para el editor de Mi carta (004).
 *  Se pide al abrir el panel; la lista solo trae lo liviano. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  const { id } = await params;
  // El producto y los locales del usuario se piden a la vez (antes uno tras otro): la ficha abre más rápido.
  // También, en paralelo, el mismo producto en las otras sucursales de la marca (dueño, dic 2026: «cambiar la
  // descripción una vez y que se cambie en todas»). Mismo dueño, misma marca (link de marca o, si no tiene, mismo
  // nombre de local, igual que el selector de sucursales) y mismo nombre de producto sin importar mayúsculas ni espacios.
  const hermanosQ = prisma.$queryRawUnsafe<{ id: string; restaurantId: string; price: number | null; name: string; sucursal: string }[]>(`
    WITH me AS (
      SELECT d."restaurantId" AS rid, lower(regexp_replace(btrim(d."name"), '\\s+', ' ', 'g')) AS n, r."ownerId" AS dueno,
        COALESCE('b:' || NULLIF(btrim(r."brandSlug"), ''), 'n:' || lower(btrim(r."name"))) AS marca
      FROM "Dish" d JOIN "Restaurant" r ON r."id" = d."restaurantId"
      WHERE d."id" = $1 AND r."ownerId" IS NOT NULL
    )
    SELECT o."id", o."restaurantId", o."price", o."name",
      COALESCE(NULLIF(btrim(r."ecommerceStoreConfig"->>'branchName'), ''), NULLIF(btrim(r."commune"), ''), r."name") AS sucursal
    FROM me
    JOIN "Restaurant" r ON r."ownerId" = me.dueno AND r."id" <> me.rid AND r."isActive" = true
      AND COALESCE('b:' || NULLIF(btrim(r."brandSlug"), ''), 'n:' || lower(btrim(r."name"))) = me.marca
    JOIN "Dish" o ON o."restaurantId" = r."id" AND o."deletedAt" IS NULL
      AND lower(regexp_replace(btrim(o."name"), '\\s+', ' ', 'g')) = me.n
    ORDER BY 5, o."id" LIMIT 40`, id).catch((e) => { console.error("[carta/id hermanos]", e); return []; });
  const [d, propios, hermanos] = await Promise.all([prisma.dish.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true, restaurantId: true, name: true, description: true, detailedDescription: true, categoryId: true, price: true, discountPrice: true, uberEatsPrice: true, appPrice: true,
      photos: true, isPhotoReferential: true, tags: true, newBadge: true, isSpicy: true, isGlutenFree: true, isLactoseFree: true, dishDiet: true,
      ingredients: true, toteatProductId: true, isActive: true, soldOut: true,
      modifierTemplates: { select: { id: true, name: true, groups: { select: { id: true } } } },
      suggestedWith: { select: { suggestedDish: { select: { id: true, name: true } } } },
      translations: { select: { lang: true, isManual: true, updatedAt: true } },
      dishIngredients: { select: { ingredient: { select: { name: true, allergens: { where: { type: "ALLERGEN" }, select: { name: true } } } } } },
    },
  }), getOwnedRestaurantIds(req).catch(() => [] as string[]), hermanosQ]);
  if (!d) return NextResponse.json({ error: "Producto no encontrado" }, { status: 404 });
  // Misma regla que assertOwnsRestaurant: null = superadmin (ve todo).
  if (propios && !propios.includes(d.restaurantId)) return NextResponse.json({ error: "No tienes permisos para este restaurant" }, { status: 403 });

  // Alérgenos detectados por ingrediente: «Sésamo: por el tahini».
  const alergenos: Record<string, string[]> = {};
  for (const di of d.dishIngredients) for (const a of di.ingredient.allergens) (alergenos[a.name] ||= []).includes(di.ingredient.name) || alergenos[a.name].push(di.ingredient.name);

  const { dishIngredients, suggestedWith, ...rest } = d;
  return NextResponse.json({
    producto: {
      ...rest,
      ingredientesLista: dishIngredients.map((x) => x.ingredient.name),
      alergenos,
      sugeridos: suggestedWith.map((s) => s.suggestedDish),
      // Solo sucursales que este usuario puede editar (null = superadmin).
      hermanos: hermanos.filter((h) => !propios || propios.includes(h.restaurantId)).map((h) => ({ ...h, price: h.price == null ? null : Number(h.price) })),
    },
  });
}

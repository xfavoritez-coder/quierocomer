import { NextResponse, type NextRequest } from "next/server";
import { soloSuperadmin } from "@/lib/adminAuth";
export const maxDuration = 300;
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { supabase } from "@/lib/supabase";
import sharp from "sharp";
import { detectDishFlags } from "@/lib/utils/detectDishFlags";

function detectDishType(categoryName: string): string {
  const n = categoryName.toLowerCase();
  if (/entrada|compartir|appetizer|starter|antipast|aperitivo|piqueo|snack|para picar|tapas/i.test(n)) return "entry";
  if (/bebida|bebestible|drink|trago|cocktail|cóctel|mocktail|jugo|vino|cerveza|café|coffee|tea|té/i.test(n)) return "drink";
  if (/postre|dessert|dulce|helado|torta|pastel/i.test(n)) return "dessert";
  return "food";
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Download external image, optimize with sharp, upload to Supabase */
async function reuploadPhoto(externalUrl: string, restaurantId: string, dishSlug: string): Promise<string | null> {
  try {
    const res = await fetch(externalUrl, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; QuieroComer/1.0)" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;

    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length < 500) return null; // skip tiny/broken images

    // Let sharp validate — content-type is unreliable
    const meta = await sharp(buffer).metadata();
    if (!meta.format) return null; // not a valid image

    const { optimizeImage } = await import("@/lib/optimizeImage");
    const optimized = await optimizeImage(buffer);

    const fileName = `dishes/${restaurantId}-${Date.now()}-${dishSlug.slice(0, 30)}.webp`;
    const { error } = await supabase.storage
      .from("fotos")
      .upload(fileName, optimized, { contentType: "image/webp", upsert: true });

    if (error) return null;

    const { data } = supabase.storage.from("fotos").getPublicUrl(fileName);
    return data.publicUrl;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest) {
  // Solo superadmin (dic 2026): crea locales; la página pública /agregarlocal ahora usa el formulario del Marketplace.
  const noAuth = soloSuperadmin(request);
  if (noAuth) return noAuth;
  try {
    const { name, categories, logo } = await request.json();

    if (!name?.trim() || !categories?.length) {
      return NextResponse.json({ error: "Datos incompletos" }, { status: 400 });
    }

    // Generate unique slug
    let slug = slugify(name);
    const existing = await prisma.restaurant.findUnique({ where: { slug } });
    if (existing) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;

    // Upload logo to Supabase if it's a base64 data URL
    let logoUrl: string | null = logo || null;
    if (logoUrl && logoUrl.startsWith("data:")) {
      try {
        const matches = logoUrl.match(/^data:image\/(\w+);base64,(.+)$/);
        if (matches) {
          const buffer = Buffer.from(matches[2], "base64");
          const optimized = await sharp(buffer).resize(256, 256, { fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
          const fileName = `logos/${slug}-${Date.now()}.webp`;
          const { error } = await supabase.storage.from("fotos").upload(fileName, optimized, { contentType: "image/webp", upsert: true });
          if (!error) {
            const { data } = supabase.storage.from("fotos").getPublicUrl(fileName);
            logoUrl = data.publicUrl;
          }
        }
      } catch {}
    }

    // Create restaurant with QR token
    const qrToken = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
    const restaurant = await prisma.restaurant.create({
      data: {
        name: name.trim(),
        slug,
        logoUrl,
        cartaTheme: "PREMIUM",
        defaultView: "lista",
        isActive: true,
        qrToken,
        qrActivatedAt: new Date(),
        plan: "PREMIUM",                 // arranca en PREMIUM para la demo en vivo; el admin lo baja a FREE al entregar al duenio
        subscriptionStatus: "NONE",
        waiterPanelActive: true,         // campanita de garzon activa por default — el dueño la apaga si no la quiere
      },
    });

    // Create categories, dishes, and modifiers
    let totalDishes = 0;
    const createdDishes: { id: string; name: string; description: string | null; externalPhoto: string | null }[] = [];
    for (let i = 0; i < categories.length; i++) {
      const cat = categories[i];
      if (!cat.dishes?.length) continue;

      const category = await prisma.category.create({
        data: {
          restaurantId: restaurant.id,
          name: cat.name,
          position: i,
          dishType: cat.type || detectDishType(cat.name),
          isActive: true,
        },
      });

      // Las bebidas (drinks) no se marcan con dishDiet — el sello vegano/vegetariano no aplica a bebestibles, café o té
      const isDrinkCat = (category.dishType === "drink") || /caf[eé]|t[eé]\b|infusi[oó]n|bebida|bebestible|jugo|trago/i.test(cat.name);
      for (let j = 0; j < cat.dishes.length; j++) {
        const dish = cat.dishes[j];
        if (!dish.name?.trim()) continue;

        // Auto-detección de flags (picante / nuts / sin X) desde nombre + descripción
        const detected = detectDishFlags({ name: dish.name, description: dish.description, ingredients: dish.ingredients });

        const created = await prisma.dish.create({
          data: {
            restaurantId: restaurant.id,
            categoryId: category.id,
            name: dish.name.trim(),
            description: dish.description || null,
            price: Number(dish.price) || 0,
            photos: [], // photos added after re-upload
            position: j,
            dishDiet: isDrinkCat ? "OMNIVORE" : (dish.diet || "OMNIVORE"),
            // Para bebidas no aplican los sellos de gluten/lactosa/soya/nuts (sería ruido)
            isSpicy: dish.isSpicy || detected.isSpicy,
            containsNuts: isDrinkCat ? false : detected.containsNuts,
            isGlutenFree: isDrinkCat ? false : detected.isGlutenFree,
            isLactoseFree: isDrinkCat ? false : detected.isLactoseFree,
            isSoyFree: isDrinkCat ? false : detected.isSoyFree,
            isPhotoReferential: dish._unsplash || false,
            isActive: true,
            txDishType: [],
            txCuisine: [],
            txMealSlot: [],
            txIngredient: [],
            txEstilo: [],
          },
        });

        // Create modifiers if present
        if (dish.modifiers?.length > 0) {
          for (let m = 0; m < dish.modifiers.length; m++) {
            const mod = dish.modifiers[m];
            const validOptions = (mod.options || []).filter((opt: any) => opt.name?.trim());
            if (!mod.name || !validOptions.length) continue;

            const template = await prisma.modifierTemplate.create({
              data: {
                restaurantId: restaurant.id,
                name: mod.name,
                dishes: { connect: [{ id: created.id }] },
              },
            });

            await prisma.modifierTemplateGroup.create({
              data: {
                templateId: template.id,
                name: mod.name,
                required: mod.required || false,
                maxSelect: 1,
                position: m,
                options: {
                  create: validOptions.map((opt: any, k: number) => ({
                    name: opt.name.trim(),
                    priceAdjustment: Number(opt.price) || 0,
                    position: k,
                  })),
                },
              },
            });
          }
        }

        createdDishes.push({ id: created.id, name: created.name, description: created.description, externalPhoto: dish.photo || null });
        totalDishes++;
      }
    }

    // Re-upload external photos to Supabase in parallel batches
    const dishesWithPhotos = createdDishes.filter(d => d.externalPhoto);
    if (dishesWithPhotos.length > 0) {
      const BATCH = 10;
      for (let i = 0; i < dishesWithPhotos.length; i += BATCH) {
        const batch = dishesWithPhotos.slice(i, i + BATCH);
        const results = await Promise.allSettled(batch.map(async (dish) => {
          const dishSlug = slugify(dish.name);
          const supabaseUrl = await reuploadPhoto(dish.externalPhoto!, restaurant.id, dishSlug);
          // Use Supabase URL if re-upload worked, otherwise keep original external URL
          const finalUrl = supabaseUrl || dish.externalPhoto!;
          await prisma.dish.update({ where: { id: dish.id }, data: { photos: [finalUrl] } });
          return { dishId: dish.id, ok: !!supabaseUrl };
        }));
      }
    }

    // Translate all dishes with descriptions in background
    const dishesWithDesc = createdDishes.filter(d => d.description);
    if (dishesWithDesc.length > 0) {
      import("@/lib/ai/translateContent").then(({ translateDish }) => {
        (async () => {
          for (let i = 0; i < dishesWithDesc.length; i += 3) {
            const batch = dishesWithDesc.slice(i, i + 3);
            await Promise.all(batch.map(d => translateDish(d.id).catch(e => console.error("[translate dish]", e))));
          }
        })();
      }).catch(() => {});
    }

    // Sync new restaurant's dishes to Meilisearch (fire-and-forget)
    import('@/lib/meilisearch').then(({ syncRestaurantToMeilisearch }) => {
      syncRestaurantToMeilisearch(restaurant.id).catch(() => {})
    }).catch(() => {})

    // Limpiar ISR cache para que la página del nuevo local esté disponible de inmediato
    revalidatePath(`/${slug}`);

    return NextResponse.json({
      ok: true,
      dishIds: createdDishes.map(d => d.id),
      restaurant: {
        id: restaurant.id,
        name: restaurant.name,
        slug: restaurant.slug,
      },
      totalCategories: categories.filter((c: any) => c.dishes?.length > 0).length,
      totalDishes,
      url: `https://quierocomer.com/qr/${restaurant.slug}`,
    });
  } catch (e: any) {
    console.error("[agregarlocal confirm]", e);
    return NextResponse.json({ error: e.message || "Error al crear el local" }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { conRepetibles } from '@/lib/modificadores/repetibles'
import { prisma } from '@/lib/prisma'
import { preciosEnCanal } from '@/lib/carta/canales'
import { puedeVerLocal } from "@/lib/ecommerce/panelAuth";

export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get('restaurantId')
  if (!restaurantId) {
    return NextResponse.json({ error: 'restaurantId required' }, { status: 400 })
  }
  if (!(await puedeVerLocal(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const categories = await prisma.category.findMany({
    where: { restaurantId, isActive: true },
    orderBy: { position: 'asc' },
    select: { id: true, name: true, position: true },
  })

  const dishes = await prisma.dish.findMany({
    where: {
      restaurantId,
      isActive: true,
      deletedAt: null,
    },
    orderBy: { position: 'asc' },
    select: {
      id: true,
      categoryId: true,
      name: true,
      description: true,
      price: true,
      discountPrice: true,
      photos: true,
      position: true,
      modifierTemplates: {
        select: {
          id: true,
          name: true,
          groups: {
            orderBy: { position: 'asc' },
            select: {
              id: true,
              name: true,
              required: true,
              minSelect: true,
              maxSelect: true,
              options: {
                where: { isHidden: false },
                orderBy: { position: 'asc' },
                select: {
                  id: true,
                  name: true,
                  priceAdjustment: true,
                  isDefault: true,
                },
              },
            },
          },
        },
      },
    },
  })

  // Filter dishes to only include those in active categories
  const activeCatIds = new Set(categories.map(c => c.id))
  // Precio propio del POS (Mi carta › Tabla de precios, ProductoCanal canal «pos»). Sin filas → Map vacío → igual que siempre.
  // Con precio de canal, la oferta (discountPrice, precio fijo) solo vale si es menor: el cliente cobra discount_price ?? price.
  const preciosPos = await preciosEnCanal(restaurantId, 'pos')
  // Preguntas donde se puede repetir la misma opción (columna que se crea sola; si no existe, ninguna).
  await conRepetibles(dishes.flatMap(d => d.modifierTemplates.flatMap(t => t.groups)))
  const filteredDishes = dishes
    .filter(d => activeCatIds.has(d.categoryId))
    .map(d => {
      const pc = preciosPos.get(d.id)
      if (pc == null) return d
      return { ...d, price: pc, discountPrice: d.discountPrice != null && d.discountPrice > 0 && d.discountPrice < pc ? d.discountPrice : null }
    })

  return NextResponse.json({ categories, dishes: filteredDishes })
}

import { NextRequest, NextResponse } from "next/server";
import { leerCombos } from "@/lib/bodega/combos";
import { prisma } from "@/lib/prisma";
import { bodegaDelLocal, errorRecetas } from "@/lib/bodega/recetasApi";
import { leerDescuentoAuto } from "@/lib/bodega/descuentoConfig";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 004 · Inventario › Recetas (v54/v55). Todo lo que necesita la pantalla en una lectura:
// platos de la carta, sus recetas, las preparaciones y los insumos de la bodega.
// Los costos y márgenes se calculan con src/lib/bodega/recetas.ts (en la pantalla).
// Sin la migración 07 responde 409 { error: "falta-migracion" }.

/** GET /api/panel/bodega/recetas?restaurantId=X */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  const g = await bodegaDelLocal(req, restaurantId);
  if ("res" in g) return g.res;
  const { bodegaId } = g;

  try {
    const [recetas, preparaciones] = await Promise.all([
      prisma.receta.findMany({
        where: { dish: { restaurantId } },
        select: {
          dishId: true, modo: true, insumoId: true, costoEstimado: true,
          lineas: { orderBy: { posicion: "asc" }, select: { insumoId: true, cantidad: true, unidad: true, tipo: true } },
          modificadores: { select: { optionId: true, insumoId: true, cantidad: true, unidad: true } },
        },
      }),
      prisma.preparacion.findMany({
        where: { bodegaId },
        select: {
          id: true, insumoId: true, rinde: true,
          lineas: { orderBy: { posicion: "asc" }, select: { insumoId: true, cantidad: true, unidad: true, tipo: true } },
        },
      }),
    ]);

    const [dishes, insumos] = await Promise.all([
      prisma.dish.findMany({
        where: { restaurantId, deletedAt: null },
        orderBy: [{ position: "asc" }, { name: "asc" }],
        select: {
          id: true, name: true, price: true, photos: true, position: true, isActive: true,
          category: { select: { id: true, name: true, position: true } },
          modifierTemplates: {
            select: {
              name: true,
              groups: { orderBy: { position: "asc" }, select: { name: true, options: { orderBy: { position: "asc" }, select: { id: true, name: true, priceAdjustment: true } } } },
            },
          },
        },
      }),
      prisma.insumo.findMany({
        where: { bodegaId },
        orderBy: { nombre: "asc" },
        select: {
          id: true, nombre: true, categoria: true, familia: true, unidadBase: true, activo: true,
          ultimoPrecio: true, rendimiento: true, precioConRendimiento: true, stockActual: true, fotoUrl: true,
          contenidoPorUnidad: true, unidadContenido: true,
        },
      }),
    ]);

    // Fecha del último precio: el lote más nuevo que vino de una compra.
    const ids = insumos.map((i) => i.id);
    const fechas = ids.length
      ? await prisma.insumoLote.groupBy({ by: ["insumoId"], where: { insumoId: { in: ids }, compraLineaId: { not: null } }, _max: { fecha: true } })
      : [];
    const fechaDe = new Map(fechas.map((f) => [f.insumoId, f._max.fecha]));

    const platos = dishes.map((d) => {
      const opciones: { id: string; nombre: string; precioExtra: number }[] = [];
      for (const t of d.modifierTemplates) for (const gr of t.groups) for (const o of gr.options) opciones.push({ id: o.id, nombre: `${gr.name || t.name} › ${o.name}`, precioExtra: o.priceAdjustment || 0 });
      return {
        id: d.id, nombre: d.name, precio: d.price, foto: d.photos?.[0] || null, activo: d.isActive,
        categoriaId: d.category?.id || "", categoria: d.category?.name || "Sin categoría", catPos: d.category?.position ?? 9999, pos: d.position,
        opciones,
      };
    }).sort((a, b) => a.catPos - b.catPos || a.pos - b.pos);

    return NextResponse.json({
      platos,
      recetas,
      // Combos: platos que componen cada combo (src/lib/bodega/combos.ts).
      combos: Object.fromEntries(await leerCombos(prisma, recetas.filter((r) => r.modo === "combo").map((r) => r.dishId))),
      preparaciones,
      insumos: insumos.map((i) => ({ ...i, fechaPrecio: fechaDe.get(i.id) ?? null })),
      // Descuento por venta (src/lib/bodega/descontarVenta.ts): POS, tienda online, Toteat y
      // Uber Eats descuentan solos al entrar a cocina, si la bodega tiene encendido el
      // interruptor de Configuración (Bodega.descuentoVentaAuto, apagado por defecto).
      descuentoActivo: (await leerDescuentoAuto(bodegaId)).activo,
    });
  } catch (e) {
    return errorRecetas(e, "panel/bodega/recetas GET", "No se pudieron cargar las recetas");
  }
}

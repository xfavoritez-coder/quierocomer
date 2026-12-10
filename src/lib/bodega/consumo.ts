// ═══════════════════════════════════════════════════════════
//  Inventario › Consumo según ventas (consumo TEÓRICO, dic 2026).
//
//  Lo que las ventas debieron gastar de cada insumo: ventas × recetas. Solo LEE (no toca
//  stock ni movimientos) y no depende del interruptor «Descontar automáticamente»: sirve
//  aunque todavía no se registren compras. Usa las mismas reglas que el descuento automático
//  (descontarVenta.ts): mismo ancla (PosOrder), misma lectura de ítems, mismo emparejamiento
//  de platos (id → código Toteat → nombre), envases solo fuera del local y modificadores.
//  Diferencia: las preparaciones se abren en sus ingredientes (tofu, salmón…), para mostrar
//  el consumo de lo que de verdad se compra.
// ═══════════════════════════════════════════════════════════
import { prisma } from "@/lib/prisma";
import { leerItems, norm, type ItemVenta } from "@/lib/bodega/descontarVenta";
import { aUnidadBase, crearCalculadora, type PrepCalc } from "@/lib/bodega/recetas";
import { leerCombos, type ParteCombo } from "@/lib/bodega/combos";

const ymdCL = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/** Monto de una línea (mismos campos que lee el reporte de ventas). */
function montoLinea(ln: Record<string, unknown>, qty: number): number {
  const n = (k: string) => Number(ln[k]);
  for (const k of ["amountAfterTax", "netPrice"]) if (n(k) > 0) return n(k);
  for (const k of ["unitPriceAfterTax", "unitTotal", "unit_price", "unitPrice", "price"]) if (n(k) > 0) return n(k) * qty;
  for (const k of ["amount", "total"]) if (n(k) > 0) return n(k);
  return 0;
}

export type InsumoInfo = { id: string; nombre: string; unidadBase: string; familia: string | null; stockActual: number; costo: number; sinPrecio: boolean; esPrep: boolean; contenidoPorUnidad: number | null; unidadContenido: string | null };
export type ConsumoInsumo = { cantidad: number; porDia: Map<string, number> };
export type Producto = { key: string; dishId: string | null; nombre: string; restaurantId: string | null; unidades: number; monto: number; conReceta: boolean; costo: number };

export type Consumo = {
  porInsumo: Map<string, ConsumoInsumo>;
  /** Insumo → plato → cantidad (para «Se usa en»). */
  usoPorPlato: Map<string, Map<string, number>>;
  productos: Map<string, Producto>;
  pedidos: number;
};

export type Contexto = Awaited<ReturnType<typeof cargarContexto>>;

/** Carga lo fijo de una bodega: locales, platos, recetas, preparaciones e insumos. */
export async function cargarContexto(bodegaId: string) {
  const locales = await prisma.restaurant.findMany({ where: { bodegaId, bodegaEnabled: true }, select: { id: true, name: true, slug: true } });
  const ids = locales.map((l) => l.id);
  const [dishes, recetas, insumos, preps] = await Promise.all([
    prisma.dish.findMany({ where: { restaurantId: { in: ids } }, select: { id: true, name: true, restaurantId: true, toteatProductId: true, deletedAt: true, isActive: true } }),
    prisma.receta.findMany({
      where: { dish: { restaurantId: { in: ids } } },
      select: {
        dishId: true, modo: true, insumoId: true, costoEstimado: true,
        lineas: { select: { tipo: true, cantidad: true, unidad: true, insumoId: true } },
        modificadores: { select: { optionId: true, cantidad: true, unidad: true, insumoId: true, option: { select: { name: true } } } },
      },
    }),
    prisma.insumo.findMany({ where: { bodegaId }, select: { id: true, nombre: true, unidadBase: true, familia: true, stockActual: true, activo: true, ultimoPrecio: true, rendimiento: true, precioConRendimiento: true, contenidoPorUnidad: true, unidadContenido: true } }),
    prisma.preparacion.findMany({ where: { bodegaId }, select: { id: true, insumoId: true, rinde: true, lineas: { select: { insumoId: true, cantidad: true, unidad: true, tipo: true } } } }),
  ]);
  const calc = crearCalculadora(insumos as any, preps as PrepCalc[]);
  const insumoInfo = new Map<string, InsumoInfo>(insumos.map((i) => {
    const c = calc.costoUnit(i.id);
    return [i.id, { id: i.id, nombre: i.nombre, unidadBase: i.unidadBase, familia: i.familia, stockActual: i.stockActual, costo: c.valor, sinPrecio: c.sinPrecio, esPrep: calc.esPreparacion(i.id), contenidoPorUnidad: i.contenidoPorUnidad, unidadContenido: i.unidadContenido }];
  }));

  const porId = new Map(dishes.map((d) => [d.id, d]));
  const porCodigo = new Map<string, typeof dishes[number]>();
  const porNombre = new Map<string, typeof dishes[number][]>();
  for (const d of dishes) {
    if (d.toteatProductId && !porCodigo.has(d.toteatProductId) && !d.deletedAt) porCodigo.set(d.toteatProductId, d);
    const k = norm(d.name);
    porNombre.set(k, [...(porNombre.get(k) || []), d]);
  }
  const resolver = (it: ItemVenta) => {
    if (it.productId && porId.has(it.productId)) return porId.get(it.productId)!;
    if (it.code && porCodigo.has(it.code)) return porCodigo.get(it.code)!;
    const cands = (porNombre.get(norm(it.nombre)) || []).filter((d) => !it.menuRestaurantId || d.restaurantId === it.menuRestaurantId);
    return cands.find((d) => !d.deletedAt) || cands[0] || null;
  };
  // Combos: sus partes (platos) se descuentan con su propia receta.
  const comboIds = recetas.filter((r) => r.modo === "combo").map((r) => r.dishId);
  const partesDe = comboIds.length ? await leerCombos(prisma, comboIds) : new Map<string, ParteCombo[]>();
  return { bodegaId, locales, dishes, recetaDe: new Map(recetas.map((r) => [r.dishId, r])), partesDe, insumoInfo, prepDe: calc.prepDe, calc, resolver };
}

/** Abre una cantidad de un insumo en sus ingredientes si es una preparación (en cadena). */
function abrir(ctx: Contexto, insumoId: string, cantidad: number, sumar: (id: string, q: number) => void, prof = 0) {
  const p = ctx.prepDe.get(insumoId);
  if (!p || prof > 6 || !(p.rinde > 0)) { sumar(insumoId, cantidad); return; }
  const f = cantidad / p.rinde;
  for (const l of p.lineas) {
    const ins = ctx.insumoInfo.get(l.insumoId);
    if (!ins) continue;
    const q = aUnidadBase(l.cantidad, l.unidad, ins);
    if (q == null) continue;
    abrir(ctx, l.insumoId, q * f, sumar, prof + 1);
  }
}

/** Consumo teórico de las ventas entre `desde` y `hasta` (UTC). `local`: solo ese local (por el plato vendido). */
export async function consumoTeorico(ctx: Contexto, desde: Date, hasta: Date, local?: string | null): Promise<Consumo> {
  const ids = ctx.locales.map((l) => l.id);
  const out: Consumo = { porInsumo: new Map(), usoPorPlato: new Map(), productos: new Map(), pedidos: 0 };
  if (!ids.length) return out;
  const pedidos = await prisma.posOrder.findMany({
    where: { restaurantId: { in: ids }, posStatus: { not: "canceled" }, anuladaAt: null, provider: { not: "legacy" }, createdAt: { gte: desde, lte: hasta } },
    select: { externalId: true, saleType: true, items: true, createdAt: true, restaurantId: true },
  });
  for (const po of pedidos) {
    if ((po.externalId || "").startsWith("TEST-")) continue;
    const dia = ymdCL(po.createdAt);
    const conEnvases = !(po.saleType === "dine-in" || po.saleType === "dinein");
    const crudos = Array.isArray(po.items) ? (po.items as Record<string, unknown>[]) : [];
    const items = leerItems(po.items);
    let cuenta = false;
    items.forEach((it, idx) => {
      const d = ctx.resolver(it);
      if (local && (d ? d.restaurantId : po.restaurantId) !== local) return;
      cuenta = true;
      const r = d ? ctx.recetaDe.get(d.id) : undefined;
      const key = d ? d.id : "n:" + norm(it.nombre);
      const prod = out.productos.get(key) || { key, dishId: d?.id ?? null, nombre: d?.name || it.nombre || "Sin nombre", restaurantId: d?.restaurantId ?? po.restaurantId, unidades: 0, monto: 0, conReceta: !!r, costo: 0 };
      prod.unidades += it.qty;
      prod.monto += crudos[idx] ? montoLinea(crudos[idx], it.qty) : 0;
      out.productos.set(key, prod);
      if (!r || !d) return;
      if (r.modo === "no_descontar") { prod.costo += (r.costoEstimado || 0) * it.qty; return; }

      const sumar = (insumoId: string, q: number) => {
        if (!(Math.abs(q) > 1e-9)) return;
        const c = out.porInsumo.get(insumoId) || { cantidad: 0, porDia: new Map() };
        c.cantidad += q;
        c.porDia.set(dia, (c.porDia.get(dia) || 0) + q);
        out.porInsumo.set(insumoId, c);
        const up = out.usoPorPlato.get(insumoId) || new Map<string, number>();
        up.set(prod.nombre, (up.get(prod.nombre) || 0) + q);
        out.usoPorPlato.set(insumoId, up);
        prod.costo += q * (ctx.insumoInfo.get(insumoId)?.costo || 0);
      };
      const linea = (insumoId: string | null, cantidad: number, unidad: string) => {
        const ins = insumoId ? ctx.insumoInfo.get(insumoId) : undefined;
        if (!ins) return;
        const q = aUnidadBase(cantidad, unidad, ins);
        if (q != null) abrir(ctx, ins.id, q, sumar);
      };
      type R = NonNullable<typeof r>;
      const base = (rr: R, qty: number) => {
        if (rr.modo === "no_descontar") { prod.costo += (rr.costoEstimado || 0) * qty; return; }
        if (rr.modo === "tal_cual") {
          const ins = rr.insumoId ? ctx.insumoInfo.get(rr.insumoId) : undefined;
          if (ins) abrir(ctx, ins.id, qty, sumar);
          return;
        }
        if (rr.modo === "combo") return;
        for (const l of rr.lineas) {
          if (l.tipo === "envase" && !conEnvases) continue;
          linea(l.insumoId, l.cantidad * qty, l.unidad);
        }
      };
      if (r.modo === "combo") {
        for (const p of ctx.partesDe.get(d.id) || []) { const rp = ctx.recetaDe.get(p.dishId); if (rp) base(rp, it.qty * p.cantidad); }
      } else {
        if (r.modo === "tal_cual") { base(r, it.qty); return; }
        base(r, it.qty);
      }
      for (const m of r.modificadores) {
        const elegido = it.optionIds.includes(m.optionId) || (!!m.option?.name && it.optionNombres.includes(norm(m.option.name)));
        if (elegido) linea(m.insumoId, m.cantidad * it.qty, m.unidad);
      }
    });
    if (cuenta) out.pedidos++;
  }
  return out;
}

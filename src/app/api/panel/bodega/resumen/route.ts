import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bodegaDelLocal } from "@/lib/bodega/recetasApi";
import { cargarContexto, consumoTeorico, type Consumo } from "@/lib/bodega/consumo";
import { leerDescuentoAuto } from "@/lib/bodega/descuentoConfig";
import { chileDayRangeUtc } from "@/lib/driver/serialize";
import { IVA, META_MARGEN } from "@/lib/bodega/recetas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Inventario › Resumen (dic 2026). Solo lee. Consumo según ventas (ventas × recetas), recetas
// por completar, nivel de la bodega (si ya hay compras) y alertas.
// GET /api/panel/bodega/resumen?restaurantId=X&periodo=hoy|semana|mes[&local=<restaurantId>]

const DIA = 864e5;
const ymdCL = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
/** Inicio del día de Chile de `d`, en UTC. */
const inicioDiaCL = (d: Date) => chileDayRangeUtc(ymdCL(d)).start;
const r1 = (n: number) => Math.round(n * 1000) / 1000;

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const restaurantId = sp.get("restaurantId") || "";
  const g = await bodegaDelLocal(req, restaurantId);
  if ("res" in g) return g.res;
  const { bodegaId } = g;
  const periodo = (["hoy", "mes"].includes(sp.get("periodo") || "") ? sp.get("periodo") : "semana") as "hoy" | "semana" | "mes";

  try {
    const ctx = await cargarContexto(bodegaId);
    const local = ctx.locales.some((l) => l.id === sp.get("local")) ? sp.get("local") : null;

    // Ventanas: hoy (vs el mismo día de la semana pasada, hasta esta hora) · 7 días · 30 días (vs los anteriores).
    const ahora = new Date();
    const hoy0 = inicioDiaCL(ahora);
    const dias = periodo === "hoy" ? 1 : periodo === "semana" ? 7 : 30;
    const desde = new Date(hoy0.getTime() - (dias - 1) * DIA);
    const [antesDesde, antesHasta] = periodo === "hoy"
      ? [new Date(hoy0.getTime() - 7 * DIA), new Date(ahora.getTime() - 7 * DIA)]
      : [new Date(desde.getTime() - dias * DIA), new Date(desde.getTime() - 1)];
    const desde14 = new Date(hoy0.getTime() - 13 * DIA);

    const [act, ant, ult14, descuento, lotes, conteo, compras] = await Promise.all([
      consumoTeorico(ctx, desde, ahora, local),
      consumoTeorico(ctx, antesDesde, antesHasta, local),
      consumoTeorico(ctx, desde14, ahora, null),
      leerDescuentoAuto(bodegaId),
      prisma.insumoLote.findMany({ where: { insumo: { bodegaId } }, distinct: ["insumoId"], select: { insumoId: true } }),
      prisma.conteo.findFirst({ where: { restaurantId: { in: ctx.locales.map((l) => l.id) } }, orderBy: { fecha: "desc" }, select: { fecha: true } }),
      prisma.compraLinea.findMany({
        where: { insumoId: { not: null }, compra: { bodegaId } },
        orderBy: { compra: { fecha: "desc" } }, take: 1500,
        select: { insumoId: true, precioUnitario: true, compra: { select: { fecha: true, proveedorNombre: true, proveedor: { select: { nombre: true } } } } },
      }),
    ]);
    // Solo se lleva stock de lo que alguna vez entró (compra, ingreso o producción): lo demás no «se acaba».
    const conLote = new Set(lotes.map((l) => l.insumoId));
    const conStock = conLote.size > 0;

    // Precios de compra por insumo: el último y el anterior.
    const precios = new Map<string, { ultimo: number; anterior: number | null; fecha: string; proveedor: string | null }>();
    for (const c of compras) {
      const p = precios.get(c.insumoId!);
      if (!p) precios.set(c.insumoId!, { ultimo: c.precioUnitario, anterior: null, fecha: c.compra.fecha.toISOString(), proveedor: c.compra.proveedor?.nombre || c.compra.proveedorNombre || null });
      else if (p.anterior == null) p.anterior = c.precioUnitario;
    }

    const costoTotal = (c: Consumo) => [...c.porInsumo].reduce((s, [id, v]) => s + v.cantidad * (ctx.insumoInfo.get(id)?.costo || 0), 0);
    const consumo = costoTotal(act), consumoAntes = costoTotal(ant);

    // Ventas con y sin receta.
    const prods = [...act.productos.values()];
    const montoTot = prods.reduce((s, p) => s + p.monto, 0);
    const uniTot = prods.reduce((s, p) => s + p.unidades, 0);
    const conR = prods.filter((p) => p.conReceta);
    const montoCon = conR.reduce((s, p) => s + p.monto, 0);
    const cobertura = montoTot > 0 ? montoCon / montoTot : uniTot > 0 ? conR.reduce((s, p) => s + p.unidades, 0) / uniTot : null;
    const costoCon = conR.reduce((s, p) => s + p.costo, 0);
    const foodCost = montoCon > 0 ? costoCon / (montoCon / IVA) : null;
    const nombreLocal = new Map(ctx.locales.map((l) => [l.id, l.name]));
    const sinReceta = prods.filter((p) => !p.conReceta).sort((a, b) => b.monto - a.monto || b.unidades - a.unidades)
      .map((p) => ({ nombre: p.nombre, dishId: p.dishId, unidades: r1(p.unidades), monto: Math.round(p.monto), local: p.restaurantId ? nombreLocal.get(p.restaurantId) || null : null }));

    // Por insumo (solo ingredientes que se compran: las preparaciones ya vienen abiertas).
    const ids = new Set([...act.porInsumo.keys(), ...ant.porInsumo.keys(), ...[...ult14.porInsumo.keys()].filter((id) => conLote.has(id))]);
    const dias7 = Array.from({ length: 7 }, (_, i) => ymdCL(new Date(hoy0.getTime() - (6 - i) * DIA + 12 * 3600_000)));
    const insumos = [...ids].map((id) => {
      const info = ctx.insumoInfo.get(id)!;
      if (!info) return null;
      const a = act.porInsumo.get(id)?.cantidad || 0, b = ant.porInsumo.get(id)?.cantidad || 0;
      const u14 = ult14.porInsumo.get(id);
      const diario = (u14?.cantidad || 0) / 14;
      const usos = [...(act.usoPorPlato.get(id) || new Map<string, number>())].sort((x, y) => y[1] - x[1]);
      const totUso = usos.reduce((s, [, q]) => s + q, 0) || 1;
      return {
        id, nombre: info.nombre, unidad: info.unidadBase, familia: info.familia,
        cantidad: r1(a), antes: r1(b), costoUnit: info.costo, costo: Math.round(a * info.costo), sinPrecio: info.sinPrecio,
        porDia: dias7.map((d) => ({ d, q: r1(u14?.porDia.get(d) || 0) })),
        platos: usos.slice(0, 6).map(([n, q]) => ({ nombre: n, pct: Math.round((q / totUso) * 100) })),
        diario: r1(diario), stock: r1(info.stockActual), valor: Math.round(Math.max(0, info.stockActual) * info.costo),
        dias: conLote.has(id) && diario > 0 ? Math.round((Math.max(0, info.stockActual) / diario) * 10) / 10 : null,
        precio: precios.get(id) || null,
      };
    }).filter(Boolean).sort((x, y) => y!.costo - x!.costo || y!.cantidad - x!.cantidad) as NonNullable<ReturnType<() => any>>[];

    // Alertas (lo más urgente primero).
    type Alerta = { tono: "dn" | "warn" | "mute"; tipo: string; titulo: string; texto: string; href?: string; accion?: string; insumoId?: string };
    const alertas: Alerta[] = [];
    if (!descuento.activo) alertas.push({ tono: "warn", tipo: "descuento", titulo: "Las ventas aún no descuentan de la bodega", texto: "Actívalo en Configuración para que cada venta reste sus insumos.", href: "/panel/bodega/configuracion#descuento-venta", accion: "Activar" });
    if (!conStock) alertas.push({ tono: "warn", tipo: "compras", titulo: "Aún no registras compras", texto: "Sin compras no hay stock: el consumo se calcula igual, pero no sabes cuánto queda.", href: "/panel/bodega/compras/nueva", accion: "Registrar" });
    if (conStock) {
      for (const it of insumos.filter((x: any) => x.dias != null && x.dias < 3 && x.diario > 0).sort((x: any, y: any) => x.dias - y.dias).slice(0, 4)) {
        alertas.push({ tono: it.dias < 1.5 ? "dn" : "warn", tipo: "acaba", insumoId: it.id, titulo: it.dias < 1 ? `${it.nombre}: se acaba hoy` : `${it.nombre}: alcanza para ${Math.floor(it.dias)} ${Math.floor(it.dias) === 1 ? "día" : "días"}`, texto: `Quedan ${fmtQ(it.stock)} ${u(it.unidad)} y se usan ${fmtQ(it.diario)} ${u(it.unidad)} al día`, href: "/panel/bodega/por-comprar", accion: "Pedir" });
      }
    }
    for (const [id, p] of precios) {
      if (p.anterior && p.anterior > 0 && p.ultimo / p.anterior >= 1.08 && Date.now() - new Date(p.fecha).getTime() < 30 * DIA) {
        const info = ctx.insumoInfo.get(id);
        if (!info) continue;
        alertas.push({ tono: "warn", tipo: "precio", insumoId: id, titulo: `${info.nombre} subió ${Math.round((p.ultimo / p.anterior - 1) * 100)}%`, texto: `${p.proveedor ? p.proveedor + ": " : ""}${fmtP(p.anterior)} → ${fmtP(p.ultimo)} el ${u(info.unidadBase)} (neto). Revisa el margen de los platos que lo usan.` });
      }
    }
    if (periodo !== "hoy" && consumo > 0) {
      for (const it of insumos.filter((x: any) => x.antes > 0 && x.costo >= consumo * 0.03 && x.cantidad / x.antes >= 1.3).slice(0, 2)) {
        alertas.push({ tono: "warn", tipo: "sube", insumoId: it.id, titulo: `Se está usando ${Math.round((it.cantidad / it.antes - 1) * 100)}% más ${it.nombre.toLowerCase()}`, texto: it.platos[0] ? `Lo empuja sobre todo ${it.platos[0].nombre}` : "Comparado con el período anterior" });
      }
    }
    if (sinReceta.length && cobertura != null && cobertura < 0.95) {
      alertas.push({ tono: cobertura < 0.6 ? "dn" : "warn", tipo: "receta", titulo: `${sinReceta.length} ${sinReceta.length === 1 ? "producto se vende" : "productos se venden"} sin receta`, texto: `Son el ${Math.round((1 - cobertura) * 100)}% de lo vendido: esas ventas no cuentan en el consumo ni en el costo.`, href: "/panel/bodega/recetas", accion: "Completar" });
    }
    const sinPrecio = insumos.filter((x: any) => x.sinPrecio && x.cantidad > 0);
    if (sinPrecio.length) alertas.push({ tono: "mute", tipo: "precio-falta", titulo: `${sinPrecio.length} ${sinPrecio.length === 1 ? "insumo usado no tiene" : "insumos usados no tienen"} precio`, texto: sinPrecio.slice(0, 3).map((x: any) => x.nombre).join(", ") + (sinPrecio.length > 3 ? "…" : "") + ": el costo queda corto.", href: "/panel/bodega", accion: "Revisar" });
    if (conStock) {
      const d = conteo ? Math.floor((Date.now() - conteo.fecha.getTime()) / DIA) : null;
      if (d == null || d > 7) alertas.push({ tono: "mute", tipo: "conteo", titulo: d == null ? "Aún no haces un conteo" : `Último conteo hace ${d} días`, texto: "Un conteo semanal de los insumos más caros muestra cuánto se pierde.", href: "/panel/bodega/conteo", accion: "Contar" });
    }
    const orden = { dn: 0, warn: 1, mute: 2 };
    alertas.sort((a, b) => orden[a.tono] - orden[b.tono]);

    // Valor de lo que hay en bodega CON IVA, igual que la pantalla Bodega (lotes FIFO de insumos activos). Para «Todas».
    const lotesVal = await prisma.insumoLote.findMany({ where: { cantidadRestante: { gt: 0 }, insumo: { bodegaId, activo: true } }, select: { cantidadRestante: true, precioUnitario: true } });
    const valorBodega = lotesVal.reduce((t, l) => t + l.cantidadRestante * l.precioUnitario, 0);
    return NextResponse.json({
      bodegaId, periodo, local, locales: ctx.locales.map((l) => ({ id: l.id, nombre: l.name })),
      descuentoAuto: descuento.activo, conStock, ultimoConteo: conteo?.fecha ?? null,
      kpis: { valorBodega: Math.round(valorBodega), consumo: Math.round(consumo), consumoAntes: Math.round(consumoAntes), ventas: Math.round(montoTot), ventasConReceta: Math.round(montoCon), cobertura, foodCost, metaFoodCost: (100 - META_MARGEN) / 100, pedidos: act.pedidos },
      insumos, sinReceta, alertas,
      sinCompras: [...new Set([...act.porInsumo.keys(), ...ult14.porInsumo.keys()])].filter((id) => !conLote.has(id) && !ctx.insumoInfo.get(id)?.esPrep).length,
    });
  } catch (e) {
    console.error("[bodega/resumen]", e);
    return NextResponse.json({ error: "No se pudo calcular el resumen" }, { status: 500 });
  }
}

const U: Record<string, string> = { KG: "kg", GR: "g", LT: "L", ML: "ml", UN: "un", DOCENA: "doc", PAQUETE: "paq", CAJA: "caja", BANDEJA: "bandeja", ATADO: "atado" };
const u = (x: string) => U[x] || x.toLowerCase();
const fmtQ = (n: number) => (Math.round(n * 10) / 10).toLocaleString("es-CL");
const fmtP = (n: number) => "$" + Math.round(n).toLocaleString("es-CL");

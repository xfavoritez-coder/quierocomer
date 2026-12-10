import { NextRequest, NextResponse } from "next/server";
import { prisma, runInTx } from "@/lib/prisma";
import { asegurarTablaCombos, guardarCombo, type ParteCombo } from "@/lib/bodega/combos";
import { ErrorRecetas, UNIDADES_OK, bodegaDelLocal, errorRecetas, leerLineas } from "@/lib/bodega/recetasApi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODOS = ["receta", "tal_cual", "no_descontar", "combo"];

/**
 * PUT /api/panel/bodega/recetas/[dishId]
 * Body: { restaurantId, modo, insumoId?, costoEstimado?, lineas: [{insumoId,cantidad,unidad,tipo}],
 *         modificadores: [{optionId,insumoId,cantidad,unidad}], platos?: [{dishId,cantidad}] (modo «combo») }
 * Guarda cómo descuenta el plato. Las líneas se guardan siempre (aunque el modo sea otro)
 * para no perderlas al cambiar de modo. «Con receta» sin nada = vuelve a «Sin receta».
 */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ dishId: string }> }) {
  const { dishId } = await params;
  const body = await req.json().catch(() => null);
  const restaurantId = (body?.restaurantId || "").toString();
  const g = await bodegaDelLocal(req, restaurantId);
  if ("res" in g) return g.res;
  const { bodegaId } = g;

  const dish = await prisma.dish.findUnique({ where: { id: dishId }, select: { restaurantId: true, deletedAt: true } });
  if (!dish || dish.restaurantId !== restaurantId || dish.deletedAt) return NextResponse.json({ error: "Plato no encontrado" }, { status: 404 });

  const modo = MODOS.includes(body?.modo) ? (body.modo as string) : "receta";
  const lineas = leerLineas(body?.lineas);
  const insumoTalCual = typeof body?.insumoId === "string" && body.insumoId ? body.insumoId : null;
  const ce = body?.costoEstimado === null || body?.costoEstimado === undefined || body?.costoEstimado === "" ? null : Number(body.costoEstimado);
  const costoEstimado = ce != null && Number.isFinite(ce) && ce >= 0 ? ce : null;
  const mods: { optionId: string; insumoId: string; cantidad: number; unidad: string }[] = [];
  const vistos = new Set<string>();
  for (const m of Array.isArray(body?.modificadores) ? body.modificadores.slice(0, 100) : []) {
    const cantidad = Number(m?.cantidad);
    if (typeof m?.optionId !== "string" || typeof m?.insumoId !== "string" || !UNIDADES_OK.includes(m?.unidad) || !Number.isFinite(cantidad) || cantidad === 0) continue;
    const k = m.optionId + ":" + m.insumoId;
    if (vistos.has(k)) continue;
    vistos.add(k);
    mods.push({ optionId: m.optionId, insumoId: m.insumoId, cantidad, unidad: m.unidad });
  }
  if (modo === "tal_cual" && !insumoTalCual) return NextResponse.json({ error: "Elige qué insumo es" }, { status: 400 });

  // Combo: los platos que lo componen (de esta carta, que no sean el mismo combo ni otro combo).
  const partes: ParteCombo[] = [];
  if (modo === "combo") {
    const vistosP = new Set<string>();
    for (const p of Array.isArray(body?.platos) ? body.platos.slice(0, 30) : []) {
      const cantidad = Number(p?.cantidad);
      if (typeof p?.dishId !== "string" || p.dishId === dishId || vistosP.has(p.dishId) || !Number.isFinite(cantidad) || cantidad <= 0) continue;
      vistosP.add(p.dishId);
      partes.push({ dishId: p.dishId, cantidad });
    }
    if (!partes.length) return NextResponse.json({ error: "Elige los platos que trae el combo" }, { status: 400 });
    const ok = await prisma.dish.findMany({ where: { id: { in: partes.map((p) => p.dishId) }, restaurantId, deletedAt: null }, select: { id: true, receta: { select: { modo: true } } } });
    if (ok.length !== partes.length) return NextResponse.json({ error: "Un plato no es de tu carta" }, { status: 400 });
    if (ok.some((d) => d.receta?.modo === "combo")) return NextResponse.json({ error: "Un combo no puede llevar otro combo" }, { status: 400 });
  }
  const previo = await prisma.receta.findUnique({ where: { dishId }, select: { modo: true } });
  if (modo === "combo" || previo?.modo === "combo") await asegurarTablaCombos();

  // Todos los insumos tienen que ser de la bodega del local.
  const usados = Array.from(new Set([...lineas.map((l) => l.insumoId), ...mods.map((m) => m.insumoId), ...(insumoTalCual ? [insumoTalCual] : [])]));
  if (usados.length) {
    const n = await prisma.insumo.count({ where: { id: { in: usados }, bodegaId } });
    if (n !== usados.length) return NextResponse.json({ error: "Un insumo no es de tu bodega" }, { status: 400 });
  }
  if (mods.length) {
    const opts = Array.from(new Set(mods.map((m) => m.optionId)));
    const n = await prisma.modifierTemplateOption.count({ where: { id: { in: opts }, group: { template: { restaurantId } } } });
    if (n !== opts.length) return NextResponse.json({ error: "Una opción no es de tu carta" }, { status: 400 });
  }

  try {
    const out = await runInTx(async (tx) => {
      const vacia = modo === "receta" && !lineas.length && !mods.length;
      if (vacia) {
        if (previo?.modo === "combo") await guardarCombo(tx, dishId, []);
        await tx.receta.deleteMany({ where: { dishId } });
        return null;
      }
      const data = { modo, insumoId: modo === "tal_cual" ? insumoTalCual : null, costoEstimado: modo === "no_descontar" ? costoEstimado : null };
      const r = await tx.receta.upsert({ where: { dishId }, create: { dishId, ...data }, update: data, select: { id: true } });
      if (modo === "combo" || previo?.modo === "combo") await guardarCombo(tx, dishId, modo === "combo" ? partes : []);
      await tx.recetaLinea.deleteMany({ where: { recetaId: r.id } });
      await tx.recetaModificador.deleteMany({ where: { recetaId: r.id } });
      if (lineas.length) await tx.recetaLinea.createMany({ data: lineas.map((l, i) => ({ recetaId: r.id, insumoId: l.insumoId, cantidad: l.cantidad, unidad: l.unidad as any, tipo: l.tipo, posicion: i })) });
      if (mods.length) await tx.recetaModificador.createMany({ data: mods.map((m) => ({ recetaId: r.id, optionId: m.optionId, insumoId: m.insumoId, cantidad: m.cantidad, unidad: m.unidad as any })) });
      return r.id;
    });
    return NextResponse.json({ ok: true, recetaId: out });
  } catch (e) {
    if (e instanceof ErrorRecetas) return NextResponse.json({ error: e.message }, { status: e.status });
    return errorRecetas(e, "panel/bodega/recetas PUT", "No se pudo guardar la receta");
  }
}

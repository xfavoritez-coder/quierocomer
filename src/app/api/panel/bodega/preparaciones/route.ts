import { NextRequest, NextResponse } from "next/server";
import { runInTx } from "@/lib/prisma";
import { bodegaDelLocal, errorRecetas } from "@/lib/bodega/recetasApi";
import { guardarPreparacion, leerPreparacion } from "@/lib/bodega/preparaciones";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/panel/bodega/preparaciones → { restaurantId, nombre, rinde, unidad, lineas } */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const g = await bodegaDelLocal(req, (body?.restaurantId || "").toString());
  if ("res" in g) return g.res;
  const d = leerPreparacion(body);
  if ("error" in d) return NextResponse.json({ error: d.error }, { status: 400 });
  try {
    const id = await runInTx((tx) => guardarPreparacion(tx, g.bodegaId, null, d));
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    return errorRecetas(e, "panel/bodega/preparaciones POST", "No se pudo crear la preparación");
  }
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSellerFromRequest } from "@/lib/ventas/session";
import { limpiarCmp, SETTING_COMPARADOR } from "@/lib/ventas/comparador";

/** PUT /api/ventas/comparador — un admin de Ventas guarda los precios de la competencia para todo el equipo. */
export async function PUT(req: NextRequest) {
  const seller = await getSellerFromRequest(req);
  if (!seller) return NextResponse.json({ error: "Sin sesión" }, { status: 401 });
  if (seller.role !== "ADMIN") return NextResponse.json({ error: "Solo un administrador puede guardar los precios" }, { status: 403 });
  const body = await req.json().catch(() => null);
  const cfg = limpiarCmp(body);
  const value = JSON.stringify(cfg);
  await prisma.platformSetting.upsert({ where: { key: SETTING_COMPARADOR }, update: { value }, create: { key: SETTING_COMPARADOR, value } });
  return NextResponse.json({ ok: true, config: cfg });
}

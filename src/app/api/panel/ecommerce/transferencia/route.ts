import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { limpiarDatosTransferencia } from "@/lib/ecommerce/transferencia";
import { revalidateEcommerceCache } from "@/lib/ecommerce/revalidate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Datos bancarios para pagar por transferencia en la tienda online (src/lib/ecommerce/transferencia.ts).
// Se guardan en ecommerceStoreConfig.datosTransferencia sin tocar el resto de la configuración.

const leer = (raw: unknown) => (raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {});

export async function GET(req: NextRequest) {
  const rid = (req.nextUrl.searchParams.get("restaurantId") || "").trim();
  if (!rid || !(await assertOwnership(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const r = await prisma.restaurant.findUnique({ where: { id: rid }, select: { ecommerceStoreConfig: true } });
  return NextResponse.json({ datos: limpiarDatosTransferencia(leer(r?.ecommerceStoreConfig).datosTransferencia) });
}

export async function PUT(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const rid = String(b?.restaurantId || "").trim();
  if (!rid || !(await assertOwnership(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const r = await prisma.restaurant.findUnique({ where: { id: rid }, select: { ecommerceStoreConfig: true } });
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  const datos = limpiarDatosTransferencia(b?.datos);
  await prisma.restaurant.update({ where: { id: rid }, data: { ecommerceStoreConfig: { ...leer(r.ecommerceStoreConfig), datosTransferencia: datos } as object } });
  revalidateEcommerceCache({ id: rid });
  return NextResponse.json({ ok: true, datos });
}

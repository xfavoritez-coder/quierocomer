import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { ensureOwnBodega } from "@/lib/bodega/provision";
import { leerDocumentoCompra } from "@/lib/bodega/leerDocumento";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/** Solo fotos subidas por /api/upload (almacenamiento propio), nunca una URL cualquiera. */
function fotoPropia(url: string): boolean {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
  return !!base && url.startsWith(`${base}/storage/v1/object/public/`);
}

/** POST /api/panel/bodega/compras/leer-foto { restaurantId, fotoUrl }
 *  Lee la foto del documento y PROPONE los datos (no guarda nada). */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const restaurantId = (body?.restaurantId || "").toString();
  const fotoUrl = (body?.fotoUrl || "").toString().trim();
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (req.cookies.get("panel_id")?.value === "demo") return NextResponse.json({ error: "En la demo no se leen fotos" }, { status: 403 });
  if (!fotoUrl || !fotoPropia(fotoUrl)) return NextResponse.json({ error: "Sube la foto primero" }, { status: 400 });

  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { bodegaEnabled: true } });
  if (!r?.bodegaEnabled) return NextResponse.json({ error: "Bodega no habilitada" }, { status: 404 });
  const bodegaId = await ensureOwnBodega(restaurantId);

  try {
    const doc = await leerDocumentoCompra(restaurantId, bodegaId, fotoUrl);
    const insumos = await prisma.insumo.findMany({ where: { bodegaId }, orderBy: { nombre: "asc" }, select: { id: true, nombre: true, unidadBase: true, ultimoPrecio: true } });
    return NextResponse.json({ doc, insumos });
  } catch (e) {
    console.error("[leer-foto]", (e as Error).message);
    const msg = (e as Error).message || "";
    return NextResponse.json({ error: /^(La |El PDF|No pudimos|No se pudo descargar)/.test(msg) ? msg : "No pudimos leer la foto. Completa los datos a mano." }, { status: 422 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { supabase } from "@/lib/supabase";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { PDF_MAX_BYTES, PDF_MAX_PAGINAS, bytesSonPdf, paginasPdf } from "@/lib/bodega/pdfCompra";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/** POST /api/panel/bodega/compras/subir-pdf (form: file, restaurantId)
 *  Sube el PDF de una factura/boleta/nota de compra (dic 2026). Aparte de /api/upload, que solo
 *  acepta fotos y las convierte a webp para toda la app. Devuelve { url } igual que /api/upload. */
export async function POST(req: NextRequest) {
  const fd = await req.formData().catch(() => null);
  const restaurantId = (fd?.get("restaurantId") || "").toString();
  const file = fd?.get("file") as File | null;
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (req.cookies.get("panel_id")?.value === "demo") return NextResponse.json({ error: "En la demo no se suben documentos" }, { status: 403 });
  if (!file || typeof file === "string") return NextResponse.json({ error: "Elige el PDF" }, { status: 400 });
  if (file.size > PDF_MAX_BYTES) return NextResponse.json({ error: "El PDF es muy grande (máximo 10 MB)" }, { status: 400 });

  const buf = Buffer.from(await file.arrayBuffer());
  if (!bytesSonPdf(buf)) return NextResponse.json({ error: "El archivo no es un PDF" }, { status: 400 });
  const n = await paginasPdf(buf);
  if (n != null && n > PDF_MAX_PAGINAS) return NextResponse.json({ error: `El PDF tiene ${n} páginas. Sube uno de hasta ${PDF_MAX_PAGINAS} páginas.` }, { status: 400 });

  const nombre = `compras/${restaurantId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.pdf`;
  const { error } = await supabase.storage.from("fotos").upload(nombre, buf, { contentType: "application/pdf", upsert: false });
  if (error) {
    console.error("[subir-pdf]", error.message);
    return NextResponse.json({ error: "No se pudo subir el PDF" }, { status: 500 });
  }
  const { data } = supabase.storage.from("fotos").getPublicUrl(nombre);
  return NextResponse.json({ url: data.publicUrl });
}

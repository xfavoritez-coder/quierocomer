import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { isSuperAdmin } from "@/lib/adminAuth";
import { parseClientesCsv } from "@/lib/ecommerce/importedCustomers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SOURCE = "import";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  if (isSuperAdmin(req)) return true;
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/** GET: cuántos contactos importados hay guardados para este local. */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const count = await prisma.importedCustomer.count({ where: { restaurantId } });
  return NextResponse.json({ count });
}

/**
 * POST: sube un CSV (cuerpo de texto). Autodetecta columnas (nombre, teléfono, dirección,
 * nº de pedidos, total, último/primer pedido, producto favorito), REEMPLAZA la lista previa
 * de este origen y la guarda como contactos (tabla ImportedCustomer). NO toca reportes de ventas.
 */
export async function POST(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const text = await req.text();
  if (!text || !text.trim()) return NextResponse.json({ error: "Archivo vacío" }, { status: 400 });
  if (text.length > 16_000_000) return NextResponse.json({ error: "Archivo demasiado grande (máx. ~16 MB)" }, { status: 413 });

  const { records, total, skipped, dupes, columns } = parseClientesCsv(text, restaurantId, SOURCE);
  if (!records.length) {
    return NextResponse.json({
      error: columns.telefono
        ? "No se encontró ningún teléfono o correo válido en el archivo."
        : "No pude identificar una columna de teléfono. Asegúrate de que el CSV tenga una columna con los teléfonos.",
      columns,
    }, { status: 422 });
  }

  await prisma.importedCustomer.deleteMany({ where: { restaurantId, source: SOURCE } });
  const CHUNK = 500;
  for (let i = 0; i < records.length; i += CHUNK) {
    await prisma.importedCustomer.createMany({ data: records.slice(i, i + CHUNK), skipDuplicates: true });
  }

  return NextResponse.json({
    ok: true,
    total,                 // filas de datos del archivo
    imported: records.length,
    skipped,               // sin teléfono/correo válidos
    duplicatesInFile: dupes,
    withDate: records.filter((r) => r.lastOrderAt).length,
    columns,
  });
}

/** DELETE: borra los contactos importados de este origen. */
export async function DELETE(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const del = await prisma.importedCustomer.deleteMany({ where: { restaurantId, source: SOURCE } });
  return NextResponse.json({ ok: true, deleted: del.count });
}

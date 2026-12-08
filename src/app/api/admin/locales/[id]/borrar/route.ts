import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth, isSuperAdmin } from "@/lib/adminAuth";
import { borrarLocalTx } from "@/lib/admin/borrarCuenta";

/**
 * DELETE /api/admin/locales/[id]/borrar
 * Borra un solo local con todos sus datos (platos, pedidos, clientes, etc.)
 * sin tocar la cuenta del dueño ni los demás locales.
 */
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { id } = await params;
  if (!id) return NextResponse.json({ error: "Falta id" }, { status: 400 });

  const r = await prisma.restaurant.findUnique({ where: { id }, select: { id: true, name: true, ownerId: true } });
  if (!r) return NextResponse.json({ error: "Local no encontrado" }, { status: 404 });

  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = replica`);
      await borrarLocalTx(tx as unknown as Parameters<typeof borrarLocalTx>[0], id);

      // Si el dueño se queda sin locales, borrar su cuenta también
      if (r.ownerId) {
        const otros = await tx.restaurant.count({ where: { ownerId: r.ownerId } });
        if (otros === 0) {
          await tx.$executeRawUnsafe(`DELETE FROM "PanelShortLink" WHERE "ownerId" = '${r.ownerId}'`);
          await tx.$executeRawUnsafe(`DELETE FROM "RestaurantOwner" WHERE "id" = '${r.ownerId}'`);
        }
      }
    }, { timeout: 30000 });

    return NextResponse.json({ ok: true, deleted: r.name });
  } catch (err: any) {
    console.error("[borrar local]", err);
    return NextResponse.json({ error: err?.message || "Error al borrar" }, { status: 500 });
  }
}

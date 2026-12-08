import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth, isSuperAdmin } from "@/lib/adminAuth";
import { borrarCuentaTx } from "@/lib/admin/borrarCuenta";

/**
 * DELETE /api/admin/lead/[id]/nuke
 * Elimina completamente un lead y su cuenta asociada (owner + restaurant + todos los hijos).
 *
 * Usa SET LOCAL session_replication_role = replica dentro de una transacción para
 * deshabilitar todos los checks FK durante el borrado — así no hay que mantener un
 * orden exacto de dependencias ni actualizar esto cuando el schema cambie.
 */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  // Seguridad: borra una cuenta completa. Antes no verificaba sesión; ahora solo superadmin.
  const authErr = checkAdminAuth(_req);
  if (authErr) return authErr;
  if (!isSuperAdmin(_req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const { id } = await params;
  if (!id) return NextResponse.json({ error: "missing id" }, { status: 400 });

  try {
    const lead = await prisma.lead.findUnique({
      where: { id },
      select: { convertedToOwnerId: true },
    });

    if (!lead) {
      return NextResponse.json({ error: "Lead no encontrado" }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      // Disable FK constraint checks for this transaction
      await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = replica`);

      if (lead.convertedToOwnerId) {
        const oid = lead.convertedToOwnerId;

        await borrarCuentaTx(tx as unknown as Parameters<typeof borrarCuentaTx>[0], oid);
      }

      await tx.$executeRawUnsafe(`DELETE FROM "WhatsAppMessage" WHERE "leadId" = '${id}'`);
      await tx.$executeRawUnsafe(`DELETE FROM "Lead" WHERE "id" = '${id}'`);
    }, { timeout: 30000 });

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("[nuke] error:", err);
    return NextResponse.json({ error: err?.message || "Error interno" }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth, isSuperAdmin } from "@/lib/adminAuth";
import { borrarCuentaTx } from "@/lib/admin/borrarCuenta";

/**
 * /api/admin/owners/[id]/borrar-cuenta — solo superadmin (botón «Borrar cliente» de /admin/clientes).
 * GET    → qué se va a borrar: { nombre, email, locales: string[] }
 * DELETE → borra la cuenta completa: sus locales con todos sus datos, el dueño y sus leads.
 *          Body: { confirmar: "<nombre o correo>" } para evitar borrados por error.
 */
async function guardia(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  return null;
}

async function cuenta(id: string) {
  return prisma.restaurantOwner.findUnique({ where: { id }, select: { id: true, name: true, email: true, restaurants: { select: { name: true } } } });
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardia(req); if (g) return g;
  const { id } = await params;
  const o = await cuenta(id);
  if (!o) return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
  return NextResponse.json({ nombre: o.name, email: o.email, locales: o.restaurants.map((r) => r.name) });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardia(req); if (g) return g;
  const { id } = await params;
  const o = await cuenta(id);
  if (!o) return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });
  const body = await req.json().catch(() => ({})) as { confirmar?: string };
  const conf = (body.confirmar || "").trim().toLowerCase();
  if (!conf || (conf !== (o.email || "").toLowerCase() && conf !== (o.name || "").trim().toLowerCase())) {
    return NextResponse.json({ error: "Escribe el correo del cliente para confirmar" }, { status: 400 });
  }
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL session_replication_role = replica`);
      const leads = await tx.lead.findMany({ where: { convertedToOwnerId: id }, select: { id: true } });
      await borrarCuentaTx(tx as unknown as Parameters<typeof borrarCuentaTx>[0], id);
      for (const l of leads) {
        await tx.$executeRaw`DELETE FROM "WhatsAppMessage" WHERE "leadId" = ${l.id}`;
        await tx.$executeRaw`DELETE FROM "Lead" WHERE "id" = ${l.id}`;
      }
    }, { timeout: 30000 });
    console.log(`[admin] Cuenta borrada: ${o.email} (${o.restaurants.length} locales)`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[borrar-cuenta]", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Error al borrar" }, { status: 500 });
  }
}

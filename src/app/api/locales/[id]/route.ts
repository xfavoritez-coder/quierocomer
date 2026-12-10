import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    // Endpoint público: allowlist de campos. NUNCA devolver email/password/telefono (credenciales y PII del dueño).
    const local = await prisma.local.findFirst({
      where: { OR: [{ id }, { slug: id }] },
      select: {
        id: true, slug: true, nombre: true, ciudad: true, categorias: true, descripcion: true,
        direccion: true, comuna: true, lat: true, lng: true, instagram: true, sitioWeb: true,
        horarios: true, logoUrl: true, portadaUrl: true, activo: true, vistas: true, linkPedido: true,
        createdAt: true, updatedAt: true,
        menuItems: { where: { isAvailable: true }, orderBy: { categoria: "asc" } },
      },
    });
    if (!local) return NextResponse.json({ error: "Local no encontrado" }, { status: 404 });
    return NextResponse.json(local);
  } catch (error) {
    console.error("[API /locales/[id]]", error);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}

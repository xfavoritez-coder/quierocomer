import { NextRequest, NextResponse } from "next/server";
import { getSellerFromRequest } from "@/lib/ventas/session";
import { borrarPlantilla, editarPlantilla, leerPlantilla, limpiarPlantilla, puedeEditar } from "@/lib/ventas/correos";

// Editar (PATCH) o quitar (DELETE, queda guardada como borrada) una plantilla de correo. Solo su autor o un admin.
async function permitida(req: NextRequest, id: string) {
  const seller = await getSellerFromRequest(req);
  if (!seller) return { error: NextResponse.json({ error: "No autorizado" }, { status: 401 }) };
  const p = await leerPlantilla(id);
  if (!p) return { error: NextResponse.json({ error: "No encontrada" }, { status: 404 }) };
  if (!puedeEditar(p, seller)) return { error: NextResponse.json({ error: "Solo quien la creó (o un administrador) puede cambiarla" }, { status: 403 }) };
  return { p };
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await permitida(req, id);
  if (r.error) return r.error;
  const d = limpiarPlantilla(await req.json().catch(() => null));
  if (!d) return NextResponse.json({ error: "Ponle nombre, asunto y mensaje" }, { status: 400 });
  await editarPlantilla(id, d);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await permitida(req, id);
  if (r.error) return r.error;
  await borrarPlantilla(id);
  return NextResponse.json({ ok: true });
}

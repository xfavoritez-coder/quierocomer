import { NextRequest, NextResponse } from "next/server";
import { getSellerFromRequest } from "@/lib/ventas/session";
import { crearPlantilla, limpiarPlantilla, listarPlantillas, puedeEditar } from "@/lib/ventas/correos";

// Plantillas de correo del CRM de ventas: listar (GET) y crear (POST).
export async function GET(req: NextRequest) {
  const seller = await getSellerFromRequest(req);
  if (!seller) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const plantillas = await listarPlantillas();
  return NextResponse.json({ plantillas: plantillas.map((p) => ({ ...p, editable: puedeEditar(p, seller) })) });
}

export async function POST(req: NextRequest) {
  const seller = await getSellerFromRequest(req);
  if (!seller) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const d = limpiarPlantilla(await req.json().catch(() => null));
  if (!d) return NextResponse.json({ error: "Ponle nombre, asunto y mensaje" }, { status: 400 });
  const p = await crearPlantilla(d, seller.id);
  return NextResponse.json({ plantilla: { ...p, editable: true } });
}

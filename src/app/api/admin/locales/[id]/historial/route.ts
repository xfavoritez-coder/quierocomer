import { NextRequest, NextResponse } from "next/server";
import { checkAdminAuth, isSuperAdmin } from "@/lib/adminAuth";
import { historialLocal } from "@/lib/avisosDueno";

/** GET /api/admin/locales/:id/historial — lo que ha hecho el dueño (registro, pruebas, pagos). Solo superadmin. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "Solo superadmin" }, { status: 403 });
  const { id } = await params;
  try { return NextResponse.json({ hitos: await historialLocal(id) }); }
  catch (e) { console.error("[historial]", e); return NextResponse.json({ error: "No se pudo cargar" }, { status: 500 }); }
}

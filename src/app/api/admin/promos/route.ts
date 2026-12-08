import { NextRequest, NextResponse } from "next/server";
import { checkAdminAuth, isSuperAdmin } from "@/lib/adminAuth";
import { todasLasPromos } from "@/lib/billing/promo";

/** GET /api/admin/promos — { [restaurantId]: { nombre, monto } } (solo superadmin; para marcarlos en /admin/clientes). */
export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  return NextResponse.json({ promos: await todasLasPromos() });
}

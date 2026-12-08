import { NextRequest, NextResponse } from "next/server";
import { isSuperAdmin } from "@/lib/adminAuth";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { pagoEnProceso } from "@/lib/billing/confirmarPlan";

export const dynamic = "force-dynamic";

/** GET ?restaurantId= → ¿hay un pago del plan que volvió de Flow y aún no se activa? (Mi suscripción lo consulta cada 30 s). */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!isSuperAdmin(req) && !(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  try { return NextResponse.json({ pago: await pagoEnProceso(restaurantId) }); }
  catch { return NextResponse.json({ pago: null }); }
}

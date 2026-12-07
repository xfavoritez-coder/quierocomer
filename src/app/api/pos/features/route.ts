import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { puedeVerLocal } from "@/lib/ecommerce/panelAuth";
import { parseCentroPedidosConfig, posFeatures, posRegisterOn } from "@/lib/ecommerce/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/pos/features?restaurantId= → { tables, cash, charges }
 *  Features del POS que el local puede tener apagadas aunque tenga el pilar POS.
 *  Default TODAS activas. Lectura liviana para gatear la UI del POS. */
export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get("restaurantId") || req.nextUrl.searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "restaurantId required" }, { status: 400 });
  if (!(await puedeVerLocal(req, id))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const r = await prisma.restaurant.findUnique({ where: { id }, select: { centroPedidosConfig: true } });
  const centro = parseCentroPedidosConfig(r?.centroPedidosConfig);
  return NextResponse.json({ ...posFeatures(centro), register: posRegisterOn(centro), sendToToteat: centro?.posSendToToteat === true, perClient: centro?.posPerClientEnabled === true });
}

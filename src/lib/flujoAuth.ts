import { NextRequest } from "next/server";
import { puedeVerLocal } from "@/lib/ecommerce/panelAuth";

/**
 * Auth para /api/flujo/*: acepta sesión de panel (puedeVerLocal)
 * O un query param ?key=SEED_SECRET para la página pública /flujo.
 */
export async function flujoAutorizado(req: NextRequest, restaurantId: string): Promise<boolean> {
  const key = req.nextUrl.searchParams.get("key");
  if (key && key === process.env.SEED_SECRET) return true;
  return puedeVerLocal(req, restaurantId);
}

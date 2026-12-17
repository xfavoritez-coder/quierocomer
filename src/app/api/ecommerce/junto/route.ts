import { NextRequest, NextResponse } from "next/server";
import { pedidosJuntoCon } from "@/lib/ecommerce/pedidosJuntos";

export const runtime = "nodejs";

/** GET /api/ecommerce/junto?restaurantId=…&productId=… → { ids } · «Suelen pedirlo con» en la ficha del producto.
 *  Público: solo devuelve ids de productos de la carta (nada de clientes). La tienda lo pide recién al abrir una ficha. */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  const productId = req.nextUrl.searchParams.get("productId") || "";
  const valido = (x: string) => /^[A-Za-z0-9_-]{6,64}$/.test(x);
  if (!valido(restaurantId) || !valido(productId)) return NextResponse.json({ ids: [] });
  const ids = await pedidosJuntoCon(restaurantId, productId).catch(() => [] as string[]);
  return NextResponse.json({ ids }, { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=600" } });
}

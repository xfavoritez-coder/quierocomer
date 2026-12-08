import { NextResponse } from "next/server";
import { getPricing } from "@/lib/pricing";

/** GET /api/precios — precios públicos de /admin/planes (id, precio y módulos incluidos), para el sitio y la calculadora. */
export async function GET() {
  const c = await getPricing();
  return NextResponse.json(
    { plans: c.plans.map((p) => ({ id: p.id, price: p.price, ...(p.modulos ? { modulos: p.modulos } : {}) })), addons: c.addons.map((a) => ({ id: a.id, price: a.price, ...(a.cobro ? { cobro: a.cobro } : {}), ...(a.unico ? { unico: a.unico } : {}) })) },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
  );
}

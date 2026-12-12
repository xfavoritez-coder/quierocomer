import { NextResponse } from "next/server";
import { getPricing } from "@/lib/pricing";

/** GET /api/precios — precios públicos de /admin/planes (id, precio y módulos incluidos), para el sitio y la calculadora. */
export async function GET() {
  const c = await getPricing();
  return NextResponse.json(
    {
      plans: c.plans.map((p) => ({ id: p.id, name: p.name, price: p.price, ...(p.modulos ? { modulos: p.modulos } : {}) })),
      addons: c.addons.map((a) => ({ id: a.id, name: a.name, price: a.price, features: a.features, ...(a.cobro ? { cobro: a.cobro } : {}), ...(a.unico ? { unico: a.unico } : {}) })),
      ...(c.multisucursal ? { multisucursal: c.multisucursal } : {}),
      ...(typeof c.multisucursalMinimo === "number" ? { multisucursalMinimo: c.multisucursalMinimo } : {}),
    },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
  );
}

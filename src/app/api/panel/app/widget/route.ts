// ═══════════════════════════════════════════════════════════
//  Administración del Widget nativo (Home Screen) de la app de un local.
//  GET  ?restaurantId=  → { config, dishes } (config actual + platos con descuento
//       para el selector manual de ofertas).
//  POST { restaurantId, config } → guarda la config en ecommerceConfig.widget.
//  La lee GET /api/widget/offers para armar los mensajes y elegir las ofertas.
// ═══════════════════════════════════════════════════════════
import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { prisma } from "@/lib/prisma";
import { isSuperAdmin } from "@/lib/adminAuth";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { getEcommerceStorefront } from "@/lib/ecommerce/storefront-data";
import { parseWidgetConfig } from "@/lib/ecommerce/config";
import { revalidateEcommerceCache } from "@/lib/ecommerce/revalidate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  if (isSuperAdmin(req)) return true;
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/** Platos con descuento vigente del local (para el selector manual de ofertas). */
async function discountedDishes(slug: string) {
  const data = await getEcommerceStorefront(slug, { fromApp: true });
  if (!data) return [];
  return data.products
    .filter(
      (p) =>
        typeof p.original_price === "number" &&
        p.original_price > p.price &&
        !p.is_sold_out &&
        !p.hidden &&
        !p.hide_from_ordering &&
        p.is_active !== false,
    )
    .map((p) => ({ p, pct: (p.original_price! - p.price) / p.original_price! }))
    .sort((a, b) => b.pct - a.pct)
    .map(({ p }) => ({
      id: p.id,
      name: p.name,
      price: Math.round(p.price),
      originalPrice: Math.round(p.original_price!),
      image: p.image_url || null,
      promoId: p.promo_id ?? null,
    }));
}

export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const r = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { slug: true, ecommerceConfig: true },
  });
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const config = parseWidgetConfig((r.ecommerceConfig as { widget?: unknown } | null)?.widget);
  const dishes = await discountedDishes(r.slug);
  return NextResponse.json({ config, dishes });
}

export async function POST(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req); // local demo: no persiste cambios reales
  if (bloqDemo) return bloqDemo;
  const body = await req.json().catch(() => null);
  const restaurantId = String(body?.restaurantId || "").trim();
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  // Normaliza/satura la config entrante (largos, franjas 0–24, ids válidos).
  const config = parseWidgetConfig(body?.config);

  const r = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { slug: true, ecommerceConfig: true },
  });
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  // Merge sobre el ecommerceConfig actual, sin pisar otras claves (credenciales, etc.).
  const current = (r.ecommerceConfig && typeof r.ecommerceConfig === "object" && !Array.isArray(r.ecommerceConfig)
    ? r.ecommerceConfig
    : {}) as Record<string, unknown>;
  const next = { ...current, widget: config };

  await prisma.restaurant.update({
    where: { id: restaurantId },
    data: { ecommerceConfig: next as object },
  });
  revalidateEcommerceCache({ id: restaurantId, slug: r.slug });

  return NextResponse.json({ ok: true, config });
}

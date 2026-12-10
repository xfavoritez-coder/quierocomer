import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { parseCoupons } from "@/lib/ecommerce/coupons";
import { loadBrandCoupons } from "@/lib/ecommerce/brandCoupons";
import { resolveBrandIds } from "@/lib/ecommerce/client-segmentation";
import { branchDisplayName } from "@/lib/ecommerce/recoveryCoupon";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) {
    return teamMemberCanAccess(panelId.slice(3), restaurantId);
  }
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/** Sucursales de la MISMA marca y el MISMO dueño (para compartir/sincronizar cupones). */
async function brandSiblingsSameOwner(restaurantId: string): Promise<{ id: string; name: string; ecommerceStoreConfig: unknown }[]> {
  const self = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  const brandIds = await resolveBrandIds(restaurantId);
  if (brandIds.length <= 1) {
    const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { id: true, name: true, ecommerceStoreConfig: true } });
    return r ? [r] : [];
  }
  return prisma.restaurant.findMany({
    where: { id: { in: brandIds }, ownerId: self?.ownerId ?? "__none__" },
    select: { id: true, name: true, ecommerceStoreConfig: true },
  });
}

/** GET → cupones (compartidos por marca) + platos del local (producto gratis) + usos de ESTA sucursal. */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId");
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const exists = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { id: true } });
  if (!exists) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const dishes = await prisma.dish.findMany({ where: { restaurantId, isActive: true, deletedAt: null }, orderBy: [{ category: { position: "asc" } }, { position: "asc" }], select: { id: true, name: true } });

  // Lista efectiva de la marca (compartida entre sucursales).
  const coupons = await loadBrandCoupons(restaurantId);
  // Conteo de usos POR ESTA sucursal (los límites son por sucursal).
  const usesRows = await prisma.ecommerceCouponUse.groupBy({ by: ["couponCode"], where: { restaurantId }, _count: { _all: true } });
  const uses: Record<string, number> = {};
  for (const row of usesRows) uses[row.couponCode] = row._count._all;

  // Info de marca para la UI (si se comparten entre varias sucursales).
  const siblings = await brandSiblingsSameOwner(restaurantId);
  const otras = siblings.filter((s) => s.id !== restaurantId).map((s) => branchDisplayName(s));
  const brand = otras.length > 0 ? { shared: true, branches: otras } : { shared: false, branches: [] };

  return NextResponse.json({ coupons, dishes, uses, brand });
}

/** PUT → guarda los cupones; se sincronizan a todas las sucursales de la marca (mismo dueño). */
export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const restaurantId = body?.restaurantId as string | undefined;
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const coupons = parseCoupons(body?.coupons);
  // Validar códigos únicos.
  const codes = coupons.map((c) => c.code);
  if (new Set(codes).size !== codes.length) return NextResponse.json({ error: "Hay códigos de cupón repetidos" }, { status: 400 });

  const siblings = await brandSiblingsSameOwner(restaurantId);
  const ids = siblings.length ? siblings.map((s) => s.id) : [restaurantId];
  await prisma.restaurant.updateMany({ where: { id: { in: ids } }, data: { ecommerceCoupons: coupons as unknown as object } });

  return NextResponse.json({ ok: true, coupons, syncedTo: ids.length });
}

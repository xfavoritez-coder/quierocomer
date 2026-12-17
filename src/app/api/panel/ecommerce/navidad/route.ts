import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { loadEcommerceStorefront, loadEcommerceBrand } from "@/lib/ecommerce/storefront-data";
import { leerNavidad, guardarNavidad } from "@/lib/ecommerce/navidad";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Tienda online › Navidad: qué productos entran en la página /navidad, la estrella, los
// días y si está encendida. En una marca con varias sucursales la configuración es UNA
// para toda la marca (src/lib/ecommerce/navidad.ts).

async function local(rid: string) {
  const r = await prisma.restaurant.findUnique({ where: { id: rid }, select: { id: true, slug: true, ecommerceStoreConfig: true } });
  if (!r) return null;
  const store = parseStoreConfig(r.ecommerceStoreConfig);
  return { id: r.id, slug: r.slug, brandSlug: store.brandSlug, customDomain: store.customDomain };
}

export async function GET(req: NextRequest) {
  const rid = (req.nextUrl.searchParams.get("restaurantId") || "").trim();
  if (!rid || !(await assertOwnership(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const r = await local(rid);
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  const config = await leerNavidad(r);
  const data = await loadEcommerceStorefront(r.slug).catch(() => null);
  const cats = new Map((data?.categories ?? []).map((c) => [c.id, c.name]));
  const vistos = new Set<string>();
  const productos = (data?.products ?? [])
    .filter((p) => !p.hidden && p.price > 0)
    .filter((p) => { const k = p.name.trim().toLowerCase(); if (vistos.has(k)) return false; vistos.add(k); return true; })
    .map((p) => ({ nombre: p.name, precio: p.price, foto: p.image_url, categoria: cats.get(p.category_id) ?? "", agotado: p.is_sold_out }));
  let url = r.customDomain ? `https://${r.customDomain}/navidad` : `/ecommerce/${r.slug}/navidad`;
  let sucursales = 1;
  let marca: string | null = null;
  if (r.brandSlug) {
    const b = await loadEcommerceBrand(r.brandSlug).catch(() => null);
    if (b) {
      sucursales = b.branches.length;
      marca = b.brandName;
      if (b.brandDomain) url = `https://${b.brandDomain}/navidad`;
    }
  }
  const pagoOnline = (data?.tenant.paymentMethods ?? []).some((m) => ["webpay", "flow", "mercadopago", "tuu"].includes(m));
  return NextResponse.json({ config, productos, url, sucursales, marca, pagoOnline, tiendaActiva: !!data });
}

export async function PUT(req: NextRequest) {
  const b = await req.json().catch(() => ({}));
  const rid = String(b?.restaurantId || "").trim();
  if (!rid || !(await assertOwnership(req, rid))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const r = await local(rid);
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  const config = await guardarNavidad(r, b?.config);
  return NextResponse.json({ ok: true, config });
}

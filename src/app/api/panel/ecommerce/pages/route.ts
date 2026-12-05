import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { revalidateEcommerceCache } from "@/lib/ecommerce/revalidate";
import { sesionPanel } from "@/lib/sesionServidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RESERVED_SLUGS = new Set(["checkout", "privacidad", "locales", "local", "tags", "producto"]);

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) return teamMemberCanAccess(panelId.slice(3), restaurantId);
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

function slugify(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
}

/** GET — listar todas las páginas del restaurante (publicadas y borradores) */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const pages = await prisma.ecommercePage.findMany({
    where: { restaurantId },
    orderBy: { position: "asc" },
  });
  return NextResponse.json(pages);
}

/** POST — crear nueva página */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const { restaurantId, title, pageType, externalUrl, content, seoTitle, seoDescription, ogImageUrl } = body || {};
  if (!restaurantId || !title?.trim()) return NextResponse.json({ error: "restaurantId y title requeridos" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  let slug = slugify(title.trim());
  if (!slug) slug = `pagina-${Date.now().toString(36)}`;
  if (RESERVED_SLUGS.has(slug)) slug = `${slug}-1`;

  // Asegurar unicidad
  const existing = await prisma.ecommercePage.findUnique({ where: { restaurantId_slug: { restaurantId, slug } } });
  if (existing) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;

  // Posición: al final
  const maxPos = await prisma.ecommercePage.findFirst({ where: { restaurantId }, orderBy: { position: "desc" }, select: { position: true } });

  const page = await prisma.ecommercePage.create({
    data: {
      restaurantId,
      slug,
      title: title.trim(),
      pageType: pageType === "external_link" ? "external_link" : "content",
      externalUrl: pageType === "external_link" && externalUrl ? externalUrl.trim() : null,
      content: Array.isArray(content) ? content : [],
      position: (maxPos?.position ?? -1) + 1,
      published: true,
      seoTitle: seoTitle?.trim() || null,
      seoDescription: seoDescription?.trim() || null,
      ogImageUrl: ogImageUrl?.trim() || null,
    },
  });

  revalidateEcommerceCache({ id: restaurantId });
  return NextResponse.json(page);
}

/** PUT — actualizar página existente */
export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const { id, title, slug, pageType, externalUrl, content, published, seoTitle, seoDescription, ogImageUrl } = body || {};
  if (!id) return NextResponse.json({ error: "id requerido" }, { status: 400 });

  const page = await prisma.ecommercePage.findUnique({ where: { id }, select: { restaurantId: true } });
  if (!page) return NextResponse.json({ error: "Página no encontrada" }, { status: 404 });
  if (!(await assertOwnership(req, page.restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const data: Record<string, unknown> = {};
  if (title !== undefined) data.title = title.trim();
  if (slug !== undefined) {
    const clean = slugify(slug);
    if (clean && !RESERVED_SLUGS.has(clean)) data.slug = clean;
  }
  if (pageType !== undefined) data.pageType = pageType === "external_link" ? "external_link" : "content";
  if (externalUrl !== undefined) data.externalUrl = externalUrl?.trim() || null;
  if (content !== undefined) data.content = Array.isArray(content) ? content : [];
  if (published !== undefined) data.published = !!published;
  if (seoTitle !== undefined) data.seoTitle = seoTitle?.trim() || null;
  if (seoDescription !== undefined) data.seoDescription = seoDescription?.trim() || null;
  if (ogImageUrl !== undefined) data.ogImageUrl = ogImageUrl?.trim() || null;

  const updated = await prisma.ecommercePage.update({ where: { id }, data });
  revalidateEcommerceCache({ id: page.restaurantId });
  return NextResponse.json(updated);
}

/** DELETE — eliminar página */
export async function DELETE(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const { id } = body || {};
  if (!id) return NextResponse.json({ error: "id requerido" }, { status: 400 });

  const page = await prisma.ecommercePage.findUnique({ where: { id }, select: { restaurantId: true } });
  if (!page) return NextResponse.json({ error: "Página no encontrada" }, { status: 404 });
  if (!(await assertOwnership(req, page.restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  await prisma.ecommercePage.delete({ where: { id } });
  revalidateEcommerceCache({ id: page.restaurantId });
  return NextResponse.json({ ok: true });
}

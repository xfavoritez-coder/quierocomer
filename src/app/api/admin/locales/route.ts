import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth } from "@/lib/adminAuth";
import { extractCommune } from "@/lib/communeUtils";
import { decryptEcommerceSecrets } from "@/lib/ecommerce/configSecrets";
import type { EcommerceConfig } from "@/lib/ecommerce/config";

export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  try {
    const restaurants = await prisma.restaurant.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        _count: { select: { dishes: true, categories: true, statEvents: true, sessions: true } },
      },
    });
    // Secretos cifrados en BD → se devuelven en claro al admin para edición.
    const out = restaurants.map((r) => ({ ...r, ecommerceConfig: decryptEcommerceSecrets(r.ecommerceConfig as EcommerceConfig | null) }));
    return NextResponse.json(out);
  } catch (error) {
    console.error("[Admin locales]", error);
    return NextResponse.json([], { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  try {
    const { name, slug, description, phone, address, logoUrl, bannerUrl, cartaTheme, ownerId } = await req.json();
    if (!name || !slug) return NextResponse.json({ error: "Nombre y slug requeridos" }, { status: 400 });

    const existing = await prisma.restaurant.findUnique({ where: { slug } });
    if (existing) return NextResponse.json({ error: "Slug ya existe" }, { status: 400 });

    const communeData = address ? extractCommune(address) : null
    const restaurant = await prisma.restaurant.create({
      data: {
        name, slug, description: description || null,
        phone: phone || null, address: address || null,
        logoUrl: logoUrl || null, bannerUrl: bannerUrl || null,
        cartaTheme: cartaTheme || "PREMIUM",
        qrActivatedAt: new Date(),
        qrToken: randomBytes(8).toString("base64url"),
        ownerId: ownerId || null,
        commune: communeData?.commune ?? null,
        communeSlug: communeData?.communeSlug ?? null,
      },
      select: { id: true, name: true, slug: true, createdAt: true },
    });
    // Limpiar ISR cache para que la página del nuevo local esté disponible de inmediato
    revalidatePath(`/${slug}`);
    return NextResponse.json(restaurant);
  } catch (error) {
    console.error("[Admin locales POST]", error);
    return NextResponse.json({ error: "Error al crear" }, { status: 500 });
  }
}

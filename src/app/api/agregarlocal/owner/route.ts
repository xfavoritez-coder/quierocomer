import { firmaLinkPanel } from "@/lib/sesion";
import { NextResponse, type NextRequest } from "next/server";
import { soloSuperadmin } from "@/lib/adminAuth";
import { claveAlAzar } from "@/lib/registro/pruebaLanding";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { sendAdminEmail } from "@/lib/email/sendAdminEmail";
import { activationWelcomeEmailHtml } from "@/app/api/preview-email/activation/route";

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";

/** Create owner for a freshly-added restaurant (herramienta interna /agregarlocal/interno).
 *  Solo superadmin (dic 2026): antes era pública y cualquiera podía crear dueños o colgar un local a un correo ajeno. */
export async function POST(request: NextRequest) {
  const noAuth = soloSuperadmin(request);
  if (noAuth) return noAuth;
  try {
    const { restaurantId, name, email, whatsapp, sendWelcome } = await request.json();

    if (!restaurantId || !name?.trim() || !email?.trim()) {
      return NextResponse.json({ error: "Nombre y correo requeridos" }, { status: 400 });
    }

    // Get restaurant for slug and friendly password
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { id: true, name: true, slug: true },
    });
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurante no encontrado" }, { status: 404 });
    }

    // Clave al azar (antes «nombredellocal2026»: fácil de adivinar). Igual se le pide cambiarla al entrar.
    const password = claveAlAzar();

    const passwordHash = await bcrypt.hash(password, 10);

    // Check if owner already exists with this email
    const existing = await prisma.restaurantOwner.findUnique({ where: { email: email.trim().toLowerCase() } });

    const whatsappClean = whatsapp ? String(whatsapp).trim() : null;

    let owner;
    if (existing) {
      // Link restaurant to existing owner. Si el whatsapp llega y antes no
      // tenia, lo guardamos (no lo sobrescribimos si ya tenia uno).
      owner = await prisma.restaurantOwner.update({
        where: { id: existing.id },
        data: {
          restaurants: { connect: { id: restaurantId } },
          ...(whatsappClean && !existing.whatsapp ? { whatsapp: whatsappClean } : {}),
        },
        include: { restaurants: { select: { id: true, name: true } } },
      });
    } else {
      owner = await prisma.restaurantOwner.create({
        data: {
          email: email.trim().toLowerCase(),
          passwordHash,
          name: name.trim(),
          whatsapp: whatsappClean,
          status: "ACTIVE",
          mustChangePassword: true,
          restaurants: { connect: { id: restaurantId } },
        },
        include: { restaurants: { select: { id: true, name: true } } },
      });
    }

    // Send welcome email if requested
    if (sendWelcome) {
      const firstName = name.trim().split(" ")[0];
      const qrLink = `${BASE_URL}/qr/${restaurant.slug}`;

      await sendAdminEmail({
        to: email.trim().toLowerCase(),
        subject: `${firstName}, tu carta digital está lista`,
        html: activationWelcomeEmailHtml({ ownerName: firstName, restaurantName: restaurant.name, panelLink: `${BASE_URL}/api/panel/demo-auth?slug=${restaurant.slug}&k=${await firmaLinkPanel(restaurant.slug!)}`, qrLink, ...(existing ? {} : { credentials: { email: email.trim().toLowerCase(), password } }) }),
        purpose: "activation_welcome",
      });
    }

    return NextResponse.json({ ok: true, ownerId: owner.id, passwordGenerated: existing ? null : password });
  } catch (error: any) {
    if (error?.code === "P2002") {
      return NextResponse.json({ error: "Email ya registrado" }, { status: 409 });
    }
    console.error("Create owner error:", error);
    return NextResponse.json({ error: "Error al crear dueño" }, { status: 500 });
  }
}

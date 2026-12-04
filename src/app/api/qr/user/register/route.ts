import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { trackUserRegistration } from "@/lib/qr/userRegistration";
import { adminEmailTemplate } from "@/lib/email/sendAdminEmail";
import { guardarConsentimiento } from "@/lib/clienteUnico";

export async function POST(request: Request) {
  try {
    const { email, name, birthDate, dietType, restrictions, dislikes, restaurantId, source, bannerVariantId, guestId, sessionId, dbSessionId, consentimiento } = await request.json();

    // El nombre ya no es requerido aca — el flow del modal de cumple lo pide
    // en un step posterior ('Una cosita mas') y lo guarda con PATCH /api/qr/user/update.
    // Solo validamos email y restaurantId, que son los datos imprescindibles para crear la cuenta.
    if (!email || !restaurantId) {
      return NextResponse.json({ error: "Email y restaurantId son requeridos" }, { status: 400 });
    }

    // Pre-check: ¿el email ya estaba registrado? Esto nos permite distinguir
    // 'cuenta nueva' vs 're-registro/actualizacion' en la respuesta y en el tracking.
    const existing = await prisma.qRUser.findUnique({
      where: { email },
      select: { id: true, name: true, birthDate: true },
    });
    const alreadyExisted = !!existing;
    const hadPreviousBirthday = !!existing?.birthDate;
    const hadPreviousName = !!existing?.name;

    // Upsert user
    const user = await prisma.qRUser.upsert({
      where: { email },
      update: {
        ...(name && { name }),
        ...(birthDate && { birthDate: new Date(birthDate + "T12:00:00Z") }),
        ...(dietType && { dietType }),
        ...(restrictions && { restrictions }),
        ...(dislikes && { dislikes }),
      },
      create: {
        email,
        name: name || null,
        birthDate: birthDate ? new Date(birthDate + "T12:00:00Z") : null,
        dietType: dietType || null,
        restrictions: restrictions || [],
        dislikes: dislikes || [],
      },
    });

    // Ensure RestaurantClient record exists for this user + restaurant
    await prisma.restaurantClient.upsert({
      where: { qrUserId_restaurantId: { qrUserId: user.id, restaurantId } },
      create: { qrUserId: user.id, restaurantId, source: source || "unknown", registeredAt: new Date() },
      update: { isActive: true }, // reactivate if previously "deleted"
    });

    // Merge guest profile with registered user
    if (guestId) {
      // Link GuestProfile to this user
      await prisma.guestProfile.updateMany({
        where: { id: guestId, linkedQrUserId: null },
        data: { linkedQrUserId: user.id },
      });
      // Backfill qrUserId on all StatEvents from this guest
      await prisma.statEvent.updateMany({
        where: { guestId, qrUserId: null },
        data: { qrUserId: user.id },
      });
      // Backfill qrUserId on all Sessions from this guest
      await prisma.session.updateMany({
        where: { guestId, qrUserId: null },
        data: { qrUserId: user.id },
      });
    }

    // Cliente único (004): aviso de privacidad y marketing (solo si la pantalla lo mandó; hoy, el cumpleaños).
    if (consentimiento) {
      const rest = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { name: true } }).catch(() => null);
      await guardarConsentimiento({ restaurantId, canal: "menu", consentimiento, local: rest?.name, refId: user.id, guestId, email, ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null });
    }

    // Generate magic token
    const token = await prisma.qRMagicToken.create({
      data: {
        userId: user.id,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    // Get restaurant name
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { name: true },
    });

    // Verification email disabled — users register without email confirmation

    // Solo registramos interaction y trackUserRegistration si es cuenta nueva.
    // Si el email ya existia, no es una conversion — es alguien que vuelve.
    if (!alreadyExisted) {
      await prisma.qRUserInteraction.create({
        data: {
          userId: user.id,
          restaurantId,
          type: `${source || "unknown"}_CONVERTED`,
          bannerVariantId: bannerVariantId || null,
        },
      });

      // Track user registration (unified analytics)
      const triggeredByMap: Record<string, string> = {
        post_genio: "post_genio_capture",
        cta_post_genio: "conversion_cta",
        cta_repeat_dish: "conversion_cta",
        cta_promo_unlock: "conversion_cta",
        birthday_banner: "birthday_banner",
        favorites: "favorites_threshold",
      };
      await trackUserRegistration({
        qrUserId: user.id,
        guestId: guestId || null,
        restaurantId,
        sessionId: sessionId || null,
        triggeredBy: (triggeredByMap[source || ""] || "conversion_cta") as any,
        dbSessionId: dbSessionId || null,
      });
    }

    // Migrate dish favorites from guest to user
    if (guestId) {
      await prisma.dishFavorite.updateMany({
        where: { guestId, qrUserId: null },
        data: { qrUserId: user.id, guestId: null },
      }).catch(() => {});
    }

    // Set cookie for immediate login
    const response = NextResponse.json({
      ok: true,
      userId: user.id,
      alreadyExisted,
      hadPreviousBirthday,
      hadPreviousName,
      userName: user.name,
      message: alreadyExisted ? "Bienvenido de vuelta" : "Revisa tu correo",
    });
    response.cookies.set("qr_user_id", user.id, {
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
      httpOnly: false,
      sameSite: "lax",
    });
    return response;
  } catch (error) {
    console.error("Register error:", error);
    return NextResponse.json({ error: "Error al registrar" }, { status: 500 });
  }
}

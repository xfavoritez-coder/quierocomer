import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { localesConFinanzas } from "@/lib/billing/subscription-helpers";
import { pruebasDe } from "@/lib/pruebas";
import { esSesionDemo } from "@/lib/cuentaDemo";
import { ponerDemoAlDiaSiFalta } from "@/lib/demoAlDia";
import { comunaDe } from "@/lib/communeUtils";
import { localesConCarta, planDelPanel } from "@/lib/billing/cartaPagada";
import { localesConCampanas } from "@/lib/campanas/acceso";
import { localesConReservas } from "@/lib/reservas/acceso";

// La primera carga del día de la cuenta demo puede correr sus fechas (unos segundos).
export const maxDuration = 60;

// «Último ingreso» de Usuarios y permisos: antes solo se movía al escribir la contraseña, y la sesión dura
// días, así que quien entraba con la sesión abierta seguía con la fecha de su último login. Ahora se
// anota al abrir el panel, a lo más una vez cada 15 minutos por persona (un update condicional, sin
// esperar). No se anota cuando entra el superadmin «como» el local (trae la sesión de /admin).
const CADA_MS = 15 * 60 * 1000;
function anotarIngreso(req: NextRequest, tipo: "miembro" | "dueno", id: string) {
  if (req.cookies.get("admin_token")?.value) return;
  const antes = new Date(Date.now() - CADA_MS);
  const where = { id, OR: [{ lastLoginAt: null }, { lastLoginAt: { lt: antes } }] };
  const p = tipo === "miembro"
    ? prisma.teamMember.updateMany({ where, data: { lastLoginAt: new Date() } })
    : prisma.restaurantOwner.updateMany({ where, data: { lastLoginAt: new Date() } });
  p.catch(() => {});
}

export async function GET(req: NextRequest) {
  const token = req.cookies.get("panel_token")?.value;
  const panelId = req.cookies.get("panel_id")?.value;
  if (!token || !panelId) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    // Cuenta demo (demo/demo): si sus fechas quedaron atrasadas, ponerlas al día antes de mostrar el panel.
    if (await esSesionDemo(req)) await ponerDemoAlDiaSiFalta();

    // Virtual demo session (no real owner)
    if (panelId === "demo") {
      const demoSlug = req.cookies.get("panel_demo_slug")?.value;
      if (!demoSlug) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

      const restaurant = await prisma.restaurant.findFirst({
        where: { slug: demoSlug, isDemo: true },
        select: { id: true, name: true, slug: true, logoUrl: true, commune: true, address: true, qrToken: true, plan: true, subscriptionStatus: true, currentPeriodEnd: true, billingExempt: true, toteatApiToken: true, isDemo: true, multiMenuEnabled: true, controlEnabled: true, financialEnabled: true, orderingEnabled: true, reviewMode: true, googleReviewUrl: true, reviewReward: true, profileType: true, ecommerceEnabled: true, bodegaEnabled: true, centroPedidosEnabled: true, posEnabled: true, appEnabled: true, orderingNavHidden: true, viewerSections: true, ecommerceStoreConfig: true },
      });
      if (!restaurant) return NextResponse.json({ error: "Demo no encontrado" }, { status: 401 });

      const { toteatApiToken, isDemo, controlEnabled: _ce, financialEnabled: _fe, ecommerceStoreConfig, ...rest } = restaurant;
      const branchName = (ecommerceStoreConfig as { branchName?: string | null } | null)?.branchName ?? null;
      void _fe;
      const [finDemo, camDemo, resDemo] = await Promise.all([localesConFinanzas([restaurant]), localesConCampanas([restaurant]), localesConReservas([restaurant])]);
      return NextResponse.json({
        role: "OWNER",
        name: restaurant.name,
        restaurants: [{ ...rest, commune: comunaDe(rest.commune, rest.address), branchName, hasToteat: !!toteatApiToken, isDemo: true, hasControl: !!_ce, hasFinancial: true, finanzasOn: finDemo.has(restaurant.id), campanasOn: camDemo.has(restaurant.id), reservasOn: resDemo.has(restaurant.id) }],
        selectedRestaurantId: restaurant.id,
        mustChangePassword: false,
      });
    }

    // Team member login (id prefixed with "tm_")
    if (panelId.startsWith("tm_")) {
      const memberId = panelId.slice(3);
      const member = await prisma.teamMember.findUnique({
        where: { id: memberId },
        select: { id: true, name: true, role: true, status: true, email: true, restaurantId: true, seenFeatures: true, restaurant: { select: { ownerId: true } } },
      });

      if (!member) return NextResponse.json({ error: "User not found" }, { status: 401 });
      if (member.status !== "ACTIVE") return NextResponse.json({ error: "Cuenta no activa" }, { status: 403 });
      anotarIngreso(req, "miembro", member.id);

      // Un usuario de equipo puede tener acceso a varias sucursales (una fila
      // TeamMember por local, mismo email, del mismo dueño). Devolvemos todas.
      const ownerId = member.restaurant?.ownerId || null;
      const siblings = await prisma.teamMember.findMany({
        where: {
          email: { equals: member.email, mode: "insensitive" },
          status: "ACTIVE",
          ...(ownerId ? { restaurant: { ownerId } } : { restaurantId: member.restaurantId }),
        },
        select: { role: true, menuSections: true, posSections: true, isGarzon: true, restaurant: { select: { id: true, name: true, slug: true, logoUrl: true, commune: true, address: true, qrToken: true, plan: true, subscriptionStatus: true, currentPeriodEnd: true, billingExempt: true, toteatApiToken: true, isDemo: true, multiMenuEnabled: true, controlEnabled: true, financialEnabled: true, orderingEnabled: true, reviewMode: true, googleReviewUrl: true, reviewReward: true, profileType: true, ecommerceEnabled: true, bodegaEnabled: true, centroPedidosEnabled: true, posEnabled: true, appEnabled: true, orderingNavHidden: true, viewerSections: true, ecommerceStoreConfig: true } } },
        orderBy: { restaurant: { createdAt: "asc" } },
      });

      const seen = new Set<string>();
      const finMiembro = await localesConFinanzas(siblings.flatMap((s) => (s.restaurant ? [{ id: s.restaurant.id, slug: s.restaurant.slug }] : [])));
      const pruMiembro = await pruebasDe(siblings.flatMap((s) => (s.restaurant ? [s.restaurant.id] : [])));
      const cartaMiembro = await localesConCarta(siblings.flatMap((s) => (s.restaurant ? [s.restaurant.id] : [])));
      const camMiembro = await localesConCampanas(siblings.flatMap((s) => (s.restaurant ? [s.restaurant] : [])));
      const resMiembro = await localesConReservas(siblings.flatMap((s) => (s.restaurant ? [s.restaurant] : [])));
      const restaurants = siblings
        .filter((s) => {
          if (!s.restaurant || seen.has(s.restaurant.id)) return false;
          seen.add(s.restaurant.id);
          return true;
        })
        .map((s) => {
          const { toteatApiToken, isDemo, controlEnabled, financialEnabled: _fin, ecommerceStoreConfig, viewerSections, ...rest } = s.restaurant!;
          void _fin;
          // Secciones visibles PARA ESTE usuario en ESTE local:
          //  - menuSections del propio miembro (per-usuario) manda;
          //  - si no tiene, un VIEWER cae al viewerSections del local (compat);
          //  - null = ve todas.
          const memberSections = Array.isArray(s.menuSections) ? (s.menuSections as string[])
            : (s.role === "VIEWER" && Array.isArray(viewerSections)) ? (viewerSections as string[])
            : null;
          // Secciones del POS visibles para este usuario (null = todas).
          const memberPos = Array.isArray(s.posSections) ? (s.posSections as string[]) : null;
          return { ...rest, plan: planDelPanel(rest.plan, cartaMiembro.has(rest.id)), commune: comunaDe(rest.commune, rest.address), menuSections: memberSections, posSections: memberPos, isGarzon: !!s.isGarzon, branchName: (ecommerceStoreConfig as { branchName?: string | null } | null)?.branchName ?? null, fulfillmentRestaurantId: (ecommerceStoreConfig as { fulfillmentRestaurantId?: string | null } | null)?.fulfillmentRestaurantId ?? null, faviconUrl: (ecommerceStoreConfig as { faviconUrl?: string | null } | null)?.faviconUrl ?? null, hasToteat: !!toteatApiToken, isDemo: !!isDemo, hasControl: !!controlEnabled, hasFinancial: true, finanzasOn: finMiembro.has(rest.id), campanasOn: camMiembro.has(rest.id), reservasOn: resMiembro.has(rest.id), pruebas: pruMiembro[rest.id] || {} };
        });

      return NextResponse.json({
        role: member.role,
        name: member.name,
        // Correo de la persona (es su usuario para entrar): se muestra en el menú de usuario del diseño nuevo.
        email: member.email,
        restaurants,
        selectedRestaurantId: member.restaurantId,
        teamMember: true,
        mustChangePassword: false,
        seenFeatures: member.seenFeatures || [],
      });
    }

    const owner = await prisma.restaurantOwner.findUnique({
      where: { id: panelId },
      include: { restaurants: { select: { id: true, name: true, slug: true, logoUrl: true, commune: true, address: true, qrToken: true, plan: true, subscriptionStatus: true, currentPeriodEnd: true, billingExempt: true, toteatApiToken: true, isDemo: true, multiMenuEnabled: true, controlEnabled: true, financialEnabled: true, orderingEnabled: true, reviewMode: true, googleReviewUrl: true, reviewReward: true, profileType: true, ecommerceEnabled: true, bodegaEnabled: true, centroPedidosEnabled: true, posEnabled: true, appEnabled: true, orderingNavHidden: true, viewerSections: true, ecommerceStoreConfig: true, brandSlug: true }, orderBy: { createdAt: 'asc' } } },
    });

    if (!owner) {
      return NextResponse.json({ error: "Owner not found" }, { status: 401 });
    }
    // La cuenta demo no se anota.
    if (owner.status !== "SUSPENDED" && !owner.restaurants.some((r) => r.isDemo)) anotarIngreso(req, "dueno", owner.id);

    // Demo tokens don't require ACTIVE status check
    if (owner.status === "SUSPENDED") {
      return NextResponse.json({ error: "Cuenta no activa" }, { status: 403 });
    }

    // Don't leak the API token to the client; just expose a boolean
    const [finDueno, pruDueno, cartaDueno, camDueno, resDueno] = await Promise.all([localesConFinanzas(owner.restaurants), pruebasDe(owner.restaurants.map((x) => x.id)), localesConCarta(owner.restaurants.map((x) => x.id)), localesConCampanas(owner.restaurants), localesConReservas(owner.restaurants)]);
    const restaurants = owner.restaurants.map(({ toteatApiToken, isDemo, controlEnabled, financialEnabled: _fin, ecommerceStoreConfig, ...rest }) => ({
      ...rest,
      // Carta inteligente contratada en Mi suscripción → cuenta como PREMIUM aunque Restaurant.plan diga otra cosa.
      plan: planDelPanel(rest.plan, cartaDueno.has(rest.id)),
      commune: comunaDe(rest.commune, rest.address),
      branchName: (ecommerceStoreConfig as { branchName?: string | null } | null)?.branchName ?? null,
      fulfillmentRestaurantId: (ecommerceStoreConfig as { fulfillmentRestaurantId?: string | null } | null)?.fulfillmentRestaurantId ?? null,
      faviconUrl: (ecommerceStoreConfig as { faviconUrl?: string | null } | null)?.faviconUrl ?? null,
      hasToteat: !!toteatApiToken,
      isDemo: !!isDemo,
      hasControl: !!controlEnabled,
      hasFinancial: true,
      finanzasOn: finDueno.has(rest.id),
      // Campañas y recuperación (src/lib/campanas/acceso.ts).
      campanasOn: camDueno.has(rest.id),
      // Reservas (src/lib/reservas/acceso.ts).
      reservasOn: resDueno.has(rest.id),
      // Prueba gratis de 7 días por módulo (src/lib/pruebas.ts).
      pruebas: pruDueno[rest.id] || {},
    }));

    return NextResponse.json({
      role: owner.role,
      name: owner.name,
      email: owner.email,
      restaurants,
      selectedRestaurantId: restaurants[0]?.id || null,
      mustChangePassword: owner.mustChangePassword,
      seenFeatures: owner.seenFeatures || [],
    });
  } catch (error) {
    console.error("Panel me error:", error);
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}

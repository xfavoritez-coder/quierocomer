import { getPromo } from "@/lib/billing/promo";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth } from "@/lib/adminAuth";
import { getPricing } from "@/lib/pricing";
import { calculateMonthlyTotal } from "@/lib/billing/subscription-helpers";
import { usoTienda, cicloDe } from "@/lib/billing/order-limits";
import { pctMultisucursal } from "@/lib/billing/multisucursal";

/**
 * GET /api/billing/subscription-data?restaurantId=X
 * Returns everything the subscription page needs:
 * - Restaurant billing state
 * - Active subscriptions resolved against PricingConfig
 * - Full pricing catalog (plans + addons)
 * - Monthly total breakdown
 * - Payment history
 * - Billing info
 */
export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  const restaurantId = req.nextUrl.searchParams.get("restaurantId");
  // ?lite=1 (tarjeta «Qué tiene activo» de /admin): sin pagos, boletas, pedidos del ciclo ni multisucursal.
  const lite = req.nextUrl.searchParams.get("lite") === "1";
  if (!restaurantId) return NextResponse.json({ error: "restaurantId requerido" }, { status: 400 });

  // Todas las queries en un solo Promise.all — antes ordersThisMonth e invoices iban secuenciales.
  // calculateMonthlyTotal ya llama a getRestaurantSubscriptions, así que billing.items = subscriptions.

  const [restaurant, config, billing, payments, promo, uso, invoices, multi] = await Promise.all([
    prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: {
        id: true, name: true, plan: true,
        subscriptionStatus: true, currentPeriodEnd: true, lastPaymentAt: true,
        trialEndsAt: true, billingExempt: true,
        billingCustomPrice: true, billingDiscount: true, billingDiscountType: true,
        billingMaxOrders: true, customPlanPriceNet: true,
        flowSubscriptionId: true,
        billingRut: true, billingCompanyName: true, billingGiro: true,
        billingAddress: true, billingCity: true, billingEmail: true,
        billingContactName: true, billingPhone: true,
      },
    }),
    getPricing(),
    calculateMonthlyTotal(restaurantId),
    lite ? Promise.resolve([]) : prisma.panelActivity.findMany({
      where: { restaurantId, action: { in: ["payment_received", "manual_payment"] } },
      select: { id: true, action: true, details: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    getPromo(restaurantId),
    lite ? Promise.resolve(null) : usoTienda(restaurantId).catch(() => null),
    lite ? Promise.resolve([]) : prisma.invoice.findMany({
      where: { restaurantId },
      select: { id: true, periodo: true, pdfUrl: true, emittedAt: true, emailSentAt: true, total: true },
      orderBy: { emittedAt: "desc" },
      take: 20,
    }),
    // Descuento multisucursal de «Pagar ahora»: esta + las otras sucursales del dueño al día.
    lite ? Promise.resolve({ pct: 0, n: 1, otras: 0 }) : pctMultisucursal([restaurantId]).catch(() => ({ pct: 0, n: 1, otras: 0 })),
  ]);
  const subscriptions = billing.items;

  if (!restaurant) return NextResponse.json({ error: "Restaurante no encontrado" }, { status: 404 });

  const hasAutoRenewal = !!restaurant.flowSubscriptionId;

  // Facturas/boletas leídas con IA en Inventario (ApiUsage «bodega_leer_documento»), contadas en el ciclo actual.
  // Hoy no se cobran: es el registro para poder cobrarlas a futuro.
  const inicioCiclo = uso?.inicio ? new Date(uso.inicio) : cicloDe(restaurant.currentPeriodEnd).inicio;
  const escaneosIA = lite ? null : await prisma.apiUsage.count({
    where: { action: "bodega_leer_documento", createdAt: { gte: inicioCiclo }, meta: { path: ["restaurantId"], equals: restaurantId } },
  }).then((usados) => ({ usados, inicio: inicioCiclo.toISOString() })).catch(() => null);

  return NextResponse.json({
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      plan: restaurant.plan,
      subscriptionStatus: restaurant.subscriptionStatus,
      currentPeriodEnd: restaurant.currentPeriodEnd?.toISOString() || null,
      lastPaymentAt: restaurant.lastPaymentAt?.toISOString() || null,
      trialEndsAt: restaurant.trialEndsAt?.toISOString() || null,
      billingExempt: restaurant.billingExempt,
      billingCustomPrice: restaurant.billingCustomPrice,
      billingDiscount: restaurant.billingDiscount,
      billingDiscountType: restaurant.billingDiscountType,
      hasAutoRenewal,
      ordersThisMonth: uso?.usados ?? 0,
      pedidosCiclo: uso,
      escaneosIA,
    },
    subscriptions,
    billing,
    // Descuento especial con nombre (lo pone el superadmin): se muestra en Mi suscripción.
    promo,
    multi: restaurant.billingCustomPrice != null || restaurant.billingExempt ? { pct: 0, n: multi.n } : { pct: multi.pct, n: multi.n },
    catalog: {
      plans: config.plans,
      addons: config.addons,
      categories: config.categories || [],
      headings: config.headings || {},
      ...(config.multisucursal ? { multisucursal: config.multisucursal } : {}),
    },
    payments: payments.map(p => {
      const d = p.details as any;
      return {
        id: p.id,
        date: p.createdAt.toISOString(),
        method: d?.method || d?.paymentMethod || (p.action === "manual_payment" ? "Manual" : "Flow"),
        amount: d?.amountGross || d?.amount || 0,
        plan: d?.plan || null,
      };
    }),
    invoices: invoices.map(i => ({
      id: i.id,
      periodo: i.periodo,
      pdfUrl: i.pdfUrl,
      date: i.emittedAt.toISOString(),
      amount: i.total || 0,
    })),
    billingInfo: {
      rut: restaurant.billingRut,
      companyName: restaurant.billingCompanyName,
      giro: restaurant.billingGiro,
      address: restaurant.billingAddress,
      city: restaurant.billingCity,
      email: restaurant.billingEmail,
      contactName: restaurant.billingContactName,
      phone: restaurant.billingPhone,
    },
  });
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { isSuperAdmin } from "@/lib/adminAuth";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";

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

const safe = async <T,>(p: Promise<T>, fb: T): Promise<T> => { try { return await p; } catch { return fb; } };

/** GET /api/panel/inicio?restaurantId=X
 *  «Requiere tu atención» del Inicio nuevo (004 · Inicio). Solo lectura, nunca crea nada.
 *  Las ventas del día las saca el Inicio del reporte existente (pos-orders/report). */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const now = Date.now();

  const rest = await safe(prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { bodegaId: true, slug: true, subscriptionStatus: true, trialEndsAt: true, ecommerceStoreConfig: true, address: true, lat: true, lng: true, phone: true, instagram: true, scheduleJson: true, ecommerceHours: true, orderingBusinessHours: true, posEnabled: true, ecommerceEnabled: true, createdAt: true, lastPaymentAt: true, _count: { select: { dishes: true } } },
  }), null);

  // Lo del POS (pedidos por aceptar, garzón, mesas abiertas) ya se ve en el POS: acá solo lo que el dueño
  // no ve en el día a día (dueño, dic 2026): insumos al mínimo, reseñas malas y el plan.
  const hace7d = new Date(now - 7 * 864e5);
  const [resenasMalas, stockBajo, pedidosTotales] = await Promise.all([
    safe(Promise.all([
      prisma.privateReview.count({ where: { restaurantId, isRead: false, rating: { lte: 2 }, createdAt: { gte: new Date(now - 30 * 864e5) } } }),
      prisma.ecommerceSurveyResponse.findMany({ where: { restaurantId, createdAt: { gte: hace7d } }, select: { ratings: true }, take: 300 })
        .then((rs) => rs.filter((r) => {
          const vs = Object.values((r.ratings && typeof r.ratings === "object" ? r.ratings : {}) as Record<string, { v?: number }>).map((x) => Number(x?.v)).filter((v) => v >= 1 && v <= 5);
          return vs.length > 0 && vs.reduce((a, b) => a + b, 0) / vs.length <= 2;
        }).length),
    ]).then(([a, b]) => a + b), 0),
    (async () => {
      if (!rest?.bodegaId) return 0;
      const [ins, cfg] = await Promise.all([
        prisma.insumo.findMany({ where: { bodegaId: rest.bodegaId, activo: true, familia: { not: null } }, select: { familia: true, stockActual: true } }),
        prisma.familiaConfig.findMany({ where: { bodegaId: rest.bodegaId, stockMinimo: { gt: 0 } }, select: { familia: true, stockMinimo: true } }),
      ]);
      const sum = new Map<string, number>();
      ins.forEach((i) => { const f = (i.familia || "").trim(); if (f) sum.set(f, (sum.get(f) || 0) + i.stockActual); });
      return cfg.filter((c) => (sum.get(c.familia) || 0) <= c.stockMinimo).length;
    })().catch(() => 0),
    // Solo importa si hay al menos un pedido: findFirst en vez de contar toda la historia (más rápido).
    safe(Promise.all([
      prisma.posOrder.findFirst({ where: { restaurantId }, select: { id: true } }),
      prisma.onlineOrder.findFirst({ where: { restaurantId }, select: { id: true } }),
    ]).then(([a, b]) => (a || b ? 1 : 0)), 0),
  ]);
  // Bloques del Inicio según lo que usa el local (dic 2026): ventas (punto de venta / tienda), pedidos por
  // WhatsApp y la carta digital (siempre). Un local que ya existía (pagó, tiene visitas o lleva más de
  // 14 días) nunca ve la pantalla de cuenta nueva, aunque no tenga ventas (ej. locales solo con carta QR).
  // Dueño (dic 2026): lo que no se usa no va en el Inicio. Un canal con 0 pedidos en los últimos 30 días
  // se esconde (ej. Oveja Negra tiene pedidos por WhatsApp activos pero no los usa).
  const hace30 = new Date(now - 30 * 864e5);
  const [ventasCount, wspCount, visitasCount, visitas30] = await Promise.all([
    safe(Promise.all([
      prisma.posOrder.count({ where: { restaurantId, createdAt: { gte: hace30 } } }),
      prisma.onlineOrder.count({ where: { restaurantId, source: { in: ["ecommerce", "toteat-import"] }, createdAt: { gte: hace30 } } }),
    ]).then(([a, b]) => a + b), 0),
    safe(prisma.onlineOrder.count({ where: { restaurantId, source: "pedir-online", status: { not: "CANCELLED" }, createdAt: { gte: hace30 } } }), 0),
    safe(prisma.session.findFirst({ where: { restaurantId }, select: { id: true } }).then((x) => (x ? 1 : 0)), 0),
    safe(prisma.session.count({ where: { restaurantId, startedAt: { gte: hace30 } } }), 0),
  ]);
  const antiguo = !!rest?.lastPaymentAt || visitasCount > 0 || (!!rest?.createdAt && now - rest.createdAt.getTime() > 14 * 864e5);
  const horarios = !!(rest?.scheduleJson || rest?.ecommerceHours || rest?.orderingBusinessHours);

  // Últimas valoraciones de encuestas de satisfacción (con o sin comentario, máx 5)
  const ultimosComentarios = await safe(
    prisma.ecommerceSurveyResponse.findMany({
      where: { restaurantId },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, customerName: true, comment: true, ratings: true, createdAt: true },
    }).then((rs) => rs.map((r) => {
      const ratings = (r.ratings && typeof r.ratings === "object" ? r.ratings : {}) as Record<string, { v?: number }>;
      const vs = Object.values(ratings).map((x) => Number(x?.v)).filter((v) => v >= 1 && v <= 5);
      const avg = vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null;
      return { id: r.id, name: r.customerName, comment: r.comment || null, avg: avg ? Math.round(avg * 10) / 10 : null, at: r.createdAt };
    })),
    [],
  );

  return NextResponse.json({
    atencion: {
      stockBajo, resenasMalas,
      // Prueba que termina en 5 días o menos, o pago del plan pendiente.
      pruebaDias: rest?.subscriptionStatus === "TRIALING" && rest.trialEndsAt && rest.trialEndsAt.getTime() - now <= 5 * 864e5
        ? Math.max(0, Math.ceil((rest.trialEndsAt.getTime() - now) / 864e5)) : null,
      pagoPendiente: rest?.subscriptionStatus === "PAST_DUE" || rest?.subscriptionStatus === "UNPAID",
    },
    // Primeros pasos (004: solo 4). Se marcan solos con lo que ya hay en la base.
    pasos: {
      datos: !!(rest?.address && rest?.phone && rest?.lat != null),
      productos: (rest?._count?.dishes || 0) > 0,
      horarios,
      pedidoPrueba: pedidosTotales > 0,
    },
    // Para completar los datos desde el Inicio sin ir a Configuración (modal «Completar datos»).
    datosLocal: { address: rest?.address || "", phone: rest?.phone || "", instagram: rest?.instagram || "", lat: rest?.lat ?? null, lng: rest?.lng ?? null },
    conVentas: pedidosTotales > 0 || antiguo,
    // Ventas: con ventas en 30 días, o recién activado (local de menos de 30 días con POS o tienda).
    // Carta: con visitas en 30 días, o siempre si no hay otro bloque que mostrar.
    bloques: (() => {
      const nuevo = !!rest?.createdAt && now - rest.createdAt.getTime() < 30 * 864e5;
      const ventas = ventasCount > 0 || ((!!rest?.posEnabled || !!rest?.ecommerceEnabled) && nuevo);
      const whatsapp = wspCount > 0;
      return { ventas, whatsapp, carta: visitas30 > 0 || (!ventas && !whatsapp) };
    })(),
    slug: rest?.slug || null,
    // Dominio propio de la tienda (haruna.cl) o, si no tiene, el de su marca (kojo.cl): Inicio lo muestra en «Tus links».
    dominio: (() => { const c = parseStoreConfig(rest?.ecommerceStoreConfig); return c.customDomain || c.brandDomain || null; })(),
    comentarios: ultimosComentarios,
  });
}

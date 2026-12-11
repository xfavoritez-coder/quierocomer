import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { idsDe, puedeTodas } from "../reportes-v2/sucursales";
import { parseCentroPedidosConfig, posFeatures } from "@/lib/ecommerce/config";
import { cargarBase, normEmail } from "../clientes-v2/datos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/panel/contadores?ids=a,b&que=pos|clientes  (SOLO LECTURA)
 *  Números del menú lateral (dueño, dic 2026):
 *  - que=pos: pedidos activos del Punto de venta (misma regla que la pestaña «Todos» del POS:
 *    delivery + retiro en curso, entregados impagos si el local cobra, y mesas abiertas con saldo).
 *    Consulta liviana: solo cuenta, sin armar los pedidos. El panel la repite al llegar un cambio por realtime.
 *  - que=clientes: total de clientes (la misma lista de Clientes), clientes recuperados (Recuperación) y miembros de Loyalty. */
export async function GET(req: NextRequest) {
  const ids = idsDe(req.nextUrl.searchParams);
  if (!ids.length) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await puedeTodas(req, ids))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const que = req.nextUrl.searchParams.get("que") || "pos";

  try {
    if (que === "pos") {
      const rs = await prisma.restaurant.findMany({ where: { id: { in: ids } }, select: { id: true, centroPedidosConfig: true } });
      const cobra = new Map(rs.map((r) => [r.id, posFeatures(parseCentroPedidosConfig(r.centroPedidosConfig)).charges]));
      const orders = await prisma.posOrder.findMany({
        where: {
          restaurantId: { in: ids }, provider: { not: "legacy" }, posStatus: { not: "canceled" },
          OR: [{ opsStage: { not: "delivered" } }, { opsStage: "delivered", totalAmount: { gt: 0 }, paidAmount: { lte: 0 }, closedUnpaidAt: null }],
        },
        select: { restaurantId: true, opsStage: true, paidAmount: true, totalAmount: true, closedUnpaidAt: true, saleType: true, isDelivery: true },
        take: 2000,
      });
      let n = 0;
      for (const o of orders) {
        const impago = (o.paidAmount || 0) < (o.totalAmount || 0);
        if (o.opsStage === "delivered" && !(cobra.get(o.restaurantId) && impago && !o.closedUnpaidAt)) continue;
        const delivery = o.isDelivery || o.saleType === "delivery";
        const mesa = !delivery && (o.saleType === "dine-in" || o.saleType === "dinein");
        if (mesa && !impago) continue; // mesa ya pagada: no está ocupada
        n++;
      }
      return NextResponse.json({ pos: n }, { headers: { "Cache-Control": "no-store" } });
    }

    // Clientes y recuperados (la recuperación es por marca, igual que su pantalla).
    const rs = await prisma.restaurant.findMany({ where: { id: { in: ids } }, select: { brandSlug: true, ecommerceStoreConfig: true } });
    // ¿Recuperación encendida en alguna sucursal de la vista? (el menú muestra «Activar» si no).
    const recActiva = rs.some((r) => { const c = r.ecommerceStoreConfig as { recovery?: { enabled?: boolean } } | null; return !!c?.recovery?.enabled; });
    // Lo mismo para la encuesta de satisfacción (Tienda online › Encuesta).
    const encActiva = rs.some((r) => { const c = r.ecommerceStoreConfig as { survey?: { enabled?: boolean } } | null; return !!c?.survey?.enabled; });
    const marcas = [...new Set(rs.map((r) => r.brandSlug).filter((x): x is string => !!x))];
    const todos = marcas.length ? (await prisma.restaurant.findMany({ where: { brandSlug: { in: marcas } }, select: { id: true } })).map((r) => r.id) : [];
    const idsRec = [...new Set([...ids, ...todos])];
    const [base, enr, miembros, encuestas, wsp] = await Promise.all([
      cargarBase(ids.length === 1 ? ids[0] : ids).catch(() => null),
      prisma.recoveryEnrollment.findMany({
        // Solo los correos que enviaron las sucursales de la vista (recuperación por sucursal, dic 2026).
        where: { restaurantId: { in: ids }, automation: { in: ["abandonment_survey", "recovery_incentive"] }, sentAt: { not: null } },
        select: { status: true, couponCode: true, customerEmail: true },
        take: 50000, // antes 5000: los locales con más envíos perdían los recuperados antiguos (Hand Roll: 7 de 16)
      }),
      // Miembros de Loyalty de las sucursales de la vista (cada sucursal tiene su programa).
      prisma.loyaltyMember.count({ where: { restaurantId: { in: ids }, revoked: false } }).catch(() => 0),
      // Encuestas respondidas (Tienda online › Encuestas): el número va en el menú.
      prisma.ecommerceSurveyResponse.count({ where: { restaurantId: { in: ids } } }).catch(() => 0),
      // Clientes de Pedidos WhatsApp: teléfonos distintos, igual que su pantalla Clientes.
      prisma.onlineOrder.groupBy({ by: ["customerPhone"], where: { restaurantId: { in: ids }, source: "pedir-online" } }).then((g) => g.length).catch(() => 0),
    ]);
    const codigos = enr.map((e) => e.couponCode).filter((x): x is string => !!x);
    const usados = codigos.length ? new Set((await prisma.ecommerceCouponUse.findMany({ where: { couponCode: { in: codigos } }, select: { couponCode: true } })).map((u) => u.couponCode)) : new Set<string>();
    const rec = new Set<string>();
    for (const e of enr) if (e.status === "converted" || (e.couponCode && usados.has(e.couponCode))) rec.add(normEmail(e.customerEmail));
    return NextResponse.json({ clientes: base ? base.grupos.length : null, recuperados: rec.size, miembros, recActiva, encActiva, encuestas, wsp }, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (e) {
    console.error("[contadores]", e);
    return NextResponse.json({ error: "No se pudo contar" }, { status: 500 });
  }
}

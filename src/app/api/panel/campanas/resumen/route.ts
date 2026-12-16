// GET /api/panel/campanas/resumen?restaurantId=X (o ids=a,b,c) — Resumen del módulo «Campañas y recuperación».
// Rápido a propósito: NO carga la base de clientes (cargarBase); solo cuenta envíos, aperturas, clientes que
// volvieron y lo que vendieron, de los últimos 30 días. Junta Recuperación (RecoveryEnrollment) con Campañas y
// Automáticas (CampanaEnvio).
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { asegurarTablas, type CampanaRow } from "@/lib/campanas/db";
import { AUTOS, type AutoCfg } from "@/lib/campanas/auto";
import { idsDe, puedeTodas } from "../../reportes-v2/sucursales";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DIAS = 30;
type Stat = { campanaId: string; enviados: number; abiertos: number; pidieron: number; ventas: number };
const REC_AUTOS = ["abandonment_survey", "recovery_incentive"];

export async function GET(req: NextRequest) {
  const ids = idsDe(req.nextUrl.searchParams);
  if (!ids.length) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await puedeTodas(req, ids))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const desde = new Date(Date.now() - DIAS * 864e5);
  try {
    await asegurarTablas();
    const [filas, stats, enr, rs] = await Promise.all([
      prisma.$queryRaw<CampanaRow[]>`SELECT * FROM "Campana" WHERE "restaurantId" IN (${Prisma.join(ids)}) ORDER BY "createdAt" DESC LIMIT 300`,
      prisma.$queryRaw<Stat[]>`
        SELECT e."campanaId", count(*) FILTER (WHERE e."estado" IN ('enviado','demo'))::int AS enviados,
          count(l."openedAt")::int AS abiertos, count(e."convertidoAt")::int AS pidieron, COALESCE(sum(e."ventas"),0)::int AS ventas
        FROM "CampanaEnvio" e LEFT JOIN "EmailLog" l ON l."id" = e."emailLogId"
        WHERE e."restaurantId" IN (${Prisma.join(ids)}) AND e."sentAt" >= ${desde} GROUP BY e."campanaId"`,
      prisma.recoveryEnrollment.findMany({
        where: { restaurantId: { in: ids }, automation: { in: REC_AUTOS }, sentAt: { not: null }, OR: [{ sentAt: { gte: desde } }, { convertedAt: { gte: desde } }] },
        select: { customerEmail: true, status: true, couponCode: true, sentAt: true, openedAt: true, convertedAt: true, convertedOrderId: true },
        take: 20000,
      }),
      prisma.restaurant.findMany({ where: { id: { in: ids } }, select: { id: true, ecommerceStoreConfig: true } }),
    ]);

    // ── Recuperación ──
    const enviadosRec = enr.filter((e) => e.sentAt && e.sentAt >= desde);
    const codigos = [...new Set(enr.map((e) => e.couponCode).filter((x): x is string => !!x))];
    const usos = codigos.length ? await prisma.ecommerceCouponUse.findMany({ where: { restaurantId: { in: ids }, couponCode: { in: codigos }, createdAt: { gte: desde } }, select: { couponCode: true, orderId: true } }) : [];
    const usoPor = new Map(usos.map((u) => [u.couponCode, u.orderId]));
    const recuperados = new Set<string>();
    const pedidos = new Set<string>();
    for (const e of enr) {
      const conv = e.status === "converted" && e.convertedAt && e.convertedAt >= desde;
      const cup = e.couponCode && usoPor.has(e.couponCode);
      if (!conv && !cup) continue;
      recuperados.add(e.customerEmail.trim().toLowerCase());
      if (conv && e.convertedOrderId) pedidos.add(e.convertedOrderId);
      else if (cup && usoPor.get(e.couponCode!)) pedidos.add(usoPor.get(e.couponCode!)!);
    }
    const idsPed = [...pedidos];
    const [onl, pos] = idsPed.length ? await Promise.all([
      prisma.onlineOrder.findMany({ where: { id: { in: idsPed } }, select: { total: true, deliveryFee: true } }),
      prisma.posOrder.findMany({ where: { id: { in: idsPed } }, select: { totalAmount: true, deliveryFee: true, tipAmount: true } }),
    ]) : [[], []];
    const ventasRec = onl.reduce((s, o) => s + Math.max(0, (o.total || 0) - (o.deliveryFee || 0)), 0)
      + pos.reduce((s, o) => s + Math.max(0, (o.totalAmount || 0) - (o.deliveryFee || 0) - (o.tipAmount || 0)), 0);
    type Cfg = { recovery?: { enabled?: boolean; recoveryIncentive?: { couponPercent?: number } } } | null;
    const cfgs = rs.map((r) => r.ecommerceStoreConfig as Cfg);
    const recActivas = cfgs.filter((c) => !!c?.recovery?.enabled).length;
    const pct = cfgs.find((c) => c?.recovery?.enabled)?.recovery?.recoveryIncentive?.couponPercent ?? null;

    // ── Campañas y automáticas ──
    const st = new Map(stats.map((s) => [s.campanaId, s]));
    const z = { enviados: 0, abiertos: 0, pidieron: 0, ventas: 0 };
    const sum = (xs: (Stat | undefined)[]) => xs.reduce((a, s) => (s ? { enviados: a.enviados + s.enviados, abiertos: a.abiertos + s.abiertos, pidieron: a.pidieron + s.pidieron, ventas: a.ventas + s.ventas } : a), { ...z });
    const camp = sum(stats);
    const autos = AUTOS.filter((a) => a.key !== "extranamos" && a.key !== "bienvenida").map((a) => {
      const fs = filas.filter((f) => f.tipo === "auto" && f.autoKey === a.key);
      const s = sum(fs.map((f) => st.get(f.id)));
      const f0 = fs[0];
      return { key: a.key, nombre: a.nombre, cuando: a.cuando({ ...a.cfg, ...((f0?.config || {}) as AutoCfg) }), activa: fs.some((f) => f.activa), pidieron: s.pidieron, ventas: s.ventas, enviados: s.enviados };
    });
    const manuales = filas.filter((f) => f.tipo === "manual" && f.estado !== "borrador").slice(0, 4).map((f) => {
      const s = st.get(f.id);
      return { id: f.id, nombre: f.nombre, estado: f.estado, fecha: f.enviadaAt || f.programadaPara || f.createdAt, enviados: s?.enviados || 0, pidieron: s?.pidieron || 0, ventas: s?.ventas || 0 };
    });

    return NextResponse.json({
      dias: DIAS,
      ventas: ventasRec + camp.ventas,
      volvieron: { total: recuperados.size + camp.pidieron, recuperacion: recuperados.size, campanas: camp.pidieron },
      correos: { enviados: enviadosRec.length + camp.enviados, abiertos: enviadosRec.filter((e) => e.openedAt).length + camp.abiertos },
      recuperacion: { activas: recActivas, total: ids.length, pct, recuperados: recuperados.size, ventas: ventasRec, enviados: enviadosRec.length },
      autos,
      campanas: manuales,
      hayCampanas: filas.some((f) => f.tipo === "manual"),
    }, { headers: { "Cache-Control": "private, max-age=30" } });
  } catch (e) {
    console.error("[campanas/resumen]", e);
    return NextResponse.json({ error: "No se pudo cargar el resumen" }, { status: 500 });
  }
}

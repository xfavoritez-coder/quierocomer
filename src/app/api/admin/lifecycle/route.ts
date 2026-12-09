import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth } from "@/lib/adminAuth";

export async function GET(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  const url = new URL(req.url);
  const page = Math.max(1, parseInt(url.searchParams.get("page") || "1"));
  const limit = Math.max(1, Math.min(2000, parseInt(url.searchParams.get("limit") || "20")));
  const offset = (page - 1) * limit;

  const cached = await prisma.systemCache.findUnique({ where: { key: "lifecycle" } });

  if (!cached) {
    return NextResponse.json({ entries: [], stats: {}, total: 0, page, hasMore: false, stale: true });
  }

  const { entries, stats, computedAt } = cached.value as { entries: any[]; stats: any; computedAt?: string };

  // Estado de cobro siempre fresco (la foto se arma al apretar «Actualizar»): si un local pagó o venció
  // después, la lista lo muestra bien igual (p. ej. «Vencido · día 2 de 5 de holgura»).
  const slice = entries.slice(offset, offset + limit);
  const ids = slice.map((e) => e.id).filter((id): id is string => typeof id === "string");
  if (ids.length) {
    const frescos = await prisma.restaurant.findMany({
      where: { id: { in: ids } },
      select: { id: true, subscriptionStatus: true, currentPeriodEnd: true, lastPaymentAt: true, billingExempt: true },
    }).catch(() => []);
    const porId = new Map(frescos.map((r) => [r.id, r]));
    for (const e of slice) {
      const r = porId.get(e.id);
      if (!r) continue;
      e.subscriptionStatus = r.subscriptionStatus;
      e.currentPeriodEnd = r.currentPeriodEnd?.toISOString() || null;
      e.lastPaymentAt = r.lastPaymentAt?.toISOString() || null;
      e.billingExempt = r.billingExempt;
    }
  }
  return NextResponse.json({
    entries: slice,
    stats,
    total: entries.length,
    page,
    hasMore: offset + limit < entries.length,
    computedAt: computedAt ?? null,
    cached: true,
  });
}

// POST: recompute lifecycle snapshot on demand (triggered by "Actualizar" button)
export async function POST(req: NextRequest) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;

  const origin = new URL(req.url).origin;
  const secret = process.env.CRON_SECRET;

  const res = await fetch(`${origin}/api/cron/lifecycle-snapshot`, {
    headers: secret ? { authorization: `Bearer ${secret}` } : {},
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    return NextResponse.json({ error: `Snapshot failed: ${text}` }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}

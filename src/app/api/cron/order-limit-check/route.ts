import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getOrderLimit } from "@/lib/billing/order-limits";

export const maxDuration = 30;

/**
 * GET /api/cron/order-limit-check
 * Runs daily. For each restaurant with a tienda plan that has a limit,
 * checks if they're at ≥80% usage and sends a warning email/WA.
 * At 100% the checkout blocks automatically (enforced in checkout route).
 */
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Find restaurants with active tienda plans that have limits
    const tiendaSubs = await prisma.billingSubscription.findMany({
      where: {
        categoryId: "tienda-online",
        status: { in: ["ACTIVE", "TRIALING"] },
        itemId: { in: ["tienda-pequeno", "tienda-crecer"] }, // tienda-alto is unlimited
      },
      select: { restaurantId: true, itemId: true },
    });

    const results: { name: string; pct: number; action: string }[] = [];

    for (const sub of tiendaSubs) {
      const limits = await getOrderLimit(sub.restaurantId);
      if (!limits) continue;

      // Only warn at 80%+ and haven't warned this month
      if (limits.pct < 80) continue;

      const restaurant = await prisma.restaurant.findUnique({
        where: { id: sub.restaurantId },
        select: { name: true, owner: { select: { email: true, name: true } } },
      });
      if (!restaurant?.owner?.email) continue;

      // Check if we already warned this month
      const chileNow = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" }));
      const monthKey = `${chileNow.getFullYear()}-${String(chileNow.getMonth() + 1).padStart(2, "0")}`;
      const alreadyWarned = await prisma.panelActivity.findFirst({
        where: {
          restaurantId: sub.restaurantId,
          action: "order_limit_warning",
          createdAt: { gte: new Date(chileNow.getFullYear(), chileNow.getMonth(), 1) },
        },
      });

      if (alreadyWarned) {
        results.push({ name: restaurant.name, pct: limits.pct, action: "already_warned" });
        continue;
      }

      // Send warning email
      try {
        const { sendAdminEmail } = await import("@/lib/email/sendAdminEmail");
        const isBlocked = limits.pct >= 100;
        const subject = isBlocked
          ? `⚠️ ${restaurant.name}: límite de pedidos alcanzado`
          : `⚠️ ${restaurant.name}: ${limits.pct}% del límite de pedidos`;

        await sendAdminEmail({
          to: restaurant.owner.email,
          subject,
          html: `
            <h2>${isBlocked ? "Límite de pedidos alcanzado" : `Estás al ${limits.pct}% de tu límite`}</h2>
            <p>Hola ${restaurant.owner.name?.split(" ")[0] || ""}!</p>
            <p>Tu tienda <strong>${restaurant.name}</strong> ${isBlocked
              ? `ha alcanzado el límite de <strong>${limits.limit} pedidos</strong> mensuales. Los nuevos pedidos están pausados hasta el próximo mes.`
              : `ha usado <strong>${limits.used} de ${limits.limit} pedidos</strong> disponibles este mes (${limits.pct}%).`
            }</p>
            <p>${isBlocked
              ? "Para seguir recibiendo pedidos ahora, sube de plan desde tu panel."
              : "Si necesitas más pedidos, puedes subir de plan en cualquier momento."
            }</p>
            <p><a href="https://quierocomer.com/panel/suscripcion" style="display:inline-block;padding:12px 24px;background:#F4A623;color:#111;border-radius:8px;text-decoration:none;font-weight:700">Ver planes</a></p>
          `,
        });
      } catch (e) {
        console.error(`[order-limit] Error sending email to ${restaurant.name}:`, e);
      }

      // Log the warning
      await prisma.panelActivity.create({
        data: {
          restaurantId: sub.restaurantId,
          action: "order_limit_warning",
          details: { pct: limits.pct, used: limits.used, limit: limits.limit, month: monthKey },
        },
      });

      results.push({ name: restaurant.name, pct: limits.pct, action: limits.pct >= 100 ? "blocked_notified" : "warned" });
    }

    return NextResponse.json({ ok: true, checked: tiendaSubs.length, results });
  } catch (error) {
    console.error("[order-limit-check]", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

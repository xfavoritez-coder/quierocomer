import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const maxDuration = 30;

const GRACE_DAYS = 5; // mismo plazo que muestra Mi suscripción

/**
 * GET /api/cron/grace-period
 * Runs daily. Handles the grace period after plan expiry:
 *
 * - Day 0 (expiry day): handled by expiry-notify cron (email + WA)
 * - Day 1-5 (grace): subscription stays ACTIVE, everything works
 * - Day 5+: sets subscriptionStatus = PAST_DUE, orderingEnabled = false
 *   (pauses online orders, carta QR stays visible, POS closes open tables but no new ones)
 *
 * When payment is received (webhook), status returns to ACTIVE and
 * orderingEnabled is set back to true.
 *
 * Tone: amigable. No baja la tienda, solo pausa pedidos.
 */
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const now = new Date();
    const graceCutoff = new Date(now.getTime() - GRACE_DAYS * 24 * 60 * 60 * 1000);

    // Find restaurants that:
    // 1. Have ACTIVE status (not already PAST_DUE)
    // 2. currentPeriodEnd is past the grace cutoff (expired > 3 days ago)
    // 3. Not exempt
    // 4. Not FREE
    // 5. Don't have auto-renewal (Flow subscription handles its own lifecycle)
    const overdue = await prisma.restaurant.findMany({
      where: {
        subscriptionStatus: "ACTIVE",
        currentPeriodEnd: { lt: graceCutoff },
        billingExempt: false,
        plan: { not: "FREE" },
        flowSubscriptionId: null, // no auto-renewal
      },
      select: {
        id: true, name: true, plan: true, currentPeriodEnd: true,
        owner: { select: { email: true, name: true } },
      },
    });

    let paused = 0;
    let emailed = 0;

    for (const r of overdue) {
      // Set PAST_DUE and pause ordering
      await prisma.restaurant.update({
        where: { id: r.id },
        data: {
          subscriptionStatus: "PAST_DUE",
          orderingEnabled: false, // pauses online ordering
        },
      });

      // Log it
      await prisma.panelActivity.create({
        data: {
          restaurantId: r.id,
          action: "grace_period_expired",
          details: {
            graceDays: GRACE_DAYS,
            expiredAt: r.currentPeriodEnd?.toISOString(),
            action: "paused_ordering",
          },
        },
      });

      paused++;

      // Send friendly email
      if (r.owner?.email) {
        try {
          const { sendAdminEmail } = await import("@/lib/email/sendAdminEmail");
          await sendAdminEmail({
            to: r.owner.email,
            subject: `${r.name}: pedidos pausados por falta de pago`,
            html: `
              <h2>Tus pedidos online están pausados</h2>
              <p>Hola ${r.owner.name?.split(" ")[0] || ""}!</p>
              <p>El plan de <strong>${r.name}</strong> venció hace ${GRACE_DAYS} días y no hemos recibido el pago.</p>
              <p>Para proteger tu operación, <strong>pausamos los pedidos online</strong>. Tu carta QR y tu tienda siguen visibles, pero los clientes no pueden hacer pedidos nuevos hasta que regularices.</p>
              <p><strong>Es súper fácil reactivar:</strong> solo paga y todo vuelve a funcionar al instante.</p>
              <p><a href="https://quierocomer.com/panel/suscripcion" style="display:inline-block;padding:14px 28px;background:#F4A623;color:#111;border-radius:10px;text-decoration:none;font-weight:700;font-size:16px">Pagar y reactivar</a></p>
              <p style="color:#888;font-size:13px;margin-top:20px">Si tienes alguna duda, escríbenos por WhatsApp o responde este email. Estamos para ayudarte.</p>
            `,
            purpose: "grace_expired",
          });
          emailed++;
        } catch (e) {
          console.error(`[grace-period] Email error for ${r.name}:`, e);
        }
      }
    }

    return NextResponse.json({ ok: true, checked: overdue.length, paused, emailed });
  } catch (error) {
    console.error("[grace-period]", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

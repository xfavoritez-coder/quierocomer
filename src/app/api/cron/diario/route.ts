import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { processAutomations } from "@/lib/automations/processor";
import { runBirthdayPushes } from "@/lib/loyalty/birthdayPush";
import { sendAdminEmail, qrNudgeEmailHtml, demoExpiredEmailHtml } from "@/lib/email/sendAdminEmail";
import { buildAutoLoginUrl } from "@/lib/email/autoLoginUrl";

/**
 * Daily cron job — runs at 8 AM Chile time (configured in vercel.json)
 *
 * Tasks:
 * 1. Mark sessions without endedAt as abandoned (older than 1 hour)
 * 2. Update lastSeenAt on GuestProfiles based on recent activity
 * 3. Clean up expired magic tokens (older than 7 days)
 * 4. Log execution in CronLog
 */
export const maxDuration = 120;

export async function GET(req: NextRequest) {
  const start = Date.now();

  // Verify cron secret in production (Vercel sends this header)
  const authHeader = req.headers.get("authorization");
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    // 1. Mark stale sessions as abandoned
    const abandonedSessions = await prisma.session.updateMany({
      where: {
        endedAt: null,
        startedAt: { lt: oneHourAgo },
        isAbandoned: false,
      },
      data: {
        isAbandoned: true,
        endedAt: new Date(),
      },
    });

    // 2. Update lastSeenAt on GuestProfiles with recent StatEvents
    // Find guests with activity in the last 24 hours
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentGuests = await prisma.statEvent.findMany({
      where: {
        guestId: { not: null },
        createdAt: { gte: yesterday },
      },
      select: { guestId: true },
      distinct: ["guestId"],
    });

    let guestsUpdated = 0;
    if (recentGuests.length > 0) {
      const guestIds = recentGuests.map((g) => g.guestId!).filter(Boolean);
      const result = await prisma.guestProfile.updateMany({
        where: { id: { in: guestIds } },
        data: { lastSeenAt: new Date() },
      });
      guestsUpdated = result.count;
    }

    // 3. Clean up expired and used magic tokens
    const expiredTokens = await prisma.qRMagicToken.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: sevenDaysAgo } },
          { usedAt: { not: null }, createdAt: { lt: sevenDaysAgo } },
        ],
      },
    });

    // 4. Process automation triggers (birthday, inactivity, welcome, milestone)
    let automationResults: any[] = [];
    try {
      automationResults = await processAutomations();
    } catch (e) {
      console.error("Automation processing error:", e);
    }

    // 4.5a — emails de "tu regalo termina" desactivados (se quitó la secuencia)
    const now = new Date();
    const trialRemindersSent = 0;

    // 4.5b — downgrade de trials desactivado. Los locales en TRIALING
    // permanecen con plan PREMIUM de forma indefinida hasta que contraten.
    const trialsExpired = 0;

    // 4.6 Downgrade suscripciones CANCELED cuyo período ya venció
    let canceledDowngraded = 0;
    const expiredCanceled = await prisma.restaurant.findMany({
      where: {
        subscriptionStatus: "CANCELED",
        currentPeriodEnd: { lt: now },
        billingExempt: false,
      },
      select: { id: true, name: true, slug: true },
    });
    if (expiredCanceled.length > 0) {
      await prisma.restaurant.updateMany({
        where: { id: { in: expiredCanceled.map(r => r.id) } },
        data: { subscriptionStatus: "NONE", plan: "FREE", currentPeriodEnd: null, mpSubscriptionId: null },
      });
      canceledDowngraded = expiredCanceled.length;
      for (const r of expiredCanceled) {
        console.log(`[diario] Downgraded canceled subscription: ${r.name} (${r.slug})`);
      }
    }

    // 4.6b Correo "vence en 2 días" — aviso anticipado para planes sin auto-renovación
    // Equivalente al trialEndingSoon pero para clientes de pago (transfer u online sin Flow/MP).
    let expiringIn2EmailsSent = 0;
    const twoDaysFromNowStart = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000); twoDaysFromNowStart.setHours(0, 0, 0, 0);
    const twoDaysFromNowEnd = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000); twoDaysFromNowEnd.setHours(23, 59, 59, 999);
    const expiringIn2 = await prisma.restaurant.findMany({
      where: {
        subscriptionStatus: "ACTIVE",
        currentPeriodEnd: { gte: twoDaysFromNowStart, lte: twoDaysFromNowEnd },
        billingExempt: false,
        mpSubscriptionId: null,
        flowSubscriptionId: null, // con auto-renovación Flow no enviamos recordatorio
        plan: { not: "FREE" },
      },
      select: {
        id: true, name: true, plan: true,
        owner: { select: { id: true, email: true, name: true } },
      },
    });
    if (expiringIn2.length > 0) {
      const { sendAdminEmail, planExpiringSoonEmailHtml } = await import("@/lib/email/sendAdminEmail");
      const { buildAutoLoginUrl } = await import("@/lib/email/autoLoginUrl");
      const { PLAN_LABELS } = await import("@/lib/billing/plans-config");
      const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
      const paymentMethods = await detectPaymentMethods(expiringIn2.map(r => r.id));
      const expiryDate = twoDaysFromNowStart.toLocaleDateString("es-CL", { day: "numeric", month: "long" });

      for (const r of expiringIn2) {
        if (!r.owner?.email) continue;
        const alreadySent = await prisma.emailLog.findFirst({
          where: { to: r.owner.email, purpose: "expiry_in_2_days", createdAt: { gte: twoDaysFromNowStart } },
        });
        if (alreadySent) continue;

        const paymentMethod = paymentMethods.get(r.id) ?? "online";
        const planLabel = PLAN_LABELS[r.plan as "GOLD" | "SILVER" | "PREMIUM"] || r.plan;
        const panelLink = buildAutoLoginUrl(baseUrl, r.owner.id) + `&redirect=/panel/mi-restaurante%3Frenew%3D1%26plan%3D${r.plan}`;
        try {
          await sendAdminEmail({
            to: r.owner.email,
            subject: `${r.name} · Tu plan ${planLabel} vence en 2 días`,
            html: planExpiringSoonEmailHtml({ restaurantName: r.name, planLabel, expiryDate, panelLink, paymentMethod }),
            purpose: "expiry_in_2_days",
          });
          expiringIn2EmailsSent++;
        } catch (e) { console.error("[diario] expiry_in_2_days email error:", e); }
      }
    }

    // Helper: detect payment method for a set of restaurant IDs
    async function detectPaymentMethods(restaurantIds: string[]): Promise<Map<string, "transfer" | "online">> {
      const manualLogs = await prisma.panelActivity.findMany({
        where: { restaurantId: { in: restaurantIds }, action: "manual_payment" },
        select: { restaurantId: true },
        distinct: ["restaurantId"],
      });
      const hasManual = new Set(manualLogs.map((l: any) => l.restaurantId));
      const map = new Map<string, "transfer" | "online">();
      for (const id of restaurantIds) map.set(id, hasManual.has(id) ? "transfer" : "online");
      return map;
    }

    // 4.7 Correo + WA "vence hoy" movido a /api/cron/expiry-notify (corre a las 16:00 Chile)

    // 4.7c Cobro automático — locales con tarjeta registrada (flowCustomerId) que vencen HOY
    const startOfToday = new Date(now); startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date(now); endOfToday.setHours(23, 59, 59, 999);
    let autoChargesInitiated = 0;
    const toAutoCharge = await prisma.restaurant.findMany({
      where: {
        subscriptionStatus: "ACTIVE",
        currentPeriodEnd: { gte: startOfToday, lte: endOfToday },
        flowCustomerId: { not: null },
        flowSubscriptionId: null,   // Con suscripción activa Flow cobra solo — no duplicar
        billingExempt: false,
        plan: { not: "FREE" },
      },
      select: {
        id: true, name: true, slug: true, plan: true,
        flowCustomerId: true, customPlanPriceNet: true, flowPlanId: true,
      },
    });
    if (toAutoCharge.length > 0) {
      const { flowPost } = await import("@/lib/billing/flow");
      const { FLOW_PLANS, grossOf, PLAN_LABELS } = await import("@/lib/billing/plans-config");
      const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
      for (const r of toAutoCharge) {
        const planKey = (r.plan as keyof typeof FLOW_PLANS);
        const planConfig = FLOW_PLANS[planKey];
        if (!planConfig) continue;
        const amountNet = r.customPlanPriceNet ?? planConfig.amountNet;
        const amountGross = grossOf(amountNet);
        const commerceOrder = `auto_${r.id.slice(-8)}_${Date.now().toString(36)}`;

        // Reserva atómica: solo procede si flowRegisterToken sigue NULL en este instante.
        // Protege contra ejecuciones paralelas del cron (Vercel puede disparar duplicados).
        const reserved = await prisma.restaurant.updateMany({
          where: { id: r.id, flowRegisterToken: null },
          data: { flowRegisterToken: `pending_${commerceOrder}` },
        });
        if (reserved.count === 0) {
          console.log(`[diario] Skip auto-charge ${r.name} — ya reservado por otra ejecución`);
          continue;
        }

        try {
          const charge = await flowPost<{ token: string; flowOrder: number }>(
            "/payment/createByCustomer",
            {
              customerId: r.flowCustomerId!,
              commerceOrder,
              subject: `${r.name} — Plan ${PLAN_LABELS[planKey as keyof typeof PLAN_LABELS] || planKey} (renovación)`,
              amount: amountGross,
              urlConfirmation: `${baseUrl}/api/billing/webhook`,
              urlReturn: `${baseUrl}/panel/mi-restaurante`,
            }
          );
          const savedToken = charge.flowOrder ? `${charge.token}|${charge.flowOrder}` : charge.token;
          await prisma.restaurant.update({
            where: { id: r.id },
            data: {
              pendingFlowPlanId: r.flowPlanId || planConfig.planId,
              flowRegisterToken: savedToken,
            },
          });
          autoChargesInitiated++;
          console.log(`[diario] Auto-charge iniciado: ${r.name} → ${amountGross} CLP (order=${commerceOrder})`);
        } catch (chargeErr: any) {
          // Si Flow falla, limpiar la reserva para que el próximo cron pueda reintentar
          await prisma.restaurant.updateMany({
            where: { id: r.id, flowRegisterToken: { startsWith: "pending_" } },
            data: { flowRegisterToken: null },
          });
          console.error(`[diario] Auto-charge falló para ${r.name}: ${chargeErr?.message}`);
        }
      }
    }

    // 4.8 Downgrade planes ACTIVE cuyo período ya venció hace más de 5 días (plazo de pago; Mi suscripción
    //     muestra «Tienes hasta el X para pagar» con el mismo plazo: PLAZO_DIAS en MiSuscripcion).
    // Excluir locales con flowCustomerId: el auto-charge del cron les da 1 día extra para que
    // llegue el webhook de confirmación antes de bajarlos.
    let activeExpiredDowngraded = 0;
    const expiredActive = await prisma.restaurant.findMany({
      where: {
        subscriptionStatus: "ACTIVE",
        currentPeriodEnd: { lt: new Date(startOfToday.getTime() - 5 * 864e5) },
        billingExempt: false,
        mpSubscriptionId: null,
        flowCustomerId: null,    // locales con tarjeta registrada se manejan por 4.7c
        plan: { not: "FREE" },
      },
      select: { id: true, name: true, slug: true },
    });
    if (expiredActive.length > 0) {
      await prisma.restaurant.updateMany({
        where: { id: { in: expiredActive.map(r => r.id) } },
        data: { subscriptionStatus: "NONE", plan: "FREE", currentPeriodEnd: null },
      });
      activeExpiredDowngraded = expiredActive.length;
      for (const r of expiredActive) {
        console.log(`[diario] Downgraded expired plan (next day cutoff): ${r.name} (${r.slug})`);
      }
    }

    // 4.9 Loyalty: expirar trials vencidos → NONE
    let loyaltyTrialsExpired = 0;
    const expiredLoyaltyTrials = await prisma.restaurant.findMany({
      where: { loyaltyStatus: "TRIALING", loyaltyTrialEndsAt: { lt: now }, billingExempt: false },
      select: { id: true, name: true },
    });
    if (expiredLoyaltyTrials.length > 0) {
      await prisma.restaurant.updateMany({
        where: { id: { in: expiredLoyaltyTrials.map(r => r.id) } },
        data: { loyaltyStatus: "NONE", loyaltyTrialEndsAt: null },
      });
      loyaltyTrialsExpired = expiredLoyaltyTrials.length;
    }

    // 4.10 Loyalty: bajar suscripciones ACTIVE vencidas → NONE
    let loyaltyExpiredDowngraded = 0;
    const expiredLoyaltyActive = await prisma.restaurant.findMany({
      where: { loyaltyStatus: "ACTIVE", loyaltyPeriodEnd: { lt: startOfToday }, billingExempt: false },
      select: { id: true, name: true },
    });
    if (expiredLoyaltyActive.length > 0) {
      await prisma.restaurant.updateMany({
        where: { id: { in: expiredLoyaltyActive.map(r => r.id) } },
        data: { loyaltyStatus: "NONE", loyaltyPeriodEnd: null },
      });
      loyaltyExpiredDowngraded = expiredLoyaltyActive.length;
    }

    // 4.10b Loyalty: notificaciones de cumpleaños automáticas
    let birthdayPushMembers = 0;
    try {
      const birthdayResult = await runBirthdayPushes();
      birthdayPushMembers = birthdayResult.members;
      if (birthdayResult.members > 0) {
        console.log(`[diario] Birthday pushes: ${birthdayResult.members} miembros en ${birthdayResult.restaurants} locales`);
      }
    } catch (e) {
      console.error("[diario] Birthday pushes error:", e);
    }

    // 4.11 Loyalty: bajar suscripciones CANCELED vencidas → NONE
    const expiredLoyaltyCanceled = await prisma.restaurant.findMany({
      where: { loyaltyStatus: "CANCELED", loyaltyPeriodEnd: { lt: now }, billingExempt: false },
      select: { id: true },
    });
    if (expiredLoyaltyCanceled.length > 0) {
      await prisma.restaurant.updateMany({
        where: { id: { in: expiredLoyaltyCanceled.map(r => r.id) } },
        data: { loyaltyStatus: "NONE", loyaltyPeriodEnd: null },
      });
    }

    // 5. Backfill translations for restaurants that failed during pipeline
    let translationsBackfilled = 0;
    try {
      const pending = await prisma.restaurant.findMany({
        where: { needsTranslation: true },
        select: { id: true, slug: true, name: true, logoUrl: true, qrToken: true,
          dishes: { where: { isActive: true, deletedAt: null }, select: { id: true }, take: 1 },
        },
        take: 5, // limit to 5 per cron to avoid timeouts
      });
      if (pending.length > 0) {
        const { translateAllForRestaurant } = await import("@/lib/ai/translateContent");
        for (const r of pending) {
          try {
            await translateAllForRestaurant(r.id);
            await prisma.restaurant.update({ where: { id: r.id }, data: { needsTranslation: false } });
            translationsBackfilled++;
            console.log(`[diario] Backfilled translations for ${r.slug}`);

            // Send pending "carta ready" email if lead exists and email wasn't sent
            const lead = await prisma.lead.findFirst({
              where: { generatedSlug: r.slug, cartaStatus: "READY" },
              select: { id: true, email: true, ownerName: true },
            });
            if (lead?.email) {
              try {
                const dishCount = await prisma.dish.count({ where: { restaurantId: r.id, isActive: true, deletedAt: null } });
                const cartaUrl = `https://quierocomer.com/qr/${r.slug}`;
                const { sendAdminEmail } = await import("@/lib/email/sendAdminEmail");
                const ownerName = lead.ownerName || "Hola";
                await sendAdminEmail({
                  to: lead.email,
                  subject: `Tu nueva carta ${r.name} está lista`,
                  purpose: "funnel_carta_ready",
                  html: `
                    <div style="font-family: system-ui, sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 20px;">
                      ${r.logoUrl ? `<img src="${r.logoUrl}" alt="${r.name}" style="height: 48px; margin-bottom: 20px; border-radius: 50%;" />` : `<img src="https://quierocomer.com/logo.png" alt="QuieroComer" style="width:24px;height:24px;margin-bottom:24px;" />`}
                      <h1 style="font-size: 24px; font-weight: 700; color: #1a1a1a; margin: 0 0 12px;">
                        ${ownerName}, tu carta está lista
                      </h1>
                      <p style="font-size: 15px; color: #555; line-height: 1.5; margin: 0 0 24px;">
                        Transformamos la carta de <strong>${r.name}</strong> en una experiencia digital.
                        Tiene ${dishCount} platos organizados y listos para que tus clientes los vean.
                      </p>
                      <a href="${`https://quierocomer.com/api/funnel/track/click?lid=${lead.id}&url=${encodeURIComponent(cartaUrl)}`}" style="display: inline-block; padding: 14px 32px; background: #E8A33D; color: #0e0e0e; font-size: 16px; font-weight: 800; text-decoration: none; border-radius: 12px;">
                        Ver mi carta →
                      </a>
                      <p style="font-size: 13px; color: #999; margin: 24px 0 0; line-height: 1.5;">
                        Este link es tu carta viva. Compártelo con tus clientes o imprímelo en un QR.
                      </p>
                      <img src="https://quierocomer.com/api/funnel/track/open?lid=${lead.id}" alt="" width="1" height="1" style="display:none" />
                    </div>
                  `,
                });
                await prisma.lead.update({ where: { id: lead.id }, data: { cartaStatus: "DELIVERED", deliveredAt: new Date() } });
                console.log(`[diario] Sent pending carta-ready email to ${lead.email} for ${r.slug}`);
              } catch (emailErr) {
                console.error(`[diario] Failed to send backfill email for ${r.slug}:`, emailErr);
              }
            }
          } catch (e) {
            console.error(`[diario] Translation backfill failed for ${r.slug}:`, e);
          }
        }
      }
    } catch (e) {
      console.error("[diario] Translation backfill error:", e);
    }

    // 5b. Auto-detect restaurants with untranslated dishes and mark them for backfill
    try {
      const untranslated = await prisma.$queryRaw<{ restaurantId: string }[]>`
        SELECT d."restaurantId", COUNT(*) as missing
        FROM "Dish" d
        WHERE d."isActive" = true
          AND d."deletedAt" IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM "DishTranslation" dt WHERE dt."dishId" = d.id AND dt.lang = 'en'
          )
        GROUP BY d."restaurantId"
        ORDER BY missing DESC
        LIMIT 20
      `;
      if (untranslated.length > 0) {
        const ids = untranslated.map(r => r.restaurantId);
        await prisma.restaurant.updateMany({
          where: { id: { in: ids }, needsTranslation: false },
          data: { needsTranslation: true },
        });
        if (ids.length > 0) console.log(`[diario] Marked ${ids.length} restaurants for translation sweep`);
      }
    } catch (e) {
      console.error("[diario] Translation sweep error:", e);
    }

    // 6. QR nudge email — a los 7 días de creado, si tiene <30 visitas
    let qrNudgeSent = 0;
    try {
      const nudgeWindowStart = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const nudgeWindowEnd = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // no más de 30 días atrás
      const nudgeLeads = await prisma.lead.findMany({
        where: {
          cartaStatus: "DELIVERED",
          deliveredAt: { lte: nudgeWindowStart, gte: nudgeWindowEnd },
          email: { not: "" },
        },
        select: { id: true, email: true, ownerName: true, localName: true, generatedSlug: true, events: true },
      });

      for (const lead of nudgeLeads) {
        const events = (lead.events as any[] | null) ?? [];
        if (events.some((e: any) => e.type === "qr_nudge_sent")) continue;

        const slug = lead.generatedSlug!;
        if (!slug) continue;

        // Solo enviar si el local tiene menos de 30 visitas
        const restaurant = await prisma.restaurant.findUnique({ where: { slug }, select: { id: true } });
        if (restaurant) {
          const visitCount = await prisma.pageHit.count({ where: { restaurantId: restaurant.id } });
          if (visitCount >= 30) continue;
        }

        const firstName = (lead.ownerName || "").split(" ")[0] || "Hola";
        const restaurantName = lead.localName || "";
        const openPixelUrl = `https://quierocomer.com/api/funnel/track/open?lid=${lead.id}&type=qr_nudge`;
        const clickTrackUrl = `https://quierocomer.com/api/funnel/track/click?lid=${lead.id}&url=${encodeURIComponent(`https://quierocomer.com/qr/generar/${slug}`)}`;

        try {
          await sendAdminEmail({
            to: lead.email,
            subject: `${firstName}, estás perdiendo ventas...`,
            purpose: "qr_nudge",
            html: qrNudgeEmailHtml({ ownerName: firstName, restaurantName, slug, openPixel: openPixelUrl, clickTrackUrl }),
          });

          await prisma.lead.update({
            where: { id: lead.id },
            data: { events: [...events, { type: "qr_nudge_sent", at: new Date().toISOString() }] },
          });

          qrNudgeSent++;
          console.log(`[diario] QR nudge sent to ${lead.email} (${restaurantName})`);
        } catch (e) {
          console.error(`[diario] QR nudge failed for ${lead.email}:`, e);
        }
      }
    } catch (e) {
      console.error("[diario] QR nudge error:", e);
    }

    // 7. Demo expiry — a los 14 días, pausar carta + enviar email
    let demosExpired = 0;
    try {
      const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
      const expiredDemos = await prisma.restaurant.findMany({
        where: {
          isDemo: true,
          createdAt: { lte: fourteenDaysAgo },
          billingExempt: false,
        },
        select: { id: true, name: true, slug: true, ownerId: true, owner: { select: { id: true, email: true, name: true } } },
      });

      const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
      for (const r of expiredDemos) {
        // Desactivar demo → la carta se pausa
        await prisma.restaurant.update({
          where: { id: r.id },
          data: { isDemo: false, subscriptionStatus: "NONE", plan: "FREE", trialEndsAt: now },
        });

        // Enviar email al dueño
        if (r.owner?.email) {
          const panelUrl = buildAutoLoginUrl(baseUrl, r.owner.id) +
            `&redirect=/panel/mi-restaurante%3Frenew%3D1%26plan%3DPREMIUM`;
          try {
            await sendAdminEmail({
              to: r.owner.email,
              subject: `Tu periodo de prueba de ${r.name} ha finalizado`,
              purpose: "demo_expired",
              html: demoExpiredEmailHtml({
                ownerName: r.owner.name || "Hola",
                restaurantName: r.name,
                panelUrl,
              }),
            });
          } catch (e) {
            console.error(`[diario] Demo expired email failed for ${r.owner.email}:`, e);
          }
        }

        demosExpired++;
        console.log(`[diario] Demo expired: ${r.name} (${r.slug})`);
      }
    } catch (e) {
      console.error("[diario] Demo expiry error:", e);
    }

    // 7. Auto-ocultar platos con cinta "Solo hoy" del día anterior.
    // Si un plato tiene dailyBadge: true al correr el cron de la mañana, significa
    // que fue marcado ayer (o antes) como promoción de un día y ya no debe mostrarse.
    let dailyBadgeHidden = 0;
    try {
      const expiredBadge = await prisma.dish.updateMany({
        where: { dailyBadge: true },
        data: { dailyBadge: false, hideFromOrdering: true },
      });
      dailyBadgeHidden = expiredBadge.count;
      if (dailyBadgeHidden > 0) console.log(`[diario] dailyBadge expired: ${dailyBadgeHidden} platos ocultados`);
    } catch (e) {
      console.error("[diario] dailyBadge expiry error:", e);
    }

    // 7b. 004 · Mi carta «Agotado hoy»: vuelve a estar disponible al día siguiente.
    try {
      const repuestos = await prisma.dish.updateMany({ where: { soldOutHoy: true }, data: { soldOut: false, soldOutHoy: false } });
      if (repuestos.count > 0) console.log(`[diario] Agotado hoy repuesto: ${repuestos.count} platos`);
    } catch (e) {
      console.error("[diario] soldOutHoy reset error:", e);
    }

    // 8. Compute daily stats snapshot for monitoring
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const [totalSessions, totalGuests, totalRegistered] = await Promise.all([
      prisma.session.count({ where: { startedAt: { gte: yesterday } } }),
      prisma.guestProfile.count(),
      prisma.guestProfile.count({ where: { linkedQrUserId: { not: null } } }),
    ]);

    const durationMs = Date.now() - start;

    // Log execution
    await prisma.cronLog.create({
      data: {
        jobName: "diario",
        status: "success",
        durationMs,
        details: {
          sessionsAbandoned: abandonedSessions.count,
          guestsUpdated,
          expiredTokensCleaned: expiredTokens.count,
          trialRemindersSent,
          trialsExpired,
          canceledDowngraded,
          expiringIn2EmailsSent,
          autoChargesInitiated,
          activeExpiredDowngraded,
          loyaltyTrialsExpired,
          loyaltyExpiredDowngraded,
          birthdayPushMembers,
          translationsBackfilled,
          qrNudgeSent,
          demosExpired,
          dailyBadgeHidden,
          automations: automationResults,
          dailySnapshot: {
            sessions24h: totalSessions,
            totalGuests,
            totalRegistered,
            conversionRate: totalGuests > 0 ? Math.round((totalRegistered / totalGuests) * 100) : 0,
          },
        },
      },
    });

    return NextResponse.json({
      ok: true,
      durationMs,
      sessionsAbandoned: abandonedSessions.count,
      guestsUpdated,
      expiredTokensCleaned: expiredTokens.count,
      trialRemindersSent,
      trialsExpired,
      expiringIn2EmailsSent,
      autoChargesInitiated,
      activeExpiredDowngraded,
      translationsBackfilled,
    });
  } catch (error) {
    const durationMs = Date.now() - start;
    const errorMsg = error instanceof Error ? error.message : "Unknown error";

    // Log error
    await prisma.cronLog.create({
      data: {
        jobName: "diario",
        status: "error",
        durationMs,
        error: errorMsg,
      },
    }).catch(() => {});

    console.error("Cron diario error:", error);
    return NextResponse.json({ error: errorMsg }, { status: 500 });
  }
}

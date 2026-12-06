import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { flowPost } from "@/lib/billing/flow";
import { calculateMonthlyTotal } from "@/lib/billing/subscription-helpers";
import { PREFIJO_TARJETA, clienteDeMarca, aplicarCobroAutomatico } from "@/lib/billing/autopago";

export const maxDuration = 60;
const DIA = 24 * 60 * 60 * 1000;
const REINTENTO_DIAS = 7; // si la tarjeta falla, se reintenta 1 vez al día durante 7 días

/**
 * GET /api/cron/autopago — cobra cada mes los planes por módulos con pago automático.
 * Para cada sucursal marcada («card:…») cuyo período vence hoy o ya venció:
 *  - Un solo intento por día y por período (se registra antes de cobrar → nunca cobra dos veces).
 *  - Si un intento anterior quedó pendiente, primero se consulta su estado en Flow.
 *  - Pagado (estado 2 en Flow) → +30 días desde el fin del período y el pago queda en su historial.
 *  - Rechazado → «Pago pendiente»; tras 7 días sin éxito se quita el pago automático y sigue el
 *    camino normal de cobro manual (recordatorios y pausa por no pago).
 */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const now = new Date();
  const rs = await prisma.restaurant.findMany({
    where: { flowSubscriptionId: { startsWith: PREFIJO_TARJETA }, billingExempt: false, currentPeriodEnd: { lte: new Date(now.getTime() + 26 * 60 * 60 * 1000) } },
    select: { id: true, name: true, flowSubscriptionId: true, currentPeriodEnd: true, subscriptionStatus: true },
    take: 200,
  });
  const out: { id: string; r: string }[] = [];

  for (const r of rs) {
    try {
      const periodo = r.currentPeriodEnd!.toISOString();
      const intentos = await prisma.panelActivity.findMany({
        where: { restaurantId: r.id, action: "autopago_cobro", details: { path: ["periodo"], equals: periodo } },
        orderBy: { createdAt: "desc" },
      });
      // ¿Algún intento de este período ya quedó pagado o está en proceso? Se revisa en Flow.
      let pagado: { flowOrder: number; monto: number } | null = null;
      let enProceso = false;
      for (const it of intentos) {
        const d = it.details as { flowOrder?: number; monto?: number };
        if (!d.flowOrder) continue;
        const st = await flowPost<{ status: number }>("/payment/getStatusByFlowOrder", { flowOrder: d.flowOrder }).catch(() => null);
        if (st?.status === 2) { pagado = { flowOrder: d.flowOrder, monto: d.monto || 0 }; break; }
        if (st?.status === 1 || !st) enProceso = true;
      }
      if (!pagado && (enProceso || intentos.some((i) => +i.createdAt > now.getTime() - 20 * 60 * 60 * 1000))) { out.push({ id: r.id, r: "esperando" }); continue; }

      if (!pagado) {
        const vencido = now.getTime() - r.currentPeriodEnd!.getTime();
        if (vencido > REINTENTO_DIAS * DIA) {
          await prisma.restaurant.update({ where: { id: r.id }, data: { flowSubscriptionId: null } });
          await prisma.panelActivity.create({ data: { restaurantId: r.id, action: "autopago_desactivado", details: { motivo: "tarjeta rechazada 7 días" } } });
          out.push({ id: r.id, r: "desactivado" }); continue;
        }
        const tot = await calculateMonthlyTotal(r.id);
        if (tot.totalGross < 350) { out.push({ id: r.id, r: "sin monto" }); continue; }
        const commerceOrder = `auto_${r.id.slice(-8)}_${Date.now().toString(36)}`;
        // Se registra ANTES de cobrar: si algo se corta a mitad, el próximo día no se vuelve a cobrar a ciegas.
        const reg = await prisma.panelActivity.create({ data: { restaurantId: r.id, action: "autopago_cobro", details: { periodo, commerceOrder, monto: tot.totalGross } } });
        // Mismo método que ya usa el cobro automático de los planes antiguos (cron diario):
        // cobra a la tarjeta registrada del cliente y Flow confirma en urlConfirmation.
        const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
        const res = await flowPost<{ token?: string; flowOrder?: number }>("/payment/createByCustomer", {
          customerId: clienteDeMarca(r.flowSubscriptionId!), commerceOrder, subject: `${r.name} — Mensualidad QuieroComer`, amount: tot.totalGross,
          urlConfirmation: `${baseUrl}/api/billing/autopago/confirm`, urlReturn: `${baseUrl}/panel/suscripcion`,
        }).catch((e: unknown) => { console.error("[cron/autopago] createByCustomer", r.id, e instanceof Error ? e.message : e); return null; });
        if (res?.flowOrder) {
          await prisma.panelActivity.update({ where: { id: reg.id }, data: { details: { periodo, commerceOrder, monto: tot.totalGross, flowOrder: res.flowOrder } } });
          const st = await flowPost<{ status: number }>("/payment/getStatusByFlowOrder", { flowOrder: res.flowOrder }).catch(() => null);
          if (st?.status === 2) pagado = { flowOrder: res.flowOrder, monto: tot.totalGross };
        }
        if (!pagado) {
          if (r.subscriptionStatus === "ACTIVE" && r.currentPeriodEnd! <= now) await prisma.restaurant.update({ where: { id: r.id }, data: { subscriptionStatus: "PAST_DUE" } });
          out.push({ id: r.id, r: res?.flowOrder ? "pendiente o rechazado" : "error" }); continue;
        }
      }

      await aplicarCobroAutomatico(r.id, pagado.flowOrder, pagado.monto);
      out.push({ id: r.id, r: "pagado" });
    } catch (e: unknown) {
      console.error("[cron/autopago]", r.id, e instanceof Error ? e.message : e);
      out.push({ id: r.id, r: "error" });
    }
  }
  return NextResponse.json({ ok: true, revisadas: rs.length, out });
}

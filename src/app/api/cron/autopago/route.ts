import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { flowPost } from "@/lib/billing/flow";
import { calculateMonthlyTotal } from "@/lib/billing/subscription-helpers";
import { pctMultisucursal } from "@/lib/billing/multisucursal";
import { AP_COBRO, AP_MAX_INTENTOS, esAntiguo, inscripciones, revisarCobro } from "@/lib/billing/autopago";

/**
 * Cron — pago automático por módulos (13:00 UTC, una vez al día).
 *
 * Cobra con la tarjeta registrada (/payment/createByCustomer) el total del mes de cada local
 * inscrito, cuando su período vence en las próximas 48 horas (dos oportunidades antes de vencer).
 * Detalles y reglas para no chocar con el sistema antiguo: src/lib/billing/autopago.ts
 *
 * ?simular=1 → solo muestra qué haría, sin cobrar.
 */
export const maxDuration = 60;
const H = 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const simular = req.nextUrl.searchParams.get("simular") === "1";
  const now = new Date();
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
  const ins = await inscripciones();
  const out: { local: string; accion: string; detalle?: string }[] = [];

  for (const [rid, insc] of ins) {
    const r = await prisma.restaurant.findUnique({
      where: { id: rid },
      select: { id: true, name: true, subscriptionStatus: true, currentPeriodEnd: true, billingExempt: true, flowSubscriptionId: true, flowCustomerId: true, billingCustomPrice: true },
    });
    if (!r) continue;
    const nota = (accion: string, detalle?: string) => out.push({ local: r.name, accion, detalle });
    // El sistema antiguo manda sobre estos locales: no tocarlos.
    if (esAntiguo(r)) { nota("omitido", "lo maneja el pago automático anterior"); continue; }
    if (r.billingExempt) { nota("omitido", "exento"); continue; }
    if (r.subscriptionStatus !== "ACTIVE" || !r.currentPeriodEnd) { nota("omitido", `estado ${r.subscriptionStatus}`); continue; }
    const fin = new Date(r.currentPeriodEnd);
    const faltan = (fin.getTime() - now.getTime()) / H;
    if (faltan > 48 || faltan < -20) { nota("sin cobro hoy", `vence ${fin.toISOString().slice(0, 10)}`); continue; }

    try {
      const periodo = fin.toISOString().slice(0, 10).replace(/-/g, "");
      const previos = await prisma.panelActivity.findMany({
        where: { restaurantId: rid, action: { in: [AP_COBRO, "autopago_error"] }, details: { path: ["periodo"], equals: periodo } },
        orderBy: { createdAt: "asc" },
      });
      // Cobros anteriores de este mismo período: si alguno está pagado o pendiente, no se cobra de nuevo.
      let bloqueado: string | null = null;
      for (const p of previos.filter((x) => x.action === AP_COBRO)) {
        const token = (p.details as { token?: string }).token;
        if (!token) continue;
        const st = simular ? 1 : await revisarCobro(token);
        if (st === 2) { bloqueado = "ya pagado"; break; }
        if (st === 1) { bloqueado = "cobro pendiente en Flow"; break; }
      }
      if (bloqueado) { nota("omitido", bloqueado); continue; }
      if (previos.length >= AP_MAX_INTENTOS) { nota("omitido", `${previos.length} intentos fallidos este período`); continue; }

      const tot0 = await calculateMonthlyTotal(rid);
      // Descuento multisucursal (dueño, dic 2026): esta + las otras sucursales del dueño al día. Mismo % que el pago
      // en línea. Solo cambia el monto; precio especial negociado no lleva descuento.
      const multi = r.billingCustomPrice == null ? await pctMultisucursal([rid]) : { pct: 0, n: 1 };
      const tot = multi.pct > 0 ? { ...tot0, totalNet: Math.round(tot0.totalNet * (1 - multi.pct / 100)), totalGross: Math.round(tot0.totalGross * (1 - multi.pct / 100)) } : tot0;
      if (tot.totalGross < 350) { nota("omitido", "monto muy bajo"); continue; }
      const intento = previos.length + 1;
      if (simular) { nota("cobraría", `$${tot.totalGross}${multi.pct ? ` (−${multi.pct}% multisucursal)` : ""} · intento ${intento}`); continue; }

      // commerceOrder único por local + período + intento: Flow rechaza uno repetido.
      const commerceOrder = `ap_${rid.slice(-10)}_${periodo}_${intento}`;
      try {
        const c = await flowPost<{ token: string; flowOrder?: number; status?: number }>("/payment/createByCustomer", {
          customerId: insc.customerId,
          commerceOrder,
          subject: `${r.name} — Mensualidad QuieroComer (pago automático)`,
          amount: tot.totalGross,
          urlConfirmation: `${baseUrl}/api/billing/autopago/confirm`,
          urlReturn: `${baseUrl}/panel/suscripcion`,
        });
        await prisma.panelActivity.create({
          data: { restaurantId: rid, action: AP_COBRO, details: { token: c.token, flowOrder: c.flowOrder ?? null, commerceOrder, periodo, intento, amountNet: tot.totalNet, amountGross: tot.totalGross, ...(multi.pct > 0 ? { dctoMultisucursal: multi.pct, sucursalesMulti: multi.n } : {}) } },
        });
        // Si Flow ya lo cobró al instante, revisarCobro lo aplica de inmediato (el aviso de Flow también lo haría).
        let st: number | null = null;
        try { st = await revisarCobro(c.token); } catch {}
        nota("cobro enviado", `$${tot.totalGross} · intento ${intento} · status ${st ?? "?"}`);
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        await prisma.panelActivity.create({ data: { restaurantId: rid, action: "autopago_error", details: { periodo, intento, commerceOrder, error: msg.slice(0, 300) } } });
        nota("error", msg);
      }
    } catch (e: unknown) {
      nota("error", e instanceof Error ? e.message : String(e));
    }
  }
  console.log("[cron/autopago]", JSON.stringify(out));
  return NextResponse.json({ ok: true, simular, inscritos: ins.size, resultados: out });
}

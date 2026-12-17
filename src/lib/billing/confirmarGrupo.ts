// Confirmación del pago conjunto de varias sucursales hecho en Flow (iniciado en /api/billing/group-pay).
// Igual que el pago de una sucursal (confirmarPlan.ts), la usan tres caminos para que un pago nunca quede
// sin registrar (Kojo, 10 dic 2026: Flow cobró, el aviso falló y las sucursales siguieron vencidas):
//   1. El aviso de Flow (POST /api/billing/group-pay/confirm).
//   2. El regreso del cliente desde Flow (/api/billing/group-pay/return).
//   3. El cron que revisa los pagos iniciados sin confirmar (/api/cron/pagos-pendientes).
// Idempotente por sucursal: un candado «pagogrupo:<token>:<restaurantId>» evita extenderla dos veces.
import { prisma } from "@/lib/prisma";
import { flowGet } from "@/lib/billing/flow";
import { type ItemSel, aplicarItems } from "@/lib/billing/grupo-items";

const DIA = 864e5;
export const ACCION_GRUPO = "group_payment_pending";

export type ResultadoGrupo =
  | { ok: true; estado: "confirmado" | "repetido"; sucursales: number }
  | { ok: false; estado: "no_pagado" | "sin_pendiente"; flowStatus?: number };

export async function confirmarPagoGrupo(token: string): Promise<ResultadoGrupo> {
  const pendientes = await prisma.panelActivity.findMany({ where: { action: ACCION_GRUPO, details: { path: ["token"], equals: token } } });
  if (!pendientes.length) return { ok: false, estado: "sin_pendiente" };
  const hechas = new Set(
    (await prisma.panelActivity.findMany({ where: { action: "payment_received", details: { path: ["token"], equals: token } }, select: { restaurantId: true } }))
      .map((x) => x.restaurantId),
  );
  const faltan = pendientes.filter((p) => !hechas.has(p.restaurantId));
  if (!faltan.length) return { ok: true, estado: "repetido", sucursales: 0 };

  // Flow solo acepta GET en /payment/getStatus (con POST responde error y el pago nunca se confirmaba).
  const payment = await flowGet<{ status: number; commerceOrder: string; amount: number }>("/payment/getStatus", { token });
  if (payment.status !== 2) return { ok: false, estado: "no_pagado", flowStatus: payment.status };

  const now = new Date();
  let n = 0;
  for (const p of faltan) {
    const llave = `pagogrupo:${token}:${p.restaurantId}`;
    try { await prisma.platformSetting.create({ data: { key: llave, value: JSON.stringify({ at: now.toISOString() }) } }); }
    catch { continue; } // otro camino ya la está procesando
    try {
      const d = p.details as { amountNet?: number; amountGross?: number; sucursales?: number; commerceOrder?: string; items?: ItemSel[]; prorrateo?: boolean; hasta?: string };
      const r = await prisma.restaurant.findUnique({ where: { id: p.restaurantId }, select: { subscriptionStatus: true, currentPeriodEnd: true } });
      if (!r) continue;
      // Si en el pago se cambió el plan de esta sucursal, se aplica ahora que está pagado.
      if (Array.isArray(d.items)) await aplicarItems(p.restaurantId, d.items);
      // Cambio de plan pagado por los días que quedan (prorrateo): se aplica y el período sigue igual.
      if (d.prorrateo) {
        await prisma.restaurant.update({ where: { id: p.restaurantId }, data: { lastPaymentAt: now } });
        await prisma.panelActivity.create({
          data: {
            restaurantId: p.restaurantId, action: "payment_received",
            details: {
              token, commerceOrder: d.commerceOrder || payment.commerceOrder, amountNet: d.amountNet || 0, amountGross: d.amountGross || 0,
              plan: "Cambio de plan · días que quedan del mes", method: "Pago online", periodEnd: r.currentPeriodEnd?.toISOString() || d.hasta || null, source: "group",
            },
          },
        });
        n++;
        continue;
      }
      const fin = r.currentPeriodEnd ? new Date(r.currentPeriodEnd) : null;
      const base = r.subscriptionStatus === "ACTIVE" && fin && fin > now ? fin : now;
      const periodEnd = new Date(base.getTime() + 30 * DIA);
      await prisma.restaurant.update({
        where: { id: p.restaurantId },
        data: { subscriptionStatus: "ACTIVE", isActive: true, orderingEnabled: true, currentPeriodEnd: periodEnd, lastPaymentAt: now },
      });
      await prisma.billingSubscription.updateMany({ where: { restaurantId: p.restaurantId, status: "TRIALING" }, data: { status: "ACTIVE" } });
      await prisma.panelActivity.create({
        data: {
          restaurantId: p.restaurantId, action: "payment_received",
          details: {
            token, commerceOrder: d.commerceOrder || payment.commerceOrder, amountNet: d.amountNet || 0, amountGross: d.amountGross || 0,
            plan: (d.sucursales || 1) > 1 ? `Mensualidad · pago conjunto de ${d.sucursales} sucursales` : "Mensualidad",
            method: "Pago online", periodEnd: periodEnd.toISOString(), source: "group",
          },
        },
      });
      n++;
    } catch (e) {
      // Se suelta el candado para que el próximo intento (regreso o cron) la vuelva a procesar.
      await prisma.platformSetting.delete({ where: { key: llave } }).catch(() => {});
      throw e;
    }
  }
  return { ok: true, estado: "confirmado", sucursales: n };
}

/** Al volver el cliente desde Flow: confirma de una vez. */
export async function retornoGrupo(token: string): Promise<"ok" | "pendiente" | "error"> {
  try {
    const r = await confirmarPagoGrupo(token);
    if (r.ok) return "ok";
    if (r.estado === "no_pagado" && r.flowStatus !== 1) return "error"; // rechazado o anulado
  } catch (e) { console.error("[group-pay/return]", e); }
  return "pendiente"; // Flow aún no lo confirma, o falló nuestra confirmación: el cron lo reintenta
}

/** Cron: revisa los pagos conjuntos de los últimos 3 días que no quedaron confirmados. */
export async function revisarPagosGrupo() {
  const desde = new Date(Date.now() - 3 * DIA);
  const pend = await prisma.panelActivity.findMany({
    where: { action: ACCION_GRUPO, createdAt: { gte: desde, lte: new Date(Date.now() - 2 * 60e3) } },
    select: { details: true }, take: 300,
  });
  const tokens = [...new Set(pend.map((p) => (p.details as { token?: string } | null)?.token).filter((t): t is string => !!t))];
  const res = { revisados: 0, confirmados: 0, errores: 0 };
  for (const t of tokens) {
    res.revisados++;
    try { const r = await confirmarPagoGrupo(t); if (r.ok && r.estado === "confirmado") res.confirmados++; }
    catch (e) { res.errores++; console.error("[pagos-grupo]", t, e); }
  }
  return res;
}

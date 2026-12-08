// Confirmación de un pago de plan hecho en Flow (iniciado en /api/billing/plan/pagar).
// La usan tres caminos, para que un pago nunca quede sin registrar (Horus, 8 dic 2026: Flow cobró y el
// aviso falló):
//   1. El aviso de Flow (POST /api/billing/plan/confirmar).
//   2. El regreso del cliente desde Flow (/api/billing/subscription-pay/return).
//   3. El cron que revisa los pagos iniciados sin confirmar (/api/cron/pagos-pendientes).
// Es idempotente: un candado por token (PlatformSetting «pagoplan:<token>») evita procesarlo dos veces.
// Si el mismo local ya tenía un pago de plan confirmado en las últimas 6 horas, el segundo se registra como
// posible duplicado (no extiende el período) para revisarlo y devolverlo desde Flow.
import { prisma } from "@/lib/prisma";
import { flowGet } from "@/lib/billing/flow";
import { ACCION_PENDIENTE, aplicarItems, guardarCombo, type ItemPlan } from "@/lib/billing/planNuevo";
import { marcarPromoAplicada } from "@/lib/billing/promo";

const DIA = 864e5;

export type ResultadoPlan =
  | { ok: true; estado: "confirmado" | "repetido" | "duplicado"; restaurantId?: string }
  | { ok: false; estado: "no_pagado" | "sin_pendiente" | "no_encontrado"; flowStatus?: number };

export async function confirmarPagoPlan(token: string): Promise<ResultadoPlan> {
  const ya = await prisma.panelActivity.count({ where: { action: { in: ["payment_received", "payment_duplicado"] }, details: { path: ["token"], equals: token } } });
  if (ya) return { ok: true, estado: "repetido" };

  const pending = await prisma.panelActivity.findFirst({
    where: { action: ACCION_PENDIENTE, details: { path: ["token"], equals: token } },
    orderBy: { createdAt: "desc" },
  });
  if (!pending) return { ok: false, estado: "sin_pendiente" };

  // Flow solo acepta GET en /payment/getStatus (con POST respondía error y el pago nunca se confirmaba).
  const payment = await flowGet<{ status: number; commerceOrder: string; amount: number }>("/payment/getStatus", { token });
  if (payment.status !== 2) return { ok: false, estado: "no_pagado", flowStatus: payment.status };

  // Candado: si otro camino lo está procesando (o ya lo procesó), no se repite.
  try { await prisma.platformSetting.create({ data: { key: `pagoplan:${token}`, value: JSON.stringify({ at: new Date().toISOString() }) } }); }
  catch { return { ok: true, estado: "repetido" }; }

  const d = pending.details as { items: ItemPlan[]; combo: number; promo?: number; tipo: "anual" | "mes" | "prorrateo"; chargeNet: number; chargeGross: number; commerceOrder: string };
  const restaurantId = pending.restaurantId;
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { currentPeriodEnd: true, subscriptionStatus: true } });
  if (!r) return { ok: false, estado: "no_encontrado" };

  const detalle = {
    token, commerceOrder: d.commerceOrder || payment.commerceOrder, amountNet: d.chargeNet, amountGross: d.chargeGross,
    plan: d.tipo === "anual" ? "Plan anual" : d.tipo === "prorrateo" ? "Cambio de plan" : "Mensualidad",
    method: "Pago online", source: "plan",
  };

  const reciente = await prisma.panelActivity.findFirst({
    where: { restaurantId, action: "payment_received", createdAt: { gte: new Date(Date.now() - 6 * 3600e3) }, details: { path: ["source"], equals: "plan" } },
    select: { id: true },
  });
  if (reciente) {
    await prisma.panelActivity.create({ data: { restaurantId, action: "payment_duplicado", details: { ...detalle, nota: "Segundo pago del plan en menos de 6 horas: revisar y devolver en Flow si corresponde." } } });
    return { ok: true, estado: "duplicado", restaurantId };
  }

  await aplicarItems(restaurantId, d.items);
  await guardarCombo(restaurantId, d.combo || 0);
  await marcarPromoAplicada(restaurantId, d.promo || 0);
  await prisma.billingSubscription.updateMany({ where: { restaurantId, status: "TRIALING" }, data: { status: "ACTIVE" } });

  const now = new Date();
  const fin = r.currentPeriodEnd ? new Date(r.currentPeriodEnd) : null;
  const base = fin && fin > now && r.subscriptionStatus !== "TRIALING" ? fin : now;
  const periodEnd = d.tipo === "prorrateo" && fin && fin > now ? fin : new Date(base.getTime() + (d.tipo === "anual" ? 365 : 30) * DIA);
  await prisma.restaurant.update({
    where: { id: restaurantId },
    data: { subscriptionStatus: "ACTIVE", isActive: true, orderingEnabled: true, currentPeriodEnd: periodEnd, lastPaymentAt: now },
  });
  await prisma.panelActivity.create({ data: { restaurantId, action: "payment_received", details: { ...detalle, periodEnd: periodEnd.toISOString() } } });
  return { ok: true, estado: "confirmado", restaurantId };
}

/** Revisa los pagos de plan iniciados en los últimos 3 días que no quedaron confirmados. */
export async function revisarPagosPendientes() {
  const desde = new Date(Date.now() - 3 * DIA);
  const pendientes = await prisma.panelActivity.findMany({
    where: { action: ACCION_PENDIENTE, createdAt: { gte: desde, lte: new Date(Date.now() - 2 * 60e3) } },
    select: { details: true }, orderBy: { createdAt: "asc" }, take: 200,
  });
  const res = { revisados: 0, confirmados: 0, duplicados: 0, errores: 0 };
  for (const p of pendientes) {
    const token = (p.details as { token?: string } | null)?.token;
    if (!token) continue;
    const listo = await prisma.platformSetting.findUnique({ where: { key: `pagoplan:${token}` }, select: { key: true } });
    if (listo) continue;
    res.revisados++;
    try {
      const r = await confirmarPagoPlan(token);
      if (r.ok && r.estado === "confirmado") res.confirmados++;
      if (r.ok && r.estado === "duplicado") res.duplicados++;
    } catch (e) { res.errores++; console.error("[pagos-pendientes]", token, e); }
  }
  return res;
}

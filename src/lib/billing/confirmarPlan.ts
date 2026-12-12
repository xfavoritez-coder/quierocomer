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
import { sendAdminEmail } from "@/lib/email/sendAdminEmail";
import { registrarSolicitudApp } from "@/lib/billing/solicitudApp";

const DIA = 864e5;
/** A quién le llegan las alertas de pagos que no se pudieron activar solos (pedido del dueño, dic 2026). */
const ALERTA_PAGOS = "xfavoritez@gmail.com";
/** Minutos sin activarse antes de avisar (el cron corre cada 10: si pasó de 15, algo falla). */
const MIN_ALERTA = 15;
export const ACCION_RETORNO = "plan_pago_retorno";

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
    await alertar(token, restaurantId, "Pago duplicado", `El local pagó dos veces su plan en menos de 6 horas. El segundo pago (${detalle.commerceOrder}, $${Number(d.chargeGross || 0).toLocaleString("es-CL")}) NO extendió su período: revísalo y devuélvelo en Flow si corresponde.`).catch(() => {});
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
  await registrarSolicitudApp(restaurantId, d.items); // si pagó la app: nos avisa por correo (nunca falla)
  return { ok: true, estado: "confirmado", restaurantId };
}

/** Correo de alerta al dueño de QuieroComer (una sola vez por token y motivo). */
async function alertar(token: string, restaurantId: string, motivo: string, texto: string) {
  try { await prisma.platformSetting.create({ data: { key: `alertapago:${motivo}:${token}`, value: JSON.stringify({ at: new Date().toISOString() }) } }); }
  catch { return; } // ya se avisó
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { name: true, slug: true } }).catch(() => null);
  const nombre = r?.name || restaurantId;
  const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
  await sendAdminEmail({
    to: ALERTA_PAGOS, purpose: "alerta_pago",
    subject: `⚠️ ${motivo}: ${nombre}`,
    html: `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#57534E;line-height:1.5">
      <h2 style="margin:0 0 8px">${esc(motivo)} · ${esc(nombre)}</h2>
      <p>${esc(texto)}</p>
      <p style="font-size:13px;color:#78716C">Token de Flow: ${esc(token)}<br>Local: ${esc(r?.slug || "")} (${esc(restaurantId)})</p>
      <p><a href="https://quierocomer.com/admin" style="color:#B45309;font-weight:bold">Abrir el superadmin</a></p>
    </body></html>`,
  });
}

/** ¿El local registró algún pago (Flow, superadmin o activación) después de `desde`? */
async function pagoPosterior(restaurantId: string, desde: Date): Promise<boolean> {
  const [r, pago] = await Promise.all([
    prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { lastPaymentAt: true } }).catch(() => null),
    prisma.panelActivity.findFirst({ where: { restaurantId, action: { in: ["payment_received", "payment_duplicado"] }, createdAt: { gte: desde } }, select: { id: true } }).catch(() => null),
  ]);
  return !!pago || (!!r?.lastPaymentAt && r.lastPaymentAt >= desde);
}

/** Al volver el cliente desde Flow: confirma y deja anotado qué respondió Flow (para avisarle y para alertar). */
export async function registrarRetorno(token: string): Promise<"ok" | "pendiente" | "error" | "ajeno"> {
  let resultado: ResultadoPlan | null = null;
  let fallo: string | null = null;
  try { resultado = await confirmarPagoPlan(token); } catch (e) { fallo = e instanceof Error ? e.message : String(e); }
  if (resultado && !resultado.ok && resultado.estado === "sin_pendiente") return "ajeno"; // no es un pago de plan
  const pending = await prisma.panelActivity.findFirst({ where: { action: ACCION_PENDIENTE, details: { path: ["token"], equals: token } }, select: { restaurantId: true } }).catch(() => null);
  if (pending) {
    await prisma.panelActivity.create({
      data: { restaurantId: pending.restaurantId, action: ACCION_RETORNO, details: { token, estado: resultado?.estado ?? "error", flowStatus: resultado && !resultado.ok ? resultado.flowStatus ?? null : null, ...(fallo ? { fallo: fallo.slice(0, 300) } : {}) } },
    }).catch(() => {});
  }
  if (resultado?.ok) return "ok";
  if (resultado && resultado.estado === "no_pagado" && resultado.flowStatus !== 1) return "error"; // rechazado o anulado
  return "pendiente"; // Flow aún no lo confirma, o nuestra confirmación falló: se reintenta sola
}

/** ¿El local tiene un pago que volvió de Flow y aún no se activa? Lo reintenta de paso (para el aviso en vivo). */
export async function pagoEnProceso(restaurantId: string): Promise<{ estado: "confirmado" | "procesando" | "rechazado"; desde?: string } | null> {
  const ret = await prisma.panelActivity.findFirst({
    where: { restaurantId, action: ACCION_RETORNO, createdAt: { gte: new Date(Date.now() - 2 * 3600e3) } },
    orderBy: { createdAt: "desc" }, select: { details: true, createdAt: true },
  });
  const d = ret?.details as { token?: string; estado?: string } | null;
  if (!ret || !d?.token || d.estado === "confirmado" || d.estado === "repetido" || d.estado === "duplicado") return null;
  const listo = await prisma.platformSetting.findUnique({ where: { key: `pagoplan:${d.token}` }, select: { key: true } });
  if (listo) return { estado: "confirmado" };
  try {
    const r = await confirmarPagoPlan(d.token);
    if (r.ok) return { estado: "confirmado" };
    if (r.estado === "no_pagado" && r.flowStatus !== 1) return { estado: "rechazado" };
  } catch { /* se reintenta en la próxima consulta y en el cron */ }
  return { estado: "procesando", desde: ret.createdAt.toISOString() };
}

/** Revisa los pagos de plan iniciados en los últimos 3 días que no quedaron confirmados (cron cada 10 min).
 *  Si uno lleva más de 15 minutos sin activarse estando pagado (o con el cliente de vuelta esperando), avisa por correo. */
export async function revisarPagosPendientes() {
  const desde = new Date(Date.now() - 3 * DIA);
  const pendientes = await prisma.panelActivity.findMany({
    where: { action: ACCION_PENDIENTE, createdAt: { gte: desde, lte: new Date(Date.now() - 2 * 60e3) } },
    select: { details: true, restaurantId: true, createdAt: true }, orderBy: { createdAt: "asc" }, take: 200,
  });
  const res = { revisados: 0, confirmados: 0, duplicados: 0, errores: 0, alertas: 0 };
  for (const p of pendientes) {
    const token = (p.details as { token?: string } | null)?.token;
    if (!token) continue;
    const listo = await prisma.platformSetting.findUnique({ where: { key: `pagoplan:${token}` }, select: { key: true } });
    if (listo) continue;
    res.revisados++;
    let motivo = ""; // si queda con texto: pagado (o el cliente volvió) pero sin activarse hace más de 15 min
    try {
      const r = await confirmarPagoPlan(token);
      if (r.ok && r.estado === "confirmado") res.confirmados++;
      if (r.ok && r.estado === "duplicado") res.duplicados++;
      if (!r.ok && r.estado === "no_pagado" && r.flowStatus === 1) {
        const volvio = await prisma.panelActivity.findFirst({ where: { action: ACCION_RETORNO, details: { path: ["token"], equals: token } }, select: { createdAt: true } });
        if (volvio && Date.now() - +volvio.createdAt >= MIN_ALERTA * 60e3) motivo = "El cliente volvió desde Flow hace más de 15 minutos y Flow todavía muestra el pago como pendiente.";
      }
    } catch (e) {
      res.errores++;
      console.error("[pagos-pendientes]", token, e);
      if (Date.now() - +p.createdAt >= MIN_ALERTA * 60e3) motivo = `No pudimos confirmar el pago: ${e instanceof Error ? e.message : String(e)}`.slice(0, 400);
    }
    // Kojo Sushi, 12 dic 2026: llegó «Pago sin activar» (Flow /payment/getStatus 500) pero el local sí había pagado.
    // Era otro intento de pago del mismo local que quedó abandonado (Flow responde 500 a esos tokens); el pago real
    // entró con otro token o a mano. Si el local registró un pago después de iniciar este, no se alerta.
    if (motivo && (await pagoPosterior(p.restaurantId, p.createdAt))) motivo = "";
    if (motivo) await alertar(token, p.restaurantId, "Pago sin activar", `${motivo} Revisa la orden en Flow y, si está pagada, el plan del local.`).then(() => { res.alertas++; }).catch(() => {});
  }
  return res;
}

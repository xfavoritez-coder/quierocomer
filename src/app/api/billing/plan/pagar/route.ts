import { NextRequest, NextResponse } from "next/server";
import { bloquearDemoReq } from "@/lib/cuentaDemo";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess } from "@/lib/ecommerce/panelAuth";
import { flowPost, safeFlowEmail } from "@/lib/billing/flow";
import { calculateMonthlyTotal } from "@/lib/billing/subscription-helpers";
import { getPricing } from "@/lib/pricing";
import { calcular, cobrosAlContratar, idConfig } from "@/lib/precios/catalogo";
import { getPromo, marcarPromoAplicada } from "@/lib/billing/promo";
import { bonosDe } from "@/lib/billing/bonos";
import { pctMultisucursal } from "@/lib/billing/multisucursal";
import { ACCION_PENDIENTE, IVA, aplicarItems, descuentoEsNuestro, guardarCombo, itemsDe, limpiarSeleccion } from "@/lib/billing/planNuevo";

const DIA = 864e5;

/**
 * POST /api/billing/plan/pagar — vitrina nueva de Mi suscripción.
 * Body: { restaurantId, seleccion: { planes, modulos, anual }, modo: "cambio" | "pagar" }
 * - Anual: cobra el año (total mensual con combo − 20%) y el dominio va gratis. Suma 365 días.
 * - Mensual con cambios: si sube, cobra la diferencia por los días que quedan (o el mes completo si no hay
 *   período vigente); si baja, se guarda para el próximo cobro. Primera vez sin prueba usada: 7 días gratis.
 * - modo "pagar" (sin cambios): cobra el mes completo y suma 30 días (pagar ahora, por adelantado o reactivar).
 * Módulos de cobro anual (dominio) y pagos únicos (implementación de la app): se cobran una vez al agregarlos
 * (el anual va gratis pagando el plan anual). Todo se configura en /admin/planes.
 * Confirmación de Flow: /api/billing/plan/confirmar. Regreso: /api/billing/subscription-pay/return (sin cambios).
 */
export async function POST(req: NextRequest) {
  const bloqDemo = await bloquearDemoReq(req);
  if (bloqDemo) return bloqDemo;
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let body: { restaurantId?: string; seleccion?: unknown; modo?: string; cotizar?: boolean };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Body inválido" }, { status: 400 }); }
  const restaurantId = body.restaurantId;
  if (!restaurantId) return NextResponse.json({ error: "Faltan parámetros" }, { status: 400 });

  // Puede pagar cualquier cuenta con acceso al local (dueño o equipo), no solo la dueña (dueño, dic 2026:
  // Horus entra con su correo, que es del equipo del local y no la cuenta dueña, y el pago no avanzaba).
  const esEquipo = panelId.startsWith("tm_");
  const quien = esEquipo
    ? await prisma.teamMember.findUnique({ where: { id: panelId.slice(3) }, select: { email: true, status: true } })
    : await prisma.restaurantOwner.findUnique({ where: { id: panelId }, select: { email: true } });
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: {
    id: true, name: true, ownerId: true, currentPeriodEnd: true, subscriptionStatus: true, trialReminderSentAt: true,
    billingExempt: true, billingCustomPrice: true, billingDiscount: true, billingDiscountType: true, billingEmail: true,
  } });
  const acceso = !!quien && !!r && (
    (!esEquipo && r.ownerId === panelId)
    || (esEquipo ? await teamMemberCanAccess(panelId.slice(3), restaurantId) : false)
    // Cuenta dueña de otros locales cuyo correo está en el equipo de este local.
    || !!(await prisma.teamMember.findFirst({ where: { restaurantId, status: "ACTIVE", email: { equals: quien.email, mode: "insensitive" } }, select: { id: true } }))
  );
  if (!quien || !r || !acceso) return NextResponse.json({ error: "Tu cuenta no tiene acceso a este local. Entra con la cuenta del local o escríbenos." }, { status: 403 });
  const owner = { email: quien.email };
  if (r.billingExempt || r.billingCustomPrice != null || !(await descuentoEsNuestro(r))) {
    return NextResponse.json({ error: "Tu cuenta tiene un precio acordado con QuieroComer. Escríbenos para cambiar tu plan." }, { status: 409 });
  }

  const sel = limpiarSeleccion(body.seleccion);
  const [config, actuales, promo, bonos] = await Promise.all([
    getPricing(),
    prisma.billingSubscription.findMany({ where: { restaurantId, status: { in: ["ACTIVE", "TRIALING"] } }, select: { itemId: true } }),
    getPromo(restaurantId),
    bonosDe(restaurantId), // planes o módulos bonificados por QuieroComer (vigentes): van en $0
  ]);
  const activos = new Set(actuales.map((s) => s.itemId));
  // Un módulo marcado «Próximamente» por el superadmin no se puede contratar (salvo que ya lo tenga).
  const pronto = new Set(config.addons.filter((a) => a.comingSoon).map((a) => a.id));
  sel.modulos = sel.modulos.filter((m) => !pronto.has(idConfig(m)) || activos.has(idConfig(m)));

  // Con el descuento especial del local (si tiene): va dentro de cuenta.mes y se guarda junto al combo.
  // Lo bonificado por QuieroComer se resta en cuenta.mes (mismo cálculo que calculateMonthlyTotal y la vitrina).
  const cuenta = calcular(sel, promo, bonos.map((b) => b.itemId));
  const promoMonto = cuenta.promo?.monto || 0;
  const items = itemsDe(sel, cuenta);
  if (!items.length) return NextResponse.json({ error: "Elige al menos un plan o un módulo" }, { status: 400 });

  const actualNet = (await calculateMonthlyTotal(restaurantId)).totalNet;
  const now = new Date();
  const fin = r.currentPeriodEnd ? new Date(r.currentPeriodEnd) : null;
  const vigente = !!fin && fin > now && ["ACTIVE", "TRIALING", "CANCELED"].includes(r.subscriptionStatus);
  // Cobros de una vez por módulos nuevos: anuales (dominio; gratis pagando el año) y pagos únicos (implementación).
  const unicos = cobrosAlContratar(sel, cuenta.incluidos, (id) => activos.has(idConfig(id)), cuenta.bonificados);
  const dominioCobro = unicos.total;
  const nuevoNet = cuenta.mes;

  const guardar = async () => { await aplicarItems(restaurantId, items); await guardarCombo(restaurantId, cuenta.desc + promoMonto); await marcarPromoAplicada(restaurantId, promoMonto); };

  let tipo: "anual" | "mes" | "prorrateo";
  let multi = { pct: 0, n: 1 };
  let chargeNet: number;
  let quedanDias: number | null = null;
  // «cotizar» (dueño, dic 2026: el modal de la app sumaba distinto): devuelve lo que se cobraría, sin cobrar ni guardar.
  // Así lo que se ve antes de pagar es exactamente lo que cobra este mismo cálculo.
  const cotizar = (b: Record<string, unknown>) => NextResponse.json({ ok: true, cotizacion: true, mensualNet: nuevoNet, actualNet, unicos: unicos.items, lineas: cuenta.lineas.map((l) => ({ n: l.n, p: l.p })), mods: cuenta.mods.map((m) => ({ n: m.n, p: m.p })), combo: cuenta.desc, promo: promoMonto, bono: cuenta.bono, ...b });
  if (sel.anual) {
    tipo = "anual"; chargeNet = cuenta.total * 12 + dominioCobro; // pagos únicos (el dominio va gratis)
  } else if (body.modo === "pagar") {
    // Descuento multisucursal (dueño, dic 2026): esta + las otras sucursales del dueño al día. Lo mismo que muestra
    // el resumen antes de pagar (subscription-data › multi).
    multi = await pctMultisucursal([restaurantId], { [restaurantId]: nuevoNet });
    tipo = "mes"; chargeNet = Math.round(nuevoNet * (1 - multi.pct / 100)) + dominioCobro;
  } else {
    // Primera vez: 7 días gratis si nunca usó la prueba (igual que el flujo de siempre).
    if (actualNet === 0 && !r.trialReminderSentAt && r.subscriptionStatus !== "ACTIVE") {
      if (body.cotizar) return cotizar({ action: "trial", chargeNet: 0, chargeGross: 0 });
      await guardar();
      const trialEnd = new Date(now.getTime() + 7 * DIA);
      await prisma.restaurant.update({ where: { id: restaurantId }, data: { subscriptionStatus: "TRIALING", trialEndsAt: trialEnd, currentPeriodEnd: trialEnd, trialReminderSentAt: now } });
      return NextResponse.json({ ok: true, action: "trial", trialEnd: trialEnd.toISOString() });
    }
    const dif = nuevoNet - actualNet;
    // Bajar de plan sin pagar solo si el período sigue vigente; vencido, se paga el mes del plan nuevo.
    if (dif <= 0 && !dominioCobro && vigente) { if (body.cotizar) return cotizar({ action: "saved", chargeNet: 0, chargeGross: 0 }); await guardar(); return NextResponse.json({ ok: true, action: "saved" }); }
    if (vigente && actualNet > 0 && r.subscriptionStatus !== "TRIALING") {
      const quedan = Math.max(1, Math.ceil((fin!.getTime() - now.getTime()) / DIA));
      quedanDias = Math.min(30, quedan);
      tipo = "prorrateo"; chargeNet = Math.round((Math.max(0, dif) * Math.min(30, quedan)) / 30) + dominioCobro;
    } else {
      tipo = "mes"; chargeNet = nuevoNet + dominioCobro;
    }
  }

  const chargeGross = Math.round(chargeNet * (1 + IVA));
  if (body.cotizar) return cotizar({ action: chargeGross < 350 ? "saved" : "pay", tipo, chargeNet: chargeGross < 350 ? 0 : chargeNet, chargeGross: chargeGross < 350 ? 0 : chargeGross, quedan: quedanDias, multiPct: multi.pct, dif: nuevoNet - actualNet });
  if (chargeGross < 350) { await guardar(); return NextResponse.json({ ok: true, action: "saved" }); }

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
  const commerceOrder = `plan_${restaurantId.slice(-8)}_${Date.now().toString(36)}`;
  const correo = safeFlowEmail((r.billingEmail || "").trim() || owner.email);
  try {
    const payment = await flowPost<{ url: string; token: string; flowOrder: number }>("/payment/create", {
      commerceOrder,
      subject: `${r.name} — ${tipo === "anual" ? "Plan anual" : "Suscripción"} QuieroComer`,
      amount: chargeGross,
      // Correo de facturación del local (ahí llega el comprobante); si no tiene, el de la cuenta.
      email: correo,
      urlConfirmation: `${baseUrl}/api/billing/plan/confirmar`,
      urlReturn: `${baseUrl}/api/billing/subscription-pay/return`,
    });
    await prisma.panelActivity.create({
      data: {
        restaurantId, action: ACCION_PENDIENTE,
        details: { token: payment.token, commerceOrder, tipo, anual: sel.anual, items, combo: cuenta.desc + promoMonto, promo: promoMonto, chargeNet, chargeGross, mensualNet: nuevoNet, ...(multi.pct > 0 ? { dctoMultisucursal: multi.pct, sucursalesMulti: multi.n } : {}), lineas: cuenta.lineas.map((l) => l.n), unicos: unicos.items },
      },
    });
    return NextResponse.json({ ok: true, action: "pay", url: `${payment.url}?token=${payment.token}`, chargeNet, chargeGross });
  } catch (err) {
    console.error("[plan/pagar] Flow error:", err instanceof Error ? err.message : err);
    // Queda el motivo en el historial del local para poder revisarlo (sin datos de tarjeta: solo la respuesta de Flow).
    const e = err as { message?: string; code?: unknown; status?: unknown; data?: unknown };
    await prisma.panelActivity.create({
      data: { restaurantId, action: "plan_pago_error", details: JSON.parse(JSON.stringify({ mensaje: e?.message ?? String(err), code: e?.code ?? null, status: e?.status ?? null, flow: e?.data ?? null, commerceOrder, chargeGross, tipo })) },
    }).catch(() => {});
    // 1620: Flow no acepta el correo (normalmente porque su dominio no existe). Se dice cuál, para que lo cambien.
    if (e?.code === 1620) {
      const dominio = correo.split("@")[1] || correo;
      return NextResponse.json({ error: `No pudimos iniciar el pago: el correo ${correo} no es válido porque el dominio «${dominio}» no existe. Cámbialo en Datos de facturación y vuelve a intentar.` }, { status: 400 });
    }
    return NextResponse.json({ error: "No pudimos iniciar el pago. Intenta de nuevo." }, { status: 500 });
  }
}

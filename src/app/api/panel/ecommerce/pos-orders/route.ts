import { NextRequest, NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { emitBoletaForPosOrder } from "@/lib/sharkpos/emit-sale";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { syncOnlineOrderFromPos } from "@/lib/ecommerce/syncOnlineFromPos";
import { chileTodayYmd, chileDayRangeUtc } from "@/lib/driver/serialize";
import { dailyOrderNumbers } from "@/lib/kds/dailyNumber";
import { parseDeliveryConfig } from "@/lib/ecommerce/delivery";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { parseEcommerceConfig, integrationStatus, parseCentroPedidosConfig, effectivePaymentMethods, posFeatures } from "@/lib/ecommerce/config";
import { getPlatformSetting } from "@/lib/platformSettings";
import { mirrorOnlineOrderToCentro } from "@/lib/ecommerce/centroMirror";
import { programarDescuentoVenta } from "@/lib/bodega/descontarVenta";
import { markUberOrderReady, denyUberOrder, cancelUberOrder, acceptUberOrder, UBER_DENY_REASONS, type UberDenyReason } from "@/lib/ubereats/client";
import { uberPrepMinutes } from "@/lib/ubereats/ingest";

// Auto-reparación del espejo: espeja al Centro cualquier OnlineOrder activo
// reciente que no tenga su PosOrder (p. ej. si el espejo falló transitoriamente
// al confirmarse el pago). Throttle por local para no correr en cada poll.
const lastBackfill = new Map<string, number>();
async function backfillMirror(restaurantId: string): Promise<void> {
  if (Date.now() - (lastBackfill.get(restaurantId) ?? 0) < 25_000) return;
  lastBackfill.set(restaurantId, Date.now());
  const since = new Date(Date.now() - 6 * 3600_000);
  const oos = await prisma.onlineOrder.findMany({
    where: {
      restaurantId, createdAt: { gte: since },
      OR: [
        {
          source: "ecommerce",
          status: { in: ["ACCEPTED", "PREPARING", "READY", "IN_DELIVERY"] },
          // Los programados que aún no se liberan NO se espejan: se quedan en la franja morada
          // «Programados» hasta que el cron los suelte a su hora (antes entraban al tiro como pedido).
          OR: [{ scheduledFor: null }, { scheduledReleasedAt: { not: null } }],
        },
        // Pedidos por WhatsApp: también llegan al POS (los nuevos, «por confirmar»).
        { source: "pedir-online", status: { in: ["PENDING", "ACCEPTED", "PREPARING", "READY", "IN_DELIVERY"] } },
      ],
    },
    select: { id: true },
    take: 60,
  });
  if (!oos.length) return;
  const existing = new Set(
    (await prisma.posOrder.findMany({
      where: { restaurantId, externalId: { in: oos.map((o) => `oo-${o.id}`) } },
      select: { externalId: true },
    })).map((p) => p.externalId),
  );
  const missing = oos.filter((o) => !existing.has(`oo-${o.id}`));
  for (const o of missing) await mirrorOnlineOrderToCentro(o.id, "web").catch(() => {});
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = req.cookies.get("panel_id")?.value;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) {
    return teamMemberCanAccess(panelId.slice(3), restaurantId);
  }
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

/** Identifica quién ejecuta una acción (cookie panel_id) y resuelve un nombre legible
 *  para la auditoría: miembro del equipo (tm_<id>), dueño (panel_id === ownerId) o demo. */
async function resolveActor(req: NextRequest, restaurantId: string): Promise<{ by: string | null; byName: string | null }> {
  const by = req.cookies.get("panel_id")?.value || null;
  if (!by) return { by: null, byName: null };
  if (by === "demo") return { by, byName: "Demo" };
  if (by.startsWith("tm_")) {
    const tm = await prisma.teamMember.findUnique({ where: { id: by.slice(3) }, select: { name: true } }).catch(() => null);
    return { by, byName: tm?.name?.trim() || "Equipo" };
  }
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { owner: { select: { name: true } } } }).catch(() => null);
  const ownerName = r?.owner?.name?.trim();
  return { by, byName: ownerName ? `${ownerName} (dueño)` : "Dueño" };
}

const STAGES = ["preparing", "ready", "out_for_delivery", "delivered"];

/** GET /api/panel/ecommerce/pos-orders?restaurantId=X[&scope=activos|historial]
 *  Lista los pedidos del POS del local (Centro de pedidos). */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  // Lectura de un solo pedido (lo usa el tomador de mesa para sembrar comensales /
  // nombres por cliente / seats de los ítems ya comandados al agregar una ronda).
  const singleId = req.nextUrl.searchParams.get("id");
  if (singleId) {
    const po = await prisma.posOrder.findUnique({ where: { id: singleId }, select: { restaurantId: true, items: true, rawPayload: true, tableLabel: true } });
    if (!po || po.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const raw = (po.rawPayload && typeof po.rawPayload === "object" && !Array.isArray(po.rawPayload)) ? (po.rawPayload as Record<string, unknown>) : {};
    const mesa = (raw.mesa && typeof raw.mesa === "object" && !Array.isArray(raw.mesa)) ? (raw.mesa as Record<string, unknown>) : {};
    return NextResponse.json({
      id: singleId,
      tableLabel: po.tableLabel ?? null,
      covers: Number(mesa.covers) > 0 ? Math.round(Number(mesa.covers)) : null,
      garzon: String(mesa.garzon ?? "").trim() || null,
      guestNames: (mesa.guestNames && typeof mesa.guestNames === "object") ? mesa.guestNames : {},
      items: Array.isArray(po.items) ? po.items : [],
    });
  }

  const scope = req.nextUrl.searchParams.get("scope") || "activos";

  // FASE 1 (en paralelo): config del local + backfill del espejo + flag de pausa Delifast.
  // Una sola consulta al restaurante (antes eran 2: cfgRow + rLoc) y todo lo independiente
  // corre junto en vez de en secuencia → menos latencia al cargar el board.
  const [restCfg, , delifastPausedRaw] = await Promise.all([
    prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { lat: true, lng: true, ecommerceDeliveryConfig: true, ecommerceStoreConfig: true, ecommerceConfig: true, centroPedidosConfig: true } }),
    scope === "activos" ? backfillMirror(restaurantId).catch(() => {}) : Promise.resolve(undefined),
    getPlatformSetting("delifast_tracking_paused"),
  ]);
  // ¿El local cobra en el POS? Si NO (cobros off), un pedido ENTREGADO ya es final
  // (no hay cobro que esperar) → sale de "activos" al historial. Si SÍ, el entregado
  // impago se queda en activos hasta cobrarse (cobro obligatorio).
  const chargesEnabled = posFeatures(parseCentroPedidosConfig(restCfg?.centroPedidosConfig)).charges;

  // Rango de fechas (YYYY-MM-DD en hora de Chile). Por defecto: hoy.
  const today = chileTodayYmd();
  const fromYmd = req.nextUrl.searchParams.get("from") || today;
  const toYmd = req.nextUrl.searchParams.get("to") || fromYmd;
  const start = chileDayRangeUtc(fromYmd).start;
  const end = chileDayRangeUtc(toYmd).end;
  const dateRange = { gte: start, lte: end };

  // Los pedidos legacy (import histórico del app viejo de repartidores) NO se
  // muestran en el POS: viven solo en el app del repartidor (historial por motorista).
  const where: any = { restaurantId, provider: { not: "legacy" } };
  if (scope === "kds") {
    // KDS de cocina: Pendientes = en preparación (siempre, trabajo en curso);
    // Completados = los que SALIERON de preparación dentro del rango, por FECHA DE
    // COMPLETADO (no de creación). La hora de completado es cuando pasó a "listo"
    // (opsReadyForDeliveryAt), o entregado/completado si no la tiene.
    const doneInRange = {
      OR: [
        { opsReadyForDeliveryAt: dateRange },
        { opsReadyForDeliveryAt: null, opsDeliveredAt: dateRange },
        { opsReadyForDeliveryAt: null, opsDeliveredAt: null, completedAt: dateRange },
      ],
    };
    where.AND = [
      { posStatus: { not: "canceled" } },
      { OR: [{ opsStage: "preparing" }, { AND: [{ opsStage: { not: "preparing" } }, doneInRange] }] },
    ];
  } else if (scope === "historial") {
    // Historial: entregados/cancelados creados dentro del rango.
    where.createdAt = dateRange;
    where.OR = [{ opsStage: "delivered" }, { posStatus: "canceled" }];
  } else if (scope === "pagados") {
    // Pagados: todos los pedidos con pago (web o POS), sin importar la etapa.
    // Lo usa la caja del POS para reconciliar el arqueo del turno.
    where.createdAt = dateRange;
    where.posStatus = { not: "canceled" };
    where.paidAmount = { gt: 0 };
  } else {
    // Activos: los pedidos en curso (preparación/listo/reparto) + los que ya
    // fueron entregados pero siguen IMPAGOS. Estos últimos no se pierden: quedan
    // en su pestaña normal (Todos/Retiro/Delivery) con el aviso de cobro, hasta
    // que se cobren. Los entregados YA pagados viven en el historial. El filtro
    // final paidAmount < totalAmount se hace en JS (Prisma no compara columnas).
    where.posStatus = { not: "canceled" };
    where.OR = chargesEnabled
      ? [
          { opsStage: { not: "delivered" } },
          // Entregado pero IMPAGO = cobro pendiente: se queda en su pestaña normal
          // hasta que se cobre, SIN caducar por antigüedad (un cobro pendiente no
          // desaparece por ser viejo). Se filtra el impago en la BD con paidAmount=0
          // (los pagos parciales aún no existen; cuando se implementen, revisar aquí)
          // para que el set quede acotado y no dependa de la ventana de 400.
          { opsStage: "delivered", totalAmount: { gt: 0 }, paidAmount: { lte: 0 }, closedUnpaidAt: null },
        ]
      : // Cobros off: el entregado NO espera cobro → fuera de activos.
        [{ opsStage: { not: "delivered" } }];
  }

  // El espejo ya se repara en la FASE 1 (backfillMirror, en paralelo). Aquí solo se listan.
  const orders = await prisma.posOrder.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: scope === "historial" ? 300 : 400,
  });

  // Ubicación del local (origen de despacho) para el mini-mapa en vivo de la tarjeta.
  // Reusa la config ya traída en la FASE 1 (restCfg), sin otra consulta.
  const rLoc = restCfg;
  // Umbral (min) de la alerta de retiro atascado en preparación. 0 = off; sin def = 60.
  const cpCfg = (rLoc?.centroPedidosConfig && typeof rLoc.centroPedidosConfig === "object" && !Array.isArray(rLoc.centroPedidosConfig) ? rLoc.centroPedidosConfig : {}) as { prepAlertMinutes?: number; readyAlertMinutes?: number; uberEnabled?: boolean; pedidosyaEnabled?: boolean; alertOpenOrdersOnClose?: boolean; boardView?: "list" | "grouped"; mesaReadyButton?: boolean };
  const boardView = cpCfg.boardView === "grouped" ? "grouped" : "list";
  const prepAlertMinutes = typeof cpCfg.prepAlertMinutes === "number" ? cpCfg.prepAlertMinutes : 60;
  const readyAlertMinutes = typeof cpCfg.readyAlertMinutes === "number" ? cpCfg.readyAlertMinutes : 30;
  const alertOpenOrdersOnClose = cpCfg.alertOpenOrdersOnClose === true;
  // Botón "Listo" en las tarjetas de mesa (señal a cocina; no cambia el estado). Default off.
  const mesaReadyButton = cpCfg.mesaReadyButton === true;
  // Couriers externos habilitados por el local (default true), para el botón en las tarjetas.
  const uberEnabled = cpCfg.uberEnabled !== false;
  const pedidosyaEnabled = cpCfg.pedidosyaEnabled !== false;
  // ¿El local usa Delifast? Si no, el POS no consulta el seguimiento al entregar.
  const delifastEnabled = integrationStatus(parseEcommerceConfig(rLoc?.ecommerceConfig)).delifast;
  // Bandera: el worker marcó que la contraseña de Delifast dejó de funcionar → el
  // POS muestra una alerta para que el local la actualice (y no queden pedidos colgados).
  const delifastAuthError = !!parseEcommerceConfig(rLoc?.ecommerceConfig).delifast?.authErrorAt;
  const dCfg = parseDeliveryConfig(rLoc?.ecommerceDeliveryConfig);
  const localLat = dCfg.origin?.lat ?? rLoc?.lat ?? null;
  const localLng = dCfg.origin?.lng ?? rLoc?.lng ?? null;
  // Tiempos configurados (incluye el del repartidor, que pedimos exponer en el JSON).
  const storeCfg = parseStoreConfig(rLoc?.ecommerceStoreConfig);
  const driverTime = storeCfg.waitTimeDriver || "";
  const pickupTime = storeCfg.waitTimePickup || "";
  const deliveryTime = storeCfg.waitTimeDelivery || "";

  // KDS: número de pedido corto que se reinicia cada día (para control por teclado).
  if (scope === "kds") {
    const nums = await dailyOrderNumbers(restaurantId, orders.map((o) => ({ id: o.id, createdAt: o.createdAt })));
    // Los pedidos de WhatsApp «por confirmar» no van a cocina hasta aceptarlos.
    const withNum = orders
      .filter((o) => !(o.rawPayload && typeof o.rawPayload === "object" && !Array.isArray(o.rawPayload) && (o.rawPayload as Record<string, unknown>).waPendingAccept))
      .map((o) => {
        // El payload CRUDO de Toteat (rawPayload.document) es grande y el KDS NO lo usa.
        // Quitarlo achica mucho la respuesta y acelera el board (igual que en "activos").
        const rp = (o.rawPayload && typeof o.rawPayload === "object" && !Array.isArray(o.rawPayload)) ? (o.rawPayload as Record<string, unknown>) : {};
        const { document: _rawDoc, ...rpLite } = rp;
        return { ...o, rawPayload: rpLite, dailyNumber: nums[o.id] ?? null, driverTime, pickupTime, deliveryTime };
      });
    return NextResponse.json({ orders: withNum, from: fromYmd, to: toYmd, today, localLat, localLng, driverTime, pickupTime, deliveryTime });
  }

  // Activos: deja fuera los entregados que YA están pagados (esos van al historial).
  // Solo con cobros ON se conservan los entregados IMPAGOS (cobro pendiente). Con
  // cobros OFF, cualquier entregado es final y pasa al historial.
  const visible = scope === "activos"
    ? orders.filter((o) => o.opsStage !== "delivered" || (chargesEnabled && (o.paidAmount || 0) < (o.totalAmount || 0) && !o.closedUnpaidAt))
    : orders;
  // Enriquecer desde el OnlineOrder de origen: customerEmail (pedidos sin email,
  // anteriores al fix) y el código del cupón usado (el PosOrder solo guarda el monto).
  const needOnline = visible.filter((o) => o.externalId.startsWith("oo-") && (!o.customerEmail || (o.discountAmount || 0) > 0));
  // FASE 2 (en paralelo): numeración diaria + enriquecido desde OnlineOrder (antes en serie).
  const [nums, oos] = await Promise.all([
    dailyOrderNumbers(restaurantId, visible.map((o) => ({ id: o.id, createdAt: o.createdAt }))),
    needOnline.length > 0
      ? prisma.onlineOrder.findMany({
          where: { id: { in: needOnline.map((o) => o.externalId.slice(3)) } },
          select: { id: true, customerEmail: true, couponCode: true },
        })
      : Promise.resolve([] as { id: string; customerEmail: string | null; couponCode: string | null }[]),
  ]);
  const emailMap = new Map<string, string>();
  const couponMap = new Map<string, string>();
  for (const oo of oos) {
    if (oo.customerEmail) emailMap.set(oo.id, oo.customerEmail);
    if (oo.couponCode) couponMap.set(oo.id, oo.couponCode);
  }

  const ordersOut = visible.map((o) => {
    const rp = (o.rawPayload && typeof o.rawPayload === "object" && !Array.isArray(o.rawPayload)) ? (o.rawPayload as Record<string, unknown>) : {};
    // El payload CRUDO de Toteat (rawPayload.document) es grande y el board NO lo usa (solo
    // lee mesa/posPayment/posCancel/uberPendingAccept/customerNote). Quitarlo achica mucho la
    // respuesta y acelera la carga del board al recargar.
    const { document: _rawDoc, ...rpLite } = rp;
    return {
      ...o,
      rawPayload: rpLite,
      customerEmail: o.customerEmail || emailMap.get(o.externalId.slice(3)) || "",
      couponCode: couponMap.get(o.externalId.slice(3)) ?? null,
      // Nota libre del cliente (espejada en rawPayload) → el board la pasa a la comanda.
      customerNote: typeof rp.customerNote === "string" ? rp.customerNote : null,
      dailyNumber: nums[o.id] ?? null,
      driverTime, pickupTime, deliveryTime,
    };
  });
  // Seguimiento Delifast pausado globalmente (desde /admin/ajustes) → el board
  // no muestra la alerta de "Delifast no asigna" (no hay datos porque no consultamos).
  const delifastTrackingPaused = delifastPausedRaw === "1";
  return NextResponse.json({ orders: ordersOut, from: fromYmd, to: toYmd, today, localLat, localLng, driverTime, pickupTime, deliveryTime, delifastEnabled, delifastAuthError, delifastTrackingPaused, prepAlertMinutes, readyAlertMinutes, uberEnabled, pedidosyaEnabled, alertOpenOrdersOnClose, boardView, mesaReadyButton });
}

/** PATCH /api/panel/ecommerce/pos-orders → avanza la etapa operativa de un pedido.
 *  Body: { restaurantId, id, opsStage } */
export async function PATCH(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const restaurantId = (body?.restaurantId || "").toString();
  const id = (body?.id || "").toString();
  if (!restaurantId || !id) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  // ── Mesa: "pidió la cuenta" (marca/desmarca). Se guarda en rawPayload.mesa.billRequestedAt;
  // el plano de mesas la pinta azul. Sin cambios de schema. ──
  if (body?.action === "billRequest") {
    const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true, rawPayload: true } });
    if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const raw = (order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload) ? order.rawPayload : {}) as Record<string, unknown>;
    const mesa = (raw.mesa && typeof raw.mesa === "object" && !Array.isArray(raw.mesa) ? raw.mesa : {}) as Record<string, unknown>;
    const requested = body?.requested !== false;
    const updated = await prisma.posOrder.update({
      where: { id },
      data: { rawPayload: { ...raw, mesa: { ...mesa, billRequestedAt: requested ? new Date().toISOString() : null } } as Prisma.InputJsonValue },
    });
    return NextResponse.json({ order: updated });
  }

  // ── Cerrar mesa SIN cobrar (venta a crédito / fiado) ────────────────
  // Saca la mesa del board sin registrar pago: queda entregada e IMPAGA, marcada
  // con closedUnpaidAt (columna durable que el webhook de Toteat no sobrescribe, así
  // un reenvío no la revive). No cuenta como cobrada (paidAmount queda como está).
  if (body?.action === "closeUnpaid") {
    const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true, saleType: true, totalAmount: true, paidAmount: true, rawPayload: true } });
    if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const isDineIn = order.saleType === "dine-in" || order.saleType === "dinein";
    if (!isDineIn) return NextResponse.json({ error: "Solo mesas" }, { status: 400 });
    if ((order.totalAmount || 0) > 0 && (order.paidAmount || 0) >= (order.totalAmount || 0)) {
      return NextResponse.json({ error: "La mesa ya está cobrada" }, { status: 400 });
    }
    const raw = (order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload) ? order.rawPayload : {}) as Record<string, unknown>;
    const now = new Date();
    const updated = await prisma.posOrder.update({
      where: { id },
      data: { opsStage: "delivered", opsDeliveredAt: now, closedUnpaidAt: now, rawPayload: { ...raw, closedUnpaid: { at: now.toISOString() } } as Prisma.InputJsonValue },
    });
    void syncOnlineOrderFromPos(updated).catch(() => {});
    return NextResponse.json({ order: updated });
  }

  // ── Cobro desde el POS (chips Delivery/Retiro) ──────────────────────
  // Registra el pago sobre el PosOrder usando los campos existentes (sin tocar
  // el schema): paidAmount/tipAmount/changeAmount + el método en rawPayload.
  if (body?.action === "pay") {
    const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true, totalAmount: true, paidAmount: true, discountAmount: true, saleType: true, opsStage: true, rawPayload: true, restaurant: { select: { centroPedidosConfig: true } } } });
    if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    // Métodos de pago válidos = los configurados por el local (o los 5 por defecto).
    const allowedMethods = new Set(effectivePaymentMethods(parseCentroPedidosConfig(order.restaurant?.centroPedidosConfig)).map((m) => m.key));
    const total = order.totalAmount || 0;
    // Idempotencia: si el pedido ya está cobrado completo, no re-escribir. Evita el
    // doble cobro por doble clic o por dos cajeras cobrando el mismo pedido a la vez.
    if (total > 0 && (order.paidAmount || 0) >= total) {
      const current = await prisma.posOrder.findUnique({ where: { id } });
      return NextResponse.json({ order: current, alreadyPaid: true });
    }
    // ── Candado de caja: no se puede COBRAR sin una caja abierta. Todo pedido
    // cobrado debe pertenecer a una caja (se estampa cashSessionId más abajo).
    // EXCEPCIÓN: si el local tiene el Arqueo de caja APAGADO, se cobra sin caja
    // (el cobro no se ancla a ninguna sesión). ──
    const cashEnabled = posFeatures(parseCentroPedidosConfig(order.restaurant?.centroPedidosConfig)).cash;
    const openCaja = cashEnabled
      ? await prisma.posCashSession.findFirst({ where: { restaurantId, isOpen: true }, orderBy: { openedAt: "desc" }, select: { id: true } })
      : null;
    if (cashEnabled && !openCaja) {
      return NextResponse.json({ error: "Abre la caja para cobrar", cajaClosed: true }, { status: 409 });
    }
    const tip = Math.max(0, Math.round(Number(body?.tip) || 0));
    // Descuento de caja aplicado al cobrar (sobre el total del pedido). Reduce el total
    // a cobrar y se registra en discountAmount (bruto = totalAmount nuevo + discountAmount).
    // Nunca puede ser mayor que el total del pedido.
    const discount = Math.min(total, Math.max(0, Math.round(Number(body?.discount) || 0)));
    const netTotal = total - discount;

    // Pago COMBINADO: se acepta un arreglo `payments` [{method, amount, received?}].
    // Se mantiene compatibilidad con el formato viejo (method + received únicos),
    // normalizándolo a una lista de 1 parte.
    const rawParts: { method: string; amount: number; received: number }[] = Array.isArray(body?.payments)
      ? (body.payments as unknown[]).map((raw) => {
          const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
          const method = String(p.method || "").toLowerCase();
          const amount = Math.max(0, Math.round(Number(p.amount) || 0));
          const received = method === "efectivo" ? Math.max(amount, Math.round(Number(p.received) || amount)) : amount;
          return { method, amount, received };
        })
      : [(() => {
          const method = String(body?.method || "").toLowerCase();
          const received = method === "efectivo" ? Math.max(0, Math.round(Number(body?.received) || 0)) : total;
          return { method, amount: total, received };
        })()];

    const partsClean = rawParts.filter((p) => p.amount > 0);
    // Cortesía / 100% de descuento: el neto a cobrar es $0, así que NO se exige un
    // método de pago. Si vienen partes igual deben usar métodos válidos.
    const isFree = netTotal <= 0;
    if (partsClean.some((p) => !allowedMethods.has(p.method))) {
      return NextResponse.json({ error: "Método inválido" }, { status: 400 });
    }
    if (!isFree && !partsClean.length) {
      return NextResponse.json({ error: "Método inválido" }, { status: 400 });
    }
    const applied = partsClean.reduce((s, p) => s + p.amount, 0);
    if (!isFree && applied < netTotal) {
      return NextResponse.json({ error: "El pago no cubre el total" }, { status: 400 });
    }
    // Vuelto = total efectivo recibido por sobre lo aplicado (en las partes de efectivo).
    const change = partsClean.reduce((s, p) => s + (p.method === "efectivo" ? Math.max(0, p.received - p.amount) : 0), 0);
    const parts = partsClean.map((p) => ({ method: p.method, amount: p.amount, received: p.received, change: p.method === "efectivo" ? Math.max(0, p.received - p.amount) : 0 }));
    // Método "resumen": el único método si hay 1 parte, "mixto" si hay varias.
    const method = parts.length === 0 ? "descuento" : parts.length === 1 ? parts[0].method : "mixto";
    const received = parts.reduce((s, p) => s + (p.method === "efectivo" ? p.received : 0), 0);

    const prevRaw = (order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload))
      ? (order.rawPayload as Record<string, unknown>) : {};
    // Auditoría del cobro: método(s), montos, instante, quién lo registró (panel_id) y
    // el origen de la confirmación. Se guarda en rawPayload (sin tocar el schema).
    const by = req.cookies.get("panel_id")?.value || "caja";
    // Factura: si el cajero pidió factura, se guardan los datos de receptor para que
    // emit-sale emita factura (33) en vez de boleta (39). RUT consumidor final no sirve.
    let posFactura: Record<string, string> | undefined;
    const fb = (body?.factura && typeof body.factura === "object" ? body.factura : null) as Record<string, unknown> | null;
    if (fb) {
      const s = (k: string) => String(fb[k] ?? "").trim();
      const rut = s("rut");
      if (rut && !/^66\.?666\.?666-?6$/i.test(rut) && s("name") && s("giro") && s("direccion") && s("comuna")) {
        posFactura = { rut, name: s("name"), giro: s("giro"), direccion: s("direccion"), comuna: s("comuna"), ...(s("ciudad") ? { ciudad: s("ciudad") } : {}), ...(s("email") ? { email: s("email") } : {}) };
      }
    }
    const rawPayload = { ...prevRaw, posPayment: { method, parts, received, tip, discount, change, at: new Date().toISOString(), by, origin: "caja", balance: 0, cashSessionId: openCaja?.id ?? null }, ...(posFactura ? { posFactura } : {}) };
    // Mesa (dine-in): cobrar = cerrar la mesa → marca "entregado" EN EL MISMO update
    // (atómico). Antes el cobro de mesa hacía un PATCH opsStage=delivered aparte; si
    // ese 2º paso fallaba, el pedido quedaba pagado pero sin entregar → desaparecía
    // de la grilla (ya pagado) y no entraba al historial (no entregado) = invisible.
    const isDineIn = order.saleType === "dine-in" || order.saleType === "dinein";
    const deliverNow = isDineIn && order.opsStage !== "delivered";
    const updated = await prisma.posOrder.update({
      where: { id },
      data: { paidAmount: netTotal, tipAmount: tip, changeAmount: change, rawPayload, cashSessionId: openCaja?.id ?? null, ...(discount > 0 ? { totalAmount: netTotal, discountAmount: (order.discountAmount || 0) + discount } : {}), ...(deliverNow ? { opsStage: "delivered", opsDeliveredAt: new Date() } : {}) },
    });
    void syncOnlineOrderFromPos(updated).catch(() => {});
    // Boleta SII (SharkPOS): se emite al CERRAR el pedido (opsStage=delivered), no al
    // cobrar, para que "Eliminar pago" (unpay) antes de cerrar no deje una boleta
    // huérfana. EXCEPCIÓN: en mesa (dine-in) cobrar = cerrar la mesa en el mismo
    // update, así que ahí sí se emite ya. El gate (local + sin Toteat) va dentro.
    if (deliverNow) after(() => emitBoletaForPosOrder(id).catch((e) => console.error("[sharkpos] emit venta", id, e)));
    // Bodega: red de seguridad al cobrar (normalmente ya se descontó al enviar a cocina;
    // es idempotente, así que no descuenta dos veces). Nunca bloquea el cobro.
    programarDescuentoVenta(id);
    return NextResponse.json({ order: updated });
  }

  // ── Eliminar pago: resetea el cobro de un pedido (vuelve a "Por pagar") ──
  // No anula el pedido ni toca los ítems; sólo revierte lo que escribió "pay":
  // paidAmount/tip/change/cashSessionId y el bloque posPayment (+ posFactura),
  // y restaura el total si al cobrar se aplicó un descuento de caja.
  if (body?.action === "unpay") {
    const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true, totalAmount: true, discountAmount: true, rawPayload: true } });
    if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const prevRaw = (order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload))
      ? (order.rawPayload as Record<string, unknown>) : {};
    const pp = prevRaw.posPayment as { discount?: number } | undefined;
    const payDiscount = Math.max(0, Math.round(Number(pp?.discount) || 0));
    const newRaw: Record<string, unknown> = { ...prevRaw };
    delete newRaw.posPayment;
    delete newRaw.posFactura;
    const updated = await prisma.posOrder.update({
      where: { id },
      data: {
        paidAmount: 0, tipAmount: 0, changeAmount: 0, cashSessionId: null, rawPayload: newRaw,
        ...(payDiscount > 0 ? { totalAmount: (order.totalAmount || 0) + payDiscount, discountAmount: Math.max(0, (order.discountAmount || 0) - payDiscount) } : {}),
      },
    });
    void syncOnlineOrderFromPos(updated).catch(() => {});
    return NextResponse.json({ order: updated });
  }

  // ── Cambiar la forma de pago de un pedido YA cobrado en caja ─────────
  // Corrige el método mal seleccionado (ej. "débito" → "efectivo") después de cerrar.
  // Reescribe posPayment.method + parts a un único método; se refleja en reportes y en
  // el arqueo de una caja ABIERTA (una caja ya cerrada conserva su cuadre histórico).
  if (body?.action === "changePaymentMethod") {
    const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true, paidAmount: true, posStatus: true, rawPayload: true, restaurant: { select: { centroPedidosConfig: true } } } });
    if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    if (order.posStatus === "canceled") return NextResponse.json({ error: "El pedido está anulado" }, { status: 400 });
    const prevRaw = (order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload)) ? (order.rawPayload as Record<string, unknown>) : {};
    const pp = prevRaw.posPayment as Record<string, unknown> | undefined;
    if (!pp || typeof pp !== "object") return NextResponse.json({ error: "El pedido no tiene un cobro registrado en caja" }, { status: 400 });
    const allowed = new Set(effectivePaymentMethods(parseCentroPedidosConfig(order.restaurant?.centroPedidosConfig)).map((m) => m.key));
    const method = String(body?.method || "").toLowerCase();
    if (!allowed.has(method)) return NextResponse.json({ error: "Método inválido" }, { status: 400 });
    const prevParts = Array.isArray(pp.parts) ? (pp.parts as { method?: string }[]) : [];
    const prevMethod = String(pp.method || prevParts[0]?.method || "");
    if (prevMethod === method) {
      const current = await prisma.posOrder.findUnique({ where: { id } });
      return NextResponse.json({ order: current, unchanged: true });
    }
    const paid = Math.max(0, Math.round(Number(order.paidAmount) || 0));
    const by = req.cookies.get("panel_id")?.value || "caja";
    const newPp = {
      ...pp,
      method,
      parts: [{ method, amount: paid, received: method === "efectivo" ? paid : paid, change: 0 }],
      received: method === "efectivo" ? paid : 0,
      change: 0,
      methodChange: { from: prevMethod, to: method, at: new Date().toISOString(), by },
    };
    const updated = await prisma.posOrder.update({ where: { id }, data: { rawPayload: { ...prevRaw, posPayment: newPp }, changeAmount: 0 } });
    void syncOnlineOrderFromPos(updated).catch(() => {});
    return NextResponse.json({ order: updated });
  }

  // ── Propina a mano (historial del POS) ──────────────────────────────
  // Override durable de la propina, sobre todo para la propina en EFECTIVO: el webhook
  // de Toteat no la distingue del vuelto (llega como sobrepago en efectivo = vuelto),
  // así que no se puede derivar sola. Se guarda en la columna tipManual, que el webhook
  // NUNCA toca → sobrevive a los re-envíos de Toteat. La propina efectiva del repartidor
  // (asistenciarestaurante.cl/propinas) pasa a ser tipManual ?? tipAmount.
  if (body?.action === "setTip") {
    const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true, posStatus: true, tipManual: true, tipAmount: true } });
    if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    if (order.posStatus === "canceled") return NextResponse.json({ error: "El pedido está anulado" }, { status: 400 });
    // tip null/"" = quitar el override (vuelve a la propina de Toteat). Número = fijar.
    const raw = body?.tip;
    const tip = raw === null || raw === undefined || raw === "" ? null : Math.max(0, Math.round(Number(raw) || 0));
    if (tip !== null && (!Number.isFinite(tip) || tip > 1_000_000)) return NextResponse.json({ error: "Monto inválido" }, { status: 400 });
    const updated = await prisma.posOrder.update({ where: { id }, data: { tipManual: tip } });
    void syncOnlineOrderFromPos(updated).catch(() => {});
    return NextResponse.json({ order: updated });
  }

  // ── Cortesía de un ítem (invita la casa) ────────────────────────────
  // Marca/desmarca un ítem como cortesía con un motivo; su monto sale del total
  // (totalAmount se recalcula sumando solo los ítems NO cortesía). La boleta
  // también excluye las cortesías. No se puede sobre un pedido pagado/anulado.
  if (body?.action === "itemCourtesy") {
    const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true, items: true, totalAmount: true, paidAmount: true, posStatus: true } });
    if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    if (order.posStatus === "canceled") return NextResponse.json({ error: "El pedido está anulado" }, { status: 400 });
    if ((order.totalAmount || 0) > 0 && (order.paidAmount || 0) >= (order.totalAmount || 0)) return NextResponse.json({ error: "El pedido ya está cobrado" }, { status: 400 });

    const items = Array.isArray(order.items) ? (order.items as Record<string, unknown>[]).map((it) => ({ ...it })) : [];
    const index = Math.round(Number(body?.index));
    if (!Number.isInteger(index) || index < 0 || index >= items.length) return NextResponse.json({ error: "Ítem inválido" }, { status: 400 });
    const courtesy = body?.courtesy === true;
    const reason = String(body?.reason ?? "").trim().slice(0, 200);
    items[index] = { ...items[index], courtesy, courtesyReason: courtesy ? (reason || null) : null };

    // Precio de línea tolerante a los distintos formatos (unit_price QC / price / total).
    const lineTotal = (it: Record<string, unknown>): number => {
      const qty = Math.max(1, Math.round(Number(it.quantity ?? it.qty ?? 1) || 1));
      for (const k of ["unit_price", "unitPrice", "price", "precio", "unitTotal"]) { const v = Number(it[k]); if (v > 0) return Math.round(v) * qty; }
      for (const k of ["amount", "total", "netPrice", "amountAfterTax"]) { const v = Number(it[k]); if (v > 0) return Math.round(v); }
      return 0;
    };
    const newTotal = items.reduce((s, it) => s + (it.courtesy === true ? 0 : lineTotal(it)), 0);
    const updated = await prisma.posOrder.update({ where: { id }, data: { items: items as unknown as object, totalAmount: newTotal } });
    void syncOnlineOrderFromPos(updated).catch(() => {});
    return NextResponse.json({ order: updated });
  }

  // ── Eliminar un ítem de un pedido abierto ──────────────────────────
  // Saca el producto del pedido (mesa o venta rápida/retiro/delivery), recalcula
  // el total y, si la cocina YA recibió la comanda (OnlineOrder.printedAt), reencola
  // una comanda de ANULACIÓN con SOLO el/los producto(s) eliminado(s) para que en
  // cocina sepan que ya no se prepara. Queda registro en rawPayload.removals.
  if (body?.action === "removeItem") {
    const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true, items: true, totalAmount: true, paidAmount: true, posStatus: true, rawPayload: true, externalId: true, tableLabel: true } });
    if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    if (order.posStatus === "canceled") return NextResponse.json({ error: "El pedido está anulado" }, { status: 400 });
    if ((order.totalAmount || 0) > 0 && (order.paidAmount || 0) >= (order.totalAmount || 0)) return NextResponse.json({ error: "El pedido ya está cobrado" }, { status: 400 });

    const items = Array.isArray(order.items) ? (order.items as Record<string, unknown>[]).map((it) => ({ ...it })) : [];
    const index = Math.round(Number(body?.index));
    if (!Number.isInteger(index) || index < 0 || index >= items.length) return NextResponse.json({ error: "Ítem inválido" }, { status: 400 });
    if (items.length <= 1) return NextResponse.json({ error: "No puedes eliminar el último producto. Anula el pedido." }, { status: 400 });

    const removed = items[index];
    const remaining = items.filter((_, i) => i !== index);

    // Precio de línea tolerante a los distintos formatos (unit_price QC / price / total).
    const lineTotal = (it: Record<string, unknown>): number => {
      const qty = Math.max(1, Math.round(Number(it.quantity ?? it.qty ?? 1) || 1));
      for (const k of ["unit_price", "unitPrice", "price", "precio", "unitTotal"]) { const v = Number(it[k]); if (v > 0) return Math.round(v) * qty; }
      for (const k of ["amount", "total", "netPrice", "amountAfterTax"]) { const v = Number(it[k]); if (v > 0) return Math.round(v); }
      return 0;
    };
    const newTotal = remaining.reduce((s, it) => s + (it.courtesy === true ? 0 : lineTotal(it)), 0);

    // Datos legibles del producto eliminado (para la comanda de anulación + auditoría).
    const removedName = String((removed.name ?? removed.productName ?? removed.title ?? "Ítem") as string).trim() || "Ítem";
    const removedQty = Math.max(1, Math.round(Number(removed.quantity ?? removed.qty ?? 1) || 1));
    const removedOptions = Array.isArray(removed.options)
      ? (removed.options as unknown[]).map((o) => (o && typeof o === "object" ? ((o as Record<string, unknown>).value ?? (o as Record<string, unknown>).optionName) : o)).filter((v): v is string => !!v && typeof v === "string")
      : [];
    const removedNote = String((removed.note ?? removed.comment ?? "") as string).trim() || undefined;

    const by = req.cookies.get("panel_id")?.value || "pos";
    const prevRaw = (order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload)) ? (order.rawPayload as Record<string, unknown>) : {};
    const prevRemovals = Array.isArray(prevRaw.removals) ? (prevRaw.removals as unknown[]) : [];
    const rawPayload = { ...prevRaw, removals: [...prevRemovals, { at: new Date().toISOString(), by, name: removedName, quantity: removedQty }] };

    const updated = await prisma.posOrder.update({
      where: { id },
      data: { items: remaining as unknown as object, totalAmount: newTotal, rawPayload: rawPayload as object },
    });

    // Comanda de ANULACIÓN a cocina: solo si el pedido tiene espejo OnlineOrder y la
    // cocina YA lo imprimió (printedAt). Reusa el canal kitchenOnly + un round de
    // anulación (removedRound) que la cola imprime con el banner "ANULACION".
    const ooId = order.externalId?.startsWith("oo-") ? order.externalId.slice(3) : null;
    if (ooId) {
      const oo = await prisma.onlineOrder.findUnique({ where: { id: ooId }, select: { printedAt: true, deliveryAddressParts: true } });
      if (oo?.printedAt) {
        const prevParts = (oo.deliveryAddressParts && typeof oo.deliveryAddressParts === "object" && !Array.isArray(oo.deliveryAddressParts)) ? (oo.deliveryAddressParts as Record<string, unknown>) : {};
        await prisma.onlineOrder.update({
          where: { id: ooId },
          data: {
            deliveryAddressParts: {
              ...prevParts,
              kitchenOnly: true,
              annulment: true,
              removedRound: [{ name: removedName, quantity: removedQty, options: removedOptions, note: removedNote ?? null }],
            } as object,
            printedAt: null,
            printRequestedAt: new Date(),
          },
        }).catch(() => { /* el ítem igual se eliminó; la comanda de anulación es best-effort */ });
      }
    }
    void syncOnlineOrderFromPos(updated).catch(() => {});
    programarDescuentoVenta(id); // bodega: devuelve los insumos del ítem quitado
    return NextResponse.json({ order: updated, removed: { name: removedName, quantity: removedQty } });
  }

  // ── Agregar ítems a un pedido abierto (cuenta corriente de mesa) ────
  // Mesas = PosOrder dine-in al que se le suman rondas. Hasta ahora los ítems de
  // un PosOrder eran fijos; esta acción los ACUMULA y recalcula el total. Guarda
  // cada ronda en rawPayload.rounds (para imprimir la comanda de esa ronda en
  // Fase 2). La boleta lee PosOrder.items/totalAmount, así sale itemizada completa.
  // ── Editar metadata de la mesa (comensales + nombres por cliente) ──────
  // Cuentas por cliente: permite ampliar el nº de comensales (llegan más invitados)
  // y renombrar clientes, sin agregar ítems. Escribe rawPayload.mesa.{covers,guestNames}
  // y, best-effort, el OnlineOrder espejo (para que un re-espejo no lo pierda).
  if (body?.action === "updateMesaMeta") {
    const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true, rawPayload: true, externalId: true, tableLabel: true } });
    if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const prevRaw = (order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload)) ? (order.rawPayload as Record<string, unknown>) : {};
    const prevMesa = (prevRaw.mesa && typeof prevRaw.mesa === "object" && !Array.isArray(prevRaw.mesa)) ? (prevRaw.mesa as Record<string, unknown>) : {};
    const coversIn = Number(body?.covers);
    const nextCovers = Number.isFinite(coversIn) && coversIn > 0 ? Math.min(99, Math.round(coversIn)) : (Number(prevMesa.covers) > 0 ? Math.round(Number(prevMesa.covers)) : null);
    const gnIn = (body?.guestNames && typeof body.guestNames === "object" && !Array.isArray(body.guestNames)) ? (body.guestNames as Record<string, string>) : null;
    // Normaliza: descarta nombres vacíos; mantiene solo slots con texto.
    const nextGuestNames = gnIn ? Object.fromEntries(Object.entries(gnIn).map(([k, v]) => [k, String(v ?? "").trim()]).filter(([, v]) => !!v)) : ((prevMesa.guestNames && typeof prevMesa.guestNames === "object") ? prevMesa.guestNames as Record<string, string> : null);
    const mesa = { ...prevMesa, ...(nextCovers ? { covers: nextCovers } : {}), ...(nextGuestNames && Object.keys(nextGuestNames).length ? { guestNames: nextGuestNames } : {}) };
    const updated = await prisma.posOrder.update({ where: { id }, data: { rawPayload: { ...prevRaw, mesa } as object } });
    const ooId = order.externalId?.startsWith("oo-") ? order.externalId.slice(3) : null;
    if (ooId) {
      const oo = await prisma.onlineOrder.findUnique({ where: { id: ooId }, select: { deliveryAddressParts: true } }).catch(() => null);
      const prevParts = (oo?.deliveryAddressParts && typeof oo.deliveryAddressParts === "object" && !Array.isArray(oo.deliveryAddressParts)) ? (oo.deliveryAddressParts as Record<string, unknown>) : {};
      await prisma.onlineOrder.update({ where: { id: ooId }, data: { deliveryAddressParts: { ...prevParts, ...(nextCovers ? { covers: nextCovers } : {}), ...(nextGuestNames && Object.keys(nextGuestNames).length ? { guestNames: nextGuestNames } : {}) } as object } }).catch(() => {});
    }
    return NextResponse.json({ order: updated });
  }

  if (body?.action === "addItems") {
    const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true, items: true, totalAmount: true, paidAmount: true, posStatus: true, rawPayload: true, externalId: true, tableLabel: true } });
    if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    if (order.posStatus === "canceled") return NextResponse.json({ error: "El pedido está anulado" }, { status: 400 });
    const totAmt = order.totalAmount || 0;
    if (totAmt > 0 && (order.paidAmount || 0) >= totAmt) return NextResponse.json({ error: "El pedido ya está cobrado" }, { status: 400 });

    interface InItem { product_id?: string | null; name?: string; unit_price?: number; quantity?: number; comment?: string; courtesy?: boolean; seat?: number | null; options?: { value?: string; value_id?: string }[]; menu_restaurant_id?: string | null; menu_brand_name?: string | null; menu_brand_logo?: string | null }
    const incoming = Array.isArray(body?.items) ? (body.items as InItem[]) : [];
    const roundItems = incoming.map((it) => ({
      productName: String(it.name || "Ítem").trim() || "Ítem",
      quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
      unit_price: Math.max(0, Math.round(Number(it.unit_price) || 0)),
      options: (it.options ?? []).map((o) => o?.value).filter((v): v is string => !!v),
      note: it.comment?.trim() || undefined,
      courtesy: !!it.courtesy,
      // Cuentas por cliente (mesa): nº de comensal del ítem (1..N; null = compartido).
      seat: typeof it.seat === "number" && it.seat > 0 ? Math.round(it.seat) : null,
      // Plato y opciones (ids) para el descuento automático de bodega (recetas).
      product_id: typeof it.product_id === "string" && it.product_id ? it.product_id : null,
      optionIds: (it.options ?? []).map((o) => o?.value_id).filter((v): v is string => typeof v === "string" && !!v),
      // Carta compartida: conservar la marca dueña del ítem (pill multimarca en mesas + atribución).
      menuRestaurantId: it.menu_restaurant_id ?? null,
      menuBrandName: it.menu_brand_name ?? null,
      menuBrandLogo: it.menu_brand_logo ?? null,
    }));
    if (!roundItems.length) return NextResponse.json({ error: "Sin ítems para agregar" }, { status: 400 });

    const addedSubtotal = roundItems.reduce((s, it) => s + it.unit_price * it.quantity, 0);
    const prevItems = Array.isArray(order.items) ? (order.items as unknown[]) : [];
    const mergedItems = [...prevItems, ...roundItems];
    const newTotal = totAmt + addedSubtotal;

    const prevRaw = (order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload)) ? (order.rawPayload as Record<string, unknown>) : {};
    const prevRounds = Array.isArray(prevRaw.rounds) ? (prevRaw.rounds as unknown[]) : [];
    const by = req.cookies.get("panel_id")?.value || "pos";
    const rawPayload = { ...prevRaw, rounds: [...prevRounds, { at: new Date().toISOString(), by, items: roundItems }] };

    const updated = await prisma.posOrder.update({
      where: { id },
      data: { items: mergedItems as unknown as object, totalAmount: newTotal, rawPayload: rawPayload as object },
    });
    // Mesa: reencola la comanda de ESTA ronda a la cola del agente (Path B) → la
    // imprime en la impresora de cocina configurada. lastRound = solo los nuevos.
    const ooId = order.externalId?.startsWith("oo-") ? order.externalId.slice(3) : null;
    if (ooId) {
      const lastRound = roundItems.map((it) => ({ name: it.productName, quantity: it.quantity, options: it.options, note: it.note ?? null }));
      // Conservar la metadata de la mesa (comensales + garzón) al reescribir los
      // parts: se guardó al abrir la mesa y vive en rawPayload.mesa (preservado en
      // el update de arriba). Antes se descartaba en cada ronda nueva.
      const mesaMeta = (prevRaw.mesa && typeof prevRaw.mesa === "object" && !Array.isArray(prevRaw.mesa)) ? (prevRaw.mesa as Record<string, unknown>) : null;
      const mesaCovers = Number(mesaMeta?.covers) > 0 ? Math.round(Number(mesaMeta?.covers)) : null;
      const mesaGarzon = String(mesaMeta?.garzon ?? "").trim() || null;
      await prisma.onlineOrder.update({
        where: { id: ooId },
        data: {
          deliveryAddressParts: {
            dineIn: true,
            tableLabel: order.tableLabel ?? "",
            ...(mesaCovers ? { covers: mesaCovers } : {}),
            ...(mesaGarzon ? { garzon: mesaGarzon } : {}),
            lastRound,
          } as object,
          printedAt: null,
          printRequestedAt: new Date(),
        },
      }).catch(() => { /* la ronda igual se guardó; el reprint manual queda disponible */ });
    }
    void syncOnlineOrderFromPos(updated).catch(() => {});
    programarDescuentoVenta(id); // bodega: descuenta solo lo de esta ronda (idempotente)
    return NextResponse.json({ order: updated, addedRound: { items: roundItems, subtotal: addedSubtotal } });
  }

  // ── Anular pedido desde el POS (retiro/delivery) ───────────────────
  // Lo marca como cancelado (posStatus "canceled") → sale de los activos y pasa
  // al historial. Guarda el motivo en rawPayload. No borra el registro.
  if (body?.action === "cancel") {
    const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true, rawPayload: true, provider: true, externalId: true } });
    if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const reason = String(body?.reason || "").trim().slice(0, 200);
    const prevRaw = (order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload))
      ? (order.rawPayload as Record<string, unknown>) : {};
    // Auditoría: quién anula (dueño o miembro del equipo). byName = nombre legible al momento
    // de anular (queda histórico aunque luego se borre el miembro).
    const actor = await resolveActor(req, restaurantId);
    const rawPayload = { ...prevRaw, posCancel: { reason: reason || "Anulado en el POS", at: new Date().toISOString(), ...(actor.by ? { by: actor.by } : {}), ...(actor.byName ? { byName: actor.byName } : {}) } };
    let updated;
    try {
      updated = await prisma.posOrder.update({
        where: { id },
        data: { posStatus: "canceled", rawPayload },
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error("[pos-orders cancel] update falló", id, msg);
      return NextResponse.json({ error: `No se pudo anular: ${msg.slice(0, 300)}` }, { status: 500 });
    }
    void syncOnlineOrderFromPos(updated, { emailOnCancel: true }).catch(() => {});
    programarDescuentoVenta(id); // bodega: anulado → devuelve los insumos (movimiento inverso)
    // Pedido de Uber Eats: avisar a Uber. Código de rechazo enumerado desde la UI
    // (body.denyReason) con fallback "OTHER". Se intenta DENY (si aún no aceptado);
    // si ya estaba aceptado, Uber lo rechaza y recurrimos a CANCEL.
    let uberNotified: boolean | undefined;
    if (order.provider === "ubereats" && order.externalId?.startsWith("ue-")) {
      const uberId = order.externalId.slice(3);
      const code: UberDenyReason = UBER_DENY_REASONS[body?.denyReason] ? body.denyReason : "OTHER";
      // Pendiente → deny_pos_order; ya aceptado → falla el deny y recurrimos a cancel.
      // Se ESPERA el resultado para avisar en la UI si Uber quedó notificado.
      try {
        await denyUberOrder(uberId, code);
        uberNotified = true;
      } catch {
        const c = await cancelUberOrder(uberId, code).catch(() => ({ ok: false, status: 0, body: "" }));
        uberNotified = !!c.ok;
        if (!uberNotified) console.error("[ubereats] deny/cancel falló para", uberId);
      }
    }
    return NextResponse.json({ order: updated, uberNotified });
  }

  // ── Aceptar un pedido de Uber Eats (cuando el auto-aceptar está apagado) ──
  if (body?.action === "uberAccept") {
    const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true, provider: true, externalId: true, rawPayload: true } });
    if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    if (order.provider !== "ubereats" || !order.externalId?.startsWith("ue-")) return NextResponse.json({ error: "No es un pedido de Uber Eats" }, { status: 400 });
    try {
      await acceptUberOrder(order.externalId.slice(3), await uberPrepMinutes(restaurantId));
    } catch (e) {
      return NextResponse.json({ error: "No se pudo aceptar en Uber Eats: " + (e as Error).message }, { status: 502 });
    }
    const prevRaw = (order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload))
      ? { ...(order.rawPayload as Record<string, unknown>) } : {};
    delete prevRaw.uberPendingAccept;
    const updated = await prisma.posOrder.update({
      where: { id },
      data: { rawPayload: (Object.keys(prevRaw).length ? prevRaw : null) as object },
    });
    return NextResponse.json({ order: updated });
  }

  // ── Aceptar un pedido de WhatsApp «por confirmar» ─────────────────────
  // Quita la marca y pasa el pedido de WhatsApp a Aceptado (se ve igual en «Pedidos WhatsApp»).
  if (body?.action === "waAccept") {
    const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true, externalId: true, rawPayload: true } });
    if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const prevRaw = (order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload))
      ? { ...(order.rawPayload as Record<string, unknown>) } : {};
    delete prevRaw.waPendingAccept;
    const updated = await prisma.posOrder.update({ where: { id }, data: { rawPayload: (Object.keys(prevRaw).length ? prevRaw : null) as object } });
    if (order.externalId?.startsWith("oo-")) {
      const ooId = order.externalId.slice(3);
      const oo = await prisma.onlineOrder.findUnique({ where: { id: ooId }, select: { status: true, statusHistory: true, customerEmail: true } });
      if (oo && oo.status === "PENDING") {
        const history = Array.isArray(oo.statusHistory) ? (oo.statusHistory as unknown[]) : [];
        await prisma.onlineOrder.update({ where: { id: ooId }, data: { status: "ACCEPTED", statusHistory: [...history, { status: "ACCEPTED", ts: new Date().toISOString() }] as unknown as object } });
        void import("@/lib/ecommerce/orderStatusPush").then((m) => m.sendOrderStatusPush(ooId, "ACCEPTED")).catch(() => {});
        if (oo.customerEmail) void import("@/lib/ecommerce/orderEmails").then((m) => m.sendOrderStatusEmail(ooId, "ACCEPTED")).catch(() => {});
      }
    }
    return NextResponse.json({ order: updated });
  }

  // ── Editar datos del cliente ──────────────────────────────────────────
  if (body?.action === "editCustomer") {
    const newName = String(body?.customerName || "").trim();
    const newPhone = String(body?.customerPhone || "").trim();
    const newEmail = String(body?.customerEmail || "").trim();
    if (!newName && !newPhone && !newEmail) return NextResponse.json({ error: "Sin cambios" }, { status: 400 });
    const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true } });
    if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const data: Record<string, string> = {};
    if (newName) data.customerName = newName;
    if (newPhone) data.customerPhone = newPhone;
    if (newEmail) data.customerEmail = newEmail;
    const updated = await prisma.posOrder.update({ where: { id }, data });
    void syncOnlineOrderFromPos(updated).catch(() => {});
    return NextResponse.json({ order: updated });
  }

  const opsStage = (body?.opsStage || "").toString();
  if (!STAGES.includes(opsStage)) return NextResponse.json({ error: "Etapa inválida" }, { status: 400 });

  const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true, isDelivery: true, deliveryFee: true, provider: true, externalId: true, opsReadyForDeliveryAt: true, opsDispatchedAt: true, paidAmount: true, totalAmount: true, rawPayload: true, restaurant: { select: { centroPedidosConfig: true } } } });
  if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  // Un pedido con dirección pero sin monto de delivery se toma como retiro.
  const effectiveDelivery = order.isDelivery && (order.deliveryFee ?? 0) > 0;

  // Retiro + auto-entregar activado: al marcar "Listo" salta directo a "Entregado"
  // (los pedidos de retiro no tienen reparto; el cliente los retira al estar listos).
  let stage = opsStage;
  const cfg = order.restaurant?.centroPedidosConfig as { autoDeliverPickup?: boolean } | null;
  if (stage === "ready" && !effectiveDelivery && cfg?.autoDeliverPickup) stage = "delivered";

  // Timestamps de etapa (para el orden y los tiempos en la app del repartidor).
  const now = new Date();
  const data: any = { opsStage: stage };
  // Si avanzan un pedido de WhatsApp «por confirmar», queda aceptado (se quita la marca).
  const rawWa = (order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload)) ? (order.rawPayload as Record<string, unknown>) : null;
  if (rawWa?.waPendingAccept) { const { waPendingAccept: _wa, ...resto } = rawWa; data.rawPayload = Object.keys(resto).length ? resto : null; }
  if (stage === "ready") data.opsReadyForDeliveryAt = order.opsReadyForDeliveryAt ?? now;
  if (stage === "out_for_delivery") data.opsDispatchedAt = order.opsDispatchedAt ?? now;
  if (stage === "delivered") {
    data.opsDeliveredAt = now;
    // Auto-entregado de retiro: deja marcado el "listo" para el registro de tiempos.
    if (opsStage === "ready") data.opsReadyForDeliveryAt = order.opsReadyForDeliveryAt ?? now;
  }
  // Si el local mueve un pedido "hacia atrás" a preparación, se libera la asignación.
  if (stage === "preparing" || stage === "ready") {
    data.assignedDriverId = null; data.assignedTo = null; data.isAssigned = false;
    if (stage === "preparing") data.opsReadyForDeliveryAt = null;
  }

  const updated = await prisma.posOrder.update({ where: { id }, data });
  void syncOnlineOrderFromPos(updated).catch(() => {});

  // Boleta SII (SharkPOS): se emite al CERRAR el pedido (entregado) y SOLO si está
  // pagado. "Cerrar sin cobrar"/cortesía (impago) no emite. Idempotente (venta-<id>),
  // así que un pedido ya emitido en caja (mesa) no se re-emite. after() = no bloquea.
  if (stage === "delivered" && (order.totalAmount || 0) > 0 && (order.paidAmount || 0) >= (order.totalAmount || 0)) {
    after(() => emitBoletaForPosOrder(id).catch((e) => console.error("[sharkpos] emit venta", id, e)));
  }

  // Push a los repartidores en turno: el pedido de delivery propio quedó listo.
  // (Uber Eats se despacha por Uber, no por repartidores propios.)
  if (stage === "ready" && effectiveDelivery && order.provider !== "ubereats") {
    void import("@/lib/driver/notifyReady").then((m) => m.notifyDriversOrderReady({
      restaurantId, customerName: updated.customerName, addressLine: updated.addressLine, orderReference: updated.orderReference,
    })).catch(() => {});
  }

  // Pedido de Uber Eats: al marcarlo "Listo" se avisa a Uber (markReady) para que
  // asigne el despacho. El id de Uber es el externalId sin el prefijo "ue-".
  if (stage === "ready" && order.provider === "ubereats" && order.externalId?.startsWith("ue-")) {
    void markUberOrderReady(order.externalId.slice(3)).catch((e) => console.error("[ubereats] ready:", (e as Error).message));
  }

  return NextResponse.json({ order: updated });
}

/** DELETE /api/panel/ecommerce/pos-orders?restaurantId=X&id=Y → elimina un pedido
 *  (útil para limpiar pruebas o descartar duplicados). */
export async function DELETE(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  const id = req.nextUrl.searchParams.get("id") || "";
  if (!restaurantId || !id) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const order = await prisma.posOrder.findUnique({ where: { id }, select: { restaurantId: true } });
  if (!order || order.restaurantId !== restaurantId) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  await prisma.posOrder.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}

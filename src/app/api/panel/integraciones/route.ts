import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwnership } from "@/lib/ecommerce/panelAuth";
import { parseEcommerceConfig, parseCentroPedidosConfig, integrationStatus } from "@/lib/ecommerce/config";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { pyaSettingsFor, pyaConfigured } from "@/lib/ecommerce/pedidosya";
import { sharkposConfigured } from "@/lib/sharkpos/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/panel/integraciones?restaurantId=X[&registro=1&periodo=hoy|7-dias&solo=errores]
 *
 * SOLO LECTURA. Estado de las integraciones del local para Configuración › Integraciones
 * (diseño nuevo, decisión 004). NUNCA devuelve secretos: solo «conectado sí/no», los IDs
 * de Toteat (xir/xil/xiu, que no son secretos) y los últimos 4 caracteres del API Token.
 * El token del webhook NO se devuelve aquí (lo entrega, como siempre, /pos-orders/config).
 * Nada de esto escribe en la base: todas las acciones usan las APIs que ya existían.
 */

const fin4 = (s?: string | null) => (s && s.length >= 8 ? s.slice(-4) : null);
// Ventana del reintento automático (igual que lib/ecommerce/retryPos.ts).
const VENTANA_REINTENTO_H = 6;
const MAX_REINTENTOS = 60;

export async function GET(req: NextRequest) {
  const restaurantId = (req.nextUrl.searchParams.get("restaurantId") || "").trim();
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const r = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: {
      name: true, address: true, phone: true, whatsapp: true,
      ecommerceConfig: true, centroPedidosConfig: true, ecommerceStoreConfig: true,
      toteatRestaurantId: true, toteatLocalId: true, toteatUserId: true, toteatApiToken: true,
      toteatWebhookSecret: true, toteatLastSyncAt: true,
      sharkposEnabled: true, sharkposApiKey: true,
      fintocLinkToken: true,
    },
  });
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const ecom = parseEcommerceConfig(r.ecommerceConfig);
  const centro = parseCentroPedidosConfig(r.centroPedidosConfig);
  const store = parseStoreConfig(r.ecommerceStoreConfig);
  const st = integrationStatus(ecom);

  // ── Toteat ──
  const t = ecom.pos?.provider === "toteat" ? ecom.pos.toteat : undefined;
  const envio = t && (t.xir || t.xil || t.token)
    ? { xir: t.xir || null, xil: t.xil || null, xiu: t.xiu || t.xil || null, tokenFin: fin4(t.token), completo: st.pos }
    : null;
  const ventas = r.toteatApiToken || r.toteatRestaurantId
    ? { xir: r.toteatRestaurantId || null, xil: r.toteatLocalId != null ? String(r.toteatLocalId) : null, xiu: r.toteatUserId != null ? String(r.toteatUserId) : null, tokenFin: fin4(r.toteatApiToken), completo: !!(r.toteatRestaurantId && r.toteatLocalId != null && r.toteatUserId != null && r.toteatApiToken) }
    : null;
  const conectado = !!(r.toteatWebhookSecret || envio || ventas);

  const desde = new Date(Date.now() - VENTANA_REINTENTO_H * 3600_000);
  const [ultimoPos, ultimoLog, ultimoEnviado, pendientes, opciones] = conectado ? await Promise.all([
    prisma.posOrder.findFirst({ where: { restaurantId, provider: "toteat" }, orderBy: { createdAt: "desc" }, select: { createdAt: true, tableLabel: true, isDelivery: true, saleType: true } }),
    prisma.posWebhookLog.findFirst({ where: { restaurantId }, orderBy: { createdAt: "desc" }, select: { ok: true, createdAt: true } }),
    prisma.onlineOrder.findFirst({ where: { restaurantId, toteatOrderId: { not: null } }, orderBy: { createdAt: "desc" }, select: { createdAt: true, posDispatchAt: true, orderNumber: true } }),
    // Mismo criterio que el cron de reintento (lib/ecommerce/retryPos.ts).
    prisma.onlineOrder.findMany({
      where: { restaurantId, source: "ecommerce", toteatOrderId: null, posError: { not: null }, status: { notIn: ["CANCELLED"] }, createdAt: { gte: desde } },
      orderBy: { createdAt: "desc" }, take: 20,
      select: { id: true, orderNumber: true, posError: true, posRetryCount: true, createdAt: true },
    }),
    prisma.modifierTemplateOption.findMany({ where: { group: { template: { restaurantId } } }, select: { name: true, priceAdjustment: true, toteatProductId: true } }),
  ]) : [null, null, null, [], []];

  // Modificadores con precio, deduplicados por nombre+precio (igual que toteat-missing-codes).
  const mods = new Map<string, boolean>();
  for (const o of opciones) {
    if (o.priceAdjustment <= 0) continue;
    const k = `${o.name}__${o.priceAdjustment}`;
    mods.set(k, (mods.get(k) ?? false) || !!o.toteatProductId);
  }

  const toteat = {
    conectado,
    tieneTokenWebhook: !!r.toteatWebhookSecret,
    envio, ventas,
    posSendToToteat: centro.posSendToToteat === true,
    reintentoAutomatico: store.posRetryEnabled,
    ultimoRecibido: ultimoPos ? { at: ultimoPos.createdAt, mesa: ultimoPos.tableLabel || null, tipo: ultimoPos.isDelivery ? "delivery" : ultimoPos.saleType || null } : null,
    ultimoWebhook: ultimoLog ? { ok: ultimoLog.ok, at: ultimoLog.createdAt } : null,
    ultimoEnviado: ultimoEnviado ? { at: ultimoEnviado.posDispatchAt || ultimoEnviado.createdAt, numero: ultimoEnviado.orderNumber } : null,
    pendientes: pendientes.map((p) => ({ id: p.id, numero: p.orderNumber, error: (p.posError || "").slice(0, 160), agotado: p.posRetryCount >= MAX_REINTENTOS, at: p.createdAt })),
    ventasActualizadas: r.toteatLastSyncAt,
    modificadores: { conPrecio: mods.size, conCodigo: [...mods.values()].filter(Boolean).length },
  };

  // ── Demás integraciones: solo «conectado sí/no» ──
  const integraciones = {
    toteat: conectado,
    webpay: st.webpay,
    flow: st.flow,
    mercadopago: st.mercadopago,
    ubereats: st.ubereats,
    uberDirect: st.uberDirect,
    pedidosya: pyaConfigured(pyaSettingsFor(r)),
    delifast: st.delifast,
    sharkpos: !!(r.sharkposEnabled && (r.sharkposApiKey || sharkposConfigured())),
    fintoc: !!r.fintocLinkToken,
  };

  // ── Registro (opcional): pedidos que entran (PosWebhookLog) y salen (OnlineOrder) ──
  let registro: { at: Date; dir: "in" | "out"; estado: "ok" | "err"; detalle: string }[] | undefined;
  if (req.nextUrl.searchParams.get("registro") === "1" && conectado) {
    const dias = req.nextUrl.searchParams.get("periodo") === "7-dias" ? 7 : 0;
    // Inicio del día en Chile (el servidor corre en UTC).
    const hoyCl = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santiago" }));
    const offset = Date.now() - hoyCl.getTime();
    hoyCl.setHours(0, 0, 0, 0);
    const desdeReg = new Date(hoyCl.getTime() + offset - dias * 864e5);
    const soloErr = req.nextUrl.searchParams.get("solo") === "errores";

    const [logs, salidas] = await Promise.all([
      prisma.posWebhookLog.findMany({
        where: { restaurantId, createdAt: { gte: desdeReg }, ...(soloErr ? { ok: false } : {}) },
        orderBy: { createdAt: "desc" }, take: 100,
        select: { ok: true, reason: true, processed: true, createdAt: true },
      }),
      prisma.onlineOrder.findMany({
        where: { restaurantId, createdAt: { gte: desdeReg }, ...(soloErr ? { toteatOrderId: null, posError: { not: null } } : { OR: [{ toteatOrderId: { not: null } }, { posError: { not: null } }] }) },
        orderBy: { createdAt: "desc" }, take: 100,
        select: { orderNumber: true, orderType: true, toteatOrderId: true, posError: true, posDispatchAt: true, createdAt: true },
      }),
    ]);
    const motivo: Record<string, string> = {
      ok: "", json_invalido: "Llegó un mensaje que no se pudo leer · ignorado", sin_pedidos_en_payload: "Llegó un aviso sin pedidos",
    };
    registro = [
      ...logs.map((l) => ({
        at: l.createdAt, dir: "in" as const, estado: (l.ok ? "ok" : "err") as "ok" | "err",
        detalle: l.reason === "ok" ? (l.processed === 1 ? "1 pedido de Toteat" : `${l.processed} pedidos de Toteat`) : (motivo[l.reason] ?? l.reason),
      })),
      ...salidas.map((o) => ({
        at: o.posDispatchAt || o.createdAt, dir: "out" as const, estado: (o.toteatOrderId ? "ok" : "err") as "ok" | "err",
        detalle: `Pedido #${o.orderNumber ?? "—"} · ${o.toteatOrderId ? (o.orderType === "DELIVERY" ? "Delivery" : "Retiro") : (o.posError || "No se pudo enviar").slice(0, 160)}`,
      })),
    ].sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, 150);
  }

  return NextResponse.json({ integraciones, toteat, ...(registro ? { registro } : {}) });
}

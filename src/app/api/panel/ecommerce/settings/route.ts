import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { teamMemberCanAccess, demoPuede } from "@/lib/ecommerce/panelAuth";
import { parseStoreConfig, ALL_PAYMENT_METHODS } from "@/lib/ecommerce/store-config";
import { parseWaitMinutes } from "@/lib/ecommerce/scheduling";
import { chileDayStart, toChileDateStr } from "@/lib/promoDates";
import { sesionPanel } from "@/lib/sesionServidor";

/** Minutos a Int para el historial (null si no hay valor). */
const minsOrNull = (s: string): number | null => { const v = parseWaitMinutes(s, -1); return v > 0 ? v : null; };
import { parseEcommerceConfig } from "@/lib/ecommerce/config";
import { revalidateEcommerceCache } from "@/lib/ecommerce/revalidate";

async function assertOwnership(req: NextRequest, restaurantId: string): Promise<boolean> {
  const panelId = sesionPanel(req)?.id;
  if (!panelId) return false;
  if (panelId === "demo") return demoPuede(req, restaurantId);
  if (panelId.startsWith("tm_")) {
    return teamMemberCanAccess(panelId.slice(3), restaurantId);
  }
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ownerId: true } });
  return r?.ownerId === panelId;
}

function fallbackFor(r: { cartaAccentColor: string | null; orderingPaymentMethods: string | null }) {
  return {
    accent: r.cartaAccentColor,
    paymentMethods: (r.orderingPaymentMethods || "").split(",").map((s) => s.trim()).filter(Boolean),
  };
}

/** GET → config de tienda (colores, métodos de pago, notas) con defaults resueltos. */
export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId");
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { ecommerceStoreConfig: true, cartaAccentColor: true, orderingPaymentMethods: true, ecommerceConfig: true } });
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  // TUU solo se ofrece como método al dueño si el superadmin ya configuró sus
  // credenciales (si no, activarlo rompería el checkout). El resto de métodos no
  // se gatea (comportamiento previo).
  const tuuCfg = parseEcommerceConfig(r.ecommerceConfig).tuu;
  const tuuReady = !!(tuuCfg?.accountId && tuuCfg?.secretKey);
  const allMethods = ALL_PAYMENT_METHODS.filter((m) => m !== "tuu" || tuuReady);

  return NextResponse.json({ config: parseStoreConfig(r.ecommerceStoreConfig, fallbackFor(r)), allMethods });
}

/** PUT → guarda la config de tienda. */
export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const restaurantId = body?.restaurantId as string | undefined;
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { cartaAccentColor: true, orderingPaymentMethods: true, ecommerceStoreConfig: true } });
  if (!r) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const config = parseStoreConfig(body?.config, fallbackFor(r));
  // IMPORTANTE: parseStoreConfig solo conserva los campos del esquema conocido y
  // descarta cualquier clave extra. Hay datos que viven en este mismo JSON pero
  // NO están en el form de la tienda (ej. recoveryImportedClients = los correos
  // importados de clientes perdidos). Si guardáramos solo `config` se perderían al
  // guardar la Configuración de la tienda. Por eso superponemos los campos del form
  // sobre el JSON existente, preservando esas claves extra.
  const prevRaw = (r.ecommerceStoreConfig && typeof r.ecommerceStoreConfig === "object" && !Array.isArray(r.ecommerceStoreConfig))
    ? (r.ecommerceStoreConfig as Record<string, unknown>) : {};
  const merged = { ...prevRaw, ...(config as unknown as Record<string, unknown>) };
  // Historial permanente de tiempos (Delivery/Retiro/Motoristas): se registra SOLO cuando
  // alguno cambia → una fila en WaitTimeChange (append-only, sin polling). Alimenta el
  // gráfico "por hora" sin límite de días.
  const old = parseStoreConfig(prevRaw);
  const changedTimes = old.waitTimeDelivery !== config.waitTimeDelivery
    || old.waitTimePickup !== config.waitTimePickup
    || old.waitTimeDriver !== config.waitTimeDriver;
  await prisma.restaurant.update({ where: { id: restaurantId }, data: { ecommerceStoreConfig: merged as object } });
  if (changedTimes) {
    // Línea base: en el PRIMER cambio del día, se guarda también el valor VIEJO anclado al
    // inicio del día, para que el gráfico muestre el escalón (viejo → nuevo) y no una línea
    // plana. Los cambios siguientes del mismo día no re-siembran base.
    const now = Date.now();
    const startToday = chileDayStart(toChileDateStr(new Date(now)))?.getTime() ?? now;
    const by = sesionPanel(req)?.id ?? null;
    const last = await prisma.waitTimeChange.findFirst({ where: { restaurantId }, orderBy: { changedAt: "desc" }, select: { changedAt: true } }).catch(() => null);
    const rows: { restaurantId: string; changedAt?: Date; deliveryMin: number | null; pickupMin: number | null; driverMin: number | null; changedBy: string | null }[] = [];
    if (!last || last.changedAt.getTime() < startToday) {
      rows.push({ restaurantId, changedAt: new Date(startToday), deliveryMin: minsOrNull(old.waitTimeDelivery), pickupMin: minsOrNull(old.waitTimePickup), driverMin: minsOrNull(old.waitTimeDriver), changedBy: "baseline" });
    }
    rows.push({ restaurantId, deliveryMin: minsOrNull(config.waitTimeDelivery), pickupMin: minsOrNull(config.waitTimePickup), driverMin: minsOrNull(config.waitTimeDriver), changedBy: by });
    await prisma.waitTimeChange.createMany({ data: rows }).catch(() => { /* el historial no debe romper el guardado */ });
  }
  revalidateEcommerceCache({ id: restaurantId });
  return NextResponse.json({ ok: true, config });
}

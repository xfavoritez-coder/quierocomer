// Prueba gratis de 7 días (dueño, dic 2026): Tienda online, Punto de venta, Inventario, Finanzas, Pedidos Wsp,
// Recuperación, Carta inteligente, Repartidores y Reservas.
// La activa el propio local desde la vitrina del módulo, una sola vez por módulo y local, sin tarjeta.
//
// NO usa billing_subscription (un ítem TRIALING se suma al cobro mensual): se guarda aparte en
// PlatformSetting «prueba:<restaurantId>» = { [modulo]: { inicio, fin, estado } } y enciende la misma marca
// que usa el módulo (ecommerceEnabled, posEnabled, bodegaEnabled; Finanzas no tiene marca: la lee
// localesConFinanzas). No toca nada de Flow.
//
// Al vencer (cron /api/cron/pruebas, cada hora): si el local contrató algo después de empezar la prueba, el
// módulo sigue encendido; si no, se apaga y vuelve a mostrar su vitrina. Los datos (productos, pedidos,
// insumos) NO se borran: al activarlo sigue donde quedó.
// El corte es a las 5:00 de la mañana (hora de Chile) siguiente a los 7 días, para no cortar la caja en
// pleno servicio.
//
// Descuento: si activa mientras prueba, 20% el primer mes. Se pone como promo del local («Prueba gratis ·
// primer mes», mismo mecanismo que el descuento especial del superadmin) al tocar «Activar» durante la
// prueba, y el cron lo quita después del primer pago (o si no paga, 2 días después de terminar la prueba).
//
// Carta inteligente (dic 2026): su «marca» es Restaurant.plan (lo que leen el panel y la carta pública). Solo se
// ofrece con la Carta gratis (plan FREE): la prueba lo pasa a PREMIUM sin tocar subscriptionStatus, y al vencer,
// si no contrató la Carta inteligente, vuelve a FREE (los anuncios, ofertas, etc. no se borran).
// Solo servidor.
import { prisma } from "@/lib/prisma";
import { guardarPromo, leerPromo } from "@/lib/billing/promo";
import { IDS_CARTA } from "@/lib/billing/cartaPagada";
import { revalidateQrCache } from "@/lib/qr/revalidateQrCache";

export const MODULOS_PRUEBA = ["tienda-online", "punto-de-venta", "inventario", "finanzas", "pedidos-whatsapp", "recuperacion-de-clientes", "carta-inteligente", "repartidores", "reservas"] as const;
export type ModuloPrueba = (typeof MODULOS_PRUEBA)[number];
export const DIAS_PRUEBA = 7;
export const PCT_DESCUENTO = 20;
const DESCUENTO_PRUEBA_ACTIVO = false;
export const NOMBRE_PROMO = "Prueba gratis · primer mes";

export type Prueba = { inicio: string; fin: string; estado: "activa" | "terminada" | "contratada" };
export type Pruebas = Partial<Record<ModuloPrueba, Prueba>>;
type Guardado = Pruebas & { _promo?: { desde: string }; _completa?: { inicio: string; fin: string; origen: string } };

const CLAVE = (rid: string) => `prueba:${rid}`;
const MARCA: Partial<Record<ModuloPrueba, "ecommerceEnabled" | "posEnabled" | "bodegaEnabled" | "centroPedidosEnabled">> = {
  "tienda-online": "ecommerceEnabled", "punto-de-venta": "posEnabled", inventario: "bodegaEnabled",
  // Repartidores (dic 2026): su marca es la del Centro de pedidos (ver modActivo en components/v2/modulos/catalogo.ts).
  repartidores: "centroPedidosEnabled",
};
// Pedidos Wsp usa la marca al revés: orderingNavHidden = true lo esconde.
const WSP = "pedidos-whatsapp";
const ITEMS_WSP = ["d812571e-4a3e-416c-8162-2e9c1c66a16a", "pedidos-wa", "whatsapp"];
// Recuperación de clientes no tiene marca propia: se enciende con recovery.enabled de la config de la tienda.
const REC = "recuperacion-de-clientes";
const ITEMS_REC = ["recuperacion", "87bd789c-a022-431b-a6ff-6c663e113b0c", "tienda-alto"];
// Repartidores: el módulo suelto o un plan que lo trae (POS Profesional, Tienda 500 e ilimitada).
const ITEMS_REP = ["repartidores", "049ffb16-5b73-4515-8131-63fd4d39c98b", "premium", "tienda-crecer", "tienda-alto"];
// Reservas: el módulo suelto (mismo valor que ITEMS_RESERVAS de src/lib/reservas/acceso.ts).
const ITEMS_RES = ["reservas"];
async function recuperacionOn(rid: string): Promise<boolean> {
  const r = await prisma.restaurant.findUnique({ where: { id: rid }, select: { ecommerceStoreConfig: true } });
  const c = r?.ecommerceStoreConfig as { recovery?: { enabled?: boolean } } | null;
  return !!c?.recovery?.enabled;
}
// Reservas (dic 2026): su marca es «encendido» en ReservaConfig (src/lib/reservas/db.ts). Se importa al usarla para
// no cargar el módulo de Reservas en cada consulta de pruebas.
const RES = "reservas";
const CARTA = "carta-inteligente";
async function cartaContratada(rid: string): Promise<boolean> {
  return (await prisma.billingSubscription.count({ where: { restaurantId: rid, itemId: { in: IDS_CARTA }, status: "ACTIVE" } })) > 0;
}
async function encender(rid: string, m: ModuloPrueba, on: boolean) {
  if (m === CARTA) {
    const r = await prisma.restaurant.findUnique({ where: { id: rid }, select: { plan: true, slug: true } });
    if (!r) return;
    // Encender: solo desde la Carta gratis. Apagar: solo si sigue en PREMIUM y no contrató la carta (no se baja un plan pagado).
    if (on && r.plan === "FREE") await prisma.restaurant.update({ where: { id: rid }, data: { plan: "PREMIUM" } });
    if (!on && r.plan === "PREMIUM" && !(await cartaContratada(rid))) await prisma.restaurant.update({ where: { id: rid }, data: { plan: "FREE" } });
    revalidateQrCache(r.slug);
    return;
  }
  if (m === REC) {
    const r = await prisma.restaurant.findUnique({ where: { id: rid }, select: { ecommerceStoreConfig: true } });
    const prev = (r?.ecommerceStoreConfig && typeof r.ecommerceStoreConfig === "object" && !Array.isArray(r.ecommerceStoreConfig)) ? (r.ecommerceStoreConfig as Record<string, unknown>) : {};
    const rec = (prev.recovery && typeof prev.recovery === "object" ? prev.recovery : {}) as Record<string, unknown>;
    await prisma.restaurant.update({ where: { id: rid }, data: { ecommerceStoreConfig: { ...prev, recovery: { ...rec, enabled: on } } as object } });
    return;
  }
  if (m === WSP) { await prisma.restaurant.update({ where: { id: rid }, data: { orderingNavHidden: !on } }); return; }
  if (m === RES) { const { setEncendido } = await import("@/lib/reservas/db"); await setEncendido(rid, on); return; }
  const marca = MARCA[m];
  if (marca) await prisma.restaurant.update({ where: { id: rid }, data: { [marca]: on } });
}
export const esModuloPrueba = (m: string): m is ModuloPrueba => (MODULOS_PRUEBA as readonly string[]).includes(m);

function leer(v: string | null | undefined): Guardado {
  if (!v) return {};
  try { const o = JSON.parse(v); return o && typeof o === "object" ? o : {}; } catch { return {}; }
}
async function guardar(rid: string, g: Guardado) {
  const value = JSON.stringify(g);
  await prisma.platformSetting.upsert({ where: { key: CLAVE(rid) }, update: { value }, create: { key: CLAVE(rid), value } });
}

/** Pruebas de varios locales (para /api/panel/me). Sin la marca interna del descuento. */
export async function pruebasDe(ids: string[]): Promise<Record<string, Pruebas>> {
  if (!ids.length) return {};
  const rows = await prisma.platformSetting.findMany({ where: { key: { in: ids.map(CLAVE) } } }).catch(() => []);
  const out: Record<string, Pruebas> = {};
  for (const r of rows) { const { _promo, _completa, ...p } = leer(r.value); void _promo; void _completa; out[r.key.slice(7)] = p; }
  return out;
}

/** Fin de la prueba: 7 días después, a las 5:00 de la mañana de Chile siguiente. */
export function finDePrueba(inicio: Date): Date {
  const t = new Date(inicio.getTime() + DIAS_PRUEBA * 864e5);
  t.setUTCMinutes(0, 0, 0);
  const hora = (d: Date) => parseInt(new Intl.DateTimeFormat("en-US", { timeZone: "America/Santiago", hour: "2-digit", hour12: false }).format(d), 10) % 24;
  for (let i = 0; i < 30 && hora(t) !== 5; i++) t.setTime(t.getTime() + 36e5);
  return t;
}

/** ¿El local ya puede usar el módulo sin prueba? (si es así, no se ofrece). */
async function yaLoTiene(rid: string, m: ModuloPrueba): Promise<boolean> {
  const r = await prisma.restaurant.findUnique({ where: { id: rid }, select: { ecommerceEnabled: true, posEnabled: true, bodegaEnabled: true, centroPedidosEnabled: true, orderingNavHidden: true, slug: true, plan: true } });
  if (!r) return true;
  if (m === CARTA) return r.plan !== "FREE" || (await cartaContratada(rid));
  if (m === WSP) return !r.orderingNavHidden;
  if (m === REC) return recuperacionOn(rid);
  if (m === RES) { const { tieneReservas } = await import("@/lib/reservas/acceso"); return tieneReservas(rid); }
  const marca = MARCA[m];
  if (marca) return !!r[marca];
  const { localesConFinanzas } = await import("@/lib/billing/subscription-helpers");
  return (await localesConFinanzas([{ id: rid, slug: r.slug }], { sinPruebas: true })).has(rid);
}

export async function iniciarPrueba(rid: string, m: ModuloPrueba, autor?: string | null): Promise<{ ok: true; prueba: Prueba } | { ok: false; error: string }> {
  const s = await prisma.platformSetting.findUnique({ where: { key: CLAVE(rid) } }).catch(() => null);
  const g = leer(s?.value);
  if (g[m]) return { ok: false, error: "Ya usaste la prueba gratis de este módulo." };
  if (await yaLoTiene(rid, m)) return { ok: false, error: "Ya tienes este módulo activo." };
  if (m === CARTA && (await cartaRiesgosa(rid))) return { ok: false, error: "No pudimos empezar la prueba en este local. Actívala desde Mi suscripción." };
  const inicio = new Date();
  const prueba: Prueba = { inicio: inicio.toISOString(), fin: finDePrueba(inicio).toISOString(), estado: "activa" };
  g[m] = prueba;
  await guardar(rid, g);
  await encender(rid, m, true);
  await prisma.panelActivity.create({ data: { restaurantId: rid, action: "prueba_iniciada", details: { modulo: m, fin: prueba.fin, autor: autor || null } } }).catch(() => {});
  return { ok: true, prueba };
}

// ── Prueba completa (dueño, dic 2026) ──────────────────────────────────────────────────────────────────────────
// Todo local que se registra (landing, Sube tu carta, /planes…) parte con 7 días de TODOS los módulos de arriba más
// Loyalty, con el mismo corte de las pruebas por módulo (5:00 am de Chile, sin borrar datos). Se marca en «_completa».
// - Un módulo ya contratado (cualquier pago) no se toca.
// - Si el módulo ya estaba encendido sin pagarlo (p. ej. el plan PREMIUM que ponían /activar/trial y /activar/free),
//   igual se registra como prueba para que venza.
// - subscriptionStatus TRIALING + trialEndsAt quedan para el ciclo de vida del admin y los avisos; al terminar todas
//   las pruebas, si no pagó, vuelve a NONE (ver cerrarPruebasVencidas).
/** Inicia la prueba completa de un local (no hace nada si ya la tuvo). `inicio` sirve para respetar lo contratado
 *  desde esa fecha al cerrar (en locales antiguos es su fecha de creación). */
export async function iniciarPruebaCompleta(rid: string, opc: { origen: string; inicio?: Date; fin?: Date; autor?: string | null } = { origen: "registro" }): Promise<{ ok: boolean; modulos: ModuloPrueba[]; fin: string | null }> {
  const s = await prisma.platformSetting.findUnique({ where: { key: CLAVE(rid) } }).catch(() => null);
  const g = leer(s?.value);
  if (g._completa) return { ok: false, modulos: [], fin: null };
  const r = await prisma.restaurant.findUnique({ where: { id: rid }, select: { billingExempt: true, isInternal: true } });
  if (!r || r.billingExempt || r.isInternal) return { ok: false, modulos: [], fin: null };
  const ahora = new Date();
  const inicio = opc.inicio || ahora;
  const fin = opc.fin || finDePrueba(ahora);
  const modulos: ModuloPrueba[] = [], aEncender: ModuloPrueba[] = [];
  for (const m of MODULOS_PRUEBA) {
    const prev = g[m];
    // Prueba de este módulo en curso: se alarga hasta el fin de la completa. Usada o contratada: no se repite.
    if (prev) { if (prev.estado === "activa" && new Date(prev.fin) < fin) { prev.fin = fin.toISOString(); modulos.push(m); } continue; }
    if (await contratoDesde(rid, m, new Date(0))) continue;
    if (m === CARTA && (await cartaRiesgosa(rid))) continue;
    if (!(await yaLoTiene(rid, m))) aEncender.push(m);
    g[m] = { inicio: inicio.toISOString(), fin: fin.toISOString(), estado: "activa" };
    modulos.push(m);
  }
  g._completa = { inicio: inicio.toISOString(), fin: fin.toISOString(), origen: opc.origen };
  await guardar(rid, g);
  for (const m of aEncender) await encender(rid, m, true).catch((e) => console.error("[pruebas] encender", m, e));
  // Estado general (admin y avisos) y Loyalty: solo si no está pagando.
  await prisma.restaurant.updateMany({ where: { id: rid, subscriptionStatus: { in: ["NONE", "TRIALING"] } }, data: { subscriptionStatus: "TRIALING", trialEndsAt: fin } });
  await prisma.restaurant.updateMany({ where: { id: rid, loyaltyStatus: { in: ["NONE", "TRIALING"] } }, data: { loyaltyStatus: "TRIALING", loyaltyTrialEndsAt: fin } });
  await prisma.panelActivity.create({ data: { restaurantId: rid, action: "prueba_completa_iniciada", details: { origen: opc.origen, modulos, fin: fin.toISOString(), autor: opc.autor || null } } }).catch(() => {});
  return { ok: true, modulos, fin: fin.toISOString() };
}

/** Carta: el cron diario baja a FREE (y deja subscriptionStatus en NONE) a los locales con plan pagado, ACTIVE, sin
 *  tarjeta y con el período vencido. Si pasarlo a PREMIUM lo dejaría en ese caso, no se ofrece la prueba. */
async function cartaRiesgosa(rid: string): Promise<boolean> {
  const r = await prisma.restaurant.findUnique({ where: { id: rid }, select: { subscriptionStatus: true, billingExempt: true, mpSubscriptionId: true, flowCustomerId: true, currentPeriodEnd: true } });
  if (!r || r.subscriptionStatus !== "ACTIVE" || r.billingExempt || r.mpSubscriptionId || r.flowCustomerId) return false;
  return !r.currentPeriodEnd || r.currentPeriodEnd.getTime() < Date.now() + (DIAS_PRUEBA + 2) * 864e5;
}

/**
 * Al tocar «Activar» durante una prueba: deja el 20% del primer mes como promo del local.
 * No pisa un descuento especial que ya tenga (p. ej. «Cliente inicial»).
 */
export async function aplicarDescuentoPrueba(rid: string): Promise<boolean> {
  // Desactivado (dueño, dic 2026): ya no se ofrece el 20% por activar durante la prueba.
  if (!DESCUENTO_PRUEBA_ACTIVO) return false;
  const s = await prisma.platformSetting.findUnique({ where: { key: CLAVE(rid) } }).catch(() => null);
  const g = leer(s?.value);
  const ahora = Date.now();
  const enPrueba = MODULOS_PRUEBA.some((m) => g[m]?.estado === "activa" && new Date(g[m]!.fin).getTime() > ahora);
  if (!enPrueba) return false;
  const actual = await leerPromo(rid);
  if (actual && actual.nombre !== NOMBRE_PROMO) return false;
  if (!actual) {
    await guardarPromo(rid, { nombre: NOMBRE_PROMO, monto: 0, pct: PCT_DESCUENTO }, "prueba-gratis");
    g._promo = { desde: new Date().toISOString() };
    await guardar(rid, g);
  }
  return true;
}

/** ¿Contrató algo después de empezar la prueba? (cualquier ítem activado desde entonces). */
async function contratoDesde(rid: string, m: ModuloPrueba, desde: Date): Promise<boolean> {
  const where = { restaurantId: rid, status: "ACTIVE", activatedAt: { gte: desde } } as const;
  const filtro = m === "tienda-online" ? { categoryId: "tienda-online" } : m === "punto-de-venta" ? { categoryId: "__plans" } : m === WSP ? { itemId: { in: ITEMS_WSP } } : m === REC ? { itemId: { in: ITEMS_REC } } : m === CARTA ? { itemId: { in: IDS_CARTA } } : m === "repartidores" ? { itemId: { in: ITEMS_REP } } : m === RES ? { itemId: { in: ITEMS_RES } } : {};
  return (await prisma.billingSubscription.count({ where: { ...where, ...filtro } })) > 0;
}

/** Cron: cierra las pruebas vencidas y quita el descuento del primer mes cuando ya se usó. */
export async function cerrarPruebasVencidas(): Promise<{ cerradas: number; contratadas: number; promos: number }> {
  const rows = await prisma.platformSetting.findMany({ where: { key: { startsWith: "prueba:" } } });
  const ahora = Date.now();
  let cerradas = 0, contratadas = 0, promos = 0;
  for (const row of rows) {
    const rid = row.key.slice(7);
    const g = leer(row.value);
    let cambio = false;
    for (const m of MODULOS_PRUEBA) {
      const p = g[m];
      if (!p || p.estado !== "activa" || new Date(p.fin).getTime() > ahora) continue;
      if (await contratoDesde(rid, m, new Date(p.inicio))) { p.estado = "contratada"; contratadas++; }
      else {
        await encender(rid, m, false).catch(() => {});
        p.estado = "terminada"; cerradas++;
      }
      await prisma.panelActivity.create({ data: { restaurantId: rid, action: "prueba_terminada", details: { modulo: m, estado: p.estado } } }).catch(() => {});
      cambio = true;
    }
    // Descuento del primer mes: se quita después del primer pago desde que se puso, o 2 días después de
    // que terminaron todas sus pruebas sin pagar.
    if (g._promo) {
      const desde = new Date(g._promo.desde).getTime();
      const r = await prisma.restaurant.findUnique({ where: { id: rid }, select: { lastPaymentAt: true } });
      const pago = !!r?.lastPaymentAt && r.lastPaymentAt.getTime() > desde;
      const ultimoFin = Math.max(...MODULOS_PRUEBA.map((m) => (g[m] ? new Date(g[m]!.fin).getTime() : 0)));
      const activas = MODULOS_PRUEBA.some((m) => g[m]?.estado === "activa");
      if (pago || (!activas && ahora > ultimoFin + 2 * 864e5)) {
        const actual = await leerPromo(rid);
        if (actual?.nombre === NOMBRE_PROMO) await guardarPromo(rid, null, "prueba-gratis");
        delete g._promo; promos++; cambio = true;
      }
    }
    // Prueba completa terminada (ningún módulo sigue en prueba): si no pagó, deja de figurar «en prueba».
    if (g._completa && !MODULOS_PRUEBA.some((m) => g[m]?.estado === "activa") && new Date(g._completa.fin).getTime() <= ahora) {
      await prisma.restaurant.updateMany({ where: { id: rid, subscriptionStatus: "TRIALING", trialEndsAt: { lte: new Date(ahora + 6e4) } }, data: { subscriptionStatus: "NONE" } }).catch(() => {});
    }
    if (cambio) await guardar(rid, g);
  }
  return { cerradas, contratadas, promos };
}

/** Locales con prueba de Finanzas activa (para localesConFinanzas). */
export async function conPruebaFinanzas(ids: string[]): Promise<Set<string>> {
  const p = await pruebasDe(ids);
  const ahora = Date.now();
  return new Set(Object.entries(p).filter(([, x]) => x.finanzas?.estado === "activa" && new Date(x.finanzas.fin).getTime() > ahora).map(([id]) => id));
}

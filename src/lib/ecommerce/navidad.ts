// Pedidos de Navidad: configuración por local (o por marca, si tiene varias sucursales).
// Tabla propia creada con SQL (CREATE TABLE IF NOT EXISTS), igual que Campañas y Bodega:
// no está en schema.prisma a propósito. Una fila por «clave»:
//   - local independiente → su restaurantId
//   - marca multisucursal → "marca:<brandSlug>" (una sola carta de Navidad para todas)
// Los productos se guardan por NOMBRE para que sirvan en todas las sucursales de la marca.
import { prisma } from "@/lib/prisma";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { parseHours } from "@/lib/ecommerce/hours";
import { generateSlots, parseWaitMinutes, validateScheduledFor, chileParts } from "@/lib/ecommerce/scheduling";
import { limpiarNavidad, hoyChileYmd, navidadYmds, NAVIDAD_DIAS_DEFECTO, type NavidadConfig } from "@/lib/ecommerce/navidad-shared";

let tabla: Promise<unknown> | null = null;
function asegurarTabla() {
  if (!tabla) {
    tabla = prisma.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS "NavidadConfig" ("clave" TEXT PRIMARY KEY, "config" JSONB NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT now())`,
    ).catch((e) => { tabla = null; throw e; });
  }
  return tabla;
}

/** Locales que ya parten con la página de Navidad encendida (lo pidió el dueño, dic 2026). */
function encendidaPorDefecto(slug: string | null, brandSlug: string | null): boolean {
  return brandSlug === "kojo-sushi" || slug === "hand-roll";
}

export function claveNavidad(r: { id: string; brandSlug: string | null }): string {
  return r.brandSlug ? `marca:${r.brandSlug}` : r.id;
}

export function navidadPorDefecto(slug: string | null, brandSlug: string | null): NavidadConfig {
  return { activa: encendidaPorDefecto(slug, brandSlug), productos: null, estrella: null, dias: [...NAVIDAD_DIAS_DEFECTO] };
}

/** Lee la configuración (o la de por defecto si el local nunca la guardó). Nunca lanza. */
export async function leerNavidad(r: { id: string; slug: string | null; brandSlug: string | null }): Promise<NavidadConfig> {
  const base = navidadPorDefecto(r.slug, r.brandSlug);
  try {
    await asegurarTabla();
    const rows = await prisma.$queryRawUnsafe<{ config: unknown }[]>(`SELECT "config" FROM "NavidadConfig" WHERE "clave" = $1 LIMIT 1`, claveNavidad(r));
    return rows[0] ? limpiarNavidad(rows[0].config, base) : base;
  } catch (e) {
    console.error("[navidad] leer:", e);
    return base;
  }
}

export async function guardarNavidad(r: { id: string; slug: string | null; brandSlug: string | null }, raw: unknown): Promise<NavidadConfig> {
  const actual = await leerNavidad(r);
  const cfg = limpiarNavidad(raw, actual);
  await asegurarTabla();
  await prisma.$executeRawUnsafe(
    `INSERT INTO "NavidadConfig" ("clave", "config", "updatedAt") VALUES ($1, $2::jsonb, now())
     ON CONFLICT ("clave") DO UPDATE SET "config" = EXCLUDED."config", "updatedAt" = now()`,
    claveNavidad(r), JSON.stringify(cfg),
  );
  return cfg;
}

// ── Horarios reservables ────────────────────────────────────────────────────

export interface NavidadDia { ymd: string; horas: { iso: string; label: string }[] }
export interface NavidadFranjas { PICKUP: NavidadDia[]; DELIVERY: NavidadDia[] }

function diasHasta(ymd: string, now: Date): number {
  const a = new Date(`${hoyChileYmd(now)}T12:00:00Z`).getTime();
  const b = new Date(`${ymd}T12:00:00Z`).getTime();
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/** Horas que se pueden reservar en cada día de Navidad, por local y tipo de entrega.
 *  Usa el horario de la tienda (y sus cierres programados), cada 1 hora. */
export async function franjasNavidad(restaurantIds: string[], dias: string[], now: Date = new Date()): Promise<Record<string, NavidadFranjas>> {
  const ymds = navidadYmds(dias, now);
  const out: Record<string, NavidadFranjas> = {};
  if (!ymds.length || !restaurantIds.length) return out;
  const rows = await prisma.restaurant.findMany({ where: { id: { in: restaurantIds } }, select: { id: true, ecommerceStoreConfig: true, ecommerceHours: true, cartaAccentColor: true } });
  const max = diasHasta(ymds[ymds.length - 1], now);
  for (const r of rows) {
    const store = parseStoreConfig(r.ecommerceStoreConfig, { accent: r.cartaAccentColor });
    const hours = parseHours(r.ecommerceHours);
    const de = (tipo: "PICKUP" | "DELIVERY"): NavidadDia[] => {
      if (tipo === "PICKUP" ? !store.pickupEnabled : !store.deliveryEnabled) return [];
      const est = parseWaitMinutes(tipo === "DELIVERY" ? store.waitTimeDelivery : store.waitTimePickup);
      const dias = generateSlots({ hours, maxDaysAhead: max, estimatedMinutes: est, now, stepMin: 60 });
      return ymds.map((ymd) => ({ ymd, horas: dias.find((d) => d.ymd === ymd)?.slots ?? [] })).filter((d) => d.horas.length > 0);
    };
    out[r.id] = { PICKUP: de("PICKUP"), DELIVERY: de("DELIVERY") };
  }
  return out;
}

/** Valida en el servidor un pedido de Navidad: la fecha debe ser uno de los días
 *  configurados y caer dentro del horario del local (sin exigir «pedidos programados»). */
export function validarHoraNavidad(opts: { iso: string; dias: string[]; hours: ReturnType<typeof parseHours>; estimatedMinutes: number; now?: Date }): { ok: boolean; error?: string; date?: Date } {
  const now = opts.now ?? new Date();
  const date = new Date(opts.iso);
  if (isNaN(date.getTime())) return { ok: false, error: "Fecha inválida." };
  const ymds = navidadYmds(opts.dias, now);
  if (!ymds.includes(chileParts(date).ymd)) return { ok: false, error: "Ese día no está disponible para pedidos de Navidad." };
  const max = diasHasta(ymds[ymds.length - 1], now);
  return validateScheduledFor({ iso: opts.iso, hours: opts.hours, maxDaysAhead: max, estimatedMinutes: opts.estimatedMinutes, now });
}

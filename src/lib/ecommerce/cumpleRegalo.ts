// Regalo de cumpleaños de la tienda online (dueño, dic 2026). Se configura en Configuración › Mi restaurante (gratis
// para todos los locales, no es parte del módulo Campañas). El día de su cumpleaños (y los días que el local elija),
// el cliente con sesión ve un saludo en la tienda con su regalo y un código CUMPLE-XXXXXX que se aplica solo al pagar.
//   · Un regalo por cliente, por local y por año (aunque cambie su fecha de cumpleaños).
//   · Un solo uso; vence al terminar la ventana. Vale solo en el local que lo regala.
//   · Se valida en el checkout por la misma vía que los cupones de recuperación y campañas.
// Tablas propias creadas al vuelo (CREATE TABLE IF NOT EXISTS), igual que Campañas: no tocan schema.prisma.
import { prisma } from "@/lib/prisma";
import type { Result } from "@/lib/ecommerce/recoveryCoupon";

export type TipoRegalo = "saludo" | "pct" | "regalo";
export type RegaloConfig = { tipo: TipoRegalo; pct: number; texto: string; dias: number };
export type RegaloCliente = { codigo: string | null; tipo: TipoRegalo; pct: number; texto: string; vence: string; usado: boolean };

export const REGALO_DEFAULT: RegaloConfig = { tipo: "saludo", pct: 15, texto: "", dias: 7 };
export const DIAS_REGALO = [1, 7, 30] as const;

let lista: Promise<unknown> | null = null;
function tablas() {
  if (!lista) {
    lista = (async () => {
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "CumpleRegalo" (
        "restaurantId" TEXT PRIMARY KEY, "tipo" TEXT NOT NULL DEFAULT 'saludo', "pct" INTEGER NOT NULL DEFAULT 15,
        "texto" TEXT NOT NULL DEFAULT '', "dias" INTEGER NOT NULL DEFAULT 7, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT now())`);
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "CumpleCupon" (
        "cupon" TEXT PRIMARY KEY, "restaurantId" TEXT NOT NULL, "qrUserId" TEXT NOT NULL, "email" TEXT NOT NULL,
        "anio" INTEGER NOT NULL, "tipo" TEXT NOT NULL, "pct" INTEGER, "texto" TEXT, "vence" TIMESTAMP(3) NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now())`);
      await prisma.$executeRawUnsafe(`CREATE UNIQUE INDEX IF NOT EXISTS "CumpleCupon_rest_user_anio_key" ON "CumpleCupon" ("restaurantId", "qrUserId", "anio")`);
    })().catch((e) => { lista = null; throw e; });
  }
  return lista;
}

const limpiar = (c: Partial<RegaloConfig> | null | undefined): RegaloConfig => {
  const tipo: TipoRegalo = c?.tipo === "pct" || c?.tipo === "regalo" ? c.tipo : "saludo";
  const pct = Math.min(50, Math.max(5, Math.round(Number(c?.pct) || 15)));
  const texto = String(c?.texto ?? "").trim().slice(0, 40);
  const dias = (DIAS_REGALO as readonly number[]).includes(Number(c?.dias)) ? Number(c?.dias) : 7;
  return { tipo: tipo === "regalo" && !texto ? "saludo" : tipo, pct, texto, dias };
};

export async function leerRegalo(restaurantId: string): Promise<RegaloConfig> {
  try {
    await tablas();
    const rs = await prisma.$queryRaw<RegaloConfig[]>`SELECT "tipo","pct","texto","dias" FROM "CumpleRegalo" WHERE "restaurantId" = ${restaurantId} LIMIT 1`;
    return rs[0] ? limpiar(rs[0]) : REGALO_DEFAULT;
  } catch { return REGALO_DEFAULT; }
}

export async function guardarRegalo(restaurantId: string, c: Partial<RegaloConfig>): Promise<RegaloConfig> {
  const v = limpiar(c);
  await tablas();
  await prisma.$executeRaw`INSERT INTO "CumpleRegalo" ("restaurantId","tipo","pct","texto","dias","updatedAt") VALUES (${restaurantId}, ${v.tipo}, ${v.pct}, ${v.texto}, ${v.dias}, now())
    ON CONFLICT ("restaurantId") DO UPDATE SET "tipo" = EXCLUDED."tipo", "pct" = EXCLUDED."pct", "texto" = EXCLUDED."texto", "dias" = EXCLUDED."dias", "updatedAt" = now()`;
  return v;
}

/** Hoy en Chile como medianoche UTC de esa fecha (para comparar solo fechas). */
function hoyChile(now = new Date()): number {
  const s = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const [y, m, d] = s.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * ¿Estamos en la ventana del cumpleaños? (desde el día del cumpleaños y por `dias` días). birthDate se guarda como
 * fecha (medianoche UTC). Un 29 de febrero se celebra el 1 de marzo en años no bisiestos.
 */
export function ventanaCumple(birthDate: Date | null, dias: number, now = new Date()): { anio: number; esHoy: boolean; fin: Date } | null {
  if (!birthDate) return null;
  const hoy = hoyChile(now);
  const y = new Date(hoy).getUTCFullYear();
  for (const anio of [y, y - 1]) {
    const b = Date.UTC(anio, birthDate.getUTCMonth(), birthDate.getUTCDate());
    if (hoy >= b && hoy < b + Math.max(1, dias) * 864e5) {
      // Vence al final del último día en Chile (≈ 04:00 UTC del día siguiente; se usa 04:00 todo el año).
      return { anio, esHoy: hoy === b, fin: new Date(b + Math.max(1, dias) * 864e5 + 4 * 3600e3) };
    }
  }
  return null;
}

const ALFA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const nuevoCodigo = () => `CUMPLE-${Array.from({ length: 6 }, () => ALFA[Math.floor(Math.random() * ALFA.length)]).join("")}`;
export const esCuponCumple = (code: string) => /^CUMPLE-[A-Z2-9]{6}$/.test(code.toUpperCase().trim());

/**
 * El regalo del cliente si hoy está en la ventana de su cumpleaños. Crea su código la primera vez (uno por año).
 * Devuelve null fuera de la ventana. Con tipo "saludo" devuelve el saludo sin código.
 */
export async function regaloDelCliente(restaurantId: string, u: { id: string; email: string; birthDate: Date | null }): Promise<{ esHoy: boolean; regalo: RegaloCliente | null } | null> {
  // Sin consultar nada si faltan más de 30 días (la ventana más larga): así el saludo no cuesta en el resto del año.
  if (!u.birthDate || !ventanaCumple(u.birthDate, 30)) return null;
  const cfg = await leerRegalo(restaurantId);
  const v = ventanaCumple(u.birthDate, cfg.dias);
  if (!v) return null;
  if (cfg.tipo === "saludo") return { esHoy: v.esHoy, regalo: null };
  try {
    await tablas();
    // Mismo regalo que le llegó por correo (Campañas › Cumpleaños): se busca también por correo.
    let fila = (await prisma.$queryRaw<{ cupon: string; tipo: string; pct: number | null; texto: string | null; vence: Date }[]>`
      SELECT "cupon","tipo","pct","texto","vence" FROM "CumpleCupon" WHERE "restaurantId" = ${restaurantId} AND "anio" = ${v.anio}
        AND ("qrUserId" = ${u.id} OR lower("email") = lower(${u.email})) ORDER BY "createdAt" ASC LIMIT 1`)[0];
    if (!fila) {
      const cupon = nuevoCodigo();
      await prisma.$executeRaw`INSERT INTO "CumpleCupon" ("cupon","restaurantId","qrUserId","email","anio","tipo","pct","texto","vence")
        VALUES (${cupon}, ${restaurantId}, ${u.id}, ${u.email}, ${v.anio}, ${cfg.tipo}, ${cfg.tipo === "pct" ? cfg.pct : null}, ${cfg.tipo === "regalo" ? cfg.texto : null}, ${v.fin})
        ON CONFLICT DO NOTHING`;
      fila = (await prisma.$queryRaw<{ cupon: string; tipo: string; pct: number | null; texto: string | null; vence: Date }[]>`
        SELECT "cupon","tipo","pct","texto","vence" FROM "CumpleCupon" WHERE "restaurantId" = ${restaurantId} AND "qrUserId" = ${u.id} AND "anio" = ${v.anio} LIMIT 1`)[0];
    }
    if (!fila) return { esHoy: v.esHoy, regalo: null };
    const usado = (await prisma.ecommerceCouponUse.count({ where: { couponCode: fila.cupon } })) > 0;
    const tipo: TipoRegalo = fila.tipo === "regalo" ? "regalo" : "pct";
    return { esHoy: v.esHoy, regalo: { codigo: fila.cupon, tipo, pct: fila.pct || 0, texto: fila.texto || "", vence: new Date(fila.vence).toISOString(), usado } };
  } catch {
    return { esHoy: v.esHoy, regalo: null };
  }
}

/** Texto corto del regalo para el panel: «15% de descuento», «Postre gratis» o null si es solo el saludo. */
export const describirRegalo = (c: RegaloConfig): string | null => (c.tipo === "pct" ? `${c.pct}% de descuento` : c.tipo === "regalo" ? c.texto : null);

export type RegaloCorreo = { codigo: string; tipo: "pct" | "regalo"; pct: number | null; texto: string | null; vence: Date };

/**
 * El regalo de cumpleaños para el correo de Campañas (automática «Cumpleaños», que se envía el mismo día del cumpleaños).
 * Es el MISMO regalo y el MISMO código que el cliente ve en la tienda: un solo regalo por cliente, por local y por año.
 * Si el cliente no tiene cuenta (p. ej. solo es miembro de Loyalty), el código queda amarrado a su correo y la tienda lo
 * reconoce cuando entra con ese correo. Devuelve null si el local eligió «Solo el saludo».
 */
export async function regalosParaCorreo(restaurantId: string, emails: string[], now = new Date()): Promise<Map<string, RegaloCorreo>> {
  const out = new Map<string, RegaloCorreo>();
  const lista = [...new Set(emails.map((e) => e.toLowerCase().trim()).filter(Boolean))];
  if (!lista.length) return out;
  const cfg = await leerRegalo(restaurantId);
  if (cfg.tipo === "saludo") return out;
  await tablas();
  const hoy = hoyChile(now);
  const anio = new Date(hoy).getUTCFullYear();
  const fin = new Date(hoy + Math.max(1, cfg.dias) * 864e5 + 4 * 3600e3);
  const users = await prisma.qRUser.findMany({ where: { email: { in: lista, mode: "insensitive" } }, select: { id: true, email: true } });
  const idDe = new Map(users.map((u) => [u.email.toLowerCase(), u.id]));
  type Fila = { cupon: string; email: string; tipo: string; pct: number | null; texto: string | null; vence: Date };
  const leer = () => prisma.$queryRaw<Fila[]>`
    SELECT DISTINCT ON (lower("email")) "cupon", lower("email") AS "email", "tipo","pct","texto","vence" FROM "CumpleCupon"
    WHERE "restaurantId" = ${restaurantId} AND "anio" = ${anio} AND lower("email") = ANY(${lista}) ORDER BY lower("email"), "createdAt" ASC`;
  const ya = new Set((await leer()).map((f) => f.email));
  for (const e of lista) {
    if (ya.has(e)) continue;
    await prisma.$executeRaw`INSERT INTO "CumpleCupon" ("cupon","restaurantId","qrUserId","email","anio","tipo","pct","texto","vence")
      VALUES (${nuevoCodigo()}, ${restaurantId}, ${idDe.get(e) || `correo:${e}`}, ${e}, ${anio}, ${cfg.tipo}, ${cfg.tipo === "pct" ? cfg.pct : null}, ${cfg.tipo === "regalo" ? cfg.texto : null}, ${fin})
      ON CONFLICT DO NOTHING`.catch(() => 0);
  }
  for (const f of await leer()) {
    out.set(f.email, { codigo: f.cupon, tipo: f.tipo === "regalo" ? "regalo" : "pct", pct: f.pct, texto: f.texto, vence: new Date(f.vence) });
  }
  return out;
}

/** Valida un código CUMPLE-XXXXXX en el checkout (mismo contrato que validateRecoveryCoupon). */
export async function validarCuponCumple(rawCode: string, restaurantId: string): Promise<Result> {
  const code = rawCode.toUpperCase().trim();
  let fila: { restaurantId: string; tipo: string; pct: number | null; texto: string | null; vence: Date } | undefined;
  try {
    await tablas();
    fila = (await prisma.$queryRaw<{ restaurantId: string; tipo: string; pct: number | null; texto: string | null; vence: Date }[]>`
      SELECT "restaurantId","tipo","pct","texto","vence" FROM "CumpleCupon" WHERE "cupon" = ${code} LIMIT 1`)[0];
  } catch { fila = undefined; }
  if (!fila) return { ok: false, error: "Cupón no encontrado" };
  if (fila.restaurantId !== restaurantId) return { ok: false, error: "Este regalo vale solo en el local que te lo regaló" };
  if (new Date(fila.vence).getTime() < Date.now()) return { ok: false, error: "Tu regalo de cumpleaños ya venció" };
  if ((await prisma.ecommerceCouponUse.count({ where: { couponCode: code } })) > 0) return { ok: false, error: "Ya usaste tu regalo de cumpleaños" };
  if (fila.tipo === "regalo") {
    return { ok: true, coupon: { id: code, code, type: "product", label: fila.texto || "Regalo de cumpleaños", freeProductId: null, discountType: "fixed", discountValue: 0, maxDiscountAmount: null, discountIncludesDelivery: false } };
  }
  const pct = Math.min(50, Math.max(1, fila.pct || 0));
  return { ok: true, coupon: { id: code, code, type: "discount", label: `${pct}% de cumpleaños`, freeProductId: null, discountType: "percent", discountValue: pct, maxDiscountAmount: null, discountIncludesDelivery: false } };
}

// Actividad del cliente en la tienda online (dueño, dic 2026): qué hizo cada persona en la tienda, para verlo en
// Clientes › ficha › Actividad. Guarda: entró a la tienda, abrió un producto, agregó o quitó del carrito, entró a pagar,
// dejó el carrito sin pedir, hizo el pedido, probó un cupón, tocó «Repetir pedido», vio o cerró su resumen del año,
// marcó o quitó un favorito y entró a sus favoritos.
// Tabla propia creada al vuelo (CREATE TABLE IF NOT EXISTS), igual que «Viste hace poco»: no toca schema.prisma.
// Se escribe siempre DESPUÉS de responder (after) y en lotes, así no pone más lenta la tienda.
import { Prisma } from "@prisma/client";
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";

export const TIPOS_ACTIVIDAD = [
  "tienda_visita", "producto_ver", "carrito_agregar", "carrito_quitar", "checkout_inicio", "checkout_abandono",
  "pedido_hecho", "cupon", "repetir_pedido", "tuanio_ver", "tuanio_cerrar", "favorito_agregar", "favorito_quitar", "favoritos_ver",
] as const;
export type TipoActividad = (typeof TIPOS_ACTIVIDAD)[number];
const TIPOS = new Set<string>(TIPOS_ACTIVIDAD);
export const esTipoActividad = (t: unknown): t is TipoActividad => typeof t === "string" && TIPOS.has(t);

let lista: Promise<unknown> | null = null;
function tabla() {
  if (!lista) {
    lista = (async () => {
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "ClienteActividadTienda" (
        "id" TEXT PRIMARY KEY, "restaurantId" TEXT NOT NULL, "qrUserId" TEXT, "guestId" TEXT,
        "tipo" TEXT NOT NULL, "detalle" JSONB, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now())`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "ClienteActividadTienda_qr_idx" ON "ClienteActividadTienda" ("qrUserId", "createdAt")`);
      await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "ClienteActividadTienda_guest_idx" ON "ClienteActividadTienda" ("guestId", "createdAt")`);
    })().catch((e) => { lista = null; throw e; });
  }
  return lista;
}

/** Deja el detalle chico y seguro: textos de hasta 120 letras, números, sí/no y listas cortas (los productos del carrito). */
function limpiar(v: unknown, prof = 0): unknown {
  if (v == null) return null;
  if (typeof v === "string") return v.slice(0, 120);
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
  if (typeof v === "boolean") return v;
  if (prof >= 2) return null;
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => limpiar(x, prof + 1));
  if (typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 12)) if (/^[a-zA-Z]{1,16}$/.test(k)) o[k] = limpiar(x, prof + 1);
    return o;
  }
  return null;
}

export type FilaActividad = { restaurantId: string; qrUserId: string | null; guestId: string | null; tipo: TipoActividad; detalle?: unknown; t?: Date };

/** Guarda varias acciones en un solo INSERT. Nunca lanza error (si falla, la tienda sigue igual). */
export async function guardarActividad(filas: FilaActividad[]): Promise<void> {
  const ok = filas.filter((f) => f.restaurantId && (f.qrUserId || f.guestId) && esTipoActividad(f.tipo)).slice(0, 40);
  if (!ok.length) return;
  try {
    await tabla();
    const valores = ok.map((f) => Prisma.sql`(${randomUUID()}, ${f.restaurantId.slice(0, 64)}, ${f.qrUserId?.slice(0, 64) || null}, ${f.guestId?.slice(0, 64) || null},
      ${f.tipo}, ${f.detalle == null ? null : JSON.stringify(limpiar(f.detalle))}::jsonb, ${f.t || new Date()})`);
    await prisma.$executeRaw`INSERT INTO "ClienteActividadTienda" ("id","restaurantId","qrUserId","guestId","tipo","detalle","createdAt") VALUES ${Prisma.join(valores)}`;
  } catch (e) {
    console.warn("[actividad-tienda] no se guardó:", (e as Error)?.message?.slice(0, 120));
  }
}

export type ActividadLeida = { restaurantId: string; tipo: TipoActividad; detalle: Record<string, unknown> | null; t: Date };

/** Lo que hizo una persona (sus cuentas y sus dispositivos) en las tiendas de esos locales, lo más nuevo primero. */
export async function leerActividad(restaurantIds: string[], qrUserIds: string[], guestIds: string[], max = 600): Promise<ActividadLeida[]> {
  const qr = qrUserIds.filter(Boolean).slice(0, 50);
  const gs = guestIds.filter(Boolean).slice(0, 50);
  if (!restaurantIds.length || (!qr.length && !gs.length)) return [];
  try {
    await tabla();
    const quien = [
      ...(qr.length ? [Prisma.sql`"qrUserId" IN (${Prisma.join(qr)})`] : []),
      ...(gs.length ? [Prisma.sql`"guestId" IN (${Prisma.join(gs)})`] : []),
    ];
    const rs = await prisma.$queryRaw<{ restaurantId: string; tipo: string; detalle: unknown; createdAt: Date }[]>`
      SELECT "restaurantId", "tipo", "detalle", "createdAt" FROM "ClienteActividadTienda"
      WHERE (${Prisma.join(quien, " OR ")}) AND "restaurantId" IN (${Prisma.join(restaurantIds)})
        AND "createdAt" > now() - interval '365 days'
      ORDER BY "createdAt" DESC LIMIT ${max}`;
    return rs.filter((r) => esTipoActividad(r.tipo)).map((r) => ({
      restaurantId: r.restaurantId, tipo: r.tipo as TipoActividad, t: r.createdAt,
      detalle: r.detalle && typeof r.detalle === "object" && !Array.isArray(r.detalle) ? (r.detalle as Record<string, unknown>) : null,
    }));
  } catch { return []; }
}

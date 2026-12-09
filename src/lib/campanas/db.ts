// Campañas (Clientes › Campañas, dic 2026). Tablas propias, ADITIVAS: se crean solas la primera vez que se usan
// (CREATE TABLE IF NOT EXISTS), igual que Bodega y Tiempos. No están en schema.prisma a propósito: así ninguna
// consulta de Prisma falla en producción antes de que existan. SQL equivalente en prisma/migrations/campanas.sql.
import { prisma } from "@/lib/prisma";

let listo: Promise<void> | null = null;

const SQL = [
  `CREATE TABLE IF NOT EXISTS "Campana" (
    "id" TEXT PRIMARY KEY,
    "restaurantId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'manual',
    "autoKey" TEXT,
    "nombre" TEXT NOT NULL DEFAULT '',
    "estado" TEXT NOT NULL DEFAULT 'borrador',
    "filtros" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "asunto" TEXT NOT NULL DEFAULT '',
    "cuerpo" TEXT NOT NULL DEFAULT '',
    "cupon" JSONB,
    "config" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "activa" BOOLEAN NOT NULL DEFAULT false,
    "programadaPara" TIMESTAMP(3),
    "enviadaAt" TIMESTAMP(3),
    "total" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS "Campana_restaurantId_idx" ON "Campana" ("restaurantId")`,
  `CREATE INDEX IF NOT EXISTS "Campana_estado_idx" ON "Campana" ("estado")`,
  `CREATE TABLE IF NOT EXISTS "CampanaEnvio" (
    "id" TEXT PRIMARY KEY,
    "campanaId" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "clave" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "nombre" TEXT,
    "telefono" TEXT,
    "vars" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "cupon" TEXT,
    "cuponPct" INTEGER,
    "cuponVence" TIMESTAMP(3),
    "estado" TEXT NOT NULL DEFAULT 'pendiente',
    "lote" TEXT,
    "emailLogId" TEXT,
    "error" TEXT,
    "sentAt" TIMESTAMP(3),
    "convertidoAt" TIMESTAMP(3),
    "orderId" TEXT,
    "ventas" INTEGER NOT NULL DEFAULT 0,
    "cuponUsado" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "CampanaEnvio_campana_clave_key" ON "CampanaEnvio" ("campanaId", "clave")`,
  `CREATE INDEX IF NOT EXISTS "CampanaEnvio_cupon_idx" ON "CampanaEnvio" ("cupon")`,
  `CREATE INDEX IF NOT EXISTS "CampanaEnvio_email_idx" ON "CampanaEnvio" ("email", "sentAt")`,
  `CREATE INDEX IF NOT EXISTS "CampanaEnvio_restaurant_sent_idx" ON "CampanaEnvio" ("restaurantId", "sentAt")`,
  `CREATE INDEX IF NOT EXISTS "CampanaEnvio_campana_estado_idx" ON "CampanaEnvio" ("campanaId", "estado")`,
  `CREATE TABLE IF NOT EXISTS "CampanaBaja" (
    "marca" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CampanaBaja_pkey" PRIMARY KEY ("marca", "email")
  )`,
];

/** Crea las tablas de Campañas si no existen (una vez por proceso). */
export function asegurarTablas(): Promise<void> {
  if (!listo) {
    listo = (async () => {
      for (const s of SQL) await prisma.$executeRawUnsafe(s);
    })().catch((e) => { listo = null; throw e; });
  }
  return listo;
}

/** Clave de la marca para las bajas: el brandSlug (sucursales hermanas) o el propio local. */
export async function marcaDe(restaurantId: string): Promise<string> {
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { brandSlug: true } });
  return r?.brandSlug ? "b:" + r.brandSlug : "r:" + restaurantId;
}

/** Sucursales de la misma marca (incluye la propia). */
export async function sucursalesMarca(restaurantId: string): Promise<string[]> {
  const r = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { brandSlug: true } });
  if (!r?.brandSlug) return [restaurantId];
  const sib = await prisma.restaurant.findMany({ where: { brandSlug: r.brandSlug }, select: { id: true } });
  return [...new Set([restaurantId, ...sib.map((x) => x.id)])];
}

export const nuevoId = (n = 24) => {
  const abc = "abcdefghijklmnopqrstuvwxyz0123456789";
  const b = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(b, (x) => abc[x % abc.length]).join("");
};

export type CampanaRow = {
  id: string; restaurantId: string; tipo: "manual" | "auto"; autoKey: string | null; nombre: string; estado: string;
  filtros: Record<string, unknown>; asunto: string; cuerpo: string; cupon: { pct: number; dias: number } | null;
  config: Record<string, unknown>; activa: boolean; programadaPara: Date | null; enviadaAt: Date | null; total: number;
  createdAt: Date; updatedAt: Date;
};

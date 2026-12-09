-- Clientes › Campañas (dic 2026). Aditivo e idempotente. Las tablas también se crean solas al primer uso
-- (src/lib/campanas/db.ts). NO usar prisma db push.

CREATE TABLE IF NOT EXISTS "Campana" (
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
  );

CREATE INDEX IF NOT EXISTS "Campana_restaurantId_idx" ON "Campana" ("restaurantId");

CREATE INDEX IF NOT EXISTS "Campana_estado_idx" ON "Campana" ("estado");

CREATE TABLE IF NOT EXISTS "CampanaEnvio" (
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
  );

CREATE UNIQUE INDEX IF NOT EXISTS "CampanaEnvio_campana_clave_key" ON "CampanaEnvio" ("campanaId", "clave");

CREATE INDEX IF NOT EXISTS "CampanaEnvio_cupon_idx" ON "CampanaEnvio" ("cupon");

CREATE INDEX IF NOT EXISTS "CampanaEnvio_email_idx" ON "CampanaEnvio" ("email", "sentAt");

CREATE INDEX IF NOT EXISTS "CampanaEnvio_restaurant_sent_idx" ON "CampanaEnvio" ("restaurantId", "sentAt");

CREATE INDEX IF NOT EXISTS "CampanaEnvio_campana_estado_idx" ON "CampanaEnvio" ("campanaId", "estado");

CREATE TABLE IF NOT EXISTS "CampanaBaja" (
    "marca" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CampanaBaja_pkey" PRIMARY KEY ("marca", "email")
  );

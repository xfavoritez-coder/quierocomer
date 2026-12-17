-- Reservas (dic 2026). Tablas ADITIVAS: la app las crea sola (lib/reservas/db.ts › asegurarTablas).
-- Este archivo es solo referencia; no está en schema.prisma a propósito.

CREATE TABLE IF NOT EXISTS "ReservaConfig" (
    "restaurantId" TEXT PRIMARY KEY,
    "encendido" BOOLEAN NOT NULL DEFAULT false,
    "config" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

CREATE TABLE IF NOT EXISTS "Reserva" (
    "id" TEXT PRIMARY KEY,
    "restaurantId" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "clave" TEXT NOT NULL DEFAULT '',
    "nombre" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "telefono" TEXT NOT NULL DEFAULT '',
    "personas" INTEGER NOT NULL DEFAULT 2,
    "fecha" TEXT NOT NULL,
    "hora" TEXT NOT NULL,
    "inicio" TIMESTAMP(3) NOT NULL,
    "duracionMin" INTEGER NOT NULL DEFAULT 90,
    "mesas" TEXT[] NOT NULL DEFAULT '{}',
    "estado" TEXT NOT NULL DEFAULT 'reservada',
    "origen" TEXT NOT NULL DEFAULT 'web',
    "comentario" TEXT NOT NULL DEFAULT '',
    "notaInterna" TEXT NOT NULL DEFAULT '',
    "marketing" BOOLEAN NOT NULL DEFAULT false,
    "pidioConfirmacionAt" TIMESTAMP(3),
    "respuesta" TEXT,
    "respuestaAt" TIMESTAMP(3),
    "llegoAt" TIMESTAMP(3),
    "sentadoAt" TIMESTAMP(3),
    "terminoAt" TIMESTAMP(3),
    "canceladaAt" TIMESTAMP(3),
    "canceladaPor" TEXT,
    "encuestaEnviadaAt" TIMESTAMP(3),
    "nota" INTEGER,
    "opinion" TEXT,
    "opinionAt" TIMESTAMP(3),
    "fueGoogle" BOOLEAN NOT NULL DEFAULT false,
    "opinionLeida" BOOLEAN NOT NULL DEFAULT false,
    "extId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

CREATE UNIQUE INDEX IF NOT EXISTS "Reserva_token_key" ON "Reserva" ("token");

CREATE INDEX IF NOT EXISTS "Reserva_rest_fecha_idx" ON "Reserva" ("restaurantId", "fecha");

CREATE INDEX IF NOT EXISTS "Reserva_rest_clave_idx" ON "Reserva" ("restaurantId", "clave");

CREATE INDEX IF NOT EXISTS "Reserva_estado_inicio_idx" ON "Reserva" ("estado", "inicio");

CREATE UNIQUE INDEX IF NOT EXISTS "Reserva_rest_ext_key" ON "Reserva" ("restaurantId", "extId");

CREATE TABLE IF NOT EXISTS "ReservaCliente" (
    "id" TEXT PRIMARY KEY,
    "restaurantId" TEXT NOT NULL,
    "clave" TEXT NOT NULL,
    "nombre" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "telefono" TEXT NOT NULL DEFAULT '',
    "notas" TEXT NOT NULL DEFAULT '',
    "etiquetas" TEXT[] NOT NULL DEFAULT '{}',
    "marketing" BOOLEAN NOT NULL DEFAULT false,
    "origen" TEXT NOT NULL DEFAULT 'reserva',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

CREATE UNIQUE INDEX IF NOT EXISTS "ReservaCliente_rest_clave_key" ON "ReservaCliente" ("restaurantId", "clave");

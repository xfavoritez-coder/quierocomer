-- Registro de instalaciones del widget de pantalla de inicio (app Hand Roll), dic-2026.
-- Un row por dispositivo (deviceId = UUID anónimo del teléfono) + atribución al cliente
-- con sesión (qrUserId / nombre / teléfono). Lo consume el panel Mi app → Widget.
-- Aditivo e idempotente (seguro de re-ejecutar). NO usar prisma db push.
CREATE TABLE IF NOT EXISTS "WidgetInstall" (
  "id"            TEXT NOT NULL,
  "restaurantId"  TEXT NOT NULL,
  "deviceId"      TEXT NOT NULL,
  "platform"      TEXT NOT NULL,
  "qrUserId"      TEXT,
  "customerName"  TEXT,
  "customerEmail" TEXT,
  "customerPhone" TEXT,
  "active"        BOOLEAN NOT NULL DEFAULT true,
  "firstSeenAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WidgetInstall_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "WidgetInstall_restaurantId_deviceId_key"
  ON "WidgetInstall" ("restaurantId", "deviceId");
CREATE INDEX IF NOT EXISTS "WidgetInstall_restaurantId_idx"
  ON "WidgetInstall" ("restaurantId");
CREATE INDEX IF NOT EXISTS "WidgetInstall_restaurantId_active_idx"
  ON "WidgetInstall" ("restaurantId", "active");
CREATE INDEX IF NOT EXISTS "WidgetInstall_qrUserId_idx"
  ON "WidgetInstall" ("qrUserId");

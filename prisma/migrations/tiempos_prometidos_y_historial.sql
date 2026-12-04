-- Tiempos de entrega: snapshot por pedido + historial permanente (dic-2026).
-- Aditivo e idempotente. NO usar prisma db push (borra tablas no-Prisma).

-- Tiempo prometido al cliente, guardado al crear cada pedido (delivery/retiro).
ALTER TABLE "PosOrder"    ADD COLUMN IF NOT EXISTS "promisedMinutes" INTEGER;
ALTER TABLE "OnlineOrder" ADD COLUMN IF NOT EXISTS "promisedMinutes" INTEGER;

-- Historial append-only de los tiempos mostrados (Delivery/Retiro/Motoristas).
CREATE TABLE IF NOT EXISTS "WaitTimeChange" (
  "id"           TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "changedAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deliveryMin"  INTEGER,
  "pickupMin"    INTEGER,
  "driverMin"    INTEGER,
  "changedBy"    TEXT,
  CONSTRAINT "WaitTimeChange_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "WaitTimeChange_restaurantId_changedAt_idx"
  ON "WaitTimeChange" ("restaurantId", "changedAt");

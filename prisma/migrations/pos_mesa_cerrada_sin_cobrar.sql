-- Mesa cerrada SIN cobrar (venta a crédito / fiado): columna durable que saca la
-- mesa del board aunque quede impaga. El webhook de Toteat NO escribe este campo,
-- así que un reenvío de su "Webhook Global" no revive la mesa cerrada.
-- Aditiva e idempotente (seguro de re-ejecutar). Ver schema.prisma PosOrder.
ALTER TABLE "PosOrder" ADD COLUMN IF NOT EXISTS "closedUnpaidAt" TIMESTAMP(3);

-- 004 · Inventario v61: historial de conteos y mermas con motivo.
-- Solo AGREGA columnas nulas: no afecta a la app actual.
ALTER TABLE "MovimientoInsumo" ADD COLUMN IF NOT EXISTS "mermaMotivo" TEXT;
ALTER TABLE "MovimientoInsumo" ADD COLUMN IF NOT EXISTS "registradoPor" TEXT;
ALTER TABLE "Conteo" ADD COLUMN IF NOT EXISTS "contadoPor" TEXT;
ALTER TABLE "Conteo" ADD COLUMN IF NOT EXISTS "diferencia" DOUBLE PRECISION;
ALTER TABLE "ConteoLinea" ADD COLUMN IF NOT EXISTS "stockSistema" DOUBLE PRECISION;

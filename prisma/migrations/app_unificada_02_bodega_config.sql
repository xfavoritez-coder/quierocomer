-- 004 · Inventario v61: configuración de conteo y avisos de la bodega.
-- Solo AGREGA columnas (con default): no afecta a la app actual.
ALTER TABLE "Bodega" ADD COLUMN IF NOT EXISTS "conteoCiego" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Bodega" ADD COLUMN IF NOT EXISTS "recordatorioConteo" TEXT DEFAULT 'lunes';
ALTER TABLE "Bodega" ADD COLUMN IF NOT EXISTS "avisoMinimo" BOOLEAN NOT NULL DEFAULT true;

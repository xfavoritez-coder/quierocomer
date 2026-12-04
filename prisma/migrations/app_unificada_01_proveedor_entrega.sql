-- 004 · Inventario v61: días de entrega y hora límite del proveedor.
-- Solo AGREGA columnas (con default): no afecta a la app actual.
ALTER TABLE "Proveedor" ADD COLUMN IF NOT EXISTS "diasEntrega" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];
ALTER TABLE "Proveedor" ADD COLUMN IF NOT EXISTS "horaLimite" TEXT;

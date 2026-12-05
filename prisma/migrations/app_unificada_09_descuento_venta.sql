-- 004 · Inventario: interruptor «Descontar automáticamente de la bodega con cada venta».
-- Solo AGREGA una columna (con default false = apagado): no afecta a la app actual.
-- Se puede correr dos veces sin problema (IF NOT EXISTS).
ALTER TABLE "Bodega" ADD COLUMN IF NOT EXISTS "descuentoVentaAuto" BOOLEAN NOT NULL DEFAULT false;

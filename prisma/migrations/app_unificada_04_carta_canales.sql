-- 004 · Mi carta «Se ve en» y «Agotado hoy».
-- Solo AGREGA: una tabla nueva y una columna con valor por defecto. No cambia nada de lo que existe.
ALTER TABLE "Dish" ADD COLUMN IF NOT EXISTS "soldOutHoy" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "ProductoCanal" (
  "id" TEXT NOT NULL,
  "dishId" TEXT NOT NULL,
  "canal" TEXT NOT NULL,
  "visible" BOOLEAN NOT NULL DEFAULT true,
  "precio" DOUBLE PRECISION,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductoCanal_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProductoCanal_dishId_fkey" FOREIGN KEY ("dishId") REFERENCES "Dish"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "ProductoCanal_dishId_canal_key" ON "ProductoCanal"("dishId", "canal");
CREATE INDEX IF NOT EXISTS "ProductoCanal_dishId_idx" ON "ProductoCanal"("dishId");

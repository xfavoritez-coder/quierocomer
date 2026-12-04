-- 004 · Inventario › Recetas y Preparaciones (prototipo v54/v55).
-- Solo AGREGA tablas nuevas: no cambia ninguna columna existente y nada de la app
-- actual las lee. Sin esta migración, solo la pantalla Recetas muestra un aviso.
--
-- Una preparación guarda su stock en un "Insumo" normal (familia «Preparaciones»),
-- así los lotes FIFO, movimientos, conteo y mermas funcionan igual que hoy.

CREATE TABLE IF NOT EXISTS "Receta" (
  "id" TEXT NOT NULL,
  "dishId" TEXT NOT NULL,
  "modo" TEXT NOT NULL DEFAULT 'receta',
  "insumoId" TEXT,
  "costoEstimado" DOUBLE PRECISION,
  "nota" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Receta_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Receta_dishId_fkey" FOREIGN KEY ("dishId") REFERENCES "Dish"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Receta_insumoId_fkey" FOREIGN KEY ("insumoId") REFERENCES "Insumo"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Receta_dishId_key" ON "Receta"("dishId");
CREATE INDEX IF NOT EXISTS "Receta_insumoId_idx" ON "Receta"("insumoId");

CREATE TABLE IF NOT EXISTS "Preparacion" (
  "id" TEXT NOT NULL,
  "bodegaId" TEXT NOT NULL,
  "insumoId" TEXT NOT NULL,
  "rinde" DOUBLE PRECISION NOT NULL,
  "nota" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Preparacion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Preparacion_bodegaId_fkey" FOREIGN KEY ("bodegaId") REFERENCES "Bodega"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Preparacion_insumoId_fkey" FOREIGN KEY ("insumoId") REFERENCES "Insumo"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Preparacion_insumoId_key" ON "Preparacion"("insumoId");
CREATE INDEX IF NOT EXISTS "Preparacion_bodegaId_idx" ON "Preparacion"("bodegaId");

CREATE TABLE IF NOT EXISTS "RecetaLinea" (
  "id" TEXT NOT NULL,
  "recetaId" TEXT,
  "preparacionId" TEXT,
  "tipo" TEXT NOT NULL DEFAULT 'ingrediente',
  "insumoId" TEXT NOT NULL,
  "cantidad" DOUBLE PRECISION NOT NULL,
  "unidad" "UnidadMedida" NOT NULL,
  "posicion" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "RecetaLinea_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RecetaLinea_recetaId_fkey" FOREIGN KEY ("recetaId") REFERENCES "Receta"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RecetaLinea_preparacionId_fkey" FOREIGN KEY ("preparacionId") REFERENCES "Preparacion"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RecetaLinea_insumoId_fkey" FOREIGN KEY ("insumoId") REFERENCES "Insumo"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "RecetaLinea_recetaId_idx" ON "RecetaLinea"("recetaId");
CREATE INDEX IF NOT EXISTS "RecetaLinea_preparacionId_idx" ON "RecetaLinea"("preparacionId");
CREATE INDEX IF NOT EXISTS "RecetaLinea_insumoId_idx" ON "RecetaLinea"("insumoId");

CREATE TABLE IF NOT EXISTS "RecetaModificador" (
  "id" TEXT NOT NULL,
  "recetaId" TEXT NOT NULL,
  "optionId" TEXT NOT NULL,
  "insumoId" TEXT NOT NULL,
  "cantidad" DOUBLE PRECISION NOT NULL,
  "unidad" "UnidadMedida" NOT NULL,
  CONSTRAINT "RecetaModificador_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RecetaModificador_recetaId_fkey" FOREIGN KEY ("recetaId") REFERENCES "Receta"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RecetaModificador_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "ModifierTemplateOption"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "RecetaModificador_insumoId_fkey" FOREIGN KEY ("insumoId") REFERENCES "Insumo"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "RecetaModificador_recetaId_optionId_insumoId_key" ON "RecetaModificador"("recetaId", "optionId", "insumoId");
CREATE INDEX IF NOT EXISTS "RecetaModificador_optionId_idx" ON "RecetaModificador"("optionId");
CREATE INDEX IF NOT EXISTS "RecetaModificador_insumoId_idx" ON "RecetaModificador"("insumoId");

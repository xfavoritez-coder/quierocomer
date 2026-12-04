-- App unificada · TODAS las migraciones juntas (01, 02, 03, 04, 06 y 07).
-- Pegar completo en Supabase › SQL Editor › Run. Solo AGREGA columnas y tablas: no borra ni cambia nada.
-- Se puede correr dos veces sin problema (todo usa IF NOT EXISTS). Si algo falla, no se aplica nada.
BEGIN;

-- ===== app_unificada_01_proveedor_entrega.sql =====
-- 004 · Inventario v61: días de entrega y hora límite del proveedor.
-- Solo AGREGA columnas (con default): no afecta a la app actual.
ALTER TABLE "Proveedor" ADD COLUMN IF NOT EXISTS "diasEntrega" INTEGER[] NOT NULL DEFAULT ARRAY[]::INTEGER[];
ALTER TABLE "Proveedor" ADD COLUMN IF NOT EXISTS "horaLimite" TEXT;

-- ===== app_unificada_02_bodega_config.sql =====
-- 004 · Inventario v61: configuración de conteo y avisos de la bodega.
-- Solo AGREGA columnas (con default): no afecta a la app actual.
ALTER TABLE "Bodega" ADD COLUMN IF NOT EXISTS "conteoCiego" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Bodega" ADD COLUMN IF NOT EXISTS "recordatorioConteo" TEXT DEFAULT 'lunes';
ALTER TABLE "Bodega" ADD COLUMN IF NOT EXISTS "avisoMinimo" BOOLEAN NOT NULL DEFAULT true;

-- ===== app_unificada_03_conteo_mermas.sql =====
-- 004 · Inventario v61: historial de conteos y mermas con motivo.
-- Solo AGREGA columnas nulas: no afecta a la app actual.
ALTER TABLE "MovimientoInsumo" ADD COLUMN IF NOT EXISTS "mermaMotivo" TEXT;
ALTER TABLE "MovimientoInsumo" ADD COLUMN IF NOT EXISTS "registradoPor" TEXT;
ALTER TABLE "Conteo" ADD COLUMN IF NOT EXISTS "contadoPor" TEXT;
ALTER TABLE "Conteo" ADD COLUMN IF NOT EXISTS "diferencia" DOUBLE PRECISION;
ALTER TABLE "ConteoLinea" ADD COLUMN IF NOT EXISTS "stockSistema" DOUBLE PRECISION;

-- ===== app_unificada_04_carta_canales.sql =====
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

-- ===== app_unificada_06_caja.sql =====
-- 004 · Caja y turnos (v49): movimientos de efectivo (retiros e ingresos) de una caja.
-- Solo CREA una tabla nueva: no cambia PosCashSession ni PosShift, así que el POS actual sigue igual.
-- Mientras no corra, el panel esconde «Retiro o ingreso de plata» y la caja funciona como hoy.
CREATE TABLE IF NOT EXISTS "PosCashMovement" (
  "id"            TEXT PRIMARY KEY,
  "restaurantId"  TEXT NOT NULL,
  "cashSessionId" TEXT NOT NULL,
  "tipo"          TEXT NOT NULL,              -- retiro | ingreso
  "monto"         INTEGER NOT NULL,           -- siempre positivo; el tipo da el signo
  "motivo"        TEXT,
  "registradoPor" TEXT,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "PosCashMovement_cashSessionId_idx" ON "PosCashMovement" ("cashSessionId");
CREATE INDEX IF NOT EXISTS "PosCashMovement_restaurantId_createdAt_idx" ON "PosCashMovement" ("restaurantId", "createdAt");

-- ===== app_unificada_07_recetas.sql =====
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

COMMIT;

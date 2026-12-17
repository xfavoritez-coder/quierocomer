-- Etiquetado de platos con IA para /demo (dic 2026). Referencia: la tabla se crea sola desde
-- src/lib/taxonomia/barrido.ts (asegurarTabla). Aditiva: no cambia ninguna tabla existente.
CREATE TABLE IF NOT EXISTS "DishTaxonomia" (
  "dishId" TEXT PRIMARY KEY,
  "hash" TEXT NOT NULL,
  "estado" TEXT NOT NULL DEFAULT 'ok',
  "intentos" INTEGER NOT NULL DEFAULT 0,
  "datos" JSONB,
  "error" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

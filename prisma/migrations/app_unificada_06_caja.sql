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

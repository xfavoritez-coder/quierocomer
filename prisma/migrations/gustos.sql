-- «Mis gustos» de /demo (dic 2026). La crea sola /api/qr/user/gustos la primera vez que se usa; esto es la referencia.
CREATE TABLE IF NOT EXISTS "QrUserGustos" (
  "userId" TEXT PRIMARY KEY,
  "datos" JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

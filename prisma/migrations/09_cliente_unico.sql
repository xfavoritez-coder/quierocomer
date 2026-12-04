-- 004 · Cliente único: unir a una persona entre menú digital, tienda, WhatsApp, POS, loyalty y encuestas.
-- Pegar completo en Supabase › SQL Editor › Run. Solo CREA 4 tablas nuevas: no cambia ni borra nada de lo que existe.
-- Se puede correr dos veces sin problema (todo usa IF NOT EXISTS). Si algo falla, no se aplica nada.
-- Mientras no corra: la app funciona igual que hoy; no se guardan consentimientos ni dispositivos de loyalty,
-- y en Clientes «Unir con otro cliente» y «Borrar sus datos» (clientes sin registro en el menú) avisan que falta este paso.
BEGIN;

-- Este dispositivo (cookie quierocomer_guest_id) dejó este correo/teléfono en este canal (loyalty, whatsapp, tienda…).
CREATE TABLE IF NOT EXISTS "ClienteDispositivo" (
  "id"           TEXT PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "guestId"      TEXT NOT NULL,
  "canal"        TEXT NOT NULL,                 -- loyalty | whatsapp | tienda | menu
  "refId"        TEXT NOT NULL DEFAULT '',      -- id del miembro loyalty o del pedido
  "email"        TEXT,                          -- en minúsculas, sin espacios
  "telefono"     TEXT,                          -- chileno: 9 dígitos que parten en 9
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "ClienteDispositivo_unico" ON "ClienteDispositivo" ("restaurantId", "guestId", "canal", "refId");
CREATE INDEX IF NOT EXISTS "ClienteDispositivo_restaurantId_idx" ON "ClienteDispositivo" ("restaurantId");

-- Aviso de privacidad aceptado y consentimiento de marketing (separado), con fecha y texto exacto.
CREATE TABLE IF NOT EXISTS "ClienteConsentimiento" (
  "id"              TEXT PRIMARY KEY,
  "restaurantId"    TEXT NOT NULL,
  "canal"           TEXT NOT NULL,              -- menu | tienda | loyalty | whatsapp
  "refId"           TEXT,
  "guestId"         TEXT,
  "email"           TEXT,
  "telefono"        TEXT,
  "version"         TEXT NOT NULL,
  "lang"            TEXT NOT NULL DEFAULT 'es',
  "privacidadAt"    TIMESTAMP(3) NOT NULL,
  "privacidadTexto" TEXT NOT NULL,
  "marketing"       BOOLEAN NOT NULL DEFAULT false,
  "marketingAt"     TIMESTAMP(3),
  "marketingTexto"  TEXT NOT NULL,
  "ip"              TEXT,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "ClienteConsentimiento_restaurantId_idx" ON "ClienteConsentimiento" ("restaurantId", "createdAt");
CREATE INDEX IF NOT EXISTS "ClienteConsentimiento_email_idx" ON "ClienteConsentimiento" ("email");
CREATE INDEX IF NOT EXISTS "ClienteConsentimiento_telefono_idx" ON "ClienteConsentimiento" ("telefono");

-- «Unir con otro cliente» hecho a mano en el panel. Claves: e:<correo> t:<teléfono> u:<QRUser> m:<miembro loyalty> g:<guestId>.
CREATE TABLE IF NOT EXISTS "ClienteUnion" (
  "id"           TEXT PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "claveA"       TEXT NOT NULL,
  "claveB"       TEXT NOT NULL,
  "creadoPor"    TEXT,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deshechoAt"   TIMESTAMP(3),
  "deshechoPor"  TEXT
);
CREATE INDEX IF NOT EXISTS "ClienteUnion_restaurantId_idx" ON "ClienteUnion" ("restaurantId");

-- «Borrar sus datos» de un cliente unido: deja de aparecer en Clientes (sus pedidos siguen en las ventas).
-- Si vuelve a comprar o a dejar sus datos después de borrado, aparece de nuevo.
CREATE TABLE IF NOT EXISTS "ClienteBorrado" (
  "id"           TEXT PRIMARY KEY,
  "restaurantId" TEXT NOT NULL,
  "clave"        TEXT NOT NULL,
  "borradoPor"   TEXT,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "ClienteBorrado_unico" ON "ClienteBorrado" ("restaurantId", "clave");

-- Las tablas nuevas no se exponen por la API pública de Supabase (solo el servidor las usa).
ALTER TABLE "ClienteDispositivo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClienteConsentimiento" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClienteUnion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ClienteBorrado" ENABLE ROW LEVEL SECURITY;

COMMIT;

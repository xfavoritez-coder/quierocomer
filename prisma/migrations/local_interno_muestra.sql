-- Flag isInternal: marca un local interno/de muestra operado por QuieroComer (no es
-- un cliente real, p. ej. las sucursales de "Raíz Cocina Vegana", dueño
-- muestra@quierocomer.invalid). Sirve para EXCLUIRLO de los reportes del admin,
-- de facturación y del funnel de leads, para que no ensucie las estadísticas.
-- Aditiva e idempotente (seguro de re-ejecutar). Ver schema.prisma Restaurant.
ALTER TABLE "Restaurant" ADD COLUMN IF NOT EXISTS "isInternal" BOOLEAN NOT NULL DEFAULT false;

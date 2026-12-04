-- 004 · Lanzamiento: aviso «✨ Nuevo diseño · Renovamos QuieroComer» una sola vez por persona (seenRedesignAt)
-- y registro de quién hizo o cerró el «Recorrido por la app» (tourSeenAt, solo para medir; nunca bloquea nada).
-- Solo AGREGA columnas opcionales (sin valor por defecto) al dueño y al miembro del equipo. No cambia nada de lo que existe.
-- OPCIONAL: el código las lee y escribe con SQL crudo (no están en schema.prisma). Sin ellas el aviso y el recorrido
-- igual funcionan, pero lo visto se recuerda solo en el navegador (el aviso puede volver a salir en otro computador o celular).
ALTER TABLE "RestaurantOwner" ADD COLUMN IF NOT EXISTS "seenRedesignAt" TIMESTAMP(3);
ALTER TABLE "TeamMember" ADD COLUMN IF NOT EXISTS "seenRedesignAt" TIMESTAMP(3);
ALTER TABLE "RestaurantOwner" ADD COLUMN IF NOT EXISTS "tourSeenAt" TIMESTAMP(3);
ALTER TABLE "TeamMember" ADD COLUMN IF NOT EXISTS "tourSeenAt" TIMESTAMP(3);

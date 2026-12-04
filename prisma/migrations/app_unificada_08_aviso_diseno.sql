-- 004 · Lanzamiento: aviso «✨ Nuevo diseño · Renovamos QuieroComer» una sola vez por persona.
-- Solo AGREGA una columna opcional (sin valor por defecto) al dueño y al miembro del equipo. No cambia nada de lo que existe.
-- OPCIONAL: el código la lee y escribe con SQL crudo (no está en schema.prisma). Sin ella el aviso igual funciona,
-- pero lo visto se recuerda solo en el navegador (puede volver a salir en otro computador o celular).
ALTER TABLE "RestaurantOwner" ADD COLUMN IF NOT EXISTS "seenRedesignAt" TIMESTAMP(3);
ALTER TABLE "TeamMember" ADD COLUMN IF NOT EXISTS "seenRedesignAt" TIMESTAMP(3);

# 006 · Pendientes de la app unificada (para retomar)

Lista guardada el 4 de diciembre de 2026, a pedido del dueño, después de revisar el plan
`004-app-unificada.md` contra el código de la rama `claude/relaxed-curie-nzm31u`. Lo ya construido está en
`005-avance-app-unificada.md`. Los números «L» son líneas de 004.

## 1. Seguridad (lo primero)
- ✅ **Las APIs aceptaban cualquier cookie** — arreglado en main (c189e94, 4 dic 2026): sesiones firmadas
  (`src/lib/sesion.ts`) y el proxy (`src/proxy.ts`, antes middleware.ts) revisa la firma en páginas y `/api` y borra
  las cookies que no calzan. `demo-auth?slug=` ya no entra como el dueño real de cualquier local (solo locales demo
  sin dueño, o con la firma `k` de los links de correo / `ot` / sesión propia / superadmin) y la sesión «demo» solo
  ve su local (`demoPuede`). Auto-login sin clave escrita en el código. Opcional: agregar `SESSION_SECRET` en Vercel
  (sin ella se deriva de DATABASE_URL; agregarla después cierra todas las sesiones una vez).
- `/api/pos/*` y `/api/flujo/*` no tienen protección.
- Otras rutas `/api/admin` sin autenticar (lista en 005, sección de seguridad).
- Permisos por rol revisados en el servidor (hoy un Visor puede escribir si llama la API) y registro de
  acciones delicadas (L820, checklist 4).
- Pedidos WhatsApp (`/api/orders`) y POS confían en el total que manda el navegador.

## 2. Secciones que en el diseño nuevo siguen con la pantalla antigua
El plan decía dejarlas igual «por ahora» (L1798-1807); el dueño ahora quiere rehacerlas, **sección por sección,
revisándolas juntos**:
- **Menú digital:** Llamar garzón, Fila virtual, Anuncios, Exportar carta, Código QR, Multi-carta, Ajustes
  (los títulos internos aún dicen «Exportar PDF», «Generar QR»). Control → Inventario › Recetas (L1804).
- **Tienda online:** Pedidos, Cupones, Encuestas, Páginas, Configuración; Zonas de delivery no está en el menú
  nuevo; Clientes y Reportes deben salir del submenú (L1800).
- **Pedidos WhatsApp:** Pedidos, Configuración, En vivo (Clientes y Valoraciones salen del submenú).
- **App:** Resumen, Notificaciones.
- **Loyalty:** Tarjeta, Miembros, Escanear, Notificaciones, Reportes (Reportes está escondido; sobra «Cómo funciona»).
- **Repartidores:** Seguimiento, Repartidores, Reportes, Saldo.
- **Finanzas:** Flujo de caja, Conciliación, Configuración. Debería salir por plan (Evolución/Expande, L40);
  hoy el menú nuevo lo muestra con `Restaurant.financialEnabled`.
- **Soporte**, ficha de insumo `/bodega/insumo/[id]`, insumos sin familia, `suscripcion/exito`,
  `/panel/mi-restaurante` (el plan dice eliminarla, L1864).

## 3. Menú lateral
- «Todas · {marca}» fuera del POS: hoy las secciones muestran «Esta sección se ve por sucursal». Que Inicio,
  Reportes, Clientes, etc. sumen varias sucursales queda para cuando cada una lo soporte.
- **Fijados** (L1781, L1915).
- Con el menú a íconos, los grupos deberían abrirse como flotantes (L118).
- Ctrl K: faltan acciones (Nuevo pedido, Cerrar caja, Crear cupón, Configurar impresora) (L1948).
- Submenús según el prototipo: Reportes con submenú (Sugerencias…).
- Inventario depende del interruptor del superadmin y no del plan; no hay vitrina de Inventario ni Finanzas.
- Contraer secciones se recuerda solo en el navegador (idealmente en el perfil).

## 4. Punto de venta
(Hecho: el POS se abre dentro de la app en `/panel/punto-de-venta` con su submenú, franja de tiempos, barra de una
línea y sin cinta roja; ver 005.)
- Filtros del Historial y del KDS en la dirección; contador ámbar del menú fuera del POS.
- `/pos/caja` → Caja y turnos; `/pos/login` → `/entrar`; redirigir `/pos` a la app cuando todos usen el diseño nuevo.
- Interruptor de arqueo ciego en Configuración del POS (L936).
- Borrar pantallas huérfanas (`/pos/cuenta`, `/pos/comandero`, `/pos/cobro` rescatando «Dividir cuenta",
  `/pos/deportes`) y arreglar `PrepAlertWatcher` (L337-341).
- Retiros de caja hechos en el panel no los ve el POS antiguo.

## 5. Estados, onboarding y lanzamiento
- Componente único de **cargando** (velo blanco + spinner del POS, L2035) y de **error** con Reintentar / Ir a
  Inicio / código (L2038). Toasts blancos con borde ámbar (hoy gris oscuro, L2124).
- **Datos de ejemplo** al crear cuenta y **«Borrar ejemplos»** (L2021-2027).
- **Primeros pasos** de cada módulo (L1984-2004).
- Redirecciones: `/panel/login` → `/entrar` y direcciones viejas (L597-607, L2079).
- Quitar modo oscuro y CSS viejo cuando todo esté migrado.
- `/entrar`: páginas de Términos y Privacidad.
- Aviso «Renovamos QuieroComer»: ajustar `LANZAMIENTO_DISENO` al publicar.

## 6. Usuarios y permisos
- Roles: crear, editar, duplicar, borrar; seed de los 6 roles (L724-822). Hoy solo consulta.
- Mi perfil: cambiar foto, fecha de cambio de contraseña, confirmación al cambiar correo; perfil para miembros.
- Sucursales y marcas: crear y editar (hoy solo consulta).

## 7. Funciones a medias
- **Inicio:** Sugerencia de hoy; en «Requiere tu atención»: reseñas sin responder, clientes por recuperar, caja.
- **Mi carta:** ofertas por canal, combos de varios platos (hay un error de precio en
  `syncRestaurantDishDiscounts`), ofertas por horario; «Receta y costo» en el editor; PedidosYa.
- **Precio por canal:** ya se cobra en Menú digital, Tienda, WhatsApp, POS y Uber. Faltan las páginas SEO
  (`/[restaurantSlug]`) y los banners de promoción del QR; probar en un local de prueba con happy hour y ofertas.
- **Clientes:** correr `prisma/migrations/09_cliente_unico.sql` (sin ella no se guardan consentimientos ni dispositivos
  y no se puede unir a mano). Revisar con abogado los textos de privacidad y marketing (`src/lib/consentimiento.ts`).
  Falta: anonimizar de verdad al «Borrar sus datos» (hoy oculta y desactiva; pedidos, miembro loyalty y consentimientos
  quedan); responder solicitudes de la persona; que una baja de marketing quede registrada (hoy solo el alta) y que los
  envíos respeten `ClienteConsentimiento`; editar clientes que no son del menú digital; pedir el teléfono al cobrar
  en el POS (opcional) para unir ventas en el local; consentimiento en Genio/favoritos/CTA del menú; unir ids cuando el
  dispositivo ya tenía otro y llega por `?gid=` pero no se identifica; ver «Dispositivos unidos» con detalle.
- **Recuperación:** fallas del código actual (enfriamiento, multisucursal, recuperado solo con POS, encuesta
  enviada estando apagada) (L1761-1773).
- **Cumpleaños:** no envía ni cobra; unificar las 3 fechas (L1643-1683).
- **Reportes:** Delivery completo, exportar PDF y por correo, nota para el equipo, margen y food cost,
  sugerencias con IA.
- **Inventario:** descontar stock con cada venta (`descontarVenta`), leer factura con foto, «Por recibir»,
  compras → Finanzas, hoja de conteo imprimible, merma de un plato, «Alcanza» guardado, agotar platos por
  insumo crítico, bodega central y traspasos.
- **Más módulos / suscripción:** pagar enciende el módulo; prueba de 7 días; carrito; pago automático; activar
  solo con permiso.
- **Configuración:** horario distinto para delivery; probar claves de integraciones; configuración de cada módulo
  (POS, Tienda, WhatsApp, Menú digital, Finanzas).

## 8. Cambios hechos en datos reales (para revertir si hace falta)
Kojo Sushi Recoleta (`cmvcjbx090001jn074i0eg9zu`), para que el dueño pruebe todo:
- `appEnabled` false → true, `orderingNavHidden` true → false, `financialEnabled` false → true,
  `controlEnabled` false → true.
- Filas nuevas en `billing_subscription` con `priceOverride = 0` (ids `qcdemo_*_recoleta`): repartidores,
  apps-delivery, mesas, recuperacion, boletas. Su cobro es el precio fijo `billingCustomPrice` 44.900.
- Usuario Visor «koj…» del local: `menuSections` pasó de 10 secciones a todas.
- Ese mismo usuario pasó de rol `VIEWER` (Visor) a `ADMIN` (Administrador), a pedido del dueño.
Hand Roll (`cmo22e53z0000l404vsw2cksk`, del dueño de cuenta alfredo@handroll.cl), lo mismo que Kojo, a pedido del dueño:
- `controlEnabled` false → true (`appEnabled`, `financialEnabled` ya estaban en true y `orderingNavHidden` en false).
- Filas nuevas en `billing_subscription` con `priceOverride = 0` (ids `qcdemo_*_handroll`): repartidores, apps-delivery,
  mesas, recuperacion, boletas. Su cobro es el precio fijo `billingCustomPrice` 44.900. Sus otros locales (Haruna,
  El Suculento, Pa’que Viejo) no se tocan: el dueño confirmó (4 dic 2026) que solo Hand Roll.

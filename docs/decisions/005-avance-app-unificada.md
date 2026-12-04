# 005 · Avance de la construcción de la app unificada

Registro de lo construido a partir del plan `004-app-unificada.md`. Todo vive en la rama
`claude/relaxed-curie-nzm31u`. **Nada de esto está en producción** hasta que el dueño lo revise y se
publique.

## Cómo probarlo

1. Publicar la rama en un entorno de prueba (o en producción, ver «Antes de publicar»).
2. Entrar al panel y abrir **`/panel?diseno=nuevo`**. Eso enciende el diseño nuevo **solo en ese navegador**
   (cookie `qc_ui=v2`).
3. Para volver: **`/panel?diseno=anterior`**, o en el menú del usuario (abajo a la izquierda), «Volver al
   diseño anterior».
4. El login nuevo está en **`/entrar`**. Funciona con las mismas cuentas.

Sin el interruptor, todos siguen viendo exactamente el panel de hoy.

## Antes de publicar (obligatorio)

Correr en Supabase (SQL Editor) **las migraciones en orden**. Solo agregan columnas o tablas; no borran ni
cambian nada de lo que existe:

| Archivo | Qué agrega |
|---|---|
| `prisma/migrations/app_unificada_01_proveedor_entrega.sql` | `Proveedor.diasEntrega`, `Proveedor.horaLimite` |
| `prisma/migrations/app_unificada_02_bodega_config.sql` | `Bodega.conteoCiego`, `Bodega.recordatorioConteo`, `Bodega.avisoMinimo` |
| `prisma/migrations/app_unificada_03_conteo_mermas.sql` | `MovimientoInsumo.mermaMotivo`, `MovimientoInsumo.registradoPor`, `Conteo.contadoPor`, `Conteo.diferencia`, `ConteoLinea.stockSistema` |
| `prisma/migrations/app_unificada_04_carta_canales.sql` | `Dish.soldOutHoy` y la tabla nueva `ProductoCanal` |
| `prisma/migrations/app_unificada_06_caja.sql` | Tabla nueva `PosCashMovement` (retiros e ingresos de efectivo). **Opcional:** sin ella la caja funciona igual, solo se esconde «Retiro o ingreso de plata» |

⚠️ **Si se publica el código sin correr estas migraciones, se caen Proveedores, Configuración de Inventario, Conteo y los retiros de Stock (los viejos y los
nuevos)**, porque las APIs ya leen esas columnas.

🚨 **La 04 es la más importante: sin ella se cae TODO lo que lee productos (carta QR, tienda, pedidos, POS)**, porque Prisma pide la columna `Dish.soldOutHoy` en cada consulta de platos. Correr la 04 antes de publicar, sin excepción. (Las lecturas de `ProductoCanal` sí aguantan que la tabla no exista: no ocultan nada.)

## Lo construido

| Paso del 004 | Estado | Dónde |
|---|---|---|
| Menú lateral nuevo (agrupado como el prototipo, planes y permisos de siempre, buscador Ctrl K, celular) | ✅ | `src/components/admin/layouts/AdminLayoutV2.tsx` |
| Interruptor del diseño nuevo | ✅ | `src/lib/admin/uiVersion.ts`, `src/components/v2/pick.tsx` |
| Kit de piezas del diseño (encabezado, cajas, filas, indicadores, panel lateral, interruptor, campos) | ✅ | `src/components/v2/ui.tsx` |
| Login `/entrar` (correo y contraseña, recuperar, panel ámbar) | ✅ | `src/app/entrar/` |
| Inventario › Proveedores | ✅ | `src/components/v2/inventario/Proveedores.tsx` |
| Inventario › Configuración | ✅ | `src/components/v2/inventario/Configuracion.tsx` |
| Inventario › Conteo físico (historial, contar ciego con borrador, diferencias, detalle) | ✅ | `src/components/v2/inventario/Conteo.tsx`, API `bodega/conteo` (GET nuevo) |
| Inventario › Compras (lista con indicadores y filtro `?ver=`; el detalle y registrar siguen con la pantalla actual) | 🟡 parcial | `src/components/v2/inventario/Compras.tsx` |
| Inventario › Mermas (pantalla nueva) | ✅ | `src/components/v2/inventario/Mermas.tsx`, API `bodega/mermas` |
| Inventario › Stock y Por comprar | ✅ falta «Alcanza para» (llega con Recetas) | `src/components/v2/inventario/Stock.tsx`, `PorComprar.tsx` |
| Inventario › Compras: detalle y Registrar compra | ✅ falta leer la factura con foto y el estado «Por recibir» | `CompraDetalle.tsx`, `CompraNueva.tsx` |
| Mi carta › Productos (lista, filtros, «Se ve en» por canal, estados Disponible / Agotado hoy / Agotado, selección múltiple, editor a la derecha) | ✅ | `src/components/v2/carta/MiCarta.tsx`, API `panel/carta`, `lib/carta/canales.ts` |
| Mi carta › Modificadores (varias preguntas por modificador, opciones arrastrables, «Hay» para agotar, Traer de Toteat), Ofertas (precio especial de un plato, gráficas, pausar, copiar a otra sucursal) y Multi-carta | ✅ combos de varios platos, horario por hora y canales por oferta pendientes | `src/components/v2/carta/{Modificadores,Ofertas,MultiCarta}.tsx` en `/panel/menus?tab=modificadores|ofertas|multimenu` |
| Mi carta › Categorías y Tabla de precios | 🟡 en el menú nuevo, con la pantalla actual | `/panel/menus?tab=…` |
| Mi suscripción (estado, Tu plan con resumen y prorrateo, detalle y comparación de planes, módulos, Pagos y boletas, Datos de facturación, cancelar) | ✅ | `src/components/v2/suscripcion/MiSuscripcion.tsx` |
| Inicio (local con ventas y cuenta nueva) | ✅ falta «Sugerencia de hoy» y «Así te ven» en celular | `src/components/v2/inicio/Inicio.tsx`, API nueva `panel/inicio` (solo lectura) |
| Clientes (lista unificada de todos los canales, estados, orígenes, anónimos, ficha con línea de tiempo, gustos, fidelidad, recuperación, editar y borrar) | ✅ falta «Unir con otro cliente» | `src/components/v2/clientes/Clientes.tsx`, API nueva `panel/clientes-v2` (solo lectura) |
| Reportes (Sugerencias, Resumen, Ventas, Platos, Clientes, Delivery, Mesas, Menú digital, Tienda, Loyalty, Finanzas e inventario; filtros de período, comparar y canal en la dirección; exportar) | ✅ margen y food cost vacíos hasta tener recetas con costo | `src/components/v2/reportes/`, API nueva `panel/reportes-v2` (solo lectura), en `/panel/analytics` |
| Usuarios (lista por persona y no por sucursal, filtros por rol, panel de persona, invitar por correo o con contraseña, suspender, eliminar, reenviar y copiar invitación, cambiar contraseña de otro) | ✅ | `src/components/v2/usuarios/`, API nueva `panel/equipo` (solo lectura) |
| Mi perfil (tus datos, contraseña con reglas, resumen semanal, idioma, cerrar sesión) | ✅ sin «Cambiar foto» | `src/components/v2/perfil/MiPerfil.tsx` |
| Roles y permisos (lista de roles con cuántas personas, catálogo completo Ver/Editar/Eliminar y acciones especiales, delicados, buscador y filtros en la dirección) | 🟡 solo consulta: muestra los permisos sugeridos; editar y crear roles pendiente | `src/components/v2/roles/`, `/panel/roles` |
| Configuración › Mi restaurante (logo, nombre, descripción, tipo de cocina, dirección con mapa, contacto, redes, color, modo, link público, Delifast) | ✅ | `src/components/v2/configuracion/MiRestaurante.tsx` en `/panel/configuracion/general` |
| Configuración › Notificaciones (correo por pedido de la tienda, notificaciones en este dispositivo, resumen semanal) | ✅ | `src/components/v2/configuracion/Notificaciones.tsx` en `/panel/notificaciones` |
| Mi carta › Horarios especiales (happy hour, almuerzo, noches temáticas: días, horas, tipo de precio con ejemplo en vivo, productos o categorías, canales, pausar, duplicar) | ✅ | `src/components/v2/carta/HorariosEspeciales.tsx` en `/panel/menus?tab=horarios&horario=<id>\|nuevo` (usa la API existente `admin/happy-hours`) |
| Configuración › Horarios (un solo horario del local, horario propio por canal para Tienda y WhatsApp, cierres programados) | ✅ sin «horario distinto para delivery» | `src/components/v2/configuracion/Horarios.tsx` en `/panel/configuracion/horarios?canal=…&cierre=…` |
| Configuración › Métodos de pago (una lista: en qué canal aparece cada uno y si emite boleta; métodos propios de la caja) | ✅ | `src/components/v2/configuracion/MetodosPago.tsx` en `/panel/configuracion/pagos?metodo=…` |
| Configuración › Sucursales y marcas (marcas, sucursales, quién prepara los pedidos de la tienda, cambiar de sucursal) | 🟡 solo consulta | `src/components/v2/configuracion/Sucursales.tsx` en `/panel/configuracion/sucursales?sucursal=…` |
| Configuración › Integraciones y Toteat (estado de cada integración; Toteat: Resumen, Conexión, Productos, Mesas, Registro, sin conectar) | ✅ «probar claves antes de guardar» pendiente | `src/components/v2/configuracion/{Integraciones,Toteat}.tsx` en `/panel/integraciones` y `/panel/integraciones/toteat?pestana=…`, API nueva `panel/integraciones` (solo lectura, sin secretos) |
| Más módulos y vitrinas (módulos sin activar atenuados con «Activar» en el menú; vitrina con el celular mostrando la carta real; modal de cada módulo; activar lleva a Mi suscripción con el módulo marcado) | 🟡 pagar no enciende el módulo | `src/components/v2/modulos/` en `/panel/mas-modulos` y `/panel/mas-modulos/<modulo>?pantalla=&activar=1` |
| Caja y turnos (4 momentos: sin turno, turno sin caja, caja abierta, caja cerrada; arqueo ciego; contar por billete; retiros e ingresos; historial por turno con diferencias, exportar, reimprimir, detalle por pago) | ✅ | `src/components/v2/caja/` en `/panel/caja-y-turnos?vista=historial&periodo=&solo=&turno=&caja=`, API nueva `panel/caja-v2` (lectura) y `caja-v2/movimientos` (necesita la migración 06); en el menú, Punto de venta › Caja y turnos |

Capturas: `docs/diseno/capturas/app/`.

## Decisiones tomadas al construir (revisables)

- **La app queda en `/panel`** (no en la raíz ni en `/app`). Ver «Revisión final» del 004.
- **`/panel/login` no redirige todavía a `/entrar`.** Se activa el día del lanzamiento, para que hoy nadie vea un login distinto.
- **Términos y Privacidad** no aparecen en el pie de `/entrar`: hoy no existen esas páginas. Se agregan cuando existan.
- **El WhatsApp del proveedor se guarda en el campo `telefono` que ya existe**, en vez de crear una columna nueva.
- **Mermas = retiros con motivo «merma»** (`MovimientoInsumo`), con el detalle en `mermaMotivo`. Así también cuentan los retiros hechos desde Stock. Las tablas `Merma` y `MermaLinea` quedan para cuando se lea la hoja de mermas en papel (foto).
- **Merma de «Un plato»** (descuenta la receta) se activa cuando exista Recetas; por ahora solo se registran insumos.
- **«Se echó a perder»** se guarda como texto `SE_ECHO_A_PERDER` en `mermaMotivo`. No hizo falta cambiar el enum `MermaMotivo`.
- **El borrador del conteo** se guarda en el navegador de quien cuenta (si cierra la pestaña no lo pierde). Si cuentan dos personas a la vez en distintos aparatos, cada una tiene su borrador.
- **Mermas aparece solo en el menú nuevo.** En el menú actual no se agregó nada.
- **Inicio usa el reporte de ventas que ya existe** (`pos-orders/report`): hoy hasta esta hora contra el mismo día de la semana pasada hasta la misma hora (comparación justa). Cuenta POS + tienda sin duplicar, igual que Reportes.
- **«Mesas ocupadas» quedó como «Mesas atendidas» hoy**: el estado en vivo de las mesas vive en el POS del navegador y no en la base. Cuando el POS guarde las mesas abiertas en el servidor, se cambia.
- **«Sugerencia de hoy» no aparece todavía**: depende de Reportes › Sugerencias, que aún no existe. Tampoco «reseñas sin responder» ni «clientes por recuperar» (llegan con Clientes).
- **Cuándo un local es «cuenta nueva»**: si nunca tuvo un pedido (ni POS ni tienda). Los 4 pasos se marcan solos: datos = dirección y teléfono; productos = tiene platos; horarios = tiene algún horario guardado; pedido de prueba = tiene algún pedido.
- **El botón del recorrido lleva por ahora a Ayuda**: el recorrido guiado se construye al final, con todas las pantallas listas.
- **«Se ve en» por canal:** el Menú digital sigue guardándose en `Dish.ecommerceOnly` (era exactamente eso). Tienda, WhatsApp, POS, Uber y PedidosYa usan la tabla nueva `ProductoCanal`, y ya la respetan la tienda, la página de pedidos WhatsApp, la carta del POS y el menú que se manda a Uber. El viejo «Ocultar de pedidos online» sigue funcionando: si estaba prendido, el producto sale oculto en Tienda, WhatsApp y Uber; al prender uno de esos canales desde Mi carta se suelta y los otros dos quedan como estaban.
- **PedidosYa no aparece** en «Se ve en» porque hoy no hay conexión de carta con PedidosYa. La tabla ya lo admite.
- **«Agotado hoy»** = agotado + marca `soldOutHoy`; el cron diario lo repone de madrugada. «Agotado» queda hasta reponerlo. Ambos usan el `soldOut` de siempre, así el POS, la tienda y Uber lo respetan sin cambios.
- **El editor de producto vive en `/panel/menus?producto=<id>`** (no en `/mi-carta/producto/<id>`), porque la app quedó toda bajo `/panel` y la carta ya está en `/panel/menus`. Atrás lo cierra y el link copiado lo abre directo.
- **«Importar carta» no está en la cabecera nueva todavía**; sigue en la pantalla actual. **Precio PedidosYa** y **precio por canal** se editan cuando se construya la Tabla de precios.
- **Las sub-secciones de Mi carta** (Categorías, Modificadores, Ofertas, Tabla de precios, Multi-carta, Horarios especiales) quedaron en el menú lateral como en el prototipo, y por ahora abren la pantalla actual.
- **Mi suscripción queda en `/panel/suscripcion`** (no `/mi-suscripcion`): todo bajo `/panel`, y así el regreso de Flow (`?upgraded=ok`) llega directo, sin tocar las URL de retorno. Se muestra como el aviso verde «¡Pago recibido!». También entiende `?pago=ok|pendiente|error`.
- **«Activar pago automático» no se muestra todavía.** El pago automático con Flow que existe hoy (`/api/billing/subscribe`) solo funciona con los planes antiguos Gold y Premium, no con el plan por módulos. Mostrar el botón sería un botón falso, y el 004 lo prohíbe. Quien ya tiene pago automático ve «✓ Pago automático activado» y puede desactivarlo (`/api/billing/unsubscribe`, que sí funciona). **Pendiente:** crear en Flow la suscripción por monto variable.
- **«Hoy pagas aprox.»** es un cálculo de la pantalla; el monto real lo calcula el servidor (`subscription-pay`) y es el que cobra Flow.
- **El motivo de cancelación** se manda a `/api/billing/cancel`, pero esa API todavía no lo guarda.
- **Las pantallas que todavía no están migradas** se ven dentro del menú nuevo con su diseño actual. Así el menú nuevo se puede usar desde ya.
- **🔒 Arreglo de seguridad en `/api/panel/team` y `/api/admin/team`:** no revisaban quién llamaba en GET, PUT y DELETE (cualquiera podía cambiarle la contraseña a un miembro del equipo o borrarlo). Ahora exigen sesión del dueño, de un administrador de su equipo o de superadmin, y solo sobre sucursales propias (`src/lib/team/guard.ts`). La pantalla antigua de Usuarios sigue funcionando igual.
- **Usuarios: una persona = un correo.** Hoy cada sucursal crea un registro aparte del mismo correo; la lista nueva los junta (`/api/panel/equipo`). Cambiar sucursales suma o quita esos registros con las mismas APIs de siempre.
- **Cajero, Garzón, Cocina y Visor no son columnas nuevas:** son combinaciones fijas de las secciones que ya existen (`menuSections`, `posSections`, `isGarzon`, en `src/components/v2/usuarios/roles.ts`). Si alguien tiene secciones que no calzan con ningún rol, sale como «Personalizado». **Administrador** ahora no ve Mi suscripción (como dice el 004) cuando se guarda desde la pantalla nueva; los administradores viejos no cambian hasta que alguien los guarde.
- **Visor todavía puede cambiar cosas** en las secciones que ve: el «solo mirar» de verdad llega con Roles y permisos, que revisa los permisos en las APIs.
- **El correo de una persona del equipo no se puede cambiar** (es su usuario para entrar; tampoco se podía antes). Si cambió de correo, se le invita de nuevo.
- **Mi perfil:** no hay «Cambiar foto» ni «Cambiada hace 3 meses» porque hoy no se guarda foto ni la fecha de cambio de contraseña. Cambiar el correo lo cambia al tiro, como antes (no hay correo de confirmación todavía). El correo de pago de Mercado Pago de la pantalla antigua no pasó al diseño nuevo: los pagos ahora van por Flow. Los miembros del equipo ven un aviso: su perfil lo administra el dueño en Usuarios (igual que antes).
- **Clientes (hecho por el agente):** la ficha es un panel ancho en `?cliente=`; editar y borrar solo en clientes del menú digital (los demás no tienen dónde guardarse sin tabla nueva); «Borrar sus datos» desactiva, como antes; con 1 pedido es Nuevo hasta 45 días, En riesgo hasta 90 y Perdido después; «Recurrentes» = % con 2 o más pedidos.
- **Roles y permisos es por ahora de consulta.** Muestra el catálogo y los permisos sugeridos de cada rol, con un aviso arriba. Para que editar un permiso sirva de verdad hacen falta: una tabla de roles por restaurante, que cada persona apunte a su rol y **revisar cada permiso en las APIs** (hoy un Visor puede escribir). Eso es una migración más cambios en muchas APIs del POS, la caja y el panel; no se hizo de noche para no dejar botones que prometen algo que no se cumple. Lo que sí se aplica hoy: qué secciones ve cada rol en el menú y en el POS (desde Usuarios).
- **Roles y permisos vive en `/panel/roles?rol=cajero&buscar=&ver=activados|delicados`.** En el diseño actual esa dirección muestra Usuarios.
- **Mi restaurante usa la misma pantalla `/panel/configuracion/general`** y la misma API. Se quitó «Modo del panel» (el 004 lo elimina) y el idioma está en Mi perfil. «Tipo de local» no se puede editar porque la API no se lo permite al dueño (solo superadmin). Los ajustes del Centro de pedidos (Toteat, impresión, Uber/PedidosYa) siguen abajo con su diseño actual hasta que exista Punto de venta › Configuración; Delifast sigue ahí hasta que exista Integraciones.
- **Notificaciones junta avisos que estaban repartidos** sin moverlos de lugar en la base: el correo por pedido sigue en la configuración de la tienda (solo aparece si el local tiene tienda) y el resumen semanal en el local. En el diseño actual, `/panel/notificaciones` muestra Inicio (no existía).
- **Reportes (hecho por el agente):** vive en `/panel/analytics?pestana=…` (la ruta a la que ya apuntaba el menú). La API nueva cuenta ventas con el mismo criterio que `pos-orders/report`, pero **no aplica la atribución entre marcas ni el reemplazo por las ventas de Toteat (`VentaProductoMes`)** del reporte antiguo: en dueños con varias marcas los números pueden diferir. **Revisar con datos reales antes de publicar.** Margen y food cost salen «—» (no hay costo de recetas); Loyalty no muestra «premios más canjeados» (no se guarda cuál premio); no se hizo «enviar por correo» ni «Nota para el equipo»; Sugerencias son reglas simples sobre la semana.
- **Horarios especiales usa la tabla de happy hours que ya existe**, sin migración: mismos tipos de precio (porcentaje, monto o precio fijo) y canales (menú digital y tienda). La hora es la de Chile. El editor vive en el panel lateral con su propia dirección (`&horario=`).
- **Horarios del local sin migración.** El horario del local se guarda en `Restaurant.scheduleJson` (campo que hoy ninguna pantalla usa) como `{ v: 2, dias, propio: { tienda, whatsapp } }`. Al guardar se copia a la tienda (`ecommerceHours`) y a Pedidos WhatsApp (`orderingBusinessHours`), salvo que ese canal tenga horario propio. **Ojo:** guardar enciende el horario de la tienda (`enabled: true`); antes, una tienda sin horario quedaba «siempre abierta». Los cierres programados son los de la tienda (los únicos que hoy se respetan; WhatsApp no los mira). «Horario distinto para delivery» no se hizo: no existe ese dato.
- **Métodos de pago edita las 3 listas de siempre** (caja `centroPedidosConfig.paymentMethods`, tienda `ecommerceStoreConfig.paymentMethods`, WhatsApp `orderingPaymentMethods`) con sus APIs actuales. «Débito y crédito» es una sola fila: en la caja son `debito` + `credito`, en la tienda y WhatsApp `tarjeta`. **Límite:** la lista de la caja también decide si un pago web emite boleta; por eso «Emite boleta» solo se puede cambiar si el método está en el punto de venta (si no, emite por defecto, como hoy). Los métodos propios (Junaeb, Cheque…) solo existen en la caja.
- **Sucursales y marcas queda solo de consulta.** Crear sucursales o marcas lo sigue haciendo el superadmin (botón «Escribir a soporte»). El nombre de la sucursal, el link de marca y quién prepara la tienda se cambian en Tienda online › Configuración; unificar `Restaurant.brandSlug` con `ecommerceStoreConfig.brandSlug` queda para la versión con edición.
- **Integraciones y Toteat (hecho por el agente) usa las mismas APIs y los mismos datos de hoy**; no cambió ninguna API ni el webhook, los crons ni el reintento. Diferencias que hay que conocer: (1) «Generar un token nuevo» sí cambia el token (`rotate: true`, con confirmación); en la pantalla vieja «Regenerar» devolvía el mismo. Si el dueño lo usa, tiene que pegar el token nuevo en Toteat. (2) «Cambiar claves» no las prueba antes de guardar (no existe esa API): guarda y luego sincroniza para comprobar; el servidor sigue aceptando esas claves solo en planes PREMIUM. (3) «Enviar a Toteat los pedidos que tomas aquí» queda de solo lectura (lo activa el superadmin). (4) El texto del reintento dice «cada minuto durante la primera hora», que es lo que hace el cron (el prototipo decía 5 minutos).
- **Mi carta › Modificadores, Ofertas y Multi-carta (hecho por el agente)** usan las APIs de siempre (`modifier-templates`, `promotions`, `menu-groups`). Ofertas nuevas son de **un solo plato**: el cálculo actual (`syncRestaurantDishDiscounts`) le pone el precio del combo a *cada* plato, así que un combo de $10.900 dejaría una kombucha a $10.900; hay que arreglar eso antes de habilitar combos. El modelo no guarda horario por hora, canales por oferta ni «al tocarla, lleva a», así que no aparecen. Duplicar una oferta la deja en pausa. Multi-carta suma el interruptor encendida/apagada (`multiMenuEnabled`).
- **Caja y turnos (hecho por el agente) vive en `/panel/caja-y-turnos`, no en `/pos/caja-y-turnos`** (el 004), para no tocar el POS. Abrir y cerrar turno y caja usan `POST /api/pos/cash` igual que el POS (solo que `openedBy`/`closedBy` llevan el nombre de la persona), y las cifras salen de los mismos cálculos del POS, así que cuadran. **Arqueo ciego:** se aplica si el local tiene Expande y la persona no es Dueño, Administrador ni superadmin; el primer «Cerrar caja» muestra si cuadró y el segundo confirma. No existe todavía el interruptor del arqueo ciego en Configuración del POS. **Límites:** un retiro registrado aquí no lo ve el POS actual si después cierra la caja desde allá; WhatsApp no aparece en «Por canal» (no se distingue en `PosOrder`); todos ven los turnos de todos (aún no hay permisos por persona); `/pos/caja` no redirige aquí.
- **Más módulos (hecho por el agente): pagar un módulo en Mi suscripción todavía no lo enciende.** `subscription-pay` solo guarda la línea de cobro; los interruptores del módulo (`ecommerceEnabled`, `centroPedidosEnabled`, `appEnabled`, Loyalty…) los sigue moviendo el superadmin. Por eso no existe el «Activar ahora → activo al tiro» del prototipo: «Activar» lleva a Mi suscripción con el módulo marcado (`?agregar=mod:<id>`), y si el local ya lo paga pero no lo ve, dice «escríbenos y lo dejamos listo». Tampoco existen la prueba de 7 días por módulo, el carrito ni «quitar» (v59). Se corrigieron textos de las vitrinas que prometían cosas que no existen (Rappi, QR por mesa, sellos automáticos, «Mensajes de cumpleaños» con precio, etc.). App no tiene precio: su botón lleva a Soporte.
- **El menú de Configuración queda en el orden del prototipo:** Mi restaurante, Horarios, Sucursales y marcas, Usuarios, Roles y permisos, Métodos de pago, Integraciones, Notificaciones.
- 🔒 **Hallazgos de seguridad (fuera de alcance, no se tocaron):** `GET /api/panel/ecommerce/pos-orders/config` devuelve también registros del webhook con `restaurantId = null` (intentos de otros locales, con IP y parte del cuerpo), y `GET /api/admin/locales/[id]` le devuelve al dueño `toteatApiToken` y otros secretos descifrados. Conviene corregirlos aparte.


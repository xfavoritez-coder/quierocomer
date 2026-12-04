# 004 · App unificada (panel + POS) con menú lateral tipo Notion

Estado: **diseño aprobado** (3 dic 2026). Prototipo de referencia: `docs/diseno/app-unificada-prototipo.html`
(ábrelo en el navegador; va en la versión 61).

> **Índice** · Qué se decidió · Secciones principales · Tema visual (rediseño total) · Cliente único (cookies,
> unión, privacidad, ficha) · Mi carta por canal · Hallazgos · Recuperación · Reportes y Sugerencias · Inventario ·
> Nombres reales · Módulos que quedan como hoy · Configuración general y por módulo · Mi perfil · Ideas de
> Inventario · Detalles del prototipo · Checklist de implementación.
>
> **Estado (3 dic 2026): toda la propuesta está aprobada por el dueño.** Las secciones más abajo corrigen o
> amplían las de más arriba; si hay contradicción, **mira primero «Revisión final (4 dic 2026)»**, justo abajo.

## ⚠️ Revisión final (4 dic 2026): esto manda sobre todo lo demás

Antes de construir se revisó el documento completo. La regla «manda la de más abajo» **ya no sirve sola**: las secciones «Nombres reales…», «Recuperación: detalle cliqueable», «Módulos que quedan como hoy», «Configuración», «Detalles del prototipo», «Inicio, login…» y el Checklist son **más antiguas** que v53–v61, aunque estén más abajo.

**Orden de autoridad:**
1. Esta sección.
2. Las secciones con número de prototipo (v47 a v61): manda la de número mayor.
3. Lo demás.

**Si el prototipo y el texto no calzan, manda el prototipo** (`docs/diseno/app-unificada-prototipo.html`, hoy en v61). Las decisiones de abajo las tomó Claude porque el dueño pidió «si algo está mal o no lo definimos, toma la mejor decisión»; son **revisables**.

### Rutas
- **Toda la app nueva vive bajo `/panel`.** Las direcciones del documento (`/inicio`, `/clientes/…`, `/inventario/…`) son relativas a `/panel`: `/panel/inicio`, `/panel/clientes`, `/panel/inventario/compras`, etc. Así se evitan choques con:
  - la página pública `/clientes` (marketing);
  - `/soporte/responder`;
  - el alta `/activar/[slug]` y su retorno de Flow;
  - las cartas públicas `/[restaurantSlug]`, que pierden su página si un local se llama «inicio» o «reportes».

  `/panel` sin más lleva a `/panel/inicio`. Las rutas viejas de `/panel/...` que cambian de nombre redirigen a la nueva (p. ej. `/panel/bodega/compras` → `/panel/inventario/compras`).
- **El POS se queda en `/pos`.** Las tablets tienen la app instalada con ese `scope` y funcionan sin internet. Las direcciones del documento que dicen `/punto-de-venta/...` se leen como `/pos/...`: `/pos/caja-y-turnos`, `/pos?vista=mesas`, `/pos/pedido/5555`. En el menú, «Punto de venta» abre `/pos`. `/pos/caja` redirige a `/pos/caja-y-turnos`.
- **Más módulos:** la dirección es `/panel/mas-modulos/<modulo>` (v57-v59). No se usa `/activar/<modulo>`, que es del alta.
- **La sucursal no va en la dirección.** Sale del selector y de la cookie `panel_selected_restaurant`, que no se rompe. Si un enlace con otra sucursal se abre, se muestra la sucursal elegida.
- Reportes › Delivery: `/panel/reportes/delivery-y-repartidores`.

### Planes
- **Inventario:** solo **Evolución y Expande** (manda v54). El Checklist ítem 11 se corrige.
- **Finanzas:** también solo **Evolución y Expande**, junto con «Gastos, clientes y proveedores» de la tabla de planes. En los demás planes, ambos se ven en la vitrina de módulos sin activar.
- **Loyalty:** $15.900 al mes, el precio del catálogo actual `pricing.ts`. El $29.900 del sistema legacy se ignora.
- **Planes legacy (FREE/GOLD/PREMIUM):** no se migran solos. En Mi suscripción se muestran como «Plan anterior» con su equivalencia y el botón «Cambiar al plan nuevo». Nadie paga más sin elegirlo.
- **Arqueo ciego (vendido en Expande):** se construye. Al cerrar caja, quien cuenta no ve el monto esperado hasta confirmar su conteo. Es un interruptor en Caja y turnos, encendido en Expande.
- **Recetario (Evolución):** queda cubierto con Inventario › Recetas (v54).
- **Mensajes de cumpleaños:** se cobra **a mes vencido, según los mensajes enviados** (manda v59 sobre v56).
- **Módulos pagados que no están activos** (Mesas, Recuperación, Apps de delivery, Boletas, etc.): no aparecen en el menú. Se ven en Más módulos con su modal, prueba de 7 días y carrito (v57-v59). Si alguien entra a su dirección, ve la vitrina del módulo.
- **Quién puede activar:** solo quien tiene el permiso «Mi suscripción». Los demás ven «Pídele a <nombre del dueño> que lo active» en vez de «+ Añadir al plan».

### Clientes
- **Recuperación:** se quita «Respondió el correo» (manda v56). Lo dicho en «Recuperación: detalle cliqueable» y en el Checklist sobre guardar respuestas al correo **no se construye**.
- **Cumpleaños:** ya no es una página de Clientes. Es el módulo «Mensajes de cumpleaños» de Más módulos (v56). `/panel/clientes/cumpleanos` no existe. Se quita del submenú de Clientes y de lo que ve el Cajero.

### Login, perfil y roles
- **No se construye el login con Google en esta etapa.** `/entrar` queda con correo y contraseña (y el enlace por correo, si ya existe). Mi perfil no tiene «Conectar Google» ni nombre de usuario (manda L625). Se deja anotado como idea.
- **Permisos:** Ver / Editar / Eliminar más acciones especiales (el catálogo detallado de «Roles y permisos»). «Ver / Editar / Sin acceso» era la versión anterior.
- **El catálogo de permisos agrega:** Horarios especiales, Por comprar, Proveedores, Conteo físico, Mermas, Preparaciones y Configuración de Inventario.
- **Nombre del rol principal:** **«Dueño»**, creado por el seed en todas las cuentas y editable por el local. Javiera aparece como «Dueña» solo en el prototipo.

### Menús y nombres
- **El submenú de cada sección es el del prototipo** (arreglo `ALL` / `BOTTOM` en el HTML). Las listas antiguas de este documento que difieren no mandan.
- **Mi carta:** la pestaña se llama **«Horarios especiales»**.
- **Zonas de delivery:** viven en **Repartidores**. Tienda online enlaza a ellas en sus primeros pasos.
- **Recorrido:** no se repite en «Inicio › Te ayudamos» (manda L1801).
- **La referencia «Barra del POS y tiempos»** apunta a «Punto de venta: ajustes de la franja de tiempos».
- **Estado:** Clientes y Usuarios quedan aprobados (el dueño aprobó toda la propuesta el 3 dic). El prototipo va en v61, no en «versión 6».

### Datos y riesgos
- **Precio y visibilidad por canal:**
  - Tabla nueva `ProductoCanal` (dishId, canal, visible, precio opcional). Si no tiene precio, usa el normal.
  - Migración: `hideFromOrdering=true` → `visible=false` en tienda y WhatsApp; `ecommerceOnly=true` → `visible=false` en POS y menú digital; el precio Uber actual → `precio` del canal Uber.
  - La sincronización con Uber Eats lee de ahí.
  - Los campos viejos se mantienen hasta que todo lea de la tabla nueva; recién entonces se dejan de usar (no se borran en esta etapa).
- **Toteat y stock:**
  - Las ventas de Toteat llegan como resumen diario por `productoExterno`. Se descuentan con el mapeo producto de Toteat → plato, que vive en el editor de producto de Mi carta, en la sección **«Códigos en otros sistemas»**.
  - Un producto sin mapeo no descuenta y aparece en Stock como aviso «N productos de Toteat sin receta».
- **POS sin internet:** el stock se descuenta **en el servidor cuando la venta se sincroniza**, no en la tablet. Sin conexión, la venta queda en cola como hoy.
- **Pago automático y prueba de 7 días:** se construyen tal como están en v59, sobre `subscription-pay`. Las URL de retorno de Flow no se tocan.
- **Credenciales de Delifast y de los demás proveedores:** siguen **solo en el superadmin**. Configuración muestra el estado («Conectado») sin las claves.
- **Migraciones:**
  - Solo se **agregan** tablas o columnas opcionales.
  - No se borra ni renombra nada mientras conviven la app vieja y la nueva.
  - Cada migración queda en `prisma/migrations` y en el registro de avance.

### Sigue abierto (no bloquea construir)
- Privacidad del cliente único: confirmar con abogado.
- Pedir el teléfono al cobrar.
- Plano de mesas nuevo («otro día»).
- Campanita de avisos.

### Orden de construcción
1. Rutas `/panel/...` y redirecciones; el POS en `/pos`.
2. Login y sesión.
3. Roles y permisos, porque el menú depende de ellos.
4. Diseño base: layout, menú lateral, buscador, tema blanco y ámbar.
5. Inicio.
6. Datos de canal (`ProductoCanal`), antes de Mi carta.
7. Mi carta.
8. Recetas, antes del costo en Mi carta, Reportes y Finanzas.
9. Inventario.
10. Catálogo de planes y módulos, antes de la vitrina, Más módulos e Inventario por plan.
11. Mi suscripción, carrito y prueba.
12. Clientes.
13. Reportes.
14. Configuración.
15. POS (caja y turnos, arqueo ciego).
16. El resto de los módulos con el diseño nuevo.

Cada paso queda funcionando y se puede publicar solo.

## Qué se decidió
- Un solo QuieroComer: panel y POS en la misma app, con un solo ingreso en **`quierocomer.com/entrar`** (confirmado por el dueño; `/login` sigue siendo el ingreso de comensales).
- **Menú lateral blanco tipo Notion**, acento amber (#F4A623 / POS #DE7C00). Grupos que se abren y contraen,
  Fijados, búsqueda Ctrl K, se contrae a íconos (tecla `[`) y en celular pasa a cajón con hamburguesa.
- **Parte de arriba (opción A, estilo Notion):** logo Q + «QuieroComer» y debajo, con un punto de color,
  lo que está seleccionado (sucursal, «Todas · {marca}» o «Todas las sucursales»). Clic abre «Cambiar sucursal»:
  Todas, grupos por marca con «Todas {marca}», cada sucursal con color, pedidos activos y check; «Agregar sucursal».
  El botón para esconder el menú solo aparece al pasar el mouse y tiene su propio espacio (no tapa el texto).
- **La sucursal cambia toda la app**, no solo el POS.
- **Usuario abajo del menú:** avatar, nombre y rol. Clic abre menú con nombre, correo, rol y sucursal;
  «Mi perfil» y «Cerrar sesión». **Sin PIN** (ver «PIN: fuera por ahora»).
- **El POS se ve exactamente como hoy.** Clic en «Punto de venta» abre el POS al lado con sus pestañas
  Todos / Pedidos / Mesas, aviso de caja, buscador, «Nuevo pedido», tarjetas y plano. Solo se van del POS
  la hamburguesa, el logo y el selector de sucursal (pasan al menú).
- Bajo «Punto de venta» se despliegan sus secciones: Caja y turnos, Historial de pedidos, Cocina (KDS),
  Tiempos de entrega y Configuración (Impresión, Pedidos, Sonido, Mesas). Reportes es una sección grande propia
  (sale del POS); Toteat y Usuarios tampoco van en la Configuración del POS.
  Carta sale del POS: se edita en Mi carta.
- Roles: el menú solo muestra lo que cada persona puede usar (garzón: solo POS en Mesas).

## Secciones principales (aprobadas en general, afinando detalles)
- Inicio
- **Reportes** (sección grande propia, debajo de Inicio). Detalle abajo en «Reportes y Sugerencias».
  Los Reportes salen del POS: «Punto de venta» ya no tiene Reportes en su submenú.
- Operación: **Punto de venta** (Caja y turnos, Historial, Cocina, Tiempos, Configuración del POS: Impresión,
  Pedidos, Sonido, Mesas) · **Repartidores** (Seguimiento,
  Repartidores, Reportes, Zonas de delivery, Saldo). Se llama «Repartidores», no «Delivery».
- Canales de venta: Pedidos WhatsApp · Tienda online (Pedidos, Cupones, Páginas, Comportamiento, Configuración)
  · **Menú digital** (ex Carta QR) · App.
- **Mi carta**: sección propia y grande › Productos, Categorías, Modificadores, Ofertas, Tabla de precios,
  Multi-carta, Horarios de la carta. Detalle completo abajo en «Mi carta por canal».
- **Clientes** › Todos los clientes, Recuperación, Satisfacción y reseñas *(v56: Cumpleaños sale del menú; ver «Clientes v56»)* (**sin Campañas por ahora**: hoy no existe en la
  app; se saca del menú hasta que se haga). Loyalty sigue
  como sección aparte. Detalle completo abajo en «Cliente único».
- Gestión: **Inventario** (Stock, Compras, Por comprar, Proveedores, Conteo físico, Recetas y costos, Mermas)
  **activo para todos los locales** · **Finanzas** (Flujo de caja, Conciliación bancaria) **activo para todos**
  (hoy amarrado a horusvegan) · Más módulos (solo lo que de verdad es pagado aparte: Menú digital, Repartidores,
  App, Pedidos WhatsApp, Tienda…).
- Abajo: Configuración (Datos del local, Usuarios y permisos, Sucursales, Métodos de pago, Integraciones),
  Mi suscripción, Soporte.

## Tema visual: diseño nuevo TOTAL (regla estricta)
- **⚠️ Fondo ámbar/amarillo/naranjo = texto BLANCO, siempre** (regla del dueño, repetida): botones, contadores y
  notificaciones con fondo ámbar (`--amber` #DE7C00 o `--qc` #F4A623) llevan el número o la letra en **blanco**,
  nunca negro ni café oscuro. Ej.: el contador «9» de Punto de venta en el menú es ámbar con número blanco. Solo los
  fondos **crema muy claros** (`--amber-tint` #FBEED6, `--amber-tint2` #FDF7EC) llevan texto ámbar oscuro. Revisar
  esto en cada pantalla al construirla.
- Es un **rediseño absoluto**: tipografía, colores, bordes, sombras, espaciados, tablas, formularios, modales,
  toasts y estados vacíos. Todo debe verse **igual que el prototipo** (`docs/diseno/app-unificada-prototipo.html`).
- **Tema claro blanco**. Se elimina el modo oscuro del panel (`qc_panel_theme`) y el fondo amarillo actual.
  El amber es solo acento: ítem activo del menú, contadores, botones principales, pestañas activas.
- **Se reutiliza la lógica** (APIs, hooks, cálculos, componentes de datos) pero **no el CSS viejo**: cada pantalla
  que se mueve al nuevo menú se re-estiliza con los tokens nuevos. Prohibido dejar partes negras/oscuras, colores
  sueltos, fondos amarillos viejos, `dark:` de Tailwind, estilos inline con colores antiguos o tipografías viejas.
- **Tokens** (salen del prototipo; definirlos una sola vez como variables CSS / tema Tailwind y usar solo esos):
  - Menú: fondo `#FFFFFF`, borde `#ECEAE5`, hover `#F4F3F0`, activo `#FFF4DE`, logo `#F4A623`.
  - Contenido: fondo `#F5F4F1`, superficie `#FFFFFF`, borde `#D8D4CB` (fuerte `#C4BFB4`), hundido `#FAF9F7`.
  - Texto: `#17160F` / `#4C4A44` / `#6B675F` / apagado `#9A968D`.
  - Acento: amber `#DE7C00`, presionado `#B86500`, tintes `#FBEED6` y `#FDF7EC`. Éxito `#16A34A`, error `#DC2626`.
  - Tipografía: **Inter** (400–800) para todo; **IBM Plex Mono** para montos, contadores, etiquetas en mayúscula
    y códigos. Radios: tarjetas 14–16px, botones 9–10px, pills 999px.
  - Componentes base del prototipo: KPI con borde superior de color, `box2` (tarjeta blanca), filas `prow`,
    pills de filtro, pestañas `rtabs`, interruptores `sw`, etiquetas de origen `otag`, modales, toasts.
- **El POS conserva su diseño actual** (ya usa esta misma paleta: crema, amber, verde «Listo»), con este cambio
  aprobado en la barra de arriba de los pedidos:
  - **«Nuevo pedido» conserva el estilo de hoy** (crema `#FDF7EC`, borde ámbar `#F2C27A`, texto ámbar oscuro); el
    dueño probó el ámbar sólido y **no le gustó**.
  - Computador y tablet: **una sola línea** centrada (máx. 640 px): buscador que se estira · botón de filtros ·
    «Nuevo pedido» a la derecha. Todo de 40 px de alto.
  - **Celular (decidido): todo en una línea arriba**: buscador que se estira · filtros · botón **«+ Nuevo»** (con el +
    y la palabra «Nuevo», 44 px de alto). Lleva **un poco más de color** que el de computador para que se note:
    fondo `#FBE3B8`, borde `#E9A548`, texto `#9A5200`.
    Descartados: «Nuevo pedido» solo en una línea arriba (se veía raro), ámbar sólido con letra blanca (no gustó),
    solo «+» (hay que enseñarlo) y botón flotante abajo (tapa las tarjetas).
  - **Tiempos de entrega a mano (muy importante, pedido del dueño)**: hoy se cambian en el menú lateral del POS
    (`PosTiemposInline.tsx`, autoguarda `waitTimeDelivery`, `waitTimePickup`, `waitTimeDriver` en la config de la
    tienda del local, con permiso por usuario). Como ese menú desaparece, en el diseño nuevo van así:
    - **Nombres** (decididos): **Delivery**, **Retiro** y **Motoristas**. Siempre se escribe «45 min» (nunca «45'»).
      Explicación de cada uno (sale al abrirlo):
      - Delivery: «El tiempo de entrega que ven tus clientes cuando piden delivery.» (`waitTimeDelivery`)
      - Retiro: «El tiempo que ven tus clientes para pasar a retirar su pedido.» (`waitTimePickup`)
      - Motoristas: «Lo que se demora el motorista en llegar al local desde que se inicia el pedido.» (`waitTimeDriver`)
    - **Franja de una sola línea arriba de todo, igual en celular, tablet y computador** (antes de las pestañas
      Todos/Pedidos/Mesas): 42 px de alto, fondo `#FAF9F7`, centrada, sin íconos: «Delivery **45 min** ⌄ · Retiro
      **20 min** ⌄ · Motoristas **15 min** ⌄» (texto 13,5 px, nombre en gris, minutos en negrita, flechita chica;
      en computador separados por puntitos). Cada uno es un botón; el abierto queda marcado en ámbar suave.
      (Reemplaza el chip de computador: una sola forma para todos los tamaños.)
    - **Al tocar uno** se abre un cuadro chico: nombre · sucursal, la explicación, y al medio **el tiempo en grande
      con un botón − y un botón +** (de 5 en 5). **Tocando el número se puede escribir** (0 a 180 min; Enter cierra).
      Debajo, atajos −10 · +10 · +15. Se guarda al tiro y muestra «✓ Guardado · Delivery 50 min».
      Descartados: grilla con todos los minutos (marea), select nativo sin explicación, franja alta en 3 columnas.
    - Se guarda solo para esa sucursal.
    - No aparece en «Todas las sucursales» ni para garzones; respeta el permiso por usuario de hoy.
    - El ítem «Tiempos de entrega» del submenú del POS abre el mismo cuadro (en celular cierra el menú y avisa que
      se cambian en la franja de arriba).
  - En «Todas las sucursales» no hay «Nuevo pedido»: buscador y filtros en una línea.
  - Las pestañas Todos / Pedidos / Mesas van centradas; sin la cinta roja de caja (ver «Detalles del prototipo»).
- **Revisión obligatoria por pantalla** antes de darla por terminada: captura en escritorio y celular, sin
  restos oscuros ni CSS anterior, sin textos que se salgan de su caja, botones en su línea.

## Cliente único (todo el ecosistema)
Objetivo: una sola ficha por persona con todo lo que hizo en QuieroComer: menú digital, cumpleaños, tienda online,
pedidos WhatsApp, POS (mesa, retiro, venta rápida, delivery), loyalty, encuestas y reseñas.

### Cómo se identifica (lo que ya existe)
- `quierocomer_guest_id` (src/lib/guestId.ts): UUID en localStorage + cookie de 10 años. Lo usa el menú digital
  (StatEvent, Session, GuestProfile) y la tienda online (src/lib/ecommerce/storeAnalytics.ts, mismo StatEvent).
- El checkout de la tienda ya guarda `guestId` en el pedido (src/app/api/ecommerce/checkout/route.ts).
- ADR-003: cuando el anónimo deja su correo (QRUser, p. ej. cumpleaños) se une todo su historial previo.

### La idea de fondo (pedido del dueño)
Poner una cookie en el celular o computador de la persona en **todos** nuestros sistemas (menú digital, tienda
online, loyalty, pedidos WhatsApp, encuestas) para saber **en qué parte del ecosistema estuvo y qué hizo**:
qué miró en el menú digital cuando visitó el local, qué pidió después por la tienda, si sumó sellos, etc.
Todo eso se guarda en su ficha («arriba, que quede para él»), aunque todavía no se haya identificado, y se une
apenas deja correo o teléfono en cualquier canal (ej. dejó su correo en el menú digital para el cumpleaños y
antes había pedido delivery con ese correo → es la misma persona).

### Reglas de unión (a construir)
1. Un dispositivo = una cookie (`guestId`). Sigue lo anónimo en menú digital, tienda y loyalty.
2. Una persona = correo o teléfono (normalizado). Al dejarlo en cualquier canal se unen todos sus dispositivos y
   todo su historial a un solo cliente (por local/marca). Teléfono y correo en distintos canales también se unen.
3. ~~Botón manual «Unir con otro cliente»~~ — quitado (dueño, 4 dic 2026): la unión es solo automática.
4. **La cookie `guestId` es clave y se mantiene (dueño, 4 dic 2026):** une todo lo que hizo un mismo dispositivo
   aunque nunca haya dejado correo ni teléfono (qué platos vio en la carta en el local, qué pidió, encuestas, etc.).
   Debe saber todo lo que hizo esa persona en el ecosistema QuieroComer.

### Límites conocidos
- **Tiendas con dominio propio** (ej. raiz.cl): la cookie de quierocomer.com no se comparte. Pasar el `guestId`
  en el link cuando se salta del menú digital/QR a la tienda (y viceversa); si llega directo, se une al dejar
  correo/teléfono.
- **Ventas en el local** (mesa, venta rápida) no tienen cookie: se unen si se pide teléfono/correo/RUT al cobrar o si
  escanea loyalty al pagar. Evaluar pedir el teléfono en el cobro de forma opcional.
- Cada dispositivo nuevo es anónimo hasta que la persona se identifica.
- Loyalty (/fidelidad, /escanear) y pedidos WhatsApp (/pedir) hoy **no** usan el `guestId`: hay que conectarlos.
- Ventas POS: hoy se juntan por correo/teléfono en Reportes › Clientes (API customers-report).

### Privacidad (Ley 21.719 de datos personales, confirmar con abogado)
- Aviso de privacidad claro y consentimiento al dejar datos (guardar fecha y texto aceptado).
- Consentimiento de marketing separado (correo / WhatsApp).
- Opción «Borrar sus datos» en la ficha y respuesta a solicitudes de la persona.
- Sin fingerprinting (ya descartado en ADR-003).

### Pantalla «Todos los clientes»
- KPIs: clientes identificados (+ visitantes anónimos), % recurrentes, en riesgo, cumpleaños este mes.
- Buscador por nombre, correo o teléfono. Filtros: estado (Activos, En riesgo, Perdidos, Nuevos, Anónimos),
  sucursal (sigue el selector del menú), y **«Dónde lo conocimos»**: Menú digital, Cumpleaños, Tienda online,
  WhatsApp, POS, Loyalty, Encuesta. Filtro por canal de compra: Mesa, Delivery, Retiro, Tienda, WhatsApp (**nuevo**).
- Cada fila: avatar, nombre, etiquetas de color por origen, pedidos y gasto, última vez visto, estado. Exportar.

### Ficha del cliente
- Cabecera: nombre, correo, teléfono, cumpleaños, etiquetas de origen, estado, Editar.
- KPIs: total gastado, ticket promedio, frecuencia, visitas al menú digital (aunque no pida en línea).
- **Línea de tiempo de todo el ecosistema**, con filtros Todo / Pedidos / Visitas / Loyalty / Encuestas. Ejemplos:
  escaneó el menú digital (sucursal, mesa, platos mirados, filtros, llamó al garzón); pagó en el POS (ítems, total,
  método); sumó sello loyalty; pedido por la tienda (dirección, cupón); visitó la tienda sin comprar (carrito
  abandonado); respondió encuesta (estrellas y comentario); registró cumpleaños; primera visita anónima.
- Gustos: platos favoritos, dieta, canal preferido, dirección habitual.
- Fidelidad y recuperación: loyalty (sellos/nivel), satisfacción promedio, estado de recuperación, proyección mensual.
- Identidad y privacidad: dispositivos unidos, aviso de privacidad aceptado, acepta marketing,
  «Borrar sus datos» (sin «Unir con otro cliente»).
- Reutilizar la ficha actual de POS › Reportes › Clientes (proyección, mejor mes, favoritos, encuestas, historial).

### Qué se reemplaza
/panel/clientes (cumpleaños), /panel/analytics?tab=clientes, /panel/pedir-online/clientes, /panel/ecommerce/clientes,
POS › Reportes › Clientes y Recuperación, ficha/CustomerOrdersDrawer del POS. Loyalty › Miembros queda, pero enlaza
a la ficha del cliente.

## Clientes: diseño aprobado para construir TAL CUAL (lista y ficha)
Capturas: `clientes-{escritorio,celular}.png`, `clientes-ficha-{escritorio,celular}.png`,
`clientes-ficha-detalles-celular.png`. Mismo lenguaje visual que Mi carta. Lo de «Cliente único» de arriba sigue
igual (qué datos se juntan); esto define cómo se ve. **Pendiente: que el dueño lo revise.**

**Lista (`/clientes`)**
- Cabecera: «Clientes» · «Todos tus clientes de todos los canales, en un solo lugar.» (se quitó el texto técnico de
  la cookie) · «Exportar» a la derecha.
- 4 KPIs (2×2 en celular): Identificados 2.418 (+ 9.730 anónimos) · Recurrentes 38% (2 o más pedidos) · En riesgo
  164 (no vuelven hace rato) · Cumpleaños 37 (este mes).
- Barra en una línea: buscador «Buscar por nombre, correo o teléfono» («Buscar cliente» en celular) · «Origen:
  Todos ▾» (lo conocimos por: Menú digital, Cumpleaños, Tienda online, WhatsApp, POS, Loyalty, Encuesta) ·
  «Ordenar: Última visita ▾» (más gastado, más pedidos, nombre, más antiguo). En celular, el ícono de filtros abre
  una hoja con Origen y Ordenar (punto ámbar si hay filtro). **Sin filtro de sucursal**: la sucursal es la del
  menú (cambia toda la app). La fila grande de pastillas «Dónde lo conocimos» se reemplaza por el menú Origen.
- **Pastillas de estado con su número**: Todos 2.418 · Activos 1.342 · Nuevos 212 · En riesgo 164 · Perdidos 58 ·
  Anónimos 9.730 (en celular se deslizan). Filtro de origen activo: «Origen: X · Quitar filtro ✕».
- **Escritorio: tabla** — Cliente (avatar gris oscuro con iniciales, nombre y correo debajo; anónimo: «?» y «Sin
  datos de contacto») · Lo conocimos por (máx. 3 etiquetas de color + «+3») · Pedidos · Total gastado · Última
  visita · Estado · ›. Fila entera clicable (se pinta y subraya el nombre al pasar el mouse).
- **Celular: tarjetas** — avatar 44px · nombre + estado a la derecha · «14 pedidos · $212.400 · hace 2 días» ·
  etiquetas de origen (máx. 3 + «+n») · ›.
- Estados: Activo/Nuevo verde · En riesgo ámbar · Perdido rojo suave · Anónimo gris. Avatares en gris oscuro
  `--dark` (nada negro).

**Ficha (`/clientes/123`)**
- Volver «‹ Clientes». Tarjeta del cliente: avatar 56px, nombre + estado, correo (ícono sobre), teléfono, 🎂
  cumpleaños, etiquetas de origen; a la derecha «✏️ Editar» y «⋯» (Enviar WhatsApp, Unir con otro cliente, Borrar sus
  datos en rojo). En celular los botones quedan abajo a todo el ancho.
- KPIs: Total gastado · Ticket promedio · Frecuencia · Visitas al menú (sin pedir en línea).
- **Escritorio: dos columnas** — izquierda «Actividad en todos los canales» (pastillas Todo, Pedidos, Visitas,
  Loyalty, Encuestas, Recuperación) con línea de tiempo: punto del color del canal, título en negrita, detalle, y
  «Hoy 14:20 · POS» en gris; derecha: Gustos · Fidelidad y recuperación · Recuperación (con «Ver detalle →») ·
  Cupones usados · Identidad y privacidad (Unir con otro cliente, Borrar sus datos).
- **Celular: pestañas «Actividad | Detalles»** (selector gris con la elegida en blanco) para no tener una página
  eterna: Actividad = línea de tiempo; Detalles = las cajas de la derecha, una debajo de otra.
- Se corrigió la línea de tiempo (antes se descuadraba: el punto quedaba arriba y el texto en columnas).

## Mi carta por canal
- Una tabla con **todos los productos**: foto, nombre, categoría, precio (clic = edición rápida), interruptor
  **Agotado** y un interruptor por canal: **Menú digital · Tienda online · WhatsApp · POS · Uber Eats · PedidosYa**
  (Uber Eats y PedidosYa separados).
- Filtros: buscador, categoría, «solo los que están en el canal X». Selección múltiple para mostrar/ocultar en un
  canal de una vez. «Nuevo producto».
- Edición rápida sin salir de la lista: precio, foto, descripción, agotado. **Precio distinto por canal** opcional
  (ej. más caro en apps de delivery).
- **Ofertas por canal**: cada oferta (porcentaje, 2x1, combo, precio especial, cupón) elige en qué canales aplica.
- Reemplaza: /panel/menus, Carta del POS (PosCartaPanel y /pos/carta) y /panel/ecommerce/carta (huérfana).
- **Cambio de datos necesario**: hoy `Dish` solo tiene `isActive`, `hideFromOrdering`, `ecommerceOnly`,
  `hiddenFromFeed`; no hay visibilidad por canal ni precio por canal, y `Promotion` no tiene canal.
  Hay que agregar visibilidad y precio por canal (migrando los campos actuales) y canal en ofertas.

## Hallazgos del inventario (para limpiar al implementar)
- Planes POS/Tienda y módulos adicionales se cobran en Mi suscripción pero **no activan nada**: hoy activan los
  flags del superadmin. Ordenarlo para «Más módulos».
- Finanzas amarrado a `FINANCIAL_ALLOWED = ["horusvegan"]` (AdminLayoutOwner.tsx); `financialEnabled` sin uso.
- `hasLoyalty` no se usa en el menú (Loyalty se ve siempre).
- Permisos de usuario `centro-pedidos` y `valoraciones` no calzan con grupos reales; `mesasOnly` del garzón no se
  puede asignar desde Usuarios.
- Links del superadmin a /panel/ecommerce/{dashboard,usuarios,eventos} y /panel/carta-qr/* dan 404.
- Escondidas que vuelven al menú (menos campañas/segmentos/automatizaciones: **fuera por ahora**, decisión del dueño): loyalty/reportes, ecommerce/delivery
  (zonas), Multi-carta.
- Borrar: /pos/cuenta, /pos/comandero, /pos/cobro (dividir cuenta solo existe ahí: rescatar antes), /pos/caja
  antigua (OrdersBoard aún enlaza), /pos/config/{garzones,sonido,tiempos}, PosConfigGeneralPanel, PosTopBar,
  /pos/centro-pedidos (pestaña «centro» ya no existe), /pos/deportes, /qr/admin vacías, POS › Config › Usuarios
  (Dexie, reemplazado por usuarios del panel).
- PrepAlertWatcher se importa pero las alertas de retiro no aparecen.
- APIs /api/pos/* y /api/flujo/* sin autenticación; `panel_token` no se valida. Resolver con el login único.

## Recuperación (Clientes › Recuperación y en la ficha)
> **Actualizado en v56** (sección «Clientes v56»): sin «Respondió el correo» (hoy no existe y el dueño decidió dejarla como hoy), con 3 indicadores, «¿Por qué se van?» y panel lateral con la línea de tiempo.

- Por cada cliente en recuperación se guarda y se muestra: **encuesta** (enviada, abierta, respondida + motivo y
  respuesta), **cupón** (enviado, abierto, usado), **si respondió el correo** (y qué dijo), **resultado**
  (recuperado / en espera / no volvió / en cola) y **qué compró al volver** (pedido, canal, productos, monto) y
  cuánto siguió comprando después (ingresos recuperados).
- Pantalla Recuperación: KPIs (en riesgo/perdidos, encuestas enviadas-abiertas-respondidas, cupones
  enviados-abiertos-usados, recuperados y $ en compras), filtros (Recuperados, En espera, No volvieron,
  Respondieron el correo, Motivo) y tabla con esas columnas; clic abre la ficha del cliente.
- En la ficha: bloque «Recuperación» con su línea de tiempo (entró en riesgo → encuesta → cupón → respondió el
  correo → recuperado con pedido X → siguió comprando). La línea de tiempo general tiene filtro «Recuperación».
- **Lo que ya existe**: `RecoveryEnrollment` guarda status, sentAt, openedAt, clickedAt, convertedOrderId,
  surveyReason, contextJson. **Lo que falta**: guardar las **respuestas al correo** (recibir correos entrantes,
  p. ej. webhook de Resend/inbound), separar encuesta y cupón con sus propios enviado/abierto/usado, y medir lo
  comprado después de recuperado (no solo el primer pedido). Arreglar que Recuperación ignora el multisucursal.

## Mi carta: diseño aprobado para construir TAL CUAL (pantalla Productos)
Capturas: `mi-carta-{escritorio,celular}.png`, `mi-carta-seleccion-*.png`, `mi-carta-editar-producto-*.png`.
Reemplaza lo anterior de «Mi carta por canal» y «Mi carta: ajustes» donde choque (6 columnas de interruptores verdes,
fila «Ver: …» de canales, menú «Acciones masivas», «Categoría: Todas» como menú desplegable).

**Nada de lo que hace hoy la carta se pierde** (inventario de `menusPage.tsx` y `PosCartaPanel.tsx`): foto(s) y
«foto referencial», nombre, descripción, categoría, código, precio, precio oferta, precio Uber Eats, características
(vegano, vegetariano, sin gluten, picante, recomendado, nuevo, destacado), ingredientes y alérgenos (detectados por
ingrediente), modificadores, «sugerir con este plato», traducciones automáticas (inglés y portugués), costo y
margen, ocultar, duplicar, eliminar, ordenar, acciones masivas (mostrar, ocultar, cambiar categoría, marcar o quitar
característica, cambiar dieta, eliminar), importar carta, agotado «solo hoy» o indefinido del POS, buscar por código.

**Cabecera**: «Mi carta» y debajo un resumen: «7 productos · 6 categorías · **2 agotados**» (el número de agotados
es un link que filtra los agotados). A la derecha: «Importar carta» (secundario, abre «Sube fotos o PDF de tu carta,
o pega el link») y **«+ Nuevo producto»** (ámbar). En celular se esconde «· 6 categorías» y el botón dice «+ Nuevo».

**Barra de filtros (una línea)**: buscador «Buscar producto o código» que se estira · «Estado: Todos ▾» (Todos,
Agotados, Ocultos en todos los canales) · «Ordenar: Categoría ▾» (tu orden, A→Z, precio ↑, precio ↓, último
modificado). En celular: buscador «Buscar producto» · botón de filtros (ícono, con punto ámbar si hay filtro activo;
abre una hoja con Estado y Ordenar) · «Seleccionar» (cambia a «Listo»).

**Categorías como pastillas** debajo, con su número («Todas 7 · Bowls 2 · Burgers 1…»); la elegida va con borde
ámbar. En celular se deslizan hacia el lado. Si hay un filtro activo se muestra «Mostrando: Agotados · Quitar
filtro ✕». Sin resultados: «No hay productos con este filtro».

**Escritorio: tabla agrupada por categoría** (fila gris con el nombre en mayúsculas y cuántos tiene). Columnas:
casilla · **Producto** (foto 40px, nombre, y debajo sus características como etiquetas chicas; «Recomendado» y
«Nuevo» en ámbar) · **Precio** (chip con borde punteado; si tiene oferta: precio normal tachado + precio oferta;
clic abre el editor) · **Estado** · **Se ve en** · botón «✏️ Editar» + «⋯» (Editar, Duplicar, Eliminar).
- **Que se note que se puede editar** (pedido del dueño): al pasar el mouse la fila se pinta suave, el nombre se
  subraya en ámbar, el puntero es la manito y aparece el botón **«✏️ Editar»** a la derecha (en pantallas táctiles
  se ve siempre). **Clic en cualquier parte de la fila** abre el editor (menos en casilla, estado, canales y ⋯).
- **Se ve en**: una etiqueta chica por canal activo del local (Menú · Tienda · WhatsApp · POS · Uber · PedidosYa).
  Visible = verde suave; oculto = gris punteado y tachado. **Clic en la etiqueta la prende o apaga** (con aviso
  «Bowl Raíz: oculto en PedidosYa»). Reemplaza las 6 columnas de interruptores.
- **Estado** (pastilla con flecha): **Disponible** (punto verde) · **Agotado hoy** (ámbar, vuelve solo al abrir
  mañana) · **Agotado** (rojo, hasta que lo repongas). Clic abre un menú con las 3 opciones y su explicación. Viene
  del POS («Solo hoy» / «Agotar» / «Reponer») y aplica a todos los canales.
- Casilla en el título: selecciona todos los visibles (si hay algunos, muestra «–»). Fila seleccionada en crema.

**Celular: tarjetas por categoría** (sin tabla): foto 52px · nombre · precio (con oferta tachada si aplica) · «6 de 6
canales» · etiquetas · pastilla de estado · **flechita › a la derecha** (para que se entienda que se entra). El
nombre puede usar 2 líneas (no se corta con «…»). Tocar la tarjeta abre el editor. Con
«Seleccionar» aparece la casilla a la izquierda y tocar la tarjeta la marca.

**Barra de selección** (al marcar 1 o más): blanca, borde ámbar a la izquierda, «2 seleccionados» y acciones:
Mostrar en… · Ocultar en… (elige el canal) · Cambiar categoría · Característica · Agotar (por hoy) · Eliminar (rojo,
pide confirmación) · ✕ para quitar la selección. En escritorio queda pegada abajo de la tabla; en celular fija abajo
de la pantalla a todo el ancho, con las acciones deslizables.

**Editor de producto**: **panel que entra desde la derecha, 640px** (en celular pantalla completa). Se eligió panel
(no modal ni página aparte) porque son 10 secciones (en un modal quedan apretadas) y así se editan varios productos
seguidos sin perder la lista (como Shopify, Notion, Linear). **Tiene su propia dirección**
`/mi-carta/producto/123` (`/mi-carta/producto/nuevo` al crear): «Atrás» del navegador o del celular lo cierra y
vuelve a la lista; el link copiado abre directo ese producto. **No carga la página**: la lista trae solo nombre,
foto, precio, estado y canales; el detalle se pide al abrir el panel, mostrando el spinner ámbar mientras llega.
El panel tiene, con título del producto,
✕, y abajo fijos «Cancelar» y «Guardar» («Crear producto» si es nuevo). Secciones en orden:
1. Foto (84px) · «Cambiar foto» · casilla «Foto referencial» · «Hasta 5 fotos. La primera es la principal.»
2. Nombre · Descripción · Categoría | Código (opcional).
3. **Precio**: Precio | Precio oferta (opcional) · recuadro «Precio distinto en apps de delivery»: Uber Eats |
   PedidosYa · «Costo según tus recetas $2.760 · MARGEN 69%» (de Inventario).
4. **Dónde se ve**: un interruptor por canal activo (dos columnas; una en celular).
5. **Características**: pastillas para marcar · «Se muestran como íconos en tu tienda y en el menú digital».
6. **Ingredientes y alérgenos**: una línea por ingrediente + pastillas de alérgenos (detecta «Sésamo: por el tahini»).
7. **Modificadores**: los grupos que tiene (obligatorio/opcional, n opciones) + «Agregar modificador».
8. **Sugerir con este plato**: productos sugeridos + «Agregar» («¿Lo acompañas con…?» al pedir online).
9. **Traducciones**: Inglés y Portugués, «Automática · al día» (se generan al guardar).
10. Duplicar · Eliminar producto (rojo).

**Tabla de precios (Mi carta › Tabla de precios)**: capturas `mi-carta-tabla-de-precios-{escritorio,celular}.png`
y `…-celular-deslizada.png`. **Hoy no se pueden editar los precios ahí mismo; ahora sí** (pedido del dueño).
- Cabecera: «Tabla de precios» · «El precio de cada producto en cada canal. Escribe directo en la celda: se guarda
  solo.» · botón «Subir o bajar precios» («Subir o bajar» en celular): cambio masivo por canal (subir/bajar %,
  cuánto, qué productos), muestra cómo quedan antes de guardar. Leyenda: blanco = usa el precio base · crema =
  precio propio del canal · gris punteado = oculto en ese canal (se cambia en Mi carta). Pastillas de categoría.
- **Una sola tabla, igual en computador y celular** (decisión del dueño: en celular también es tabla, **no
  tarjetas**). En celular se **desliza hacia el lado**, con la columna Producto **fija** a la izquierda (150px, sin
  foto, nombre en 2 líneas), un degradé blanco a la derecha y el texto «Desliza la tabla hacia el lado para ver todos
  los canales →».
- Columnas: **Producto** · **Precio base** · una por canal activo (Menú digital, Tienda, WhatsApp, POS, Uber Eats,
  PedidosYa). Agrupada por categoría. **Solo precios** (decisión del dueño: «si se llama tabla de precios debería
  haber solo precios»): **sin columna Estado** ni agotados aquí; eso se maneja en Mi carta › Productos.
- Cada celda de canal es un campo `$` editable: vacío muestra el precio base en gris (lo usa); con precio propio queda
  crema con el número en ámbar. **Sin porcentajes debajo** (el dueño los encontró raros; se quitaron). Al salir de la
  celda o con Enter se guarda solo (borde verde un instante + «Precio guardado»). Borrar la celda = vuelve al base.
- Si el producto está apagado en ese canal (Mi carta › Se ve en), la celda dice **«🔒 Oculto»** (con candado, gris
  punteado, **bloqueada y solo informativa**: no se puede escribir ni tocar; cursor de prohibido y al pasar el mouse
  «Este producto está oculto en Tienda. Se cambia en Mi carta › Se ve en»). Reemplaza «No se vende».
- Nota abajo: «Celda vacía = ese canal usa el precio base. «Oculto» es solo informativo: el producto no se muestra
  en ese canal y se cambia en Mi carta › Se ve en.»
- Requiere el cambio de datos de precio por canal ya anotado arriba.

**Las demás pestañas de Mi carta** (Categorías, Modificadores, Ofertas, Multi-carta, Horarios de la carta) **quedan
igual en lo que hacen**, pero se pasan al diseño nuevo al 100% al construirlas (protocolo de migración): mismos
estilos de tabla, pastillas, panel de edición a la derecha con dirección propia, barra de selección, celular sin
tablas cortadas.

**Cuenta nueva**: los 5 productos de ejemplo se ven aquí con la franja «Estos son datos de ejemplo… Borrar
ejemplos» arriba (ya definida).

## Mi carta: ajustes
- La barra de herramientas va en **una sola línea**: buscador, categoría, «Acciones masivas», «Nuevo producto»
  (a la derecha, nunca en segunda línea). Los filtros por canal van en una línea aparte debajo («Ver: …»).
- **Solo se muestran los canales que el local tiene activos.** Ej.: local con solo tienda y POS no ve columnas
  ni filtros de Menú digital ni WhatsApp. En el menú, la sección de un módulo apagado
  **sí aparece, atenuada y con «Activar»**, y abre su vitrina (ver «Vitrina de módulos sin activar»; esto reemplaza
  lo de «no aparece»). Dentro de las demás pantallas no se muestra nada de ese módulo, y en Clientes no aparecen orígenes de módulos que no tiene (menú digital, cumpleaños…).
  El prototipo tiene «Simular local» para verlo.

## Reportes y Sugerencias (sección grande)
- Pestañas (cada una también en el submenú): **✨ Sugerencias**, Resumen, Ventas, Platos, Clientes,
  Delivery y repartidores, Mesas, Menú digital, Tienda online, Loyalty, Finanzas e inventario. Solo aparecen
  las de módulos activos. Filtros comunes: período, comparar con, canal, exportar; siguen la sucursal del menú.
- Toma como base PosReportesPanel (Resumen, Delivery, Mesa, Platos, Clientes, Recuperación, Comportamiento,
  Satisfacción) y suma: /panel/analytics (menú digital), reportes de motoristas, loyalty/reportes, y nuevos:
  margen por plato con costo de receta, platos muy vistos y poco pedidos, comparar sucursales, ventas por garzón,
  clientes por origen, resultados de recuperación, de la visita al menú digital al pedido en mesa, miembros
  loyalty vs no miembros, ventas con tarjeta vs depósitos Transbank, food cost, margen bruto, compras vs ventas.
- Resumen macro: ingresos vs período anterior, pedidos, ticket, margen bruto, ventas por canal (mesa, tienda,
  retiro, WhatsApp, apps de delivery).
- **Sugerencias**: tarjetas que interpretan todo y dicen qué hacer, con prioridad (Urgente, Plata, Oportunidad,
  Clientes, Ventas, Inventario) y de qué datos salen. Ejemplos: plato perdiendo margen porque subió un insumo;
  Transbank depositó menos de lo vendido con tarjeta; plato muy visto y poco pedido; clientes en riesgo y qué
  cupón funciona mejor; horario flojo para una oferta; insumo que se acaba. **Fase 1 con reglas simples;
  fase 2 con IA** cruzando ventas, clientes, carta, inventario y finanzas (flujo de caja, conciliación).

## Reportes: diseño aprobado para construir TAL CUAL (cabecera, pestañas, filtros, Ventas y Platos)
Capturas: `docs/diseno/capturas/reportes-{ventas,platos}-{escritorio,celular}.png`,
`reportes-periodo-celular.png`, `reportes-filtros-celular.png`.
- **Cabecera**: arriba, chico y en mayúsculas, «REPORTES»; como título el **nombre de la pestaña** (Ventas, Platos…)
  y una explicación corta de una línea (ej. Ventas: «Cuánto vendiste, cuándo y cómo te pagaron»; Platos: «Qué platos
  se venden, cuánto dejan y cuáles mirar»). Se quitó la explicación larga repetida («Todo lo que pasa en tu local…»).
  La migaja dice «Reportes › Ventas».
- **Pestañas** como pastillas (mismo estilo que las categorías de Mi carta y los estados de Clientes):
  la activa en blanco con borde ámbar. En escritorio bajan a una segunda línea si no caben (nunca cortadas);
  en celular se deslizan de lado y **la pestaña activa siempre queda a la vista** (la lista se corre sola).
- **Filtros en UNA línea** (antes eran 3 filas en celular):
  - Escritorio: Período con sus fechas (ej. «Esta semana 30 nov – 6 dic ▾») · «vs Semana pasada ▾» ·
    «Canal: Todos ▾» · a la derecha «Exportar».
  - Celular: el período ocupa el ancho, + botón de filtros (Comparar con y Canal, en una hoja; con punto ámbar si hay
    algo distinto a lo normal) + botón Exportar. Debajo, en gris: «Comparando con semana pasada».
  - Período: Hoy, Ayer, Esta semana, Semana pasada, Este mes, Mes pasado, Personalizado (abre calendario desde/hasta).
    Comparar con: Semana pasada, Mismo día semana pasada, Mes pasado, Mismo período año pasado, No comparar.
    Canal: Todos, Mesa (POS), Tienda online, Retiro, WhatsApp, Uber Eats y PedidosYa.
  - Exportar: Excel, PDF para imprimir, Enviarlo a mi correo.
  - Los filtros son **los mismos en todas las pestañas** y se mantienen al cambiar de pestaña; siguen la sucursal del menú.
  - **Van en la dirección**: `/reportes/ventas?periodo=mes-pasado&comparar=ano-pasado&canal=tienda`,
    `/reportes/platos?orden=margen`. Los valores normales (esta semana, vs semana pasada, todos) no se escriben.
    Atrás vuelve al filtro anterior y recargar mantiene todo (probado en el prototipo).
- **Ventas**:
  - 4 tarjetas: Ventas (▲ % vs comparación, en verde; ▼ en rojo), Pedidos, Ticket promedio, Propinas (% de la venta en mesa).
  - Gráfico «Ventas por día» en miles de pesos: por cada día dos barras, **ámbar = este período**, crema = el de
    comparación; número arriba de la barra ámbar; días que aún no pasan con «—»; «hoy» marcado bajo el día.
    Al pasar el mouse (o tocar en celular) muestra día, total, pedidos y el valor de la comparación. Leyenda arriba.
  - Dos cuadros lado a lado (uno bajo el otro en celular): «Cómo te pagaron» (Débito, Crédito, Efectivo,
    Transferencia, Pago online) y «Por canal», con barras alineadas y montos alineados a la derecha.
  - «Detalle por día»: tabla Día · Pedidos · Ventas · Ticket · Propinas · vs período anterior (▲/▼ %), con fila Total.
    En celular la tabla se desliza de lado con la columna Día fija (igual que la Tabla de precios) y dice «Desliza →».
- **Platos**:
  - 4 tarjetas: Platos vendidos, El que más vende (nombre + monto), Margen promedio (vs meta), **Para mirar**
    (el plato muy visto y poco pedido, ej. «Wrap falafel · 320 vistas, 9 pedidos»).
  - «Ranking de platos»: tabla # · Plato · Vendidos · Venta · Margen · Vistas en el menú · Se piden.
    Orden con pastillas Venta / Vendidos / Margen (en la dirección). Margen en pastilla: verde ≥68%, crema 60–67%,
    rojo <60%. Celular: se desliza de lado con la columna Plato fija.
  - Nota bajo la tabla: margen con el costo de la receta (Inventario); «Se piden» = de cada 100 que lo miran en el
    menú digital, cuántos lo piden.
- La lista «Ya existe / Nuevo» de cada pestaña ya no ocupa la pantalla: queda como **nota plegable para el equipo**
  al final («Nota para el equipo (no se ve en la app)»). Las pestañas que aún no se diseñan en detalle (Resumen,
  Clientes, Mesas, Menú digital, Tienda online, Loyalty, Finanzas) usan la misma cabecera, pastillas y filtros, y
  al construirlas siguen el patrón de Ventas: 4 tarjetas → gráfico → cuadros → tabla deslizable.

## Recorrido por la app (aprobado por el dueño)
Capturas: `recorrido-paso-{0,1,4,5,9}-{escritorio,celular}.png` (0 = pantalla inicial).
Es una guía **sobre la app real**: oscurece la pantalla, ilumina una parte con borde ámbar y al lado muestra una
tarjeta que la explica. No es un video.
- **Dónde se abre:**
  - Aviso de bienvenida (clientes actuales): botón principal «Hacer el recorrido (2 min)» y secundario
    «Ahora no, ir al inicio».
  - **Cuenta nueva, primera vez:** link en la bienvenida de Inicio, bajo el texto: «🧭 ¿Primera vez? Haz el recorrido
    por la app (2 min) →». También en Inicio › Te ayudamos › «Haz el recorrido por la app».
  - Siempre, desde **tu usuario › Recorrido por la app**.
  - Nunca se abre solo, salvo a través del aviso de bienvenida.
- **Pantalla inicial:** «Conoce tu nueva app en 2 minutos» con Empezar / Ahora no.
- **Pasos** (se saltan los que la persona no puede ver por permisos o por módulos sin activar):
  1. Tu sucursal: cambia toda la app.
  2. Buscar o ir a… (Ctrl K).
  3. Mi carta: manda en todos tus canales.
  4. Punto de venta: lleva a la pantalla e ilumina Todos / Pedidos / Mesas.
  5. Tiempos de entrega: ilumina la franja de arriba del POS.
  6. Clientes: una ficha por cliente.
  7. Reportes y ✨ Sugerencias.
  8. Canales de venta: con ↗ se ve lo que ve el cliente.
  9. Tu usuario: perfil, Soporte y cómo repetir el recorrido.
- **Final:** «¡Listo! Ya conoces lo principal» y el botón Terminar, que vuelve a Inicio.
- **Tarjeta:**
  - Muestra «PASO N DE 9», un título, un texto corto con lo importante en negrita y puntitos de avance.
  - Botones: Atrás, Siguiente / Terminar y una **X** para salir.
  - Teclado: Esc cierra; las flechas avanzan y retroceden.
- **Comportamiento:**
  - Mientras corre el recorrido no se puede tocar la app, para que no se pierda.
  - Si un paso es del menú, en celular se abre solo el menú lateral.
  - La tarjeta va **pegada a lo iluminado**: justo debajo o, si no cabe, justo encima. **Nunca pegada al borde de
    abajo** (al menos 110 px libres en celular y 90 px en computador), para que se lea completa aunque el navegador
    tenga barras abajo. En celular la letra es más grande (15 px).
  - En computador va a la derecha del menú cuando lo iluminado es del menú.
- **Registro en la base:** se guarda por persona si lo terminó o lo cerró (`tourSeenAt`, junto a `seenRedesignAt`)
  solo para medir. Nunca bloquea nada.

## Punto de venta: ajustes de la franja de tiempos
Capturas: `pos-pedidos-{escritorio,celular}.png` y `pos-tiempos-de-entrega-{escritorio,celular}.png`.
- La franja de arriba (Delivery 45 min · Retiro 20 min · Motoristas 15 min) se ve **más sutil** para no competir
  con Todos / Pedidos / Mesas:
  - Nombres en gris claro y minutos en gris (no en negro), un poco más chicos y más bajos (38 px).
  - Se oscurecen al pasar el mouse o al estar abiertos.
- El cuadro que se abre al tocar un tiempo, y el de «Tiempos de entrega» del menú, tienen **X arriba a la derecha
  para cerrar** (además de tocar afuera).
- Se corrigió el botón «Nuevo pedido» en escritorio: se veía chico y descuadrado porque usaba la misma clase que
  los títulos del menú.

## ⚠️ Integraciones: NO se puede romper nada (Toteat y todas las demás)
Revisión completa del código (diciembre 2026). Regla: **el rediseño cambia pantallas y menú, no las integraciones.**
1. **Ninguna ruta `/api/*` se mueve ni cambia de nombre.** Estas URL ya están registradas afuera:
   - Toteat: `/api/ecommerce/toteat/webhook`.
   - SharkPOS: `/api/sharkpos/webhook`.
   - Uber Eats: `/api/ubereats/webhook`.
   - Uber Direct: `/api/ecommerce/uber/webhook`.
   - PedidosYa: `/api/ecommerce/pedidosya/webhook`.
   - Delifast: el worker llama a `/api/pos/delivery-status`.
   - Pagos: Webpay, Flow, MercadoPago y TUU (return, confirm y callback).
   - Suscripción: `/api/billing/*` y `/api/activar/pay/return`.
   - WhatsApp: Twilio y Meta.
   - Resend.
   - Apple Wallet: la URL queda grabada en cada pase.
   - `/api/integrations/driver-tips-summary`.
   - Agente de impresión: `/api/print/*`.
2. **Las direcciones viejas del panel siguen funcionando con redirección** (301/308) a la pantalla nueva, porque
   están escritas en pagos, emails ya enviados y plantillas aprobadas:
   - Suscripción y pagos: `/panel/suscripcion` (+`/exito`, `?status=`), `/panel/mi-restaurante?billing=` y
     `?renew=1`, `/panel/loyalty?loyalty=activated`. Flow y MercadoPago devuelven ahí.
   - Cuenta: `/panel/reset-password`, `/panel/invite`, `/panel/perfil`, `/panel/login`, `/panel/forgot-password`,
     `/panel/verificar-email`.
   - Pedidos: `/panel/ecommerce/pedidos` (email de pedido nuevo), `/panel/ecommerce/centro-pedidos` y
     `/panel/pedir-online/pedidos` (notificaciones push).
   - **`/panel/[shortId]`**: está dentro de una plantilla de WhatsApp aprobada por Meta, así que no se toca.
   - `/api/panel/magic-entry?r=/panel...` y `/api/panel/auto-login`, que van en emails ya enviados.
3. **El POS en `/pos` se mantiene** (o se redirige y se migra con cuidado). Las tablets tienen instalada la app con
   `start_url` y `scope` en `/pos` (`/pos/sw.js`, `public/pos/manifest.json`).
4. **Se mantienen sesión y datos guardados en cada equipo:**
   - Cookies `panel_*` con path `/`, y `/api/panel/login`, que usa el login.
   - `panel_selected_restaurant`.
   - Las claves `pos:*` y `pos_bridge_url`: si se renombran, el local pierde la impresora configurada.
   - La base local `pos_quierocomer` y la cookie `kds_token`.
5. **Toteat: todo sigue igual en el diseño nuevo.**
   - Token y secreto (hoy repetidos en `/panel/configuracion/general` y `/pos/config`) → Configuración ›
     Integraciones › Toteat. **Una sola pantalla con los mismos campos y la misma API.** Incluye la URL del webhook
     para copiar y el mapa de mesas `toteatTableMap`.
   - Mapeo de platos y modificadores (`ToteatMappingPanel`, `ModifierTemplatesTab`) → **Mi carta**, igual que hoy,
     con importar, sincronizar ahora y auto-mapear. Las mismas APIs `/api/admin/toteat/*` y `.../map-toteat`.
   - Reintentos de envío (`/api/cron/ecommerce-pos-retry`), venta en vivo (Inicio) y los pedidos Toteat en el
     tablero del POS **no cambian**.
   - Corregir el texto viejo de `ToteatMappingPanel.tsx`, que muestra `/api/toteat/webhook` (ya no existe).
6. **Las demás también siguen igual:**
   - SharkPOS (boleta y nota de crédito en el detalle del pedido).
   - Uber Eats: sincronizar menú y precio Uber desde Mi carta; auto-aceptar en la configuración de Pedidos.
   - Uber Direct, PedidosYa y Delifast: botones en las tarjetas del POS, seguimiento y saldo de delivery.
   - Medios de pago de la tienda y credenciales de Delifast → Configuración.
   - Las credenciales sensibles siguen **solo** en `/admin/locales`, el superadmin.
7. **Código que hay que actualizar si cambia el prefijo:**
   - `src/middleware.ts`: agregar el prefijo nuevo al redirect de dominios propios.
   - `public/sw-orders.js`: enfoca pestañas que contienen `/panel`.
   - `lib/ecommerce/notifyPosOrder.ts` y `lib/ecommerce/newOrderEmail.ts`: URL escritas a mano.
   - El link «Punto de venta» del menú.
8. **Antes de publicar cada sección migrada**, se prueba que:
   - Entra un pedido Toteat y uno de la tienda.
   - Se envía un pedido a Toteat.
   - Se emite una boleta SharkPOS.
   - Entra un pedido de Uber Eats.
   - Se pide un Uber Direct o PedidosYa.
   - Delifast actualiza el estado del pedido.
   - Se hace un pago Webpay y uno de suscripción, y la vuelta llega a la pantalla correcta.
   - Funcionan el link de un email viejo y el link corto de WhatsApp.
   - Una tablet con el POS instalado sigue abriendo e imprimiendo.

## Usuarios y Mi perfil: diseño aprobado para construir TAL CUAL (pendiente de visto bueno del dueño)
Capturas: `usuarios-{escritorio,celular}.png`, `usuarios-persona-*`, `usuarios-invitar-*`, `mi-perfil-*`.
Se mantiene **todo lo que hace hoy** `usuariosPage.tsx` y `/panel/perfil`, con las mismas APIs
(`/api/panel/team` GET/POST/PUT/DELETE + `action=resend-invite`, `/api/panel/profile`):
- Invitar por correo o creando la contraseña.
- Rol, sucursales, qué ve en el menú y qué abre en el POS.
- Reenviar invitación, último ingreso y cambiar la contraseña de otra persona.
- Eliminar persona y resumen semanal.
- **Sin PIN.**

**Usuarios** (Configuración › Usuarios, `/configuracion/usuarios`):
- **Cabecera:** «Usuarios», con «Tu equipo: quién entra a QuieroComer y qué puede ver. Cada persona entra con su
  propio correo y contraseña». Botón ámbar «+ Invitar persona» («Invitar» en celular).
- **Barra:**
  - Buscador por nombre o correo · Sucursal ▾ · enlace «Ver qué puede hacer cada rol →» (Roles y permisos).
  - Pastillas: Todos · Dueña · Administradores · Cajeros · Garzones · Cocina · Pendientes, con contador.
    Van en la dirección (`?rol=garzon`).
- **Tabla en escritorio:** Persona (avatar con iniciales del color del rol, nombre, «Tú», correo) · Rol (punto de
  color + nombre; etiqueta morada «PERSONALIZADO» si tiene ajustes propios) · Sucursales · Último ingreso · Estado
  (Activo / Invitación pendiente / Suspendido) · ›.
  - Si la invitación está pendiente, en «Último ingreso» aparece «Reenviar invitación».
  - Toda la fila se puede cliquear.
- **Celular:** tarjetas con avatar, nombre, estado (solo si no está activo), rol · sucursales y último ingreso.
- **Consejo abajo:** «¿Alguien se fue del local? Suspende su acceso en vez de eliminarlo: sus ventas y movimientos
  de caja quedan guardados con su nombre».
- **Colores de rol:** Dueña gris oscuro, Administrador morado, Cajero verde, Garzón café ámbar, Cocina azul, Visor gris.
  Avatar con iniciales blancas; las invitaciones pendientes en gris.

**Panel de una persona** (panel lateral igual al de Mi carta, con su propia dirección
`/configuracion/usuarios/3`; «Atrás» lo cierra):
- Nombre y correo.
- **Rol:** tarjetas para elegir, cada una con lo que puede hacer:
  - Administrador: todo, menos Mi suscripción.
  - Cajero: punto de venta, caja, clientes, loyalty y pedidos online.
  - Garzón: solo las mesas.
  - Cocina: solo KDS.
  - Visor: mirar sin cambiar.
  - La dueña: «👑 Es la dueña de la cuenta. Su rol no se puede cambiar» (no se puede suspender ni eliminar).
- **Sucursales donde trabaja** (pastillas): «Solo ve los pedidos, la caja y los datos de estas sucursales».
- **Qué puede ver:** resumen con ✓ de lo que trae el rol y el enlace «Ajustar solo para esta persona».
  - Ese enlace abre dos listas de casillas: **En el menú** y **Dentro del punto de venta** (Todos, Pedidos, Mesas,
    Caja y turnos, Historial, Cocina, Tiempos de entrega, Configuración del POS). Equivale a lo que hoy es el
    VIEWER con secciones.
  - «Volver a lo que trae el rol» deshace los ajustes.
- **Acceso:**
  - Último ingreso.
  - «Enviarle correo para cambiar contraseña» / «Ponerle una nueva».
  - Si está pendiente: «Invitación enviada a … hace 2 días», «Reenviar invitación» y «Copiar link de invitación».
- **Si deja de trabajar contigo:** texto explicativo + «Suspender acceso» (o «Reactivar acceso») y «Eliminar de tu
  equipo» en rojo, con confirmación que sugiere suspender.
- **Pie:** Cancelar · Guardar cambios.

**Invitar persona** (mismo panel, `/configuracion/usuarios/invitar`):
- Pide nombre, correo («Con este correo entra a QuieroComer»), rol (Cajero marcado por defecto) y sucursales.
- **¿Cómo entra?**
  - «Le enviamos una invitación al correo» (recomendado: crea su propia contraseña).
  - «Le creo una contraseña yo» (para quien no revisa su correo): aparece el campo «Al menos 8 caracteres y un número».
- El botón cambia entre «Enviar invitación» y «Crear usuario».

**Roles nuevos vs hoy:** hoy existen OWNER, ADMIN y VIEWER (con secciones). Cajero, Garzón, Cocina y Visor se
construyen como **roles con permisos predefinidos** sobre el mismo sistema de secciones, así que no hay que rehacer
permisos. Lo que no puede usar no aparece en su menú.

**Mi perfil** (`/mi-perfil`, se abre desde tu usuario):
- **Cabecera:** avatar grande, nombre, «Dueña · Todas las sucursales» y «Cambiar foto».
- **Dos columnas en escritorio, una en celular:**
  - **Tus datos:** nombre, correo («Si lo cambias, te mandamos un correo al nuevo para confirmarlo») y WhatsApp.
    Botón Guardar.
  - **Contraseña:** «•••••• Cambiada hace 3 meses» + «Cambiar contraseña».
    - Al tocarlo se abren «Contraseña nueva» y «Repítela», con reglas que se marcan en verde mientras escribe:
      al menos 8 caracteres · un número · las dos coinciden.
    - El botón se activa solo cuando se cumplen todas (mismas reglas que hoy).
  - **Correos que recibes** (dueño y administrador): Resumen semanal, «Cada lunes, cómo le fue a tu local la
    semana anterior» (interruptor, hoy `weeklyEmailEnabled`).
  - **Preferencias:** idioma.
- **Abajo:** «Cerrar sesión» en rojo.
- **Se quitó del borrador anterior:** «Nombre de usuario» (no existe) e «Ingresar con Google» (no hay login con
  Google). PIN fuera.

## Roles y permisos: diseño aprobado para construir (pantalla NUEVA, hoy no existe)
Capturas: `roles-{escritorio,celular}.png`, `roles-buscador-escritorio.png`, `roles-cambios-sin-guardar-celular.png`,
`roles-garzon-activados-celular.png`.
Dirección: `/configuracion/roles-y-permisos/cajero` (+ `?buscar=descuento`, `?ver=activados|delicados`).
Idea tomada de los POS grandes: permisos **Ver / Editar / Eliminar** en cada parte, más **acciones especiales**
para lo delicado (dinero, anulaciones, datos de clientes).

**Pantalla:**
- **Cabecera:** «Roles y permisos», con «Qué puede ver y hacer cada rol. Asignas un rol a cada persona en Usuarios,
  y lo que su rol no permite ni siquiera aparece en su menú». Botón «+ Crear rol».
- **Izquierda, la lista de roles** (en celular, pastillas deslizables): punto de color, nombre, cuántas personas lo
  tienen y cuántos permisos tiene. Roles: Dueña · Administrador · Cajero · Garzón · Cocina · Visor + los creados.
- **Derecha, el rol elegido:**
  - Tarjeta con nombre, descripción, avatares de quienes lo tienen («Daniela tiene este rol») y
    «Asignar a una persona».
  - Menú ⋯ con: Duplicar rol, Cambiar nombre y color, Volver a los permisos sugeridos y Eliminar rol. Solo se puede
    eliminar si nadie lo tiene; si no, explica que primero hay que cambiar de rol a esas personas.
  - **Buscador de permisos** («descuento», «caja», «anular»…). Busca en nombres, explicaciones y sectores, y si no
    encuentra nada lo dice con sugerencias.
  - Pastillas: **Todos** (129) · **Activados** · **Delicados**.
  - **Sectores plegables**: ícono, nombre, contador («16 de 23», «Todo» en verde, «Sin acceso» en gris) y
    «Dar todo / Quitar todo». Vienen abiertos los que tienen algún permiso y cerrados los sin acceso.
  - En cada sector hay una **tabla Ver · Editar · Eliminar**:
    - Casillas ámbar con ✓ blanco; «—» donde esa acción no existe.
    - Algunas columnas tienen nombre propio: «Tomar y editar» / «Anular» en pedidos, «Abrir y cerrar» en caja,
      «Marcar listo» en cocina, «Responder» en reseñas, «Enviar» en notificaciones, «Atender» en llamados, «Pagar»
      en saldo y «Ajustar» en stock.
  - Debajo, **Acciones especiales** con interruptor.
  - Lo delicado lleva la etiqueta roja **DELICADO**.
- **Cambios sin guardar:** barra fija abajo «Cambios sin guardar en Cajero · Afecta a 1 persona con este rol», con
  Descartar y Guardar cambios. En celular los botones van a todo el ancho.
- **Dueña:** todo marcado y bloqueado, con «👑 La dueña tiene todos los permisos siempre».
- **Crear o duplicar rol:** nombre + «Empezar con los permisos de» (pastillas de cada rol o Ninguno). Después se
  ajusta cada permiso.
- **Enlaces:** desde el panel de una persona en Usuarios se puede ir a «Ver permisos del rol →», y sigue existiendo
  «Ajustar solo para esta persona».

**Catálogo de permisos** (base inicial; la lista vive en código y se puede ampliar):
- **Punto de venta**
  - Ver / editar / eliminar: Tablero de pedidos (V · Tomar y editar · Anular), Mesas (V/E), Cocina KDS
    (V · Marcar listo), Historial (V), Tiempos de entrega (V/E), Configuración del POS (V/E).
  - Especiales:
    - Cobrar pedidos · Descuentos de hasta 10%.
    - Delicadas: descuentos sin límite, dar cortesías, anular pedidos ya pagados, cambiar el precio al vender.
    - Reabrir una mesa cerrada · Mover o juntar mesas · Aceptar o rechazar pedidos online · Pedir repartidor ·
      Reimprimir comanda o boleta.
- **Caja y turnos**
  - Caja (V · Abrir y cerrar), Cajas de otras personas (V).
  - Especiales, todas delicadas: ingresos y retiros de efectivo, ver el monto esperado al cerrar (si no lo tiene,
    cierra «a ciegas»), reabrir caja cerrada, reembolsar pagos online (Webpay), emitir notas de crédito (SharkPOS).
- **Mi carta**
  - Productos, Categorías, Modificadores, Ofertas y Multi-carta (V/E/D); Tabla de precios (V/E).
  - Especiales: agotar y reponer (también desde el POS); conectar con Toteat y Uber Eats (delicado).
- **Clientes**
  - Clientes (V/E/D), Recuperación (V/E), Satisfacción y reseñas (V · Responder), Cumpleaños (V/E) *(v56: Cumpleaños pasa a ser el módulo extra «Mensajes de cumpleaños»; su permiso se define cuando se construya)*.
  - Especiales, delicadas: ver correo y teléfono (si no, aparecen ocultos), exportar clientes.
- **Loyalty**
  - Tarjeta y premio (V/E), Miembros (V/E/D), Notificaciones (V · Enviar).
  - Especiales: sumar sellos, canjear premios.
- **Canales de venta:** Tienda online, Menú digital, Pedidos WhatsApp y App (V/E); Cupones y Zonas de delivery
  (V/E/D); Llamados al garzón (V · Atender).
- **Repartidores:** Seguimiento (V), Repartidores (V/E/D), Saldo para delivery (V · Pagar, delicado),
  Reportes motoristas (V).
- **Reportes**
  - Reportes y Sugerencias (V).
  - Especiales: ver montos de venta (delicado; si no, solo cantidades), exportar reportes.
- **Inventario:** Stock (V · Ajustar), Recetas y costos (V/E/D), Compras (V/E/D).
- **Finanzas:** V/E/D, delicado.
- **Configuración:** Datos, Horarios e Impresoras (V/E); Sucursales (V/E/D); Usuarios y Roles (V/E/D, delicados);
  Métodos de pago e Integraciones (V/E, delicados).
- **Mi suscripción:** V/E, delicado. Por defecto solo la dueña.

**Permisos sugeridos por rol** (se pueden cambiar):
- **Toda cuenta nueva trae siempre estos 6 roles ya creados** (Dueña, Administrador, Cajero, Garzón, Cocina y Visor), cada uno con los permisos de abajo. Se crean solos al registrar el restaurante (seed con `isSystem`) y también al migrar las cuentas que ya existen.
- Si el dueño cambia un rol, «Volver a los permisos sugeridos» lo deja otra vez como viene de fábrica.
- Los roles de sistema se pueden editar, pero no borrar (salvo los creados por el dueño). La Dueña no se puede editar.
- **Dueña:** todo, siempre (incluida Mi suscripción).
- **Administrador:** todo menos Mi suscripción.
- **Cajero:**
  - Punto de venta: pedidos (ver, tomar y editar, sin anular), mesas, ver cocina e historial, tiempos y caja.
  - Clientes: ver y editar. Reseñas y cumpleaños: ver.
  - Loyalty: tarjeta, miembros, sellos y canjes.
  - Canales: tienda, WhatsApp y llamados.
  - Seguimiento de repartidores y ver productos.
  - Especiales: cobrar, descuento hasta 10%, mover mesas, aceptar online, pedir repartidor, reimprimir, agotar,
    ingresos y retiros de caja.
- **Garzón:** mesas, ver cocina, llamados al garzón, ver productos, mover mesas, reimprimir comanda y agotar.
- **Cocina:** cocina (ver y marcar listo) y agotar.
- **Visor:** ver todo, sin editar ni acciones especiales.

**En el código real:**
- Hoy hay OWNER / ADMIN / VIEWER con secciones (`VIEWER_SECTION_OPTIONS` y `POS_SECTION_OPTIONS` en
  `usuariosPage.tsx`).
- Se crea una tabla de roles por restaurante (nombre, color, descripción, `isSystem`, lista de claves de permiso
  como `pos.tab.d` o `caja.mov`). Cada usuario apunta a un rol, con ajustes propios opcionales.
- Las secciones viejas del VIEWER se migran a claves `.v`.
- **Los permisos se revisan también en las APIs**, no solo escondiendo botones. Las acciones delicadas quedan
  registradas: quién, cuándo y sobre qué pedido o caja.

## Mi suscripción (prototipo v47, aprobada con ajustes del dueño)

Dirección: `/mi-suscripcion`, con pestañas `?pestana=pagos|facturacion` y regreso del pago `?pago=ok|pendiente|error|automatico`. Solo la dueña la ve (permiso `sus.*`).
Capturas: `docs/diseno/capturas/mi-suscripcion-*`.

**Se basa en el catálogo por módulos** (`src/lib/pricing.ts`). Precios netos más IVA 19%:
- Punto de venta: Sin POS $0 · Inicial $19.900 · Evolución $39.900 (recomendado) · Expande $49.900.
- Tienda online: Sin tienda $0 · Pequeño $19.900 (100 pedidos) · Para crecer $49.900 (500, recomendado) · Alto volumen $89.900 (ilimitado).
- Módulos: Menú digital (carta QR) $25.900 · Pedidos WhatsApp $3.100 · Loyalty $15.900 · Apps de delivery $6.900 · Repartidores $9.900 · Mesas $3.900 · Recuperación de clientes $9.900 · Boletas electrónicas $5.990.

**Estructura de la pantalla:**
1. **Aviso de regreso del pago**, arriba y cerrable:
   - ok: verde, «¡Pago recibido! Tu plan quedó activo» y a qué correo llegó la boleta.
   - pendiente: ámbar, «Tu pago está en revisión… No pagues de nuevo».
   - error: rojo, «No te cobramos nada», con «Intentar de nuevo».
2. **Tarjeta de estado.** Pastilla, frase clara, forma de pago y, a la derecha, «Pagas al mes» con IVA incluido.
   - **⚠️ Nunca se habla de tarjetas** (nada de «Cambiar tarjeta», «Agregar tarjeta» ni «Visa ••••»). El dueño lo pidió: QuieroComer no pide tarjetas, **todo se paga con Flow**. Siempre se muestra «🔒 Pagos 100% seguros con Flow · nosotros nunca vemos tus datos de pago».
   - **Forma de pago, con dos casos:**
     - Pago automático activado: pastilla verde «✓ Pago automático activado», «Se cobra solo cada mes con Flow» y el enlace «Desactivar». Desactivar abre una confirmación: «Desde el próximo mes te enviaremos el link para pagar con Flow; si no pagas a tiempo, tus canales se pausan después de 7 días».
     - Pago manual: pastilla gris «Pago manual», «Cada mes te enviamos el link para pagar con Flow» y el botón **«Activar pago automático»**. Abre un modal con tres pasos numerados: «Te llevamos a Flow», «Ahí eliges cómo pagar; Flow guarda tu medio de pago de forma segura, nosotros nunca vemos tus datos» y «Vuelves aquí con todo listo; te avisamos por correo antes de cada cobro». Tiene el sello verde «Pago 100% seguro con Flow» y los botones «Ahora no» y «Continuar a Flow». Al volver se muestra el aviso verde «Pago automático activado» (`?pago=automatico`).
   - **Cinco estados:**
   - Activa: próximo cobro. Si es manual, aparece el botón «Activar pago automático».
   - En prueba · quedan N días: cuándo termina y cuánto se cobrará después. Botones «Pagar ahora» y, si es manual, «Activar pago automático».
   - Pago pendiente: borde ámbar, «El cobro automático no pasó» o «Tu pago está pendiente», y los días que quedan antes de pausar los canales (gracia de 7 días, `GRACE_DAYS`). Botones «Pagar ahora» y, si es manual, «Activar pago automático».
   - Vencida: borde rojo, qué canales están fuera de línea y «tus datos están guardados». Botón «Renovar ahora».
   - Cancelada: hasta cuándo sigue el acceso. Botón «Reactivar suscripción».
3. **Pestañas:**
   - **Tu plan.**
     - Barra de uso «Pedidos de la tienda este mes: 312 de 500».
     - Opciones de POS y de tienda como tarjetas de selección (dos columnas; una en celular).
     - Módulos con interruptor, precio y «Ver detalle».
     - Bajo los planes de POS y de tienda, el enlace «Ver y comparar los planes de … →».
   - **Detalle de planes** (panel lateral, igual para POS y tienda; contenido sacado de `pricing.ts`):
     - Arriba, un selector con los 3 planes; muestra «Tu plan» o «Recomendado» bajo el nombre.
     - Precio grande con «/mes + IVA · $X con IVA», una frase de para quién es y «Qué incluye» con checks verdes. «Todo lo del plan anterior» lleva un check ámbar.
       - POS. Inicial: para partir vendiendo ordenado, con una caja. Evolución: controlar costos, inventario y gastos. Expande: cadenas o locales grandes, con cocina en pantalla.
       - Tienda. Pequeño: empezar sin pagar comisión. Para crecer: ya vende online todos los días. Alto volumen: sin pensar en límites.
     - «Compara los planes»: tabla con una fila por característica y una columna por plan (✓ verde, — gris, o el valor, como 100 / 500 / Sin límite). La columna del plan mirado se resalta en crema.
     - Abajo: «Si subes, pagas solo la diferencia de los días que quedan del mes». Botones «Cerrar» y «Elegir {plan}» (o «Es tu plan actual», desactivado). Al elegir, el plan cambia en el resumen y falta confirmar el pago.
   - **Detalle de módulo** (mismo panel): ícono y nombre, precio con y sin IVA, pastilla «En tu plan» si ya lo tiene, frase de qué hace, «Qué incluye», dónde se encuentra en el menú y «Puedes quitarlo cuando quieras: se deja de cobrar desde el próximo mes». Botón «Agregar a mi plan» o «Quitar de mi plan».
     - «¿Necesitas algo distinto? Escríbenos».
     - «Cancelar suscripción» discreta, al final.
   - **Pagos y boletas.** Tabla en escritorio (fecha, detalle, método —«Flow», «Flow · automático» o «Transferencia»—, monto, estado, PDF). En celular, una lista con el monto, la pastilla y el botón de descarga. Abajo: «Las boletas también llegan a tu correo».
   - **Datos de facturación.** RUT, razón social, giro, dirección, ciudad y correo para boletas. «Sin RUT emitimos boleta; con RUT y razón social, factura».
4. **Resumen fijo a la derecha** (en celular, arriba). Muestra cada línea, el subtotal neto, el IVA y el total al mes. Si se cambia algo, se resalta en ámbar:
   - Si sube: «Hoy pagas $X: la diferencia por los N días que quedan de este mes». Botón «Pagar $X y activar» (Flow, prorrateo en base 30 días; si es menos de $350, se aplica sin cobrar).
   - Si baja: «El cambio se aplica desde tu próximo cobro. Hoy no pagas nada». Botón «Guardar cambios».
   - Siempre: «Descartar».
5. **Cancelar** abre un modal real. Dice hasta cuándo sigue el acceso, qué se pausa y que los datos quedan guardados. Pide un motivo opcional en pastillas y tiene los botones «Volver» y «Sí, cancelar».

**Hallazgos en el código actual (arreglar al migrar):**
- Hay **dos sistemas de cobro** conviviendo: el catálogo por módulos (`pricing.ts`) y los planes legacy FREE/GOLD/PREMIUM (`plans-central.ts`). La pantalla nueva usa solo el catálogo. Los locales con plan legacy deben migrarse o mostrarse como «Plan anterior» con su equivalencia.
- **Loyalty tiene dos precios:** $29.900 en el sistema legacy y $15.900 en el catálogo. Hay que decidir uno.
- **Botones falsos hoy:** activar pago automático, cambiar método de pago y cancelar no hacen nada. En la app nueva tienen que funcionar o no mostrarse.
- **Retornos ignorados:** `?upgraded=ok` y `?status=` no muestran nada. `/exito?plan=` es legacy y no muestra el monto. Todo se reemplaza por `?pago=ok|pendiente|error` en `/mi-suscripcion`.
- **Redirecciones obligatorias:** `/panel/suscripcion` (con `?status=` y `?upgraded=ok`, traducidos a `?pago=`) y `/exito` deben llevar a `/mi-suscripcion`. Las URL de retorno de Flow (`urlReturn`/`urlConfirmation` en `/api/*`) **no se tocan**.
- Los avisos de prueba y vencimiento viven hoy en `layout.tsx`. `GRACE_DAYS` = 7 existe pero no se muestra: la tarjeta de estado nueva lo muestra («Tienes N días para pagar»).

## Caja y turnos (prototipo v49, simplificada a pedido del dueño)

> **Ajuste del dueño (v49):** «se ve con mucha información, marea» y «los estados de arriba parecen botones, sobre todo en celular». Cambios:
> - **Pasos = indicador de progreso, no botones.**
>   - Una barra fina de 4 segmentos: verde lo hecho, ámbar el paso actual, gris lo que falta.
>   - Debajo, en escritorio, los nombres en texto plano («✓ Abrir turno»…).
>   - En celular, solo «PASO 3 DE 4 · Cerrar caja» y la barra.
>   - Sin cajas, bordes ni fondos, para que no parezcan tocables.
> - **Caja abierta, solo lo esencial:**
>   - Una tarjeta con «● Caja abierta · desde las 11:02 · Daniela», «Vendido $1.085.700» en grande y «38 cuentas · $61.200 en propinas».
>   - «Cómo te pagaron», «Por canal» e «Imprimir parcial» quedan dentro de «Ver detalle de ventas» (plegado).
>   - Se quitaron las tarjetas de KPI (ticket promedio), la franja de turno (el turno solo se muestra cuando no hay caja abierta) y la tarjeta de movimientos de efectivo.
>   - Aviso de cuentas abiertas en una línea: «Cóbralas antes de cerrar para que entren a esta caja».
> - **Cerrar caja, más limpio:**
>   - Un solo número «Debería haber en efectivo $437.300»; el desglose (partió con, ventas en efectivo, retiros) va en «¿De dónde sale?», plegado.
>   - El monto contado en grande.
>   - Dos enlaces chicos: «Contar por billete» y «Retiro o ingreso de plata» (abre el modal de movimiento).
>   - El resultado en vivo (cuadra, faltan o sobran).
>   - «Agregar una nota» plegado, el botón «Cerrar caja» y debajo «☑ Imprimir el cierre».
> - Lo de abajo describe la versión v48 completa; donde choque con este ajuste, **manda este ajuste**.


Dirección: `/punto-de-venta/caja-y-turnos`, con `?vista=historial` y `&solo=diferencias`.
Capturas: `docs/diseno/capturas/caja-*`.
Base en el código actual: `src/app/pos/components/panels/PosCajaPanel.tsx`, `TurnoBar.tsx`, `CajaStepper.tsx`, `PosCajaHistorial.tsx`, `src/app/pos/caja/page.tsx`, la API `/api/pos/cash*` y los modelos `PosShift`/`PosCashSession`, donde el servidor manda.
**Se mantiene el flujo actual**: abrir turno → (abrir caja → cerrar caja)* → cerrar turno.

**Estructura:**
- Título «Caja y turnos» con volver a los pedidos. Pestañas «Caja de hoy» e «Historial de cierres».
- Debajo, la barra de 4 pasos: Abrir turno, Abrir caja, Cerrar caja, Cerrar turno. Los pasos hechos llevan ✓ verde; el actual, borde y número ámbar.
- Con «Todas las sucursales» aparece «Elige una sucursal en el menú para ver su caja».
- La franja «Falta abrir la caja» del POS **no** se muestra dentro de esta página, porque sería redundante.

**Los 4 momentos:**
1. **Sin turno.** Tarjeta crema con ícono ámbar: «Abre el turno para empezar — El turno es tu día de trabajo. Dentro puede haber una o varias cajas, por ejemplo una en la mañana y otra en la tarde». Botón «Abrir turno». Abajo, «Último turno»: fecha, horario, cajas, quién cerró, total y pastilla de diferencia, con el enlace «Ver historial de cierres →».
2. **Turno sin caja.** Franja «● Turno abierto · Desde las 10:58 · lo abrió Daniela» con «Cerrar turno» (sin caja abierta se puede cerrar). Tarjeta «Abrir caja»:
   - «Cuenta el efectivo con que partes (el sencillo para dar vuelto)».
   - Monto grande en mono con $.
   - Atajos «Lo mismo que ayer · $50.000» y «Parto sin efectivo».
   - Botón «Abrir caja».
3. **Caja abierta.** Dos columnas; en celular, una sola, con el botón «Contar el efectivo y cerrar caja ↓» que baja al cierre.
   - **Izquierda:**
     - Cabecera «Caja abierta · desde las 11:02 · Daniela · partió con $50.000» con «Imprimir parcial».
     - KPIs: Ventas (N cuentas cobradas), Ticket promedio y Propinas («aparte de las ventas»).
     - Aviso ámbar «3 cuentas siguen abiertas: Mesa 4, Mesa 7 y Retiro #212. Cóbralas antes de cerrar para que entren a esta caja», con «Ver».
     - «Cómo te pagaron»: método, cantidad de pagos y monto, total y «+ propinas».
     - «Por canal»: Mesa y venta rápida, Tienda online, Uber/PedidosYa, Toteat y WhatsApp, con la nota «Lo pagado online, en Uber, PedidosYa y Toteat entra solo a esta caja» (hoy lo hace el cierre al barrer los prepagados).
     - **Movimientos de efectivo (NUEVO)**: retiros e ingresos con motivo, hora y persona. Botón «Registrar» que abre un modal (Retiro/Ingreso, monto, motivo). Entran al arqueo.
   - **Derecha, «Cerrar caja»** (fija, con borde ámbar):
     - Arqueo: Partió con + Ventas en efectivo ± Movimientos = **Debería haber**.
     - «¿Cuánto efectivo hay en la caja?», en grande.
     - «Contar por billete y moneda» (NUEVO): $20.000 a $10 × cantidad, y suma sola.
     - Resultado en vivo: verde «✓ Cuadra perfecto», rojo «Faltan $X» o crema con texto ámbar oscuro «Sobran $X».
     - Nota opcional (el mismo ejemplo de hoy), «Imprimir el cierre» marcado y el botón «Cerrar caja».
     - Debajo: «Si no cuentas el efectivo, se cierra con lo que debería haber» (es lo que hace hoy el código).
   - **Arqueo ciego (plan Expande):** se oculta «Debería haber» y se muestra «🙈 Arqueo ciego: cuenta el efectivo sin ver cuánto debería haber. Al cerrar te mostramos si cuadró». Con el primer «Cerrar caja» se revela la diferencia; con el segundo se confirma. Se activa en Configuración del POS.
   - **Al cerrar con cuentas abiertas** (y con los pedidos sin entregar si está activo «Avisar pedidos abiertos al cerrar caja»), aparece un modal: «Hay 3 cuentas abiertas. Si cierras ahora, no entran a esta caja y quedan para la siguiente», con la lista y los botones «Cerrar igual» o «Ir a cobrarlas».
4. **Caja cerrada, falta el turno.** Tarjeta verde «✓ Caja cerrada · falta cerrar el turno», con quién, la hora, las ventas y la pastilla «Cuadró», «Faltó» o «Sobró». Debajo: «Si el local sigue atendiendo (por ejemplo, cambio de cajero), abre otra caja. Si terminaste el día, cierra el turno: subimos todo a la nube y queda el resumen del día». Botones «Cerrar turno», «Abrir otra caja» y «Reimprimir cierre».
   - **Cerrar turno** abre una confirmación: «Subimos a la nube todo lo del día antes de cerrar. Si algo no alcanza a subir, el turno no se cierra y te avisamos» (es la barrera `flushAndVerify` de hoy). Muestra un resumen con cajas, ventas y diferencia. El aviso final es el mismo de hoy: «Turno cerrado · N cajas · $X · todo sincronizado ✓».

**Historial de cierres:**
- Barra con período (igual que Reportes), «Solo con diferencias» y Exportar.
- KPIs: vendido en el período, cajas que cuadraron (4 de 6) y diferencia total (faltó/sobró).
- **Un turno por fila**, plegable: fecha, horario, N cajas, quién, total y pastilla (En curso / Cuadró / Faltó $X / Sobró $X).
- Al abrir un turno se ven **sus cajas**: horario, persona, con cuánto partió, pastilla, cuadros (Ventas, Cuentas, Propinas, Efectivo contado), la nota 📝 si la hay y los botones «Reimprimir», «Ver detalle por pago» y «Eliminar» (discreto, con confirmación «Se borra del historial y de los reportes… No se puede deshacer»; solo con permiso).
- Hoy el historial es una lista plana de cajas; la nueva **agrupa por turno**.

**Permisos:** «Caja» (ver, abrir y cerrar) y «Cajas de otras personas» (ver los turnos de los demás), de Roles y permisos.

**Hallazgos (para la migración):**
- **El arqueo ciego se vende en el plan Expande (`pricing.ts`), pero no existe en el código.** Hay que construirlo o sacarlo del plan.
- No existen los movimientos de efectivo (retiros e ingresos) ni el conteo por billete. Son nuevos: necesitan un modelo (p. ej. `PosCashMovement`) y sumarse al `expectedAmounts` del cierre.
- No romper: la API `/api/pos/cash*`, el ticket de cierre por el agente de impresión (`printCashClose` en `localhost:7777`, con su mensaje «El cierre se guardó. No se pudo imprimir…»), el barrido de los prepagados web/Uber/Toteat al cerrar, el aviso `alertOpenOrdersOnClose` ni la barrera de sincronización al cerrar el turno.
- La ruta actual `/pos/caja` (PWA) se mantiene o redirige a la nueva dirección.

## Integraciones y Toteat (prototipo v50)

Direcciones: `/configuracion/integraciones` y `/configuracion/integraciones/toteat`, con
`?pestana=conexion|productos|mesas|registro` y, en Registro, `&solo=errores`.
Capturas: `docs/diseno/capturas/integraciones-*` y `toteat-*`.

**Hoy Toteat está repartida en 4 lugares:**
- Webhook y token en `/panel/configuracion/general` (`CentroPedidosConfig`).
- Otra copia en el POS (`PosConfigToteatPanel`: webhook, token, mesas, productos sin código).
- Credenciales y mapeo en el panel antiguo (`ToteatMappingPanel`, que pide plan Premium legacy).
- Credenciales de envío en el superadmin (`/admin/locales`).

La pantalla nueva junta **lo que ve y ajusta el local** en un solo lugar, con **las mismas APIs**.

**Integraciones (lista):**
- Tarjetas agrupadas: Punto de venta externo (Toteat), Pagos online (Webpay, Flow, Mercado Pago), Delivery (Uber Eats, Uber Direct, PedidosYa, Delifast), Boletas y facturas (SharkPOS) y Banco (Fintoc).
- Cada tarjeta lleva logo, nombre, para qué sirve y la pastilla «Conectado» o «Sin conectar».
- Solo Toteat abre su pantalla (con flecha). Las demás muestran «Esta conexión la deja lista el equipo de QuieroComer». Abajo: «¿Quieres conectar una? Escríbenos».

**Toteat:**
- Encabezado: «‹ Integraciones», logo, título con pastilla (Conectado / 2 cosas por revisar / Sin conectar) y la frase «Tu caja Toteat y QuieroComer conversan solas: los pedidos pasan en ambos sentidos».
- Pestañas: **Resumen**, **Conexión**, **Productos** (con globo ámbar si faltan códigos), **Mesas** y **Registro**.

1. **Resumen.**
   - Problemas arriba, solo si existen, en tarjetas ámbar:
     - «4 productos no tienen código Toteat. Si un cliente los pide online, el pedido no puede llegar a Toteat», con el botón «Conectarlos», que lleva a Productos.
     - «2 pedidos no llegaron a Toteat. La caja de Toteat estaba cerrada. Se reintentan solos», con el botón «Reintentar ahora».
   - Los 3 flujos, cada uno con su punto verde o ámbar y la última actividad:
     - Pedidos de Toteat → tu tablero.
     - Pedidos online → Toteat.
     - Ventas de Toteat → Inicio y Reportes, con el botón «Actualizar» (`/api/admin/toteat/sync-now`).
   - «Cómo trabajas con Toteat», con 3 interruptores:
     - «Ver todos los pedidos de Toteat en el tablero» (`posMode`).
     - «Enviar a Toteat los pedidos que tomas aquí» (`posSendToToteat`, modo híbrido).
     - «Reintentar solo si un envío falla» (reintento automático, `/api/cron/ecommerce-pos-retry`).
2. **Conexión.**
   - **Recibir pedidos de Toteat:**
     - «En Toteat, en la configuración del Post Hook de pedidos, pega esta dirección y agrega el encabezado con tu token».
     - Dirección `/api/ecommerce/toteat/webhook`, encabezado `x-webhook-token` y token del local (oculto, con «Ver»), cada uno con «Copiar».
     - Plegado: la dirección con el token incluido, por si Toteat no deja agregar encabezados (`?token=`).
     - «Probar conexión» muestra «✓ ¡Funciona! Llegó un pedido de prueba. Míralo en el tablero» (el mismo texto de hoy).
     - «Generar un token nuevo» es discreto y pide confirmar: «El token actual deja de funcionar al tiro. Tendrás que pegar el nuevo en Toteat».
   - **Enviar pedidos a Toteat:** Restaurant ID (xir), Local ID (xil), User ID (xiu) y API Token, de solo lectura y enmascarados; «✓ Claves guardadas y funcionando» y «Cambiar claves», que abre un modal: «Probamos las claves antes de guardarlas; si no funcionan, se mantienen las de ahora».
3. **Productos.**
   - Barras de avance: «Productos conectados con Toteat 86 de 90» y «Modificadores con precio 14 de 14».
   - Botones «Conectar por nombre» (auto-mapear), «Traer la carta de Toteat» (import-preview/apply) y «Ver en Mi carta».
   - Lista «Sin código Toteat»: cada producto con su categoría. Si hay coincidencia, muestra en verde «¿Es «Bowl Teriyaki» HV0230?» con «Sí, conectar» y «Otro»; si no, «Elegir producto».
   - Nota: «Los productos sin código no se pueden enviar a Toteat. Los modificadores con precio sin código llegan sin su detalle».
   - El mapeo completo de toda la carta sigue en **Mi carta**, como ya estaba decidido.
4. **Mesas.**
   - «Nombres de las mesas. Toteat manda cada mesa con un número; aquí le pones el nombre que usas en tu local».
   - Una tabla editable (Número en Toteat | Nombre en tu tablero | quitar), con «+ Agregar mesa» y Guardar.
   - Reemplaza el cuadro de texto «ID = Nombre» de hoy; se guarda igual en `toteatTableMap`.
5. **Registro (NUEVO para el local).**
   - Muestra cada pedido que entra («↓ Recibido») o sale («↑ Enviado») con hora, detalle y la pastilla Ok / Error / Rechazado (token inválido).
   - Filtros: «Hoy» y «Solo errores».
   - Usa `PosWebhookLog`, que ya existe y hoy solo lo ve el superadmin.

**Sin conectar.** «Conéctalo en 3 pasos»:
1. «Pide tus claves a Toteat», con el enlace «Te ayudamos a pedirlas →», que arma el correo a clientes@toteat.com como hoy.
2. «Pégalas aquí»: los 4 campos.
3. «Copia la dirección en Toteat».

Botón «Guardar y conectar»; después lleva a la pestaña Conexión.

**No romper (repite lo de la sección de integraciones):**
- `/api/ecommerce/toteat/webhook` (GET de salud y POST), el token por encabezado o por `?token=`, las credenciales de `pos.toteat`, `toteatTableMap`, `posMode` y `posSendToToteat`.
- Los crons `toteat-sync` y `ecommerce-pos-retry`, las APIs `/api/admin/toteat/*`, `map-toteat`, `auto-map-toteat` y `toteat-missing-codes`, y el corte de la integración desde el superadmin.

**Hallazgos:**
- `ToteatMappingPanel` dice «Esta integración requiere plan Premium» (plan legacy). Con el catálogo nuevo, la «Integración con Toteat» viene incluida en **todos** los planes de tienda online. **Hay que alinear eso.**
- El webhook y el token están duplicados entre Configuración general y la configuración del POS. Quedan en un solo lugar.
- El texto viejo `/api/toteat/webhook` de `ToteatMappingPanel` hay que corregirlo (ya anotado).

## Reportes: pestañas restantes (prototipo v51)

Mismas reglas que Ventas y Platos: título, frase, pestañas, barra de período / comparar / canal / exportar (en la dirección) y nota plegable para el equipo.
**Regla del dueño:** poca información por pantalla. Cada pestaña lleva 3 o 4 números, **un** gráfico principal y, como mucho, una tabla o dos cuadros.
Capturas: `docs/diseno/capturas/reportes-{resumen,clientes,mesas,menu-digital,tienda-online,loyalty,finanzas}-*`.

- **Resumen** (`/reportes`):
  - Arriba, «Vendiste esta semana $845.200» en grande con ▲ vs la semana pasada, pedidos, ticket promedio, «faltan 3 días» y el enlace «Ver ventas →».
  - Debajo, **una tarjeta por pestaña** (3 columnas; 2 en celular), con su dato principal y «Ver →»:
    - Platos: el más vendido.
    - Clientes: nuevos y % que vuelve.
    - Delivery: minutos promedio (en rojo si está más lento).
    - Mesas: mesas y gasto por persona.
    - Menú digital: escaneos y % que pide.
    - Tienda online: % que compra.
    - Loyalty: miembros y «gastan 28% más».
    - Finanzas: lo que te queda.
  - Solo aparecen las tarjetas de los módulos activos.
- **Clientes:**
  - KPIs: clientes que compraron, nuevos (% del total), % que vuelve y en riesgo (no vienen hace 30 días).
  - Dos cuadros:
    - «De dónde llegan los nuevos»: barras por tienda, menú digital, punto de venta, WhatsApp y loyalty.
    - «Cómo están tus clientes»: Activos, En riesgo y Perdidos, con cantidad y definición, más «Ver la lista de clientes →».
  - Tabla «Los que más compran»: cliente, pedidos, gastado, última vez y por dónde.
- **Mesas:**
  - KPIs: venta en mesa, mesas atendidas, gasto por persona (con comensales) y duración promedio.
  - Barras «Mesas ocupadas por hora», de 12 a 23 h, con la frase «Lo más lleno: 13 a 14 h y 20 a 22 h».
  - Tabla «Garzones»: mesas, venta, por persona y % de propina.
- **Menú digital:**
  - KPIs: escaneos del QR, pidieron en la mesa (% de los que escanearon) y llamadas al garzón.
  - Embudo «De la visita al pedido»: Escanearon, Miraron un plato y Pidieron en la mesa, con el % que pasa al paso siguiente.
  - Cuadros «Lo más mirado» (vistas) y «Lo que buscan y no encuentran», con pastillas («sin gluten» 38…) y la frase «Ideas para agregar a la carta o a los filtros».
- **Tienda online:**
  - KPIs: visitas, pedidos (% de las visitas) y carritos abandonados (con el monto sin comprar).
  - Embudo «Cómo compran»: Entraron, Miraron un plato, Agregaron al carrito, Llegaron a pagar y Compraron, con la frase «Donde más se pierden: del plato al carrito».
  - Cuadros:
    - «Carritos abandonados»: recibieron el correo de recuperación, volvieron y compraron, y «Ver recuperación →».
    - «Para revisar»: búsquedas sin resultado, cupones que fallaron y satisfacción.
- **Loyalty:**
  - KPIs: miembros (+N esta semana), sellos dados y premios canjeados.
  - Cuadro «¿Vale la pena?»: dos barras, miembro y no miembro, con el gasto al mes y la frase «Tus miembros gastan 28% más y vuelven 2,3 veces al mes».
  - Barras «Premios más canjeados».
- **Finanzas e inventario:**
  - KPIs: vendiste, ingredientes (food cost con meta) y te queda (% de lo vendido).
  - Gráfico «De lo que vendiste, ¿cuánto te queda?»: barras en cascada con Vendiste, −Ingredientes, −Gastos del local, −Comisiones (apps y tarjetas) y = Te queda (verde).
  - Cuadros:
    - «Tarjetas: lo vendido vs lo depositado»: diferencia en rojo y «Revisar en Conciliación →».
    - «Compras vs ventas»: compraste a proveedores, usaste en recetas y quedó en bodega.
- Los números del prototipo cuadran entre pestañas (ventas de la semana $845.200, 178 pedidos; la sugerencia de Transbank usa las mismas cifras que Finanzas).
- **Gráficos:** una sola escala, ámbar para la magnitud, gris para la comparación, verde solo para «te queda» o lo bueno, y rojo solo para pérdidas o atrasos.

## Mi carta: Modificadores, Ofertas, Multi-carta y Horarios especiales (prototipo v53, ajustado por el dueño)

**Ajuste v53 (pedido del dueño):**
- Todos los editores (modificador, oferta, horario especial) usan **el mismo panel lateral que el editor de producto** (aprobado): secciones separadas por línea, títulos en negrita, mismos campos, interruptores de «Dónde se ve», botones «+ Agregar…» grises, «Duplicar» y «Eliminar…» (en rojo) al final y «Cancelar / Guardar» fijos abajo. Nada de modales centrados ni pastillas con ✕.
- **Ofertas: se sacan las «Sugeridas»** (filtro, tarjetas y botones). Quedan solo Todas, Activas y Pausadas. La idea de sugerir ofertas con datos queda anotada para más adelante.
- **Horarios especiales: se rediseña.** Se quita la etiqueta ámbar grande (−20%, a $5.900, −$1.000): se veía fea y tenía el mismo color que el botón «Nuevo horario». Ahora el descuento se lee como frase en gris oscuro con el número en negrita.
- Cada editor tiene su propia dirección (sirve Atrás y se puede compartir el enlace).

Direcciones:
- `/mi-carta/modificadores?buscar=`, `/mi-carta/modificadores/2`, `/mi-carta/modificadores/nuevo`
- `/mi-carta/ofertas?ver=activas|pausadas`, `/mi-carta/ofertas/1`, `/mi-carta/ofertas/nueva`
- `/mi-carta/multi-carta`
- `/mi-carta/horarios-especiales`, `/mi-carta/horarios-especiales/1`, `/mi-carta/horarios-especiales/nuevo`

Capturas (escritorio y celular): `docs/diseno/capturas/mi-carta-{modificadores,modificador-editar,modificador-nuevo,ofertas,oferta-editar,oferta-nueva,oferta-nueva-grafica,multi-carta,horarios-especiales,horario-especial-editar,horario-especial-precio-fijo}-*`.
Base en el código: `ModifierTemplatesTab.tsx` (+ `/panel/ecommerce/acompanamientos`), `promocionesPage` (AdminPromos), `MenuGroupsManager.tsx` y `HappyHoursTab.tsx`.

**Modificadores:**
- Cabecera con «Traer de Toteat» (importa opciones desde Toteat, como hoy) y «+ Nuevo».
- Buscador de modificadores y opciones, guardado en la dirección.
- Tarjetas en grilla: nombre, pastilla Obligatorio (crema con texto ámbar oscuro) u Opcional (gris), «Elige 1» o «Hasta N» y la cantidad de opciones.
- Las opciones van como pastillas con su precio (+$2.000); las agotadas, tachadas con «· agotado».
- Abajo de cada tarjeta: «En N platos» y, si falta, «Sin código Toteat» en ámbar.
- **Panel de edición** (mismo diseño que el producto):
  1. **Nombre** y **Lo que ve el cliente**, con la ayuda «Aparece en la carta, arriba de las opciones».
  2. **¿Cuántas puede elegir?**: selector segmentado Obligatorio / Opcional (gris con la opción elegida en blanco, no parece botón de acción), mínimo y máximo, y una frase que lo explica: «Tiene que elegir 1» o «Puede elegir hasta 2, o ninguna».
  3. **Opciones** con encabezado de columnas (Nombre · Precio extra · Hay): arrastrar, nombre, precio con «+$» dentro del campo e interruptor de disponible. Debajo, «+ Agregar opción» y la ayuda «Si se acaba una opción, apágala: no se borra y vuelves a prenderla cuando llegue».
  4. **Así lo ve el cliente**: vista previa en vivo con el título, «Opcional · hasta 2» u «Obligatorio · elige 1», círculos (elige 1) o casillas (elige varias), el precio extra y las agotadas tachadas con «Agotado».
  5. **Platos que lo usan** (con cantidad): una fila por plato con «Quitar», más «+ Agregar platos o una categoría».
  6. **Toteat**: cuadro verde «✓ Todas las opciones con precio tienen su código de Toteat» o aviso crema «"Tahini" (+$500) no tiene código de Toteat. Llega a Toteat sin el detalle. Asignar código →».
  7. «Duplicar» y «Eliminar modificador» (con confirmación). Abajo, Cancelar y Guardar («Crear modificador» si es nuevo).

**Ofertas:**
- Pastillas Todas, Activas y Pausadas, con su cantidad (en la dirección). **Sin Sugeridas.**
- Tarjetas (toda la tarjeta abre el editor):
  - Miniatura con las fotos de los platos del combo (dos mitades si son dos platos) o un cuadro crema con ícono si es gráfica propia.
  - Nombre, platos que incluye («Bowl Raíz + Kombucha», «2 Kombuchas»), precio de oferta en grande, precio normal tachado y el % de ahorro en verde.
  - Pie: días y horario («Jue · 16 a 19 h», «Todos los días») y canales (Menú digital · Tienda · POS).
  - **Interruptor para pausar o activar** en la misma tarjeta, en vez de los botones Editar y Pausar. La pausada se ve atenuada.
- **Panel de edición o nueva oferta** (mismo diseño que el producto):
  1. Solo si es nueva, **¿Qué tipo de oferta?** con dos tarjetas: «Combo o precio especial» o «Con tu propia gráfica» (flyer JPG/PNG/WebP, como hoy). Al cambiar, el panel muestra los campos de ese tipo.
  2. **Nombre** y **Descripción** (opcional, lo que ve el cliente bajo el nombre).
  3. Combo: **Platos de la oferta** (foto, nombre, precio y «Quitar», más «+ Agregar plato») y **Precio**: precio normal (suma de los platos, gris y sin editar), precio de oferta, «El cliente ahorra $1.500 −12%» y la ayuda «El precio normal es la suma de los platos. Se actualiza solo si cambias sus precios».
     Gráfica: zona para subir la imagen («JPG, PNG o WebP · hasta 5 MB · ideal 1080 × 1080»; si ya existe, muestra el archivo con «Cambiar») y «Al tocarla, lleva a» (una categoría o un producto).
  4. **¿Cuándo?**: días (Lun…Dom; «Si no eliges días, se ve todos los días») y desde/hasta opcionales («Todo el día»).
  5. **Dónde se ve**: interruptores por canal, igual que en el producto (Menú digital, Tienda, WhatsApp, POS).
  6. **Así se ve en tu menú**: vista previa con la etiqueta «OFERTA», el nombre, la descripción y los precios.
  7. «Duplicar» y «Eliminar oferta» (con confirmación, que sugiere pausarla si es solo por un tiempo). Abajo, Cancelar y Guardar o «Crear oferta».

**Multi-carta:**
- «Un solo QR, varias cartas. Al escanear, el cliente elige cuál ver».
- Lista ordenable de cartas (emoji o imagen, nombre, descripción y categorías que muestra), con Editar.
- Nota: «Si borras una carta, sus categorías no se borran» (igual que hoy).
- A la derecha, **un celular con la vista del cliente**: logo, «¿Qué carta quieres ver?» y un botón por carta. En celular, esa vista previa va debajo de la lista.
- El editor tiene nombre, descripción, categorías e imagen.

**Horarios especiales** (antes «Horarios de la carta»):
- **Hallazgo:** la pestaña «Horarios» de hoy **no es el horario en que se ve la carta**, sino precios especiales por horario (`HappyHoursTab`). Por eso se llama «Horarios especiales».
- **Tarjetas (v53)**, una por horario; toda la tarjeta abre el editor:
  - A la izquierda, **un cuadro con la hora** («17:00 / a 20:00»), gris claro. Si está corriendo en este momento, el cuadro se pone verde suave.
  - Nombre y estado: «● Ahora» en verde (con punto) o «Pausado».
  - **El descuento como frase**: «**20% menos** en Bebidas», «Menú del día **a $5.900**», «**$1.000 menos** en Burgers». Va en gris oscuro con el número en negrita: sin etiqueta de color.
  - Días y canales en gris con íconos: «Lun a vie · Menú digital y Tienda online».
  - **Interruptor** a la derecha para pausar o activar (sin botones Editar/Pausar). Pausado = atenuado.
- **Panel de edición** (mismo diseño que el producto):
  1. Nombre.
  2. **¿Cuándo?**: días (Lun…Dom), desde y hasta, «Con la hora de Chile».
  3. **¿Qué precio tienen?**: selector segmentado «% de descuento / $ de descuento / Precio fijo», campo con el símbolo dentro (% al final, $ al inicio) y **un ejemplo en vivo**: «Kombucha ~~$3.500~~ $2.800».
  4. **¿A qué productos?**: fila «Bebidas · Categoría, 3 productos» con Quitar y «+ Agregar categoría o producto».
  5. **Dónde aplica**: interruptores Menú digital y Tienda online, con la ayuda «El punto de venta cobra el precio normal» (hoy los happy hours aplican a carta y tienda).
  6. **Aviso para el cliente** (opcional): campo y vista previa «Así se ve arriba de tu menú», en franja crema con texto ámbar oscuro.
  7. «Duplicar» y «Eliminar horario» (con confirmación). Abajo, Cancelar y Guardar o «Crear horario».
- Al pie de la página: «Usa la hora de Chile. Fuera del horario, cada plato vuelve a su precio normal».

## Inventario (base: módulo Bodega actual, mejorado)
- Se usa como base lo que ya funciona (/panel/bodega: insumos, lotes, movimientos, compras con factura,
  proveedores, por comprar, conteo físico, configuración; modelos InsumoMaestro, Bodega, Proveedor, Insumo,
  InsumoLote, MovimientoInsumo, Compra, CompraLinea). Se le aplica el diseño nuevo y queda **activo para todos**.
- Mejoras propuestas:
  - Portada Stock con KPIs: valor del inventario, bajo el mínimo, por vencer, costo de la comida (% de la venta
    con meta). Lista con barra de stock vs mínimo, «alcanza para N días», vencimientos por lote.
  - **Unir recetas con el stock**: hoy «Control» (/panel/control: insumos y recetas, modelo Ingredient) está
    separado de Bodega. Unirlos en «Recetas y costos» para que **cada venta descuente el stock según la receta** y
    calcular el costo y margen de cada plato.
  - Mermas (nuevo): registrar pérdidas con motivo.
  - Compras alimentan Finanzas (egresos del flujo de caja) y Por comprar se arma solo con lo que se acaba.
- Cruces a futuro (para Sugerencias): compras e inventario + ventas + depósitos Transbank + flujo de caja →
  saber si el local está bien en plata, costo real de cada plato y diferencias de depósitos.

## Recetas e inventario: decisiones del dueño (dic 2026)
Revisión del código antes de diseñar:
- **Bodega existe y funciona**: insumos (stock, unidad, rendimiento, crítico, familia), lotes FIFO, ingresos/retiros manuales, compras desde foto, proveedores, Por comprar, conteo, configuración.
- **Recetas NO existen.** `DishIngredient` es solo la lista de ingredientes del plato para alérgenos y traducciones, sin cantidades. Hoy ninguna venta descuenta stock.
- El plan **Evolución ya vende «Carga de recetas y recetario»** (`pricing.ts`) sin que exista. Es lo mismo que pasa con el arqueo ciego.
- Las ventas llegan de 3 fuentes, y todas deben descontar: `PosOrder` (POS), `OnlineOrder.items` (tienda/WhatsApp) y Toteat (`VentaDia`/`VentaLinea`, resumen diario por `productoExterno`).

**Decisiones:**
1. **Ubicación: Inventario › Recetas.** Inventario queda con Stock, Recetas, Compras, Proveedores, Por comprar, Conteo y Mermas. La receta también se ve y edita desde el producto en Mi carta, en la sección «Receta y costo».
2. **Se descuenta al enviar a cocina.** Si se anula antes de prepararse, el stock vuelve. Los pedidos online se descuentan al aceptarlos. Las ventas de Toteat se descuentan al llegar el resumen del día.
3. **Preparaciones (sub-recetas) desde el inicio.** Ej.: salsa tahini en olla de 2 L con sus insumos. «Producir» descuenta los insumos y suma stock de la preparación; cada plato descuenta la preparación (30 ml).
4. **Plan: solo Evolución y Expande.** En el plan Inicial, Inventario muestra la vitrina del módulo para activarlo. **Esto reemplaza lo anotado antes («activo para todos»).**

**Cómo funciona (propuesta aceptada):**
- **Receta por producto**: insumos o preparaciones con cantidad y unidad. Costo y margen calculados con el último precio de compra (o el del lote FIFO).
- **Los modificadores también descuentan.** Ej.: «Grande» suma 60 g de quinoa; «Proteína: tofu» suma 100 g de tofu.
- **Productos que se venden tal cual** (bebida en lata): se enlazan a un insumo y descuentan 1 a 1.
- **Interruptor general** «Descontar de bodega al vender» y, por producto, la opción de no descontar.
- Cada salida queda como movimiento del insumo: «Venta · Bowl Raíz ×2 · −240 g» (`MovimientoInsumo` tipo venta, con el pedido en `detalle`).
- **Dónde se ve lo que queda:**
  - Inventario › Stock: cuánto hay, «alcanza para N días» y bajo el mínimo.
  - En Inicio, un aviso: «Te queda quinoa para 2 días».
  - Opcional: agotar el plato solo cuando se acaba un insumo crítico.

## Inventario: Stock, Recetas y Preparaciones (prototipo v54)
> **Actualizado en v55** (sección siguiente «Inventario v55»): la barra de stock, el cálculo de «Alcanza», los filtros de Recetas (ahora pestaña «Por revisar»), la tabla de ingredientes (ahora con buscador y total al pie) y la sección «Para llevar». Donde esta sección y la v55 no coincidan, manda la v55.

**Menú de Inventario:** Stock · Recetas · Compras · Por comprar · Proveedores · Conteo físico · Mermas · Configuración.
*(Compras y Por comprar: ver «Inventario v60». Proveedores, Conteo físico, Mermas y Configuración: ver «Inventario v61».)*

Direcciones:
- `/inventario/stock?ver=bajo-el-minimo|insumos|preparaciones&buscar=`
- `/inventario/stock/palta-hass` (insumo o preparación)
- ~~`/inventario/recetas?ver=sin-receta|bajo-meta`~~ → en v55 es `/inventario/recetas?pestana=por-revisar`; `/inventario/recetas?pestana=preparaciones`
- `/inventario/recetas/bowl-raiz` (receta del plato)
- `/inventario/recetas/preparaciones/salsa-tahini`, `/inventario/recetas/preparaciones/nueva`

Capturas (escritorio y celular): `docs/diseno/capturas/inventario-{stock,insumo,insumo-retiro-o-merma,preparacion-en-stock,producir-preparacion,recetas,receta-plato,receta-tal-cual,receta-sin-receta,recetas-preparaciones,receta-preparacion,configuracion}-*` y `mi-carta-producto-receta-*`.

**Stock:**
- **Cabecera:** «Lo que tienes en bodega. Baja solo con cada venta, según las recetas». Botones «Ajustar por conteo» (lleva a Conteo físico) y «+ Registrar compra».
- **Aviso si el descuento automático está apagado:** franja crema «Las ventas no bajan el stock», con «Activar».
- **3 indicadores:**
  - Valor en bodega (con el último precio de compra).
  - Bajo el mínimo («van a Por comprar»).
  - Se acaban en 2 días («con lo que vendes»).
- **Buscador y filtros** Todo · Bajo el mínimo · Insumos · Preparaciones, con su cantidad. Todo queda en la dirección.
- **Lista ordenada por lo que se acaba primero.** Cada fila lleva:
  - Miniatura de color. Las preparaciones llevan un punto ámbar.
  - Nombre y familia, o «Preparación».
  - Aviso de vencimiento en ámbar («vence mañana»).
  - Barra de stock: verde, o roja si está bajo el mínimo. Una raya marca el mínimo.
  - Cantidad («14 un») y «Alcanza N días», en rojo si son 2 días o menos. *(v55: «Quedan 14 un · mín. 20» sobre la barra y «1 día · alcanza» a la derecha.)*
- **Nota:** «"Alcanza" se calcula con lo que vendiste las últimas 2 semanas». *(v55 define la regla exacta: consumo de 14 días por día abierto, con peso por día de la semana y sin número si hay menos de 7 días de historial.)*
- **Panel del insumo:**
  - 4 cuadros: Hay · Mínimo · Alcanza · Último precio (por unidad).
  - Aviso «Está bajo el mínimo. Ya aparece en Por comprar →» y aviso de vencimiento.
  - Botones: + Ingreso · Retiro o merma · Ajustar.
  - Ventanas chicas para cada acción:
    - Cantidad con su unidad.
    - En «Retiro o merma», el motivo: Vencido, Se echó a perder, Se cayó, Mal preparado, Consumo del personal u Otro.
    - En «Ingreso», el costo opcional y el consejo «si tienes boleta, regístrala en Compras».
    - En «Ajustar», «¿Cuánto hay?», junto a lo que dice el sistema.
  - **Se usa en:** cada plato o preparación con la cantidad que lleva («½ un por plato»).
  - **Últimos movimientos:**
    - Venta «Bowl Raíz ×2 · Mesa 4», venta de la tienda online, compra con su factura, producción y ajuste por conteo.
    - Entradas en verde (+) y salidas (−).
    - Enlace «Ver todos los movimientos».
  - **Lotes:** «sale primero el más antiguo», con fecha, precio y cuánto queda.
  - «Datos del insumo» plegable: nombre, familia, stock mínimo e interruptor «Es crítico» («Si se acaba, se agotan solos los platos que lo usan»).
- **Panel de una preparación** (desde Stock): igual, con «Rinde por tanda» y Costo, el botón **Producir**, su receta con costo por línea y «Editar receta».

**Producir una preparación** (ventana):
- «¿Cuántas tandas?» con los botones − y +.
- En verde: «Vas a tener 4 L más de salsa tahini (hoy hay 1,4 L)».
- «Se descuenta de tu bodega»: cada insumo con «−800 g · quedan 0,3 kg», o «no alcanza» en rojo.
- Botón «Producir 2 tandas».
- Al confirmar, descuenta los insumos, suma el stock de la preparación y queda como movimiento «Producción».

**Recetas:**
- **Cabecera:** «Lo que lleva cada plato. Al enviarlo a cocina, se descuenta solo de tu bodega».
- **Franja de estado:** «● Descuento automático activado. Se descuenta al enviar a cocina; los pedidos online, al aceptarlos», con «Configurar». Si está apagado: punto ámbar y «Activar».
- **Pestañas:** Platos · Preparaciones.
- **Platos:**
  - ~~Filtros Todos · Sin receta · Bajo la meta.~~ *(v55: agrupado por categoría; lo pendiente va en la pestaña «Por revisar».)*
  - Cada fila muestra la foto, el nombre y una línea que dice cómo descuenta: «9 ingredientes · 3 con modificadores», «Se vende tal cual · Kombucha botella 330 ml», «No descuenta de bodega» o, en ámbar, «Sin receta · no descuenta» con «Agregar».
  - También el costo y el margen en pastilla: verde si llega a la meta (70%), ámbar entre 60 y 70%, roja bajo 60%.
  - Nota: «Margen sobre el precio sin IVA, con el último precio de compra de cada insumo».
- **Preparaciones:**
  - Cada fila: «Rinde 2 L por tanda · 3 ingredientes», cuánto hay, costo por unidad y el botón Producir.
  - Botón «+ Nueva preparación».
  - Nota que explica cómo funcionan.
- **Panel de la receta del plato:**
  1. Precio sin IVA · Costo · Margen (meta 70%).
  2. **¿Cómo se descuenta de bodega?**, con 3 opciones: Con receta · Tal cual · No descontar, y una frase que explica cada una.
  3. **Con receta:**
     - **Ingredientes por porción:** columnas Insumo o preparación · Cantidad (campo con la unidad dentro) · Costo · ✕. Las preparaciones llevan la etiqueta «Preparación».
     - *(v55: buscador con etiquetas Insumo/Preparación en vez del botón, costo por unidad bajo el nombre, subtotal y «Costo por porción» al pie.)* Botón «+ Agregar insumo o preparación» y la ayuda «Si una porción lleva media palta, escribe 0,5».
  4. **Con modificadores:** «Tamaño › Grande: +60 g Quinoa · +$252», «Proteína extra › Tofu: +100 g Tofu firme», «Punto del pan › Sin pan: −1 un Pan brioche». Botón «+ Agregar opción que cambia la receta».
  5. **Con tu stock de hoy:** «28 Bowl Raíz se pueden preparar. Lo primero que se acaba: Palta Hass (hay 14 un)».
  6. **Tal cual:** se elige el insumo; cada venta descuenta 1.
  7. **No descontar:** costo estimado opcional, para ver el margen. Sirve para el menú del día, que cambia cada día.
  8. Enlace «Ver el producto en Mi carta →».
- **Panel de la preparación:** nombre, «¿Cuánto rinde una tanda?» (cantidad y unidad), ingredientes por tanda con costo, costo por unidad, en qué platos se usa, Producir y Eliminar.

**Mi carta, editor de producto:**
- La línea fija «Costo según tus recetas» pasa a ser un cuadro con el costo real de la receta y la pastilla de margen.
- Abajo, cómo descuenta («Según su receta: 9 ingredientes» o «Se vende tal cual»), con «Ver receta →».
- Si no tiene receta, dice «Sin receta: agrégala para saber cuánto te cuesta y descontar de bodega», con el botón «Agregar receta».
- Esos botones llevan a Inventario › Recetas con el plato abierto.

**Configuración de inventario:**
- **Descuento automático:**
  - Interruptor «Descontar de bodega al vender», que explica cuándo se descuenta cada canal.
  - «Si se anula un pedido antes de prepararse, el stock vuelve» (siempre activo).
  - «Agotar los platos cuando se acaba un insumo crítico».
  - «Avisar cuando un insumo alcance para menos de 2 días».
- **Costos:** meta de margen (70%, sobre el precio sin IVA) y «Costo de cada insumo: último precio de compra».
- **Stock:** ingreso manual y precios con IVA.
- Siguen las familias y las bodegas, como antes.

**Para construirlo (código real):**
- Modelos nuevos:
  - `Receta` (por `Dish`, con `modo` rec, tal o no).
  - `RecetaLinea` (insumo o preparación, cantidad y unidad).
  - `RecetaModificador` (opción de modificador, insumo y cantidad, que puede ser negativa).
  - `Preparacion`, que puede ser un `Insumo` con `esPreparacion` y su propia receta y rendimiento.
- **El descuento va en el servidor y no debe romper nada:**
  - POS: al enviar a cocina.
  - Tienda y WhatsApp: al aceptar el pedido.
  - Toteat: al importar `VentaLinea`, mapeando `productoExterno` → `Dish`.
  - Todo usa `MovimientoInsumo` (tipo `venta`, `produccion`, `anulacion`) y los lotes FIFO de `src/lib/bodega/movimientos.ts`.
  - Si una venta falla al descontar, el pedido igual se guarda; el descuento queda pendiente para reintentar.
- El stock puede quedar negativo (se vendió sin registrar la compra). Se muestra en rojo y lo corrige el conteo.
- Con varias sucursales, cada una descuenta de su bodega (la bodega puede ser compartida).
- **Plan:** solo Evolución y Expande. En el plan Inicial, la vitrina de Inventario.

## Inventario v55: cómo se calcula «Alcanza», barra con lo que queda y mejoras del recetario Kojo · Horus
Ajustes pedidos por el dueño sobre el prototipo v54. Reemplazan lo anterior donde no coincida.

**«Alcanza N días»: de dónde sale el dato (regla para construirlo)**
- **Consumo de cada insumo:** se suman sus `MovimientoInsumo` de salida de los **últimos 14 días** (tipos `venta`, `produccion` y `merma`). Las compras, los ingresos y los ajustes por conteo **no** cuentan, porque no son consumo.
- **Promedio:** se divide por los **días abiertos** de esas 2 semanas. Un día abierto es un día con al menos una venta, así que los lunes cerrados no bajan el promedio. Ejemplo: palta, 141 un en 12 días abiertos = 12 un al día.
- **Peso de cada día de la semana:** con el mismo historial se calcula cuánto se usa cada día comparado con el promedio. En el ejemplo, el viernes es 1,15× y el sábado 1,34×.
- **Proyección:** desde hoy se resta día a día lo que se espera usar, con el peso de cada día. Los días que el local no abre restan 0. «Alcanza» es la cantidad de días completos que cubre el stock actual. Así, «alcanza 2 días» un viernes es más exacto que dividir stock ÷ promedio, porque el sábado se vende más.
- **Sin historial suficiente:** si el insumo lleva **menos de 7 días** descontándose (recién se le puso receta o es nuevo), no se muestra un número. Aparece «— · sin datos aún» y en el panel: «Todavía no se puede calcular. Lleva 4 días descontándose; desde el día 7 verás para cuántos días te alcanza».
- **Preparaciones:** su consumo son las ventas de los platos que la usan. Los insumos de una preparación se consumen cuando se produce (`produccion`).
- **Sin receta no hay dato:** el número depende de que los platos tengan receta. Por eso existe la pestaña «Por revisar».
- **Se calcula en el servidor** una vez al día (y al registrar una compra o un conteo), y se guarda en el insumo (`consumoDiario`, `pesosDia[7]`, `diasHistorial`). La lista no recalcula 14 días de movimientos cada vez que se abre.
- Las alertas usan el mismo número: «Se acaban en 2 días», el aviso de Inicio y «Avisar cuando un insumo alcance para menos de 2 días».

**Barra de stock: ahora dice cuánto queda**
- Sobre la barra va «**Quedan 14 un**», en rojo si está bajo el mínimo, y a la derecha «mín. 20». La raya sigue marcando el mínimo.
- A la derecha de la fila, en grande: «**1 día** · alcanza» (rojo si son 2 días o menos), «Hoy · se acaba» o «— · sin datos aún».
- En el celular, la barra con su texto baja a su propia línea, a todo el ancho.

**Panel del insumo: «¿Para cuántos días alcanza?»**
- Gráfico chico de barras con lo usado cada día de los últimos 14 días. Los días cerrados aparecen como una raya gris. Tiene una línea punteada con el promedio («12 un/día»). Al pasar el mouse por una barra se ve el día y la cantidad.
- Frase que explica la cuenta: «En las últimas 2 semanas usaste 141 un en 12 días abiertos: 12 un al día en promedio. Hay 14 un y el viernes y sábado se usa más, así que alcanza **solo para hoy**». Las variantes son «hasta mañana» o «hasta el dom 6 dic».
- Nota: «Cuenta las ventas (según las recetas), las producciones y las mermas. Las compras y los ajustes no cambian el promedio».
- El 4.º cuadro pasa a ser **Costo real** (con lo que se aprovecha).

**Tomado del recetario Kojo · Horus (lo mejor, adaptado a la app)**
- **Unidad de compra y lo que se aprovecha.** Cada insumo tiene la sección «Cómo lo compras»:
  - «Lo compras por: Caja de 18 un · $16.200», o «Saco de 5 kg», «Bidón de 5 L», «Paquete de 50 un».
  - «Se aprovecha: 85% · después de pelar», con lo que sale el «Costo real para recetas: $1.412/kg».
  - «Último precio: hace 3 días»; en rojo si tiene más de 60 días («revisa si subió») o si falta el precio.
  - En «Datos del insumo» se editan «Lo compras por», «¿Cuánto trae?» y «Se aprovecha (%)».
  - En el recetario estas eran las «Unidades de uso» y el «kg limpio».
- **El costo de las recetas usa el costo real** (precio ÷ % aprovechable), igual que el recetario.
- **Preparaciones dentro de preparaciones** (sub-recetas anidadas): el hummus lleva garbanzos cocidos y salsa tahini. El costo se calcula en cadena. La lista lo marca con «usa otra preparación». El buscador no deja agregar una preparación que ya usa a la que se está editando (evita vueltas infinitas).
- **Tabla de ingredientes con total al pie:**
  - Cada línea muestra el costo por unidad bajo el nombre («$4.200/kg», o «Preparación · $3.025/L»), la cantidad y el subtotal.
  - Al pie, «**Costo por porción $2.690**» (o «Costo de la tanda»).
  - Un insumo sin precio dice «sin precio» en rojo, y arriba aparece el aviso «Un insumo no tiene precio: el costo real es más alto».
- **Buscador para agregar ingredientes** (reemplaza el botón):
  - Se escribe «gar» y aparecen Garbanzos secos (etiqueta gris «Insumo») y Garbanzos cocidos (etiqueta crema «Preparación»), cada uno con su costo por unidad.
  - Un clic lo agrega con una cantidad por defecto (1 un, 100 g o 50 ml).
  - Si no existe, ofrece «Crear "…"».
  - La ✕ quita la línea.
- **Para llevar (el «Delivery» del recetario):**
  - Nueva sección en la receta con los envases que se suman (envase kraft, cubiertos, bolsa), con su propio buscador (solo de la familia Envases) y el total «Envases $560».
  - Abajo, «Costo para llevar · $3.250» con la pastilla de margen.
  - Se descuentan solo en pedidos para llevar, Tienda online y delivery.
  - Los envases son insumos normales del Stock (familia Envases), así que también avisan cuando se acaban.
- **Agrupado por categoría:** la pestaña Platos agrupa por las categorías de Mi carta (Bowls 2, Burgers 1, Wraps 1…), como el recetario agrupaba por local y categoría.
- **Pestaña «Por revisar»** (la de «Revisar» del recetario):
  - Reemplaza los filtros «Sin receta» y «Bajo la meta». El contador se pone rojo si hay algo.
  - Junta todo lo que hace que los costos o el descuento no sean confiables:
    - Insumo sin precio («Sésamo: no tiene precio. Bowl teriyaki muestra un costo más bajo de lo real»).
    - Precio viejo («Tahini: el último precio es de hace 75 días»).
    - Plato sin receta.
    - Plato con margen bajo la meta.
  - Cada fila lleva una etiqueta (Insumo gris, Plato crema) y abre directo el insumo en Stock o la receta.
  - Se limpia sola. Si no queda nada, muestra «Todo en orden».
- **No se tomó del recetario:**
  - La edición directa dentro de la tabla (aquí se edita en el panel, como en el resto de la app).
  - Los encabezados ordenables.
  - La meta como «costo %» (aquí se usa margen, que ya aprobó el dueño: meta de margen 70% = costo 30%).
  - Varios rendimientos por receta (una preparación tiene una sola unidad; se puede sumar después si hace falta).

**Direcciones nuevas o cambiadas:**
- `/inventario/recetas?pestana=por-revisar` (las direcciones viejas `?ver=sin-receta|bajo-meta` llevan ahí).
- Desde «Por revisar», un insumo abre `/inventario/stock/<insumo>`.
- «Editar receta» de una preparación en Stock abre `/inventario/recetas/preparaciones/<slug>`.

**Para construirlo (además de lo del v54):**
- En `Insumo`:
  - `unidadCompra` y `cantidadPorCompra`. Ya existe `rendimiento`: usarlo como % aprovechable en el costo.
  - `fechaUltimoPrecio`, que sale de la última `CompraLinea`.
- En `RecetaLinea`, un `tipo` que distinga `ingrediente` de `envase`.
- `Preparacion` puede llevar otras preparaciones, con un control de ciclos al guardar.
- Un trabajo diario que calcula el consumo, los pesos por día y «alcanza» por insumo.

Capturas nuevas (escritorio y celular): `inventario-recetas-por-revisar-*`, `inventario-insumo-sin-precio-*`, `inventario-insumo-sin-datos-*`, `inventario-preparacion-anidada-*`, `inventario-receta-buscador-*`. También se actualizaron las de stock, insumo y receta.

## Inventario v60: Por comprar y Compras (aprobado por el dueño en sus decisiones; diseño en prototipo)
Decisiones del dueño (dic 2026):
1. **Por comprar se arma por familia, como hoy** (`FamiliaConfig`: mínimo, cantidad a pedir y proveedor por familia).
2. El pedido le llega al proveedor por **WhatsApp o correo**.
3. La compra se registra **recibiendo el pedido y subiendo la foto de la factura**.

**Flujo completo:** el stock de una familia llega a su mínimo → aparece en Por comprar, agrupado por proveedor → «Enviar pedido» (WhatsApp o correo) → queda en Compras como «Por recibir» → al llegar, «Recibir pedido» con la foto de la factura (se lee sola) → entra al stock, queda en Finanzas (egreso; «por pagar» si no se pagó) → «Marcar como pagada».

**Por comprar** (`/inventario/por-comprar`):
- **Cabecera:** «Lo que llegó a su mínimo, por proveedor. Revisa cuánto pedir y envía el pedido».
- **Pestañas:** «Por pedir (6)» y «Familias (14)» (`?pestana=familias`).
- **Aviso ámbar** si hay insumos sin familia: «3 insumos sin familia no aparecen aquí: Sésamo, Cacao amargo, Avena. Asignar familia →». Abre el panel «Insumos sin familia» (`/inventario/por-comprar/sin-familia`), con un selector por insumo: elegir familia o «Crear «Sésamo»». Hoy existe como pantalla aparte (`/panel/bodega/por-comprar/sin-familia`).
- **Resumen:** «6 cosas para 4 proveedores · por enviar aprox. $93.900».
- **Una tarjeta por proveedor:**
  - **Cabecera:** iniciales en cuadro crema, nombre, cuándo entrega («Entrega de lunes a sábado · pide antes de las 18:00»), el total aproximado y el botón «Enviar pedido» (con ícono de WhatsApp, o de correo si no tiene WhatsApp).
  - **Cada línea** (una por familia):
    - Una casilla ámbar para incluirla o no en el pedido.
    - El nombre y «Quedan 14 un · mín. 20» (lo que queda va en rojo si está bajo el mínimo). Si la familia tiene varios insumos, se nombran: «Mix de hojas + Lechuga y tomate».
    - Un selector − / + con la cantidad a pedir. Parte de la «cantidad a pedir» de la familia, sube de a una caja o saco cuando el insumo tiene unidad de compra y muestra la equivalencia («36 un · 2 cajas»).
    - El costo aproximado con el último precio.
  - **Si ya se le envió el pedido:** la tarjeta queda chica: «✓ Pedido enviado ayer» y el botón «Recibir →», que abre la recepción en Compras. Así no se pide dos veces.
  - **«Sin proveedor asignado»** (borde punteado): las familias sin proveedor, con «Asignar proveedor», que abre el panel de la familia.
- **Nota al pie:** «Aparece aquí cuando el stock de la familia llega a su mínimo. La cantidad a pedir y el proveedor se cambian en Familias».
- Vacío: «Nada por comprar. Todas tus familias están sobre su mínimo».

**Enviar pedido** (modal centrado, `/inventario/por-comprar/enviar/<proveedor>`):
- **«Enviar por»:** WhatsApp o Correo (solo los que el proveedor tenga).
- **«Para cuándo»:** «Mañana · vie 5 dic», «Sábado 6 dic», «Otra fecha».
- **Vista previa:**
  - En WhatsApp, una burbuja verde como en el chat, con el número arriba.
  - En correo: Para, Asunto («Pedido Raíz Cocina Vegana · vie 5 dic») y el texto.
  - El mensaje: «Hola Distribuidora Verde 👋 Les hago un pedido para mañana viernes 5 de diciembre: • Palta: 2 cajas (36 un) • Hojas verdes: 4 kg • Limón: 5 kg — Raíz Cocina Vegana · Av. Providencia 1234 ¡Gracias!».
- **Botón «Abrir WhatsApp» / «Abrir correo»:** abre `wa.me/<número>?text=…` o `mailto:` con el mensaje listo, que se puede cambiar ahí. El pedido queda guardado en Compras como «Por recibir», con lo pedido.
- **Nota:** «Se abre WhatsApp con el mensaje listo. Puedes cambiarlo ahí antes de enviarlo. El pedido queda en Compras como «Por recibir»».
- **Decidido por Claude (revisable):** WhatsApp se abre con el link `wa.me`, sin enviar automático por la API de WhatsApp Business (no requiere configurar nada y el dueño ve el mensaje antes de mandarlo).

**Familias** (pestaña, y panel lateral `/inventario/por-comprar/familias/<familia>`):
- **Texto:** «Agrupa insumos que se compran juntos o se reemplazan entre sí (por ejemplo, dos marcas de tofu). El mínimo es de la familia completa». Botón «+ Nueva familia».
- **Lista:** nombre (con «Bajo el mínimo» si corresponde), insumos, «hay 4,3 kg · mín. 5 · pide 4 kg» y el proveedor a la derecha («Sin proveedor» en ámbar).
- **Panel:**
  - Nombre.
  - «Insumos de esta familia» en chips con su stock y una X, más «+ Agregar insumo» (misma unidad), y «Se suma el stock de todos: hoy hay 4,3 kg».
  - «Cuándo pedir»: Mínimo y Cuánto pedir con su unidad y la equivalencia («= 2 cajas»), y la nota «Cuando el stock de la familia llega al mínimo, aparece en Por comprar con esta cantidad».
  - Proveedor (selector) y sus días de entrega.
  - Botones «Cancelar» y «Guardar».
- **El mínimo que se ve en Stock** («Quedan N · mín.») es el de la familia del insumo. Si la familia tiene un solo insumo, es lo mismo. **Decidido por Claude:** al crear un insumo nuevo se le crea su familia con el mismo nombre (sin mínimo), para que no quede «sin familia».

**Compras** (`/inventario/compras`):
- **Cabecera:** «Lo que les compras a tus proveedores. Al recibirla, entra al stock y queda en Finanzas», con el botón «+ Registrar compra».
- **3 indicadores:** «Compraste en diciembre», «Por pagar ($332.843 · 2 facturas)» y «Por recibir (1 pedido)».
- **Filtros** (`?ver=`): Todas · Por recibir · Por revisar · Por pagar · Pagadas, con contador (rojo si hay por recibir o por revisar).
- **Lista agrupada por día** («Hoy · jueves 4 de diciembre»). Cada fila lleva:
  - Las iniciales del proveedor, su nombre y «Factura 10293 · 6 insumos · Hoy 09:40».
  - La pastilla de estado: Por recibir (celeste), Por revisar (crema), Por pagar (amarillo) o Pagada (verde).
  - El total («aprox.» si es un pedido aún no recibido).
  - En el celular, la pastilla va debajo del nombre.
- **Nota al pie:** «Las compras recibidas quedan como egreso en Finanzas › Flujo de caja. Los pedidos se arman en Por comprar».

**Detalle de una compra** (panel lateral, `/inventario/compras/<documento>`, ej. `factura-10293`):
- **3 datos:** Documento, Llegó y Total.
- **«Lo que llegó»:** cada insumo con cantidad, precio unitario y total. Si el precio subió respecto de la compra anterior: «▲ 12% vs la última vez», con el aviso «La quinoa subió de $4.200 a $4.700 el kg. Ya se actualizó el costo de tus recetas». Al final, neto, IVA y total (boletas y hoja de feria sin desglose de IVA).
- **Pago:**
  - Si está por pagar: «Por pagar · Vence el 18 dic», los datos para transferir del proveedor (nombre, RUT, banco, tipo y número de cuenta; ya existen en `Proveedor.cta*`), «Copiar datos» y el botón «✓ Marcar como pagada».
  - Si está pagada: «Pagada · Transferencia · fecha» y «Ver comprobante».
- **Documento:** «Foto de la factura · Tócala para verla en grande».
- **Franja verde:** «Entró al stock el … Quedó como egreso en Finanzas › Flujo de caja».
- **Botones:** «Editar» (corrige cantidades o precios y ajusta el stock solo) y «Cerrar».

**Recibir pedido** (panel lateral, `/inventario/compras/<pedido>/recibir`):
- **Arriba, la zona punteada:** «Sube la foto de la factura · La leemos y completamos lo que llegó y los precios. También puedes llenarlo a mano».
- **Al leerla**, una franja verde: «Leímos la factura 4410 · Completamos lo que llegó y los precios. Revisa lo marcado», con «Ver foto».
- **«¿Qué llegó?»:** una fila por insumo pedido, con la casilla, «Pediste 6 kg», lo que llegó (editable, con su unidad) y el precio por unidad sin IVA (editable).
  - Si llegó menos: «faltó 1 kg» en rojo y el campo con borde ámbar.
  - Si el precio cambió: «▲ 6% vs la última vez».
- **Totales:** neto, IVA y total.
- **Documento:** tipo (Factura, Boleta, Nota de entrega u Hoja de feria) y número. Se completan solos al leer la foto.
- **Pago:** «Por pagar» o «Ya la pagué». Si la pagó, elige el método (Transferencia, Efectivo, Débito, Webpay). Si no: «Queda en Finanzas como cuenta por pagar a …».
- **Abajo:** el total, «Después» y «✓ Confirmar recepción». Al confirmar entra al stock (lotes FIFO, como hoy), se actualiza el último precio de cada insumo y aparece el aviso «Listo. Entró al stock: Tofu +6 kg y Tempeh +2 kg».

**Revisar compra desde foto** (sin pedido, mismo panel; estado «Por revisar»):
- «Leímos la foto de la boleta 3321 · Revisa 1 cosa: hay un producto que no encontramos en tus insumos».
- La línea desconocida («Cilantro (atado)») va en fondo crema, con «No lo encontramos en tus insumos» y los botones «Elegir insumo» (la próxima vez se reconoce solo) y «Crear «Cilantro»». No se puede confirmar hasta resolverla.
- Usa lo que ya existe: `CompraOrigen` e `IngestaEstado` (`PENDIENTE_REVISION`).

**Registrar compra sin pedido** (modal chico, `/inventario/compras/nueva`), con 3 opciones:
- «Subir foto de boleta o factura · Se lee sola. Revisas y confirmas».
- «Hoja de feria · Foto de la hoja escrita a mano. También se lee sola».
- «Escribirla a mano · Proveedor, documento e insumo por insumo». Es el formulario actual, con el diseño nuevo.
- Abajo: «¿Le enviaste un pedido a tu proveedor? Recíbelo en Por recibir y no tienes que escribir nada».

**Lo que hay hoy y no se pierde:**
- Fecha de solicitud y de entrega.
- Tipo y número de documento, total declarado, método y estado de pago, y comentarios.
- Foto de la factura y foto del pago.
- Crear proveedor al vuelo y crear insumo al vuelo (con precio sin IVA y rendimiento).
- Neto y bruto por línea, y el aviso «Faltan $X para llegar al total del documento» o «La suma supera…».
- Al quitar una línea se revierte su stock.

**Cambios de datos al construir:**
- `Compra.estado` necesita los estados «pedido enviado» y «recibida» además de los de ingesta. **Decidido por Claude:** se agregan `PEDIDO` y `RECIBIDA` al flujo, sin romper `PENDIENTE_REVISION`.
- Guardar en el pedido lo pedido y, en la recepción, lo que llegó.
- Al confirmar, crear el egreso en Finanzas (flujo de caja) y la cuenta por pagar si corresponde.
- `Proveedor` necesita `whatsapp` y `diasEntrega` (opcional). El teléfono actual se usa como WhatsApp si no hay otro.
- Se agrega `Compra.vencePago` (fecha) para «Vence el 18 dic» (hoy no existe).

**Capturas:** `por-comprar-*`, `por-comprar-enviar-whatsapp-*`, `por-comprar-enviar-correo-*`, `por-comprar-familias-*`, `por-comprar-familia-*`, `por-comprar-sin-familia-*`, `compras-*`, `compras-detalle-*`, `compras-recibir-*`, `compras-recibir-foto-leida-*`, `compras-revisar-foto-*` y `compras-registrar-*`.

## Inventario v61: Proveedores, Conteo físico, Mermas y Configuración (diseño en prototipo)

Diseñado por Claude a partir de las pantallas reales de Bodega y de lo que pidió el dueño («si algo no está definido, toma la mejor decisión»). Lo que no venía definido de antes está marcado **Decidido por Claude (revisable)**. Capturas: `docs/diseno/capturas/proveedores-*`, `proveedor-*`, `conteo-*`, `mermas-*`, `inventario-configuracion-*`.

### Proveedores (`/inventario/proveedores`)
- **Lista** en una caja: iniciales, nombre, WhatsApp, cuándo entrega y cuántas familias se le compran. A la derecha, **lo que se le debe (en ámbar, «por pagar»)** o, si no se le debe nada, lo comprado en el mes.
- Pie con enlaces a Compras y a Por comprar › Familias. Botón «+ Nuevo proveedor».
- **Panel** `/inventario/proveedores/<slug>` (nuevo: `/inventario/proveedores/nuevo`):
  - 3 indicadores: comprado en el mes, por pagar y n° de compras.
  - **Datos:** nombre, razón social, RUT, WhatsApp, correo y dirección.
  - **¿Cuándo entrega?:** días L-D en botones y «Pedir antes de las» (hora). Se muestra en Por comprar y alimenta el «para cuándo» al enviar el pedido. *Decidido por Claude (revisable): campos nuevos `Proveedor.whatsapp`, `diasEntrega` (Int[] 0-6) y `horaLimite` (String «HH:MM»), opcionales.*
  - **Cuenta para pagarle:** titular, RUT, banco, tipo de cuenta y número (los campos `cta*` que ya existen). Aparece en cada compra por pagar con «Copiar datos».
  - **Lo que le pides:** las familias que tienen este proveedor (solo lectura; se cambia en Por comprar › Familias).
  - **Últimas compras:** 4, con su estado y monto; cada una abre la compra.
  - Pie: **«Archivar»** (en rojo, a la izquierda), Cancelar y Guardar. *Decidido por Claude (revisable): si el proveedor tiene compras no se elimina, se archiva (campo `Proveedor.archivado`), y sus compras siguen intactas. Si no tiene ninguna, «Archivar» lo borra de verdad.*

### Conteo físico (`/inventario/conteo-fisico`)
- **Cabecera:** «Cuenta lo que hay de verdad en bodega. Se corrige el stock y ves dónde se pierde» y el botón «Empezar conteo».
- **Franja de 3:**
  - Último conteo: fecha, tipo, quién y n° de insumos.
  - Diferencia: en $ y en % del valor de la bodega.
  - Próximo conteo: según el recordatorio, con «Cambiar», que lleva a Configuración.
- **Conteos anteriores:** lista con la diferencia en $ (rojo si falta). Cada uno abre el panel `/inventario/conteo-fisico/<fecha>` con el tipo, quién contó, la diferencia, los insumos con diferencia («Sistema X · contó Y» y su $) y la foto de la hoja, si la subieron.
- Pie: «¿Cuentan en papel? Imprime la hoja de conteo y después sube la foto: se lee sola».
- **Contar** `/inventario/conteo-fisico/nuevo` (página completa, no panel, porque se usa con el celular en la bodega):
  - Arriba, «Salir», la barra de progreso «23 de 26 contados» y «Subir foto de la hoja».
  - Insumos agrupados por familia. Cada fila tiene su color, nombre, la unidad de compra como ayuda («Saco de 5 kg») y una casilla con la unidad. La casilla queda verde cuando se llenó.
  - **Conteo ciego por defecto:** no se muestra cuánto debería haber («para que el conteo sea honesto»). Se puede apagar en Configuración.
  - Pie fijo: «Faltan 3: si no los cuentas, quedan como están» y «Ver diferencias ›».
  - *Decidido por Claude (revisable): lo que se va contando se guarda solo (borrador del conteo), para no perderlo si se cierra el celular.*
- **Diferencias** `/inventario/conteo-fisico/nuevo/diferencias`:
  - Indicadores: diferencia total en $, cuántos tienen diferencia y cuántos quedaron sin contar («quedan igual»).
  - Lista **ordenada por la pérdida en $** (lo que más duele, arriba), con «Sistema X · contaste Y», una pastilla con la diferencia en unidad y el $.
  - Si falta un insumo y no hay merma registrada que lo explique, aparece un aviso que sugiere registrarla en Mermas.
  - Tipo de conteo: Semanal / Apertura / Cierre de mes (enum `ConteoTipo` existente).
  - Botón «✓ Confirmar y ajustar el stock». El stock queda como se contó. Los ajustes por conteo **no cambian el consumo promedio de «Alcanza para»** (ya decidido en v55).

### Mermas (`/inventario/mermas`)
- **Cabecera:** «Lo que se pierde: vencido, se cayó, mal preparado. Saber cuánto y por qué ayuda a perder menos» y «+ Registrar merma».
- **3 indicadores:** lo perdido en el mes (rojo), el % de lo comprado y lo que más se pierde (con su $).
- **«Por qué se pierde»:** barras horizontales por motivo, ordenadas de mayor a menor, con el $.
- **Lista por día** («Hoy · jueves 4 de diciembre»…). Cada fila muestra el insumo o el plato, la cantidad, quién lo registró, la nota entre comillas, una pastilla con el motivo y el $. En el celular la pastilla baja bajo el nombre.
- Pie: las mermas bajan el stock y cuentan en el consumo de «Alcanza para». También se registran desde Stock con «Retiro o merma». Hay una hoja de mermas imprimible para pegar en la cocina.
- **Registrar** (panel `/inventario/mermas/nueva`):
  - «¿Qué se perdió?»: **Un insumo / Un plato**. Un plato **descuenta los insumos de su receta**, y se dice cuáles.
  - Cantidad y «Se pierde aprox.» en $.
  - Motivo en pastillas y nota opcional.
- **Motivos (los mismos que el retiro en Stock):** Vencido · Se echó a perder · Se cayó o rompió · Mal preparado · Devolución de cliente · Sobró del día · Consumo del personal · Otro.
  - *Decidido por Claude (revisable):* se mapean al enum `MermaMotivo` existente:
    - VENCIDO
    - **SE_ECHO_A_PERDER (valor nuevo, se agrega al enum)**
    - DERRAME_ROTURA
    - QUEMADO_ERROR
    - DEVOLUCION_CLIENTE
    - SOBREPRODUCCION
    - COLACION_PERSONAL
    - OTRO
  - Los nombres en pantalla cambian; los valores guardados no.
- *Decidido por Claude (revisable):* una merma de plato guarda una `Merma` con una `MermaLinea` por cada insumo de la receta, valorizada al costo actual, más una referencia al plato (`MermaLinea.dishId`, opcional, nuevo).

### Configuración de Inventario (`/inventario/configuracion`)
Cajas separadas, cada una con su título:
- **Precios:** «Mostrar precios con IVA». Aplica en Stock, Recetas y Compras; los márgenes siempre se calculan sin IVA. Es `Bodega.mostrarPreciosConIva`.
- **Stock:** «Permitir ingreso manual». Si se apaga, se oculta «+ Ingreso» del insumo y el stock solo entra con Compras; retiros y mermas siguen. Es `Bodega.ingresoManualEnabled`.
- **Conteo físico:**
  - «Conteo sin ver cuánto debería haber» (encendido por defecto).
  - «Recordarme contar»: Cada lunes, cada día, cada 15 días, a fin de mes o nunca.
  - *Decidido por Claude (revisable): campos nuevos `Bodega.conteoCiego` (Boolean, true) y `Bodega.recordatorioConteo` (String, opcional).*
- **Avisos:** «Avisarme cuando algo llega al mínimo». Un aviso al día en Inicio y por correo. *Campo nuevo `Bodega.avisoMinimo` (Boolean, true).*
- **Bodega compartida:** solo informa qué locales usan esta bodega («las ventas de los dos locales descuentan del mismo stock»).
- Pie: la meta de margen se cambia en Recetas › Configurar.

## Clientes v56: Recuperación, Satisfacción y reseñas, y módulo «Mensajes de cumpleaños»
Decisiones del dueño (dic 2026), antes de diseñar:
- **Canal:** solo correo, como hoy. Nada de WhatsApp por ahora.
- **Recuperación:** solo a los clientes **perdidos**, como hoy (no a los «en riesgo»).
- **Encuesta de satisfacción:** solo a los **pedidos online**, como hoy. Sin pedir reseña en Google según la nota.
- **Cumpleaños:**
  - **Sale de Clientes.** Se guarda el dato del cumpleaños y se muestra en la ficha del cliente, como ahora («🎂 14 mar»).
  - Solo sigue activo el aviso de cumpleaños en la tarjeta de **Loyalty** (incluido en Loyalty).
  - Se propone un **módulo extra nuevo de pago**, «Mensajes de cumpleaños», con precio según la cantidad de clientes a los que se envía.

Capturas (escritorio y celular), en `docs/diseno/capturas/`: `clientes-recuperacion-*`, `clientes-recuperacion-cliente-*`, `clientes-recuperacion-proximo-envio-*`, `clientes-recuperacion-configurar-*`, `clientes-satisfaccion-*`, `clientes-satisfaccion-nota-baja-*`, `clientes-satisfaccion-configurar-*`, `clientes-resenas-carta-*`, `modulo-mensajes-de-cumpleanos-*`, `mas-modulos-*`.

Direcciones:
- `/clientes/recuperacion?ver=recuperados|en-espera|no-volvieron|proximos`
- `/clientes/recuperacion/paula-herrera` (panel del cliente) y `/clientes/recuperacion/configurar`
- `/clientes/satisfaccion-y-resenas?estrellas=1..5`, `?pestana=resenas`
- `/clientes/satisfaccion-y-resenas/pedido-5397` (una respuesta) y `/clientes/satisfaccion-y-resenas/configurar`
- `/mas-modulos/mensajes-de-cumpleanos`
- `/clientes/cumpleanos` ya no existe.

> **v57:** el módulo de cumpleaños y Más módulos cambiaron (modal centrado, nuevos precios, aviso de visita). Ver más abajo en esta misma sección.

**Recuperación (funciona como hoy, con diseño nuevo):**
- **Cabecera:** «Les escribimos solos a los clientes que dejaron de venir: primero una encuesta y después un cupón».
- **Franja de estado:** «● Recuperación automática activada. Cada mañana revisa quién dejó de venir y le escribe por correo», con «Configurar». Si está apagada, el punto es ámbar y dice «Activar».
- **3 indicadores:**
  - Volvieron: 21 de 96 contactados (22%).
  - Venta recuperada: $486.300 en su primer pedido al volver.
  - Cupones usados: 21 de 88, cupón de 15%.
- **Cómo funciona, en una línea** (texto, no parecen botones): Deja de venir (30 días, o 2,5 veces lo que tardaba en volver) → Encuesta (¿por qué no volviste?) → Cupón 15% (3 días después) → Vuelve.
- **Filtros** con su cantidad: Todos · Recuperados · En espera · No volvieron · Próximos envíos.
- **Lista:** cada fila lleva:
  - Iniciales en círculo y el nombre.
  - Una línea con lo que pasó («Encuesta ★★ · cupón usado», «Encuesta abierta, sin responder · cupón sin usar», «Encuesta sale hoy 07:50»).
  - Los días sin venir.
  - El estado en pastilla: Recuperada (verde), En espera y Próximo envío (crema), No volvió (gris).
  - El monto del pedido con que volvió.
- **«¿Por qué se van?»:** cuadro al lado (abajo en el celular) con los motivos de la encuesta de abandono en barras: Precios altos 11, Calidad de la comida 8, Delivery lento 7, Delivery caro 5, Encontré otro local 4, Mala atención 2, Otro 1. Sale de `surveyReason`.
- **Nota:** «Solo se escribe a clientes perdidos que ya habían pedido 2 veces o más. Un mismo cliente recibe la encuesta y el cupón una sola vez».
- **Panel del cliente** (lateral):
  - 3 cuadros: Venía cada · Sin venir · Estado.
  - **«Qué pasó»**, como línea de tiempo con puntos verdes en lo que ya pasó y grises en lo que viene:
    1. Dejó de venir (último pedido).
    2. Encuesta: respondida con estrellas, motivo, sub-motivo y comentario; abierta sin responder; o enviada sin abrir.
    3. Cupón: código `VUELVE-8K2PQX`, % y si se usó, se abrió o no se abrió.
    4. Volvió: pedido, monto, descuento del cupón y «Después: 2 visitas más · $31.400».
    5. Si no ha vuelto: «Todavía no vuelve», con «El cupón no vence» o «Pasaron 14 días desde el cupón».
  - Botón «Ver ficha del cliente».
- **Configurar** (panel):
  - Interruptor «Recuperación automática».
  - «¿Cuándo se les escribe?»: la regla de hoy (encuesta a los 30 días o 2,5 veces su frecuencia, con un máximo de 90; cupón 3 días después aunque no responda). Solo a clientes con 2 o más pedidos; los dados de baja no reciben nada.
  - **Descuento del cupón:** 10 · 15 · 20 · 25%, con un ejemplo en pesos. Un solo uso, en cualquier local de la marca.
  - **Máximo de correos al mes por cliente:** 1 · 2 · 3. El cupón no cuenta.
  - **Clientes de antes:** «Importar desde Excel o CSV».
- **Se quitó** «Respondió el correo»: hoy no se reciben respuestas a los correos.

**Satisfacción y reseñas:**
- **Pestañas:** «Encuesta de pedidos» (128) · «Reseñas de la carta» (con «2 nuevas» en rojo si hay sin leer).
- **Encuesta de pedidos** (como hoy: solo pedidos de la Tienda online con correo; estrellas de 1 a 5 por pregunta, más comentario):
  - Franja: «● Encuesta activada. Llega por correo 3 horas después de entregar un pedido online», con «Configurar».
  - 3 indicadores: Nota promedio ★ 4,4 (128 respuestas este mes) · Respondieron 31% (de 412 pedidos online) · Notas bajas 9 (1 o 2 estrellas).
  - Filtros por nota: Todas · 5★ · 4★ · 3★ · 2★ · 1★, cada uno con su cantidad.
  - Lista: la nota en un cuadro de color (verde 4-5, crema 3, rojo 1-2), el nombre, el comentario (o «Sin comentario»), la sucursal y cuándo.
  - Cuadro al lado: «Por pregunta», con el promedio de cada una en barras (La comida 4,6 · Rapidez de la entrega 4,0 · Experiencia en la web 4,5), y «Últimas 8 semanas», con barras de la nota semanal (empiezan en 3 estrellas, y lo dice).
  - Nota: «Solo pedidos de la Tienda online con correo. Los pedidos del punto de venta y de las mesas no reciben encuesta».
  - **Panel de una respuesta:** el comentario grande entre comillas, sus estrellas por pregunta, el pedido (número, productos, sucursal) y, si la nota es 1-2, el aviso crema «Nota baja. Escríbele para saber qué pasó». Botones «Escribirle por correo» (abre el correo del dueño) y «Ver ficha del cliente».
  - **Configurar encuesta:**
    - Interruptor.
    - «¿Cuándo llega?»: 1 hora · 3 horas · 6 horas · Al otro día, después de marcar el pedido como entregado.
    - Asunto y texto de arriba, con {nombre} y {local}.
    - Preguntas editables, de 1 a 5 estrellas y hasta 12, con ✕ y «+ Agregar pregunta». El comentario va siempre al final.
    - Vista previa «Así le llega».
- **Reseñas de la carta** (el sistema de valoraciones del menú digital, como hoy):
  - «Cuando alguien quiere dejar una reseña desde la carta» tiene 3 opciones: No mostrar · Ir a Google (pide el link de Google) · Que quede aquí (privadas, con aviso por correo al dueño).
  - Campo opcional «Regalo por dejar una reseña».
  - En modo privado: Nota promedio y Sin leer, y la lista de reseñas con la nota, el comentario, la fecha, la etiqueta «Nueva» y «Marcar leída».
  - En modo Google: «Las reseñas de Google se ven y se responden en Google».

**Módulo extra «Mensajes de cumpleaños» (v57, ajustado por el dueño):**
- **Qué es:**
  - El **día de su cumpleaños**, el cliente recibe un correo con el nombre y el logo del local, y un **regalo que elige el dueño**: un postre, un % o un monto de descuento, y cuántos días vale.
  - El correo trae un botón «Ver mi regalo».
  - El módulo muestra la lista de los próximos cumpleaños.
- **Avisar cuando viene a celebrar y cuánto gastó** (lo pidió el dueño):
  - Se reconoce al cliente si **usa el cupón** (en caja o en la tienda), si **compra en la tienda online** con su correo, o si **escanea la carta en una mesa** desde el mismo celular con que abrió «Ver mi regalo».
  - Ese botón abre la página del regalo en su navegador y deja guardada una marca (cookie) o su sesión de cliente (`QRUser`).
  - Al escanear la carta, la sesión queda unida a la mesa. Cuando la mesa se paga en el POS, se sabe cuánto gastó la mesa completa.
  - Aviso en el módulo: «🎂 Martina vino a celebrar · Mesa 4 · 4 personas · la mesa gastó $48.200 · usó su postre de regalo».
  - **Ojo:** solo abrir el correo no basta. El píxel de apertura se carga dentro del programa de correo y no puede dejar una marca en el navegador del celular. Por eso hace falta el clic en «Ver mi regalo», el uso del cupón o la compra online. Abrir el correo se mide aparte, como «abrió».
- **Precio (decidido por el dueño)**, según cuántos clientes cumplen años ese mes; sube o baja solo cada mes:

  | Cumpleaños en el mes | Precio /mes + IVA |
  |---|---|
  | Hasta 100 | $4.990 |
  | De 101 a 500 | $19.990 |
  | Más de 500 | $19.990 + $25 por cada uno extra |

  - Ejemplo: en enero cumplen años 84 clientes → $4.990.
  - Si un mes no cumple años nadie, no se paga.
  - El primer mes es gratis.
  - Se cobra al inicio de cada mes por Flow, junto con la mensualidad. Los cumpleaños del mes se conocen de antemano, así que el monto no sorprende.
- **Rentable:** un correo cuesta menos de $1 (Resend), así que el margen supera el 90% en todos los tramos.
- **Sin WhatsApp** (decisión del dueño).
- **Dónde aparece:**
  - En Más módulos, como tarjeta con la etiqueta «Nuevo».
  - En Mi suscripción › Módulos adicionales, como «Según cumpleaños del mes · enero $4.990».
  - Se abre como **modal centrado** con:
    - Precio «Desde $4.990».
    - «Cuánto pagas», con el tramo del mes marcado «tu mes».
    - «Cómo funciona», en 3 pasos: Tú eliges el regalo → Llega el día de su cumpleaños → Te avisamos cuando viene.
    - El ejemplo del aviso.
    - «¿Vale la pena?»: 8 de 84 vienen con 3 amigos → $384.000; pagas $4.990.
    - El botón «Probar gratis un mes».
- **Arreglos que necesita al construirlo** (hoy hay 3 sistemas de cumpleaños y ninguno da un cupón):
  - Unificar la fecha (`QRUser.birthDate`, `LoyaltyMember.birthDate`, `Customer.birthDate`) en la ficha única.
  - El interruptor actual «Email automático de cumpleaños» (`birthdayEmailEnabled`) no envía nada y sus números quedan en 0: reemplazarlo por este módulo.
  - Las automatizaciones de cumpleaños salen a nombre de QuieroComer y sin cupón: reemplazarlas.
  - Corregir la zona horaria del aviso de Loyalty (llega un día antes) y que no pise `LoyaltyProgram.pushMessage`.

**Regla de diseño (v57): panel lateral o modal centrado**
- **Panel lateral (a la derecha):** solo para ver o editar el detalle de una cosa. Por ejemplo: un producto, un modificador, una oferta, un insumo, una receta, un cliente en recuperación, una respuesta de encuesta, y la configuración de una pantalla.
- **Modal centrado:** para conocer, contratar o cambiar algo de la suscripción. Por ejemplo: el detalle de un módulo (en Más módulos o en Mi suscripción) y los planes del punto de venta y de la tienda online («Ver y comparar»).
  - En el celular, el modal sube desde abajo y ocupa casi toda la pantalla.
- Las ventanas chicas de una sola acción (ingreso, retiro, producir, confirmar) siguen siendo el modal chico de siempre.

**Más módulos (v57):** antes solo mostraba los módulos sin activar, con su vitrina. Ahora queda así:
- **Cabecera:** «Suma lo que tu local necesita. Puedes probarlos y quitarlos cuando quieras».
- **«Para sumar a tu local»:** tarjetas en grilla (3 por fila en escritorio, 1 en el celular). Cada una trae ícono en cuadro crema, nombre, una frase de qué hace, precio («$9.900 /mes», o «Desde $4.990 /mes») y «Ver más →». Las nuevas llevan la etiqueta «Nuevo».
- **«Ya en tu plan»:** lista compacta con ícono, nombre, frase, la pastilla «En tu plan» y el precio.
- **Clic en cualquiera:** abre el modal centrado con precio (neto y con IVA), qué hace, qué incluye, dónde se encuentra en el menú y «Agregar a mi plan» o «Quitar de mi plan». Si el módulo tiene vitrina y no está activo, aparece también «Ver cómo se vería con tu carta →».
- **Nota al pie:** «Se cobran por Flow junto a tu mensualidad… Tus planes de punto de venta y tienda online están en Mi suscripción».
- **Direcciones:** `/mas-modulos`, `/mas-modulos/<modulo>` (ej. `/mas-modulos/repartidores`) y `/mas-modulos/mensajes-de-cumpleanos`.
- **Capturas:** `mas-modulos-*`, `modulo-detalle-*`, `modulo-mensajes-de-cumpleanos-*` y `suscripcion-planes-modal-*`.

**Modal de módulo premium (v58, reemplaza el modal simple de v57).** El dueño pidió que fuera «más bonito, atractivo, magnético, tentador». Todos los módulos usan el mismo modal, en Más módulos y en Mi suscripción.
- **Dos columnas en escritorio (940 px, bordes de 26 px, entra con una animación suave):**
  - **Izquierda, fondo degradado crema:** ícono en cuadro blanco, la pastilla «Nuevo» o «En tu plan», el nombre del módulo en ámbar oscuro y una promesa grande (ej. «Que celebren su cumpleaños contigo»). Abajo, una ilustración del módulo funcionando, con datos de ejemplo:
    - Cumpleaños: el correo «¡Feliz cumpleaños, Martina!» con «Ver mi regalo» y el aviso «Martina vino a celebrar · Mesa 4 · 4 personas · gastaron $48.200».
    - Recuperación: el correo con el cupón y el aviso «Joaquín volvió».
    - Apps de delivery: pedidos de Uber Eats, PedidosYa y Rappi llegando con «Nuevo».
    - Repartidores: el mapa con la ruta. Mesas: la grilla de mesas libres y ocupadas con su total.
    - Menú QR: el teléfono con la carta. WhatsApp: el chat. Loyalty: la tarjeta de sellos. Boletas: la boleta electrónica.
  - **Derecha, fondo blanco:** precio grande («$3.900 /mes + IVA»), el precio con IVA y «Se cobra por Flow junto a tu mensualidad». Luego 3 beneficios con ícono y una línea cada uno, el botón grande y, debajo, «Sin permanencia: lo quitas cuando quieras» y «Lo encuentras en el menú en …».
  - **Botón:** «Probar gratis un mes» (módulos nuevos), «Agregar a mi plan», o «Quitar de mi plan» (con borde, sin relleno) si ya está activo. Si el módulo tiene vitrina y no está activo: «Ver cómo se vería con tu carta →».
- **Cumpleaños, además:** los 3 tramos en cajitas (hasta 100 · 101 a 500 · más de 500 = +$25 c/u), con el tramo del mes marcado; «En enero cumplen años 84 de tus clientes: pagarías $4.990. Si un mes nadie cumple años, no pagas», y un ejemplo en verde: «si 8 de tus 84 cumpleañeros vienen con 3 amigos → $384.000 en ventas por $4.990 al mes».
- **Celular:** una sola columna que sube desde abajo: primero la ilustración y la promesa, después el precio, los beneficios y el botón.
- Se cierra con la X, con Esc o tocando afuera. Cada módulo mantiene su dirección (`/mas-modulos/<modulo>`).
- **Capturas:** `modulo-detalle-*` y `modulo-mensajes-de-cumpleanos-*` (regeneradas con v58).

**Prueba gratis de 7 días y carrito (v59, aprobado por el dueño).** Reemplaza el botón «Agregar a mi plan» y el «Probar gratis un mes» de cumpleaños. Se descartó pagar en Flow cada vez que se activa un módulo («cansa»).
- **Todo se puede probar 7 días gratis:**
  - Cada módulo de Más módulos.
  - La **tienda online** (si el local no la tiene).
  - El **punto de venta** (si el local no lo tiene).
  - Cada cosa se prueba **una sola vez por local**. Si ya se probó, el botón dice «Ya usaste tu prueba gratis» y se cobra normal.
- **En Más módulos:**
  - Cada tarjeta muestra la etiqueta verde «7 días gratis» junto al precio.
  - Si el local no tiene tienda online o punto de venta, aparecen también como tarjeta («Desde $19.900 /mes»).
  - La nota al pie dice: «Cada módulo se prueba gratis 7 días, una vez…».
- **En el modal del módulo:**
  - Arriba del precio va la pastilla «Gratis los primeros 7 días».
  - Debajo: «Después, $11.781 al mes con IVA. Si lo quitas antes, no pagas nada».
  - Botón **«+ Añadir al plan»** (ancho justo, alto 46 px, con el signo +), y al lado «Pruébalo 7 días gratis. Sin permanencia».
  - Al hacer clic **no se sale del modal**: el botón pasa a «✓ En tu carrito» (borde ámbar; un clic lo saca del carrito) y aparece el enlace «Revisar y activar (N) →».
  - En tienda online y punto de venta, el modal muestra los planes para elegir (el recomendado viene marcado). Lo que se añade es el plan elegido.
- **Barra del carrito:**
  - Aparece abajo en Más módulos mientras haya algo: «2 en tu carrito · Gratis por 7 días» (o «Hoy pagas $X») y el botón «Revisar y activar».
  - La tarjeta del módulo queda con borde ámbar y la pastilla «✓ En tu carrito».
- **Carrito** (modal centrado, `/mas-modulos/carrito`):
  - **Cada línea:** ícono, nombre y su condición: «Gratis 7 días · después $9.900/mes + IVA», «ya usaste la prueba» con lo proporcional de hoy, o, en cumpleaños, «$0 hoy · se cobra a fin de mes según los cumpleaños». Cada línea tiene una X para quitarla. Debajo va «+ Añadir otro módulo».
  - **Resumen:**
    - «Hoy pagas $X»: solo lo que no está en prueba, proporcional a los días que quedan del mes. El código actual ya cobra así varios ítems en un solo pago (`/api/billing/subscription-pay`).
    - «Tu mensualidad desde el 1 de enero: $A → $B (con IVA, si no quitas lo que estás probando)».
    - Si hay pruebas: «Te avisamos 2 días antes de que termine la prueba (el 11 de diciembre). Si no te convence, lo quitas con un clic y no pagas nada».
  - **El botón según el caso:**
    - Todo en prueba: «✦ Empezar prueba gratis».
    - Hay algo que pagar y el local **tiene pago automático**: «Activar 2 módulos». No pasa por Flow: «Hoy no pagas nada. Los días que quedan de este mes ($7.069) se suman a tu cobro automático del 1 de enero».
    - Hay algo que pagar y **no tiene pago automático**: «🔒 Pagar $7.069 con Flow». Va a Flow y vuelve. Si falla: «No se pudo completar el pago. No te cobramos nada… Tu carrito sigue guardado» (`?pago=error`).
  - **Listo** (`/mas-modulos/carrito?estado=listo`): check con una animación suave de papel picado y «¡Listo! Ya tienes tus 2 módulos nuevos · La prueba gratis termina el 11 de diciembre. Te avisamos por correo 2 días antes». Luego cada módulo con su siguiente paso («Elige el descuento del cupón») y un botón «Configurar →» que lleva a su sección.
- **Durante la prueba:**
  - En «Ya en tu plan» el módulo lleva la pastilla verde «Prueba · quedan 5 días».
  - En su modal aparece «Prueba gratis · quedan 5 días. Termina el 11 de diciembre. Si no lo quitas, sigue activo y se suma a tu mensualidad», con «Abrir Recuperación →» y «Quitar (no pagas nada)».
- **Al terminar la prueba:**
  - Con pago automático, sigue activo y desde ese día se cobra proporcional en el próximo cobro.
  - Sin pago automático, se envía el link de Flow. Si no paga, el módulo se pausa y los datos quedan guardados.
- **Quitar** (`/mas-modulos/<modulo>/quitar`): «¿Quitar Loyalty?».
  - En prueba: «se desactiva ahora y no pagas nada».
  - Pagado: «Sigue funcionando hasta el 1 de enero. Desde ahí tu mensualidad baja de $A a $B. Tus datos quedan guardados». Botones «No, mantener» y «Sí, quitar».
- **Mi suscripción usa las mismas reglas:** si los módulos nuevos están en prueba, el resumen dice «Los módulos nuevos se prueban gratis 7 días. Hoy no pagas nada…» con el botón «Empezar prueba gratis».
- **Direcciones:** `/mas-modulos/tienda-online`, `/mas-modulos/punto-de-venta`, `/mas-modulos/carrito`, `?estado=listo`, `?pago=error` y `/mas-modulos/<modulo>/quitar`.
- **Cambios necesarios en el código al construir:**
  - Hoy la prueba es solo de 7 días para cuentas nuevas (`trialReminderSentAt`). Hay que guardar la prueba **por ítem** (qué se probó y cuándo termina) y avisar 2 días antes.
  - Con pago automático, sumar lo proporcional al próximo cobro en vez de crear un pago en Flow.
  - Cumpleaños se cobra a mes vencido, según los enviados.
- **Capturas:** `mas-modulos-*`, `mas-modulos-con-carrito-*`, `modulo-detalle-*`, `modulo-en-carrito-*`, `carrito-prueba-gratis-*`, `carrito-pago-automatico-*`, `carrito-pagar-con-flow-*`, `carrito-listo-*`, `modulo-en-prueba-*`, `modulo-tienda-online-*` y `modulo-mensajes-de-cumpleanos-*`.

**Fallas del código actual encontradas (arreglar al construir, sin cambiar cómo funciona):**
- Recuperación:
  - `cooldownDays` dice 3 por defecto, pero se fuerza a mínimo 7.
  - `recoveryIncentive.daysInactive` no se usa.
  - `at_risk` y `first_buyer` son código muerto.
  - Revisar si ya se envió algo mira todas las marcas, no solo la del local.
  - Solo se marca como recuperado con pedidos del POS: un pedido online sin cupón no cuenta.
- Encuesta:
  - Se envía al marcar el pedido entregado aunque esté apagada, y sin esperar las horas configuradas.
  - El cron corre 1 vez al día, pero el código asume que corre cada hora.
  - Si el envío falla, no se reintenta.
  - «Email abierto» nunca funciona (falta el píxel, y `track-open` escribe un campo que no existe en `posOrder`).

## Nombres reales y comportamiento del menú (corrección)
- Los nombres del menú son los acordados, sin inventar otros: la sección se llama **Clientes** (no «Todos los
  clientes») y **Mi carta** (no «Productos»). **Reportes** es una sección grande.
- Clientes, Mi carta y Reportes funcionan como Punto de venta: **clic en la sección abre su pantalla principal**
  (Clientes = lista de clientes, Mi carta = tabla de productos, Reportes = Resumen) y despliega debajo solo sus
  subsecciones (Clientes › Recuperación, Satisfacción y reseñas, Cumpleaños; Mi carta › Categorías,
  Modificadores, Ofertas, Tabla de precios, Multi-carta, Horarios; Reportes › Sugerencias y las demás pestañas).
- **Fijados** parte vacío: solo muestra lo que cada persona fija. No se ponen fijados de ejemplo.
- Todo texto debe caber en su caja (nada se sale): filas que se ajustan en dos líneas, tarjetas en vez de tablas
  anchas cuando no hay espacio.

## Recuperación: detalle cliqueable y cupones
- Lista en tarjetas (no tabla ancha). Cada tarjeta: nombre, resultado, encuesta (**estrellas** + motivo),
  cupón (código, %, estado), si respondió el correo y **monto del primer pedido al volver** + canal.
- **Clic abre el detalle**: hace cuánto no venía y su frecuencia; encuesta (estrellas, motivo y **comentario**
  escrito); cupón de recuperación y su estado; **respuesta al correo**; primer pedido al volver (productos,
  monto, canal, fecha, descuento del cupón) y cuánto compró después; botón «Ver ficha del cliente».
- En la ficha del cliente: bloque Recuperación cliqueable (mismo detalle) y bloque **Cupones usados**: todos los
  cupones que usó, de recuperación u otros (bienvenida de la tienda, cumpleaños, ofertas), con pedido, fecha y
  descuento.
- Datos: el «primer pedido al volver» es `RecoveryEnrollment.convertedOrderId`. Falta guardar estrellas y
  comentario de la encuesta de abandono si no se guardan hoy (revisar), las respuestas al correo, y ligar cada
  uso de cupón al cliente y al pedido para «Cupones usados».

## Módulos que quedan como hoy (por ahora)
- **Mapa de mesas del punto de venta** (dic 2026): se mostraron 3 versiones nuevas (plano limpio, sala en vivo y simple) y el dueño no aprobó ninguna. Queda igual que hoy; se retoma otro día.
- **Tienda online** › Pedidos, Cupones, Encuestas, Páginas, Zonas de delivery, Configuración (lo mismo de hoy;
  Clientes y Reportes de la tienda pasan a sus secciones grandes, Acompañamientos a Mi carta).
- **Menú digital** (= Carta QR de hoy) › Analytics, Llamar garzón, Fila virtual, Anuncios, Exportar carta PDF,
  Generar QR, Ajustes. (Cumpleaños → Clientes, Valoraciones → Clientes › Satisfacción, Multi-carta → Mi carta,
  Control → Inventario › Recetas y costos.)
- **Repartidores** (= Motoristas de hoy) › Seguimiento en vivo, Repartidores, Reportes motoristas, Saldo para delivery.
- **Finanzas** › Flujo de caja, Conciliación bancaria, Configuración (categorías, agentes, reglas; la de hoy).

## Configuración (general) y configuración de cada módulo
Regla: **Configuración** (abajo del menú) tiene solo lo que es **del local entero**; cada módulo tiene su propia
subsección «Configuración» con lo que es solo de ese módulo. Las preferencias de la persona van en **Mi perfil**.
Por ahora se reutilizan las pantallas y campos de hoy; solo se mueven y se quitan duplicados.

### Configuración › (clic abre Mi restaurante)
- **Mi restaurante**: logo, nombre, descripción, tipo de local (`profileType`), tipo de cocina (`dietType`);
  dirección con mapa, teléfono, WhatsApp, link de Google Maps; redes (Instagram, TikTok, Facebook, YouTube,
  sitio web); marca: color del local (`cartaAccentColor`), modo de la carta/tarjeta (`cartaColorMode`), link
  público (`slug`, avisa que rompe QR impresos). Hoy: /panel/configuracion/general (parte de datos) +
  campos que solo están en /admin/locales (descripción, sitio web, tipo de local).
- **Horarios**: **un solo horario del local** + cierres programados, con opción de horario distinto por canal
  (tienda, WhatsApp, delivery). Hoy hay 3 fuentes: `orderingBusinessHours`, `ecommerceHours`, `scheduleJson`
  (sin pantalla). Unificar.
- **Sucursales y marcas**: marcas, sucursales, sucursal que prepara los pedidos de la tienda
  (`fulfillmentRestaurantId`), link de marca (`brandSlug`), ocultar sucursal. Hoy solo en superadmin y en Tienda ›
  Web y marca. Ojo: desfase `Restaurant.brandSlug` vs `ecommerceStoreConfig.brandSlug`.
- **Usuarios**: una sola lista de equipo para panel y POS (`TeamMember`): invitar (nombre, correo, rol,
  sucursales, con contraseña o invitación), garzón (`isGarzon`). Sin PIN por ahora.
  Se elimina POS › Configuración › Usuarios (`PosStaff`, lista aparte sin efecto real).
- **Roles y permisos** (nuevo): roles Dueño, Administrador, Cajero, Garzón, Cocina, Visor y roles personalizados.
  Permisos por sección y subsección (Ver / Editar / Sin acceso), incluidas las del POS (Todos, Pedidos, Mesas,
  Caja, Historial, Cocina, Tiempos, Configuración). Hoy: roles ADMIN/VIEWER sin control real en las APIs (un
  VIEWER puede escribir), `menuSections`/`posSections` por persona con claves que no calzan. **Aplicar los
  permisos también en el servidor**, no solo ocultando el menú.
- **Métodos de pago**: una sola lista (efectivo, débito/crédito, transferencia, Webpay, Flow, Mercado Pago, TUU,
  propios) con en qué canal aparece cada uno (POS, Tienda, WhatsApp) y si emite boleta. Hoy hay 3 listas:
  `orderingPaymentMethods`, `ecommerceStoreConfig.paymentMethods`, `centroPedidosConfig.paymentMethods`.
- **Integraciones**: estado de Webpay/Flow/MP/TUU, Uber Direct, PedidosYa, Uber Eats (auto-aceptar; hoy en 2
  lugares), Delifast, deliveryhandroll, **Toteat** (webhook, token, probar, nombres de mesas; hoy en General y en
  POS), **SharkPOS** boletas/facturas y **datos del emisor** (`sharkposEmisor`, hoy sin pantalla), banco Fintoc.
  Las credenciales las sigue cargando el superadmin.
- **Notificaciones**: correo de aviso de pedidos (`orderNotifyEmail`), push en el dispositivo, resumen semanal.

### Mi perfil (desde el menú del usuario, abajo)
Nombre, correo, WhatsApp, contraseña, idioma del panel, resumen semanal (sin PIN por ahora). Hoy /panel/perfil solo
sirve al dueño: los miembros del equipo también deben tener perfil. Se elimina el «modo del panel» (claro/oscuro).

### Configuración de cada módulo (lo que se mueve desde General)
- **Punto de venta › Configuración**: Impresión (hoy duplicada en General), Pedidos (`posMode`,
  `autoDeliverPickup`, Uber/PedidosYa, cargo de servicio, mostrar descripciones, vista del tablero, alertas de
  preparación/retiro, carta compartida), Sonido, Mesas. Toteat → Integraciones; Usuarios → Configuración.
- **Tienda online › Configuración**: tienda (entrega, mínimos, colores/tema, menú del cliente), tiempos (mismo dato
  que los Tiempos del POS: una sola fuente `waitTime*`), pedidos (programados, notas, seguimiento, reintento
  Toteat, anti doble pedido), web y marca (dominio, SEO, pixel, imágenes, privacidad). Horario → Configuración ›
  Horarios; Pagos → Métodos de pago; Avisos → Notificaciones.
- **Pedidos WhatsApp › Configuración**: activar, link, número que recibe, tipo de entrega, mínimo, espera, nota,
  banner, filtros. Horario y pagos salen de Configuración.
- **Menú digital › Ajustes**: vista por defecto, índice de categorías, filtros, idiomas de la carta (hoy solo en
  superadmin), títulos, campanita del garzón, fila virtual (pedir teléfono). `filterBarEnabled` hoy se comparte
  con WhatsApp: separar.
- **Clientes › Satisfacción y reseñas**: botón de reseña (Google o privada), link de Google, premio; encuestas.
- **Loyalty › Tarjeta**: como hoy.
- **Inventario › Configuración**: ingreso manual, precios con IVA, descontar stock por venta, familias (mínimo,
  cantidad a pedir, proveedor), bodegas compartidas y traspasos.
- **Finanzas › Configuración**: categorías, grupos, agentes de compras, reglas automáticas.
- Datos de facturación del plan (razón social, RUT, etc.) → **Mi suscripción**. Se elimina /panel/mi-restaurante.

## Inventario: más ideas de mejora (además de lo anterior)
Lo que ya existe y se aprovecha: compras desde **foto de boleta/factura u hoja de feria** con revisión
(`CompraOrigen`, `IngestaEstado`), **lotes con salida FIFO** (`InsumoLote`, src/lib/bodega/movimientos.ts),
insumos críticos (`esCritico`), rendimiento y precio con rendimiento, orden de conteo, datos bancarios del
proveedor y estado de pago de cada compra, modelo `Merma` sin pantalla, bodega compartida entre locales.
Mejoras:
1. **Recetas conectadas al stock**: hoy hay dos sistemas de ingredientes (Bodega `Insumo` y Control `Ingredient`).
   Unirlos: cada plato de Mi carta tiene receta con insumos de Bodega; **cada venta (POS, tienda, WhatsApp, apps)
   descuenta el stock** y se calcula costo y margen por plato (también visible en Mi carta).
2. **Stock teórico vs real**: el conteo físico compara con lo que debería haber según ventas y mermas, y muestra
   la diferencia en plata.
3. **«Alcanza para N días»** con el consumo promedio; Por comprar se arma solo y se puede **enviar el pedido al
   proveedor por WhatsApp o correo**.
4. **Vencimientos**: agregar fecha de vencimiento al lote y avisar lo que vence esta semana.
5. **Mermas** con pantalla: registrar pérdida con motivo (vencido, se cayó, mal preparado), valorizada.
6. **Historial de precios por insumo** y comparación entre proveedores; alerta cuando un insumo sube.
7. **Compras → Finanzas**: cada compra confirmada es un egreso del flujo de caja y una cuenta **por pagar al
   proveedor** (ya existen estado de pago y datos bancarios).
8. **Agotar en Mi carta automáticamente** cuando un insumo crítico llega a cero (en todos los canales).
9. **Bodega central y traspasos** entre sucursales (Bodega ya tiene varios locales).
10. Productos sin receta (bebidas embotelladas) se descuentan 1 a 1.
11. Todo con el diseño nuevo; conteo cómodo desde el celular.

## Reportes › Delivery y repartidores
- Se **reutiliza tal cual lo que hoy está en el POS** (PosReportesPanel › Delivery) con el diseño nuevo: tabla de
  tiempos por pedido (preparación, en camino, total, costo; ordenable, buscador por nombre o número, detalle del
  pedido), gráfico de tiempos de entrega, gráfico de costo de delivery, **mapa de calor** (DeliveryHeatmap) y los
  reportes de motoristas (entregas por día, resumen por repartidor, reenvíos).
- **Nuevo: gráfico de barras «Tiempo de entrega promedio por día»**:
  - Por defecto **la semana actual** (lunes a domingo); botones «Esta semana» / «Semana pasada» (y sigue el
    filtro de período de Reportes).
  - Una barra por día con el **promedio de minutos** desde que se recibe el pedido hasta que se entrega, con el
    valor sobre la barra. Días que aún no pasan se muestran sin dato («—»); el día de hoy marcado «hoy».
  - Línea punteada con el **promedio del período** (ponderado por cantidad de pedidos), explicada en una
    leyenda arriba (no encima de las barras).
  - Al pasar el mouse (o tocar) una barra: día, promedio, preparación, en camino y cantidad de deliveries.
  - KPIs arriba: tiempo promedio de entrega, preparación, en camino, % dentro del tiempo prometido.
  - Datos: mismos tiempos que ya usa el reporte de Delivery del POS (API pos-orders/report).

## Detalles del prototipo que también son decisión
- **Regla de contenido**: los campos, opciones y datos que muestra el prototipo (sobre todo en Configuración y en
  las configuraciones de cada módulo) son **ilustrativos**. Al implementar se revisa cada pantalla real y se
  conservan **todos sus campos, opciones y comportamiento tal como están hoy**; solo cambia el diseño y el lugar
  donde quedan. Lo único que se cambia a propósito es lo acordado en este documento (unificar duplicados:
  horarios, métodos de pago, tiempos de entrega, impresión/Toteat, staff del POS). Ante duda, manda el código actual.
- El prototipo ya no muestra la cinta roja de caja del POS (solo la ámbar "Falta abrir la caja"); las pestañas
  Todos / Pedidos / Mesas van centradas.
- **Menú completo final** (de arriba abajo; orden actualizado, manda sobre cualquier orden anterior): bloque
  QuieroComer + sucursal · Buscar (Ctrl K) · Fijados (vacío hasta que la persona fije algo) · **Inicio** ·
  **Mi carta** · **Reportes** · *Operación*: Punto de venta, Repartidores · *Canales de venta*: Pedidos WhatsApp,
  Tienda online, Menú digital, App · *Clientes*: Clientes, Loyalty · *Gestión*: Inventario, Finanzas, Más módulos ·
  abajo: Configuración, Mi suscripción, Soporte · usuario.
  - Por qué: arriba y sin título lo que se usa a diario (Inicio, Mi carta, Reportes). Mi carta va arriba porque es
    la base que alimenta a todos los canales (POS, WhatsApp, tienda, menú digital, app). Después el día a día de la
    operación, luego los canales por donde entra la venta, después los clientes y al final la gestión del negocio.
  - Ya no existe el título "Carta": Mi carta queda suelta arriba.
- Un título de grupo (Operación, Canales de venta…) se oculta si la persona no tiene ninguna sección de ese grupo.
- **Los títulos de sección del menú se contraen y expanden** (Fijados, Operación, Canales de venta,
  Clientes, Gestión; Mi carta va suelta, sin título): clic en el título. Contraído muestra una flecha y cuántas secciones esconde; si la página abierta está
  dentro de una sección contraída, esa sola sigue visible. Se recuerda por persona (en el navegador al principio;
  idealmente en su perfil). Con el menú colapsado a íconos no aplica: se ven todos los íconos.
- **Inicio**: saludo, KPIs del día de la sucursal elegida (ventas, pedidos, ticket, mesas ocupadas) y avisos con
  acceso directo (pedidos online por aceptar → POS, mesa que llamó al garzón → Llamar garzón).
- **Loyalty** › Tarjeta, Miembros, Escanear, Notificaciones, Reportes (Miembros existe solo aquí).
- **Más módulos**: lista los módulos que el local no tiene activos; cada uno lleva a su vitrina. Si tiene todos: «Tienes todos los módulos activos 🎉». (Actualizado: los módulos sin activar también se ven en el menú, atenuados con «Activar».)
- **Locales sin todos los módulos**: las columnas de Mi carta, los orígenes de Clientes y las pestañas de
  Reportes muestran solo lo activo; **el menú sí muestra los módulos sin activar, atenuados con «Activar»**, que
  llevan a su vitrina (el prototipo tiene «Simular local: Solo tienda y POS»).
- **POS**: igual que hoy. Pestañas Todos/Pedidos/Mesas con contadores; botón de eventos sin sincronizar; pantalla
  completa (esconde el menú); sin cinta roja de caja abierta (se quitó); aviso ámbar «Falta abrir la caja»; en «Todas» las
  tarjetas muestran la sucursal, Mesas pasa a resumen por sucursal y se esconde «Nuevo pedido»; garzón entra
  directo a Mesas sin pestañas. Botones de Uber/PedidosYa dentro de la tarjeta (no en el pie, para que no se
  apriete). Submenú: Caja y turnos, Historial de pedidos, Cocina (KDS), Tiempos de entrega (franja de una línea
  arriba del POS: Delivery, Retiro y Motoristas, ver «Barra del POS y tiempos»), Configuración (Impresión, Pedidos, Sonido, Mesas).
- **Quién ve qué (ejemplo base)**: Dueño todo; Administrador todo menos Mi suscripción; Cajero: Inicio, POS (Caja,
  Historial, Cocina, Tiempos; sin Configuración del POS), Llamar garzón, Clientes, Cumpleaños, Satisfacción,
  Loyalty (Tarjeta, Miembros, Escanear), pedidos de Tienda y WhatsApp, Seguimiento de repartidores; Garzón solo
  POS › Mesas (sin buscador); Cocina solo KDS.
- **Celular**: el menú pasa a cajón con la hamburguesa en la barra del POS, sin barra inferior.
- **Escritorio**: menú contraíble a íconos (botón o tecla `[`); al contraer, los grupos se abren como flotantes.
- **Ingreso**: una sola entrada en `/entrar` (correo + contraseña o Google) → directo a la app (Inicio, con su última sucursal). `/panel/login` y
  `/pos/login` redirigen ahí. Cada persona entra con su propio usuario (sin PIN por ahora). El POS instalado sigue funcionando sin internet.
- **Búsqueda Ctrl K**: pantallas y acciones (Nuevo pedido, Cerrar caja, Crear cupón, Configurar impresora).

## Inicio, primer ingreso, login y lanzamiento (aprobado por el dueño)
**Inicio es la primera pantalla que ve todo el mundo**, incluidos los restaurantes que se registren solos en el
futuro desde `quierocomer.com` (al activar su cuenta entran directo a Inicio). Tiene dos modos:
- **Cuenta recién creada** (mientras no complete la configuración o no tenga ventas reales):
  - Bienvenida con su nombre, «Cuenta activada» y un anillo con el % listo.
  - **Primeros pasos: SOLO 4, para no espantar** (decisión del dueño, dic 2026). Cada uno con tiempo estimado,
    «Empezar» en el siguiente e «Ir» en el resto, y se marcan solos al completarse:
    1. Datos de tu restaurante: nombre, dirección, teléfono e Instagram. Los datos del dueño ya los tenemos.
    2. Cambia los productos de ejemplo por los tuyos.
    3. Define tus horarios.
    4. Haz un pedido de prueba.

    **Lo que ya NO va aquí:**
    - Logo y portada: son opcionales y no van como paso. Se suben en Configuración.
    - Invitar al equipo: está en Configuración › Usuarios.
    - Medios de pago y zonas de delivery: pasan a los primeros pasos de Tienda online (ver abajo).
  - Bajo el texto de bienvenida va el **botón del recorrido**: tarjeta blanca con borde ámbar suave, círculo ámbar
    con ▶ blanco, «¿Primera vez? Haz el recorrido» y debajo «2 minutos, paso a paso, sobre tu propia app», con › a
    la derecha. Nunca se parte la flecha a otra línea. Sin reloj ni brújula.
    Por eso el recorrido ya no se repite en «Te ayudamos».
  - **Así te ven tus clientes**: vista previa (celular) de su Tienda online, Menú digital y tarjeta de Loyalty, con
    «Ver como cliente ↗», «Copiar link» y «Descargar QR» (menú digital). Solo los módulos que tenga.
  - **Te ayudamos**: WhatsApp de soporte y agendar llamada.
  - **Tu negocio de un vistazo**: el **mismo resumen que el Inicio de un local con ventas**, con datos de ejemplo,
    dentro de un recuadro punteado con la etiqueta «Ejemplo» y el texto «Así se verá tu Inicio cuando empieces a
    vender». Incluye 4 KPIs, Ventas por hora, Lo más vendido hoy, Ventas por canal y Sugerencia de hoy, para que el
    dueño vea desde el primer día lo que va a ganar.
- **Local con ventas**: saludo según la hora, fecha y sucursal · KPIs del día comparados con el mismo día de la
  semana pasada (ventas, pedidos, ticket, mesas) · **Ventas por hora** (hoy; tooltip con el mismo día de la semana
  pasada) · **Requiere tu atención** (pedidos por aceptar, caja, stock bajo, reseñas sin responder, clientes por
  recuperar, mesas abiertas hace mucho), cada uno con su botón · ventas por canal · lo más vendido hoy ·
  **Sugerencia del día** (de Reportes › Sugerencias) · **Tus links** con ↗. Cada bloque respeta permisos y módulos.
- Si al local con ventas le falta algún paso de configuración, se muestra un aviso chico, no la lista completa.

**Primeros pasos de cada módulo** (decisión del dueño: cada módulo tiene los suyos, no todos en Inicio)
Capturas: `primeros-pasos-modulo-{escritorio,celular}.png` y `primeros-pasos-modulo-oculto-celular.png`.
- **Cuándo aparecen:** la primera vez que se entra a un módulo activo, o justo después de activarlo desde su vitrina.
  Se ven arriba de **todas las pantallas de ese módulo** hasta completarlos o esconderlos. Nunca bloquean nada.
- **Diseño:**
  - Tarjeta blanca de hasta 860 px con el ícono del módulo, «Primeros pasos de tu tienda online», «1 de 4 listos»
    y una barra de avance ámbar.
  - Lista de pasos con círculo para marcar, título y explicación corta. «Empezar» (ámbar, texto blanco) en el
    siguiente e «Ir» en el resto.
  - «Ocultar» la achica a una pastilla «🛍️ Primeros pasos de tu tienda online · 1 de 4 ›», que la vuelve a abrir.
  - Al terminar: «🎉 ¡Listo! Ya configuraste tu tienda online» con Cerrar, y no vuelve a aparecer.
  - Se guarda por restaurante y módulo en la base: pasos hechos, oculto o cerrado.
- **Pasos de cada módulo:**
  - **Tienda online:** elige cómo te pagan · marca tus zonas de delivery · revisa tiempos y horario de pedidos ·
    comparte el link de tu tienda.
  - **Menú digital:** elige qué se ve en tu menú · descarga los QR de tus mesas · pruébalo escaneando un QR.
  - **Loyalty:** diseña tu tarjeta · define el premio · imprime el QR para tu mesón · suma tu primer sello de prueba.
  - **Pedidos WhatsApp:** conecta tu número · escribe tu mensaje de bienvenida · haz un pedido de prueba.
  - **Repartidores:** agrega a tus repartidores · define cuánto les pagas · asigna tu primer pedido.
  - **App:** revisa cómo se ve tu app · prepara tu primera notificación.

**Inicio en celular (≤600px), aprobado tal cual** (capturas `inicio-*-celular.png`):
- **Ambos modos:** KPIs en grilla de 2×2 con la comparación corta (**«▲ 12% vs mié. pasado»**, nunca partida en
  dos líneas; en escritorio dice «vs el miércoles pasado»). Nada se sale de su caja ni se corta a la mitad.
- **Local con ventas, orden en celular** (lo urgente primero): saludo → KPIs → **Requiere tu atención** →
  **Sugerencia de hoy** → Ventas por hora → Ventas por canal → Lo más vendido → Tus links. En escritorio se mantiene
  el orden de dos columnas.
  - Ventas por hora: «Ver reporte» queda en la misma línea del título; se quita el texto «pasa el mouse…»
    (en celular se toca la barra).
  - **Tus links**: cada uno a todo el ancho (nombre + link cortado con «…» + ↗ a la derecha).
- **Cuenta recién creada:**
  - El anillo de % se cambia por una **barra de progreso** ámbar bajo el texto: «1 de 4 pasos listos · 25%».
  - **Primeros pasos**: se muestra el siguiente (destacado, con «Empezar») y los 2 que siguen; los listos y el
    resto se esconden tras el botón **«Ver los 4 pasos»** (y «Ver menos»).
  - **Así te ven tus clientes**: carrusel horizontal con imán (cada tarjeta 84% del ancho, se ve asomar la
    siguiente), en vez de apilar las 3 vistas.

**Datos de ejemplo al crear una cuenta** (para que vea cómo se ve cada cosa desde el primer minuto):
- Se crean **5 productos** (con categoría, precio y foto genérica) y **2 clientes**, todos marcados como ejemplo
  (campo en la base, p. ej. `isExample`) y con la etiqueta **«Ejemplo»** en Mi carta, Clientes, la tienda, etc.
- La **tienda online y el menú digital funcionan con esos productos** y se pueden pedir (pedido de prueba).
- Los ejemplos y los pedidos de prueba **no cuentan** en Reportes, Finanzas, caja ni inventario.
- Botón **«Borrar ejemplos»** (en Inicio, Mi carta y Clientes) que los elimina todos de una vez.

**Ver como cliente (↗)**: en el menú, al lado de **Tienda online, Menú digital y Loyalty**, va un ícono chico de
flecha hacia afuera que abre en otra pestaña lo que ve el cliente (su link real). También en Inicio.

**Loyalty, Repartidores (hoy «Motoristas») y Finanzas quedan exactamente igual que hoy** en lo que hacen; solo se
pasan al diseño nuevo. Loyalty ya existe: **sin la etiqueta «Nuevo»**. Tienda online y Menú digital igual: mismo
funcionamiento, diseño nuevo, revisados con el protocolo de migración.

**Cargando**: velo blanco semitransparente que bloquea la pantalla y al centro el **spinner del POS** (círculo sin
relleno que gira: borde 3px `#ECEAE5` con la parte de arriba ámbar `#DE7C00`, como en `OrdersBoard.tsx`). Un solo
componente para toda la app. **Error**: tarjeta al centro con mensaje humano («No pudimos cargar X… tus datos
están a salvo»), «Reintentar», «Ir a Inicio» y un código corto para soporte.

**Avisos (campanita): por ahora NO.** Se verá más adelante.

**Mi perfil** (desde el menú del usuario): foto (opcional), nombre, nombre de usuario, correo, teléfono; seguridad:
cambiar contraseña, conectar Google; preferencias: idioma, resumen semanal por correo.

**Login nuevo** en `quierocomer.com/entrar`, diseño serio y premium acorde al rediseño (nada del fondo «desierto»
actual del panel y POS):
- Izquierda: logo QuieroComer, «Entra a tu restaurante.», **Continuar con Google**, «o con tu correo», correo, contraseña con
  «Mostrar», **«¿Olvidaste tu contraseña?»**, «Mantener la sesión iniciada», botón Entrar; abajo solo
  «¿Aún no tienes cuenta? Crea tu restaurante gratis».
- **Sin «Entra con tu PIN»**: todos entran con su usuario (correo) y contraseña, o con Google. El PIN todavía no
  se trabaja; no se muestra en el login.

**PIN: fuera por ahora, de TODAS partes** (decisión del dueño). El PIN no existe hoy como funcionalidad, así que no
aparece en ningún lado: ni en el login, ni en el menú del usuario («Cambiar de usuario» y «Cambiar mi PIN» se
quitaron), ni en Usuarios (ni «PIN activo» ni «PIN de 4 dígitos» al invitar), ni en Mi perfil, ni en Primeros
pasos («Invita a tu equipo: agrega a tus cajeros y garzones para que cada uno entre con su propio correo y contraseña»). **A futuro** quizás se agregue, pensado
para el POS: que garzones y cajeros puedan configurar su PIN para cambiar de usuario rápido en la caja o entrar a
las mesas. Cuando se haga, se diseña aparte; no se construye nada de PIN en esta migración.
- **Sin título «Hola de nuevo»**: arriba solo el logo QuieroComer y debajo «Entra a tu restaurante.» (chico, gris).
- **Logo sutil, sin pelear con el resto** (pedido del dueño: que se note, pero no demasiado imponente):
  - Computador: cuadro ámbar de 38px con sombra ámbar leve y «QuieroComer» en 21px negrita, arriba del formulario
    y alineado a la izquierda con él.
  - Celular: **al centro**, cuadro de 50px y «QuieroComer» de 22px debajo; el subtítulo y los títulos de las otras
    vistas («Recupera tu contraseña», «Revisa tu correo») también centrados. Campos y botones a todo el ancho.
  - El pie (quierocomer.com/entrar · Términos · Privacidad) va centrado.
- **Sin «¿Dónde trabajas hoy?»**: al entrar (correo o Google) se pasa **directo al sistema**, a Inicio, con la
  última sucursal que usó esa persona (o la primera a la que tiene acceso). La sucursal se cambia después desde el
  menú. No hay pantalla intermedia de elegir sucursal.
- **Panel derecho (solo computador), llamativo**: fondo **ámbar intenso en degradé** (#F3A73F → #E58A12 → #C46C00)
  con una trama de puntos blancos muy suave arriba y un brillo cálido abajo a la derecha. Título blanco grande
  «Todo tu restaurante, en un solo lugar.» y subtítulo «Punto de venta, tienda online, menú digital, clientes y
  reportes. Conectados y en tiempo real.». Debajo, una **ventana de la app en miniatura** (menú lateral con Inicio
  activo, «Buenos días, Javiera», KPIs Ventas de hoy y Pedidos, gráfico de barras ámbar que crece al cargar) y
  tarjetas blancas flotando suavemente alrededor: «Nuevo pedido #5555» (punto verde), tarjeta Raíz Club con sellos y
  «🛵 Delivery 45 min». Al final, pastillas blancas translúcidas con los canales: Punto de venta · Tienda online ·
  Menú digital · WhatsApp · Loyalty. Las animaciones se apagan si el sistema pide menos movimiento.
- Recuperar contraseña: correo → «Revisa tu correo». Después de entrar: directo a Inicio, sin elegir sucursal.
- **Todos los links viejos** (`/panel/login`, `/pos/login`, `/panel/...`, `/pos/...`) llevan a la nueva app/login.
- **Decidido**: `/login` **se queda como está** (ingreso de comensales, `src/app/(main)/(auth)/login`). El ingreso
  de los restaurantes es **`quierocomer.com/entrar`** (confirmado por el dueño). Donde este documento diga
  `/login` para el ingreso del restaurante, es **`/entrar`**.

**Lanzamiento: a todos a la vez**, de noche, después de que cierren los locales (desde las 22:00). Los comensales
no notan nada (carta QR y tiendas siguen iguales); cambia solo lo que ven los restaurantes al entrar.
- Al primer ingreso después del cambio, cada usuario ve **una sola vez** el aviso «✨ Nuevo diseño · Renovamos
  QuieroComer» (lo hicimos con mucho cariño, tus clientes siguen viendo todo igual, y 4 novedades) con el botón
  **«Ver el nuevo inicio»**, que lo lleva a Inicio.
- **Quiénes lo ven:** los **clientes actuales** (restaurantes que ya usaban QuieroComer), cada persona de su equipo,
  la primera vez que entran después del lanzamiento. Sale **justo después de entrar** (ya no hay elegir sucursal),
  sobre Inicio, después del cargando. Los restaurantes **nuevos** que se registren después no lo ven (para ellos no
  hay «antes»; ven Inicio en modo cuenta recién creada).
- **Una sola vez por persona:** al cerrarlo (botón o ✕) se guarda en la base que ya lo vio (p. ej. un campo
  `seenRedesignAt` en el usuario/miembro del equipo), así no vuelve a salir aunque entre desde otro computador o
  celular. No se guarda solo en el navegador.
- Captura de referencia: `aviso-diseno-nuevo-escritorio.png` y `aviso-diseno-nuevo-celular.png`.

## ⚠️ CADA PÁGINA TIENE SU PROPIA DIRECCIÓN (regla del dueño, obligatoria en TODAS)
**Todo lo que se ve en pantalla tiene que estar en la dirección de arriba del navegador**, para que el botón
**Atrás** vuelva exactamente a lo que estaba viendo, y se pueda recargar, guardar o compartir el link:
- Cada sección y subsección: `/reportes`, `/reportes/delivery-y-repartidores`, `/mi-carta/ofertas`,
  `/clientes/123` (ficha), `/configuracion/horarios`, `/activar/tienda-online` (vitrinas)…
- **Pestañas** dentro de una página: también en la dirección (p. ej. `/punto-de-venta?vista=mesas`).
- **Filtros, fechas, búsquedas, orden y página de una tabla**: en la dirección como parámetros
  (p. ej. `/reportes/ventas?desde=2026-12-01&hasta=2026-12-07&sucursal=providencia&canal=tienda`,
  `/clientes?buscar=andrea&orden=gasto`). Al cambiar un filtro cambia la dirección; Atrás vuelve al filtro anterior.
- **Modales y paneles que son «una pantalla»** (ficha de cliente, detalle de pedido, editar producto) también
  tienen dirección (`/punto-de-venta/pedido/5555`, `/mi-carta/producto/88`). Los avisos chicos y menús no.
- Abrir un link directo lleva a esa misma vista (si la persona tiene permiso; si no, a Inicio con un aviso).
- Nada de pantallas que cambian «por dentro» sin cambiar la dirección. Se revisa en **cada** pantalla al construirla.
- En Next.js: rutas reales por sección (`app/(app)/reportes/delivery/page.tsx`…) y `useSearchParams` / `router.push`
  para filtros y pestañas (leer la guía de `node_modules/next/dist/docs/` antes, esta versión de Next cambia cosas).
- El prototipo ya lo hace (con `#/…`): la dirección actual se ve arriba del panel «Ver propuesta», y Atrás/Adelante
  del navegador funcionan.

## Los diseños aprobados se construyen TAL CUAL (regla del dueño)
- El prototipo (`docs/diseno/app-unificada-prototipo.html`) y las capturas (`docs/diseno/capturas/`) son la
  **referencia visual exacta**. La app real debe verse **igual**: mismos textos, colores, tipografías, tamaños,
  espaciados, bordes, sombras, íconos, orden y comportamiento. **Sin ningún cambio** salvo que el dueño lo apruebe.
- Al construir cada pantalla: abrir el prototipo en esa pantalla, copiar valores exactos del CSS del prototipo y
  comparar lado a lado con la captura antes de mostrarla (escritorio 1440 px y celular 390 px).
- Única excepción: el contenido de ejemplo (campos y datos) se reemplaza por los reales, según la regla de contenido.
- Capturas guardadas (escritorio y celular): Inicio (local con ventas y cuenta nueva), login, olvidé mi contraseña,
  aviso de diseño nuevo, ver como cliente, error, cargando, vitrinas de los 6 módulos, Más módulos.
- Los avisos emergentes (toasts) son **blancos** con borde ámbar a la izquierda (nada negro).
- **Nada negro: donde hoy hay negro, va gris oscuro** — token `--dark: #57534E` (gris cálido; texto blanco encima
  se lee bien). Ya cambiado en el prototipo: contadores de las pestañas Todos/Pedidos/Mesas, botón «Entregado»,
  sector activo del plano de mesas, tooltips de gráficos, avatar de la dueña, ícono de «Todas las sucursales» y
  avatares de la ficha. Única excepción: logos de marcas ajenas (p. ej. Uber) con su color oficial.
  El texto principal sigue siendo `#17160F` (eso es tinta, no fondo).
- **Revisión obligatoria en cada pantalla que se construya**: buscar y cambiar cualquier fondo negro o casi negro
  (`#000`, `#111`, `#18181b`, `#1c1b19`, `#4B5563`, `bg-black`, `bg-gray-800/900`, `slate`…) por `--dark`, y
  revisar estos detalles finos (contraste, colores sueltos, cosas que no calzan) aunque nadie los pida.

## Vitrina de módulos sin activar (aprobado por el dueño)
Si el local no tiene un módulo (Tienda online, Menú digital, Pedidos WhatsApp, App, Loyalty, Repartidores), ese
módulo **se ve en el menú en su lugar, atenuado y con una pastilla «Activar»**; no se puede usar, pero al entrar se
abre una **vitrina** para tentarlo, estilo Apple adaptado a nuestro diseño:
1. **Portada**: ícono del módulo (cuadro ámbar con degradado), nombre en mayúsculas, **titular grande** (p. ej.
   «Tu tienda online, con tu marca.»), bajada corta, botón **«Activar <módulo>»** y «Hablar con nosotros»; letra
   chica: «Se suma a tu plan · precio y condiciones en Mi suscripción».
2. **Escenario en vivo**: fondo ámbar suave con un **celular grande que muestra su propio local** («Así se vería,
   con tu carta de hoy · <su local>»: su logo, su nombre y **sus productos reales de Mi carta**), con pestañas
   para cambiar de pantalla y dos tarjetas flotando con lo que pasaría (pedido nuevo, pago aprobado…).
3. **Todo lo que trae**: 6 tarjetas con ícono, título y una línea.
4. **Se conecta con todo**: cadena Mi carta → módulo → Punto de venta → Clientes → Reportes (el módulo resaltado).
5. **Listo en 3 pasos**.
6. **Cierre**: «Activa <módulo> hoy.» con el botón de activar.
- **Activar** abre una confirmación (usa tu carta de Mi carta, se suma a tu suscripción, lo desactivas cuando
  quieras) → «Activar ahora» → el módulo queda activo al tiro, el menú se actualiza y aparece «¡Listo! … quedó activo».
- Solo dueño y administrador ven las vitrinas; cajeros y garzones no ven módulos sin activar.
- Contenido de cada vitrina (en el prototipo, objeto `UP`):
  - **Tienda online** — pestañas Carta · Carrito · Seguimiento; trae: tu propio link (o dominio propio), directo al
    POS, pago online, zonas de delivery, cupones, tus clientes en su ficha.
  - **Menú digital** — Carta · Plato · Llamar garzón; trae: QR por mesa, siempre al día, llamar al garzón, fila
    virtual, anuncios, estadísticas.
  - **Pedidos WhatsApp** — Conversación · Carta · En el POS; trae: carta en el chat, llega completo, directo al POS,
    delivery o retiro, mismos precios y ofertas, clientes guardados.
  - **App** — Pantalla de inicio · Notificación · Pedido; trae: tu logo, notificaciones, repetir pedido, loyalty
    incluida, directo al POS, clientes que vuelven.
  - **Loyalty** — Tarjeta · Premio · Cumpleaños; trae: en la billetera, sellos automáticos, premios a tu medida,
    cumpleaños, escáner en caja, miembros.
  - **Repartidores** — Mapa · Repartidor · Reporte; trae: seguimiento en vivo, asignar desde el POS, tiempos de
    entrega, saldo de cada uno, reportes de repartidores, mapa de calor.
- **Ojo al implementar**: confirmar con el código que cada beneficio que se promete existe de verdad (no prometer
  nada que el módulo no haga) y cómo se cobra/activa hoy (planes y flags en Mi suscripción, ver «Hallazgos»).

## Migración sección por sección (regla, aplica a TODAS sin excepción)
**Toda** la app pasa al diseño nuevo al 100%, no solo lo que se dibujó en el prototipo: también Mi suscripción,
Soporte, Mi perfil, el login, y cada subpantalla de cada módulo (Tienda online, Menú digital, Pedidos
WhatsApp, App, Repartidores, Finanzas, Loyalty, Más módulos…). No puede quedar ninguna pantalla con el estilo viejo.

Cada sección se migra de a una, con este protocolo:
1. **Inventario de lo que tiene hoy**: abrir el código y la pantalla actual y listar cada campo, botón, filtro,
   pestaña, modal, mensaje, estado (vacío, cargando, error), permiso y acción. Nada se pierde (ver regla de
   contenido en «Detalles del prototipo»).
2. **Revisar y mejorar**: proponer mejoras de orden, textos, agrupación y uso (lo que sobra, lo duplicado, lo
   que confunde). Si la sección no está en el prototipo, se dibuja primero ahí y se aprueba antes de programarla.
3. **Rehacer con el diseño nuevo**: solo tokens y componentes base (KPI, `box2`, `prow`, pills, `rtabs`, `sw`,
   modales, toasts), los mismos en todas las secciones para que todo sea **uniforme**: misma cabecera de página,
   mismos botones, mismas tablas, mismos formularios, mismos estados vacíos.
4. **Revisión en detalle**: escritorio y celular, cada rol, módulo apagado/sin plan, datos vacíos y datos largos;
   sin restos oscuros, sin CSS viejo, sin textos fuera de su caja, botones en su línea.
5. **Mostrar al dueño** las capturas antes de darla por terminada; después, borrar la pantalla vieja y redirigir
   su link al nuevo.

Lista completa a migrar (marcar al terminar cada una): Inicio · Mi carta (todas sus subsecciones) · Reportes (todas
las pestañas) · Punto de venta (dentro del layout, conserva su diseño) · Repartidores · Pedidos WhatsApp · Tienda
online · Menú digital · App · Clientes · Loyalty · Inventario · Finanzas · Más módulos · Configuración (general y de
cada módulo) · **Mi suscripción** (planes, módulos, facturación y datos de facturación) · Soporte · Mi perfil ·
Login `/entrar` (sin PIN ni elección de sucursal) · avisos, buscador Ctrl K, toasts y modales globales.

**Nota «Hoy está en…» del prototipo**: el recuadro punteado al final de cada pantalla del prototipo es **solo una
nota para el equipo** (dice en qué parte de la app actual vive hoy esa pantalla, para no perder nada al migrar).
**No se construye ni se muestra en la app real** y no sale en las capturas.

## Checklist de implementación (no olvidar)
1. Tokens y componentes del diseño nuevo una sola vez; quitar modo oscuro del panel y CSS viejo.
2. Layout único con el menú nuevo (selector de sucursal global, usuario, Ctrl K, contraer, cajón móvil).
3. POS dentro del layout sin cambiar su diseño; sacar hamburguesa/logo/selector; rescatar «Dividir cuenta»
   antes de borrar /pos/cobro; arreglar PrepAlertWatcher y el enlace a /pos/caja antigua.
4. Login único `/entrar` (con Google y «¿Olvidaste tu contraseña?»), sesión validada (`panel_token`), permisos por rol aplicados en el servidor;
   proteger /api/pos/* y /api/flujo/*.
5. Configuración general + configuración por módulo; unificar horarios, métodos de pago y tiempos; Mi perfil.
6. Mi carta por canal (visibilidad y precio por canal, ofertas por canal) — requiere cambio de datos.
7. Clientes únicos: cookie en todos los canales (loyalty y WhatsApp incluidos), unión por correo/teléfono,
   `guestId` en el link a tiendas con dominio propio, ficha con línea de tiempo, cupones usados, privacidad.
8. Recuperación: separar encuesta y cupón, guardar respuestas al correo, estrellas/comentario, compras después.
9. Reportes como sección grande + Sugerencias (reglas primero, IA después).
10. Inventario con recetas unidas al stock, mermas, vencimientos, por comprar automático, compras → Finanzas.
11. Finanzas e Inventario solo en Evolución y Expande (ver «Revisión final»); en los demás planes, vitrina con prueba de 7 días.
12. Limpiar pantallas viejas y huérfanas listadas en «Hallazgos».
13. Revisar cada pantalla en escritorio y celular: nada oscuro, nada de CSS viejo, nada que se salga de su caja.
14. Migrar **todas** las secciones con el protocolo de «Migración sección por sección», incluida Mi suscripción;
    ninguna queda con el diseño viejo.
15. **Cada página, pestaña y filtro con su propia dirección** (ver la regla ⚠️); probar Atrás en cada pantalla.

# 004 · App unificada (panel + POS) con menú lateral tipo Notion

Estado: **diseño aprobado** (3 dic 2026). Prototipo de referencia: `docs/diseno/app-unificada-prototipo.html`
(ábrelo en el navegador; es la versión 6 aprobada).

## Qué se decidió
- Un solo QuieroComer: panel y POS en la misma app, con un solo ingreso en `/entrar` (`/login` es de comensales).
- **Menú lateral blanco tipo Notion**, acento amber (#F4A623 / POS #DE7C00). Grupos que se abren y contraen,
  Fijados, búsqueda Ctrl K, se contrae a íconos (tecla `[`) y en celular pasa a cajón con hamburguesa.
- **Parte de arriba (opción A, estilo Notion):** logo Q + «QuieroComer» y debajo, con un punto de color,
  lo que está seleccionado (sucursal, «Todas · {marca}» o «Todas las sucursales»). Clic abre «Cambiar sucursal»:
  Todas, grupos por marca con «Todas {marca}», cada sucursal con color, pedidos activos y check; «Agregar sucursal».
  El botón para esconder el menú solo aparece al pasar el mouse y tiene su propio espacio (no tapa el texto).
- **La sucursal cambia toda la app**, no solo el POS.
- **Usuario abajo del menú:** avatar, nombre y rol. Clic abre menú con nombre, correo, rol y sucursal;
  «Cambiar de usuario» (PIN), «Cambiar mi PIN» y «Cerrar sesión».
- **El POS se ve exactamente como hoy.** Clic en «Punto de venta» abre el POS al lado con sus pestañas
  Todos / Pedidos / Mesas, aviso de caja, buscador, «Nuevo pedido», tarjetas y plano. Solo se van del POS
  la hamburguesa, el logo y el selector de sucursal (pasan al menú).
- Bajo «Punto de venta» se despliegan sus secciones: Caja y turnos, Historial de pedidos, Reportes,
  Cocina (KDS), Tiempos de entrega (popover) y Configuración (Impresión, Pedidos, Toteat, Sonido, Mesas, Usuarios).
  Carta sale del POS: se edita en Mi carta.
- Roles: el menú solo muestra lo que cada persona puede usar (garzón: solo POS en Mesas).

## Pendiente
- Definir las secciones principales del menú (arquitectura de información final).

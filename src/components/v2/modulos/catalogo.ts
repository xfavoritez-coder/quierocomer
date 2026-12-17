// Catálogo de módulos para «Más módulos» y las vitrinas (decisión 004 · «Vitrina de módulos sin activar» y v57-v58).
// Precios: vienen SIEMPRE de /api/billing/subscription-data (pricing.ts del superadmin). Aquí solo va el texto,
// el ícono y cómo se sabe si el local ya lo tiene. Cada beneficio de este archivo se revisó contra el código
// (ver el informe de la tarea): lo que el producto no hace se quitó o se reformuló.
import type { LucideIcon } from "lucide-react";
import { aplicarPrecios, modulo as moduloCat } from "@/lib/precios/catalogo";
import { Store, QrCode, MessageCircle, Smartphone, Gift, Bike, ShoppingBag, UtensilsCrossed, FileText, Receipt, Sparkles, Package, TrendingUp, Megaphone, CalendarDays } from "lucide-react";

export type ModId =
  | "tienda-online" | "menu-digital" | "pedidos-whatsapp" | "app" | "loyalty" | "repartidores"
  | "apps-de-delivery" | "mesas" | "recuperacion-de-clientes" | "boletas-electronicas" | "punto-de-venta" | "inventario" | "finanzas" | "reservas";

/** Con qué ítem del catálogo de precios se cobra. `null` = no tiene precio publicado (se activa conversando). */
export type Cobro = { tipo: "addon"; id: string } | { tipo: "plan"; cat: "tienda-online" | "__plans" } | null;

export type Beneficio = [titulo: string, linea: string];
export type ModDef = {
  slug: ModId;
  nombre: string;
  icon: LucideIcon;
  cobro: Cobro;
  /** Id del grupo en el menú v2: si el local no lo tiene, el grupo lleva a su vitrina. Solo los que tienen vitrina. */
  grupo?: "online" | "menudig" | "whatsapp" | "app" | "loyalty" | "delivery" | "pos" | "inventario" | "finanzas" | "campanas" | "reservas";
  pitch: string;
  /** Dónde queda en el menú una vez activo. */
  donde?: string;
  /** A dónde lleva «Abrir …» cuando está activo. */
  abrir?: string;
  /** Promesa grande y 3 beneficios del modal (v58). */
  promesa: string;
  ben: [string, string, string][]; // [emoji, título, línea]
  vitrina?: VitrinaDef;
};

export type VitrinaDef = {
  h: string;
  sub: string;
  /** Frase corta para la confirmación de «Activar». */
  t: string;
  tabs: string[];
  fc: [string, string][];
  feats: [string, string, string][];
  flow: string[];
  hl: string;
  steps: [string, string][];
};

export const MODS: ModDef[] = [
  {
    slug: "tienda-online", nombre: "Tienda online", icon: Store, cobro: { tipo: "plan", cat: "tienda-online" }, grupo: "online",
    pitch: "Tu propia tienda para recibir pedidos de delivery y retiro, sin comisiones.", donde: "Tienda online", abrir: "/panel/ecommerce/pedidos",
    promesa: "Tu propia tienda, sin comisiones",
    ben: [["🏪", "Con tu marca", "Tus clientes piden en tu link, sin pasar por las apps."], ["🛵", "Delivery y retiro", "Tú defines zonas, costos y horarios."], ["💳", "Pagan online", "Con Webpay, Mercado Pago o Flow."]],
    vitrina: {
      h: "Tu tienda online, con tu marca.",
      sub: "Tus clientes piden delivery o retiro desde tu propio link, con la carta que ya tienes en Mi carta. Cada pedido llega directo a tu punto de venta.",
      t: "Pedidos de delivery y retiro con tu propio link",
      tabs: ["Carta", "Carrito", "Seguimiento"],
      fc: [["Nuevo pedido #1044", "Tienda online · Delivery"], ["Pago online aprobado", "#1044 · pagado con Webpay"]],
      feats: [
        ["🔗", "Tu propio link", "quierocomer.com/ecommerce/tu-local, o tu propio dominio si ya tienes uno."],
        ["🧾", "Directo al punto de venta", "Los pedidos llegan solos al POS. Nadie tiene que traspasar nada."],
        ["💳", "Pago online", "Tus clientes pagan al pedir con Webpay, Mercado Pago o Flow."],
        ["🗺️", "Zonas de delivery", "Tú decides hasta dónde llegas y cuánto cobras en cada zona."],
        ["🎟️", "Cupones", "Descuentos para atraer clientes nuevos o recuperar a los que no vuelven."],
        ["👥", "Tus clientes, tuyos", "Cada pedido queda en los clientes de tu tienda, con todo su historial."],
      ],
      flow: ["Mi carta", "Tienda online", "Punto de venta", "Clientes", "Reportes"], hl: "Tienda online",
      steps: [["Elige tu plan", "Según cuántos pedidos recibes al mes. Sin comisión por venta."], ["Revisa tu carta", "Elige qué productos se muestran en la tienda y a qué precio."], ["Comparte tu link", "En Instagram, WhatsApp y Google. Y a recibir pedidos."]],
    },
  },
  {
    slug: "menu-digital", nombre: "Menú digital", icon: QrCode, cobro: { tipo: "addon", id: "carta-qr" }, grupo: "menudig",
    pitch: "Tu carta en el celular del cliente: con fotos, filtros y en varios idiomas.", donde: "Menú digital", abrir: "/panel/qr",
    promesa: "Tu carta en el celular de cada mesa",
    ben: [["🔳", "Escanean y ven tu carta", "Con fotos y filtros (vegano, sin gluten), siempre al día."], ["🔔", "Llaman al garzón", "Desde la carta, sin levantar la mano."], ["📊", "Sabes qué miran", "Qué platos se ven más y a qué hora."]],
    vitrina: {
      h: "Tu carta, en el celular de cada mesa.",
      sub: "Tus clientes escanean el QR y ven tu carta con fotos, siempre al día. Llaman al garzón con un toque.",
      t: "Tu carta con QR, llamar al garzón y fila virtual",
      tabs: ["Carta", "Plato", "Llamar garzón"],
      fc: [["Mesa 4 llamó al garzón", "hace 10 segundos"], ["Lo más mirado hoy", "tu plato estrella"]],
      feats: [
        ["🔳", "Tu código QR", "Listo para descargar, imprimir y poner en tus mesas."],
        ["⚡", "Siempre al día", "Cambias un precio o escondes un plato en Mi carta y se ve al instante."],
        ["🔔", "Llamar al garzón", "El cliente lo llama con un toque y el garzón recibe el aviso con su mesa."],
        ["⏳", "Fila virtual", "Tus clientes esperan su mesa sin hacer fila en la puerta."],
        ["📣", "Anuncios", "Destaca promociones y platos nuevos arriba de tu carta."],
        ["📊", "Estadísticas", "Qué platos se miran más y a qué hora."],
      ],
      flow: ["Mi carta", "Menú digital", "Garzones", "Clientes", "Reportes"], hl: "Menú digital",
      steps: [["Actívalo", "Usa la carta que ya tienes en Mi carta."], ["Descarga tu QR", "En PDF, listo para imprimir."], ["Ponlo en las mesas", "Y tus clientes ya pueden ver tu carta."]],
    },
  },
  {
    slug: "pedidos-whatsapp", nombre: "Pedidos Wsp", icon: MessageCircle, cobro: { tipo: "addon", id: "pedidos-wa" }, grupo: "whatsapp",
    pitch: "Tus clientes arman el pedido en tu carta y te llega listo a tu WhatsApp, sin escribir todo a mano.", donde: "Pedidos Wsp", abrir: "/panel/pedir-online/pedidos",
    promesa: "Pedidos que llegan listos a tu WhatsApp",
    ben: [["🔗", "Un link con tu carta", "Tus clientes eligen sus productos ahí, sin escribirte la lista."], ["💬", "Llega a tu WhatsApp", "Con productos, dirección y forma de pago, listo para confirmar."], ["👥", "Clientes guardados", "Cada pedido queda en tu panel con el cliente."]],
    vitrina: {
      h: "Tus clientes arman el pedido y te llega listo por WhatsApp.",
      sub: "Eligen en tu carta, ponen su dirección y forma de pago, y con un toque te envían el pedido completo a tu WhatsApp. Tú solo confirmas. Sin audios ni listas a mano, y el chat sigue siendo tuyo.",
      t: "Pedidos que llegan listos a tu WhatsApp",
      tabs: ["Tu cliente arma el pedido", "Te llega por WhatsApp", "En tu panel"],
      fc: [["Pedido armado en tu carta", "2 productos · delivery"], ["También queda en tu panel", "Andrea · 3er pedido"]],
      feats: [
        ["🔗", "Un link para compartir", "En tu Instagram, tus estados o un QR. El cliente arma su pedido solo."],
        ["💬", "Llega escrito y ordenado", "Productos, notas, dirección y forma de pago en un solo mensaje a tu WhatsApp."],
        ["🙋", "Tú respondes", "No es un bot: el pedido llega a tu chat y tú confirmas como siempre."],
        ["🛵", "Delivery o retiro", "Tú eliges si ofreces delivery, retiro o los dos."],
        ["🏷️", "Mismos precios", "Los de Mi carta, sin mantener otra lista."],
        ["👥", "Queda en tu panel", "Cada pedido y cada cliente quedan guardados en Pedidos Wsp."],
      ],
      flow: ["Mi carta", "WhatsApp", "Pedidos", "Clientes"], hl: "WhatsApp",
      steps: [["Actívalo", "Queda listo con tu carta de hoy."], ["Pon tu número", "El WhatsApp donde quieres recibir los pedidos."], ["Comparte el link", "En tus chats, estados e Instagram."]],
    },
  },
  {
    slug: "app", nombre: "App", icon: Smartphone, cobro: null, grupo: "app",
    pitch: "Tu propia app con tu logo, en App Store y Google Play.", donde: "App", abrir: "/panel/app",
    promesa: "Tu propia app, en el celular de tus clientes",
    ben: [["✨", "Con tu logo", "Tu marca en la pantalla de inicio de tus clientes."], ["🔔", "Notificaciones", "Avisa promociones y novedades directo al celular."], ["📊", "Sabes cuánto vende", "Descargas, pedidos y ventas de la app."]],
    vitrina: {
      h: "Tu propia app, en el celular de tus clientes.",
      sub: "Con tu logo en su pantalla de inicio. Piden en dos toques con tu carta de siempre y reciben tus novedades.",
      t: "Tu propia app con tu logo y notificaciones",
      tabs: ["Pantalla de inicio", "Notificación", "Pedido"],
      fc: [["Notificación enviada", "A tus clientes con la app"], ["Pedido desde la app", "Llega como uno de tu tienda"]],
      feats: [
        ["✨", "Con tu logo y colores", "Tu marca en la pantalla de inicio de tus clientes."],
        ["🔔", "Notificaciones", "Avisa promociones y novedades directo al celular."],
        ["⭐", "Productos solo en la app", "Premia a los que la descargan con productos exclusivos."],
        ["🛍️", "Tu misma carta", "Usa tu tienda online: mismos productos y precios."],
        ["📲", "Un link de descarga", "Abre App Store o Google Play según el celular."],
        ["📊", "Sabes cuánto vende", "Descargas, pedidos desde la app y ventas, en su resumen."],
      ],
      flow: ["Mi carta", "Tienda online", "App", "Clientes"], hl: "App",
      steps: [["La activas", "Eliges el plan en Mi suscripción y la pagas en línea."], ["La preparamos", "Con tu logo y tus colores, y la publicamos."], ["Comparte el link", "Con un QR en tu local y en tu tienda."]],
    },
  },
  {
    slug: "loyalty", nombre: "Loyalty", icon: Gift, cobro: { tipo: "addon", id: "loyalty" }, grupo: "loyalty",
    pitch: "Haz que vuelvan: tarjeta de sellos y premios en el celular de tus clientes.", donde: "Loyalty", abrir: "/panel/loyalty/tarjeta",
    promesa: "Que vuelvan por su próximo premio",
    ben: [["💳", "Tarjeta de sellos en el celular", "En Apple Wallet y Google Wallet, sin descargar nada."], ["🎁", "Premios a tu medida", "Tú decides cuántos sellos y qué regalas."], ["🔔", "Avisos en la tarjeta", "Les recordamos su premio y su cumpleaños."]],
    vitrina: {
      h: "Clientes que vuelven, una y otra vez.",
      sub: "Una tarjeta de sellos digital en el celular de tus clientes. Juntan sellos con cada compra y vuelven por su premio.",
      t: "Tarjeta de sellos digital para que tus clientes vuelvan",
      tabs: ["Tarjeta", "Premio", "Cumpleaños"],
      fc: [["Sello sumado", "Martina · 4 de 8"], ["Premio canjeado", "Postre de regalo 🎉"]],
      feats: [
        ["💳", "En su billetera", "La tarjeta vive en Apple Wallet o Google Wallet: nada de cartoncitos."],
        ["📷", "Sellos en un toque", "Escaneas su tarjeta en caja y el sello se suma al instante."],
        ["🎁", "Premios a tu medida", "Tú eliges cuántos sellos y qué premio."],
        ["🎂", "Cumpleaños", "Un saludo en su tarjeta el día de su cumpleaños."],
        ["🔔", "Avisos en la tarjeta", "Mándales novedades y recordatorios directo a su billetera."],
        ["👥", "Tus miembros", "Quiénes son y cuántos sellos lleva cada uno."],
      ],
      flow: ["Punto de venta", "Loyalty", "Clientes", "Reportes"], hl: "Loyalty",
      steps: [["Actívala", "Tu tarjeta queda con tu logo."], ["Elige tu premio", "Cuántos sellos y qué regalas."], ["Muestra el QR en caja", "Tus clientes se suman en un toque."]],
    },
  },
  {
    slug: "repartidores", nombre: "Repartidores", icon: Bike, cobro: { tipo: "addon", id: "repartidores" }, grupo: "delivery",
    pitch: "Una app para tus propios repartidores, con seguimiento en vivo.", donde: "Repartidores", abrir: "/panel/repartidores/seguimiento",
    promesa: "Tus repartidores, con seguimiento en vivo",
    ben: [["🛵", "Una app para tu flota", "Cada repartidor ve sus pedidos en su celular."], ["📍", "El cliente lo ve llegar", "Le llega un link para seguir su pedido."], ["🧾", "Asignas en un toque", "Desde el punto de venta eliges quién lleva cada pedido."]],
    vitrina: {
      h: "Tus repartidores, en el mapa.",
      sub: "Asigna pedidos a tu equipo de reparto, síguelos en vivo y paga a cada uno lo justo, con todo registrado.",
      t: "Tu equipo de reparto con seguimiento en vivo",
      tabs: ["Mapa", "Repartidor", "Reporte"],
      fc: [["Pedro va en camino", "Llega en 8 min"], ["Entregado", "#5553 · 32 min"]],
      feats: [
        ["🗺️", "Seguimiento en vivo", "Ves dónde va cada repartidor y cada pedido."],
        ["🧾", "Asignas desde el POS", "Eliges quién lleva cada pedido en un toque."],
        ["⏱️", "Tiempos de entrega", "Cuánto se demora cada pedido y cada repartidor."],
        ["💰", "Saldo de cada uno", "Lo que se le debe a cada repartidor, claro y al día."],
        ["📊", "Reportes de repartidores", "Entregas por día y cuánto ganó cada uno."],
        ["🔥", "Mapa de calor", "De dónde salen tus pedidos."],
      ],
      flow: ["Punto de venta", "Repartidores", "Clientes", "Reportes"], hl: "Repartidores",
      steps: [["Actívalo", "Queda listo en tu punto de venta."], ["Agrega a tus repartidores", "Cada uno entra con su celular."], ["Asigna el primer pedido", "Y síguelo en el mapa."]],
    },
  },
  {
    slug: "apps-de-delivery", nombre: "Apps de delivery", icon: ShoppingBag, cobro: { tipo: "addon", id: "apps-delivery" },
    pitch: "Los pedidos de Uber Eats y PedidosYa entran directo a tu punto de venta.", donde: "Punto de venta", abrir: "/panel/punto-de-venta",
    promesa: "Uber Eats y PedidosYa en tu punto de venta",
    ben: [["🛍️", "Sin tablets aparte", "Los pedidos de las apps llegan a tu punto de venta."], ["🧾", "Como cualquier pedido", "Se preparan y se cobran igual que los de tu local."], ["🏷️", "Tu precio por app", "Pones un precio distinto para Uber Eats desde Mi carta."]],
  },
  {
    slug: "mesas", nombre: "Mesas", icon: UtensilsCrossed, cobro: { tipo: "addon", id: "mesas" },
    pitch: "Atiende en mesas: cuentas abiertas, comandas y cobro por mesa.", donde: "Punto de venta › Mesas", abrir: "/panel/punto-de-venta?vista=mesas",
    promesa: "Atiende en mesas, sin papeles",
    ben: [["🍽️", "Plano de tu local", "Ves qué mesas están libres, ocupadas o por pagar."], ["🧾", "Comanda directo a cocina", "El garzón toma el pedido y llega solo a cocina."], ["💳", "Dividir la cuenta", "Cobra por persona o por producto, sin calculadora."]],
  },
  {
    // Campañas y recuperación (dueño, dic 2026): Recuperación de clientes + Campañas + Automáticas en un solo módulo.
    // El slug sigue siendo «recuperacion-de-clientes» (lo usan la prueba gratis guardada y los links antiguos).
    slug: "recuperacion-de-clientes", nombre: "Campañas y recuperación", icon: Megaphone, cobro: { tipo: "addon", id: "recuperacion" }, grupo: "campanas",
    pitch: "Correos que hacen volver a tus clientes: recuperación automática, campañas y saludos que se envían solos.", donde: "Campañas y recuperación", abrir: "/panel/campanas",
    promesa: "Que tus clientes vuelvan, y que vuelvan seguido",
    ben: [["🔄", "Recuperación automática", "A quien dejó de venir le llega una encuesta y un cupón. Tú no haces nada."], ["✉️", "Campañas a tu medida", "Eliges a quién: los que más gastan, los que piden sushi, los nuevos… y les escribes."], ["🎂", "Automáticas", "Bienvenida, cumpleaños y cliente fiel: se envían solas."]],
    vitrina: {
      h: "Que tus clientes vuelvan, y que vuelvan seguido.",
      sub: "Recuperamos solos a los clientes que dejaron de pedir o de venir, tú mandas campañas a los clientes que elijas y los saludos de bienvenida y cumpleaños salen solos. Ves cuánto vendiste gracias a cada correo.",
      t: "Recuperación automática, campañas por correo y automáticas",
      tabs: ["Recuperación", "Campañas", "Automáticas"],
      fc: [["Cliente recuperado", "Martina volvió con su cupón 🎉"], ["Campaña enviada", "«Promo sushi viernes» · 11 pidieron"]],
      feats: [
        ["🔎", "Detecta a los que se fueron", "Sabe cada cuánto viene cada cliente y nota cuándo dejó de venir."],
        ["🎁", "Encuesta y cupón de regreso", "Le pregunta por qué no volvió y le regala un cupón único con el descuento que eliges."],
        ["🎯", "Campañas a quien quieras", "Los que más gastan, los que no vienen hace 30 días, los que piden un plato… con tu logo y tus colores."],
        ["🎂", "Se envían solas", "Bienvenida al primer pedido, saludo de cumpleaños y premio al cliente fiel."],
        ["💰", "Ves cuánto vendiste", "Quién abrió, quién volvió a pedir y cuánto gastó, campaña por campaña."],
        ["🤝", "Sin molestar", "Nunca a quien se dio de baja ni dos correos al mismo cliente en 48 horas."],
      ],
      flow: ["Punto de venta", "Tienda online", "Clientes", "Campañas y recuperación", "Reportes"], hl: "Campañas y recuperación",
      steps: [["Actívalo", "Aparece al tiro en tu menú, en Campañas y recuperación."], ["Enciende lo que quieras", "Recuperación, bienvenida, cumpleaños… con un clic."], ["Mira quién vuelve", "Cada correo con lo que vendió."]],
    },
  },
  {
    // Reservas (dueño, dic 2026): reservas de mesa con página propia, agenda del garzón, confirmación de asistencia,
    // encuesta después de la visita y clientes. Acceso: src/lib/reservas/acceso.ts (reservasOn en /api/panel/me).
    slug: "reservas", nombre: "Reservas", icon: CalendarDays, cobro: { tipo: "addon", id: "reservas" }, grupo: "reservas",
    pitch: "Tus clientes reservan mesa en tu página, en 4 pasos, y el garzón ve las reservas del día en el celular.", donde: "Reservas", abrir: "/panel/reservas",
    promesa: "Reservas simples, mesas llenas",
    ben: [["📅", "Reservan en 4 pasos", "Personas, día, hora y sus datos. Sin llamadas ni mensajes."], ["🪑", "Mesas asignadas solas", "Según el tamaño del grupo y tus mesas preferidas del salón."], ["✉️", "Confirman antes de venir", "Dos días antes les llega un correo preguntando si vienen."]],
    vitrina: {
      h: "Reservas simples, mesas llenas.",
      sub: "Tus clientes reservan desde tu página en 4 pasos: cuántos son, qué día, a qué hora y sus datos. La mesa se asigna sola con las mesas de tu salón, el garzón ve las reservas de hoy en el celular y después de la visita les preguntamos cómo les fue.",
      t: "Reservas online, agenda del garzón, confirmación de asistencia y reseñas",
      tabs: ["Reservar", "Hoy", "Encuesta"],
      fc: [["Reserva nueva", "Martina · 4 personas · 20:30"], ["Confirmó que viene", "Diego · mañana 21:00"]],
      feats: [
        ["📅", "Tu página de reservas", "Con tu logo y tus colores. La persona elige cuántos son, el día, la hora y deja sus datos."],
        ["🪑", "Mesas del salón asignadas solas", "Usa las mesas y salones de tu punto de venta: elige la mesa según el tamaño del grupo y tus mesas preferidas."],
        ["📋", "Agenda del garzón", "Las reservas de hoy en el celular: marca llegó, sentado o no llegó con un toque. Calendario por día, semana o mes."],
        ["✉️", "¿Vienes?", "Dos días antes (lo configuras tú) les llega un correo para confirmar o cancelar su reserva."],
        ["⭐", "Encuesta después de la visita", "Con 5 estrellas los llevamos a dejar su reseña en Google; con menos, la opinión te llega a ti, en Reseñas."],
        ["👥", "Tus clientes, con su historia", "Cuántas veces vino cada uno, sus no-shows y cancelaciones. Importa tus clientes desde resOS."],
      ],
      flow: ["Tu página", "Reservas", "Mesas del salón", "Clientes", "Reseñas"], hl: "Reservas",
      steps: [["Actívalo", "Aparece al tiro en tu menú, en Reservas."], ["Configura tus horarios y mesas", "Turnos, cupos y las mesas preferidas para cada tamaño de grupo."], ["Comparte tu link", "Ponlo en tu Instagram, tu página o Google y recibe la primera reserva."]],
    },
  },
  {
    slug: "boletas-electronicas", nombre: "Boletas electrónicas", icon: FileText, cobro: { tipo: "addon", id: "boletas" },
    pitch: "Boletas y facturas electrónicas válidas ante el SII, desde la caja.", donde: "Punto de venta",
    promesa: "Boletas y facturas desde la caja",
    ben: [["🧾", "Válidas ante el SII", "Boletas y facturas electrónicas al cobrar."], ["💳", "Integrado con la caja", "Se emiten desde el punto de venta."], ["🗂️", "Notas de crédito", "Si algo sale mal, la anulas desde ahí mismo."]],
  },
  {
    slug: "punto-de-venta", nombre: "Punto de venta", icon: Receipt, cobro: { tipo: "plan", cat: "__plans" }, grupo: "pos",
    pitch: "Pedidos, comandas a cocina y arqueo de caja, en el computador o la tablet.", donde: "Punto de venta", abrir: "/panel/punto-de-venta",
    promesa: "Tu caja y tu cocina, conectadas",
    ben: [["🧾", "Pedidos y comandas", "Llegan directo a cocina, sin papeles."], ["💵", "Arqueo en un minuto", "Cuadras la caja al cerrar, sin calculadora."], ["👥", "Usuarios ilimitados", "Cada garzón y cajero con su acceso."]],
    vitrina: {
      h: "Tu caja y tu cocina, conectadas.",
      sub: "Todos tus pedidos en un solo tablero: los del local, la tienda online y WhatsApp. La comanda llega sola a cocina y cuadras la caja en un minuto.",
      t: "Pedidos, comandas a cocina y arqueo de caja en un solo lugar",
      tabs: ["Tablero", "Cobrar", "Cocina"],
      fc: [["Pedido #212 listo", "Para retiro · avisa al cliente"], ["Caja cuadrada", "Turno de la tarde · sin diferencias"]],
      feats: [
        ["🧾", "Todos los pedidos juntos", "Local, tienda online y WhatsApp en un mismo tablero."],
        ["👩‍🍳", "Pantalla de cocina", "La comanda llega sola a cocina, sin papeles ni gritos."],
        ["💳", "Cobra como quieras", "Efectivo, tarjeta o transferencia, desde la misma pantalla."],
        ["💵", "Caja y turnos", "Abres y cierras turno y cuadras la caja en un minuto."],
        ["⏱️", "Tiempos de entrega", "Defines cuánto se demora delivery y retiro, y el cliente lo ve."],
        ["👥", "Usuarios ilimitados", "Cada cajero, garzón y cocinero con su acceso y sus permisos."],
      ],
      flow: ["Mi carta", "Punto de venta", "Cocina", "Clientes", "Reportes"], hl: "Punto de venta",
      steps: [["Elige tu plan", "Según el tamaño de tu local."], ["Tu carta ya está", "Usa los productos y precios de Mi carta."], ["Abre tu primer turno", "Y empieza a vender desde el computador o la tablet."]],
    },
  },
  {
    slug: "inventario", nombre: "Inventario", icon: Package, cobro: { tipo: "addon", id: "inventario" }, grupo: "inventario",
    pitch: "Tu bodega al día: stock, compras, proveedores y recetas con su costo.", donde: "Inventario", abrir: "/panel/bodega",
    promesa: "Sabes lo que tienes y lo que te cuesta",
    ben: [["📦", "Stock al día", "Ves cuánto te queda de cada insumo."], ["🛒", "Compras y proveedores", "Registras lo que compras y a quién."], ["💰", "Costo de cada plato", "Ves cuánto te cuesta y cuánto ganas."]],
    vitrina: {
      h: "Tu bodega, siempre al día.",
      sub: "Sabes qué tienes, qué te falta y cuánto te cuesta cada plato. Sin planillas ni conteos eternos.",
      t: "Stock, compras, proveedores y recetas con su costo",
      tabs: ["Stock", "Por comprar", "Receta"],
      fc: [["Queda poco tomate", "Alcanza para 2 días"], ["Compra registrada", "Proveedor Don Pepe · 14 ítems"]],
      feats: [
        ["📦", "Stock de cada insumo", "Ves cuánto te queda de cada insumo, en cada sucursal."],
        ["🥘", "Recetas", "Cada plato con sus insumos y su costo real."],
        ["🛒", "Lista de compras", "Te dice qué comprar antes de que se acabe."],
        ["🚚", "Proveedores", "Tus proveedores, sus precios y lo que les compras."],
        ["📋", "Conteo físico", "Cuentas la bodega desde el celular y ajustas el stock."],
        ["🗑️", "Mermas", "Registras lo que se pierde y sabes cuánto te cuesta."],
      ],
      flow: ["Proveedores", "Inventario", "Recetas", "Mi carta"], hl: "Inventario",
      steps: [["Actívalo", "Aparece al tiro en tu menú, en Inventario."], ["Carga tus insumos y recetas", "Cada insumo con su unidad y su costo, y cada plato con lo que lleva."], ["Y ya está funcionando", "Ves tu stock, lo que te falta y cuánto te cuesta cada plato."]],
    },
  },
  {
    slug: "finanzas", nombre: "Finanzas", icon: TrendingUp, cobro: { tipo: "addon", id: "finanzas" }, grupo: "finanzas",
    pitch: "Flujo de caja y conciliación bancaria de tu local, en un solo lugar.", donde: "Finanzas", abrir: "/panel/administracion/flujo",
    promesa: "Todo lo que pasa en tu local, en orden",
    ben: [["📈", "Flujo de caja", "Lo que entra y lo que sale, mes a mes."], ["🏦", "Conciliación", "Cruza tus ventas con lo que llega al banco."], ["🧮", "Por categoría", "Arriendo, sueldos, insumos: a dónde va cada gasto."]],
    vitrina: {
      h: "Tu negocio, claro y en orden.",
      sub: "Cada ingreso, cada gasto y cada movimiento del banco en un solo lugar. Sabes a dónde va tu dinero y cuánto te queda cada mes.",
      t: "Flujo de caja y conciliación bancaria",
      tabs: ["Flujo", "Conciliación", "Gastos"],
      fc: [["Movimiento conciliado", "Depósito del banco · cuadra"], ["Gasto clasificado", "Insumos · proveedor"]],
      feats: [
        ["📈", "Flujo de caja", "Ingresos y egresos mes a mes, con lo que te queda."],
        ["🏦", "Conciliación bancaria", "Cruza lo que vendiste con lo que llegó al banco."],
        ["🧮", "Gastos por categoría", "Arriendo, sueldos, insumos: ves a dónde va cada gasto."],
        ["📊", "Mes a mes", "Comparas cada mes y ves cómo va tu negocio."],
        ["🔍", "Movimientos sugeridos", "Te sugerimos la categoría de cada movimiento del banco."],
        ["⚙️", "A tu medida", "Defines tus categorías y tus cuentas."],
      ],
      flow: ["Banco", "Finanzas", "Reportes"], hl: "Finanzas",
      steps: [["Actívalo", "Aparece al tiro en tu menú, en Finanzas."], ["Define tus categorías", "Arriendo, sueldos, insumos y lo que uses."], ["Y ya está funcionando", "Ves tu flujo de cada mes, con todo cuadrado."]],
    },
  },
];

export const modBySlug = (s: string) => MODS.find((m) => m.slug === s);
export const modByGrupo = (g: string) => MODS.find((m) => m.grupo === g);
/** Ícono genérico para un módulo del catálogo que aún no tiene ficha aquí (lo agregó el superadmin). */
export const IconoGenerico = Sparkles;

// ── Estado de cada módulo en el local ───────────────────────────────────────────────

export type PlanItem = { id: string; name: string; price: number; features: string[]; categoryId?: string; recommended?: boolean; subtitle?: string; comingSoon?: boolean };
export type SubData = {
  restaurant: { id: string; name: string; subscriptionStatus: string; currentPeriodEnd: string | null; billingExempt: boolean; hasAutoRenewal: boolean };
  subscriptions: { itemId: string; itemType: string; categoryId: string | null; status: string; name: string; price: number }[];
  billing: { totalNet: number; totalGross: number };
  catalog: { plans: PlanItem[]; addons: PlanItem[] };
};
export type Local = {
  id: string; name: string; slug: string; logoUrl?: string | null; profileType?: string;
  ecommerceEnabled?: boolean; centroPedidosEnabled?: boolean; appEnabled?: boolean; posEnabled?: boolean; orderingNavHidden?: boolean;
  bodegaEnabled?: boolean; finanzasOn?: boolean;
  /** Campañas y recuperación: lo calcula /api/panel/me (src/lib/campanas/acceso.ts). */
  campanasOn?: boolean;
  /** Reservas: lo calcula /api/panel/me (src/lib/reservas/acceso.ts). */
  reservasOn?: boolean;
  /** Prueba gratis de 7 días por módulo (slug → inicio, fin, estado). Ver src/lib/pruebas.ts. */
  pruebas?: Record<string, { inicio: string; fin: string; estado: "activa" | "terminada" | "contratada" }>;
};
/** Módulos con prueba gratis de 7 días. */
export const CON_PRUEBA = ["tienda-online", "punto-de-venta", "inventario", "finanzas", "pedidos-whatsapp", "recuperacion-de-clientes", "repartidores", "reservas"];
/** Días que quedan de una prueba activa (redondeado hacia arriba), o null. */
export function diasPrueba(p?: { fin: string; estado: string } | null): number | null {
  if (!p || p.estado !== "activa") return null;
  const ms = new Date(p.fin).getTime() - Date.now();
  return ms > 0 ? Math.max(1, Math.floor(ms / 864e5)) : null;
}
export type LoyaltyInfo = { hasLoyalty: boolean; billingExempt: boolean } | null;

/**
 * ¿El local puede usar el módulo HOY? Es lo mismo que decide el menú (flags del superadmin y plan de Loyalty).
 * `null` = aún no se sabe (no se atenúa nada mientras carga).
 */
export function usable(m: ModDef, r: Local | undefined, loy: LoyaltyInfo): boolean | null {
  if (!r) return null;
  const store = r.profileType === "STORE";
  switch (m.slug) {
    case "tienda-online": return !!r.ecommerceEnabled;
    case "menu-digital": return !store; // hoy todo restaurante tiene su carta QR (incluida en el plan Inicial)
    case "pedidos-whatsapp": return !store && !r.orderingNavHidden;
    case "app": return !!r.appEnabled;
    case "loyalty": return loy ? loy.hasLoyalty || loy.billingExempt : null;
    case "repartidores": return !!r.centroPedidosEnabled;
    case "punto-de-venta": return !!r.posEnabled;
    case "inventario": return !!r.bodegaEnabled;
    case "finanzas": return !!r.finanzasOn; // lo calcula /api/panel/me: incluido (Horus Vegan) o add-on activo
    case "recuperacion-de-clientes": return r.campanasOn === undefined ? null : !!r.campanasOn; // Campañas y recuperación
    case "reservas": return r.reservasOn === undefined ? null : !!r.reservasOn; // Reservas
    default: return false; // los demás solo se saben por la suscripción
  }
}

// En producción el superadmin creó los add-ons con ids generados (p. ej. «App Repartidores propios» = 049ffb16-…),
// no con los ids de pricing.ts. Por eso cada módulo se busca por su id o, si no está, por su nombre.
const NOMBRE_ADDON: Record<string, RegExp> = {
  "carta-qr": /carta\s*qr|men[uú]\s*digital/i, "pedidos-wa": /whats\s*app/i, loyalty: /loyalty/i, "apps-delivery": /apps?\s*(de\s*)?delivery/i,
  repartidores: /repartidor/i, mesas: /mesas/i, recuperacion: /recuperaci[oó]n/i, reservas: /^\s*reservas?\b/i, boletas: /boleta/i,
  inventario: /inventario|bodega/i, finanzas: /finanzas/i,
};
/** El add-on del catálogo que cobra este módulo (por id o por nombre). */
export function addonDe(m: ModDef | null, d: SubData | null): PlanItem | null {
  if (!d || m?.cobro?.tipo !== "addon") return null;
  const id = m.cobro.id;
  const re = NOMBRE_ADDON[id];
  return d.catalog.addons.find((a) => a.id === id) || (re ? d.catalog.addons.find((a) => re.test(a.name)) : undefined) || null;
}

/** ¿Está en la suscripción (pagado o en prueba)? */
export function enSuscripcion(m: ModDef | null, itemId: string | null, d: SubData | null): boolean {
  if (!d) return false;
  const act = d.subscriptions.filter((s) => !["CANCELED", "canceled"].includes(s.status));
  if (m?.cobro?.tipo === "plan") { const cat = m.cobro.cat; return act.some((s) => (cat === "__plans" ? !s.categoryId || s.categoryId === "__plans" : s.categoryId === cat) && s.itemType === "plan"); }
  const id = m?.cobro?.tipo === "addon" ? addonDe(m, d)?.id ?? m.cobro.id : itemId;
  return !!id && act.some((s) => s.itemId === id);
}

/**
 * ¿El módulo está marcado como «Próximamente» por el superadmin (en /admin/planes)?
 * Para add-ons: el ítem del catálogo que lo cobra tiene `comingSoon`. Para planes:
 * solo si TODOS los planes de la categoría están marcados (caso raro). Si está así,
 * se muestra como "Próximamente" y no se deja activar/pagar todavía.
 */
export function esProximamente(m: ModDef | null, d: SubData | null): boolean {
  if (!m || !d || !m.cobro) return false;
  if (m.cobro.tipo === "addon") return addonDe(m, d)?.comingSoon === true;
  const ps = planesDe(m.cobro.cat, d);
  return ps.length > 0 && ps.every((p) => p.comingSoon === true);
}

/** Precio neto mensual del catálogo (o «desde» para los planes). */
export function precio(m: ModDef, d: SubData | null): { neto: number; desde: boolean; unico?: number } | null {
  if (d && m.slug === "app") return precioApp(d);
  if (!d || !m.cobro) return null;
  if (m.cobro.tipo === "addon") { const a = addonDe(m, d); return a ? { neto: a.price, desde: false } : null; }
  const cat = m.cobro.cat;
  const ps = planesDe(cat, d);
  return ps.length ? { neto: Math.min(...ps.map((p) => p.price)), desde: ps.length > 1 } : null;
}

/** Mi App (dueño, dic 2026): mensualidad y pago único de implementación, los de /admin/planes. */
export function precioApp(d: SubData | null): { neto: number; desde: boolean; unico?: number } | null {
  if (!d) return null;
  try { aplicarPrecios(d.catalog as never); } catch { /* precios base */ }
  const a = moduloCat("app");
  return a && a.p > 0 ? { neto: a.p, desde: false, unico: a.unico || 0 } : null;
}

export const planesDe = (cat: "tienda-online" | "__plans", d: SubData) =>
  d.catalog.plans.filter((p) => (cat === "__plans" ? !p.categoryId || p.categoryId === "__plans" : p.categoryId === cat) && p.price > 0);

/** Dirección de Mi suscripción con el módulo ya marcado (la confirmación y el pago se hacen ahí). */
export function hrefAgregar(m: ModDef, planId?: string | null, d?: SubData | null): string {
  if (!m.cobro) return "/panel/ayuda";
  if (m.cobro.tipo === "addon") return `/panel/suscripcion?agregar=mod:${addonDe(m, d ?? null)?.id ?? m.cobro.id}`;
  return `/panel/suscripcion?agregar=${m.cobro.cat === "__plans" ? "pos" : "tienda"}:${planId || ""}`;
}

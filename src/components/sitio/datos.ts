// Datos del sitio comercial (quierocomer.com): productos del megamenú, WhatsApp, planes y precios.
// Los precios son los vigentes del sitio (mensuales + IVA). Si cambian, se cambian aquí y en ningún otro lado.

export const WHATSAPP = "56999946208";
export const WHATSAPP_URL = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent("Hola, quiero saber más de QuieroComer para mi local.")}`;
export const WHATSAPP_VISIBLE = "+56 9 9994 6208";

export type IconoId = "carta" | "tienda" | "pos" | "loyalty" | "marketing" | "gestion" | "bodega" | "finanzas" | "app";

export const PRODUCTOS: { id: IconoId; nombre: string; desc: string; href: string }[] = [
  { id: "carta", nombre: "Carta digital QR", desc: "Carta QR con fotos, idiomas y llamado al garzón", href: "/carta-digital-qr" },
  { id: "tienda", nombre: "Tienda online", desc: "Delivery y retiro propios, sin comisión", href: "/tienda-online" },
  { id: "pos", nombre: "Punto de venta", desc: "Caja, mesas, comandas y cocina", href: "/punto-de-venta" },
  { id: "loyalty", nombre: "Fidelización", desc: "Tarjeta de sellos en Apple y Google Wallet", href: "/fidelizacion" },
  { id: "marketing", nombre: "Marketing y recuperación", desc: "Clientes, encuestas y cupones para que vuelvan", href: "/marketing" },
  { id: "gestion", nombre: "Gestión y reportes", desc: "Ventas, equipo y todas tus sucursales", href: "/gestion" },
  { id: "bodega", nombre: "Inventario y bodega", desc: "Stock, recetas con costo, compras y mermas", href: "/inventario" },
  { id: "finanzas", nombre: "Finanzas", desc: "Flujo de caja y conciliación bancaria", href: "/finanzas" },
  { id: "app", nombre: "App propia", desc: "Tu app con tu marca en App Store y Google Play", href: "/app-propia" },
];

export type Plan = { n: string; p: number; d: string; f: string[]; r?: boolean };

export const PLANES_POS: Plan[] = [
  { n: "Inicial", p: 19900, d: "Para empezar a vender ordenado.", f: ["Venta rápida, retiro y delivery", "Impresión de comandas", "Carta QR básica", "Arqueo de caja", "Repartidores Uber y PedidosYa", "Reportes básicos"] },
  { n: "Evolución", p: 39900, r: true, d: "Para controlar costos y clientes.", f: ["Todo lo del plan Inicial", "Inventario y bodega", "Recetas con su costo", "Registro de gastos", "Multicaja", "Reportes avanzados"] },
  { n: "Expande", p: 49900, d: "Para cocinas grandes y cadenas.", f: ["Todo lo de Inicial y Evolución", "Pantalla de cocina (KDS)", "Arqueo de caja ciego", "Conciliación bancaria", "Multi-sucursal"] },
];

export const PLANES_TIENDA: Plan[] = [
  { n: "Pequeño", p: 19900, d: "Hasta 100 pedidos al mes.", f: ["0% de comisión", "Webpay, Mercado Pago y Flow", "Cupones", "Recuperación de clientes", "Integración con Toteat"] },
  { n: "Para crecer", p: 49900, r: true, d: "Hasta 500 pedidos al mes.", f: ["Todo lo del plan Pequeño", "Sugerencias inteligentes", "Encuestas a clientes"] },
  { n: "Alto volumen", p: 89900, d: "Pedidos ilimitados.", f: ["Todo lo del plan Para crecer", "Ideal para varias sucursales"] },
];

export const MODULOS: [nombre: string, precio: number, desc: string][] = [
  ["Menú digital", 25900, "Carta QR con fotos, idiomas y estadísticas"],
  ["Loyalty", 15900, "Tarjeta de sellos en Apple y Google Wallet"],
  ["Recuperación de clientes", 15900, "Cupón automático para quien no ha vuelto"],
  ["Pedidos por WhatsApp", 3100, "Carta para pedir por WhatsApp"],
  ["Apps de delivery", 6900, "Uber Eats, PedidosYa y Rappi"],
  ["Repartidores propios", 9900, "App para tu flota con seguimiento"],
  ["Venta en mesas", 3900, "Mesas, cuentas y comanda a cocina"],
  ["Boletas electrónicas", 5990, "Boletas y facturas válidas ante el SII"],
  ["Inventario", 6900, "Stock, recetas, compras y mermas"],
  ["Finanzas", 4900, "Flujo de caja y gastos por categoría"],
];

export const clp = (n: number) => "$" + n.toLocaleString("es-CL");

export const FAQ: [pregunta: string, respuesta: string][] = [
  ["¿Cómo funciona la prueba de 7 días?", "Dejas los datos de tu local y te llega un correo con tu usuario, tu contraseña y el acceso a tu panel. Entras y tienes todo activado durante 7 días, con una carta de ejemplo para que veas cómo funciona. No pedimos tarjeta."],
  ["¿Tengo que instalar algo?", "No. Funciona en el navegador del computador, la tablet o el celular. Solo conectas tu impresora de comandas si usas una."],
  ["¿Puedo contratar solo una parte?", "Sí. Puedes contratar solo el menú digital, solo la tienda online o solo el punto de venta, y sumar módulos cuando los necesites. Todo queda conectado en el mismo panel."],
  ["¿Sirve si tengo varios locales?", "Sí. Manejas todas tus sucursales desde un mismo panel, con reportes de todas juntas o de cada una, y cada sucursal adicional tiene 20% de descuento."],
  ["¿Se conecta con Uber Eats, PedidosYa y Rappi?", "Sí, con el módulo de apps de delivery los pedidos llegan directo a tu punto de venta."],
  ["¿Los precios incluyen IVA?", "No. Todos los precios son mensuales y se les suma IVA."],
  ["¿Tiene permanencia?", "No. Pagas mes a mes y cancelas cuando quieras desde tu panel."],
];

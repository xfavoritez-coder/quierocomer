// Datos del sitio comercial (quierocomer.com): productos del megamenú, WhatsApp, planes y precios.
// Los precios son los vigentes del sitio (mensuales + IVA). Si cambian, se cambian aquí y en ningún otro lado.

import { detalleModulo, MODULOS_CAT, modulo, producto, type ProductoId } from "@/lib/precios/catalogo";

export const WHATSAPP = "56999946208";
export const WHATSAPP_URL = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent("Hola, quiero saber más de QuieroComer para mi local.")}`;
export const WHATSAPP_VISIBLE = "+56 9 9994 6208";

export type IconoId = "carta" | "tienda" | "pos" | "loyalty" | "marketing" | "gestion" | "bodega" | "finanzas" | "app" | "reservas";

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
  { id: "reservas", nombre: "Reservas", desc: "Reservas online, agenda del garzón y reseñas", href: "/reservas" },
];

export type Plan = { n: string; p: number; d: string; f: string[]; r?: boolean };

// Planes y módulos salen del catálogo único (src/lib/precios/catalogo.ts), el mismo que usa Mi suscripción.
// Cada plan muestra sus funciones y los módulos que suma respecto del plan anterior.
const aPlan = (k: ProductoId): Plan[] =>
  producto(k).planes.filter((x) => x.p > 0).map((x, ix, l) => ({ n: x.n, p: x.p, d: x.para, r: x.tag === "Recomendado", f: [...x.f, ...x.inc.filter((i) => !(l[ix - 1]?.inc || []).includes(i)).map((i) => modulo(i)!.n)] }));
export const PLANES_POS: Plan[] = aPlan("pos");
export const PLANES_TIENDA: Plan[] = aPlan("tienda");
export const MODULOS: [nombre: string, precio: number, desc: string][] = MODULOS_CAT.map((m) => [m.n, m.p, detalleModulo(m)]);

export const clp = (n: number) => "$" + n.toLocaleString("es-CL");

export const FAQ: [pregunta: string, respuesta: string][] = [
  ["¿Cómo funciona la prueba de 7 días?", "Dejas los datos de tu local y te llega un correo con tu usuario, tu contraseña y el acceso a tu panel. Entras y tienes todo activado durante 7 días, con una carta de ejemplo para que veas cómo funciona. No pedimos tarjeta."],
  ["¿Tengo que instalar algo?", "No. Funciona en el navegador del computador, la tablet o el celular. Solo conectas tu impresora de comandas si usas una."],
  ["¿Puedo contratar solo una parte?", "Sí. Puedes contratar solo el menú digital, solo la tienda online o solo el punto de venta, y sumar módulos cuando los necesites. Todo queda conectado en el mismo panel."],
  ["¿Sirve si tengo varios locales?", "Sí. Manejas todas tus sucursales desde un mismo panel, con reportes de todas juntas o de cada una, y cada sucursal adicional tiene 20% de descuento."],
  ["¿Se conecta con Uber Eats, PedidosYa y Rappi?", "Sí, con el módulo de integración de apps de delivery (incluido en el plan Profesional) los pedidos llegan directo a tu punto de venta."],
  ["¿Los precios incluyen IVA?", "No. Todos los precios son mensuales y se les suma IVA."],
  ["¿Hay descuento si contrato más de un producto?", "Sí. Juntando 2 productos (punto de venta, tienda online, carta inteligente o loyalty) tienes 10% de descuento, con 3 un 15% y con los 4 un 20%. Y si pagas el año completo, 20% de descuento adicional."],
  ["¿Tiene permanencia?", "No. Pagas mes a mes (o el año, con descuento) y cancelas cuando quieras desde tu panel."],
];

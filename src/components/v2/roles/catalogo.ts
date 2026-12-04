// Catálogo de permisos (004 · «Roles y permisos»). La lista vive en código y se puede ampliar.
// Fila: [clave, nombre, ayuda, acciones disponibles "v"/"e"/"d", nombres propios de editar/eliminar].
// Especial: [clave, nombre, ayuda, delicado].

export type FilaPerm = [string, string, string, string, [string?, string?]?];
export type Especial = [string, string, string, boolean];
export type Sector = { id: string; nombre: string; filas: FilaPerm[]; especiales: Especial[] };

export const SECTORES: Sector[] = [
  { id: "pos", nombre: "Punto de venta", filas: [
    ["pos.tab", "Tablero de pedidos", "Todos y Pedidos: ver, tomar y editar pedidos", "ved", ["Tomar y editar", "Anular"]],
    ["pos.mesas", "Mesas", "Abrir mesas, agregar productos y cerrar", "ve"],
    ["pos.kds", "Cocina (KDS)", "Ver comandas y marcarlas listas", "ve", ["Marcar listo"]],
    ["pos.hist", "Historial de pedidos", "Pedidos de días anteriores", "v"],
    ["pos.tiempos", "Tiempos de entrega", "Delivery, retiro y motoristas", "ve"],
    ["pos.cfg", "Configuración del POS", "Impresión, pedidos, sonido y mesas", "ve"]],
    especiales: [
      ["pos.cobrar", "Cobrar pedidos", "Recibir el pago y cerrar el pedido", false],
      ["pos.desc", "Aplicar descuentos de hasta 10%", "", false],
      ["pos.desc+", "Aplicar descuentos sin límite", "Incluye 100%", true],
      ["pos.cort", "Dar cortesías", "Productos sin costo para el cliente", true],
      ["pos.anulp", "Anular pedidos ya pagados", "", true],
      ["pos.precio", "Cambiar el precio al vender", "", true],
      ["pos.reab", "Reabrir una mesa cerrada", "", false],
      ["pos.mover", "Mover o juntar mesas", "", false],
      ["pos.online", "Aceptar o rechazar pedidos online", "Tienda, WhatsApp y apps", false],
      ["pos.rider", "Pedir repartidor", "Uber Direct y PedidosYa", false],
      ["pos.reimp", "Reimprimir comanda o boleta", "", false]] },
  { id: "caja", nombre: "Caja y turnos", filas: [
    ["caja.caja", "Caja", "Ver la caja del turno y sus movimientos", "ve", ["Abrir y cerrar"]],
    ["caja.otras", "Cajas de otras personas", "Ver los turnos de los demás", "v"]],
    especiales: [
      ["caja.mov", "Ingresos y retiros de efectivo", "", true],
      ["caja.ciego", "Ver el monto esperado al cerrar", "Si no lo tiene, cierra «a ciegas» y cuenta el efectivo", true],
      ["caja.reab", "Reabrir una caja cerrada", "", true],
      ["caja.reemb", "Reembolsar pagos online", "Devolución por Webpay", true],
      ["caja.nc", "Emitir notas de crédito", "Anula una boleta electrónica", true]] },
  { id: "carta", nombre: "Mi carta", filas: [
    ["carta.prod", "Productos", "", "ved"], ["carta.cat", "Categorías", "", "ved"],
    ["carta.mod", "Modificadores", "Agregados, puntos de cocción, extras", "ved"], ["carta.of", "Ofertas", "", "ved"],
    ["carta.pre", "Tabla de precios", "Precios por canal", "ve"], ["carta.multi", "Multi-carta", "Cartas distintas por horario o canal", "ved"]],
    especiales: [
      ["carta.agot", "Agotar y reponer productos", "También desde el punto de venta", false],
      ["carta.toteat", "Conectar productos con Toteat y Uber Eats", "Mapeo de productos y modificadores", true]] },
  { id: "cli", nombre: "Clientes", filas: [
    ["cli.cli", "Clientes", "Lista y ficha de cada cliente", "ved"], ["cli.rec", "Recuperación", "Clientes en riesgo y cupones", "ve"],
    ["cli.sat", "Satisfacción y reseñas", "Encuestas y reseñas", "ve", ["Responder"]], ["cli.cum", "Cumpleaños", "", "ve"]],
    especiales: [
      ["cli.contacto", "Ver correo y teléfono de los clientes", "Si no, aparecen ocultos (j•••@gmail.com)", true],
      ["cli.export", "Exportar clientes", "Descargar la lista en Excel", true]] },
  { id: "loy", nombre: "Loyalty", filas: [
    ["loy.tarj", "Tarjeta y premio", "", "ve"], ["loy.miem", "Miembros", "", "ved"], ["loy.notif", "Notificaciones", "Mensajes a los miembros", "ve", ["Enviar"]]],
    especiales: [["loy.sello", "Sumar sellos (escanear)", "", false], ["loy.canje", "Canjear premios", "", false]] },
  { id: "canal", nombre: "Canales de venta", filas: [
    ["canal.tienda", "Tienda online", "Pedidos, páginas y configuración", "ve"], ["canal.cup", "Cupones", "", "ved"],
    ["canal.zonas", "Zonas de delivery", "", "ved"], ["canal.menu", "Menú digital", "Ajustes, QR, anuncios y fila virtual", "ve"],
    ["canal.llam", "Llamados al garzón", "", "ve", ["Atender"]], ["canal.ws", "Pedidos WhatsApp", "", "ve"], ["canal.app", "App", "", "ve"]], especiales: [] },
  { id: "rep", nombre: "Repartidores", filas: [
    ["rep.seg", "Seguimiento en vivo", "", "v"], ["rep.rep", "Repartidores", "", "ved"],
    ["rep.saldo", "Saldo para delivery", "Lo que se le debe a cada uno", "ve", ["Pagar"]], ["rep.rpt", "Reportes motoristas", "", "v"]], especiales: [] },
  { id: "rpt", nombre: "Reportes", filas: [["rpt.rpt", "Reportes", "Ventas, platos, clientes, delivery, mesas…", "v"], ["rpt.sug", "Sugerencias", "", "v"]],
    especiales: [["rpt.montos", "Ver montos de venta", "Si no, ve solo cantidades", true], ["rpt.export", "Exportar reportes", "", false]] },
  { id: "inv", nombre: "Inventario", filas: [["inv.stock", "Stock", "", "ve", ["Ajustar"]], ["inv.rec", "Recetas y costos", "", "ved"], ["inv.comp", "Compras", "Boletas y facturas de proveedores", "ved"]], especiales: [] },
  { id: "fin", nombre: "Finanzas", filas: [["fin.fin", "Finanzas", "Flujo de caja, gastos y conciliación", "ved"]], especiales: [] },
  { id: "cfg", nombre: "Configuración", filas: [
    ["cfg.datos", "Datos del restaurante", "Nombre, dirección, logo", "ve"], ["cfg.hor", "Horarios", "", "ve"], ["cfg.suc", "Sucursales y marcas", "", "ved"],
    ["cfg.usr", "Usuarios", "Invitar, cambiar rol, suspender", "ved"], ["cfg.roles", "Roles y permisos", "", "ved"], ["cfg.pagos", "Métodos de pago", "", "ve"],
    ["cfg.integ", "Integraciones", "Toteat, SharkPOS, Uber Eats, Delifast", "ve"], ["cfg.imp", "Impresoras", "", "ve"]], especiales: [] },
  { id: "sus", nombre: "Mi suscripción", filas: [["sus.sus", "Mi suscripción", "Plan, pagos y facturas de QuieroComer", "ve"]], especiales: [] },
];

export const DELICADOS = new Set(["cfg.usr", "cfg.roles", "cfg.pagos", "cfg.integ", "sus.sus", "fin.fin", "rep.saldo"]);

const TODAS: string[] = [];
for (const s of SECTORES) { for (const [id, , , c] of s.filas) for (const x of c) TODAS.push(`${id}.${x}`); for (const [id] of s.especiales) TODAS.push(id); }
export const TOTAL = TODAS.length;
const has = (...p: string[]) => TODAS.filter((k) => p.some((x) => k === x || k.startsWith(x + ".")));

// Permisos sugeridos de fábrica por rol.
export const SUGERIDOS: Record<string, Set<string>> = {
  duena: new Set(TODAS),
  admin: new Set(TODAS.filter((k) => !k.startsWith("sus."))),
  cajero: new Set([...has("pos.tab.v", "pos.tab.e", "pos.mesas", "pos.kds.v", "pos.hist", "pos.tiempos", "caja.caja", "cli.cli.v", "cli.cli.e", "cli.sat.v", "cli.cum.v",
    "loy.tarj.v", "loy.miem.v", "loy.miem.e", "canal.tienda.v", "canal.tienda.e", "canal.llam", "canal.ws", "rep.seg", "carta.prod.v"),
    "pos.cobrar", "pos.desc", "pos.mover", "pos.online", "pos.rider", "pos.reimp", "carta.agot", "caja.mov", "loy.sello", "loy.canje"]),
  garzon: new Set([...has("pos.mesas", "pos.kds.v", "canal.llam", "carta.prod.v"), "pos.mover", "pos.reimp", "carta.agot"]),
  cocina: new Set([...has("pos.kds"), "carta.agot"]),
  visor: new Set(TODAS.filter((k) => k.endsWith(".v"))),
};

export function conteo(sec: Sector, P: Set<string>): [number, number] {
  let on = 0, tot = 0;
  for (const [id, , , c] of sec.filas) for (const x of c) { tot++; if (P.has(`${id}.${x}`)) on++; }
  for (const [id] of sec.especiales) { tot++; if (P.has(id)) on++; }
  return [on, tot];
}

import { redirect } from "next/navigation";

/**
 * Centro de pedidos salió de Ecommerce y ahora es su propio pilar en
 * /panel/repartidores (sección renombrada). Redirige a Pedidos de la tienda.
 * Esta ruta vieja redirige para no romper enlaces guardados por el staff.
 */
export default function CentroPedidosMoved() {
  redirect("/panel/ecommerce/pedidos");
}

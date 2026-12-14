import { redirect } from "next/navigation";

/**
 * "Tomar pedidos" se movió al pilar Centro de pedidos
 * (ahora /panel/repartidores/tomar-pedidos). Esta ruta vieja redirige para no
 * romper enlaces guardados por el staff.
 */
export default function TomarPedidosMoved() {
  redirect("/panel/repartidores/tomar-pedidos");
}

import { redirect } from "next/navigation";

/**
 * El tablero de "Centro de pedidos" se retiró. Cualquier acceso directo a esta
 * ruta base (favoritos, URL antigua, push viejo) se reenvía a Pedidos de la
 * tienda. Las subrutas (seguimiento, repartidores, reportes-motoristas, saldo)
 * siguen vivas bajo /panel/centro-pedidos/* con su propio layout.
 */
export default function CentroPedidosIndex() {
  redirect("/panel/ecommerce/pedidos");
}

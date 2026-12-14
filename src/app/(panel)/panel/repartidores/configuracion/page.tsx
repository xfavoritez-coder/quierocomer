import { redirect } from "next/navigation";

// La configuración del Centro de pedidos (Toteat, flujo, impresión) se movió a
// Configuración General. Mantenemos esta ruta como redirección por si quedó algún
// enlace o marcador viejo.
export default function CentroPedidosConfigRedirect() {
  redirect("/panel/configuracion/general");
}

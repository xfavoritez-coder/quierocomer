import type { Metadata } from "next";
import Plantilla from "@/components/sitio/producto/Plantilla";
import { TIENDA } from "@/components/sitio/producto/contenido";

const DESC = "Delivery y retiro desde tu propia página, con pagos en línea y 0% de comisión por pedido. Prueba 7 días gratis.";

export const metadata: Metadata = {
  title: "Tienda online para restaurantes sin comisión | QuieroComer",
  description: DESC,
  alternates: { canonical: "https://quierocomer.com/tienda-online" },
  openGraph: { title: "Tienda online para restaurantes sin comisión | QuieroComer", description: DESC, url: "https://quierocomer.com/tienda-online", siteName: "QuieroComer", locale: "es_CL", type: "website" },
};

export default function Pagina() {
  return <Plantilla p={TIENDA} />;
}

import type { Metadata } from "next";
import Plantilla from "@/components/sitio/producto/Plantilla";
import { POS } from "@/components/sitio/producto/contenido";

const DESC = "Caja, mesas, pantalla de cocina y delivery en una sola pantalla. Funciona sin internet. Prueba 7 días gratis.";

export const metadata: Metadata = {
  title: "Punto de venta para restaurantes | QuieroComer",
  description: DESC,
  alternates: { canonical: "https://quierocomer.com/punto-de-venta" },
  openGraph: { title: "Punto de venta para restaurantes | QuieroComer", description: DESC, url: "https://quierocomer.com/punto-de-venta", siteName: "QuieroComer", locale: "es_CL", type: "website" },
};

export default function Pagina() {
  return <Plantilla p={POS} />;
}

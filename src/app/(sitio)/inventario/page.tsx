import type { Metadata } from "next";
import Plantilla from "@/components/sitio/producto/Plantilla";
import { INVENTARIO } from "@/components/sitio/producto/contenido";

const DESC = "Stock por insumo, recetas con costo y margen, descuento automático por venta, compras y mermas. Prueba 7 días gratis.";

export const metadata: Metadata = {
  title: "Inventario y recetas para restaurantes | QuieroComer",
  description: DESC,
  alternates: { canonical: "https://quierocomer.com/inventario" },
  openGraph: { title: "Inventario y recetas para restaurantes | QuieroComer", description: DESC, url: "https://quierocomer.com/inventario", siteName: "QuieroComer", locale: "es_CL", type: "website" },
};

export default function Pagina() {
  return <Plantilla p={INVENTARIO} />;
}

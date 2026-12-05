import type { Metadata } from "next";
import Plantilla from "@/components/sitio/producto/Plantilla";
import { FINANZAS } from "@/components/sitio/producto/contenido";

const DESC = "Flujo de caja por categoría, gastos y conciliación de la cartola del banco con tus ventas. Prueba 7 días gratis.";

export const metadata: Metadata = {
  title: "Finanzas y conciliación bancaria para restaurantes | QuieroComer",
  description: DESC,
  alternates: { canonical: "https://quierocomer.com/finanzas" },
  openGraph: { title: "Finanzas y conciliación bancaria para restaurantes | QuieroComer", description: DESC, url: "https://quierocomer.com/finanzas", siteName: "QuieroComer", locale: "es_CL", type: "website" },
};

export default function Pagina() {
  return <Plantilla p={FINANZAS} />;
}

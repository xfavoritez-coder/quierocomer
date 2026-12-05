import type { Metadata } from "next";
import Plantilla from "@/components/sitio/producto/Plantilla";
import { GESTION } from "@/components/sitio/producto/contenido";

const DESC = "Reportes de todas tus sucursales, roles para tu equipo y cajas que cuadran. Prueba 7 días gratis.";

export const metadata: Metadata = {
  title: "Reportes y gestión multisucursal para restaurantes | QuieroComer",
  description: DESC,
  alternates: { canonical: "https://quierocomer.com/gestion" },
  openGraph: { title: "Reportes y gestión multisucursal para restaurantes | QuieroComer", description: DESC, url: "https://quierocomer.com/gestion", siteName: "QuieroComer", locale: "es_CL", type: "website" },
};

export default function Pagina() {
  return <Plantilla p={GESTION} />;
}

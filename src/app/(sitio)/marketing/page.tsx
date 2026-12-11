import type { Metadata } from "next";
import Plantilla from "@/components/sitio/producto/Plantilla";
import { MARKETING } from "@/components/sitio/producto/contenido";

const DESC = "Recuperación automática por correo con encuesta y cupón de regreso, campañas a los clientes que elijas y correos automáticos de bienvenida y cumpleaños. Prueba 7 días gratis.";

export const metadata: Metadata = {
  title: "Campañas y recuperación de clientes para restaurantes | QuieroComer",
  description: DESC,
  alternates: { canonical: "https://quierocomer.com/marketing" },
  openGraph: { title: "Campañas y recuperación de clientes para restaurantes | QuieroComer", description: DESC, url: "https://quierocomer.com/marketing", siteName: "QuieroComer", locale: "es_CL", type: "website" },
};

export default function Pagina() {
  return <Plantilla p={MARKETING} />;
}

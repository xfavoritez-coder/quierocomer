import type { Metadata } from "next";
import Plantilla from "@/components/sitio/producto/Plantilla";
import { MARKETING } from "@/components/sitio/producto/contenido";

const DESC = "Todos tus clientes en una lista y recuperación automática por correo con encuesta y cupón de regreso. Prueba 7 días gratis.";

export const metadata: Metadata = {
  title: "Recuperación de clientes para restaurantes | QuieroComer",
  description: DESC,
  alternates: { canonical: "https://quierocomer.com/marketing" },
  openGraph: { title: "Recuperación de clientes para restaurantes | QuieroComer", description: DESC, url: "https://quierocomer.com/marketing", siteName: "QuieroComer", locale: "es_CL", type: "website" },
};

export default function Pagina() {
  return <Plantilla p={MARKETING} />;
}

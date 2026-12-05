import type { Metadata } from "next";
import Plantilla from "@/components/sitio/producto/Plantilla";
import { FIDELIZACION } from "@/components/sitio/producto/contenido";

const DESC = "Tarjeta de sellos en Apple Wallet y Google Wallet, con premios, avisos y saludo de cumpleaños. Prueba 7 días gratis.";

export const metadata: Metadata = {
  title: "Tarjeta de sellos digital para restaurantes | QuieroComer",
  description: DESC,
  alternates: { canonical: "https://quierocomer.com/fidelizacion" },
  openGraph: { title: "Tarjeta de sellos digital para restaurantes | QuieroComer", description: DESC, url: "https://quierocomer.com/fidelizacion", siteName: "QuieroComer", locale: "es_CL", type: "website" },
};

export default function Pagina() {
  return <Plantilla p={FIDELIZACION} />;
}

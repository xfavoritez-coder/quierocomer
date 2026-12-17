import type { Metadata } from "next";
import Plantilla from "@/components/sitio/producto/Plantilla";
import { RESERVAS } from "@/components/sitio/producto/contenido";

const DESC = "Reservas de mesa para tu restaurante: tus clientes reservan en 4 pasos, la mesa del salón se asigna sola, el garzón ve las reservas de hoy, correo «¿vienes?» antes de la visita y encuesta después. Prueba 7 días gratis.";

export const metadata: Metadata = {
  title: "Reservas online para restaurantes | QuieroComer",
  description: DESC,
  alternates: { canonical: "https://quierocomer.com/reservas" },
  openGraph: { title: "Reservas online para restaurantes | QuieroComer", description: DESC, url: "https://quierocomer.com/reservas", siteName: "QuieroComer", locale: "es_CL", type: "website" },
};

export default function Pagina() {
  return <Plantilla p={RESERVAS} />;
}

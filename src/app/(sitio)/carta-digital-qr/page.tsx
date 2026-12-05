import type { Metadata } from "next";
import Plantilla from "@/components/sitio/producto/Plantilla";
import { CARTA } from "@/components/sitio/producto/contenido";

const DESC = "Carta QR con fotos, en español, inglés y portugués, con llamado al garzón y estadísticas. Prueba 7 días gratis.";

export const metadata: Metadata = {
  title: "Carta digital QR para restaurantes | QuieroComer",
  description: DESC,
  alternates: { canonical: "https://quierocomer.com/carta-digital-qr" },
  openGraph: { title: "Carta digital QR para restaurantes | QuieroComer", description: DESC, url: "https://quierocomer.com/carta-digital-qr", siteName: "QuieroComer", locale: "es_CL", type: "website" },
};

export default function Pagina() {
  return <Plantilla p={CARTA} />;
}

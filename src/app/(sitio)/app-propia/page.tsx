import type { Metadata } from "next";
import Plantilla from "@/components/sitio/producto/Plantilla";
import { APP } from "@/components/sitio/producto/contenido";

const DESC = "Tu app en App Store y Google Play, con pedidos directos, notificaciones y productos exclusivos.";

export const metadata: Metadata = {
  title: "App propia para tu restaurante | QuieroComer",
  description: DESC,
  alternates: { canonical: "https://quierocomer.com/app-propia" },
  openGraph: { title: "App propia para tu restaurante | QuieroComer", description: DESC, url: "https://quierocomer.com/app-propia", siteName: "QuieroComer", locale: "es_CL", type: "website" },
};

export default function Pagina() {
  return <Plantilla p={APP} />;
}

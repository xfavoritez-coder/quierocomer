import type { Metadata } from "next";
import LandingV3 from "@/components/landing/v3/LandingV3";
import { CSS } from "@/components/landing/v3/contenido";

export const metadata: Metadata = {
  title: "QuieroComer — Software para restaurantes: menú digital, punto de venta y tienda online",
  description:
    "Menú digital, punto de venta y tienda online que funcionan juntos. Lo configuras tú mismo en minutos. Prueba 7 días gratis, con todo activado.",
  keywords: [
    "carta digital restaurante",
    "carta QR restaurante Chile",
    "menú digital con fotos",
    "programa fidelización restaurante",
    "pedidos online restaurante",
    "software restaurante Chile",
    "QuieroComer",
  ],
  openGraph: {
    title: "QuieroComer — Software para restaurantes: menú digital, punto de venta y tienda online",
    description:
      "Menú digital, punto de venta y tienda online que funcionan juntos. Prueba 7 días gratis.",
    url: "https://quierocomer.com",
    siteName: "QuieroComer",
    locale: "es_CL",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "QuieroComer — Software para restaurantes: menú digital, punto de venta y tienda online",
    description:
      "Menú digital, punto de venta y tienda online que funcionan juntos.",
  },
  alternates: {
    canonical: "https://quierocomer.com",
  },
};

export default function HomePage() {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,400;14..32,500;14..32,600;14..32,700&display=swap" precedence="default" />
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <LandingV3 />
    </>
  );
}

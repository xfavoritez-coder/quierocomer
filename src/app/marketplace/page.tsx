import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import MarketplaceLanding from "@/components/marketplace/MarketplaceLanding";
import "./landing.css";

// Landing «Marketplace QuieroComer · Muy pronto» (dic 2026). Página fija: no consulta la base de datos.
// Fuera de Google (noindex): es para mostrarla a los locales, no para que la encuentre la competencia.
export const dynamic = "force-static";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--f-inter", weight: ["400", "500", "600", "700", "800", "900"] });

export const metadata: Metadata = {
  title: "Marketplace QuieroComer · Muy pronto",
  description: "Tu local y tus platos, en un solo lugar. Sin comisiones, directo a ti. Publica tu local en el Marketplace de QuieroComer.",
  robots: { index: false, follow: false },
  openGraph: {
    title: "Marketplace QuieroComer · Muy pronto",
    description: "Tu local y tus platos, en un solo lugar. Sin comisiones, directo a ti. Publica tu local antes del lanzamiento.",
    url: "https://quierocomer.com/marketplace",
    siteName: "QuieroComer",
    locale: "es_CL",
    type: "website",
  },
};

export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1 };

export default function MarketplacePage() {
  return (
    <div className={inter.variable}>
      <MarketplaceLanding />
    </div>
  );
}

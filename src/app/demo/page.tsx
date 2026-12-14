import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import MarketplaceDemo from "@/components/marketplace/MarketplaceDemo";
import { cargarMarketplace } from "@/lib/marketplace/demo";
import "./demo.css";

// Datos reales cacheados 60 s (abierto/cerrado se refresca cada minuto).
export const revalidate = 60;

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--f-inter", weight: ["400", "500", "600", "700", "800", "900"] });

export const metadata: Metadata = {
  title: "QuieroComer · Descubre qué y dónde comer",
  description: "Platos reales de locales de Santiago, con foto y precio. Pides directo al local, sin intermediarios.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default async function DemoPage() {
  const data = await cargarMarketplace();
  return (
    <div className={inter.variable}>
      <MarketplaceDemo data={data} />
    </div>
  );
}

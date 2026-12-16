import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import ContactoMk from "@/components/marketplace/ContactoMk";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--f-inter", weight: ["400", "500", "600", "700", "800"] });

export const metadata: Metadata = {
  title: "Contacto · QuieroComer",
  description: "Escríbenos por un pedido, un local o una sugerencia. Te respondemos a tu correo.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function ContactoPage() {
  return (
    <div className={inter.variable}>
      <ContactoMk />
    </div>
  );
}

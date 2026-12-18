import type { Metadata, Viewport } from "next";
import { inter } from "@/lib/fonts";
import ContactoMk from "@/components/marketplace/ContactoMk";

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

// Sitio comercial de quierocomer.com (portada, precios y, más adelante, páginas de producto).
// Todo el CSS va bajo .qs para no tocar el panel, la carta ni las tiendas.
import { Inter } from "next/font/google";
import Encabezado from "@/components/sitio/Encabezado";
import Pie from "@/components/sitio/Pie";
import ModalPrueba from "@/components/sitio/ModalPrueba";
import "@/components/sitio/sitio.css";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--f-inter" });

export default function SitioLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`qs ${inter.variable}`}>
      <a className="saltar" href="#contenido">Saltar al contenido</a>
      <Encabezado />
      <main id="contenido">{children}</main>
      <Pie />
      <ModalPrueba />
    </div>
  );
}

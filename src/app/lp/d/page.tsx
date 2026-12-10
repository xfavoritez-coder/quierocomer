// Experimento de la portada · variante D: el sitio anterior de quierocomer.com (dueño, dic 2026), donde el local
// sube su carta. Es la misma landing que había antes del rediseño (src/components/landing/LandingPage.tsx), sin
// tocar. Se muestra en quierocomer.com/ a una parte de los visitantes (src/proxy.ts); aquí no se indexa.
import type { Metadata } from "next";
import LandingPage from "@/components/landing/LandingPage";
import ExpContador from "@/components/sitio/ExpContador";

export const metadata: Metadata = {
  title: "QuieroComer — Tu restaurante puede vender más",
  description: "Sube tu carta y te la dejamos lista: menú digital, punto de venta y tienda online para tu restaurante.",
  robots: { index: false, follow: true },
  alternates: { canonical: "https://quierocomer.com" },
};

export default function VarianteD() {
  return <><ExpContador variante="d" /><LandingPage initialTitleText="Tu restaurante puede vender más." initialTitleId={null} /></>;
}

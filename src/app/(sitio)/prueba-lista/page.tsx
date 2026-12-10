import type { Metadata } from "next";
import PruebaLista from "@/components/sitio/PruebaLista";
import "@/components/sitio/lp/lp.css";

// Página de éxito del registro de la prueba de 7 días (dueño, dic 2026). Llega desde el formulario de cualquiera de
// las tres portadas del experimento. Aquí se mandan los eventos de registro a Meta y Google.
export const metadata: Metadata = {
  title: "Revisa tu correo — QuieroComer",
  robots: { index: false, follow: false },
};

export default function Page() {
  return <PruebaLista />;
}

import type { Metadata } from "next";
import Legal from "@/components/sitio/Legal";
import { TERMINOS, TERMINOS_FECHA, TERMINOS_VERSION } from "@/lib/legal/terminos";

export const metadata: Metadata = {
  title: "Términos y condiciones · QuieroComer",
  description: "Términos y condiciones del servicio QuieroComer para restaurantes: planes, pagos, pedidos, contenido y datos.",
  alternates: { canonical: "https://quierocomer.com/terminos" },
};

export default function Terminos() {
  return (
    <Legal
      titulo="Términos y condiciones"
      bajada="Las reglas de uso de QuieroComer, escritas en simple: qué te entregamos, qué te pedimos y cómo cuidamos los datos de tu local y de tus clientes."
      fecha={TERMINOS_FECHA}
      version={TERMINOS_VERSION}
      secciones={TERMINOS}
      otra={{ href: "/privacidad", label: "Política de privacidad" }}
    />
  );
}

import type { Metadata } from "next";
import Legal from "@/components/sitio/Legal";
import { PRIVACIDAD, TERMINOS_FECHA, TERMINOS_VERSION } from "@/lib/legal/terminos";

export const metadata: Metadata = {
  title: "Política de privacidad · QuieroComer",
  description: "Cómo QuieroComer trata los datos de los locales y de sus clientes: qué datos, para qué, con quién se comparten y tus derechos.",
  alternates: { canonical: "https://quierocomer.com/privacidad" },
};

export default function Privacidad() {
  return (
    <Legal
      titulo="Política de privacidad"
      bajada="Qué datos tratamos, para qué los usamos y cómo puedes pedir verlos, corregirlos o borrarlos."
      fecha={TERMINOS_FECHA}
      version={TERMINOS_VERSION}
      secciones={PRIVACIDAD}
      otra={{ href: "/terminos", label: "Términos y condiciones" }}
    />
  );
}

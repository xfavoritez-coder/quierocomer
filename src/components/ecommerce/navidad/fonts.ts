// Loaders de next/font/google en un módulo dedicado (NO "use client").
// Cargarlos dentro de NavidadLanding.tsx (que es "use client") dispara de forma
// intermitente el bug de Turbopack "next/font/google queries have exactly one entry"
// al restaurar el caché de build en Vercel. El patrón recomendado por Next es
// definir las fuentes en un módulo aparte y reutilizar los objetos exportados.
import { Fraunces, DM_Sans } from "next/font/google";

export const serif = Fraunces({
  subsets: ["latin"],
  weight: ["600", "700"],
  style: ["normal", "italic"],
  display: "swap",
});

export const sans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

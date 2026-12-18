// Fuentes de la landing de Navidad. Se auto-alojan con next/font/local en el módulo
// central (@/lib/fonts) para no depender del módulo interno de next/font/google de
// Turbopack, que fallaba de forma intermitente al restaurar el caché de build en Vercel.
// Se definen en un módulo aparte (NO "use client") y se reutilizan los objetos exportados.
export { serif, sans } from "@/lib/fonts";

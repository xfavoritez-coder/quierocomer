// Fuentes auto-alojadas con next/font/local (archivos variables en ./files).
//
// Antes se cargaban con next/font/google, pero el módulo interno de fuentes de
// Turbopack (@vercel/turbopack-next/internal/font/google/font) falla de forma
// intermitente en los builds de Vercel (ver el comentario histórico en
// next.config.ts). Al servir los .woff2 desde el propio repo, el build ya no
// depende de ese módulo ni de descargar nada de Google, y deja de flaquear.
//
// NO marcar este módulo como "use client": los loaders de next/font deben vivir
// en un módulo de servidor y reutilizarse desde donde se necesiten.
import localFont from "next/font/local";

// Inter variable (100–900). Reemplaza Inter({ subsets:["latin"], variable:"--f-inter" }).
export const inter = localFont({
  src: "./files/inter-latin-wght-normal.woff2",
  variable: "--f-inter",
  display: "swap",
  weight: "100 900",
});

// Fraunces variable, normal + itálica (landing de Navidad; se usa serif.style.fontFamily).
export const serif = localFont({
  src: [
    { path: "./files/fraunces-latin-wght-normal.woff2", style: "normal", weight: "100 900" },
    { path: "./files/fraunces-latin-wght-italic.woff2", style: "italic", weight: "100 900" },
  ],
  display: "swap",
});

// DM Sans variable (100–1000); se usa sans.className.
export const sans = localFont({
  src: "./files/dm-sans-latin-wght-normal.woff2",
  display: "swap",
  weight: "100 1000",
});

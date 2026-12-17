import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

// Fija la raíz del workspace a esta carpeta (evita que Next infiera mal la raíz
// por un package-lock.json suelto en el Home del usuario).
const projectRoot = fileURLToPath(new URL(".", import.meta.url));

const nextConfig: NextConfig = {
  // En Vercel NO fijamos turbopack.root: choca con el `outputFileTracingRoot` que
  // inyecta Vercel (/vercel/build) y ese desajuste rompe la resolución del módulo
  // interno de fuentes de Turbopack (@vercel/turbopack-next/internal/font/google/font),
  // tirando el build de next/font/google. En local sí lo fijamos para que Next no
  // infiera mal la raíz del workspace por un package-lock.json suelto en el Home.
  ...(process.env.VERCEL ? {} : { turbopack: { root: projectRoot } }),
  serverExternalPackages: ["@napi-rs/canvas", "pdfjs-dist", "pdf-lib"],
  async rewrites() {
    return [
      { source: '/tienda/:path*', destination: '/ecommerce/:path*' },
    ]
  },
  async redirects() {
    return [
      // Solo en quierocomer.com: en el dominio propio de un local, /carta-qr es su carta (src/lib/qr/cartaDominio.ts).
      { source: '/carta-qr', has: [{ type: 'host', value: '(?:(?:www\\.)?quierocomer\\.com|localhost|127\\.0\\.0\\.1|.*\\.vercel\\.app)' }], destination: '/carta-digital-qr', permanent: true },
      { source: '/carta-digital', destination: '/carta-digital-qr', permanent: true },
      { source: '/localesfeed/mapa', destination: '/localesfeed?tab=mapa', permanent: false },
      // WhatsApp truncó la URL y la mostró como "...quina" — redirige al local correcto
      { source: '/...quina', destination: 'https://quierocomer.com/pedir/el-menu-de-la-esquina', permanent: false },
      { source: '/%E2%80%A6quina', destination: 'https://quierocomer.com/pedir/el-menu-de-la-esquina', permanent: false },
      // «Centro de pedidos» se renombró a «Repartidores» (su tablero se retiró).
      // El índice viejo (tablero muerto) manda a Pedidos de la tienda; las subrutas
      // viajan a /panel/repartidores/* (la gestión de flota quedó como índice).
      { source: '/panel/centro-pedidos', destination: '/panel/ecommerce/pedidos', permanent: false },
      { source: '/panel/centro-pedidos/repartidores', destination: '/panel/repartidores', permanent: false },
      { source: '/panel/centro-pedidos/:path*', destination: '/panel/repartidores/:path*', permanent: false },
    ]
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**" },
    ],
    formats: ["image/webp", "image/avif"],
    deviceSizes: [640, 750, 828, 1080, 1200, 1600],
    imageSizes: [128, 256, 384, 640],
    minimumCacheTTL: 2592000, // 30 días — imágenes de platos/logos no cambian frecuentemente
    // Next.js 16 requiere declarar las calidades usadas en next/image
    qualities: [75, 80, 95],
  },
  async headers() {
    return [
      {
        source: "/subircarta.html",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
        ],
      },
      {
        source: "/qr/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
        ],
      },
      {
        source: "/landing",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
        ],
      },
      {
        source: "/((?!qr/|landing).*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;

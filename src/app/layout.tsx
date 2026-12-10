import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";
import MetaPixel from "@/components/MetaPixel";

export const metadata: Metadata = {
  metadataBase: new URL("https://quierocomer.com"),
  icons: { icon: "/logo.png", shortcut: "/logo.png" },
  // Safari (iPhone/iPad) convierte solo teléfonos/correos/direcciones en enlaces
  // modificando el DOM por debajo de React; al re-renderizar (paginar, ordenar)
  // React no encuentra sus nodos y cae con "The object can not be found here".
  formatDetection: { telephone: false, email: false, address: false, date: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        {/* El traductor de Chrome (Android con el teléfono en otro idioma) reemplaza los textos por <font>; luego React
            intenta quitar o insertar junto a nodos que ya no están ahí, lanza NotFoundError y la página cae a la de
            error («Estamos con alta demanda»). Pasó en la carta QR de La Oveja Negra (dic 2026). Esto solo evita
            el error en ese caso; si el nodo está donde React espera, todo funciona igual que antes. */}
        <script dangerouslySetInnerHTML={{ __html: `(function(){if(typeof Node!=="function"||!Node.prototype)return;var r=Node.prototype.removeChild;Node.prototype.removeChild=function(c){if(c&&c.parentNode!==this){if(c.parentNode)return r.call(c.parentNode,c);return c}return r.apply(this,arguments)};var i=Node.prototype.insertBefore;Node.prototype.insertBefore=function(n,ref){if(ref&&ref.parentNode!==this){return i.call(ref.parentNode||this,n,ref.parentNode?ref:null)}return i.apply(this,arguments)}})();` }} />
        <link rel="alternate" hrefLang="es" href="https://quierocomer.com" />
        <link rel="alternate" hrefLang="es-CL" href="https://quierocomer.com" />
        <link rel="alternate" hrefLang="x-default" href="https://quierocomer.com" />
        <link rel="preconnect" href="https://awbeyxfqtrdfhengabmw.supabase.co" />
        <link rel="preconnect" href="https://cdn.bistrify.app" />
        <link rel="dns-prefetch" href="https://cdn.mer-cat.com" />
        {/* Bloquea el render hasta leer el tema guardado — evita flash al recargar */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem('qc_theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}` }} />
        <Script src="https://www.googletagmanager.com/gtag/js?id=G-GRX2MV6SDD" strategy="afterInteractive" />
        <Script id="gtag-init" strategy="afterInteractive">{`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', 'G-GRX2MV6SDD');
        `}</Script>
        {/* Meta Pixel: solo en quierocomer.com (marketing); NO en las tiendas de los locales. */}
        <script dangerouslySetInnerHTML={{ __html: `(function(c,l,a,r,i,t,y){var x=['ventas','alleria-pizza','alleria-delivery','hand-roll','horusvegan','el-menu-de-la-esquina','guffsushi','nascosto-pizzeria','la-oveja-negra-restaurante','cuartel-50-restaurante'];if(x.indexOf(window.location.pathname.split('/')[1])!==-1)return;c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","ykbsgbbc68");` }} />
      </head>
      <body>
        <MetaPixel />
        {children}
      </body>
    </html>
  );
}

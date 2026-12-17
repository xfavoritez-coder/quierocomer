import type { Metadata } from "next";
import { FAQ, WHATSAPP_URL } from "@/components/sitio/datos";
import { Cierre } from "@/components/sitio/Pie";
import Tabla, { type Tab } from "./Tabla";

// Mismas claves que las pestañas de Tabla.tsx (no se importan de ahí: es un archivo de cliente).
const TABS_OK: Tab[] = ["punto-de-venta", "tienda-online", "carta-y-loyalty", "modulos"];

const DESC = "Precios de QuieroComer: punto de venta desde $19.900, tienda online sin comisión desde $19.900, carta QR gratis, loyalty $19.900 y módulos desde $5.900 al mes más IVA. Hasta 20% de descuento juntando productos y 20% pagando el año. 7 días gratis, sin permanencia.";

export const metadata: Metadata = {
  title: "Precios · QuieroComer",
  description: DESC,
  openGraph: { title: "Precios · QuieroComer", description: DESC, url: "https://quierocomer.com/precios", siteName: "QuieroComer", locale: "es_CL", type: "website" },
  alternates: { canonical: "https://quierocomer.com/precios" },
};

const jsonLd = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };

// La pestaña se lee en el servidor (?ver=...&pago=anual) para que la página llegue ya armada con la pestaña correcta.
export default async function Precios({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const sp = await searchParams;
  const ver = TABS_OK.find((t) => t === sp.ver) ?? "punto-de-venta";
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <section className="sec pr-sec">
        <div className="w">
          <div className="c">
            <h1 className="h1">Precios simples.</h1>
            <p className="lead mx" style={{ maxWidth: 620, marginTop: 18 }}>Contrata solo una parte o junta varias y ahorra hasta 20%: todo queda conectado en el mismo panel. Precios mensuales más IVA, 7 días gratis y sin permanencia.</p>
          </div>
          <Tabla key={`${ver}-${sp.pago === "anual"}`} ver={ver} pago={sp.pago === "anual"} />
          <div className="pr-notas">
            <div><b>Varias sucursales</b><span>Cada sucursal adicional tiene 20% de descuento.</span></div>
            <div><b>IVA</b><span>Todos los precios son mensuales y se les suma IVA.</span></div>
            <div><b>Sin permanencia</b><span>Pagas mes a mes, o el año con 20% de descuento. Cancelas cuando quieras.</span></div>
            <div><b>¿No sabes qué elegir?</b><span><a className="lnk" href={WHATSAPP_URL} target="_blank" rel="noopener">Escríbenos por WhatsApp</a></span></div>
          </div>
        </div>
      </section>
      <section className="sec g" id="preguntas">
        <div className="w faq faq-c">
          <h2 className="h3 c" style={{ marginBottom: 28 }}>Preguntas frecuentes</h2>
          {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
      </section>
      <Cierre />
    </>
  );
}

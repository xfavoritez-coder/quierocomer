import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { PublicarLocalForm } from "@/components/marketplace/MarketplaceLanding";
import "../marketplace/landing.css";

// «Agrega tu local» (dueño, dic 2026): mismo formulario y diseño que «Publica tu local» del Marketplace.
// Deja al local en el CRM como «nuevo» (origen agregarlocal) y, si sube su carta, la pasa por el conversor de
// «Sube tu carta». La herramienta antigua (leer carta y crear el local al tiro) quedó en /agregarlocal/interno,
// solo para superadmin.
export const dynamic = "force-static";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--f-inter", weight: ["400", "500", "600", "700", "800", "900"] });

export const metadata: Metadata = {
  title: "Agrega tu local · QuieroComer",
  description: "Suma tu local a QuieroComer: déjanos tus datos y tu carta, la convertimos en una carta digital con fotos y te contactamos.",
  alternates: { canonical: "https://quierocomer.com/agregarlocal" },
};

export const viewport: Viewport = { themeColor: "#ffffff", width: "device-width", initialScale: 1 };

export default function AgregarLocalPage() {
  return (
    <div className={inter.variable}>
      <div className="mkl">
        <header className="mkl-top">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <a className="mkl-logo" href="/"><img src="/logo.png" alt="" width={26} height={26} /><span>QuieroComer</span></a>
          <a className="mkl-btn sm gh" href="/entrar">Entrar</a>
        </header>
        <section className="mkl-sec mkl-pub">
          <div className="mkl-pub-tx">
            <h2>Agrega tu local</h2>
            <p>Déjanos tus datos y tu carta. La convertimos en una carta digital con fotos y te escribimos por WhatsApp para dejar todo listo.</p>
            <p>¿Ya tienes cuenta? <a href="/entrar" style={{ color: "#A86E00", fontWeight: 700 }}>Entra a tu panel</a></p>
          </div>
          <PublicarLocalForm origen="agregarlocal" boton="Agregar mi local" />
        </section>
        <footer className="mkl-ft">QuieroComer · Hecho en Chile</footer>
      </div>
    </div>
  );
}

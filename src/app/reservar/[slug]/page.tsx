// Página pública de reservas en QuieroComer: quierocomer.com/reservar/<slug>. En el dominio propio del local
// es <dominio>/reservas (src/app/ecommerce/[slug]/reservas). Pantalla: src/components/reservas/ReservarApp.tsx.
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import ReservarApp from "@/components/reservas/ReservarApp";
import { cargarPagina } from "@/lib/reservas/pagina";

export const dynamic = "force-dynamic";
export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" as const, themeColor: "#F5F5F4" };

const BASE = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const d = await cargarPagina(slug).catch(() => null);
  if (!d) return { title: "Reservas", robots: { index: false } };
  const n = d.marca || d.locales[0].nombre;
  return { title: `Reservar en ${n}`, description: `Reserva tu mesa en ${n} en segundos.`, ...(d.locales[0].logoUrl ? { icons: { icon: d.locales[0].logoUrl } } : {}) };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const d = await cargarPagina(slug);
  if (!d) notFound();
  return <ReservarApp locales={d.locales} marca={d.marca} base={BASE} />;
}

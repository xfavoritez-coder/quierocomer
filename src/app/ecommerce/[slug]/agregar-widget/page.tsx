import type { Metadata } from "next";
import { loadEcommerceTenantCached, loadEcommerceBrandByDomain } from "@/lib/ecommerce/storefront-data";
import AgregarWidgetCliente from "./AgregarWidgetCliente";

export const dynamic = "force-dynamic";

async function resolveTenant(slug: string) {
  let t = await loadEcommerceTenantCached(slug);
  if (!t && slug.includes(".")) {
    const brand = await loadEcommerceBrandByDomain(slug);
    if (brand?.branches.length) t = await loadEcommerceTenantCached(brand.branches[0].slug);
  }
  return t;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const t = await resolveTenant(slug);
  const name = t?.name || "la tienda";
  return {
    title: `Agregar widget · ${name}`,
    description: `Agrega el widget de ${name} a la pantalla de inicio de tu teléfono.`,
    robots: { index: false, follow: false },
  };
}

export default async function AgregarWidgetPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await resolveTenant(slug);
  const nombre = t?.name || "la tienda";
  const logo = (t as { logoUrl?: string | null } | null)?.logoUrl ?? null;
  return <AgregarWidgetCliente nombre={nombre} logo={logo} />;
}

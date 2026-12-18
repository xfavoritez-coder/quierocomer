import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import type { Metadata } from "next";
import { loadEcommerceTenant, loadEcommerceTenantCached, loadEcommerceBrandByDomain } from "@/lib/ecommerce/storefront-data";
import CheckoutForm from "@/components/ecommerce/CheckoutForm";
import BarraVistaPrevia from "@/components/ecommerce/BarraVistaPrevia";
import { enVistaPreviaSlug, conPagoDePrueba } from "@/lib/ecommerce/vistaPrevia";
import GtmScript from "@/components/ecommerce/GtmScript";
import { pixelConMarca } from "@/lib/meta/pixelMarca";
import MetaPixelScript from "@/components/ecommerce/MetaPixelScript";

export const dynamic = "force-dynamic";

// viewport-fit=cover para que env(safe-area-inset-*) funcione dentro de la app
// nativa (WebView) — header y botones respetan el notch/home-indicator.
export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover" as const,
};

async function resolveTenant(slug: string) {
  // Flujo normal (no vista previa): versión cacheada para no pegar a la BD en cada visita.
  let tenant = await loadEcommerceTenantCached(slug);
  if (!tenant && slug.includes(".")) {
    const brand = await loadEcommerceBrandByDomain(slug);
    if (brand?.branches.length) {
      // Leer la sucursal que el usuario tenía seleccionada (cookie grabada por BrandStore).
      const cookieStore = await cookies();
      const savedSlug = cookieStore.get(`qc-bb:${brand.brandSlug}`)?.value;
      const branchSlug = (savedSlug && brand.branches.find((b) => b.slug === savedSlug))
        ? savedSlug
        : brand.branches[0].slug;
      tenant = await loadEcommerceTenantCached(branchSlug);
    }
  }
  return tenant;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const tenant = (await resolveTenant(slug)) ?? (!slug.includes(".") && (await enVistaPreviaSlug(slug)) ? await loadEcommerceTenant(slug, { previa: true }) : null);
  if (!tenant) return {};
  const iconUrl = tenant.faviconUrl || tenant.logoUrl;
  return {
    title: `Finalizar pedido · ${tenant.name}`,
    ...(iconUrl ? { icons: { icon: iconUrl, shortcut: iconUrl, apple: iconUrl } } : {}),
  };
}

export default async function EcommerceCheckoutPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params;
  // ?theme=impact|modern|base: ver el checkout con otro tema (igual que la tienda; solo cambia el diseño).
  const tema = (await searchParams).theme;
  // Vista previa del dueño (lib/ecommerce/vistaPrevia): checkout de prueba, aunque la tienda no esté activada.
  const previa = !slug.includes(".") && (await enVistaPreviaSlug(slug));
  const encontrado = previa ? await loadEcommerceTenant(slug, { previa: true }) : await resolveTenant(slug);
  if (!encontrado) return notFound();
  const base = previa ? conPagoDePrueba(encontrado) : encontrado;
  const tenant = tema === "impact" || tema === "modern" || tema === "base" ? { ...base, theme: tema as "impact" | "modern" | "base" } : base;
  const basePath = slug.includes(".") ? "" : (tenant.customDomain && slug === tenant.customDomain ? "" : `/ecommerce/${tenant.slug}`);
  if (previa) return <><meta name="robots" content="noindex,nofollow" /><BarraVistaPrevia activa={false} /><CheckoutForm tenant={tenant} basePath={basePath} previa /></>;
  return <><GtmScript id={tenant.gtmId} /><MetaPixelScript id={await pixelConMarca(tenant.id, tenant.metaPixelId)} /><CheckoutForm tenant={tenant} basePath={basePath} /></>;
}

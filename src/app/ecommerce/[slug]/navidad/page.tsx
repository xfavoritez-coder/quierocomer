// Página de pedidos de Navidad (dic 2026): kojo.cl/navidad, handroll.cl/navidad, o
// quierocomer.com/ecommerce/<slug>/navidad. El cliente elige día y hora, arma su pedido
// con la «carta de Navidad» que eligió el local (Tienda online › Navidad) y paga en el
// checkout de siempre, que en este modo obliga a pagar online y deja el pedido programado.
// Configuración: src/lib/ecommerce/navidad.ts. Pantalla: src/components/ecommerce/navidad/NavidadLanding.tsx.
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getEcommerceStorefront, loadEcommerceBrandByDomain, type StorefrontData, type StoreProduct, type BrandData } from "@/lib/ecommerce/storefront-data";
import { leerNavidad, franjasNavidad } from "@/lib/ecommerce/navidad";
import { normNombre } from "@/lib/ecommerce/navidad-shared";
import NavidadLanding, { type NavidadSucursal } from "@/components/ecommerce/navidad/NavidadLanding";
import GtmScript from "@/components/ecommerce/GtmScript";
import MetaPixelScript from "@/components/ecommerce/MetaPixelScript";
import PageHitTracker from "@/components/PageHitTracker";

export const dynamic = "force-dynamic";

const ONLINE = ["webpay", "flow", "mercadopago", "tuu"];

export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" as const, themeColor: "#A51C25" };

interface Cargado {
  nombre: string;
  logoUrl: string | null;
  faviconUrl: string | null;
  basePath: string;
  brandSlug: string | null;
  sucursales: StorefrontData[];
  gtmId: string | null;
  metaPixelId: string | null;
  marca: BrandData | null;
}

async function cargar(slug: string): Promise<Cargado | null> {
  if (slug.includes(".")) {
    const brand = await loadEcommerceBrandByDomain(slug);
    if (brand && brand.branches.length > 0) {
      const visibles = brand.branches.filter((b) => !b.hidden);
      const lista = (visibles.length ? visibles : brand.branches).slice(0, 12);
      const datos = (await Promise.all(lista.map((b) => getEcommerceStorefront(b.slug)))).filter((d): d is StorefrontData => !!d);
      if (!datos.length) return null;
      // Logo: el mismo del header de la tienda (el de la sucursal); el de la marca suele ser el cuadrado para redes.
      return { nombre: brand.brandName, logoUrl: datos[0].tenant.logoUrl || brand.logoUrl, faviconUrl: brand.faviconUrl || brand.logoUrl, basePath: "", brandSlug: brand.brandSlug, sucursales: datos, gtmId: brand.gtmId ?? datos[0].tenant.gtmId, metaPixelId: brand.metaPixelId ?? datos[0].tenant.metaPixelId, marca: brand };
    }
  }
  const data = await getEcommerceStorefront(slug);
  if (!data) return null;
  const basePath = data.tenant.customDomain && slug === data.tenant.customDomain ? "" : `/ecommerce/${data.tenant.slug}`;
  return { nombre: data.tenant.name, logoUrl: data.tenant.logoUrl, faviconUrl: data.tenant.faviconUrl || data.tenant.logoUrl, basePath, brandSlug: data.tenant.brandSlug, sucursales: [data], gtmId: data.tenant.gtmId, metaPixelId: data.tenant.metaPixelId, marca: null };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = await cargar(slug);
  if (!c) return {};
  const title = `Navidad en ${c.nombre} · Reserva tu pedido`;
  const description = `Reserva tu pedido de Navidad en ${c.nombre}: elige el día y la hora, paga online y listo.`;
  return {
    title, description,
    ...(c.faviconUrl ? { icons: { icon: c.faviconUrl, apple: c.faviconUrl } } : {}),
    openGraph: { title, description, type: "website", ...(c.logoUrl ? { images: [{ url: c.logoUrl }] } : {}) },
  };
}

export default async function NavidadPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await cargar(slug);
  if (!c) return notFound();
  const rep = c.sucursales[0].tenant;
  const cfg = await leerNavidad({ id: rep.id, slug: rep.slug, brandSlug: c.brandSlug });
  if (!cfg.activa) return notFound();
  // Pago por adelantado obligatorio: sin pasarela online no hay página de Navidad.
  const sucursalesPago = c.sucursales.filter((s) => s.tenant.paymentMethods.some((m) => ONLINE.includes(m)));
  if (!sucursalesPago.length) return notFound();

  const elegidos = cfg.productos ? new Set(cfg.productos.map(normNombre)) : null;
  const filtrar = (ps: StoreProduct[]) => ps.filter((p) => !p.hidden && !p.is_sold_out && p.price > 0 && (!elegidos || elegidos.has(normNombre(p.name))));

  const franjas = await franjasNavidad(sucursalesPago.map((s) => s.tenant.id), cfg.dias);
  const sucursales: NavidadSucursal[] = sucursalesPago.map((s) => ({
    id: s.tenant.id,
    slug: s.tenant.slug,
    nombre: s.tenant.branchName || s.tenant.name,
    tenant: s.tenant,
    direccion: s.tenant.address,
    productos: filtrar(s.products),
    categorias: s.categories.map((k) => ({ id: k.id, name: k.name })),
    franjas: franjas[s.tenant.id] ?? { PICKUP: [], DELIVERY: [] },
  })).filter((s) => s.productos.length > 0);
  if (!sucursales.length) return notFound();
  // Marca: para despacho, el selector de la tienda busca el local según la dirección, solo entre los de Navidad.
  const ids = new Set(sucursales.map((s) => s.id));
  const marca = c.marca && sucursales.length > 1 ? { ...c.marca, branches: c.marca.branches.filter((b) => ids.has(b.id)) } : null;

  // La estrella: la que eligió el local; si no, un destacado; si no, el plato más caro con foto.
  const base = sucursales[0].productos;
  const estrella = (cfg.estrella && base.find((p) => normNombre(p.name) === normNombre(cfg.estrella!)))
    || base.find((p) => p.is_hero && p.image_url)
    || [...base].filter((p) => p.image_url).sort((a, b) => b.price - a.price)[0]
    || base[0];

  return (
    <>
      <GtmScript id={c.gtmId} />
      <MetaPixelScript id={c.metaPixelId} />
      <PageHitTracker restaurantId={rep.id} page="ecommerce" />
      <NavidadLanding
        nombre={c.nombre}
        logoUrl={c.logoUrl}
        colorHeader={rep.headerBgColor || rep.primaryColor}
        colorMarca={rep.primaryColor}
        basePath={c.basePath}
        brandSlug={c.brandSlug}
        sucursales={sucursales}
        estrellaNombre={estrella?.name ?? null}
        notasPorProducto={rep.itemNotesEnabled === true}
        marca={marca}
      />
    </>
  );
}

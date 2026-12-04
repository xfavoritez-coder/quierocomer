import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { loadEcommerceTenant } from "@/lib/ecommerce/storefront-data";
import { enVistaPreviaSlug } from "@/lib/ecommerce/vistaPrevia";
import { prisma } from "@/lib/prisma";
import BarraVistaPrevia from "@/components/ecommerce/BarraVistaPrevia";
import PedidoPrueba from "@/components/ecommerce/PedidoPrueba";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pedido de prueba", robots: { index: false, follow: false } };

// Resultado de un pedido de prueba en la vista previa de la tienda (lib/ecommerce/vistaPrevia).
// Solo existe para el dueño o su equipo con la vista previa abierta; para cualquier otro es 404.
export default async function PedidoPruebaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (slug.includes(".") || !(await enVistaPreviaSlug(slug))) return notFound();
  const tenant = await loadEcommerceTenant(slug, { previa: true });
  if (!tenant) return notFound();
  const activa = await prisma.restaurant.findUnique({ where: { id: tenant.id }, select: { ecommerceEnabled: true } }).then((r) => !!r?.ecommerceEnabled);
  return <><BarraVistaPrevia activa={activa} /><PedidoPrueba nombre={tenant.name} logo={tenant.logoUrl} color={tenant.primaryColor} tienda={`/ecommerce/${tenant.slug}`} activa={activa} /></>;
}

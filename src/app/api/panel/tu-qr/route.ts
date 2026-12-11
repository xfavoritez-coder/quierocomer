// «Tu QR» por módulo (dueño, dic 2026): datos para la tarjeta del QR y el cartel (nombre, logo, color, links de cada
// módulo, sucursales de la marca) y los escaneos del mes. GET /api/panel/tu-qr?restaurantId=X
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { assertOwnership } from "@/lib/bodega/recetasApi";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { escaneosDelMes } from "@/lib/qr/escaneos";

const BASE = "https://quierocomer.com";

export async function GET(req: NextRequest) {
  const restaurantId = req.nextUrl.searchParams.get("restaurantId") || "";
  if (!restaurantId) return NextResponse.json({ error: "Falta restaurantId" }, { status: 400 });
  if (!(await assertOwnership(req, restaurantId))) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const r = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    select: { id: true, slug: true, name: true, logoUrl: true, cartaAccentColor: true, ecommerceEnabled: true, ecommerceStoreConfig: true },
  });
  if (!r) return NextResponse.json({ error: "No existe" }, { status: 404 });
  const cfg = parseStoreConfig(r.ecommerceStoreConfig, { accent: r.cartaAccentColor });
  const sinProto = (u: string) => u.replace(/^https?:\/\//, "");

  // Tienda online: la de la marca (si tiene varias sucursales) y la de cada sucursal.
  type Op = { id: string; label: string; qr: string; destino: string; clave: string; sub: string };
  const tienda: Op[] = [];
  if (r.ecommerceEnabled) {
    const marca = cfg.brandSlug;
    const hermanas = marca ? await prisma.restaurant.findMany({
      where: { ecommerceEnabled: true, isActive: true, ecommerceStoreConfig: { path: ["brandSlug"], equals: marca } },
      select: { id: true, slug: true, name: true, ecommerceStoreConfig: true }, orderBy: { createdAt: "asc" },
    }) : [];
    if (marca && hermanas.length > 1) {
      tienda.push({ id: `m:${marca}`, label: "Toda la marca", qr: `${BASE}/q/m/${marca}`, clave: `m:${marca}`,
        destino: sinProto(cfg.brandDomain ? `https://${cfg.brandDomain}` : `${BASE}/ecommerce/marca/${marca}`),
        sub: "Lleva a tu tienda con delivery y retiro. Quien entra elige su sucursal." });
      for (const h of hermanas) {
        const c = parseStoreConfig(h.ecommerceStoreConfig);
        tienda.push({ id: `t:${h.slug}`, label: c.branchName || h.name, qr: `${BASE}/q/t/${h.slug}`, clave: `t:${h.slug}`,
          destino: sinProto(c.customDomain ? `https://${c.customDomain}` : `${BASE}/ecommerce/${h.slug}`),
          sub: `Lleva directo a la tienda de ${c.branchName || h.name}.` });
      }
    } else {
      tienda.push({ id: `t:${r.slug}`, label: r.name, qr: `${BASE}/q/t/${r.slug}`, clave: `t:${r.slug}`,
        destino: sinProto(cfg.customDomain ? `https://${cfg.customDomain}` : `${BASE}/ecommerce/${r.slug}`),
        sub: "Lleva a tu tienda online: delivery o retiro, directo desde el celular." });
    }
  }
  const uno = (m: string, ruta: string, sub: string): Op => ({ id: `${m}:${r.slug}`, label: r.name, qr: `${BASE}/q/${m}/${r.slug}`, clave: `${m}:${r.slug}`, destino: sinProto(`${BASE}${ruta}`), sub });
  const modulos = {
    tienda,
    whatsapp: [uno("w", `/pedir/${r.slug}`, "Lleva a tu carta para pedir: el pedido te llega por WhatsApp.")],
    loyalty: [uno("f", `/fidelidad/${r.slug}`, "Tus clientes lo escanean y guardan su tarjeta de premios en el celular.")],
    links: [uno("p", `/${r.slug}`, "Lleva a tu página de links: carta, pedidos, horarios y redes.")],
  };
  const claves = [...new Set(Object.values(modulos).flat().map((o) => o.clave))];
  const escaneos = await escaneosDelMes(claves);
  return NextResponse.json({
    local: { nombre: r.name, logo: cfg.storeLogoUrl || r.logoUrl || null, color: cfg.primaryColor },
    modulos, escaneos,
  }, { headers: { "Cache-Control": "no-store" } });
}

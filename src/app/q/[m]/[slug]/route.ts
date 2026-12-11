// QR de cada módulo (dueño, dic 2026): quierocomer.com/q/<m>/<slug> suma un escaneo y lleva al destino real.
//   t → tienda online del local (o su dominio propio) · m → tienda de la marca (o su dominio de marca)
//   w → pedidos por WhatsApp · f → tarjeta de loyalty · p → página de links
// El destino se decide al escanear: si el local cambia de dominio, el QR impreso sigue sirviendo.
import { NextRequest, NextResponse, after } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { MODULOS_QR, slugValido, sumarEscaneo, type ModuloQr } from "@/lib/qr/escaneos";

const BOT = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|slurp/i;

async function destino(m: ModuloQr, slug: string): Promise<string> {
  if (m === "w") return `/pedir/${slug}`;
  if (m === "f") return `/fidelidad/${slug}`;
  if (m === "p") return `/${slug}`;
  if (m === "m") {
    const r = await prisma.restaurant.findFirst({ where: { ecommerceStoreConfig: { path: ["brandSlug"], equals: slug } }, select: { ecommerceStoreConfig: true } }).catch(() => null);
    const dom = r ? parseStoreConfig(r.ecommerceStoreConfig).brandDomain : null;
    return dom ? `https://${dom}` : `/ecommerce/marca/${slug}`;
  }
  const r = await prisma.restaurant.findUnique({ where: { slug }, select: { ecommerceStoreConfig: true } }).catch(() => null);
  const dom = r ? parseStoreConfig(r.ecommerceStoreConfig).customDomain : null;
  return dom ? `https://${dom}` : `/ecommerce/${slug}`;
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ m: string; slug: string }> }) {
  const { m, slug: crudo } = await ctx.params;
  const slug = decodeURIComponent(crudo || "").toLowerCase();
  if (!MODULOS_QR.includes(m as ModuloQr) || !slugValido(slug)) return NextResponse.redirect(new URL("/", req.url), 307);
  const ir = await destino(m as ModuloQr, slug);
  if (!BOT.test(req.headers.get("user-agent") || "")) after(() => sumarEscaneo(`${m}:${slug}`));
  const res = NextResponse.redirect(new URL(ir, req.url), 307);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

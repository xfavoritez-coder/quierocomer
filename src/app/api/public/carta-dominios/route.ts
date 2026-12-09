import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { destinoCarta, vaAPaginaDeLinks } from "@/lib/qr/cartaDominio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Carta en el dominio propio (dic 2026, src/lib/qr/cartaDominio.ts): lista corta de locales con «Abrir la carta en
// mi dominio» activo, para que src/proxy.ts reenvíe quierocomer.com/qr/<slug> con un 307 inmediato.
// Solo datos públicos: el slug, su dominio (que ya es público) y si sus QR impresos abren la página de links.
export async function GET() {
  const ss = await prisma.platformSetting.findMany({
    where: { key: { startsWith: "paginalinks:" }, value: { contains: '"cartaEnDominio":true' } },
    select: { key: true },
  }).catch(() => []);
  const ids = ss.map((s) => s.key.slice("paginalinks:".length));
  const rs = ids.length ? await prisma.restaurant.findMany({ where: { id: { in: ids } }, select: { slug: true } }) : [];
  const locales: { slug: string; dominio: string; unico: boolean; links: boolean }[] = [];
  for (const r of rs) {
    const d = await destinoCarta(r.slug);
    if (d) locales.push({ slug: r.slug, dominio: d.dominio, unico: d.unico, links: await vaAPaginaDeLinks(r.slug) });
  }
  return NextResponse.json({ locales }, { headers: { "Cache-Control": "no-store" } });
}

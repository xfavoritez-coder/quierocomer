// Reservas › datos públicos del local (página del comensal y correos). Consultas livianas: no carga la carta ni la
// tienda. Una página de reservas puede abrirse por slug (quierocomer.com/reservar/<slug>), por el dominio propio de la
// tienda (horusvegan.com/reservas) o por el dominio de la marca (varias sucursales: el comensal elige la sucursal).
// Solo servidor.
import { prisma } from "@/lib/prisma";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { localesConReservas } from "@/lib/reservas/acceso";

const BASE = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";

export type LocalReservas = {
  id: string; slug: string; nombre: string; sucursal: string | null; logoUrl: string | null; color: string;
  direccion: string | null; telefono: string | null; whatsapp: string | null; googleReviewUrl: string | null;
  mapsUrl: string | null; urlTienda: string; demo: boolean;
};

const SELECT = {
  id: true, slug: true, name: true, logoUrl: true, cartaAccentColor: true, address: true, commune: true, phone: true, whatsapp: true,
  googleReviewUrl: true, googleMapsUrl: true, ecommerceEnabled: true, ecommerceStoreConfig: true, isActive: true, isDemo: true, billingExempt: true,
} as const;

type Fila = { id: string; slug: string; name: string; logoUrl: string | null; cartaAccentColor: string | null; address: string | null; commune: string | null; phone: string | null; whatsapp: string | null; googleReviewUrl: string | null; googleMapsUrl: string | null; ecommerceEnabled: boolean; ecommerceStoreConfig: unknown; isActive: boolean; isDemo: boolean | null; billingExempt: boolean | null };

function aLocal(r: Fila): LocalReservas {
  const cfg = parseStoreConfig(r.ecommerceStoreConfig as never, { accent: r.cartaAccentColor });
  const color = /^#[0-9a-f]{6}$/i.test(cfg.primaryColor) ? cfg.primaryColor : "#57534E";
  const urlTienda = r.ecommerceEnabled
    ? (cfg.customDomain ? `https://${cfg.customDomain}` : cfg.brandDomain ? `https://${cfg.brandDomain}` : `${BASE}/ecommerce/${r.slug}`)
    : `${BASE}/${r.slug}`;
  const dir = [r.address, r.commune && !(r.address || "").toLowerCase().includes(r.commune.toLowerCase()) ? r.commune : null].filter(Boolean).join(", ");
  return {
    id: r.id, slug: r.slug, nombre: r.name, sucursal: cfg.branchName && cfg.branchName !== r.name ? cfg.branchName : null,
    logoUrl: cfg.storeLogoUrl ?? r.logoUrl, color, direccion: dir || null, telefono: r.phone, whatsapp: r.whatsapp,
    googleReviewUrl: /^https?:\/\//.test(r.googleReviewUrl || "") ? r.googleReviewUrl : null,
    mapsUrl: /^https?:\/\//.test(r.googleMapsUrl || "") ? r.googleMapsUrl : (dir ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.name} ${dir}`)}` : null),
    urlTienda, demo: !!r.isDemo,
  };
}

export async function localDe(rid: string): Promise<LocalReservas | null> {
  const r = await prisma.restaurant.findUnique({ where: { id: rid }, select: SELECT });
  return r ? aLocal(r as Fila) : null;
}

/** Locales que muestra una página de reservas (por slug, dominio propio o dominio de marca). Solo los que tienen el
 *  módulo; vacío si ninguno. `dominio`: la página se abrió en el dominio del local (los links internos van sin prefijo). */
export async function localesDePagina(key: string): Promise<{ locales: LocalReservas[]; marca: string | null; dominio: boolean }> {
  const k = decodeURIComponent(key || "").trim().toLowerCase().replace(/^www\./, "");
  if (!k) return { locales: [], marca: null, dominio: false };
  let filas: Fila[] = [];
  let marca: string | null = null;
  const esDominio = k.includes(".");
  if (esDominio) {
    filas = await prisma.restaurant.findMany({ where: { isActive: true, ecommerceStoreConfig: { path: ["customDomain"], equals: k } }, select: SELECT, take: 1 }) as Fila[];
    if (!filas.length) {
      // Dominio de la marca: todas sus sucursales (las escondidas no).
      const una = await prisma.restaurant.findFirst({ where: { ecommerceStoreConfig: { path: ["brandDomain"], equals: k } }, select: { ecommerceStoreConfig: true, name: true } });
      const slugMarca = una ? parseStoreConfig(una.ecommerceStoreConfig as never).brandSlug : null;
      if (slugMarca) {
        const todas = await prisma.restaurant.findMany({ where: { isActive: true, ecommerceStoreConfig: { path: ["brandSlug"], equals: slugMarca } }, select: SELECT, take: 30 }) as Fila[];
        filas = todas.filter((f) => !parseStoreConfig(f.ecommerceStoreConfig as never).hiddenBranch);
        marca = una!.name;
      }
    }
  } else {
    filas = await prisma.restaurant.findMany({ where: { slug: k, isActive: true }, select: SELECT, take: 1 }) as Fila[];
  }
  if (!filas.length) return { locales: [], marca: null, dominio: esDominio };
  const con = await localesConReservas(filas.map((f) => ({ id: f.id, isDemo: f.isDemo, billingExempt: f.billingExempt })));
  const locales = filas.filter((f) => con.has(f.id)).map(aLocal).sort((a, b) => (a.sucursal || a.nombre).localeCompare(b.sucursal || b.nombre, "es"));
  return { locales, marca: locales.length > 1 ? marca : null, dominio: esDominio };
}

export const urlGestion = (token: string) => `${BASE}/reserva/${token}`;

import { prisma } from "@/lib/prisma";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";
import { normalizar, type ConfigLinks, type Disponibles, type Horas, type Redes } from "./tipos";

// Página de links: lectura y guardado (PlatformSetting «paginalinks:<id>») y lo que el local tiene activo.

export const claveLinks = (restaurantId: string) => `paginalinks:${restaurantId}`;

type RestLinks = {
  id: string; slug: string; instagram?: string | null; phone?: string | null; googleMapsUrl?: string | null; address?: string | null; commune?: string | null; lat?: number | null; lng?: number | null;
  ecommerceEnabled?: boolean | null; ecommerceStoreConfig?: unknown; orderingEnabled?: boolean | null; orderingNavHidden?: boolean | null; reviewMode?: string | null; googleReviewUrl?: string | null; reviewReward?: string | null;
  orderingBusinessHours?: unknown; ecommerceHours?: unknown;
};
export const SELECT_LINKS = {
  id: true, slug: true, instagram: true, phone: true, googleMapsUrl: true, address: true, commune: true, lat: true, lng: true,
  ecommerceEnabled: true, ecommerceStoreConfig: true, orderingEnabled: true, orderingNavHidden: true, reviewMode: true, googleReviewUrl: true, reviewReward: true,
  orderingBusinessHours: true, ecommerceHours: true,
} as const;

export function redesPorDefecto(r: RestLinks): Redes {
  const dir = [r.address, r.commune].filter(Boolean).join(", ");
  return { instagram: r.instagram || "", whatsapp: r.phone || "", maps: dir ? "on" : "" };
}

/**
 * «Cómo llegar» (dueño, dic 2026): sale siempre de la dirección del local (Configuración › Mi restaurante,
 * elegida con Google). En la configuración `redes.maps` solo dice si se muestra (cualquier texto = sí).
 * El link usa las coordenadas si las hay; si no, la dirección escrita.
 */
export function urlComoLlegar(r: RestLinks): string {
  if (r.lat != null && r.lng != null) return `https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lng}`;
  const dir = [r.address, r.commune].filter(Boolean).join(", ");
  return dir ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(dir)}` : "";
}
/** Redes listas para mostrar: «Cómo llegar» con la dirección actual del local. */
export function redesParaMostrar(c: ConfigLinks, r: RestLinks): ConfigLinks["redes"] {
  return { ...c.redes, maps: c.redes.maps ? urlComoLlegar(r) : "" };
}

export async function leerConfigLinks(r: RestLinks): Promise<ConfigLinks> {
  const s = await prisma.platformSetting.findUnique({ where: { key: claveLinks(r.id) }, select: { value: true } }).catch(() => null);
  let raw: Partial<ConfigLinks> | null = null;
  try { raw = s?.value ? JSON.parse(s.value) : null; } catch { raw = null; }
  return normalizar(raw, redesPorDefecto(r));
}

export async function guardarConfigLinks(restaurantId: string, c: ConfigLinks) {
  const value = JSON.stringify(c);
  await prisma.platformSetting.upsert({ where: { key: claveLinks(restaurantId) }, update: { value }, create: { key: claveLinks(restaurantId), value } });
}

/** Lo que el local tiene activo para cada link de QuieroComer (mismas reglas que la página de siempre). */
export async function disponiblesDe(r: RestLinks): Promise<Disponibles> {
  const loy = await prisma.loyaltyProgram.findUnique({ where: { restaurantId: r.id }, select: { active: true, name: true } }).catch(() => null);
  const cfg = parseStoreConfig(r.ecommerceStoreConfig);
  const dominio = cfg.customDomain || null;
  const resena = r.reviewMode === "private" ? `/resena/${r.slug}`
    : r.reviewMode !== "off" && r.googleReviewUrl ? r.googleReviewUrl : null;
  return {
    tienda: r.ecommerceEnabled ? { url: dominio ? `https://${dominio}` : `/ecommerce/${r.slug}`, titulo: "Pide online", sub: "Retiro o delivery, sin comisión" } : null,
    carta: { url: `/qr/${r.slug}?carta=1`, titulo: "Ver la carta" },
    // Solo con el módulo Pedidos Wsp activo (dueño, dic 2026: Horus Vegan no lo tiene y salía el botón).
    whatsapp: r.orderingEnabled && !r.orderingNavHidden ? { url: `/pedir/${r.slug}`, titulo: "Pedir por WhatsApp" } : null,
    fidelidad: loy?.active ? { url: `/fidelidad/${r.slug}`, titulo: "Tarjeta de premios", sub: "Junta sellos y gana premios" } : null,
    resena: resena ? { url: resena, titulo: r.reviewReward ? "Comenta y gana" : "Déjanos tu reseña" } : null,
  };
}

/** Horario del local: el de pedidos o, si no tiene, el de la tienda online. */
export function horasDe(r: RestLinks): Horas | null {
  const ok = (h: unknown): h is Horas => !!h && typeof h === "object" && Object.values(h as object).some((d) => d && typeof d === "object" && "open" in (d as object));
  if (ok(r.orderingBusinessHours)) return r.orderingBusinessHours;
  const e = r.ecommerceHours as { days?: unknown } | null;
  if (e && ok(e.days)) return e.days;
  return null;
}

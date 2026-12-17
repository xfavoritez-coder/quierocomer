// Tipografías que el local puede elegir para su tienda online (Configuración › Diseño).
// null = la tipografía propia del tema (Modern: DM Sans · Base: Inter), así las tiendas
// que no eligen nada se ven exactamente igual que antes.

export type StoreFontId = "inter" | "dmsans" | "poppins" | "montserrat" | "nunito" | "outfit" | "playfair" | "lora";

export interface StoreFont {
  id: StoreFontId;
  label: string;
  desc: string;
  family: string; // valor CSS de font-family
  google: string; // parámetro family= de Google Fonts
}

const SANS_FALLBACK = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const SERIF_FALLBACK = "Georgia, 'Times New Roman', serif";

export const STORE_FONTS: StoreFont[] = [
  { id: "inter", label: "Inter", desc: "Clara y neutra", family: `'Inter', ${SANS_FALLBACK}`, google: "Inter:wght@400;500;600;700;800" },
  { id: "dmsans", label: "DM Sans", desc: "Suave y moderna", family: `'DM Sans', ${SANS_FALLBACK}`, google: "DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600;9..40,700;9..40,800" },
  { id: "poppins", label: "Poppins", desc: "Redonda y alegre", family: `'Poppins', ${SANS_FALLBACK}`, google: "Poppins:wght@400;500;600;700;800" },
  { id: "montserrat", label: "Montserrat", desc: "Firme, de marca", family: `'Montserrat', ${SANS_FALLBACK}`, google: "Montserrat:wght@400;500;600;700;800" },
  { id: "nunito", label: "Nunito", desc: "Cercana y amable", family: `'Nunito', ${SANS_FALLBACK}`, google: "Nunito:wght@400;600;700;800" },
  { id: "outfit", label: "Outfit", desc: "Geométrica y limpia", family: `'Outfit', ${SANS_FALLBACK}`, google: "Outfit:wght@400;500;600;700;800" },
  { id: "playfair", label: "Playfair", desc: "Elegante, de restorán", family: `'Playfair Display', ${SERIF_FALLBACK}`, google: "Playfair+Display:wght@400;500;600;700;800" },
  { id: "lora", label: "Lora", desc: "Clásica y cálida", family: `'Lora', ${SERIF_FALLBACK}`, google: "Lora:wght@400;500;600;700" },
];

export function storeFontById(id: string | null | undefined): StoreFont | null {
  return STORE_FONTS.find((f) => f.id === id) ?? null;
}

export function storeFontHref(f: StoreFont): string {
  return `https://fonts.googleapis.com/css2?family=${f.google}&display=swap`;
}

/** Variables CSS de fuente del storefront para una familia dada. */
export function storeFontVarsFor(family: string): Record<string, string> {
  return {
    fontFamily: family,
    "--font-body": family,
    "--font-display": family,
    "--font-category": family,
    "--font-product-name": family,
    "--font-product-detail": family,
  };
}

/** Intensidad del velo sobre la foto de fondo (cuánto color de fondo la cubre). */
export const BG_VEILS = [
  { id: "suave", label: "Suave", value: 0.9 },
  { id: "media", label: "Media", value: 0.8 },
  { id: "marcada", label: "Marcada", value: 0.66 },
] as const;
export const DEFAULT_BG_VEIL = 0.9;

/** Capa de fondo (foto + velo del color de la página) para `background`. */
export function bgPhotoLayer(url: string, pageBg: string, veil: number): string {
  const v = Math.min(0.97, Math.max(0.4, veil || DEFAULT_BG_VEIL));
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(pageBg) ? pageBg : "#ffffff";
  const h = hex.length === 4 ? "#" + [...hex.slice(1)].map((c) => c + c).join("") : hex;
  const r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16);
  const c = `rgba(${r},${g},${b},${v})`;
  return `linear-gradient(${c}, ${c}), url("${url.replace(/"/g, "%22")}") center / cover no-repeat`;
}

"use client";

import type { CSSProperties } from "react";
import { useLang } from "@/contexts/LangContext";

// Plato Agotado en el menú digital (dueño, dic 2026). Antes la carta QR lo mostraba como disponible:
// solo la tienda online y el POS miraban el estado. Es solo visual: el plato sigue en la carta con
// su etiqueta. Misma regla que la tienda (lib/ecommerce/storefront-data › dishSoldOut).
export function estaAgotado(d: { soldOut?: boolean | null; stockCountdown?: number | null } | null | undefined): boolean {
  if (!d) return false;
  return d.soldOut === true || (d.stockCountdown != null && d.stockCountdown <= 0);
}

const TXT: Record<string, string> = { es: "Agotado", en: "Sold out", pt: "Esgotado", it: "Esaurito", th: "หมด" };

/** Etiqueta «Agotado» (no dibuja nada si el plato no está agotado). Gris oscuro con letra blanca: se lee
 *  sobre fondos claros y oscuros de todos los diseños de carta. */
export default function AgotadoTag({ dish, style }: { dish: { soldOut?: boolean | null; stockCountdown?: number | null } | null | undefined; style?: CSSProperties }) {
  const lang = useLang();
  if (!estaAgotado(dish)) return null;
  return (
    <span
      style={{
        display: "inline-flex", alignItems: "center", flexShrink: 0, verticalAlign: "middle",
        fontFamily: "inherit", fontSize: 10.5, fontWeight: 800, letterSpacing: ".04em", textTransform: "uppercase",
        lineHeight: 1.35, padding: "2px 7px", borderRadius: 99, whiteSpace: "nowrap",
        background: "#57534E", color: "#fff", marginLeft: 6,
        ...style,
      }}
    >
      {TXT[lang] || TXT.es}
    </span>
  );
}

/** Estilo para la foto de un plato agotado: apagada. */
export const FOTO_AGOTADA: CSSProperties = { filter: "grayscale(1)", opacity: 0.55 };

// Convierte la "descripción detallada" (una línea por ítem) en una lista tipo "Incluye".
// El texto entre paréntesis, o tras "-", "–", "—" o ":", se muestra como detalle.
export function parseIncludes(text: string | null | undefined): { title: string; detail: string }[] {
  if (!text) return [];
  return text.split("\n").map((l) => l.trim()).filter(Boolean).map((line) => {
    const paren = line.match(/^(.*?)\s*\((.+)\)\s*$/);
    if (paren) return { title: paren[1].trim(), detail: paren[2].trim() };
    const sep = line.match(/^(.*?)\s*[-–—:]\s+(.+)$/);
    if (sep) return { title: sep[1].trim(), detail: sep[2].trim() };
    return { title: line, detail: "" };
  }).filter((x) => x.title).slice(0, 40);
}

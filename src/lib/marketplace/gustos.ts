// «Mis gustos» de /demo (dic 2026). Tipo y validación compartidos por el navegador (MarketplaceDemo) y la API
// (/api/qr/user/gustos). Sin imports de servidor: se usa en los dos lados.

export type Nivel = 0 | 1 | 2; // 0 poco/nada · 1 normal/un poco · 2 mucho
export type Dieta = "todo" | "vegetariano" | "vegano";

export interface Gustos {
  v: 1;
  /** Comidas que eligió (claves de los antojos de /demo: sushi, pizza, hamburguesa…). */
  tipos: string[];
  /** Platos de las fotos que tocó (sirven para parecidos: categoría, local, precio). */
  platos: string[];
  dulce: Nivel;
  picante: Nivel;
  dieta: Dieta;
  /** Celíaco: prefiere platos sin gluten (dic 2026). Va aparte de la dieta (puede ser vegano y celíaco). */
  sg?: boolean;
  /** Cuándo lo contestó (ms). */
  t: number;
}

/** Cocinas que se ofrecen en el cuestionario si la IA las encontró en al menos 3 platos con foto (valores de
 *  VALID_CUISINES de src/lib/taxonomy-classify.ts). Sushi, pizza y pastas ya salen como comidas. */
export const COCINAS: [string, string][] = [
  ["peruana", "Peruana"], ["venezolana", "Venezolana"], ["mexicana", "Mexicana"], ["india", "India"], ["thai", "Tailandesa"],
  ["china", "China"], ["coreana", "Coreana"], ["árabe", "Árabe"], ["nikkei", "Nikkei"], ["chilena", "Chilena"],
  ["mediterránea", "Mediterránea"], ["brasileña", "Brasileña"],
];

const nivel = (x: unknown): Nivel => (x === 0 || x === 1 || x === 2 ? x : 1);
const textos = (x: unknown, max: number) =>
  Array.isArray(x) ? [...new Set(x.filter((y): y is string => typeof y === "string" && /^[\w\-:áéíóúñ ]{1,40}$/i.test(y)))].slice(0, max) : [];

/** Deja solo datos válidos (lo que venga del navegador o de la base). null si no sirve. */
export function limpiarGustos(x: unknown): Gustos | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const tipos = textos(o.tipos, 20);
  const dieta: Dieta = o.dieta === "vegetariano" || o.dieta === "vegano" ? o.dieta : "todo";
  const t = typeof o.t === "number" && Number.isFinite(o.t) && o.t > 0 ? Math.floor(o.t) : Date.now();
  return { v: 1, tipos, platos: textos(o.platos, 30), dulce: nivel(o.dulce), picante: nivel(o.picante), dieta, ...(o.sg === true ? { sg: true } : {}), t };
}

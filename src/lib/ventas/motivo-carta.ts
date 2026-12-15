// Por qué no se pudo leer la carta (errorLog del conversor), en palabras simples.
export const motivoCarta = (e: string | null | undefined) => {
  const t = (e || "").trim();
  if (!t) return "";
  if (/timeout|tard[oó] demasiado/i.test(t)) return "Se demoró demasiado en leerla.";
  if (/No dishes extracted/i.test(t)) return "No encontró platos en el link.";
  const m = t.match(/Low quality extraction: (\d+) dishes/i);
  if (m) return `Encontró muy pocos platos (${m[1]}).`;
  const f = t.match(/Failed to fetch[^:]*: (\d{3})/i);
  if (f) return `El sitio no dejó leer la página (error ${f[1]}).`;
  if (/No se pudo acceder|fetch failed|ENOTFOUND|ECONNREFUSED|aborted/i.test(t)) return "No se pudo abrir el link.";
  return t.length > 160 ? t.slice(0, 160) + "…" : t;
};

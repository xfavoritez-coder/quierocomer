// Texto de las opciones de un ítem: las repetidas se juntan («4× Bavarian, 2× Boston, Palta»).
// Sirve en cliente y servidor (sin dependencias).
export function juntarOpciones(nombres: (string | null | undefined)[], sep = ", "): string {
  const orden: string[] = [];
  const n = new Map<string, number>();
  for (const x of nombres) {
    const k = (x || "").trim();
    if (!k) continue;
    if (!n.has(k)) orden.push(k);
    n.set(k, (n.get(k) || 0) + 1);
  }
  return orden.map((k) => (n.get(k)! > 1 ? `${n.get(k)}× ${k}` : k)).join(sep);
}

// Limpia una dirección guardada (que suele venir como un string sucio concatenado:
// "Sta. Victoria 9448, 8241948 La Florida, Región Metropolitana, Chile, Depto 407,
// Santiago, Depto 407") en una CALLE geocodable + una REFERENCIA (depto/casa),
// quitando código postal, país, región y ciudad redundante, y deduplicando partes.
// Se usa en el endpoint de cliente (dedup) y en el tomador de pedidos (autollenado).

export function cleanAddr(raw: string): { street: string; ref: string } {
  let s = String(raw || "").trim();
  if (!s) return { street: "", ref: "" };

  // Separador explícito del guardado " · Dpto/casa: <ref>"
  let refSeed = "";
  const dp = s.split(/\s*·\s*dpto\/casa:\s*/i);
  if (dp.length > 1) { s = dp[0]; refSeed = dp.slice(1).join(" ").trim(); }

  const refParts: string[] = [];
  const keep: string[] = [];
  for (const part of s.split(",").map((p) => p.trim()).filter(Boolean)) {
    // Depto / casa / oficina / torre / block → referencia (no geocodable).
    if (/^(depto|dpto|departamento|depart|casa|of\.?|oficina|torre|block|blk|piso)\b/i.test(part)) { refParts.push(part); continue; }
    // País / región / ciudad redundantes para Chile.
    if (/^chile$/i.test(part)) continue;
    if (/regi[oó]n/i.test(part)) continue;
    if (/^santiago$/i.test(part)) continue;
    // Código postal (6-8 dígitos sueltos) → se quita; el número de calle (≤5 díg) se conserva.
    const cleaned = part.replace(/\b\d{6,8}\b/g, "").replace(/\s{2,}/g, " ").trim();
    if (cleaned) keep.push(cleaned);
  }

  // Dedup de las partes de la calle (case-insensitive, conservando orden).
  const seen = new Set<string>();
  const street = keep.filter((p) => { const k = p.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).join(", ").trim();

  // Dedup de la referencia (incluye el seed del separador explícito).
  const seenR = new Set<string>();
  const ref = [...(refSeed ? [refSeed] : []), ...refParts]
    .filter((p) => { const k = p.toLowerCase(); if (seenR.has(k)) return false; seenR.add(k); return true; })
    .join(", ").trim();

  return { street, ref };
}

/** Clave de deduplicación de una dirección (calle+ref limpias, normalizadas). */
export function addrDedupKey(raw: string): string {
  const { street, ref } = cleanAddr(raw);
  const norm = (x: string) => x.toLowerCase()
    .replace(/\bdpto\b|\bdepartamento\b|\bdepart\b/g, "depto")
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return `${norm(street)}|${norm(ref)}`;
}

/**
 * communeUtils.ts
 *
 * Shared utility to extract commune (display name) and communeSlug from a Chilean address string.
 * Used in API routes whenever a restaurant is created or its address is updated.
 *
 * Chilean address format: "Av. Italia 1350, Providencia, Santiago"
 * Commune is typically the second-to-last comma-segment (trimmed).
 */

// Special-character overrides: raw string (lowercased) → commune slug
const SLUG_MAP: Record<string, string> = {
  'ñuñoa': 'nunoa',
  'nunoa': 'nunoa',
  'maipú': 'maipu',
  'maipu': 'maipu',
  'quilicura': 'quilicura',
  'peñalolén': 'penalolen',
  'penalolen': 'penalolen',
  'peñaflor': 'penaflor',
  'penaflor': 'penaflor',
  'estación central': 'estacion-central',
  'estacion central': 'estacion-central',
  'san joaquín': 'san-joaquin',
  'san joaquin': 'san-joaquin',
  'conchalí': 'conchali',
  'conchali': 'conchali',
  'huechuraba': 'huechuraba',
  'macul': 'macul',
  'pudahuel': 'pudahuel',
  'renca': 'renca',
  'cerrillos': 'cerrillos',
  'cerro navia': 'cerro-navia',
  'lo espejo': 'lo-espejo',
  'lo prado': 'lo-prado',
  'el bosque': 'el-bosque',
  'lo barnechea': 'lo-barnechea',
  'san ramón': 'san-ramon',
  'san ramon': 'san-ramon',
  'pedro aguirre cerda': 'pedro-aguirre-cerda',
  'la granja': 'la-granja',
  'la pintana': 'la-pintana',
  'san miguel': 'san-miguel',
  'la cisterna': 'la-cisterna',
  'el monte': 'el-monte',
  'talagante': 'talagante',
  'melipilla': 'melipilla',
  'buin': 'buin',
  'paine': 'paine',
  'isla de maipo': 'isla-de-maipo',
  'isla de maipó': 'isla-de-maipu',
  'curacaví': 'curacavi',
  'curacavi': 'curacavi',
}

// Known commune display name overrides (lowercase raw → display string)
const DISPLAY_MAP: Record<string, string> = {
  'quinta normal': 'Quinta Normal',
  'san bernardo': 'San Bernardo',
  'puente alto': 'Puente Alto',
  'pirque': 'Pirque',
  'san josé de maipo': 'San José de Maipo',
  'colina': 'Colina',
  'lampa': 'Lampa',
  'tiltil': 'Tiltil',
  'padre hurtado': 'Padre Hurtado',
  'calera de tango': 'Calera de Tango',
  'maría pinto': 'María Pinto',
  'alhué': 'Alhué',
  'san pedro': 'San Pedro',
  'el monte': 'El Monte',
  'viña del mar': 'Viña del Mar',
  'valparaíso': 'Valparaíso',
  'concepción': 'Concepción',
  'rancagua': 'Rancagua',
  'temuco': 'Temuco',
  'providencia': 'Providencia',
  'santiago': 'Santiago',
  'santiago centro': 'Santiago Centro',
  'las condes': 'Las Condes',
  'vitacura': 'Vitacura',
  'la florida': 'La Florida',
  'la reina': 'La Reina',
  'ñuñoa': 'Ñuñoa',
  'nunoa': 'Ñuñoa',
  'la dehesa': 'La Dehesa',
  'lo barnechea': 'Lo Barnechea',
  'pudahuel': 'Pudahuel',
  'maipú': 'Maipú',
  'maipu': 'Maipú',
  'cerrillos': 'Cerrillos',
  'el bosque': 'El Bosque',
  'san miguel': 'San Miguel',
  'miraflores': 'Miraflores',
  'macul': 'Macul',
  'quilicura': 'Quilicura',
  'estación central': 'Estación Central',
  'estacion central': 'Estación Central',
  'peñalolén': 'Peñalolén',
  'penalolen': 'Peñalolén',
  'san joaquín': 'San Joaquín',
  'san joaquin': 'San Joaquín',
  'conchalí': 'Conchalí',
  'conchali': 'Conchalí',
  'renca': 'Renca',
  'la granja': 'La Granja',
  'la cisterna': 'La Cisterna',
  'la pintana': 'La Pintana',
  'pedro aguirre cerda': 'Pedro Aguirre Cerda',
  'cerro navia': 'Cerro Navia',
  'lo espejo': 'Lo Espejo',
  'lo prado': 'Lo Prado',
  'huechuraba': 'Huechuraba',
  'independencia': 'Independencia',
  'recoleta': 'Recoleta',
  'buin': 'Buin',
  'paine': 'Paine',
  'talagante': 'Talagante',
  'melipilla': 'Melipilla',
  'isla de maipo': 'Isla de Maipo',
  'curacaví': 'Curacaví',
  'curacavi': 'Curacaví',
  'peñaflor': 'Peñaflor',
  'penaflor': 'Peñaflor',
}

// Segments to skip when scanning for the commune
const SKIP_SEGMENTS = [
  'chile', 'región metropolitana', 'region metropolitana',
  'valparaíso', 'valparaiso', 'región de valparaíso', 'region de valparaiso',
  'biobío', 'biobio', 'los lagos', 'maule', 'araucanía', 'araucania',
]

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
}

/**
 * Extract commune name and slug from a Chilean address string.
 *
 * @param address - Full address string, e.g. "Av. Italia 1350, Providencia, Santiago"
 * @returns `{ commune, communeSlug }` or `null` if extraction fails
 */
export function extractCommune(address: string): { commune: string; communeSlug: string } | null {
  const parts = address.split(',').map(p => p.trim()).filter(Boolean)
  if (parts.length < 2) return null

  // Primero una comuna conocida que no sea «Santiago» (dueño, dic 2026): Google arma «Manuel Montt 1496, Providencia,
  // Santiago» y se guardaba «Santiago» (la ciudad) en vez de Providencia. «Santiago» solo si no hay otra.
  for (let i = 1; i < parts.length; i++) {
    const k = parts[i].replace(/^\d{5,7}\s+/, '').trim().toLowerCase().normalize('NFC')
    if (k !== 'santiago' && DISPLAY_MAP[k]) return { commune: DISPLAY_MAP[k], communeSlug: SLUG_MAP[k] ?? slugify(DISPLAY_MAP[k]) }
  }

  // Scan from second-to-last backwards, skip noise segments
  let raw: string | null = null
  for (let i = parts.length - 1; i >= 1; i--) {
    let part = parts[i]
    const lower = part.toLowerCase()
    // Skip region/country noise
    if (SKIP_SEGMENTS.some(s => lower.includes(s))) continue
    // «local 66», «depto 302», «oficina 4»: es el detalle de la dirección, no la comuna
    if (/^(local|loc\.|depto|dpto|departamento|oficina|of\.|piso|torre|block|casa|isla|stand)\b/i.test(part)) continue
    // Strip leading postal code: "7510259 Providencia" → "Providencia"
    part = part.replace(/^\d{5,7}\s+/, '').trim()
    if (part.length >= 3) { raw = part; break }
  }

  if (!raw) return null

  const lower = raw.toLowerCase().normalize('NFC')
  const communeSlug = SLUG_MAP[lower] ?? slugify(raw)
  // Title-case fallback using word split (handles accented chars better than \b\w)
  const commune = DISPLAY_MAP[lower]
    ?? raw.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ')

  if (!communeSlug || communeSlug.length < 3) return null
  // Skip if it still looks like a postal code slug
  if (/^\d/.test(communeSlug)) return null

  return { commune, communeSlug }
}

/** Comuna para MOSTRAR: si la guardada es «Santiago» pero la dirección dice otra comuna (Providencia, Recoleta…),
 *  se usa esa. Corrige los locales guardados antes del arreglo de extractCommune sin tocar la base. */
export function comunaDe(commune: string | null | undefined, address: string | null | undefined): string | null {
  const c = (commune || '').trim()
  if (address && (!c || c.toLowerCase() === 'santiago')) {
    const x = extractCommune(address)
    if (x?.commune && x.commune.toLowerCase() !== 'santiago') return x.commune
  }
  return c || null
}

/** Dirección con el detalle del local (Local 66, Depto 302, Oficina 4) metido después de la calle:
 *  «Av. Italia 1350, Local 4, Providencia, Santiago». Sin detalle, la dirección tal cual. */
export function direccionConDetalle(address: string | null | undefined, detalle: string | null | undefined): string | null {
  const a = (address || '').trim()
  const d = (detalle || '').trim()
  if (!a) return d || null
  if (!d || a.toLowerCase().includes(d.toLowerCase())) return a
  const i = a.indexOf(',')
  return i === -1 ? `${a}, ${d}` : `${a.slice(0, i)}, ${d}${a.slice(i)}`
}

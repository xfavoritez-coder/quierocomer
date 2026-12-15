import { getGoogleApiKey } from "@/lib/platformSettings";

// Ubicación de los locales del CRM de /ventas (dueño, dic 2026).
// El Lead no tiene columnas de dirección: la dirección vive en sus notas «address» (terreno, formulario del Marketplace,
// la ficha del CRM o la búsqueda en Google). Si no tiene, se usa la del local de QuieroComer al que está ligado.

export type Ubicacion = { texto: string; lat: number | null; lng: number | null };
type NotaDir = { kind?: string; value?: string; lat?: unknown; lng?: unknown };
type LocalDir = { address?: string | null; lat?: number | null; lng?: number | null } | null | undefined;

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
export const enChile = (lat: number, lng: number) => lat > -57 && lat < -16 && lng > -110 && lng < -65;
const limpia = (s: string) => s.replace(/,\s*Chile$/i, "").trim();

/** La dirección vigente del lead (su nota «address» más reciente) o, si no tiene, la de su local en QuieroComer. */
export function ubicacionLead(crmNotes: unknown, local?: LocalDir): Ubicacion {
  const notas = (Array.isArray(crmNotes) ? crmNotes : []) as NotaDir[];
  const n = [...notas].reverse().find((x) => x?.kind === "address" && typeof x.value === "string" && x.value.trim());
  if (n) {
    const lat = num(n.lat), lng = num(n.lng);
    const ok = lat != null && lng != null && enChile(lat, lng);
    return { texto: limpia(n.value!), lat: ok ? lat : null, lng: ok ? lng : null };
  }
  const lat = num(local?.lat), lng = num(local?.lng);
  const ok = lat != null && lng != null && enChile(lat, lng);
  return { texto: limpia(local?.address || ""), lat: ok ? lat : null, lng: ok ? lng : null };
}

// ── Búsqueda en Google (Places API New, «searchText»; solo en el servidor, la llave nunca sale al navegador) ──

export type Hallazgo = { texto: string; lat: number; lng: number; placeId: string; comuna: string; nombre: string };
type Place = {
  id?: string; displayName?: { text?: string }; formattedAddress?: string; types?: string[];
  location?: { latitude?: number; longitude?: number };
  addressComponents?: { longText?: string; types?: string[] }[];
};

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9ñ ]+/g, " ").replace(/\s+/g, " ").trim();
// Palabras que no distinguen a un local de otro («Pizzería Don Lucho» no es «Pizzería Don Pepe»): solo cuenta el resto.
const GENERICAS = new Set((
  "de del la el los las lo y e en con al the and of restaurant restaurante restaurantes resto local spa ltda cl " +
  "cafe cafeteria coffee bar pub sushi pizza pizzeria pizzas burger burgers hamburguesas sangucheria sandwich empanadas empanada " +
  "pollo pollos broaster comida comidas cocina food foods fast casa house grill parrilla bistro gastrobar fuente soda " +
  "don dona tia tio mi tu su chile chilena chileno santiago express delivery tasty rico rica sabor sabores " +
  "heladeria pasteleria panaderia churros completos pica picada vegan vegano vegana kitchen street"
).split(" "));

/** Qué tanto se parece el nombre que encontró Google al del local (0 a 1): para no guardar la dirección de otro local.
 *  Cuenta solo las palabras distintivas del nombre del local; si su nombre es todo genérico («Sushi»), tiene que ser igual. */
export function parecido(local: string, google: string, zona = "") {
  const a = norm(local), b = norm(google);
  if (!a || !b) return 0;
  const cb = b.replace(/ /g, "");
  if (a.replace(/ /g, "") === cb) return 1;
  // El nombre de la comuna tampoco distingue («Café Ñuñoa» no es «Café Literario Ñuñoa»).
  const lugar = new Set(norm(zona).split(" "));
  const tok = [...new Set(a.split(" ").filter((t) => t.length >= 2 && !GENERICAS.has(t) && !lugar.has(t)))];
  if (!tok.length) return 0;
  const tb = new Set(b.split(" "));
  return tok.filter((t) => tb.has(t) || (t.length >= 4 && cb.includes(t))).length / tok.length;
}

// «Santiago», «Santiago Centro» y «Stgo» son la misma comuna.
const comunaN = (s: string) => norm(s).replace(/^stgo\b/, "santiago").replace(/ centro$/, "");
/** La comuna que dio Google no contradice la del local (si alguna no se sabe, no contradice). */
export function mismaComuna(delLocal: string, deGoogle: string) {
  const a = comunaN(delLocal), b = comunaN(deGoogle);
  return !a || !b || a === b || a.includes(b) || b.includes(a);
}

// Resultados que son solo una zona (comuna, ciudad, región): no sirven como dirección del local.
const ZONA = /^(political|locality|sublocality.*|administrative_area_level_\d|country|colloquial_area|neighborhood|postal_code|geocode)$/;

async function searchText(textQuery: string): Promise<Place[]> {
  const key = process.env.GOOGLE_PLACES_API_KEY || (await getGoogleApiKey());
  if (!key) throw new Error("Falta la llave de Google");
  const r = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location,places.types,places.addressComponents",
    },
    body: JSON.stringify({ textQuery, languageCode: "es", regionCode: "CL", maxResultCount: 5 }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`Google respondió ${r.status}`);
  const d = (await r.json().catch(() => ({}))) as { places?: Place[] };
  return d.places ?? [];
}

const aHallazgo = (p: Place): Hallazgo | null => {
  const lat = num(p.location?.latitude), lng = num(p.location?.longitude);
  if (lat == null || lng == null || !enChile(lat, lng) || !p.formattedAddress) return null;
  const comp = (t: string) => p.addressComponents?.find((c) => c.types?.includes(t))?.longText || "";
  return { texto: limpia(p.formattedAddress), lat, lng, placeId: p.id || "", comuna: comp("locality") || comp("administrative_area_level_3"), nombre: p.displayName?.text || "" };
};

/** Ubica una dirección escrita (de terreno o del local) que no tiene latitud/longitud. */
export async function ubicarDireccion(texto: string): Promise<Hallazgo | null> {
  const p = (await searchText(/chile/i.test(texto) ? texto : `${texto}, Chile`)).find((x) => !(x.types ?? []).every((t) => ZONA.test(t)));
  return p ? aHallazgo(p) : null;
}

/** Busca el local por su nombre (y comuna) y devuelve su dirección solo si el nombre de Google calza con el del local
 *  y, cuando se sabe la comuna del local, si queda en esa comuna. */
export async function buscarLocal(nombre: string, zona: string, comuna = ""): Promise<Hallazgo | null> {
  const lugares = await searchText([nombre, zona, "Chile"].filter(Boolean).join(", "));
  for (const p of lugares) {
    if (parecido(nombre, p.displayName?.text || "", zona) < 0.6) continue;
    const h = aHallazgo(p);
    if (h && mismaComuna(comuna, h.comuna)) return h;
  }
  return null;
}

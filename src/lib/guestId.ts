/**
 * Persistent guest identity — survives tab closes and browser restarts.
 * Uses localStorage as primary store + cookie as backup (10 years).
 * Name: quierocomer_guest_id
 */

const GUEST_KEY = "quierocomer_guest_id";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365 * 10; // 10 years

let _cached: string | null = null;

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function setCookie(name: string, value: string) {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=${encodeURIComponent(value)};path=/;max-age=${COOKIE_MAX_AGE};SameSite=Lax`;
}

const GID_RE = /^[A-Za-z0-9_-]{10,64}$/;
const OTROS_KEY = "quierocomer_guest_ids_otros";

/** Lee `?gid=` (salto entre dominios: menú digital ⇄ tienda con dominio propio) y lo quita de la barra,
 *  para que no se comparta al copiar el link. Cliente único (004). */
function leerGidDeUrl(): string | null {
  try {
    const url = new URL(window.location.href);
    const gid = url.searchParams.get("gid");
    if (!gid) return null;
    url.searchParams.delete("gid");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    return GID_RE.test(gid) ? gid : null;
  } catch { return null; }
}

export function getGuestId(): string {
  if (_cached) return _cached;
  if (typeof window === "undefined") return "";

  const gid = leerGidDeUrl();

  // Try localStorage first
  let id = localStorage.getItem(GUEST_KEY);

  // Fallback to cookie
  if (!id) id = getCookie(GUEST_KEY);

  // Viene de otro dominio nuestro con su id: si este dispositivo no tiene uno, lo adopta;
  // si ya tenía otro, lo recuerda para unirlos cuando deje su correo o teléfono.
  if (gid && !id) id = gid;
  else if (gid && id && gid !== id) {
    try {
      const otros = (JSON.parse(localStorage.getItem(OTROS_KEY) || "[]") as string[]).filter((x) => x !== gid);
      localStorage.setItem(OTROS_KEY, JSON.stringify([gid, ...otros].slice(0, 5)));
    } catch { /* sin almacenamiento */ }
  }

  // Migrate from old sessionStorage key if present
  if (!id) {
    id = sessionStorage.getItem("qr_session_id");
  }

  // Generate new ID
  if (!id) {
    id = crypto.randomUUID();
  }

  // Persist everywhere
  localStorage.setItem(GUEST_KEY, id);
  setCookie(GUEST_KEY, id);
  _cached = id;
  return id;
}

/**
 * Also expose a sessionId (unique per tab) for backwards compatibility.
 * This is useful for distinguishing multiple tabs from the same guest.
 */
export function getSessionId(): string {
  let id = sessionStorage.getItem("qr_session_id");
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem("qr_session_id", id);
  }
  return id;
}

/** Otros ids de este mismo dispositivo que llegaron por `?gid=` desde otro dominio (para unirlos al identificarse). */
export function getOtrosGuestIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const l = JSON.parse(localStorage.getItem(OTROS_KEY) || "[]");
    return Array.isArray(l) ? l.filter((x): x is string => typeof x === "string" && GID_RE.test(x)).slice(0, 5) : [];
  } catch { return []; }
}

// Sitios externos a los que nunca se manda el id (redes, mapas, pagos, mensajería).
const NO_GID = /(^|\.)(wa\.me|whatsapp\.com|instagram\.com|facebook\.com|fb\.me|tiktok\.com|twitter\.com|x\.com|youtube\.com|google\.[a-z.]+|goo\.gl|apple\.com|waze\.com|uber\.com|ubereats\.com|pedidosya\.[a-z.]+|rappi\.[a-z.]+|webpay\.cl|transbank\.cl|flow\.cl|mercadopago\.[a-z.]+|linkedin\.com|spotify\.com)$/i;

/** Agrega `?gid=<guestId>` a un link que salta a OTRO dominio (p. ej. del menú digital a la tienda con dominio
 *  propio, o al revés), para que la persona siga siendo la misma. Links del mismo sitio o a redes/pagos no cambian. */
export function conGid(href: string | null | undefined): string {
  const h = href || "";
  if (typeof window === "undefined" || !/^https?:\/\//i.test(h)) return h;
  try {
    const u = new URL(h);
    if (u.host === window.location.host || NO_GID.test(u.hostname) || u.searchParams.has("gid")) return h;
    const id = getGuestId();
    if (!id) return h;
    u.searchParams.set("gid", id);
    return u.toString();
  } catch { return h; }
}

/** Para `onClick` de un `<a>`: agrega el gid justo al hacer clic (así el HTML del servidor no cambia). */
export function alSaltarConGid(e: { currentTarget: HTMLAnchorElement }) {
  try { e.currentTarget.href = conGid(e.currentTarget.href); } catch { /* nada */ }
}

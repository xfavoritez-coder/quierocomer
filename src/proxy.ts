import { NextRequest, NextResponse, type NextFetchEvent } from "next/server";
import { verificar } from "@/lib/sesion";

// ═══════════════════════════════════════════════════════════
//  Enrutado por dominio propio.
//
//  Hay dos tipos de dominio propio:
//
//  1. CARTA (solo menú digital):
//     El restaurante tiene su propio dominio que muestra su carta/menú.
//     Configurado via env var CARTA_DOMAINS="pollocampo.cl:pollocampo,otro.cl:otro-slug"
//     pollocampo.cl/       →  (interno) /pollocampo
//     pollocampo.cl/plato  →  (interno) /pollocampo/plato
//
//  2. ECOMMERCE (tienda online con pedidos):
//     Un local tiene dominio propio para su tienda de pedidos online.
//     haruna.cl/           →  (interno) /ecommerce/haruna.cl
//     haruna.cl/checkout   →  (interno) /ecommerce/haruna.cl/checkout
//     El loader resuelve la tienda por customDomain en ecommerceStoreConfig.
// ═══════════════════════════════════════════════════════════

const MAIN_DOMAIN = (process.env.NEXT_PUBLIC_APP_DOMAIN || "quierocomer.com").toLowerCase();

// CARTA_DOMAINS="pollocampo.cl:pollocampo,otro.cl:otro-slug"
function buildCartaMap(): Record<string, string> {
  const raw = process.env.CARTA_DOMAINS || "";
  const map: Record<string, string> = {};
  for (const pair of raw.split(",")) {
    const [domain, slug] = pair.trim().split(":");
    if (domain && slug) map[domain.trim()] = slug.trim();
  }
  return map;
}
const CARTA_MAP = buildCartaMap();

// Hosts que pertenecen a la app → sin reescritura.
function isAppHost(host: string): boolean {
  if (!host) return true;
  if (host === "localhost" || host === "127.0.0.1") return true;
  if (host.endsWith(".vercel.app")) return true;
  if (host === MAIN_DOMAIN || host === `www.${MAIN_DOMAIN}`) return true;
  return false;
}

// ═══════════════════════════════════════════════════════════
//  Sesiones (seguridad, dic 2026): en cada pedido (páginas y /api) se revisa la firma de
//  panel_token / admin_token contra panel_id + panel_role (+ panel_demo_slug) y admin_id + admin_role
//  (src/lib/sesion.ts). Si no calza (cookie inventada, cambiada a mano o de antes de este arreglo),
//  esas cookies se borran: la página o API ve a alguien sin sesión y el navegador las olvida.
// ═══════════════════════════════════════════════════════════
const PANEL = ["panel_token", "panel_role", "panel_id", "panel_demo_slug", "panel_logged", "panel_ev", "panel_demo"];
const ADMIN = ["admin_token", "admin_role", "admin_id"];

async function cookiesMalas(req: NextRequest): Promise<string[]> {
  const c = (n: string) => req.cookies.get(n)?.value;
  const malas: string[] = [];
  if (c("panel_token") || c("panel_id") || c("panel_role") || c("panel_demo_slug")) {
    const ok = await verificar("panel", c("panel_token"), c("panel_id"), c("panel_role"), c("panel_demo_slug") || "");
    if (!ok) malas.push(...PANEL.filter((n) => req.cookies.has(n)));
  }
  if (c("admin_token") || c("admin_id") || c("admin_role")) {
    const ok = await verificar("admin", c("admin_token"), c("admin_id"), c("admin_role"));
    if (!ok) malas.push(...ADMIN.filter((n) => req.cookies.has(n)));
  }
  return malas;
}

// Herramientas internas (mapa de locales, feed de locales, prueba de clasificación) y sus APIs: solo superadmin
// (dic 2026). Sus APIs gastan IA y Google y modifican locales, y antes no pedían sesión.
const INTERNO = /^\/(?:api\/)?(?:mapalocales|localesfeed|pruebanuevo|taxonomia)(?:\/|$)/;

export async function proxy(req: NextRequest, event?: NextFetchEvent) {
  const malas = await cookiesMalas(req);
  if (INTERNO.test(req.nextUrl.pathname)) {
    // Cookies ya verificadas arriba: si alguna es falsa, no cuenta.
    const rol = (n: string) => (malas.includes(n) ? null : req.cookies.get(n)?.value);
    if (rol("admin_role") !== "SUPERADMIN" && rol("panel_role") !== "SUPERADMIN") {
      if (req.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
      const u = req.nextUrl.clone(); u.pathname = "/admin/login"; u.search = ""; u.searchParams.set("next", req.nextUrl.pathname + req.nextUrl.search);
      return NextResponse.redirect(u);
    }
  }
  if (malas.length) {
    const esApi = req.nextUrl.pathname.startsWith("/api/");
    let res: NextResponse;
    if (esApi) {
      // La API sigue, pero sin esas cookies.
      const headers = new Headers(req.headers);
      const quedan = req.cookies.getAll().filter((x) => !malas.includes(x.name)).map((x) => `${x.name}=${encodeURIComponent(x.value)}`).join("; ");
      if (quedan) headers.set("cookie", quedan); else headers.delete("cookie");
      res = NextResponse.next({ request: { headers } });
    } else {
      // Páginas: se vuelve a pedir la misma dirección ya sin esas cookies.
      res = NextResponse.redirect(req.nextUrl.clone());
    }
    for (const n of malas) res.cookies.set(n, "", { path: "/", maxAge: 0 });
    return res;
  }
  if (req.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();
  // Lanzamiento (dueño, dic 2026): el login antiguo ya no se usa. /panel/login va a /entrar (con ?next) y
  // «Olvidé mi contraseña» a la vista de recuperar de /entrar.
  if (req.nextUrl.pathname === "/panel/login" || req.nextUrl.pathname === "/panel/forgot-password") {
    const u = req.nextUrl.clone(); const next = req.nextUrl.searchParams.get("next");
    u.pathname = "/entrar"; u.search = "";
    if (req.nextUrl.pathname === "/panel/forgot-password") u.searchParams.set("vista", "recuperar");
    else if (next && next.startsWith("/")) u.searchParams.set("next", next);
    return NextResponse.redirect(u);
  }
  // «Entrar» con la sesión ya iniciada (y verificada arriba): directo al panel, sin volver a pedir la clave.
  // No aplica a la cuenta demo ni a la vista de recuperar contraseña.
  if (req.nextUrl.pathname === "/entrar" && req.cookies.get("panel_token")?.value && !req.cookies.get("panel_demo")?.value && !req.cookies.get("panel_demo_slug")?.value && !req.nextUrl.searchParams.has("vista")) {
    const u = req.nextUrl.clone(); u.pathname = "/panel"; u.search = "";
    return NextResponse.redirect(u);
  }
  if (req.nextUrl.pathname === "/" && isAppHost((req.headers.get("host") || "").split(":")[0].toLowerCase())) return portada(req, event);
  return dominios(req);
}

// ═══════════════════════════════════════════════════════════
//  Experimento de la portada (dic 2026, src/lib/experimento/landing.ts, /admin/experimento).
//  quierocomer.com/ muestra una de cuatro landings: a = la de siempre, b = /lp/b, c = /lp/c, d = /lp/d (el sitio
//  anterior, donde el local sube su carta). La URL sigue siendo /.
//  Cada visitante conserva la suya (cookie qc_lp) y lleva un id al azar (qc_vid) para contar visitas y registros.
//  El % de cada una sale de /api/public/experimento-landing y se guarda 60 s en memoria. Nunca se espera esa
//  respuesta: mientras no esté, se muestra la portada de siempre (la página no se pone más lenta).
//  Buscadores y vistas previas de links siempre ven la portada de siempre. ?lp=b muestra una variante sin contarla.
// ═══════════════════════════════════════════════════════════
type Exp = { activo: boolean; pesos: Record<string, number> };
let exp: { t: number; v: Exp } | null = null;
let pidiendoExp: Promise<void> | null = null;
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegram|preview|lighthouse|headless|pagespeed|vercel/i;

function pedirExp(origen: string) {
  if (pidiendoExp || (exp && Date.now() - exp.t < 60_000)) return null;
  pidiendoExp = (async () => {
    try {
      const ctl = new AbortController();
      const to = setTimeout(() => ctl.abort(), 3000);
      const r = await fetch(`${origen}/api/public/experimento-landing`, { signal: ctl.signal, cache: "no-store" });
      clearTimeout(to);
      if (r.ok) { const j = (await r.json()) as Exp; exp = { t: Date.now(), v: { activo: !!j.activo, pesos: j.pesos || {} } }; }
    } catch { /* sin datos: portada de siempre */ }
    finally { pidiendoExp = null; }
  })();
  return pidiendoExp;
}

async function portada(req: NextRequest, event?: NextFetchEvent) {
  const ver = req.nextUrl.searchParams.get("lp");
  if (ver === "a") return NextResponse.next();
  if (ver === "b" || ver === "c" || ver === "d") { const u = req.nextUrl.clone(); u.pathname = `/lp/${ver}`; u.searchParams.delete("lp"); return NextResponse.rewrite(u); }
  if (req.method !== "GET" || BOT.test(req.headers.get("user-agent") || "")) return NextResponse.next();
  const p = pedirExp(req.nextUrl.origin);
  if (p) {
    event?.waitUntil(p);
    // Servidor recién encendido (sin datos aún): se espera la respuesta un momento (viene del caché de Vercel,
    // tarda milisegundos). Antes se mostraba la portada de siempre sin sortear ni contar la visita, y con poco
    // tráfico eso le pasaba a casi todos.
    if (!exp) await Promise.race([p, new Promise((r) => setTimeout(r, 800))]);
  }
  const e = exp?.v;
  if (!e?.activo) return NextResponse.next();
  const peso = (v: string) => Number(e.pesos[v]) || 0;
  let v = req.cookies.get("qc_lp")?.value || "";
  const TODAS = ["a", "b", "c", "d"]; // las pausadas llegan con peso 0 y no se sortean
  if (!TODAS.includes(v) || peso(v) <= 0) {
    // Sorteo según el % de cada variante (la que va ganando sale más).
    const tot = TODAS.reduce((s, x) => s + peso(x), 0);
    let r = Math.random() * (tot || 1); v = "a";
    for (const x of TODAS) { r -= peso(x); if (r < 0) { v = x; break; } }
  }
  const res = v === "a" ? NextResponse.next() : NextResponse.rewrite(Object.assign(req.nextUrl.clone(), { pathname: `/lp/${v}` }));
  res.cookies.set("qc_lp", v, { path: "/", maxAge: 60 * 86400, sameSite: "lax" });
  if (!req.cookies.get("qc_vid")?.value) res.cookies.set("qc_vid", crypto.randomUUID().replace(/-/g, ""), { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
  return res;
}

// ═══════════════════════════════════════════════════════════
//  Carta en el dominio propio (dic 2026, src/lib/qr/cartaDominio.ts):
//  quierocomer.com/qr/<slug> → https://<dominio>/carta-qr[/<slug>] con 307 inmediato, para los locales que lo
//  activaron. La lista sale de /api/public/carta-dominios y se guarda 60 s en memoria (sin base de datos aquí).
//  Si la lista no responde, no se reenvía aquí: lo hace de respaldo src/app/qr/[slug]/layout.tsx.
// ═══════════════════════════════════════════════════════════
type LocalDominio = { slug: string; dominio: string; unico: boolean; links: boolean };
let listaDominios: { t: number; v: Map<string, LocalDominio> } | null = null;
let pidiendo: Promise<void> | null = null;

async function localesConDominio(origen: string): Promise<Map<string, LocalDominio> | null> {
  if (listaDominios && Date.now() - listaDominios.t < 60_000) return listaDominios.v;
  if (!pidiendo) {
    pidiendo = (async () => {
      try {
        const ctl = new AbortController();
        const to = setTimeout(() => ctl.abort(), 1500);
        const r = await fetch(`${origen}/api/public/carta-dominios`, { signal: ctl.signal, cache: "no-store" });
        clearTimeout(to);
        if (r.ok) {
          const j = (await r.json()) as { locales?: LocalDominio[] };
          listaDominios = { t: Date.now(), v: new Map((j.locales || []).map((l) => [l.slug, l])) };
        }
      } catch { /* sin lista: no se reenvía aquí */ }
      finally { pidiendo = null; }
    })();
  }
  // Con una lista vieja se usa esa y se actualiza por detrás; solo la primera vez se espera (máx. 1,5 s).
  if (!listaDominios) await pidiendo;
  return listaDominios?.v ?? null;
}

async function cartaEnDominio(req: NextRequest): Promise<string | null> {
  // Solo la carta y el QR de mesa (/qr/<slug>/mesa/<n> = /qr/<slug>?mesa=<n>); no /garzon, /carta ni /admin.
  const m = req.nextUrl.pathname.match(/^\/qr\/([^/]+)(?:\/mesa\/([^/]+))?\/?$/);
  if (!m || m[1] === "admin") return null;
  let slug = m[1];
  try { slug = decodeURIComponent(slug); } catch { return null; }
  const sp = new URLSearchParams(req.nextUrl.searchParams);
  if (m[2]) { let mesa = m[2]; try { mesa = decodeURIComponent(mesa); } catch { return null; } sp.set("mesa", mesa); }
  if (sp.get("embed") === "mobile" || sp.get("showcase") === "1") return null; // vistas previas del panel
  const lista = await localesConDominio(req.nextUrl.origin);
  const l = lista?.get(slug);
  if (!l) return null;
  if (l.links && !sp.get("carta") && !sp.get("mesa")) return null; // esos QR abren la página de links (quierocomer.com)
  const u = new URL(`https://${l.dominio}/carta-qr${l.unico ? "" : `/${encodeURIComponent(slug)}`}`);
  for (const [k, v] of sp) if (k !== "gid") u.searchParams.append(k, v);
  const gid = req.cookies.get("quierocomer_guest_id")?.value;
  let g = "";
  try { g = gid ? decodeURIComponent(gid) : ""; } catch { g = ""; }
  if (/^[A-Za-z0-9_-]{10,64}$/.test(g)) u.searchParams.set("gid", g);
  return u.toString();
}

async function dominios(req: NextRequest) {
  const rawHost = (req.headers.get("host") || "").split(":")[0].toLowerCase();
  if (isAppHost(rawHost)) {
    // La carta (/qr/<slug>) necesita la URL completa en su layout para reenviar al dominio propio del local
    // (src/app/qr/[slug]/layout.tsx). Siempre se escribe aquí, así nadie puede mandarla inventada.
    if (req.nextUrl.pathname.startsWith("/qr/")) {
      const ir = await cartaEnDominio(req);
      if (ir) return NextResponse.redirect(ir, 307);
      const headers = new Headers(req.headers);
      headers.set("x-qc-url", req.nextUrl.pathname + req.nextUrl.search);
      return NextResponse.next({ request: { headers } });
    }
    return NextResponse.next();
  }

  const host = rawHost.replace(/^www\./, "");
  const { pathname, search } = req.nextUrl;

  // Panel y admin siempre van al dominio principal.
  if (pathname.startsWith("/panel") || pathname.startsWith("/admin")) {
    return NextResponse.redirect(new URL(pathname + search, `https://${MAIN_DOMAIN}`));
  }

  // ── Dominio de CARTA ──────────────────────────────────────
  const cartaSlug = CARTA_MAP[host];
  if (cartaSlug) {
    // Solo reescribir la raíz. El resto de rutas (/qr/…, /pedir/…, /fidelidad/…)
    // son paths absolutos de QC — pasan directo sin modificar.
    if (pathname === "/") {
      const url = req.nextUrl.clone();
      url.pathname = `/${cartaSlug}`;
      return NextResponse.rewrite(url);
    }
    return NextResponse.next();
  }

  // Rutas globales de QC ligadas a un pedido (seguimiento, encuesta) — se mandan
  // por correo/SMS con el dominio propio del local, pero la página vive en la raíz
  // de QC, no bajo /ecommerce/{host}. No reescribir o caerían al storefront (home).
  if (pathname.startsWith("/pedido/") || pathname.startsWith("/encuesta/")) return NextResponse.next();

  // ── Carta en el dominio propio (dic 2026, src/lib/qr/cartaDominio.ts) ──
  //   handroll.cl/carta-qr            → (interno) /qr/_dominio   (la página resuelve el local por el dominio)
  //   kojo.cl/carta-qr/<slug>[/…]     → (interno) /qr/<slug>[/…]
  //   handroll.cl/qr/<slug>[/…]       → redirige a /carta-qr/<slug>[/…] (links internos de la carta)
  //   handroll.cl/pedir/<slug>        → quierocomer.com/pedir/<slug> (pedidos por WhatsApp desde la carta)
  // La página solo muestra cartas de locales de ese dominio; las demás las manda a quierocomer.com.
  if (pathname === "/carta-qr" || pathname === "/carta-qr/") {
    const url = req.nextUrl.clone();
    url.pathname = "/qr/_dominio";
    return NextResponse.rewrite(url);
  }
  if (pathname.startsWith("/carta-qr/")) {
    const url = req.nextUrl.clone();
    url.pathname = `/qr/${pathname.slice("/carta-qr/".length)}`;
    return NextResponse.rewrite(url);
  }
  if (pathname.startsWith("/qr/")) {
    const url = req.nextUrl.clone();
    url.pathname = `/carta-qr/${pathname.slice("/qr/".length)}`;
    return NextResponse.redirect(url);
  }
  if (pathname.startsWith("/pedir/")) {
    return NextResponse.redirect(new URL(pathname + search, `https://${MAIN_DOMAIN}`));
  }

  // ── Dominio de ECOMMERCE ──────────────────────────────────
  // Reescribir todas las rutas de dominios de ecommerce a /ecommerce/{host}{pathname}
  const url = req.nextUrl.clone();
  url.pathname = `/ecommerce/${host}${pathname === "/" ? "" : pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  // Excluye assets de Next, favicon y archivos con extensión. /api pasa solo por la revisión de sesiones.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};

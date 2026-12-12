// Carta en el dominio propio del local (dic 2026).
//
// Problema: la carta vive en quierocomer.com y la tienda online en el dominio del local (handroll.cl). Cada
// navegador guarda la cookie del comensal (quierocomer_guest_id) por separado en cada sitio, así que el mismo
// celular queda como dos personas y en Clientes no se une lo que miró en la carta con lo que compró.
//
// Solución: si el dueño lo activa (Página de links › Códigos QR), la carta se abre en su dominio:
//   quierocomer.com/qr/hand-roll[?mesa=5]  →  handroll.cl/carta-qr[?mesa=5]   (un solo local en el dominio)
//   quierocomer.com/qr/kojo-sushi-recoleta →  kojo.cl/carta-qr/kojo-sushi-recoleta (dominio de marca, varias sucursales)
// Los QR ya impresos no cambian: el servidor reenvía y pasa el id del celular (?gid=) para no perderlo.
// Se apaga con el mismo interruptor y todo vuelve a ser como antes.
import { prisma } from "@/lib/prisma";
import { parseStoreConfig } from "@/lib/ecommerce/store-config";

const MAIN = (process.env.NEXT_PUBLIC_APP_DOMAIN || "quierocomer.com").toLowerCase();
const TTL = 60_000;

/** ¿Es un host de la app (quierocomer.com, www, localhost, vercel)? */
export function esHostApp(host: string): boolean {
  const h = (host || "").split(":")[0].toLowerCase();
  return !h || h === "localhost" || h === "127.0.0.1" || h.endsWith(".vercel.app") || h === MAIN || h === `www.${MAIN}`;
}
export const limpiarHost = (host: string) => (host || "").split(":")[0].toLowerCase().replace(/^www\./, "");

type Local = { id: string; slug: string };
const porDominio = new Map<string, { t: number; v: Local[] }>();
/** Locales cuya tienda usa este dominio (propio o de marca). */
export async function localesDelDominio(host: string): Promise<Local[]> {
  const d = limpiarHost(host);
  if (!d || esHostApp(d)) return [];
  const hit = porDominio.get(d);
  if (hit && Date.now() - hit.t < TTL) return hit.v;
  const v = await prisma.restaurant.findMany({
    where: { OR: [{ ecommerceStoreConfig: { path: ["customDomain"], equals: d } }, { ecommerceStoreConfig: { path: ["brandDomain"], equals: d } }] },
    select: { id: true, slug: true }, orderBy: { createdAt: "asc" },
  }).catch(() => [] as Local[]);
  porDominio.set(d, { t: Date.now(), v });
  return v;
}

type Destino = { dominio: string; unico: boolean } | null;
const porSlug = new Map<string, { t: number; v: Destino }>();
/** Si este local tiene activa «carta en mi dominio»: el dominio y si es el único local en él (URL sin slug). */
export async function destinoCarta(slug: string): Promise<Destino> {
  const hit = porSlug.get(slug);
  if (hit && Date.now() - hit.t < TTL) return hit.v;
  let v: Destino = null;
  try {
    const r = await prisma.restaurant.findUnique({ where: { slug }, select: { id: true, ecommerceEnabled: true, ecommerceStoreConfig: true } });
    if (r?.ecommerceEnabled) {
      const cfg = parseStoreConfig(r.ecommerceStoreConfig);
      const dominio = cfg.customDomain || cfg.brandDomain || null;
      if (dominio && !esHostApp(dominio)) {
        const s = await prisma.platformSetting.findUnique({ where: { key: `paginalinks:${r.id}` }, select: { value: true } });
        let activo = false;
        try { activo = !!(s?.value && JSON.parse(s.value)?.cartaEnDominio === true); } catch { activo = false; }
        if (activo) {
          const locales = await localesDelDominio(dominio);
          v = { dominio, unico: locales.length === 1 && locales[0].slug === slug };
        }
      }
    }
  } catch { v = null; }
  porSlug.set(slug, { t: Date.now(), v });
  return v;
}

/** URL de la carta en el dominio del local, con los mismos parámetros (mesa, vista, idioma…) y el id del celular. */
export function urlCartaEnDominio(d: { dominio: string; unico: boolean }, slug: string, params: Record<string, string | string[] | undefined>, gid?: string | null): string {
  const u = new URL(`https://${d.dominio}/carta-qr${d.unico ? "" : `/${encodeURIComponent(slug)}`}`);
  for (const [k, val] of Object.entries(params)) {
    if (val == null || k === "gid") continue;
    for (const x of Array.isArray(val) ? val : [val]) u.searchParams.append(k, x);
  }
  if (gid && /^[A-Za-z0-9_-]{10,64}$/.test(gid)) u.searchParams.set("gid", gid);
  return u.toString();
}

/** Misma regla que /qr/[slug]/page.tsx: ¿los QR impresos de este local abren la página de links en vez de la carta?
 *  (sin ?carta ni ?mesa). Si es así, no se reenvía: la página de links sigue en quierocomer.com. */
export async function vaAPaginaDeLinks(slug: string): Promise<boolean> {
  const fresh = await prisma.restaurant.findUnique({
    where: { slug },
    select: { id: true, orderingEnabled: true, orderingNavHidden: true, reviewMode: true, googleReviewUrl: true },
  }).catch(() => null);
  if (!fresh) return false;
  const loyaltyActive = !!(await prisma.loyaltyProgram.findUnique({ where: { restaurantId: fresh.id }, select: { active: true } }).catch(() => null))?.active;
  const hasLanding = (fresh.orderingEnabled && !fresh.orderingNavHidden) || loyaltyActive || fresh.reviewMode === "private" || (fresh.reviewMode !== "off" && !!fresh.googleReviewUrl);
  const pl = await prisma.platformSetting.findUnique({ where: { key: `paginalinks:${fresh.id}` }, select: { value: true } }).catch(() => null);
  let qrImpreso: string | undefined;
  try { qrImpreso = pl?.value ? JSON.parse(pl.value)?.qrImpreso : undefined; } catch { qrImpreso = undefined; }
  return qrImpreso === "links" || (qrImpreso !== "carta" && hasLanding);
}

// Cliente único (004) — lo que se guarda para unir a una persona entre canales.
// Las tablas las crea prisma/migrations/09_cliente_unico.sql y NO están en schema.prisma: se usan con SQL
// directo y, si la migración aún no corre, TODO degrada en silencio (no se guarda nada y nada se rompe).
//  - "ClienteDispositivo": este dispositivo (guestId) dejó este correo/teléfono en este canal.
//  - "ClienteConsentimiento": aviso de privacidad aceptado y marketing (fecha y texto).
//  - "ClienteUnion": «Unir con otro cliente» hecho a mano en el panel (se puede deshacer).
//  - "ClienteBorrado": «Borrar sus datos» de un cliente unido (lo saca de Clientes).
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { phoneKey } from "@/lib/ecommerce/phoneCL";
import { CONSENTIMIENTO_VERSION, textoMarketing, textoPrivacidad, type CanalConsentimiento, type Idioma } from "@/lib/consentimiento";

export const normEmail = (e: unknown) => (typeof e === "string" ? e.replace(/\s+/g, "").toLowerCase() : "");
/** Teléfono normalizado: chileno → 9 dígitos que parten en 9; otros, solo dígitos. */
export const normTel = (t: unknown) => (typeof t === "string" ? phoneKey(t) : "");
export const guestIdValido = (g: unknown): g is string => typeof g === "string" && /^[A-Za-z0-9_-]{10,64}$/.test(g);

const existe = new Map<string, { ok: boolean; t: number }>();
/** ¿Existe la tabla? Se cachea 5 minutos. */
export async function tablaExiste(nombre: "ClienteDispositivo" | "ClienteConsentimiento" | "ClienteUnion" | "ClienteBorrado"): Promise<boolean> {
  const hit = existe.get(nombre);
  if (hit && Date.now() - hit.t < 5 * 60_000) return hit.ok;
  let ok = false;
  try {
    const r = await prisma.$queryRaw<{ ok: boolean }[]>`SELECT to_regclass(${'public."' + nombre + '"'}) IS NOT NULL AS ok`;
    ok = !!r[0]?.ok;
  } catch { ok = false; }
  existe.set(nombre, { ok, t: Date.now() });
  return ok;
}

/** Guarda que este dispositivo (cookie quierocomer_guest_id) dejó este correo/teléfono. Nunca lanza. */
export async function registrarDispositivo(d: { restaurantId: string; guestId: unknown; canal: string; refId?: string | null; email?: unknown; telefono?: unknown }) {
  try {
    if (!d.restaurantId || !guestIdValido(d.guestId)) return;
    if (!(await tablaExiste("ClienteDispositivo"))) return;
    const email = normEmail(d.email) || null;
    const tel = normTel(d.telefono) || null;
    await prisma.$executeRaw`
      INSERT INTO "ClienteDispositivo" ("id", "restaurantId", "guestId", "canal", "refId", "email", "telefono")
      VALUES (${randomUUID()}, ${d.restaurantId}, ${d.guestId}, ${d.canal}, ${d.refId || ""}, ${email}, ${tel})
      ON CONFLICT ("restaurantId", "guestId", "canal", "refId") DO NOTHING`;
  } catch (e) {
    console.warn("[clienteUnico] dispositivo:", (e as Error)?.message);
  }
}

/** Guarda el consentimiento si la pantalla lo mandó. El texto se arma en el servidor (no se confía en el del navegador). Nunca lanza. */
export async function guardarConsentimiento(d: {
  restaurantId: string; canal: CanalConsentimiento; consentimiento: unknown; local?: string | null;
  refId?: string | null; guestId?: unknown; email?: unknown; telefono?: unknown; ip?: string | null;
}) {
  try {
    const c = (d.consentimiento || null) as { privacidad?: unknown; marketing?: unknown; version?: unknown; lang?: unknown } | null;
    if (!d.restaurantId || !c || c.privacidad !== true) return;
    if (!(await tablaExiste("ClienteConsentimiento"))) return;
    const lang: Idioma = c.lang === "en" || c.lang === "pt" ? c.lang : "es";
    const marketing = c.marketing === true;
    const version = typeof c.version === "string" ? c.version.slice(0, 40) : CONSENTIMIENTO_VERSION;
    const email = normEmail(d.email) || null;
    const tel = normTel(d.telefono) || null;
    if (!email && !tel) return;
    const guest = guestIdValido(d.guestId) ? d.guestId : null;
    await prisma.$executeRaw`
      INSERT INTO "ClienteConsentimiento"
        ("id", "restaurantId", "canal", "refId", "guestId", "email", "telefono", "version", "lang",
         "privacidadAt", "privacidadTexto", "marketing", "marketingAt", "marketingTexto", "ip")
      VALUES (${randomUUID()}, ${d.restaurantId}, ${d.canal}, ${d.refId || null}, ${guest}, ${email}, ${tel}, ${version}, ${lang},
         NOW(), ${textoPrivacidad(d.local, d.canal, lang)}, ${marketing}, ${marketing ? new Date() : null}, ${textoMarketing(d.local, lang)}, ${d.ip || null})`;
  } catch (e) {
    console.warn("[clienteUnico] consentimiento:", (e as Error)?.message);
  }
}

// ── Lectura para el panel ─────────────────────────────────────────────────

export type DispositivoRow = { guestId: string; email: string | null; telefono: string | null; canal: string };
export type UnionRow = { id: string; claveA: string; claveB: string; creadoPor: string | null; createdAt: Date };
export type BorradoRow = { clave: string; createdAt: Date };
export type ConsentRow = { email: string | null; telefono: string | null; guestId: string | null; canal: string; privacidadAt: Date; privacidadTexto: string; marketing: boolean; marketingAt: Date | null; marketingTexto: string; createdAt: Date };

/** Todo lo de Cliente único de un grupo de sucursales. Si falta la migración devuelve listas vacías. */
export async function leerClienteUnico(restaurantIds: string[]): Promise<{ dispositivos: DispositivoRow[]; uniones: UnionRow[]; borrados: BorradoRow[]; migracion: boolean }> {
  const out = { dispositivos: [] as DispositivoRow[], uniones: [] as UnionRow[], borrados: [] as BorradoRow[], migracion: false };
  const [td, tu, tb] = await Promise.all([tablaExiste("ClienteDispositivo"), tablaExiste("ClienteUnion"), tablaExiste("ClienteBorrado")]);
  out.migracion = td && tu && tb;
  await Promise.all([
    td && prisma.$queryRaw<DispositivoRow[]>`SELECT "guestId", "email", "telefono", "canal" FROM "ClienteDispositivo" WHERE "restaurantId" = ANY(${restaurantIds})`
      .then((r) => { out.dispositivos = r; }).catch(() => {}),
    tu && prisma.$queryRaw<UnionRow[]>`SELECT "id", "claveA", "claveB", "creadoPor", "createdAt" FROM "ClienteUnion" WHERE "restaurantId" = ANY(${restaurantIds}) AND "deshechoAt" IS NULL`
      .then((r) => { out.uniones = r; }).catch(() => {}),
    tb && prisma.$queryRaw<BorradoRow[]>`SELECT "clave", "createdAt" FROM "ClienteBorrado" WHERE "restaurantId" = ANY(${restaurantIds})`
      .then((r) => { out.borrados = r; }).catch(() => {}),
  ]);
  return out;
}

/** Consentimientos de una persona (por sus correos, teléfonos o dispositivos), del más nuevo al más viejo. */
export async function consentimientosDe(restaurantIds: string[], emails: string[], tels: string[], guestIds: string[]): Promise<ConsentRow[] | null> {
  if (!(await tablaExiste("ClienteConsentimiento"))) return null;
  if (!emails.length && !tels.length && !guestIds.length) return [];
  try {
    return await prisma.$queryRaw<ConsentRow[]>`
      SELECT "email", "telefono", "guestId", "canal", "privacidadAt", "privacidadTexto", "marketing", "marketingAt", "marketingTexto", "createdAt"
      FROM "ClienteConsentimiento"
      WHERE "restaurantId" = ANY(${restaurantIds})
        AND ("email" = ANY(${emails}) OR "telefono" = ANY(${tels}) OR "guestId" = ANY(${guestIds}))
      ORDER BY "createdAt" DESC LIMIT 50`;
  } catch { return null; }
}

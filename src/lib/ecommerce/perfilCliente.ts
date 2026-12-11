// Datos extra de la cuenta del cliente de la tienda (dueño, dic 2026): el teléfono que el cliente deja en Mi cuenta ›
// Mis datos (QRUser no tiene teléfono) y su preferencia de correos de cada local (marca).
// Tabla propia creada al vuelo (CREATE TABLE IF NOT EXISTS): no toca schema.prisma.
import { prisma } from "@/lib/prisma";
import { asegurarTablas, marcaDe } from "@/lib/campanas/db";

let lista: Promise<unknown> | null = null;
function tabla() {
  if (!lista) {
    lista = prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "ClientePerfil" (
      "qrUserId" TEXT PRIMARY KEY, "telefono" TEXT, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT now())`).catch((e) => { lista = null; throw e; });
  }
  return lista;
}

/** Deja solo dígitos y el 9 del celular chileno: «+56 9 1234 5678» → «912345678». Vacío = null. */
export function limpiarTelefono(v: unknown): string | null {
  let d = String(v ?? "").replace(/\D/g, "");
  if (d.startsWith("56") && d.length > 9) d = d.slice(2);
  return d.length >= 8 && d.length <= 12 ? d : null;
}

export async function leerPerfil(qrUserId: string): Promise<{ telefono: string | null; updatedAt: Date | null }> {
  try {
    await tabla();
    const rs = await prisma.$queryRaw<{ telefono: string | null; updatedAt: Date }[]>`SELECT "telefono","updatedAt" FROM "ClientePerfil" WHERE "qrUserId" = ${qrUserId} LIMIT 1`;
    return rs[0] ? { telefono: rs[0].telefono, updatedAt: rs[0].updatedAt } : { telefono: null, updatedAt: null };
  } catch { return { telefono: null, updatedAt: null }; }
}

export async function guardarTelefono(qrUserId: string, telefono: string | null) {
  await tabla();
  await prisma.$executeRaw`INSERT INTO "ClientePerfil" ("qrUserId","telefono","updatedAt") VALUES (${qrUserId}, ${telefono}, now())
    ON CONFLICT ("qrUserId") DO UPDATE SET "telefono" = EXCLUDED."telefono", "updatedAt" = now()`;
}

/** El teléfono más reciente: el que dejó en Mis datos o el de su último pedido, el que sea más nuevo. */
export function telefonoVigente(perfil: { telefono: string | null; updatedAt: Date | null }, ultimo: { customerPhone: string | null; createdAt: Date } | null): string | null {
  const delPedido = limpiarTelefono(ultimo?.customerPhone);
  if (perfil.telefono && (!delPedido || !perfil.updatedAt || !ultimo || perfil.updatedAt >= ultimo.createdAt)) return perfil.telefono;
  return delPedido || perfil.telefono;
}

/** ¿Recibe correos de este local? (No está dado de baja de la marca ni de todo QuieroComer.) */
export async function recibeCorreos(restaurantId: string, email: string, bajaGlobal: boolean): Promise<boolean> {
  if (bajaGlobal) return false;
  try {
    await asegurarTablas();
    const marca = await marcaDe(restaurantId);
    const rs = await prisma.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM "CampanaBaja" WHERE "marca" = ${marca} AND "email" = ${email.toLowerCase()}`;
    return !(rs[0]?.n);
  } catch { return true; }
}

/** Prende o apaga los correos de este local (la misma baja que el link «No quiero recibir más correos»). */
export async function cambiarCorreos(restaurantId: string, email: string, recibir: boolean) {
  await asegurarTablas();
  const marca = await marcaDe(restaurantId);
  const e = email.toLowerCase();
  if (recibir) await prisma.$executeRaw`DELETE FROM "CampanaBaja" WHERE "marca" = ${marca} AND "email" = ${e}`;
  else await prisma.$executeRaw`INSERT INTO "CampanaBaja" ("marca","email") VALUES (${marca}, ${e}) ON CONFLICT DO NOTHING`;
}

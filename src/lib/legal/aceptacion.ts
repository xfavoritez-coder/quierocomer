// Registro de aceptación de los Términos y condiciones (dueño, dic 2026 · «punto oficial de alta»).
// Tabla propia "TermsAcceptance" (SQL directo, NO está en schema.prisma): se crea sola la primera vez.
// Cada fila dice: qué local / qué dueño, qué versión aceptó, cuándo, desde dónde (origen), IP y navegador.
// Nunca lanza: si algo falla al guardar, el alta sigue igual y queda un aviso en los logs.
import { randomUUID } from "crypto";
import { prisma } from "@/lib/prisma";
import { TERMINOS_VERSION } from "./terminos";

export type OrigenAceptacion = "registro" | "subir-carta" | "activar-prueba" | "activar-gratis" | "activar-pago" | "alta-vendedor" | "panel";

let lista = false;
async function asegurarTabla() {
  if (lista) return;
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "TermsAcceptance" ("id" TEXT PRIMARY KEY, "restaurantId" TEXT, "ownerId" TEXT, "email" TEXT, "version" TEXT NOT NULL, "origen" TEXT NOT NULL, "ip" TEXT, "userAgent" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT now())`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TermsAcceptance_owner" ON "TermsAcceptance" ("ownerId", "version")`);
  await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "TermsAcceptance_rest" ON "TermsAcceptance" ("restaurantId")`);
  lista = true;
}

const corto = (x: unknown, n: number) => (typeof x === "string" && x.trim() ? x.trim().slice(0, n) : null);

/** IP y navegador de la petición (para que la aceptación sirva como respaldo). */
export function huellaDe(req: { headers: { get(n: string): string | null } }) {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("x-real-ip") || null;
  return { ip: corto(ip, 64), userAgent: corto(req.headers.get("user-agent"), 300) };
}

/** Guarda una aceptación de la versión vigente. Nunca lanza. */
export async function registrarAceptacion(d: {
  restaurantId?: string | null; ownerId?: string | null; email?: string | null; origen: OrigenAceptacion;
  ip?: string | null; userAgent?: string | null; version?: string;
}) {
  try {
    if (!d.restaurantId && !d.ownerId && !d.email) return;
    await asegurarTabla();
    await prisma.$executeRawUnsafe(
      `INSERT INTO "TermsAcceptance" ("id", "restaurantId", "ownerId", "email", "version", "origen", "ip", "userAgent") VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      randomUUID(), d.restaurantId || null, d.ownerId || null, corto(d.email, 200)?.toLowerCase() ?? null, d.version || TERMINOS_VERSION, d.origen, d.ip || null, d.userAgent || null,
    );
  } catch (e) {
    console.warn("[terminos] no se pudo guardar la aceptación:", (e as Error)?.message);
  }
}

/** ¿Este dueño ya aceptó la versión vigente? (en cualquiera de sus locales). Si la tabla falla, responde true para no molestar. */
export async function yaAcepto(ownerId: string, email?: string | null): Promise<boolean> {
  try {
    await asegurarTabla();
    const r = await prisma.$queryRawUnsafe<{ n: number }[]>(
      `SELECT COUNT(*)::int AS n FROM "TermsAcceptance" WHERE "version" = $1 AND "origen" IN ('panel', 'alta-vendedor') AND ("ownerId" = $2 OR ($3::text IS NOT NULL AND "email" = $3))`,
      TERMINOS_VERSION, ownerId, email ? email.trim().toLowerCase() : null,
    );
    return (r[0]?.n ?? 0) > 0;
  } catch {
    return true;
  }
}

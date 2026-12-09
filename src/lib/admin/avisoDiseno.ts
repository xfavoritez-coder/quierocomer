// Aviso «✨ Nuevo diseño · Renovamos QuieroComer» (decisión 004, «Lanzamiento»).
// Lo ven una sola vez los CLIENTES ACTUALES: cada persona (dueño o miembro del equipo)
// de una cuenta que ya usaba QuieroComer antes del lanzamiento. Las cuentas nuevas no
// lo ven (para ellas no hay «antes»).
//
// Lo que ya vio se guarda en la columna `seenRedesignAt` de "RestaurantOwner" y
// "TeamMember" (migración app_unificada_08_aviso_diseno.sql). Esa columna NO está
// declarada en prisma/schema.prisma a propósito: si estuviera, cualquier consulta sin
// `select` sobre esos modelos (p. ej. `teamMember.update` de /api/panel/seen-feature)
// pediría la columna y se caería mientras la migración 08 no esté corrida. Por eso se
// lee y escribe solo con SQL crudo, y si la columna no existe se responde «no guardado
// en la base» y el navegador guarda el respaldo (localStorage).
import { prisma } from "@/lib/prisma";

/**
 * Fecha del lanzamiento del diseño nuevo. AJUSTAR AL PUBLICAR (p. ej. "2026-12-15T22:00:00-03:00").
 * Ven el aviso solo las cuentas creadas ANTES de esta fecha.
 * Mientras sea null (aún no hay fecha), el criterio es «cuenta creada hace más de 1 día»,
 * así una cuenta recién registrada no lo ve.
 */
export const LANZAMIENTO_DISENO: string | null = "2026-12-09T01:45:00Z"; // lanzamiento a todos (dueño, 9 dic 2026)
const MARGEN_CUENTA_NUEVA_MS = 24 * 60 * 60 * 1000;

/** ¿La cuenta ya existía antes del diseño nuevo? (criterio de «cliente actual»). */
export function esClienteActual(cuentaCreadaEn: Date, ahora = new Date()): boolean {
  if (LANZAMIENTO_DISENO) return cuentaCreadaEn.getTime() < new Date(LANZAMIENTO_DISENO).getTime();
  return ahora.getTime() - cuentaCreadaEn.getTime() > MARGEN_CUENTA_NUEVA_MS;
}

export type PersonaAviso =
  | { tipo: "owner"; id: string; cuentaCreadaEn: Date }
  // Un miembro puede tener una fila por sucursal (mismo email, mismo dueño): se marcan todas,
  // así no le vuelve a salir al cambiar de sucursal.
  | { tipo: "member"; id: string; ids: string[]; cuentaCreadaEn: Date };

/**
 * Identifica a la persona logueada igual que /api/panel/me (cookies panel_token + panel_id;
 * "tm_<id>" = miembro del equipo). Devuelve null si no hay sesión válida o es una sesión demo.
 */
export async function personaDeSesion(token: string | undefined, panelId: string | undefined): Promise<PersonaAviso | null> {
  if (!token || !panelId) return null;
  if (token.startsWith("demo_") || panelId === "demo") return null; // demos: no hay «antes»

  if (panelId.startsWith("tm_")) {
    const member = await prisma.teamMember.findUnique({
      where: { id: panelId.slice(3) },
      select: { id: true, email: true, status: true, restaurantId: true, restaurant: { select: { createdAt: true, ownerId: true, owner: { select: { createdAt: true } } } } },
    });
    if (!member || member.status !== "ACTIVE") return null;
    const ownerId = member.restaurant?.ownerId || null;
    const hermanos = await prisma.teamMember.findMany({
      where: {
        email: { equals: member.email, mode: "insensitive" },
        ...(ownerId ? { restaurant: { ownerId } } : { restaurantId: member.restaurantId }),
      },
      select: { id: true },
    });
    // La cuenta es la del dueño del local (o el local, si no tiene dueño).
    const cuentaCreadaEn = member.restaurant?.owner?.createdAt || member.restaurant?.createdAt || new Date();
    return { tipo: "member", id: member.id, ids: Array.from(new Set([member.id, ...hermanos.map((h) => h.id)])), cuentaCreadaEn };
  }

  const owner = await prisma.restaurantOwner.findUnique({ where: { id: panelId }, select: { id: true, status: true, createdAt: true } });
  if (!owner || owner.status !== "ACTIVE") return null;
  return { tipo: "owner", id: owner.id, cuentaCreadaEn: owner.createdAt };
}

/** ¿Ya lo vio? `enBase: false` = la columna no existe (migración 08 sin correr) o falló la lectura. */
export async function leerVisto(p: PersonaAviso): Promise<{ visto: boolean; enBase: boolean }> {
  try {
    const filas = p.tipo === "owner"
      ? await prisma.$queryRaw<{ seenRedesignAt: Date | null }[]>`SELECT "seenRedesignAt" FROM "RestaurantOwner" WHERE "id" = ${p.id}`
      : await prisma.$queryRaw<{ seenRedesignAt: Date | null }[]>`SELECT "seenRedesignAt" FROM "TeamMember" WHERE "id" = ANY(${p.ids})`;
    // Lo que se marcó ANTES del lanzamiento (pruebas) no cuenta: a todos les sale una vez desde el lanzamiento.
    const desde = LANZAMIENTO_DISENO ? new Date(LANZAMIENTO_DISENO).getTime() : 0;
    return { visto: filas.some((f) => f.seenRedesignAt != null && new Date(f.seenRedesignAt).getTime() >= desde), enBase: true };
  } catch {
    return { visto: false, enBase: false };
  }
}

const LANZ = () => new Date(LANZAMIENTO_DISENO || 0);
/** Marca que ya lo vio (no pisa la primera fecha después del lanzamiento). Devuelve false si no se pudo guardar en la base. */
export async function marcarVisto(p: PersonaAviso): Promise<boolean> {
  try {
    if (p.tipo === "owner") {
      await prisma.$executeRaw`UPDATE "RestaurantOwner" SET "seenRedesignAt" = NOW() WHERE "id" = ${p.id} AND ("seenRedesignAt" IS NULL OR "seenRedesignAt" < ${LANZ()})`;
    } else {
      await prisma.$executeRaw`UPDATE "TeamMember" SET "seenRedesignAt" = NOW() WHERE "id" = ANY(${p.ids}) AND ("seenRedesignAt" IS NULL OR "seenRedesignAt" < ${LANZ()})`;
    }
    return true;
  } catch {
    return false;
  }
}

// ── Recorrido por la app (004 · «Recorrido por la app») ──
// Columna `tourSeenAt` en "RestaurantOwner" y "TeamMember" (misma migración 08, mismo trato: SQL
// crudo, no está en schema.prisma). Solo para medir quién lo hizo: se marca al terminarlo o cerrarlo
// y nunca bloquea nada (el recorrido no se abre solo; lo abre el aviso o la persona).

/** Marca que hizo (o cerró) el recorrido; guarda la primera vez. Devuelve false si no se pudo guardar en la base. */
export async function marcarRecorrido(p: PersonaAviso): Promise<boolean> {
  try {
    if (p.tipo === "owner") {
      await prisma.$executeRaw`UPDATE "RestaurantOwner" SET "tourSeenAt" = NOW() WHERE "id" = ${p.id} AND "tourSeenAt" IS NULL`;
    } else {
      await prisma.$executeRaw`UPDATE "TeamMember" SET "tourSeenAt" = NOW() WHERE "id" = ANY(${p.ids}) AND "tourSeenAt" IS NULL`;
    }
    return true;
  } catch {
    return false;
  }
}

// ── Seguimiento del recorrido para admin (ficha del cliente › Actividad) ──
// Se guarda en PlatformSetting (clave `recorrido:o:<ownerId>` o `recorrido:m:<teamMemberId>`, valor JSON)
// para no depender de la columna `tourSeenAt` (no existe en producción) ni tocar el esquema.
export type EventoRecorrido = "inicio" | "fin" | "cerrado";
export interface SeguimientoRecorrido { iniciadoEn?: string; terminadoEn?: string; cerradoEn?: string; pasoCerrado?: number; veces?: number }

export const claveRecorrido = (tipo: "owner" | "member", id: string) => `recorrido:${tipo === "owner" ? "o" : "m"}:${id}`;

export async function registrarRecorrido(p: PersonaAviso, evento: EventoRecorrido, paso?: number): Promise<boolean> {
  try {
    const key = claveRecorrido(p.tipo, p.id);
    const fila = await prisma.platformSetting.findUnique({ where: { key } });
    let v: SeguimientoRecorrido = {};
    try { v = fila?.value ? JSON.parse(fila.value) : {}; } catch { v = {}; }
    const ahora = new Date().toISOString();
    if (evento === "inicio") { v.iniciadoEn = v.iniciadoEn || ahora; v.veces = (v.veces || 0) + 1; }
    else if (evento === "fin") { v.terminadoEn = v.terminadoEn || ahora; }
    else { v.cerradoEn = ahora; if (typeof paso === "number" && paso >= 0 && paso < 100) v.pasoCerrado = Math.floor(paso); }
    const value = JSON.stringify(v);
    await prisma.platformSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
    return true;
  } catch {
    return false;
  }
}

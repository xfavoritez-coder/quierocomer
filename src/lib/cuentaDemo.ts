// Cuenta demo de QuieroComer: dueño con correo «demo» (clave «demo») y sus locales «Fuego Demo».
// Es una cuenta real (no el modo isDemo de ventas) que cualquiera puede usar para jugar, así que aquí se
// centraliza qué NO se puede hacer con ella: cambiar clave/correo del dueño, invitar usuarios por correo,
// conectar integraciones o credenciales reales, y cualquier envío real de correo/WhatsApp/SMS/push o cobro.
//
// Para cualquier otra cuenta todo esto devuelve false y nada cambia.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sesionPanel } from "@/lib/sesionServidor";

export const EMAIL_DEMO = "demo";
export const MSG_DEMO = "Esto está bloqueado en el local demo.";

export function esEmailDemo(email: string | null | undefined): boolean {
  return typeof email === "string" && email.trim().toLowerCase() === EMAIL_DEMO;
}

// Ids del dueño demo y de sus locales, cacheados 5 min (los locales demo casi nunca cambian).
let cache: { at: number; owners: Set<string>; locales: Set<string> } | null = null;
const TTL = 5 * 60 * 1000;

async function ids(): Promise<{ owners: Set<string>; locales: Set<string> }> {
  if (cache && Date.now() - cache.at < TTL) return cache;
  try {
    const owners = await prisma.restaurantOwner.findMany({
      where: { email: { equals: EMAIL_DEMO, mode: "insensitive" } },
      select: { id: true, restaurants: { select: { id: true } } },
    });
    cache = {
      at: Date.now(),
      owners: new Set(owners.map((o) => o.id)),
      locales: new Set(owners.flatMap((o) => o.restaurants.map((r) => r.id))),
    };
    return cache;
  } catch (e) {
    console.error("[cuentaDemo] no se pudo leer la cuenta demo:", e);
    return cache ?? { owners: new Set(), locales: new Set() };
  }
}

export async function esOwnerDemo(ownerId: string | null | undefined): Promise<boolean> {
  if (!ownerId) return false;
  return (await ids()).owners.has(ownerId);
}

export async function esLocalDemo(restaurantId: string | null | undefined): Promise<boolean> {
  if (!restaurantId) return false;
  return (await ids()).locales.has(restaurantId);
}

/** ¿Alguno de estos locales es demo? */
export async function algunLocalDemo(restaurantIds: (string | null | undefined)[]): Promise<boolean> {
  const { locales } = await ids();
  return restaurantIds.some((id) => !!id && locales.has(id));
}

function cookiePanelId(req: Request): string | undefined {
  const nr = req as NextRequest;
  if (nr.cookies && typeof nr.cookies.get === "function") return sesionPanel(nr)?.id;
  const m = /(?:^|;\s*)panel_id=([^;]*)/.exec(req.headers.get("cookie") || "");
  return m ? decodeURIComponent(m[1]) : undefined;
}

/** ¿La sesión del panel es del dueño demo o de un usuario del equipo de un local demo? */
export async function esSesionDemo(req: Request): Promise<boolean> {
  const panelId = cookiePanelId(req);
  if (!panelId || panelId === "demo") return false;
  if (panelId.startsWith("tm_")) {
    try {
      const m = await prisma.teamMember.findUnique({ where: { id: panelId.slice(3) }, select: { restaurantId: true } });
      return esLocalDemo(m?.restaurantId);
    } catch {
      return false;
    }
  }
  return esOwnerDemo(panelId);
}

/** Respuesta 403 con el mensaje amable. */
export function respuestaDemo(): NextResponse {
  return NextResponse.json({ error: MSG_DEMO, demo: true }, { status: 403 });
}

/** Atajo para rutas: devuelve la respuesta 403 si la sesión es demo o si algún local es demo; si no, null. */
export async function bloquearDemo(req: Request | null, restaurantIds: (string | null | undefined)[] = []): Promise<NextResponse | null> {
  if (req && (await esSesionDemo(req))) return respuestaDemo();
  if (restaurantIds.length && (await algunLocalDemo(restaurantIds))) return respuestaDemo();
  return null;
}

/**
 * Igual que bloquearDemo, pero además mira el restaurantId que venga en la URL (?restaurantId=) o en el cuerpo
 * JSON (sin consumirlo: lee una copia). Sirve para rutas que también llama el POS con token y no con sesión.
 */
export async function bloquearDemoReq(req: Request): Promise<NextResponse | null> {
  if (await esSesionDemo(req)) return respuestaDemo();
  const ids: string[] = [];
  try {
    const u = new URL(req.url);
    const q = u.searchParams.get("restaurantId");
    if (q) ids.push(q);
  } catch {}
  if (req.method !== "GET" && (req.headers.get("content-type") || "").includes("json")) {
    try {
      const b = await req.clone().json();
      if (b && typeof b === "object" && typeof b.restaurantId === "string") ids.push(b.restaurantId);
    } catch {}
  }
  return ids.length && (await algunLocalDemo(ids)) ? respuestaDemo() : null;
}

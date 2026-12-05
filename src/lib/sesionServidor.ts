// Lectura de sesiones VERIFICADA en las rutas (Node), sin depender del proxy.
//
// src/proxy.ts ya borra las cookies con firma inválida en cada pedido, pero las funciones de autorización
// (src/lib/adminAuth.ts, src/lib/ecommerce/panelAuth.ts) no deben confiar en que el proxy corrió: si una ruta
// quedara fuera del matcher, cookies inventadas como admin_role=SUPERADMIN llegarían tal cual. Por eso aquí se
// vuelve a revisar la firma, de forma síncrona (node:crypto), con la misma clave y el mismo texto que
// src/lib/sesion.ts. El id y el rol que se devuelven salen SOLO de cookies cuya firma calza.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { baseClave, texto, type Tipo } from "@/lib/sesion";

let claveCache: { base: string; key: Buffer } | null = null;
function clave(): Buffer | null {
  const base = baseClave();
  if (!base) return null;
  if (claveCache?.base !== base) claveCache = { base, key: createHash("sha256").update(base).digest() };
  return claveCache.key;
}

export function verificarSync(tipo: Tipo, token: string | undefined, id: string | undefined, role: string | undefined, extra = ""): boolean {
  if (!token || !id) return false;
  const m = /^s1\.(\d+)\.([A-Za-z0-9_-]+)$/.exec(token);
  if (!m) return false;
  const exp = Number(m[1]);
  if (!(exp > Date.now() / 1000)) return false;
  const k = clave();
  if (!k) return false;
  const esperada = createHmac("sha256", k).update(texto(tipo, id, role || "", extra, exp)).digest("base64url");
  const a = Buffer.from(esperada);
  const b = Buffer.from(m[2]);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Un NextRequest, o { cookies: await cookies() } en páginas y layouts. */
type Cookies = { cookies: { get(nombre: string): { value: string } | undefined } };
export type Sesion = { id: string; role: string; demoSlug: string };

/** Sesión del superadmin (admin_*), o null si no hay o la firma no calza. */
export function sesionAdmin(req: Cookies): Sesion | null {
  const c = (n: string) => req.cookies.get(n)?.value;
  const id = c("admin_id");
  const role = c("admin_role") || "";
  if (!verificarSync("admin", c("admin_token"), id, role)) return null;
  return { id: id!, role, demoSlug: "" };
}

/** Sesión del panel (panel_*: dueño, equipo "tm_<id>" o "demo"), o null si no hay o la firma no calza. */
export function sesionPanel(req: Cookies): Sesion | null {
  const c = (n: string) => req.cookies.get(n)?.value;
  const id = c("panel_id");
  const role = c("panel_role") || "";
  const demoSlug = c("panel_demo_slug") || "";
  if (!verificarSync("panel", c("panel_token"), id, role, demoSlug)) return null;
  return { id: id!, role, demoSlug };
}

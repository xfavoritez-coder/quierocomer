// Sesiones firmadas (seguridad, dic 2026).
//
// Antes el servidor confiaba en el VALOR de las cookies panel_id / panel_role / admin_id / admin_role: cualquiera
// podía escribirlas a mano en su navegador (p. ej. admin_role=SUPERADMIN o panel_id=demo) y pasar. Ahora el
// token de cada sesión (panel_token / admin_token) es una firma HMAC de esos valores. El proxy (src/proxy.ts)
// revisa la firma en cada pedido y, si no calza, borra las cookies antes de que lleguen a las páginas y APIs.
//
// Solo usa Web Crypto (sirve en el proxy y en las rutas). Clave: SESSION_SECRET; si no está, una derivada de
// DATABASE_URL (secreta, solo en el servidor). Sin ninguna de las dos no se acepta ninguna sesión.

import type { NextResponse } from "next/server";

const enc = new TextEncoder();

/** Texto base de la clave (también lo usa src/lib/sesionServidor.ts: debe ser el mismo). */
export function baseClave(): string {
  return process.env.SESSION_SECRET || (process.env.DATABASE_URL ? `qc-sesion|${process.env.DATABASE_URL}` : "");
}

let claveP: Promise<CryptoKey | null> | null = null;

async function clave(): Promise<CryptoKey | null> {
  if (!claveP) {
    claveP = (async () => {
      const base = baseClave();
      if (!base) return null;
      const raw = await crypto.subtle.digest("SHA-256", enc.encode(base));
      return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    })();
  }
  return claveP;
}

function b64url(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(texto: string): Promise<string | null> {
  const k = await clave();
  if (!k) return null;
  return b64url(await crypto.subtle.sign("HMAC", k, enc.encode(texto)));
}

/** Comparación en tiempo constante. */
function iguales(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export type Tipo = "panel" | "admin";
export const texto = (tipo: Tipo, id: string, role: string, extra: string, exp: number) => `${tipo}|${id}|${role}|${extra}|${exp}`;

/** Token firmado: s1.<vence en segundos epoch>.<firma>. `extra` = panel_demo_slug (solo sesiones demo). */
export async function firmar(tipo: Tipo, id: string, role: string, maxAgeSeg: number, extra = ""): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + maxAgeSeg;
  const f = await hmac(texto(tipo, id, role, extra, exp));
  if (!f) throw new Error("Falta SESSION_SECRET");
  return `s1.${exp}.${f}`;
}

export async function verificar(tipo: Tipo, token: string | undefined, id: string | undefined, role: string | undefined, extra = ""): Promise<boolean> {
  if (!token || !id) return false;
  const m = /^s1\.(\d+)\.([A-Za-z0-9_-]+)$/.exec(token);
  if (!m) return false;
  const exp = Number(m[1]);
  if (!(exp > Date.now() / 1000)) return false;
  const f = await hmac(texto(tipo, id, role || "", extra, exp));
  return !!f && iguales(f, m[2]);
}

/** Pone las cookies de una sesión del panel, con el token firmado. */
export async function ponerSesionPanel(res: NextResponse, o: { id: string; role: string; maxAge: number; secure: boolean; demoSlug?: string }) {
  const base = { path: "/", maxAge: o.maxAge, sameSite: "lax" as const, secure: o.secure };
  res.cookies.set("panel_token", await firmar("panel", o.id, o.role, o.maxAge, o.demoSlug || ""), { ...base, httpOnly: true });
  res.cookies.set("panel_role", o.role, { ...base, httpOnly: true });
  res.cookies.set("panel_id", o.id, { ...base, httpOnly: true });
  if (o.demoSlug) res.cookies.set("panel_demo_slug", o.demoSlug, { ...base, httpOnly: true });
  else res.cookies.set("panel_demo_slug", "", { ...base, httpOnly: true, maxAge: 0 });
}

/** Pone las cookies de una sesión del superadmin, con el token firmado. */
export async function ponerSesionAdmin(res: NextResponse, o: { id: string; role: string; maxAge: number; secure: boolean }) {
  const base = { path: "/", maxAge: o.maxAge, sameSite: "lax" as const, secure: o.secure };
  res.cookies.set("admin_token", await firmar("admin", o.id, o.role, o.maxAge), { ...base, httpOnly: true });
  res.cookies.set("admin_role", o.role, { ...base, httpOnly: true });
  res.cookies.set("admin_id", o.id, { ...base, httpOnly: true });
}

/** Link de entrada al panel sin contraseña (correos): firmado y con vencimiento (por defecto 30 días). */
export async function firmaLinkPanel(slug: string, dias = 30): Promise<string> {
  return firmar("panel", `link:${slug}`, "", dias * 86400);
}
export async function verificaLinkPanel(slug: string, k: string | null): Promise<boolean> {
  return verificar("panel", k || undefined, `link:${slug}`, "");
}

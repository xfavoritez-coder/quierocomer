// Aceptación de los Términos y condiciones dentro del panel: el «punto oficial de alta» (dueño, dic 2026).
// Toda cuenta de dueño, se haya creado por donde se haya creado (landing, sube tu carta, vendedor, admin), acepta
// la versión vigente una vez, aquí, con su propia sesión. Identifica a la persona por sus cookies, nunca por un id
// que mande el navegador.
//  GET  → { mostrar }  ¿le toca aceptar?
//  POST → { ok }       acepta la versión vigente (queda guardado con fecha, IP y navegador)
// No se muestra ni se guarda: a miembros del equipo, a cuentas demo, a superadmins ni cuando el superadmin entra
// «como» el local (trae la sesión de /admin): nadie puede aceptar a nombre del dueño.
import { NextRequest, NextResponse } from "next/server";
import { personaDeSesion } from "@/lib/admin/avisoDiseno";
import { prisma } from "@/lib/prisma";
import { huellaDe, registrarAceptacion, yaAcepto } from "@/lib/legal/aceptacion";
import { TERMINOS_VERSION } from "@/lib/legal/terminos";

export const dynamic = "force-dynamic";

async function dueno(req: NextRequest) {
  if (req.cookies.get("admin_token")?.value) return null;
  const p = await personaDeSesion(req.cookies.get("panel_token")?.value, req.cookies.get("panel_id")?.value).catch(() => null);
  if (!p || p.tipo !== "owner") return null;
  const o = await prisma.restaurantOwner.findUnique({ where: { id: p.id }, select: { id: true, email: true, role: true } });
  if (!o || o.role === "SUPERADMIN") return null;
  return o;
}

export async function GET(req: NextRequest) {
  const o = await dueno(req);
  if (!o) return NextResponse.json({ mostrar: false });
  return NextResponse.json({ mostrar: !(await yaAcepto(o.id, o.email)), version: TERMINOS_VERSION });
}

export async function POST(req: NextRequest) {
  const o = await dueno(req);
  if (!o) return NextResponse.json({ ok: false }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  if (body?.version !== TERMINOS_VERSION) return NextResponse.json({ ok: false, error: "Versión distinta: recarga la página" }, { status: 409 });
  const rs = await prisma.restaurant.findMany({ where: { ownerId: o.id }, select: { id: true }, take: 50 });
  const { ip, userAgent } = huellaDe(req);
  // Una fila por local (así cada local tiene su respaldo); si aún no tiene locales, una a nombre del dueño.
  const ids = rs.length ? rs.map((r) => r.id) : [null];
  for (const restaurantId of ids) await registrarAceptacion({ restaurantId, ownerId: o.id, email: o.email, origen: "panel", ip, userAgent });
  return NextResponse.json({ ok: await yaAcepto(o.id, o.email) });
}

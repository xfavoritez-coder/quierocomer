import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { COOKIE_PREVIA, localesDeLaSesion } from "@/lib/ecommerce/vistaPrevia";

// GET ?slug=<local> → entra a la vista previa de la tienda de ese local (solo dueño o miembro).
// GET ?salir=1     → sale de la vista previa y vuelve al panel.
export async function GET(req: NextRequest) {
  const u = req.nextUrl;
  const segura = u.protocol === "https:";
  if (u.searchParams.get("salir")) {
    const res = NextResponse.redirect(new URL(u.searchParams.get("volver") === "tienda" ? "/panel/mas-modulos/tienda-online" : "/panel", u.origin));
    res.cookies.set(COOKIE_PREVIA, "", { path: "/", maxAge: 0 });
    return res;
  }
  const slug = (u.searchParams.get("slug") || "").trim();
  const ids = await localesDeLaSesion(req.cookies);
  if (!ids) return NextResponse.redirect(new URL("/panel/login", u.origin));
  const r = slug ? await prisma.restaurant.findUnique({ where: { slug }, select: { id: true, slug: true } }) : null;
  if (!r || !ids.includes(r.id)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const res = NextResponse.redirect(new URL(`/ecommerce/${r.slug}`, u.origin));
  res.cookies.set(COOKIE_PREVIA, r.id, { path: "/", maxAge: 4 * 3600, httpOnly: true, sameSite: "lax", secure: segura });
  return res;
}

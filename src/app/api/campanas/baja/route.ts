import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { asegurarTablas, marcaDe } from "@/lib/campanas/db";

export const runtime = "nodejs";

/** Baja de las campañas de un local (link «No quiero recibir más correos» y List-Unsubscribe de un clic).
 *  ?t=<id del envío>: el id es aleatorio y solo lo tiene quien recibió el correo. La baja vale para toda la marca. */
async function darDeBaja(t: string | null): Promise<string | null> {
  if (!t || !/^[a-z0-9]{24}$/.test(t)) return null;
  await asegurarTablas();
  const rs = await prisma.$queryRaw<{ email: string; restaurantId: string }[]>`SELECT "email","restaurantId" FROM "CampanaEnvio" WHERE "id" = ${t} LIMIT 1`;
  const e = rs[0];
  if (!e) return null;
  const marca = await marcaDe(e.restaurantId);
  await prisma.$executeRaw`INSERT INTO "CampanaBaja" ("marca","email") VALUES (${marca}, ${e.email.toLowerCase()}) ON CONFLICT DO NOTHING`;
  const r = await prisma.restaurant.findUnique({ where: { id: e.restaurantId }, select: { name: true } });
  return r?.name || "";
}

/** El link del correo abre una página para confirmar (los antivirus y vistas previas abren links solos: con un GET
 *  directo darían de baja a gente que no lo pidió). */
export async function GET(req: NextRequest) {
  const t = req.nextUrl.searchParams.get("t") || "";
  const url = new URL("/correos/baja", req.url);
  if (/^[a-z0-9]{24}$/.test(t)) {
    url.searchParams.set("t", t);
    const rs = await prisma.$queryRaw<{ restaurantId: string }[]>`SELECT "restaurantId" FROM "CampanaEnvio" WHERE "id" = ${t} LIMIT 1`.catch(() => []);
    const r = rs[0] ? await prisma.restaurant.findUnique({ where: { id: rs[0].restaurantId }, select: { name: true } }) : null;
    if (r?.name) url.searchParams.set("name", r.name);
  }
  return NextResponse.redirect(url);
}

/** Un clic desde Gmail/Outlook (RFC 8058) o el botón de la página de confirmación (campo «pagina»). */
export async function POST(req: NextRequest) {
  const nombre = await darDeBaja(req.nextUrl.searchParams.get("t")).catch(() => null);
  const form = await req.formData().catch(() => null);
  if (form?.get("pagina")) {
    const url = new URL("/correos/baja", req.url);
    url.searchParams.set("ok", "1");
    if (nombre) url.searchParams.set("name", nombre);
    return NextResponse.redirect(url, 303);
  }
  return new NextResponse(null, { status: 200 });
}

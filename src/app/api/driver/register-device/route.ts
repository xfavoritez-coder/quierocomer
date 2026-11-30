import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { authDriver } from "@/lib/driver/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/driver/register-device  { token, platform }
 *  Registra/actualiza el token de push del dispositivo del repartidor logueado.
 *  El token es único: si ya existía (p.ej. otro repartidor usó el mismo teléfono)
 *  se reasigna al repartidor actual. */
export async function POST(req: NextRequest) {
  const driver = await authDriver(req);
  if (!driver) return NextResponse.json({ ok: false, error: "Sesión inválida." }, { status: 401 });

  const body = await req.json().catch(() => null);
  const token = (body?.token || "").toString().trim();
  const platformRaw = (body?.platform || "").toString().toLowerCase();
  const platform = platformRaw === "ios" || platformRaw === "android" ? platformRaw : "";
  if (!token || !platform) return NextResponse.json({ ok: false, error: "Faltan token o platform." }, { status: 400 });

  await prisma.driverDevice.upsert({
    where: { token },
    update: { driverId: driver.id, restaurantId: driver.restaurantId, platform, lastSeenAt: new Date() },
    create: { driverId: driver.id, restaurantId: driver.restaurantId, platform, token },
  });

  return NextResponse.json({ ok: true });
}

/** DELETE /api/driver/register-device?token=...  → desregistra el token (al cerrar sesión). */
export async function DELETE(req: NextRequest) {
  const driver = await authDriver(req);
  if (!driver) return NextResponse.json({ ok: false, error: "Sesión inválida." }, { status: 401 });

  const token = (req.nextUrl.searchParams.get("token") || "").toString().trim();
  if (!token) return NextResponse.json({ ok: false, error: "Falta token." }, { status: 400 });

  await prisma.driverDevice.deleteMany({ where: { token, driverId: driver.id } });
  return NextResponse.json({ ok: true });
}

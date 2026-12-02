import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkAdminAuth, isSuperAdmin } from "@/lib/adminAuth";
import { sendApns, sendFcm, type NativePushPayload } from "@/lib/ecommerce/nativePush";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Bundle id de la app de repartidores (la .p8 del Team sirve, solo cambia apns-topic).
const DRIVER_BUNDLE_ID = process.env.APNS_DRIVER_BUNDLE_ID || "cl.handroll.deliverydriver";

/** Envía una push de PRUEBA a los dispositivos de un repartidor (solo superadmin).
 *  Corre en el servidor (donde está la llave APNs/FCM). Gatilla sin importar el turno.
 *  GET  /api/admin/driver-test-push?username=alfredohr   (fácil: abrir en el navegador)
 *  POST /api/admin/driver-test-push  { username }
 */
async function run(req: NextRequest, username: string) {
  const authErr = checkAdminAuth(req);
  if (authErr) return authErr;
  if (!isSuperAdmin(req)) return NextResponse.json({ error: "Solo superadmin" }, { status: 403 });
  if (!username) return NextResponse.json({ error: "Falta username" }, { status: 400 });

  const drivers = await prisma.driver.findMany({ where: { username }, select: { id: true } });
  const devices = await prisma.driverDevice.findMany({
    where: { driverId: { in: drivers.map((d) => d.id) } },
    select: { token: true, platform: true },
  });
  if (devices.length === 0) {
    return NextResponse.json({ ok: false, error: "Sin dispositivos registrados para " + username, devices: 0 });
  }

  const payload: NativePushPayload = {
    title: "🧪 Push de prueba",
    body: "Si ves esto, las notificaciones push funcionan 🎉",
    url: "/",
    tag: "driver-test",
  };

  const results: { platform: string; token: string; ok: boolean; status?: number; reason?: string; invalid?: boolean }[] = [];
  const invalidTokens: string[] = [];
  for (const d of devices) {
    const r = d.platform === "android"
      ? await sendFcm(d.token, payload)
      : await sendApns(d.token, payload, DRIVER_BUNDLE_ID);
    results.push({ platform: d.platform, token: d.token.slice(0, 12) + "…", ok: r.ok, status: r.status, reason: r.reason, invalid: r.invalid });
    if (r.invalid) invalidTokens.push(d.token);
  }
  if (invalidTokens.length) {
    await prisma.driverDevice.deleteMany({ where: { token: { in: invalidTokens } } }).catch(() => {});
  }

  return NextResponse.json({ ok: results.some((r) => r.ok), devices: devices.length, results });
}

export async function GET(req: NextRequest) {
  return run(req, (req.nextUrl.searchParams.get("username") || "").trim());
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  return run(req, (body?.username || "").toString().trim());
}

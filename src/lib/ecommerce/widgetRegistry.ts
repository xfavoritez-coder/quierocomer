import { prisma } from "@/lib/prisma";

/**
 * Registro de instalaciones del widget (app Hand Roll). Lo llaman los endpoints que
 * consultan los widgets nativos (offers / mine) cuando el dispositivo manda su
 * `deviceId` (UUID anónimo) + `platform`. Hace upsert de un row por dispositivo y, si
 * hay sesión, adjunta la identidad del cliente. Best-effort: nunca lanza (un fallo de
 * telemetría no debe romper la respuesta del widget).
 *
 * `active` se mantiene en true en cada ping; Android lo baja a false al desinstalar el
 * widget (POST con active:false). iOS no tiene evento de desinstalación → el panel
 * infiere "activo" por la frescura de lastSeenAt.
 */
export async function recordWidgetInstall(opts: {
  restaurantId: string;
  deviceId: string;
  platform: string;
  qrUserId?: string | null;
  customerName?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;
  active?: boolean;
}): Promise<void> {
  const deviceId = (opts.deviceId || "").trim().slice(0, 100);
  const platform = opts.platform === "ios" || opts.platform === "android" ? opts.platform : null;
  if (!opts.restaurantId || !deviceId || !platform) return;

  const name = opts.customerName?.trim().slice(0, 120) || null;
  const email = opts.customerEmail?.trim().slice(0, 160) || null;
  const phone = opts.customerPhone?.trim().slice(0, 40) || null;
  const uid = opts.qrUserId?.trim() || null;
  const active = opts.active !== false;

  // Solo sobreescribe la identidad cuando llega (no la borra con un ping anónimo).
  const attrib: Record<string, unknown> = {};
  if (uid) attrib.qrUserId = uid;
  if (name) attrib.customerName = name;
  if (email) attrib.customerEmail = email;
  if (phone) attrib.customerPhone = phone;

  try {
    await prisma.widgetInstall.upsert({
      where: { restaurantId_deviceId: { restaurantId: opts.restaurantId, deviceId } },
      create: {
        restaurantId: opts.restaurantId,
        deviceId,
        platform,
        active,
        qrUserId: uid,
        customerName: name,
        customerEmail: email,
        customerPhone: phone,
      },
      update: { lastSeenAt: new Date(), active, platform, ...attrib },
    });
  } catch {
    /* best-effort: la telemetría no debe afectar al widget */
  }
}

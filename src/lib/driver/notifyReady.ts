// Push al repartidor cuando un pedido de delivery queda "listo para despacho".
// Solo a repartidores EN TURNO del local, con dispositivo registrado.
import { prisma } from "@/lib/prisma";
import { sendApns, sendFcm, type NativePushPayload } from "@/lib/ecommerce/nativePush";

// Bundle id de la app de REPARTIDORES (distinto al de la app de clientes).
// La llave .p8 de APNs es del Team y sirve para ambas; solo cambia el apns-topic.
const DRIVER_BUNDLE_ID = process.env.APNS_DRIVER_BUNDLE_ID || "cl.handroll.deliverydriver";

export interface ReadyOrderInfo {
  restaurantId: string;
  customerName?: string | null;
  addressLine?: string | null;
  orderReference?: string | null;
}

/** Avisa por push a los repartidores en turno del local que hay un pedido listo.
 *  Fire-and-forget: nunca lanza. Limpia tokens inválidos. */
export async function notifyDriversOrderReady(info: ReadyOrderInfo): Promise<void> {
  try {
    const drivers = await prisma.driver.findMany({
      where: { restaurantId: info.restaurantId, active: true, isOnShift: true },
      select: { id: true, devices: { select: { id: true, token: true, platform: true } } },
    });
    const devices = drivers.flatMap((d) => d.devices);
    if (devices.length === 0) return;

    const cust = (info.customerName || "").trim();
    const addr = (info.addressLine || "").trim();
    const body = [cust, addr].filter(Boolean).join(" — ") || "Toca para ver el pedido disponible.";
    const payload: NativePushPayload = {
      title: "🍣 Pedido listo para despacho",
      body,
      url: "/",
      tag: "driver-ready",
    };

    const invalidTokens: string[] = [];
    await Promise.all(
      devices.map(async (dev) => {
        const r = dev.platform === "android"
          ? await sendFcm(dev.token, payload)
          : await sendApns(dev.token, payload, DRIVER_BUNDLE_ID);
        if (r.invalid) invalidTokens.push(dev.token);
      })
    );

    if (invalidTokens.length) {
      await prisma.driverDevice.deleteMany({ where: { token: { in: invalidTokens } } }).catch(() => {});
    }
  } catch (e) {
    console.error("[notifyDriversOrderReady]", (e as Error).message);
  }
}

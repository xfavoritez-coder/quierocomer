import { prisma } from "@/lib/prisma";
import { sendAdminEmail } from "@/lib/email/sendAdminEmail";
import { idCatalogo } from "@/lib/precios/catalogo";
import type { ItemPlan } from "@/lib/billing/planNuevo";

/** A quién le llega la solicitud de una app nueva (dueño, dic 2026). */
const AVISO_APP = "xfavoritez@gmail.com";
const clave = (rid: string) => `appsolicitud:${rid}`;

export type SolicitudApp = { at: string } | null;

/** ¿El local pagó la app y la estamos creando? (deja de mostrarse cuando el superadmin enciende appEnabled). */
export async function solicitudApp(restaurantId: string): Promise<SolicitudApp> {
  const s = await prisma.platformSetting.findUnique({ where: { key: clave(restaurantId) } });
  if (!s) return null;
  try { return JSON.parse(s.value || "{}") as { at: string }; } catch { return { at: new Date().toISOString() }; }
}

/**
 * Después de confirmar un pago del plan: si incluye el módulo App (y el local aún no tiene la app),
 * deja registrada la solicitud y nos avisa por correo una sola vez. Nunca lanza: no afecta el pago.
 */
export async function registrarSolicitudApp(restaurantId: string, items: ItemPlan[]): Promise<void> {
  try {
    if (!items.some((i) => idCatalogo(i.itemId) === "app")) return;
    const r = await prisma.restaurant.findUnique({
      where: { id: restaurantId },
      select: { name: true, slug: true, phone: true, whatsapp: true, appEnabled: true, owner: { select: { name: true, email: true } } },
    });
    if (!r || r.appEnabled) return;
    try { await prisma.platformSetting.create({ data: { key: clave(restaurantId), value: JSON.stringify({ at: new Date().toISOString() }) } }); }
    catch { return; } // ya estaba registrada: no se avisa dos veces
    const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
    await sendAdminEmail({
      to: AVISO_APP, purpose: "solicitud_app",
      subject: `📱 Nueva app por crear: ${r.name}`,
      html: `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#57534E;line-height:1.5">
        <h2 style="margin:0 0 8px">Solicitud de app · ${esc(r.name)}</h2>
        <p>El local pagó el módulo App. Hay que crear su app y luego activarla en el superadmin (appEnabled).</p>
        <p>Local: <b>${esc(r.name)}</b> (${esc(r.slug)})<br>
        Teléfono de contacto: ${esc(r.phone || r.whatsapp || "sin teléfono")}<br>
        Dueño: ${esc(r.owner?.name || "")} · ${esc(r.owner?.email || "")}</p>
        <p><a href="https://quierocomer.com/admin" style="color:#B45309;font-weight:bold">Abrir el superadmin</a></p>
      </body></html>`,
    });
  } catch (e) {
    console.error("[solicitudApp]", e);
  }
}

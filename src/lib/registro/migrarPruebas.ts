// Locales de la landing con la prueba antigua sin fecha de corte (dueño, dic 2026).
// Hasta dic 2026 la prueba de la landing encendía todo (plan PREMIUM, Tienda, POS, Inventario…) con
// subscriptionStatus TRIALING y el cron diario NO la cortaba nunca. Decisión del dueño: a esos locales se les dan
// 7 días más desde hoy con todos los módulos (iniciarPruebaCompleta) y después corta normal; se les avisa por correo.
// - Solo locales cuyo dueño entró por la landing (Lead.captureSource = «landing»), en TRIALING, no bonificados,
//   no Demos (isInternal) y que no sean demo.
// - Lo que ya pagaron no se toca (iniciarPruebaCompleta revisa lo contratado desde la creación del local).
// - Los que todavía están dentro de sus 7 días originales mantienen su fecha (sin correo).
// - Corre una sola vez (marca en PlatformSetting) desde el cron /api/cron/pruebas.
// Solo servidor.
import { prisma } from "@/lib/prisma";
import { iniciarPruebaCompleta, finDePrueba } from "@/lib/pruebas";
import { ORIGEN_LANDING } from "@/lib/registro/pruebaLanding";
import { sendAdminEmail } from "@/lib/email/sendAdminEmail";
import { buildAutoLoginUrl } from "@/lib/email/autoLoginUrl";

const MARCA = "pruebas:migracion-landing-sin-corte";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const fechaLarga = (d: Date) => d.toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Santiago" });

function correoHtml(p: { nombre: string; local: string; fin: Date; url: string }) {
  return `<!doctype html><html><body style="margin:0;background:#F6F5F2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#17160F">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:28px 12px"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #ECEAE5;border-radius:16px;padding:28px">
<tr><td>
<p style="font-size:15px;margin:0 0 14px">Hola ${esc(p.nombre)},</p>
<h1 style="font-size:21px;line-height:1.3;margin:0 0 12px">Tienes 7 días más con todo QuieroComer en ${esc(p.local)}</h1>
<p style="font-size:15px;line-height:1.55;color:#4C4A44;margin:0 0 12px">Dejamos activos todos los módulos (Carta inteligente, Tienda online, Punto de venta, Inventario, Finanzas, Pedidos por WhatsApp, Campañas y recuperación, Repartidores y Loyalty) hasta el <b>${esc(fechaLarga(p.fin))}</b>.</p>
<p style="font-size:15px;line-height:1.55;color:#4C4A44;margin:0 0 20px">Después de esa fecha, los módulos que no hayas elegido se pausan. No se borra nada de lo que configuraste: si los activas más adelante, sigues donde quedaste.</p>
<a href="${p.url}" style="display:inline-block;background:#FEAC01;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 22px;border-radius:10px">Elegir mis módulos</a>
<p style="font-size:13px;color:#6B675F;margin:22px 0 0">¿Dudas? Responde este correo y te ayudamos.</p>
</td></tr></table>
<p style="font-size:11px;color:#9a968d;margin:16px 0 0">QuieroComer · Hecho en Chile</p>
</td></tr></table></body></html>`;
}

export async function migrarPruebasSinCorte(): Promise<{ hecho: boolean; locales: number; correos: number }> {
  const ya = await prisma.platformSetting.findUnique({ where: { key: MARCA } }).catch(() => null);
  if (ya) return { hecho: false, locales: 0, correos: 0 };
  // Se marca antes de empezar: si algo falla a la mitad no se repiten correos (lo hecho queda en cada local).
  await prisma.platformSetting.create({ data: { key: MARCA, value: JSON.stringify({ inicio: new Date().toISOString() }) } });

  const leads = await prisma.lead.findMany({ where: { captureSource: ORIGEN_LANDING, convertedToOwnerId: { not: null } }, select: { convertedToOwnerId: true } });
  const owners = [...new Set(leads.map((l) => l.convertedToOwnerId!).filter(Boolean))];
  if (!owners.length) return { hecho: true, locales: 0, correos: 0 };
  const rs = await prisma.restaurant.findMany({
    where: { ownerId: { in: owners }, subscriptionStatus: "TRIALING", billingExempt: false, isInternal: false, isDemo: false },
    select: { id: true, name: true, createdAt: true, trialEndsAt: true, ownerId: true, owner: { select: { id: true, name: true, email: true } } },
  });
  const ahora = new Date();
  const base = process.env.NEXT_PUBLIC_BASE_URL || "https://quierocomer.com";
  let locales = 0, correos = 0;
  const avisados = new Set<string>();
  for (const r of rs) {
    const vigente = !!r.trialEndsAt && r.trialEndsAt.getTime() > ahora.getTime();
    const fin = vigente ? finDePrueba(new Date(r.trialEndsAt!.getTime() - 7 * 864e5)) : finDePrueba(ahora);
    const res = await iniciarPruebaCompleta(r.id, { origen: "migracion-landing", inicio: r.createdAt, fin }).catch((e) => { console.error("[migrarPruebas]", r.id, e); return null; });
    if (!res?.ok) continue;
    locales++;
    // Correo solo a los que tenían la prueba vencida sin corte (los vigentes siguen su prueba normal). Uno por dueño.
    const o = r.owner;
    if (vigente || !o?.email || avisados.has(o.id)) continue;
    avisados.add(o.id);
    const url = `${buildAutoLoginUrl(base, o.id)}&redirect=${encodeURIComponent("/panel/suscripcion")}`;
    const nombre = (o.name || "").split(" ")[0] || "Hola";
    const env = await sendAdminEmail({ to: o.email, subject: `7 días más con todo QuieroComer en ${r.name}`, html: correoHtml({ nombre, local: r.name, fin, url }), purpose: "prueba_extendida" }).catch(() => null);
    if (env !== null) correos++;
  }
  await prisma.platformSetting.update({ where: { key: MARCA }, data: { value: JSON.stringify({ fin: new Date().toISOString(), locales, correos }) } }).catch(() => {});
  return { hecho: true, locales, correos };
}

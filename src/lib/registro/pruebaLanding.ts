// Prueba gratis de 7 días desde la landing de quierocomer.com (formulario «Prueba 7 días gratis»).
// Al registrarse: se crea el local con una carta de ejemplo y se envía UN correo con usuario, contraseña y el botón
// para entrar. Ese botón (auto-login firmado) valida el correo y, la primera vez, activa la prueba con todo encendido.
// Solo servidor.
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { fictionalDemo } from "@/components/ventas/demo/fictional";

/** Marca del Lead para reconocer el registro de la landing (sellerId queda null: es un lead web). */
export const ORIGEN_LANDING = "landing";
export const DIAS_PRUEBA = 7;

/** Contraseña al azar, fácil de copiar (sin 0/O ni 1/l). Nunca derivada del nombre del local. */
export function claveAlAzar(): string {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  const b = crypto.randomBytes(10);
  let s = "";
  for (let i = 0; i < 10; i++) s += abc[b[i] % abc.length];
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}

/** Carta de ejemplo (la del local ficticio de Ventas) para que el panel no parta vacío. */
export async function crearCartaEjemplo(restaurantId: string) {
  if (await prisma.category.count({ where: { restaurantId } })) return;
  const f = fictionalDemo();
  for (let ci = 0; ci < f.categories.length; ci++) {
    const c = f.categories[ci];
    const cat = await prisma.category.create({ data: { restaurantId, name: c.name, position: ci, scheduleDays: [] }, select: { id: true } });
    await prisma.dish.createMany({
      data: c.dishes.map((d, di) => ({
        restaurantId, categoryId: cat.id, name: d.name, price: d.price, description: d.description ?? null,
        photos: d.photo ? [d.photo] : [], position: di, flavorTags: [], tags: [], txDishType: [], txCuisine: [], txMealSlot: [], txIngredient: [], txEstilo: [],
      })),
    });
  }
}

/** Primera vez que entra desde el correo: 7 días con todo activado (plan Premium, loyalty y los módulos del panel). */
export async function activarPruebaLanding(ownerId: string) {
  const fin = new Date(Date.now() + DIAS_PRUEBA * 864e5);
  await prisma.restaurant.updateMany({
    where: { ownerId, subscriptionStatus: "NONE" },
    data: {
      plan: "PREMIUM", subscriptionStatus: "TRIALING", trialEndsAt: fin,
      loyaltyStatus: "TRIALING", loyaltyTrialEndsAt: fin, isDemo: false,
      ecommerceEnabled: true, posEnabled: true, bodegaEnabled: true, waiterPanelActive: true,
    },
  });
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

/** Correo único del registro: confirma el correo y trae las credenciales y el acceso al panel. */
export function correoCredencialesHtml(p: { ownerName: string; localName: string; email: string; clave: string; entrarUrl: string; base: string }): string {
  const nombre = esc(p.ownerName.split(" ")[0] || p.ownerName), local = esc(p.localName), email = esc(p.email), clave = esc(p.clave);
  const fila = (k: string, v: string) => `<tr><td style="padding:10px 0;border-bottom:1px solid #EFECE6;font-size:13px;color:#8A857D">${k}</td><td style="padding:10px 0;border-bottom:1px solid #EFECE6;font-size:15px;color:#2A2724;font-weight:600;text-align:right;word-break:break-all">${v}</td></tr>`;
  return `<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F5F4F1;font-family:Inter,'Segoe UI',system-ui,-apple-system,sans-serif;-webkit-text-size-adjust:100%">
<table cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:460px;margin:0 auto;padding:28px 16px 36px"><tr><td>
<table cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto 18px"><tr>
 <td style="vertical-align:middle;padding-right:6px"><img src="${p.base}/logo.png" alt="" width="24" height="24" style="display:block;width:24px;height:24px"></td>
 <td style="vertical-align:middle;font-size:16px;font-weight:700;color:#2A2724;letter-spacing:-.01em">QuieroComer</td>
</tr></table>
<table cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#ffffff;border-radius:24px;border:1px solid #E8E5DF"><tr><td style="padding:30px 26px 26px">
 <div style="display:inline-block;background:#FFF3DA;color:#8A5A00;font-size:12px;font-weight:700;padding:5px 11px;border-radius:999px">7 días gratis · todo activado</div>
 <h1 style="font-size:24px;line-height:1.2;letter-spacing:-.03em;margin:16px 0 0;color:#2A2724">${nombre}, el panel de ${local} está listo</h1>
 <p style="font-size:15px;line-height:1.55;color:#6E6A64;margin:10px 0 0">Entra con el botón para confirmar tu correo y empezar tu prueba. Te dejamos una carta de ejemplo para que veas cómo funciona todo; después la cambias por la tuya.</p>
 <a href="${p.entrarUrl}" style="display:block;margin:24px 0 0;background:#FEAC01;color:#ffffff;font-size:16px;font-weight:700;text-align:center;text-decoration:none;padding:16px 0;border-radius:14px">Entrar a mi panel →</a>
 <p style="font-size:13px;color:#8A857D;margin:24px 0 2px">Tus datos para entrar cuando quieras:</p>
 <table cellpadding="0" cellspacing="0" border="0" width="100%">
  ${fila("Usuario", email)}
  ${fila("Contraseña", `<span style="font-family:ui-monospace,Menlo,Consolas,monospace;letter-spacing:.02em">${clave}</span>`)}
  ${fila("Panel", `<a href="${p.base}/entrar" style="color:#A86E00;text-decoration:none">quierocomer.com/entrar</a>`)}
 </table>
 <p style="font-size:12px;color:#9A958E;line-height:1.5;margin:20px 0 0">Si no pediste esta prueba, ignora este correo. El botón funciona durante 7 días; después entra con tu usuario y contraseña.</p>
</td></tr></table>
<p style="text-align:center;color:#9A958E;font-size:11px;margin:18px 0 0">QuieroComer · Software para restaurantes, hecho en Chile</p>
</td></tr></table></body></html>`;
}

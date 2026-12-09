import { resend } from "@/lib/resend";
import { prisma } from "@/lib/prisma";

import { FROM_QC as FROM } from "@/lib/email/from";
export { FROM_QC as FROM } from "@/lib/email/from";

interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  purpose?: string;
  /** Override the "from" field (display name + address). Defaults to FROM_QC. */
  from?: string;
  /** Skip creating an emailLog (caller already created one, e.g. cron jobs with tracking) */
  skipLog?: boolean;
  attachments?: { filename: string; content: Buffer }[];
}

export async function sendAdminEmail({ to, subject, html, purpose = "other", from, skipLog, attachments }: SendEmailOptions) {
  // Create log first so we can inject tracking pixel
  let logId: string | undefined;
  if (!skipLog) {
    const log = await prisma.emailLog.create({
      data: { to, subject, purpose, status: "sent" },
    }).catch(() => null);
    logId = log?.id;
  }

  // Inject open pixel before </body> if we have a logId
  let trackedHtml = html;
  if (logId && html.includes("</body>")) {
    const pixel = `<img src="${BASE_URL}/api/email/track/open?eid=${logId}" alt="" width="1" height="1" style="display:none" />`;
    trackedHtml = html.replace("</body>", `${pixel}</body>`);
  }

  try {
    const unsubscribeUrl = `${BASE_URL}/api/email/unsubscribe?email=${encodeURIComponent(to)}`;
    const { data, error } = await resend.emails.send({
      from: from ?? FROM, to, subject, html: trackedHtml,
      headers: {
        "Content-Type": "text/html; charset=UTF-8",
        "List-Unsubscribe": `<${unsubscribeUrl}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
      ...(attachments?.length ? { attachments: attachments.map(a => ({ filename: a.filename, content: a.content })) } : {}),
    });

    if (error) {
      const errorMsg = error.message || JSON.stringify(error);
      console.error("Resend error:", errorMsg);
      if (logId) prisma.emailLog.update({ where: { id: logId }, data: { status: "failed", errorMsg } }).catch(() => {});
      throw new Error(errorMsg);
    }

    import("@/lib/costTracker").then(m => m.logResendUsage({ to, purpose })).catch(() => {});
    return { ...data, logId };
  } catch (err) {
    if (logId) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      prisma.emailLog.update({ where: { id: logId }, data: { status: "failed", errorMsg } }).catch(() => {});
    }
    throw err;
  }
}

// ─── Light email template ─────────────────────────────────────────────
// All emails use this base. Warm beige tones, table-based, email-safe.

const GOLD = "#e8930a";
const BASE_URL = "https://quierocomer.com";

/** Wrap arbitrary HTML content in the branded light template */
export function adminEmailTemplate(content: string): string {
  return wrap(`<tr><td style="padding-bottom:16px;">${content}</td></tr>`);
}

function wrap(content: string): string {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#fefefe;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;-webkit-text-size-adjust:100%;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fefefe;">
<tr><td align="center" style="padding:32px 16px;">
<table width="480" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;width:100%;">

  <tr><td align="center" style="padding-bottom:24px;">
    <a href="${BASE_URL}" style="text-decoration:none;"><table cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="vertical-align:middle;padding-right:6px;"><img src="${BASE_URL}/logo.png" alt="" width="22" height="22" style="width:22px;height:22px;display:block;" /></td>
      <td style="vertical-align:middle;"><span style="font-family:Georgia,serif;font-size:16px;color:${GOLD};">QuieroComer</span></td>
    </tr></table></a>
  </td></tr>

  ${content}

  <tr><td style="padding-top:24px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="height:1px;background:#e8dcc4;"></td></tr></table>
  </td></tr>
  <tr><td align="center" style="padding:16px 0 0;">
    <a href="${BASE_URL}" style="font-size:12px;color:${GOLD};text-decoration:none;">quierocomer.com</a>
    <br/><span style="font-size:10px;color:#ccc;">&copy; ${new Date().getFullYear()}</span>
  </td></tr>

</table>
</td></tr></table>
</body></html>`;
}

function card(content: string, accent = false): string {
  return `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${accent ? "#fffbf3" : "#f9f6f0"};border:1px solid ${accent ? `${GOLD}33` : "#e8dcc4"};border-radius:14px;margin-bottom:16px;">
    <tr><td style="padding:16px 18px;">${content}</td></tr>
  </table>`;
}

export function btn(href: string, label: string, primary = true): string {
  return `<table cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center" style="padding:4px 0;">
    <a href="${href}" style="display:inline-block;${primary ? `background:${GOLD};color:#fff;` : `background:#fffaf1;color:#6c4d22;border:1px solid #e8dcc4;`}font-size:15px;font-weight:800;padding:14px 32px;border-radius:14px;text-decoration:none;">${label}</a>
  </td></tr></table>`;
}

function label(text: string): string {
  return `<div style="font-size:10px;color:${GOLD};font-weight:800;letter-spacing:0.08em;text-transform:uppercase;margin-bottom:8px;">${text}</div>`;
}

function field(name: string, value: string): string {
  return `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fffaf1;border:1px solid #ead7b7;border-radius:10px;margin-bottom:6px;">
    <tr><td style="padding:10px 14px;">
      <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.08em;font-weight:700;color:#92400e;margin-bottom:3px;">${name}</div>
      <div style="font-size:14px;color:#111;font-weight:700;word-break:break-word;">${value}</div>
    </td></tr>
  </table>`;
}

/** Wrap con header de marca del local (logo + color). Usado en emails al cliente final. */
function wrapBranded(content: string, opts: { restaurantName: string; logoUrl?: string | null; primaryColor?: string | null }): string {
  const accent = opts.primaryColor && /^#[0-9a-fA-F]{3,6}$/.test(opts.primaryColor) ? opts.primaryColor : GOLD;
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
  const header = opts.logoUrl
    ? `<img src="${esc(opts.logoUrl)}" alt="${esc(opts.restaurantName)}" height="52" style="max-height:52px;max-width:180px;display:block;margin:0 auto;object-fit:contain;" />`
    : `<span style="font-size:20px;font-weight:800;color:#fff;letter-spacing:-0.5px;">${esc(opts.restaurantName)}</span>`;
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#f5f5f5;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;-webkit-text-size-adjust:100%;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f5f5;">
<tr><td align="center" style="padding:32px 16px;">
<table width="480" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;width:100%;">

  <tr><td style="background:${accent};border-radius:12px 12px 0 0;padding:24px 28px;text-align:center;">
    ${header}
  </td></tr>
  <tr><td style="background:#ffffff;border-radius:0 0 12px 12px;padding:28px 28px 24px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
    ${content}
    </table>
  </td></tr>

  <tr><td align="center" style="padding:16px 0 0;">
    <a href="${BASE_URL}" style="font-size:11px;color:#aaa;text-decoration:none;">Powered by QuieroComer.cl</a>
    <br/><span style="font-size:10px;color:#ccc;">&copy; ${new Date().getFullYear()}</span>
  </td></tr>

</table>
</td></tr></table>
</body></html>`;
}

// ─── Order in delivery email ──────────────────────────────────────────
export function orderInDeliveryEmailHtml(opts: {
  customerName: string;
  restaurantName: string;
  total: number;
  orderType: string;
  orderNumber: string;
  trackingUrl?: string | null;
  logoUrl?: string | null;
  primaryColor?: string | null;
}): string {
  const isDelivery = opts.orderType === "DELIVERY";
  const emoji = isDelivery ? "🛵" : "✅";
  const headline = isDelivery ? "¡Tu pedido va en camino!" : "¡Tu pedido está listo!";
  const firstName = (opts.customerName || "").trim().split(" ")[0] || "";
  const hola = firstName ? `Hola ${firstName}, ` : "";
  const line = isDelivery
    ? `${hola}tu pedido en <strong>${opts.restaurantName}</strong> ya salió con el repartidor. Total: <strong>$${opts.total.toLocaleString("es-CL")}</strong>.`
    : `${hola}tu pedido en <strong>${opts.restaurantName}</strong> ya está listo para retirar en el local. Total: <strong>$${opts.total.toLocaleString("es-CL")}</strong>.`;
  const accent = opts.primaryColor && /^#[0-9a-fA-F]{3,6}$/.test(opts.primaryColor) ? opts.primaryColor : GOLD;

  return wrapBranded(`
  <tr><td style="padding-bottom:20px;text-align:center;">
    <div style="font-size:44px;line-height:1;margin-bottom:10px;">${emoji}</div>
    <h1 style="font-size:22px;font-weight:800;color:#111;margin:0 0 6px;">${headline}</h1>
    <p style="font-size:14px;color:#777;margin:0;">Pedido #${opts.orderNumber}</p>
  </td></tr>
  <tr><td style="padding-bottom:16px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f9f9f9;border-radius:10px;">
      <tr><td style="padding:16px 18px;">
        <div style="font-size:15px;color:#333;line-height:1.6;">${line}</div>
      </td></tr>
    </table>
  </td></tr>
  ${opts.trackingUrl ? `
  <tr><td style="padding-bottom:16px;">
    <table cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center" style="padding:4px 0;">
      <a href="${opts.trackingUrl}" style="display:inline-block;background:${accent};color:#fff;font-size:15px;font-weight:800;padding:14px 32px;border-radius:12px;text-decoration:none;">Seguir mi pedido en vivo</a>
    </td></tr></table>
  </td></tr>` : ""}
  `, opts);
}

// ─── Order accepted email ─────────────────────────────────────────────
export function orderAcceptedEmailHtml(opts: {
  customerName: string;
  restaurantName: string;
  total: number;
  orderType: string;
  orderNumber: string;
  estimatedTime?: string | null;
  trackingUrl: string;
  logoUrl?: string | null;
  primaryColor?: string | null;
}): string {
  const firstName = (opts.customerName || "").trim().split(" ")[0] || "";
  const hola = firstName ? `Hola ${firstName}, ` : "";
  const nextNote = opts.orderType === "DELIVERY"
    ? "Te avisaremos por aquí cuando salga a reparto."
    : "Te avisaremos por aquí cuando esté listo para retirar.";
  const accent = opts.primaryColor && /^#[0-9a-fA-F]{3,6}$/.test(opts.primaryColor) ? opts.primaryColor : GOLD;

  return wrapBranded(`
  <tr><td style="padding-bottom:20px;text-align:center;">
    <div style="font-size:44px;line-height:1;margin-bottom:10px;">🎉</div>
    <h1 style="font-size:22px;font-weight:800;color:#111;margin:0 0 6px;">¡Pedido confirmado!</h1>
    <p style="font-size:14px;color:#777;margin:0;">Pedido #${opts.orderNumber}</p>
  </td></tr>
  <tr><td style="padding-bottom:16px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f9f9f9;border-radius:10px;">
      <tr><td style="padding:16px 18px;">
        <div style="font-size:15px;color:#333;line-height:1.6;">${hola}<strong>${opts.restaurantName}</strong> ya recibió tu pedido y lo está preparando. Total: <strong>$${opts.total.toLocaleString("es-CL")}</strong>.</div>
        ${opts.estimatedTime ? `<div style="font-size:13px;color:#888;margin-top:8px;">⏱ Tiempo estimado: ${opts.estimatedTime}</div>` : ""}
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="padding-bottom:16px;">
    <table cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center" style="padding:4px 0;">
      <a href="${opts.trackingUrl}" style="display:inline-block;background:${accent};color:#fff;font-size:15px;font-weight:800;padding:14px 32px;border-radius:12px;text-decoration:none;">Seguir mi pedido en vivo</a>
    </td></tr></table>
  </td></tr>
  <tr><td style="font-size:13px;color:#aaa;text-align:center;padding-bottom:4px;">
    ${nextNote}
  </td></tr>
  `, opts);
}

// ─── Order cancelled + refunded (after-hours) email ──────────────────
// Pedido anulado automáticamente porque el pago se confirmó con la tienda ya
// cerrada; el dinero se reembolsó íntegro a la tarjeta del cliente.
export function orderCancelledRefundEmailHtml(opts: {
  customerName: string;
  restaurantName: string;
  total: number;
  orderNumber: string;
  logoUrl?: string | null;
  primaryColor?: string | null;
}): string {
  const firstName = (opts.customerName || "").trim().split(" ")[0] || "";
  const hola = firstName ? `Hola ${firstName}, ` : "";
  return wrapBranded(`
  <tr><td style="padding-bottom:20px;text-align:center;">
    <div style="font-size:44px;line-height:1;margin-bottom:10px;">💳</div>
    <h1 style="font-size:22px;font-weight:800;color:#111;margin:0 0 6px;">Pedido anulado y reembolsado</h1>
    <p style="font-size:14px;color:#777;margin:0;">Pedido #${opts.orderNumber}</p>
  </td></tr>
  <tr><td style="padding-bottom:16px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f9f9f9;border-radius:10px;">
      <tr><td style="padding:16px 18px;">
        <div style="font-size:15px;color:#333;line-height:1.6;">${hola}lamentamos informarte que tu pedido en <strong>${opts.restaurantName}</strong> no pudo tomarse porque se recibió una vez cerrado el local, así que lo anulamos automáticamente.</div>
        <div style="font-size:15px;color:#333;line-height:1.6;margin-top:10px;">Ya reembolsamos el total de <strong>$${opts.total.toLocaleString("es-CL")}</strong> a la misma tarjeta con la que pagaste. El dinero puede tardar unos días hábiles en reflejarse, según tu banco.</div>
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="font-size:13px;color:#aaa;text-align:center;padding-bottom:4px;">
    Te esperamos dentro del horario de atención. ¡Gracias por tu comprensión!
  </td></tr>
  `, opts);
}

// Escapa texto libre (ej. el motivo de anulación que escribe el local) para
// insertarlo seguro en el HTML del correo.
function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ─── Order cancelled (manual) email ──────────────────────────────────
// Pedido anulado manualmente desde el panel o el Centro de pedidos. A
// diferencia del correo de anulación por tienda cerrada, aquí NO afirmamos que
// se reembolsó: si el cliente pagó en línea, avisamos que el local gestionará
// la devolución; si pagó al recibir, no hay nada que devolver.
export function orderCancelledEmailHtml(opts: {
  customerName: string;
  restaurantName: string;
  total: number;
  orderNumber: string;
  reason?: string | null;
  paidOnline?: boolean;
  logoUrl?: string | null;
  primaryColor?: string | null;
}): string {
  const firstName = (opts.customerName || "").trim().split(" ")[0] || "";
  const hola = firstName ? `Hola ${firstName}, ` : "";
  const reason = (opts.reason || "").trim();
  return wrapBranded(`
  <tr><td style="padding-bottom:20px;text-align:center;">
    <div style="font-size:44px;line-height:1;margin-bottom:10px;">😔</div>
    <h1 style="font-size:22px;font-weight:800;color:#111;margin:0 0 6px;">Pedido anulado</h1>
    <p style="font-size:14px;color:#777;margin:0;">Pedido #${opts.orderNumber}</p>
  </td></tr>
  <tr><td style="padding-bottom:16px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f9f9f9;border-radius:10px;">
      <tr><td style="padding:16px 18px;">
        <div style="font-size:15px;color:#333;line-height:1.6;">${hola}lamentamos informarte que tu pedido en <strong>${opts.restaurantName}</strong> fue anulado. Total: <strong>$${opts.total.toLocaleString("es-CL")}</strong>.</div>
        ${reason ? `<div style="font-size:14px;color:#555;line-height:1.6;margin-top:10px;">Motivo: ${escapeHtml(reason)}</div>` : ""}
        ${opts.paidOnline ? `<div style="font-size:15px;color:#333;line-height:1.6;margin-top:10px;">Como pagaste en línea, el local gestionará la devolución de tu dinero. Si tienes dudas, responde este correo o contáctate con el local.</div>` : ""}
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="font-size:13px;color:#aaa;text-align:center;padding-bottom:4px;">
    Lamentamos las molestias. ¡Esperamos verte pronto!
  </td></tr>
  `, opts);
}

// ─── Email templates ──────────────────────────────────────────────────

export function resetPasswordEmailHtml(name: string, resetLink: string, restaurantName?: string): string {
  const firstName = name.split(" ")[0];
  return wrap(`
  <tr><td style="text-align:center;padding-bottom:8px;">
    <div style="display:inline-block;width:56px;height:56px;background:#fff8ee;border:2px solid #ead7b7;border-radius:50%;line-height:56px;font-size:26px;">🔑</div>
  </td></tr>
  <tr><td style="padding-bottom:6px;">
    <h1 style="font-family:Georgia,serif;font-size:24px;font-weight:400;color:#1a1a1a;margin:0;text-align:center;line-height:1.3;">
      Recuperar acceso
    </h1>
  </td></tr>
  ${restaurantName ? `
  <tr><td style="padding-bottom:16px;text-align:center;">
    <span style="display:inline-block;font-size:12px;font-weight:700;color:${GOLD};letter-spacing:0.06em;text-transform:uppercase;background:#fff8ee;border:1px solid #ead7b7;border-radius:20px;padding:4px 14px;">${restaurantName}</span>
  </td></tr>` : ""}
  <tr><td style="padding-bottom:20px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f9f6f0;border:1px solid #e8dcc4;border-radius:14px;">
      <tr><td style="padding:16px 20px;font-size:14px;color:#7a6547;line-height:1.7;">
        Hola <strong>${firstName}</strong>, recibimos una solicitud para restablecer la contraseña de tu cuenta${restaurantName ? ` en <strong>${restaurantName}</strong>` : ""}.<br/>
        Si no fuiste tú, puedes ignorar este mensaje — tu contraseña no cambiará.
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="padding-bottom:20px;">${btn(resetLink, "Restablecer mi contraseña")}</td></tr>
  <tr><td style="padding-bottom:4px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fdf8f0;border:1px solid #e8dcc4;border-radius:10px;">
      <tr><td style="padding:10px 16px;font-size:12px;color:#b8a888;line-height:1.6;">
        🔒 Este link es de un solo uso y expira en <strong>1 hora</strong>.<br/>
        Si tienes problemas para acceder, contáctanos en <a href="mailto:hola@quierocomer.com" style="color:${GOLD};text-decoration:none;">hola@quierocomer.com</a>
      </td></tr>
    </table>
  </td></tr>
  `);
}


export function planActivatedEmailHtml(
  firstName: string, restaurantName: string, planLabel: string,
  amountPaid: string, nextChargeDate: string, nextChargeAmount: string,
  panelLink: string, qrLink: string,
): string {
  const feature = (icon: string, text: string) =>
    `<tr><td style="padding:5px 0;">
      <table cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="vertical-align:top;padding-right:10px;padding-top:1px;font-size:16px;">${icon}</td>
        <td style="font-size:14px;color:#5a3e1b;line-height:1.5;">${text}</td>
      </tr></table>
    </td></tr>`;

  return wrap(`
  <tr><td style="padding-bottom:6px;">
    <h1 style="font-family:Georgia,serif;font-size:28px;font-weight:400;color:#1a1a1a;margin:0;text-align:center;line-height:1.2;">
      ¡Bienvenido al plan ${planLabel}, ${firstName}!
    </h1>
  </td></tr>
  <tr><td style="font-size:15px;color:#7a6547;line-height:1.7;padding-bottom:24px;text-align:center;">
    <strong>${restaurantName}</strong> ya está activo con todas las herramientas para destacar y atraer más clientes.
  </td></tr>

  <tr><td style="padding-bottom:20px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fffbf3;border:1px solid #ead7b7;border-radius:16px;">
      <tr><td style="padding:18px 20px;">
        <div style="font-size:11px;color:${GOLD};font-weight:800;letter-spacing:0.08em;text-transform:uppercase;margin-bottom:12px;">A partir de hoy puedes</div>
        <table width="100%" cellpadding="0" cellspacing="0" border="0">
          ${feature("🍽️", "Tener tu <strong>carta digital siempre actualizada</strong> — sin imprimir ni llamar a nadie.")}
          ${feature("📍", "Aparecer en el <strong>feed de QuieroComer</strong> para que nuevos clientes te descubran.")}
          ${feature("📊", "Ver <strong>estadísticas reales</strong> — qué platos miran más, cuántas visitas, de dónde vienen.")}
          ${feature("✏️", "Agregar fotos, precios, descripciones y categorías desde tu panel en segundos.")}
        </table>
      </td></tr>
    </table>
  </td></tr>

  <tr><td style="padding-bottom:10px;">${btn(panelLink, "Abrir mi panel")}</td></tr>
  <tr><td style="padding-bottom:24px;">${btn(qrLink, "Ver mi carta en vivo", false)}</td></tr>

  <tr><td style="padding-bottom:16px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f0e8;border-radius:12px;">
      <tr><td style="padding:12px 16px;">
        <div style="font-size:10px;color:#92400e;font-weight:700;text-transform:uppercase;letter-spacing:0.07em;margin-bottom:6px;">Detalle del cobro</div>
        <div style="font-size:13px;color:#5a3e1b;line-height:1.8;">
          Cobrado hoy: <strong>${amountPaid}</strong><br/>
          Plan activo hasta: <strong>${nextChargeDate}</strong><br/>
          Renovación mensual: <strong>${nextChargeAmount}</strong>
        </div>
      </td></tr>
    </table>
  </td></tr>

  <tr><td style="font-size:13px;color:#7a6547;line-height:1.6;text-align:center;padding-bottom:4px;">
  </td></tr>
  <tr><td style="font-size:12px;color:#b8a888;text-align:center;">Puedes cancelar o cambiar de plan cuando quieras desde tu panel.</td></tr>
  `);
}

export function adminNewActivationEmailHtml(
  restaurantName: string, planLabel: string,
  amountCharged: string, ownerEmail: string, slug: string,
): string {
  return wrap(`
  <tr><td style="padding-bottom:16px;">
    <h1 style="font-family:Georgia,serif;font-size:22px;font-weight:400;color:#1a1a1a;margin:0;text-align:center;">Nuevo cliente activo ${planLabel}</h1>
  </td></tr>
  <tr><td style="padding-bottom:16px;">${card(`
    ${field("Restaurante", restaurantName)}
    ${field("Plan", planLabel)}
    ${field("Cobrado", amountCharged)}
    ${field("Email dueño", ownerEmail)}
  `)}</td></tr>
  <tr><td style="text-align:center;font-size:13px;">
    <a href="${BASE_URL}/qr/${slug}" style="color:${GOLD};font-weight:700;text-decoration:none;">Ver carta</a>
    &nbsp;·&nbsp;
    <a href="${BASE_URL}/admin/funnel" style="color:${GOLD};font-weight:700;text-decoration:none;">Ver funnel</a>
  </td></tr>
  `);
}

export function cartaListaSimpleEmailHtml({
  ownerName,
  restaurantName,
  cartaUrl,
  openPixel,
  dishCount,
  categoryCount,
  logoUrl,
}: {
  ownerName: string;
  restaurantName: string;
  cartaUrl: string;
  openPixel: string;
  dishCount?: number;
  categoryCount?: number;
  logoUrl?: string | null;
}): string {
  const initials = restaurantName.split(" ").map(w => w[0] || "").join("").slice(0, 2).toUpperCase();
  const logoHtml = logoUrl
    ? `<img src="${logoUrl}" alt="" width="50" height="50" style="width:50px;height:50px;border-radius:14px;object-fit:cover;" />`
    : `<div style="width:50px;height:50px;border-radius:14px;background:#f5edd8;text-align:center;line-height:50px;font-family:Georgia,serif;font-size:18px;font-weight:700;color:${GOLD};">${initials}</div>`;
  const statsText = dishCount ? `${dishCount} platos${categoryCount ? ` · ${categoryCount} categorias` : ""}` : "";

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#fefefe;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;-webkit-text-size-adjust:100%;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fefefe;">
<tr><td align="center" style="padding:32px 16px;">
<table width="480" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;width:100%;">

  <tr><td align="center" style="padding-bottom:24px;">
    <a href="${BASE_URL}" style="text-decoration:none;"><table cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="vertical-align:middle;padding-right:6px;"><img src="${BASE_URL}/logo.png" alt="" width="22" height="22" style="width:22px;height:22px;display:block;" /></td>
      <td style="vertical-align:middle;"><span style="font-family:Georgia,serif;font-size:16px;color:${GOLD};">QuieroComer</span></td>
    </tr></table></a>
  </td></tr>

  <tr><td style="padding-bottom:8px;">
    <h1 style="font-family:Georgia,serif;font-size:28px;font-weight:400;color:#1a1a1a;margin:0;text-align:center;line-height:1.15;">
      ${ownerName}, tu carta esta lista
    </h1>
  </td></tr>

  <tr><td style="font-size:15px;color:#7a6547;line-height:1.6;padding-bottom:20px;text-align:center;">
    Transformamos tu carta en una <strong style="color:${GOLD};">carta QR inteligente</strong>. Puedes verla ahora mismo.
  </td></tr>

  <tr><td style="padding-bottom:20px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fffbf3;border:1px solid #ead7b7;border-radius:18px;">
      <tr><td style="padding:18px 20px;">
        <table width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
          <td style="vertical-align:middle;padding-right:14px;" width="50">${logoHtml}</td>
          <td style="vertical-align:middle;">
            <p style="font-family:Georgia,serif;font-size:18px;font-weight:400;color:#1a1a1a;margin:0;">${restaurantName}</p>
            ${statsText ? `<p style="font-size:12px;color:#b8a888;margin:4px 0 0;">${statsText}</p>` : ""}
          </td>
        </tr></table>
      </td></tr>
    </table>
  </td></tr>

  <tr><td style="padding-bottom:24px;">${btn(cartaUrl, "Ver mi carta →")}</td></tr>

  <tr><td style="padding-top:8px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="height:1px;background:#e8dcc4;"></td></tr></table>
  </td></tr>
  <tr><td align="center" style="padding:20px 0 0;">
    <p style="font-size:13px;color:#8a7550;margin:0 0 12px;">¿Tienes dudas? <a href="${BASE_URL}/#contacto" style="color:${GOLD};text-decoration:underline;font-weight:700;">Contactanos</a></p>
    <table cellpadding="0" cellspacing="0" border="0"><tr>
      <td><a href="${BASE_URL}" style="font-family:Georgia,serif;font-size:13px;color:${GOLD};text-decoration:none;">QuieroComer.cl</a></td>
      <td style="font-size:11px;color:#ccc;padding:0 6px;">&middot;</td>
      <td style="font-size:11px;color:#b8a888;">&copy; ${new Date().getFullYear()}</td>
      <td style="font-size:11px;color:#ccc;padding:0 6px;">&middot;</td>
      <td style="font-size:11px;color:#b8a888;">Hecho en Chile</td>
    </tr></table>
  </td></tr>

</table>
</td></tr></table>
<img src="${openPixel}" alt="" width="1" height="1" style="display:none" />
</body></html>`;
}

export function monthlyRenewalEmailHtml(
  firstName: string, restaurantName: string, planName: string,
  amount: string, nextChargeDate: string, panelLink: string, qrLink: string,
): string {
  return wrap(`
  <tr><td style="text-align:center;padding-bottom:10px;"><span style="font-size:32px;">☑️</span></td></tr>
  <tr><td style="padding-bottom:6px;">
    <h1 style="font-family:Georgia,serif;font-size:26px;font-weight:400;color:#1a1a1a;margin:0;text-align:center;line-height:1.2;">
      Todo sigue funcionando, ${firstName}.
    </h1>
  </td></tr>
  <tr><td style="font-size:15px;color:#7a6547;line-height:1.7;padding-bottom:24px;text-align:center;">
    Tu plan <strong>${planName}</strong> de <strong>${restaurantName}</strong> se renovó automáticamente. Tu carta digital sigue activa y visible para tus clientes.
  </td></tr>

  <tr><td style="padding-bottom:20px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f0e8;border-radius:12px;">
      <tr><td style="padding:14px 18px;">
        <div style="font-size:10px;color:#92400e;font-weight:700;text-transform:uppercase;letter-spacing:0.07em;margin-bottom:8px;">Detalle del cobro</div>
        <div style="font-size:13px;color:#5a3e1b;line-height:2;">
          Cobrado: <strong>${amount}</strong><br/>
          Plan activo hasta: <strong>${nextChargeDate}</strong>
        </div>
      </td></tr>
    </table>
  </td></tr>

  <tr><td style="padding-bottom:10px;">${btn(qrLink, "Ver mi carta en vivo")}</td></tr>
  <tr><td style="padding-bottom:20px;">${btn(panelLink, "Ir al panel", false)}</td></tr>

  <tr><td style="font-size:13px;color:#7a6547;line-height:1.6;text-align:center;padding-bottom:4px;">
  </td></tr>
  <tr><td style="font-size:12px;color:#b8a888;text-align:center;">Puedes cancelar o cambiar de plan cuando quieras desde tu panel.</td></tr>
  `);
}

export function renewalReminderEmailHtml(
  firstName: string, restaurantName: string, planName: string,
  amount: string, daysLeft: number, suscripcionLink: string,
): string {
  const dayLabel = daysLeft <= 1 ? "mañana" : `en ${daysLeft} días`;
  return wrap(`
  <tr><td style="padding-bottom:8px;">
    <h1 style="font-family:Georgia,serif;font-size:24px;font-weight:400;color:#1a1a1a;margin:0;text-align:center;">Tu plan vence ${dayLabel}</h1>
  </td></tr>
  <tr><td style="font-size:15px;color:#7a6547;line-height:1.6;padding-bottom:20px;text-align:center;">
    ${firstName}, el plan <strong>${planName}</strong> de <strong>${restaurantName}</strong> vence ${dayLabel}. Renuévalo para seguir disfrutando de todas las funciones.
  </td></tr>
  <tr><td style="padding-bottom:16px;">${card(`
    ${label("Detalle de renovación")}
    ${field("Plan", planName)}
    ${field("Monto mensual", amount)}
    ${field("Restaurante", restaurantName)}
  `, true)}</td></tr>
  <tr><td style="padding-bottom:8px;">${btn(suscripcionLink, "Renovar mi plan")}</td></tr>
  <tr><td style="font-size:12px;color:#b8a888;text-align:center;">Si no renuevas, tu carta seguirá activa en el plan Gratis.</td></tr>
  `);
}

export function trialEndingSoonEmailHtml(
  firstName: string, restaurantName: string,
  daysLeft: number, panelLink: string, suscripcionLink: string,
  slug?: string,
): string {
  const dayLabel = daysLeft === 1 ? "mañana" : `en ${daysLeft} días`;

  const featureRow = (icon: string, text: string) =>
    `<tr><td style="padding:6px 0;vertical-align:top;">
      <table cellpadding="0" cellspacing="0" border="0"><tr>
        <td width="26" style="font-size:15px;vertical-align:middle;">${icon}</td>
        <td style="font-size:14px;color:#8a7550;line-height:1.4;">${text}</td>
      </tr></table>
    </td></tr>`;

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#fefefe;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;-webkit-text-size-adjust:100%;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fefefe;">
<tr><td align="center" style="padding:32px 16px;">
<table width="480" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;width:100%;">

  <tr><td align="center" style="padding-bottom:24px;">
    <a href="${BASE_URL}" style="text-decoration:none;"><table cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="vertical-align:middle;padding-right:6px;"><img src="${BASE_URL}/logo.png" alt="" width="22" height="22" style="width:22px;height:22px;display:block;" /></td>
      <td style="vertical-align:middle;"><span style="font-family:Georgia,serif;font-size:16px;color:${GOLD};">QuieroComer</span></td>
    </tr></table></a>
  </td></tr>

  <tr><td style="padding-bottom:8px;">
    <h1 style="font-family:Georgia,serif;font-size:28px;font-weight:400;color:#1a1a1a;margin:0;text-align:center;line-height:1.15;">
      ${firstName}, tu regalo Premium termina ${dayLabel}
    </h1>
  </td></tr>

  <tr><td style="font-size:15px;color:#7a6547;line-height:1.6;padding-bottom:20px;text-align:center;">
    Los 7 días de Premium en <strong style="color:${GOLD};">${restaurantName}</strong> están por terminar. Tu carta <strong>seguirá activa</strong> en el plan Gratis, pero estas funciones dejarán de estar disponibles:
  </td></tr>

  <tr><td style="padding-bottom:20px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fffbf3;border:1px solid #ead7b7;border-radius:18px;">
      <tr><td style="padding:18px 20px;">
        <table cellpadding="0" cellspacing="0" border="0" width="100%">
          ${featureRow("📊", "Estadísticas de visitas y platos más vistos")}
          ${featureRow("🌙", "Modo oscuro y claro")}
          ${featureRow("🏷️", "Ofertas y promociones en la carta")}
          ${featureRow("⭐", "Destacar platos estrella")}
          ${featureRow("🌍", "Carta en inglés y portugués")}
          ${featureRow("🔔", "Botón llamar al garzón")}
          ${featureRow("🎂", "Captación de cumpleaños")}
        </table>
      </td></tr>
    </table>
  </td></tr>

  ${slug ? `<tr><td style="padding-bottom:12px;">${btn(`${BASE_URL}/qr/${slug}`, "Ver mi carta")}</td></tr>` : ""}

  <tr><td style="padding-bottom:24px;">${btn(suscripcionLink, "Ver planes", false)}</td></tr>

  <tr><td style="padding-top:8px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="height:1px;background:#e8dcc4;"></td></tr></table>
  </td></tr>
  <tr><td align="center" style="padding:20px 0 0;">
    <table cellpadding="0" cellspacing="0" border="0"><tr>
      <td><a href="${BASE_URL}" style="font-family:Georgia,serif;font-size:13px;color:${GOLD};text-decoration:none;">QuieroComer.cl</a></td>
      <td style="font-size:11px;color:#ccc;padding:0 6px;">&middot;</td>
      <td style="font-size:11px;color:#b8a888;">Hecho en Chile</td>
      <td style="font-size:11px;color:#ccc;padding:0 6px;">&middot;</td>
      <td style="font-size:11px;color:#b8a888;">&copy; ${new Date().getFullYear()}</td>
    </tr></table>
  </td></tr>

</table>
</td></tr></table>
</body></html>`;
}

export function qrNudgeEmailHtml({
  ownerName,
  restaurantName,
  slug,
  openPixel,
  clickTrackUrl,
}: {
  ownerName: string;
  restaurantName: string;
  slug: string;
  openPixel?: string;
  clickTrackUrl?: string;
}): string {
  const qrLink = `${BASE_URL}/qr/${slug}`;
  const qrGenerarLink = `${BASE_URL}/qr/generar/${slug}`;
  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(qrLink)}&color=1a1a1a&bgcolor=fffaf1&qzone=2`;
  const firstName = ownerName.split(" ")[0];

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#fbf6ec;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;-webkit-text-size-adjust:100%;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fbf6ec;">
<tr><td align="center" style="padding:40px 16px 32px;">
<table width="460" cellpadding="0" cellspacing="0" border="0" style="max-width:460px;width:100%;">

  <tr><td align="center" style="padding-bottom:28px;">
    <a href="${BASE_URL}" style="text-decoration:none;">
      <table cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="vertical-align:middle;padding-right:5px;"><img src="${BASE_URL}/logo.png" alt="" width="20" height="20" style="width:20px;height:20px;display:block;" /></td>
        <td style="vertical-align:middle;"><span style="font-family:Georgia,serif;font-size:15px;color:${GOLD};">QuieroComer</span></td>
      </tr></table>
    </a>
  </td></tr>

  <tr><td style="background:#fffaf1;border-radius:28px;border:1px solid #ead7b7;box-shadow:0 20px 60px rgba(70,45,10,0.09);overflow:hidden;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr><td style="background:${GOLD};padding:14px 28px;">
      <p style="font-size:12px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#fff;margin:0;text-align:center;">Tu carta ya recibe pedidos online</p>
    </td></tr>
    </table>
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr><td style="padding:32px 28px 28px;">
      <h1 style="font-family:Georgia,'Times New Roman',serif;font-size:28px;line-height:1.2;letter-spacing:-0.02em;margin:0 0 18px;color:#111;text-align:center;">
        Cada mesa sin QR es un pedido que no llegó
      </h1>
      <p style="font-size:15px;color:#5a3e1b;line-height:1.75;margin:0 0 14px;text-align:center;">
        ${firstName}, tu carta de <strong>${restaurantName}</strong> está publicada con fotos, sugiere platos y recibe pedidos directo a tu WhatsApp.
      </p>
      <p style="font-size:16px;font-weight:700;color:#111;line-height:1.6;margin:0 0 28px;text-align:center;">
        Pero sin el QR en tus mesas,<br/>nadie lo sabe. Y estás perdiendo ventas.
      </p>
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:24px;">
      <tr><td align="center">
        <table cellpadding="0" cellspacing="0" border="0" style="background:#fffaf1;border-radius:20px;border:1.5px solid #ead7b7;box-shadow:0 6px 20px rgba(70,45,10,0.10);">
        <tr><td style="padding:20px 20px 0;" align="center">
          <p style="font-size:11px;text-transform:uppercase;letter-spacing:0.1em;font-weight:800;color:${GOLD};margin:0 0 12px;">Tu código QR — listo para imprimir</p>
          <img src="${qrImageUrl}" alt="QR ${restaurantName}" width="160" height="160" style="width:160px;height:160px;display:block;border-radius:4px;" />
        </td></tr>
        <tr><td style="padding:12px 20px 18px;" align="center">
          <p style="font-family:Georgia,serif;font-size:15px;color:#111;margin:0 0 2px;">${restaurantName}</p>
          <p style="font-size:11px;color:#b8a888;margin:0;">${qrLink}</p>
        </td></tr>
        </table>
      </td></tr>
      </table>
      <table cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center" style="padding-bottom:10px;">
        <a href="${clickTrackUrl || qrGenerarLink}" style="display:inline-block;background:${GOLD};color:#fff;font-size:16px;font-weight:800;padding:17px 40px;border-radius:14px;text-decoration:none;box-shadow:0 10px 28px rgba(232,147,10,0.35);">
          Imprimir mi QR ahora →
        </a>
      </td></tr></table>
      <p style="font-size:13px;color:#b8a888;text-align:center;margin:14px 0 0;line-height:1.6;">
        Imprímelo, ponlo en tus mesas y empieza a recibir pedidos hoy.
      </p>
    </td></tr>
    </table>
  </td></tr>

  <tr><td align="center" style="padding-top:24px;">
    <p style="color:#b8a888;font-size:11px;margin:0;line-height:1.8;">
      <a href="${BASE_URL}" style="color:${GOLD};text-decoration:none;font-family:Georgia,serif;">QuieroComer.cl</a>
      &nbsp;·&nbsp; ¿Dudas? <a href="${BASE_URL}/#contacto" style="color:${GOLD};text-decoration:none;">Contáctanos</a>
      &nbsp;·&nbsp; Hecho en Chile
    </p>
  </td></tr>

</table>
</td></tr></table>
${openPixel ? `<img src="${openPixel}" alt="" width="1" height="1" style="display:none" />` : ""}
</body></html>`;
}

export function demoExpiredEmailHtml({
  ownerName,
  restaurantName,
  panelUrl,
  openPixel,
}: {
  ownerName: string;
  restaurantName: string;
  panelUrl: string;
  openPixel?: string;
}): string {
  const firstName = ownerName.split(" ")[0];

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#fbf6ec;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;-webkit-text-size-adjust:100%;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fbf6ec;">
<tr><td align="center" style="padding:32px 16px;">
<table width="480" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;width:100%;">

  <tr><td align="center" style="padding-bottom:24px;">
    <a href="${BASE_URL}" style="text-decoration:none;"><table cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="vertical-align:middle;padding-right:5px;"><img src="${BASE_URL}/logo.png" alt="" width="20" height="20" style="width:20px;height:20px;display:block;" /></td>
      <td style="vertical-align:middle;"><span style="font-family:Georgia,serif;font-size:15px;color:${GOLD};">QuieroComer</span></td>
    </tr></table></a>
  </td></tr>

  <tr><td style="background:#fffaf1;border-radius:28px;border:1px solid #ead7b7;box-shadow:0 20px 60px rgba(70,45,10,0.09);overflow:hidden;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr><td style="background:${GOLD};padding:14px 28px;">
      <p style="font-size:12px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#fff;margin:0;text-align:center;">Tu periodo de prueba ha finalizado</p>
    </td></tr>
    </table>
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr><td style="padding:32px 28px 12px;">
      <h1 style="font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.2;letter-spacing:-0.02em;margin:0 0 18px;color:#111;text-align:center;">
        ${firstName}, tu carta QR de ${restaurantName} fue pausada
      </h1>
      <p style="font-size:15px;color:#5a3e1b;line-height:1.75;margin:0 0 0;text-align:center;">
        Tus 14 dias de prueba terminaron. Tu carta ya no es visible para tus clientes.
      </p>
    </td></tr>
    </table>

    <!-- Separador -->
    <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr><td style="padding:0 28px;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="height:1px;background:#ead7b7;"></td></tr></table>
    </td></tr>
    </table>

    <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr><td style="padding:20px 28px 28px;">
      <p style="font-size:16px;font-weight:700;color:#111;line-height:1.5;margin:0 0 20px;text-align:center;">
        Si te gusto y deseas seguir usandola, puedes reactivarla con el Plan Premium en solo 2 pasos:
      </p>

      <!-- Price box -->
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:24px;">
      <tr><td>
        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f8eedc;border-radius:18px;border:1px solid #ead7b7;">
        <tr><td style="padding:18px 22px;text-align:center;">
          <p style="font-size:11px;text-transform:uppercase;letter-spacing:0.1em;font-weight:800;color:${GOLD};margin:0 0 6px;">Plan Premium</p>
          <p style="font-family:Georgia,serif;font-size:32px;font-weight:700;color:#111;margin:0;">$44.900<span style="font-size:14px;color:#b8a888;font-weight:400">/mes + IVA</span></p>
          <p style="font-size:13px;color:#5a3e1b;margin:8px 0 0;line-height:1.5;">Carta QR ilimitada + estadisticas + pedidos online + soporte prioritario</p>
        </td></tr>
        </table>
      </td></tr>
      </table>

      <table cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center">
        <a href="${panelUrl}" style="display:inline-block;background:${GOLD};color:#fff;font-size:16px;font-weight:800;padding:17px 40px;border-radius:14px;text-decoration:none;box-shadow:0 10px 28px rgba(232,147,10,0.35);">
          Reactivar mi carta ahora →
        </a>
      </td></tr></table>
    </td></tr>
    </table>
  </td></tr>

  <tr><td align="center" style="padding-top:24px;">
    <p style="color:#b8a888;font-size:11px;margin:0;line-height:1.8;">
      <a href="${BASE_URL}" style="color:${GOLD};text-decoration:none;font-family:Georgia,serif;">QuieroComer.com</a>
      &nbsp;&middot;&nbsp; Hecho en Chile
    </p>
  </td></tr>

</table>
</td></tr></table>
${openPixel ? `<img src="${openPixel}" alt="" width="1" height="1" style="display:none" />` : ""}
</body></html>`;
}

const TRANSFER_BLOCK = `
  <tr><td style="padding-bottom:8px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f0e8;border:1px solid #e8dcc4;border-radius:12px;">
      <tr><td style="padding:14px 18px;">
        <div style="font-size:10px;color:#92400e;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;margin-bottom:10px;">Realiza tu transferencia hoy</div>
        <div style="font-size:13px;color:#5a3e1b;line-height:2;">
          Banco: <strong>BCI</strong><br/>
          Tipo: <strong>Cuenta corriente</strong><br/>
          N°: <strong>69584989</strong><br/>
          Nombre: <strong>Evolucion Gastronomica Spa</strong><br/>
          RUT: <strong>78.123.543-1</strong><br/>
          Email: <strong>hola@quierocomer.cl</strong>
        </div>
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="font-size:12px;color:#b8a888;text-align:center;padding-top:4px;">Una vez recibida la transferencia activamos tu plan de inmediato.</td></tr>`;

/**
 * 2-day advance expiry warning (sent when currentPeriodEnd = today + 2 days).
 * paymentMethod: "transfer" → shows bank data so they can initiate the transfer early
 *                "online"   → shows CTA button to renew
 */
export function planExpiringSoonEmailHtml({
  restaurantName,
  planLabel,
  expiryDate,
  panelLink,
  paymentMethod,
}: {
  restaurantName: string;
  planLabel: string;
  expiryDate: string;
  panelLink: string;
  paymentMethod: "transfer" | "online";
}): string {
  const actionBlock = paymentMethod === "transfer"
    ? TRANSFER_BLOCK
    : `<tr><td style="padding-bottom:8px;">${btn(panelLink, "Renovar mi plan →")}</td></tr>`;

  return wrap(`
  <tr><td style="padding-bottom:8px;">
    <h1 style="font-family:Georgia,serif;font-size:26px;font-weight:400;color:#1a1a1a;margin:0;text-align:center;line-height:1.2;">
      Tu plan vence en 2 días
    </h1>
  </td></tr>
  <tr><td style="font-size:15px;color:#7a6547;line-height:1.7;padding-bottom:24px;text-align:center;">
    El plan ${planLabel} de <strong>${restaurantName}</strong> vence el ${expiryDate}. Renueva antes para seguir sin interrupciones.
  </td></tr>
  ${actionBlock}
  `);
}

/**
 * Same-day expiry email (sent when currentPeriodEnd = today).
 * paymentMethod: "transfer" → shows bank data only
 *                "online"   → shows auto-login CTA button
 */
export function planExpiryTodayEmailHtml({
  restaurantName,
  planLabel,
  expiryDate,
  panelLink,
  paymentMethod,
}: {
  restaurantName: string;
  planLabel: string;
  expiryDate: string;
  panelLink: string;
  paymentMethod: "transfer" | "online";
}): string {
  const actionBlock = paymentMethod === "transfer"
    ? TRANSFER_BLOCK
    : `<tr><td style="padding-bottom:8px;">${btn(panelLink, "Renovar mi plan →")}</td></tr>`;

  return wrap(`
  <tr><td style="padding-bottom:8px;">
    <h1 style="font-family:Georgia,serif;font-size:26px;font-weight:400;color:#1a1a1a;margin:0;text-align:center;line-height:1.2;">
      Tu plan vence hoy, ${expiryDate}
    </h1>
  </td></tr>
  <tr><td style="font-size:15px;color:#7a6547;line-height:1.7;padding-bottom:24px;text-align:center;">
    El plan ${planLabel} de <strong>${restaurantName}</strong> vence hoy. Renueva antes de la medianoche para seguir sin interrupciones.
  </td></tr>
  ${actionBlock}
  `);
}

/**
 * Grace period expiry warning email (sent on grace day +2: "se desactiva mañana").
 * paymentMethod: "transfer" → shows bank data only (no CTA button)
 *                "online"   → shows CTA button only (no bank data)
 */
export function graceExpiryWarningEmailHtml({
  restaurantName,
  planLabel,
  expiryDate,
  panelLink,
  paymentMethod,
}: {
  restaurantName: string;
  planLabel: string;
  /** Formatted date string, e.g. "16 de julio" */
  expiryDate: string;
  panelLink: string;
  paymentMethod: "transfer" | "online";
}): string {
  const actionBlock = paymentMethod === "transfer"
    ? TRANSFER_BLOCK
    : `<tr><td style="padding-bottom:8px;">${btn(panelLink, "Renovar mi plan →")}</td></tr>`;

  return wrap(`
  <tr><td style="padding-bottom:8px;">
    <h1 style="font-family:Georgia,serif;font-size:26px;font-weight:400;color:#1a1a1a;margin:0;text-align:center;line-height:1.2;">
      Tu carta QR se desactiva mañana
    </h1>
  </td></tr>
  <tr><td style="font-size:15px;color:#7a6547;line-height:1.7;padding-bottom:24px;text-align:center;">
    El plan ${planLabel} de <strong>${restaurantName}</strong> vence hoy, ${expiryDate}. Renueva antes de la medianoche para no perder nada.
  </td></tr>

  ${actionBlock}
  `);
}

export function newPrivateReviewEmailHtml({
  ownerName,
  restaurantName,
  rating,
  comment,
  authorName,
  panelLink,
}: {
  ownerName: string;
  restaurantName: string;
  rating: number;
  comment?: string | null;
  authorName?: string | null;
  panelLink: string;
}): string {
  const firstName = ownerName.split(" ")[0];
  const stars = "⭐".repeat(rating);
  return wrap(`
  <tr><td style="text-align:center;padding-bottom:16px;">
    <div style="display:inline-block;width:56px;height:56px;background:#fff8ee;border:2px solid #ead7b7;border-radius:50%;line-height:56px;font-size:26px;">⭐</div>
  </td></tr>
  <tr><td style="padding-bottom:6px;">
    <h1 style="font-family:Georgia,serif;font-size:24px;font-weight:400;color:#1a1a1a;margin:0;text-align:center;line-height:1.3;">
      Nueva valoración en ${restaurantName}
    </h1>
  </td></tr>
  <tr><td style="font-size:15px;color:#7a6547;line-height:1.6;padding-bottom:20px;text-align:center;">
    Hola ${firstName}, un cliente dejó su opinión sobre tu local.
  </td></tr>
  <tr><td style="padding-bottom:20px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fffbf3;border:1px solid #ead7b7;border-radius:14px;">
      <tr><td style="padding:18px 20px;">
        <div style="font-size:22px;margin-bottom:10px;">${stars}</div>
        <div style="font-size:13px;color:#92400e;font-weight:700;text-transform:uppercase;letter-spacing:0.07em;margin-bottom:4px;">Nota: ${rating}/5</div>
        ${authorName ? `<div style="font-size:12px;color:#b8a888;margin-bottom:12px;">De: ${authorName}</div>` : `<div style="font-size:12px;color:#b8a888;margin-bottom:12px;">Anónimo</div>`}
        ${comment ? `<div style="font-size:15px;color:#1a1a1a;line-height:1.6;border-left:3px solid ${GOLD};padding-left:12px;font-style:italic;">"${comment}"</div>` : `<div style="font-size:14px;color:#b8a888;font-style:italic;">Sin comentario.</div>`}
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="padding-bottom:4px;">${btn(panelLink, "Ver todas las valoraciones")}</td></tr>
  `);
}

export function trialExpiredEmailHtml(
  firstName: string, restaurantName: string, suscripcionLink: string, cartaUrl?: string,
): string {
  const planRow = (name: string, price: string, color: string, features: string, isLast = false) => `
  <table cellpadding="0" cellspacing="0" border="0" width="100%" style="${!isLast ? "padding-bottom:13px;border-bottom:1px solid rgba(193,151,82,0.22);margin-bottom:13px;" : ""}">
  <tr>
    <td style="vertical-align:top;padding-right:12px;">
      <p style="font-size:15px;margin:0 0 4px;font-weight:800;color:${color}">${name}</p>
      <p style="margin:0;color:#836a47;font-size:13px;line-height:1.45">${features}</p>
    </td>
    <td style="vertical-align:top;text-align:right;white-space:nowrap;">
      <p style="font-size:15px;font-weight:800;color:#8a7550;margin:0">${price}</p>
      <p style="font-size:11px;color:#b8a888;margin:2px 0 0">/mes</p>
    </td>
  </tr>
  </table>`;

  const featureRow = (icon: string, text: string) =>
    `<tr><td style="padding:4px 0;vertical-align:top;">
      <table cellpadding="0" cellspacing="0" border="0"><tr>
        <td width="26" style="font-size:15px;vertical-align:middle;opacity:0.4;">${icon}</td>
        <td style="font-size:14px;color:#b8a888;line-height:1.4;text-decoration:line-through;">${text}</td>
      </tr></table>
    </td></tr>`;

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#fefefe;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;-webkit-text-size-adjust:100%;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fefefe;">
<tr><td align="center" style="padding:32px 16px;">
<table width="480" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;width:100%;">

  <tr><td align="center" style="padding-bottom:24px;">
    <a href="${BASE_URL}" style="text-decoration:none;"><table cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="vertical-align:middle;padding-right:6px;"><img src="${BASE_URL}/logo.png" alt="" width="22" height="22" style="width:22px;height:22px;display:block;" /></td>
      <td style="vertical-align:middle;"><span style="font-family:Georgia,serif;font-size:16px;color:${GOLD};">QuieroComer</span></td>
    </tr></table></a>
  </td></tr>

  <tr><td style="padding-bottom:8px;">
    <h1 style="font-family:Georgia,serif;font-size:28px;font-weight:400;color:#1a1a1a;margin:0;text-align:center;line-height:1.15;">
      ${firstName}, tu regalo Premium terminó
    </h1>
  </td></tr>

  <tr><td style="font-size:15px;color:#7a6547;line-height:1.6;padding-bottom:20px;text-align:center;">
    Los 7 días de Premium en <strong style="color:${GOLD};">${restaurantName}</strong> terminaron. Tu carta <strong>sigue activa</strong> en el plan Gratis, pero estas funciones ya no están disponibles:
  </td></tr>

  <tr><td style="padding-bottom:20px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fffbf3;border:1px solid #ead7b7;border-radius:18px;">
      <tr><td style="padding:18px 20px;">
        <table cellpadding="0" cellspacing="0" border="0" width="100%">
          ${featureRow("📊", "Estadísticas de visitas y platos")}
          ${featureRow("🌙", "Modo oscuro y claro")}
          ${featureRow("🏷️", "Ofertas y promociones")}
          ${featureRow("⭐", "Destacar platos estrella")}
          ${featureRow("🌍", "Traducciones automáticas")}
          ${featureRow("🔔", "Botón llamar garzón")}
          ${featureRow("🎂", "Captación de cumpleaños")}
        </table>
      </td></tr>
    </table>
  </td></tr>

  <tr><td style="font-size:15px;color:#8a7550;line-height:1.5;padding-bottom:20px;text-align:center;">
    Si quieres recuperar estas funciones, elige un plan desde tu panel:
  </td></tr>

  <tr><td style="padding-bottom:${cartaUrl ? "12" : "24"}px;">${btn(suscripcionLink, "Ver planes")}</td></tr>
  ${cartaUrl ? `<tr><td style="padding-bottom:24px;">${btn(cartaUrl, "Ver mi carta →", false)}</td></tr>` : ""}

  <tr><td style="padding-top:8px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="height:1px;background:#e8dcc4;"></td></tr></table>
  </td></tr>
  <tr><td align="center" style="padding:20px 0 0;">
    <table cellpadding="0" cellspacing="0" border="0"><tr>
      <td><a href="${BASE_URL}" style="font-family:Georgia,serif;font-size:13px;color:${GOLD};text-decoration:none;">QuieroComer.cl</a></td>
      <td style="font-size:11px;color:#ccc;padding:0 6px;">&middot;</td>
      <td style="font-size:11px;color:#b8a888;">Hecho en Chile</td>
      <td style="font-size:11px;color:#ccc;padding:0 6px;">&middot;</td>
      <td style="font-size:11px;color:#b8a888;">&copy; ${new Date().getFullYear()}</td>
    </tr></table>
  </td></tr>

</table>
</td></tr></table>
</body></html>`;
}

// ─── Factura email template ────────────────────────────────────────────────

export function facturaEmailHtml({
  restaurantName,
  periodo,
  amountNet,
  amountGross,
}: {
  restaurantName: string;
  periodo: string;
  amountNet: number;
  amountGross: number;
}): string {
  const [year, month] = periodo.split("-");
  const MONTHS = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
  const mesLabel = MONTHS[parseInt(month, 10) - 1] ?? month;
  const periodoLabel = `${mesLabel} ${year}`;
  const fmt = (n: number) => `$${n.toLocaleString("es-CL")}`;

  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#fefefe;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;-webkit-text-size-adjust:100%;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fefefe;">
<tr><td align="center" style="padding:32px 16px;">
<table width="480" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;width:100%;">

  <tr><td align="center" style="padding-bottom:24px;">
    <a href="https://quierocomer.com" style="text-decoration:none;"><table cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="vertical-align:middle;padding-right:6px;"><img src="https://quierocomer.com/logo.png" alt="" width="22" height="22" style="width:22px;height:22px;display:block;" /></td>
      <td style="vertical-align:middle;"><span style="font-family:Georgia,serif;font-size:16px;color:#e8930a;">QuieroComer</span></td>
    </tr></table></a>
  </td></tr>

  <tr><td style="padding-bottom:20px;">
    <h1 style="font-family:Georgia,serif;font-size:24px;font-weight:400;color:#1a1a1a;margin:0 0 8px;text-align:center;">Tu factura está lista</h1>
    <p style="font-size:15px;color:#7a6547;text-align:center;margin:0;">
      Adjuntamos la factura de <strong>${periodoLabel}</strong> correspondiente a tu suscripción en <strong style="color:#e8930a;">${restaurantName}</strong>.
    </p>
  </td></tr>

  <tr><td style="padding-bottom:20px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fffbf3;border:1px solid #e8dcc4;border-radius:14px;">
      <tr><td style="padding:18px 20px;">
        <table width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td style="font-size:13px;color:#7a6547;padding-bottom:10px;">Período</td>
            <td style="font-size:13px;color:#1a1a1a;font-weight:600;text-align:right;padding-bottom:10px;">${periodoLabel}</td>
          </tr>
          <tr>
            <td style="font-size:13px;color:#7a6547;padding-bottom:10px;">Neto</td>
            <td style="font-size:13px;color:#1a1a1a;text-align:right;padding-bottom:10px;">${fmt(amountNet)}</td>
          </tr>
          <tr>
            <td style="font-size:13px;color:#7a6547;padding-bottom:10px;">IVA (19%)</td>
            <td style="font-size:13px;color:#1a1a1a;text-align:right;padding-bottom:10px;">${fmt(amountGross - amountNet)}</td>
          </tr>
          <tr>
            <td style="border-top:1px solid #e8dcc4;padding-top:10px;font-size:14px;color:#1a1a1a;font-weight:700;">Total</td>
            <td style="border-top:1px solid #e8dcc4;padding-top:10px;font-size:14px;color:#e8930a;font-weight:700;text-align:right;">${fmt(amountGross)}</td>
          </tr>
        </table>
      </td></tr>
    </table>
  </td></tr>

  <tr><td style="font-size:13px;color:#b8a888;text-align:center;padding-bottom:24px;">
    El documento está adjunto a este correo en formato PDF.
  </td></tr>

  <tr><td style="padding-top:8px;">
    <table width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="height:1px;background:#e8dcc4;"></td></tr></table>
  </td></tr>
  <tr><td align="center" style="padding:16px 0 0;">
    <a href="https://quierocomer.com" style="font-size:12px;color:#e8930a;text-decoration:none;">quierocomer.com</a>
    <br/><span style="font-size:10px;color:#ccc;">&copy; ${new Date().getFullYear()}</span>
  </td></tr>

</table>
</td></tr></table>
</body></html>`;
}

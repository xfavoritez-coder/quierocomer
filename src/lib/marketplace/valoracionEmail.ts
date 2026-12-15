// Correo «¿Cómo salió tu pedido?» de QuieroComer (valoración propia, ver valoraciones.ts).
// Se manda 1 h después de entregado, solo a pedidos que vinieron desde QuieroComer. Cada estrella es un link
// que guarda la nota al tocarla; en la página se puede agregar un comentario.
import { esLocalDemo } from "@/lib/cuentaDemo";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export async function enviarCorreoValoracion(a: { to: string; nombre: string | null; local: string; logo: string | null; link: string; restaurantId: string }): Promise<boolean> {
  if (await esLocalDemo(a.restaurantId)) return false;
  const nombre = (a.nombre || "").trim().split(/\s+/)[0] || "";
  const subject = `${nombre ? nombre + ", ¿" : "¿"}cómo salió tu pedido en ${a.local}?`;
  const etiquetas = ["Muy mal", "Mal", "Más o menos", "Bien", "¡Excelente!"];
  const estrellas = [5, 4, 3, 2, 1].map((n) => `<tr><td align="center" style="padding:4px 0;">
      <a href="${esc(a.link)}?e=${n}" style="display:block;max-width:300px;margin:0 auto;padding:11px 14px;border-radius:12px;border:1px solid #F7DD9A;background:#FFFCF3;text-decoration:none;color:#57534E;">
        <span style="font-size:22px;letter-spacing:3px;color:#FEAC01;">${"★".repeat(n)}<span style="color:#E7E5E4;">${"★".repeat(5 - n)}</span></span>
        <span style="display:block;font-size:12px;color:#78716C;margin-top:2px;font-weight:600;">${etiquetas[n - 1]}</span>
      </a></td></tr>`).join("");
  const logo = a.logo ? `<img src="${esc(a.logo)}" alt="" width="56" height="56" style="width:56px;height:56px;border-radius:50%;object-fit:cover;border:1px solid #E7E5E4;display:block;margin:0 auto 10px;" />` : "";
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#FAFAF9;font-family:Inter,'Segoe UI',system-ui,-apple-system,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FAFAF9;"><tr><td align="center" style="padding:28px 16px;">
<table width="460" cellpadding="0" cellspacing="0" border="0" style="max-width:460px;width:100%;">
  <tr><td align="center" style="padding:0 0 16px;"><img src="https://quierocomer.com/logo.png" alt="QuieroComer" height="34" style="height:34px;display:inline-block;" /></td></tr>
  <tr><td style="background:#fff;border:1px solid #E7E5E4;border-radius:18px;padding:28px 24px;text-align:center;">
    ${logo}
    <h1 style="font-size:20px;font-weight:800;color:#57534E;margin:0 0 6px;">${nombre ? esc(nombre) + ", ¿" : "¿"}cómo salió tu pedido?</h1>
    <p style="font-size:14px;color:#78716C;line-height:1.55;margin:0 0 20px;">Pediste en <strong style="color:#57534E;">${esc(a.local)}</strong> por QuieroComer. Toca las estrellas: tu opinión arma la nota de cada local y ayuda a otros a elegir.</p>
    <table cellpadding="0" cellspacing="0" border="0" width="100%">${estrellas}</table>
    <p style="font-size:11.5px;color:#A8A29E;margin:14px 0 0;">Al tocar una opción se guarda tu nota. Después puedes dejar un comentario.</p>
  </td></tr>
  <tr><td align="center" style="padding:14px 0 0;font-size:11px;color:#A8A29E;">QuieroComer · pide directo al local, sin intermediarios</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${subject}\n\nCuéntanos cómo fue tu pedido en ${a.local}:\n${a.link}`;
  const key = process.env.RESEND_API_KEY;
  if (!key) { console.log(`[valoracion email dev] to=${a.to} link=${a.link}`); return true; }
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ from: "QuieroComer <hola@quierocomer.cl>", to: a.to, subject, html, text }),
      signal: AbortSignal.timeout(10000),
    });
    if (!r.ok) { console.error("[valoracion email] Resend:", await r.json().catch(() => ({}))); return false; }
    return true;
  } catch (e) { console.error("[valoracion email]", e); return false; }
}

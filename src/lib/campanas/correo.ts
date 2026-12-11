// Correo de una campaña: texto del dueño con variables ({nombre}, {plato_favorito}, {cupon}, {dias_sin_pedir}, {local}),
// cupón opcional y botón para pedir. Diseño simple, con el color y el logo de la tienda.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type Vars = { nombre?: string | null; plato?: string | null; dias?: number | null; cupon?: string | null; local: string };

export const primerNombre = (n?: string | null) => {
  const s = (n || "").trim();
  if (!s || /@/.test(s) || /^\+?\d/.test(s) || s === "Sin nombre") return "";
  const p = s.split(/\s+/)[0];
  return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
};

/** Reemplaza las variables. Sin nombre: «{nombre}, …» queda «Hola, …». */
export function personalizar(txt: string, v: Vars): string {
  const nom = primerNombre(v.nombre);
  return txt
    .replace(/\{nombre\}/g, nom || "Hola")
    .replace(/\{plato_favorito\}/g, v.plato || "tu plato favorito")
    .replace(/\{dias_sin_pedir\}/g, v.dias != null ? String(v.dias) : "varios")
    .replace(/\{cupon\}/g, v.cupon || "")
    .replace(/\{local\}/g, v.local);
}

/** Cupón del correo. `regalo` (texto) = regalo de cumpleaños que no es un %; `cumple` = el título dice «regalo de cumpleaños». */
export type CuponCorreo = { codigo: string; pct: number; vence: Date; regalo?: string | null; cumple?: boolean };
const tituloCupon = (c: CuponCorreo) => c.regalo ? `Tu regalo de cumpleaños: ${c.regalo}` : c.cumple ? `Tu regalo de cumpleaños: ${c.pct}% de descuento` : `Tu cupón de ${c.pct}% de descuento`;

/** Cuerpo por defecto del correo de cumpleaños y el que se usa cuando el local eligió «Solo el saludo» (sin regalo). */
export const CUERPO_CUMPLE = "En {local} queremos celebrarte. Te dejamos un regalo para que lo disfrutes esta semana.";
export const CUERPO_CUMPLE_SALUDO = "En {local} queremos celebrarte y desearte un día increíble. ¡Que lo pases muy bien!";

export const fechaLarga = (d: Date) => d.toLocaleDateString("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" });

export function correoHtml(a: {
  local: string; logoUrl: string | null; accent: string; asunto: string; cuerpo: string;
  cupon: CuponCorreo | null; ctaUrl: string; ctaTexto?: string; bajaUrl: string; pixelUrl?: string | null;
}): string {
  const color = /^#[0-9a-f]{6}$/i.test(a.accent) ? a.accent : "#E4572E";
  const parrafos = a.cuerpo.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#333">${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  const logo = a.logoUrl
    ? `<img src="${esc(a.logoUrl)}" alt="${esc(a.local)}" height="44" style="height:44px;max-width:180px;object-fit:contain;display:inline-block;border-radius:8px;background:#fff">`
    : `<span style="font-size:20px;font-weight:800;color:#fff">${esc(a.local)}</span>`;
  const cupon = a.cupon ? `
    <div style="border:2px dashed ${color};border-radius:12px;text-align:center;padding:14px;margin:6px 0 18px">
      <div style="font-size:13px;color:#666;margin-bottom:4px">${esc(tituloCupon(a.cupon))}</div>
      <div style="font-family:'Courier New',monospace;font-size:20px;font-weight:700;letter-spacing:1px;white-space:nowrap;color:${color}">${esc(a.cupon.codigo)}</div>
      <div style="font-size:12px;color:#888;margin-top:4px">Válido hasta el ${fechaLarga(a.cupon.vence)} · un solo uso en la tienda online</div>
    </div>` : "";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(a.asunto)}</title></head>
<body style="margin:0;padding:0;background:#F3F1EC;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F1EC;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:${color};padding:18px;text-align:center">${logo}</td></tr>
<tr><td style="padding:26px 26px 8px">
<h1 style="margin:0 0 14px;font-size:21px;line-height:1.3;color:#111">${esc(a.asunto)}</h1>
${parrafos}${cupon}
<a href="${esc(a.ctaUrl)}" style="display:block;text-align:center;background:${color};color:#fff;text-decoration:none;font-weight:700;font-size:16px;padding:14px;border-radius:12px">${esc(a.ctaTexto || "Pedir ahora")}</a>
</td></tr>
<tr><td style="padding:18px 26px 22px;text-align:center;font-size:11.5px;color:#999;line-height:1.5">
Recibes este correo porque eres cliente de ${esc(a.local)}.<br><a href="${esc(a.bajaUrl)}" style="color:#999">No quiero recibir más correos de ${esc(a.local)}</a>
</td></tr></table></td></tr></table>${a.pixelUrl ? `<img src="${esc(a.pixelUrl)}" width="1" height="1" style="display:none" alt="">` : ""}
</body></html>`;
}

export function correoTexto(a: { cuerpo: string; cupon: CuponCorreo | null; ctaUrl: string; bajaUrl: string; local: string }): string {
  return [
    a.cuerpo,
    a.cupon ? `\n${tituloCupon(a.cupon)}: ${a.cupon.codigo} (válido hasta el ${fechaLarga(a.cupon.vence)}).` : "",
    `\nPide aquí: ${a.ctaUrl}`,
    `\n—\nNo quieres recibir más correos de ${a.local}: ${a.bajaUrl}`,
  ].join("\n");
}

/** Código de cupón personalizado: NOMBRE-XXXX (letras sin tildes, máx. 10) o REGALO-XXXX. */
export function codigoCupon(nombre?: string | null): string {
  const base = primerNombre(nombre).normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 10);
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const r = Array.from(crypto.getRandomValues(new Uint8Array(5)), (x) => abc[x % abc.length]).join("");
  return `${base.length >= 2 ? base : "REGALO"}-${r}`;
}

/** ¿Tiene forma de cupón de campaña? (NOMBRE-XXXXX). Solo se busca en la base si no es un cupón del local. */
export const pareceCuponCampana = (code: string) => /^[A-Z]{2,10}-[A-Z2-9]{5}$/.test(code.toUpperCase().trim());

// Correo del local a un cliente desde su valoración (dueño, dic 2026): descuento, agradecimiento, disculpa o libre.
// Plantillas escritas por nosotros, que cambian según haya o no descuento y según la nota; el local puede sumar un
// mensaje suyo (va firmado con el nombre del local) o escribir el correo completo. Usa el diseño de la recuperación.
import { wrapRecoveryEmail, ctaButton, firstName, esc } from "./recovery/shared";

export type TipoCorreo = "descuento" | "gracias" | "disculpa" | "libre";

export type ArgsCorreo = {
  tipo: TipoCorreo; storeName: string; branchName?: string | null; logoUrl?: string | null; accent: string; storeUrl: string | null;
  customerName?: string | null; nota?: number | null; comentario?: string | null; pedidoNumero?: number | null;
  pct?: number | null; codigo?: string | null; vence?: string | null;
  mensaje?: string | null; asunto?: string | null; cuerpo?: string | null; unsubscribeUrl?: string | null;
  /** Solo «Escribirlo yo»: botón propio al final del correo (texto + link). Sin los dos, no lleva botón. */
  botonTexto?: string | null; botonUrl?: string | null;
};

/**
 * Botón de cada correo (dueño, dic 2026: antes todos decían «Ver la carta», hasta la disculpa).
 * - Con cupón: «Usar mi descuento».
 * - Agradecimiento sin cupón: «Pedir de nuevo».
 * - Disculpa sin cupón: sin botón (el correo invita a responder, no a comprar).
 * - Escribirlo yo: solo el botón que el local escribió, si lo puso.
 */
function boton(a: ArgsCorreo): { texto: string; url: string } | null {
  if (a.tipo === "libre") {
    const t = (a.botonTexto || "").trim(), u = (a.botonUrl || "").trim();
    return t && u ? { texto: t, url: u } : null;
  }
  if (!a.storeUrl) return null;
  if (a.pct && a.codigo) return { texto: "Usar mi descuento", url: a.storeUrl };
  if (a.tipo === "gracias") return { texto: "Pedir de nuevo", url: a.storeUrl };
  return null;
}

const parrafos = (t: string) => t.trim().split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#44403C;">${esc(p).replace(/\n/g, "<br/>")}</p>`).join("");

function bloqueCupon(a: ArgsCorreo): string {
  if (!a.pct || !a.codigo) return "";
  return `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 4px;"><tr><td align="center" style="background:#FFF8E6;border:2px dashed ${a.accent};border-radius:14px;padding:20px 16px;">
    <div style="font-size:13px;color:#78716C;letter-spacing:.04em;text-transform:uppercase;font-weight:700;">Tu descuento</div>
    <div style="font-size:38px;font-weight:900;color:#292524;margin:4px 0 2px;">${a.pct}% OFF</div>
    <div style="font-size:13px;color:#78716C;">en tu próximo pedido${a.branchName ? ` en ${esc(a.branchName)}` : ""}</div>
    <div style="display:inline-block;margin-top:14px;background:#fff;border-radius:10px;padding:10px 18px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:20px;font-weight:800;letter-spacing:.08em;color:#292524;border:1px solid #F0E3C0;">${esc(a.codigo)}</div>
    <div style="font-size:12px;color:#A8A29E;margin-top:10px;">Ingresa el código al pagar en nuestra tienda online.${a.vence ? ` Válido hasta el ${esc(a.vence)}.` : ""} Un solo uso.</div>
  </td></tr></table>`;
}

function bloqueMensaje(a: ArgsCorreo): string {
  const m = (a.mensaje || "").trim();
  if (!m) return "";
  return `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 0;"><tr><td style="border-left:3px solid ${a.accent};padding:4px 0 4px 14px;">
    ${parrafos(m)}<p style="margin:0;font-size:13px;color:#A8A29E;">— El equipo de ${esc(a.storeName)}</p>
  </td></tr></table>`;
}

/** Textos de cada plantilla. */
function textos(a: ArgsCorreo): { asunto: string; titulo: string; cuerpo: string } {
  const n = firstName(a.customerName);
  const hola = n ? `Hola ${n},` : "Hola,";
  const ped = a.pedidoNumero ? ` #${a.pedidoNumero}` : "";
  const baja = a.nota != null && a.nota <= 3;
  const local = a.storeName;
  switch (a.tipo) {
    case "descuento":
      return baja ? {
        asunto: `${n ? `${n}, q` : "Q"}ueremos compensarte: ${a.pct}% en tu próximo pedido`,
        titulo: "Queremos que tu próxima experiencia sea mejor",
        cuerpo: `${hola}\n\nLeímos lo que nos contaste de tu pedido${ped} y lamentamos que no haya sido lo que esperabas. Lo estamos revisando con el equipo para que no se repita.\n\nNos encantaría darte otra oportunidad, así que te dejamos un descuento para tu próximo pedido.`,
      } : {
        asunto: `${n ? `${n}, t` : "T"}e dejamos un ${a.pct}% de regalo 🎁`,
        titulo: "Un regalo para tu próximo pedido",
        cuerpo: `${hola}\n\nGracias por pedir en ${local}. Clientes como tú son los que nos hacen seguir mejorando, así que te preparamos un descuento para la próxima vez que se te antoje.`,
      };
    case "gracias":
      return {
        asunto: `¡Gracias por tu comentario${n ? `, ${n}` : ""}! 💛`,
        titulo: "¡Gracias por tomarte el tiempo!",
        cuerpo: `${hola}\n\nLeímos tu valoración de tu pedido${ped} y nos alegró el día. Que te haya gustado es justo lo que buscamos cada vez que preparamos un pedido.\n\nGracias por elegirnos y por contárnoslo.${a.pct ? " Como agradecimiento, te dejamos un descuento para tu próxima visita." : " ¡Te esperamos pronto!"}`,
      };
    case "disculpa":
      return {
        asunto: `${n ? `${n}, t` : "T"}e debemos una disculpa`,
        titulo: "Te pedimos disculpas",
        cuerpo: `${hola}\n\nLeímos lo que nos contaste de tu pedido${ped} y queremos pedirte disculpas. No es la experiencia que queremos darte y nos importa que nos lo hayas dicho.\n\nYa lo estamos revisando con el equipo para corregirlo. Si quieres contarnos algo más, puedes responder este correo: lo leemos nosotros.\n\nGracias por la paciencia y por darnos la oportunidad de mejorar.`,
      };
    case "libre":
    default:
      return { asunto: (a.asunto || `Un mensaje de ${local}`).trim(), titulo: "", cuerpo: (a.cuerpo || "").trim() };
  }
}

export function armarCorreo(a: ArgsCorreo): { subject: string; html: string; text: string } {
  const t = textos(a);
  const titulo = t.titulo ? `<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#292524;font-weight:800;">${esc(t.titulo)}</h1>` : "";
  const cita = a.tipo === "gracias" && a.comentario ? `<p style="margin:0 0 16px;padding:12px 14px;background:#FAF8F4;border-radius:10px;font-size:14px;font-style:italic;color:#57534E;">«${esc(a.comentario.slice(0, 280))}»</p>` : "";
  const bt = boton(a);
  const cta = bt ? ctaButton(bt.texto, bt.url, a.accent) : "";
  const firma = a.tipo === "libre" ? `<p style="margin:16px 0 0;font-size:14px;color:#78716C;">— ${esc(a.storeName)}</p>` : `<p style="margin:16px 0 0;font-size:14px;color:#78716C;">Un abrazo,<br/><b style="color:#44403C;">El equipo de ${esc(a.storeName)}</b></p>`;
  const body = `${titulo}${parrafos(t.cuerpo)}${cita}${bloqueCupon(a)}${a.tipo === "libre" ? "" : bloqueMensaje(a)}${cta}${firma}`;
  const html = wrapRecoveryEmail({ storeName: a.storeName, logoUrl: a.logoUrl, accent: a.accent, bodyHtml: body, storeUrl: a.storeUrl, unsubscribeUrl: a.unsubscribeUrl });
  const text = [t.titulo, t.cuerpo, a.pct && a.codigo ? `Tu descuento: ${a.pct}% con el código ${a.codigo}${a.vence ? ` (válido hasta el ${a.vence})` : ""}.` : "", a.tipo !== "libre" ? (a.mensaje || "") : "", bt ? `${bt.texto}: ${bt.url}` : "", `— ${a.storeName}`].filter(Boolean).join("\n\n");
  return { subject: t.asunto, html, text };
}

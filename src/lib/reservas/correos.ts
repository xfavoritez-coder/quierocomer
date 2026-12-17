// Reservas › correos al comensal (Resend): confirmación, aceptada/rechazada, «¿Vienes?», cancelación y «¿Qué te
// pareció?». Diseño simple con el logo y el color del local; el botón lleva letra blanca. La cuenta demo nunca envía
// nada real. Si no hay RESEND_API_KEY (desarrollo), solo se anota en la consola.
// Solo servidor.
import { okEmail } from "@/lib/campanas/envio";
import { primerNombre } from "@/lib/campanas/correo";
import type { ReservaRow } from "@/lib/reservas/db";
import { fechaBonita, linkCalendario } from "@/lib/reservas/formato";
import { localDe, urlGestion, type LocalReservas } from "@/lib/reservas/publico";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const personasTxt = (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`;

type Boton = { texto: string; url: string; secundario?: boolean };

function plantilla(l: LocalReservas, a: { titulo: string; parrafos: string[]; r?: ReservaRow; botones: Boton[]; pie?: string; estrellas?: { url: (n: number) => string } }): string {
  const color = l.color;
  const logo = l.logoUrl
    ? `<img src="${esc(l.logoUrl)}" alt="${esc(l.nombre)}" height="48" style="height:48px;max-width:180px;object-fit:contain;display:inline-block;border-radius:10px;background:#fff">`
    : `<span style="font-size:20px;font-weight:800;color:#44403C">${esc(l.nombre)}</span>`;
  const ficha = a.r ? `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAFAF9;border:1px solid #E7E5E4;border-radius:14px;margin:4px 0 20px">
      <tr><td style="padding:16px 18px">
        <div style="font-size:12px;color:#78716C;letter-spacing:.4px;text-transform:uppercase;margin-bottom:6px">Tu reserva · ${esc(a.r.codigo)}</div>
        <div style="font-size:17px;font-weight:700;color:#292524;margin-bottom:4px">${esc(fechaBonita(a.r.fecha))} · ${esc(a.r.hora)}</div>
        <div style="font-size:15px;color:#57534E">${esc(personasTxt(a.r.personas))} · a nombre de ${esc(a.r.nombre)}</div>
        ${l.direccion ? `<div style="font-size:14px;color:#78716C;margin-top:8px">${esc(l.nombre)}${l.sucursal ? ` ${esc(l.sucursal)}` : ""} · ${esc(l.direccion)}</div>` : ""}
      </td></tr>
    </table>` : "";
  const ps = a.parrafos.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#44403C">${esc(p)}</p>`).join("");
  const botones = a.botones.map((b) => b.secundario
    ? `<a href="${esc(b.url)}" style="display:block;text-align:center;background:#fff;color:#44403C;border:1px solid #D6D3D1;text-decoration:none;font-weight:700;font-size:15px;padding:13px;border-radius:12px;margin-top:10px">${esc(b.texto)}</a>`
    : `<a href="${esc(b.url)}" style="display:block;text-align:center;background:${color};color:#fff;text-decoration:none;font-weight:700;font-size:16px;padding:14px;border-radius:12px;margin-top:10px">${esc(b.texto)}</a>`).join("");
  const estrellas = a.estrellas ? `<div style="text-align:center;margin:6px 0 8px;white-space:nowrap">${[1, 2, 3, 4, 5].map((n) => `<a href="${esc(a.estrellas!.url(n))}" style="display:inline-block;text-decoration:none;font-size:38px;line-height:1;color:#FEAC01;padding:0 3px" title="${n}">&#9733;</a>`).join("")}</div><div style="text-align:center;font-size:12px;color:#A8A29E;margin-bottom:8px">Toca una estrella</div>` : "";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(a.titulo)}</title></head>
<body style="margin:0;padding:0;background:#F5F5F4;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F5F4;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:18px;overflow:hidden;border:1px solid #E7E5E4">
<tr><td style="padding:22px 26px 0;text-align:center">${logo}</td></tr>
<tr><td style="padding:20px 26px 26px">
<h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:#292524">${esc(a.titulo)}</h1>
${ps}${ficha}${estrellas}${botones}
${a.pie ? `<p style="margin:18px 0 0;font-size:13px;line-height:1.5;color:#A8A29E">${esc(a.pie)}</p>` : ""}
</td></tr></table>
<p style="font-size:11px;color:#A8A29E;margin:14px 0 0">Reservas con QuieroComer</p>
</td></tr></table></body></html>`;
}

async function enviar(l: LocalReservas, para: string, asunto: string, html: string): Promise<boolean> {
  if (!okEmail(para) || l.demo) return false;
  const key = process.env.RESEND_API_KEY;
  if (!key) { console.log(`[reservas dev] ${para} | ${asunto}`); return true; }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ from: `${l.nombre.replace(/[<>"]/g, "")} <hola@quierocomer.cl>`, to: para, subject: asunto, html }),
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  return !!res?.ok;
}

export type TipoCorreo = "creada" | "aceptada" | "rechazada" | "cancelada" | "vienes" | "encuesta";

/** Arma (sin enviar) un correo. Sirve para la vista previa del panel. */
export function armarCorreo(tipo: TipoCorreo, r: ReservaRow, l: LocalReservas): { asunto: string; html: string } {
  const nom = primerNombre(r.nombre);
  const hola = nom ? `Hola ${nom}, ` : "Hola, ";
  const gestion = urlGestion(r.token);
  const donde = `${l.nombre}${l.sucursal ? ` ${l.sucursal}` : ""}`;
  switch (tipo) {
    case "creada": {
      const pendiente = r.estado === "solicitada";
      const asunto = pendiente ? `Recibimos tu solicitud de reserva en ${donde}` : `Tu reserva en ${donde} está lista`;
      return { asunto, html: plantilla(l, {
        titulo: pendiente ? "Recibimos tu solicitud" : "¡Tu reserva está lista!",
        parrafos: [pendiente ? `${hola}el local revisará tu solicitud y te avisaremos por correo apenas la acepte.` : `${hola}te esperamos. Si cambian tus planes, puedes cambiar o cancelar la reserva cuando quieras.`],
        r, botones: [{ texto: "Ver o cambiar mi reserva", url: gestion }, ...(pendiente ? [] : [{ texto: "Agregar a mi calendario", url: linkCalendario(r, l), secundario: true }])],
        pie: "Si no puedes ir, avísanos cancelando la reserva: así otra persona puede usar la mesa.",
      }) };
    }
    case "aceptada":
      return { asunto: `Tu reserva en ${donde} fue aceptada`, html: plantilla(l, {
        titulo: "¡Tu reserva fue aceptada!", parrafos: [`${hola}te esperamos.`], r,
        botones: [{ texto: "Ver o cambiar mi reserva", url: gestion }, { texto: "Agregar a mi calendario", url: linkCalendario(r, l), secundario: true }],
      }) };
    case "rechazada":
      return { asunto: `No pudimos aceptar tu reserva en ${donde}`, html: plantilla(l, {
        titulo: "No pudimos aceptar tu reserva", parrafos: [`${hola}lo sentimos: para ese día y hora no tenemos lugar. Puedes intentar con otro horario.`], r,
        botones: [{ texto: "Buscar otro horario", url: gestion }],
      }) };
    case "cancelada":
      return { asunto: `Tu reserva en ${donde} fue cancelada`, html: plantilla(l, {
        titulo: "Reserva cancelada", parrafos: [r.canceladaPor === "comensal" ? `${hola}cancelamos tu reserva como pediste. ¡Ojalá te veamos pronto!` : `${hola}el local tuvo que cancelar tu reserva. Lamentamos las molestias.`], r,
        botones: [{ texto: "Hacer una nueva reserva", url: gestion }],
      }) };
    case "vienes":
      return { asunto: `¿Vienes a ${donde}? Confirma tu reserva`, html: plantilla(l, {
        titulo: "¿Nos confirmas que vienes?", parrafos: [`${hola}te escribimos para confirmar tu reserva. Toca un botón y listo.`], r,
        botones: [{ texto: "Sí, voy", url: `${gestion}?r=si` }, { texto: "No podré ir", url: `${gestion}?r=no`, secundario: true }],
      }) };
    case "encuesta":
      return { asunto: `¿Qué te pareció ${donde}?`, html: plantilla(l, {
        titulo: "¿Qué te pareció tu visita?", parrafos: [`${hola}gracias por venir. Nos ayudaría mucho saber cómo te fue: toma 10 segundos.`],
        botones: [], estrellas: { url: (n) => `${gestion}/opinion?n=${n}` },
      }) };
  }
}

/** Envía un correo de la reserva. Devuelve true si salió (o si estamos en desarrollo). */
export async function enviarCorreo(tipo: TipoCorreo, r: ReservaRow, local?: LocalReservas | null): Promise<boolean> {
  if (!r.email) return false;
  const l = local || await localDe(r.restaurantId);
  if (!l) return false;
  const { asunto, html } = armarCorreo(tipo, r, l);
  return enviar(l, r.email, asunto, html).catch(() => false);
}

// Contacto del marketplace (/demo/contacto, dueño dic 2026): el mensaje llega por correo al dueño y queda guardado en
// Soporte (SupportMessage, source "marketplace"). Protegido con Cloudflare Turnstile (igual que /contacto) y un campo
// trampa para bots. No manda WhatsApp ni nada al que escribe.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { resend } from "@/lib/resend";
import { FROM_QC } from "@/lib/email/from";
import { MOTIVOS_CONTACTO } from "@/lib/marketplace/contacto";

const PARA = "xfavoritez@gmail.com";
const SECRETO_TURNSTILE = process.env.TURNSTILE_SECRET_KEY || "0x4AAAAAADSgtZR5ZeWri5oAHTapP1tHRpM";

const txt = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b-\u001f]/g, " ").trim().slice(0, max) : "");
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function POST(req: NextRequest) {
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  // Campo trampa: una persona nunca lo ve ni lo llena.
  if (txt(b.web, 200)) return NextResponse.json({ ok: true });

  const nombre = txt(b.nombre, 80);
  const email = txt(b.email, 120).toLowerCase();
  const telefono = txt(b.telefono, 30);
  const motivo = MOTIVOS_CONTACTO.includes(b.motivo) ? (b.motivo as string) : "Otro";
  const mensaje = txt(b.mensaje, 3000);
  if (nombre.length < 2) return NextResponse.json({ error: "Escribe tu nombre" }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return NextResponse.json({ error: "Revisa tu correo" }, { status: 400 });
  if (mensaje.length < 5) return NextResponse.json({ error: "Cuéntanos un poco más en el mensaje" }, { status: 400 });

  const token = txt(b.cfToken, 2048);
  if (!token) return NextResponse.json({ error: "Falta la verificación. Espera un segundo y vuelve a intentar." }, { status: 400 });
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim();
  const cf = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ secret: SECRETO_TURNSTILE, response: token, ...(ip ? { remoteip: ip } : {}) }),
  }).then((r) => r.json()).catch(() => null);
  if (!cf?.success) return NextResponse.json({ error: "No pudimos verificar que no eres un robot. Recarga la página y vuelve a intentar." }, { status: 403 });

  const fecha = new Date().toLocaleString("es-CL", { timeZone: "America/Santiago" });
  const asunto = `Contacto QuieroComer · ${motivo} · ${nombre}`;
  const fila = (k: string, v: string) => `<tr><td style="padding:6px 14px 6px 0;color:#78716C;white-space:nowrap;vertical-align:top">${k}</td><td style="padding:6px 0;color:#44403C">${v}</td></tr>`;
  const html = `<div style="font-family:Inter,Arial,sans-serif;font-size:15px;line-height:1.5;color:#44403C;max-width:560px">
<p style="margin:0 0 14px;font-size:17px;font-weight:700">Nuevo mensaje desde Contacto (marketplace)</p>
<table style="border-collapse:collapse;margin-bottom:14px">${fila("Motivo", esc(motivo))}${fila("Nombre", esc(nombre))}${fila("Correo", `<a href="mailto:${esc(email)}" style="color:#A86E00">${esc(email)}</a>`)}${telefono ? fila("Teléfono", esc(telefono)) : ""}${fila("Fecha", esc(fecha))}</table>
<div style="background:#FAFAF9;border:1px solid #E7E5E4;border-radius:12px;padding:14px 16px;white-space:pre-wrap">${esc(mensaje)}</div>
<p style="margin:14px 0 0;color:#A8A29E;font-size:13px">Responde este correo y le llega directo a ${esc(email)}.</p></div>`;

  try {
    const { error } = await resend.emails.send({ from: FROM_QC, to: PARA, replyTo: email, subject: asunto, html });
    if (error) throw new Error(error.message);
  } catch (e) {
    console.error("[contacto] correo:", e);
    return NextResponse.json({ error: "No se pudo enviar. Intenta de nuevo en un momento." }, { status: 500 });
  }
  // Registro en Soporte (si falla, el correo ya salió: no se muestra error).
  await prisma.supportMessage.create({ data: { source: "marketplace", name: nombre, email, phone: telefono || null, message: `[${motivo}] ${mensaje}` } }).catch(() => {});
  return NextResponse.json({ ok: true });
}

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSellerFromRequest } from "@/lib/ventas/session";
import { addLeadEvent } from "@/lib/ventas/leads";
import { sendAdminEmail } from "@/lib/email/sendAdminEmail";
import { REMITENTE_VENTAS, htmlCorreoVentas } from "@/lib/ventas/correos";
import type { CrmNota } from "@/lib/ventas/crm";

// Enviar un correo al dueño desde la ficha del CRM (sale desde ventas@quierocomer.com). Queda en las notas del local
// («Correo enviado: …») y en su actividad. El texto llega tal cual lo escribió el vendedor (las variables de la
// plantilla ya vienen reemplazadas desde la ficha).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const seller = await getSellerFromRequest(req);
  if (!seller) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const lead = await prisma.lead.findUnique({ where: { id }, select: { id: true, email: true, captureSource: true, crmNotes: true } });
  if (!lead || lead.captureSource === "example") return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  const b = await req.json().catch(() => ({}));
  const asunto = String(b.asunto ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  const cuerpo = String(b.cuerpo ?? "").replace(/\r\n/g, "\n").trim().slice(0, 8000);
  if (!asunto || !cuerpo) return NextResponse.json({ error: "Escribe el asunto y el mensaje" }, { status: 400 });
  if (/\{(local|nombre|vendedor|carta)\}/.test(asunto + cuerpo)) return NextResponse.json({ error: "Quedó una variable sin reemplazar, como {nombre}" }, { status: 400 });

  const notas = (lead.crmNotes ?? []) as CrmNota[];
  const para = (lead.email || notas.filter((n) => n?.kind === "email" && n.value).pop()?.value || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(para)) return NextResponse.json({ error: "Este local no tiene un correo válido" }, { status: 400 });

  // Freno para dobles clics y envíos por error: máximo 3 correos al mismo dueño cada 10 minutos.
  const recientes = await prisma.emailLog.count({ where: { to: para, purpose: "ventas_crm", createdAt: { gte: new Date(Date.now() - 10 * 60_000) } } });
  if (recientes >= 3) return NextResponse.json({ error: "Ya le enviaste varios correos recién; espera unos minutos" }, { status: 429 });

  const nombre = (seller.name || "").replace(/[<>"@]/g, "").trim();
  try {
    await sendAdminEmail({ to: para, subject: asunto, html: htmlCorreoVentas(cuerpo), purpose: "ventas_crm", from: `${nombre ? `${nombre} · ` : ""}QuieroComer <${REMITENTE_VENTAS}>` });
  } catch (e) {
    console.error("[ventas] correo CRM", e);
    return NextResponse.json({ error: "No se pudo enviar el correo. Inténtalo de nuevo." }, { status: 502 });
  }

  const ts = new Date().toISOString();
  await prisma.lead.update({
    where: { id },
    data: { crmNotes: { push: [{ kind: "email_sent", text: `Correo enviado a ${para}: «${asunto}»\n\n${cuerpo.slice(0, 1500)}`, ts, by: seller.name, sellerId: seller.id }] } },
  }).catch((e) => console.error("[ventas] nota de correo", e));
  await addLeadEvent(id, "email_sent", "seller", seller.id, { payload: { to: para, subject: asunto, via: "crm" } });
  return NextResponse.json({ ok: true });
}
